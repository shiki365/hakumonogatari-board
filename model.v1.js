/*!
 * model.v1.js - 怪談白物語 進行ボード (the state and the rules of play; nothing here touches the page)
 *
 * The whole work is one plain JSON object, state:
 *   story:   { title, text, keywords: [{ id, word }], memo, showTitle, showCount }
 *   players: [{ id, name, job, hp, num }]   hp: fear points at the start (null until typed in), num: 1-6
 *   events:  what happened in play, in order:
 *     { type: "check",  id, by, from, to, kw, face, ok, force }   a correction and its D6 (kw: the GM's choice)
 *     { type: "hp",     id, pl, d }                              fear points changed by hand (abilities and so on)
 *     { type: "reveal", id, kw }                                 the GM told the players one keyword
 *     { type: "end",    id, scary }                              the story was told to the end
 *   seq:     the next number for ids ("k12", "p3", "e40")
 * Everything on the board is worked out again from these by derive(), so undo, saving and the players'
 * screen only ever deal with this one object.
 *
 * Only the core of play is built in, the part every public description of the game shares: a correction
 * succeeds unless the D6 shows the corrector's own number; a failure costs 1 fear point; at 0 a player is
 * mad and corrects no more; correcting every keyword wins for the players, every player mad wins for the
 * GM; told to the end, a story still scary wins for the GM and one that stopped being scary is a draw.
 * No text, occupation, ability or story of the rulebook is in this tool: players type in their occupation
 * and fear points from their own book, and abilities are played by hand ("hp" events, force).
 */
(function () {
  "use strict";

  const t = (text, vars) => (window.I18n ? window.I18n.t(text, vars)
    : vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text);

  const APP = "hakumonogatari-board";
  const VERSION = 1;
  const FACES = 6;
  const LIMITS = { players: 10, keywords: 30, word: 60, name: 40, title: 120, text: 50000, memo: 5000, hp: 99 };

  function defaultState() {
    return {
      story: { title: "", text: "", keywords: [], memo: "", showTitle: true, showCount: true },
      players: [],
      events: [],
      seq: 1,
    };
  }

  /** A new id for a keyword ("k"), a player ("p") or an event ("e"). */
  function newId(state, prefix) {
    return prefix + state.seq++;
  }

  // ---------------------------------------------------------------- reading saved data

  const asText = (value, max) => (typeof value === "string" ? value : value == null ? "" : String(value)).slice(0, max);
  const oneLine = (value, max) => asText(value, max * 4).replace(/\s+/g, " ").trim().slice(0, max);
  function int(value, lo, hi) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
  }

  /** Any saved object (the autosave, a project file, an older version, a broken file) -> a usable state. */
  function normalize(input) {
    const src = input && typeof input === "object" ? input : {};
    const story = src.story && typeof src.story === "object" ? src.story : {};
    const out = defaultState();
    out.story.title = oneLine(story.title, LIMITS.title);
    out.story.text = asText(story.text, LIMITS.text).replace(/\r\n?/g, "\n");
    out.story.memo = asText(story.memo, LIMITS.memo);
    out.story.showTitle = story.showTitle !== false;
    out.story.showCount = story.showCount !== false;

    // Ids are kept when they are well formed and unique; anything else gets a new one at the end.
    const taken = new Set(), fresh = [];
    let highest = 0;
    const keep = (obj, raw, prefix) => {
      const m = typeof raw === "string" ? new RegExp("^" + prefix + "([1-9]\\d{0,8})$").exec(raw) : null;
      if (m && !taken.has(raw)) { taken.add(raw); obj.id = raw; highest = Math.max(highest, Number(m[1])); }
      else fresh.push([obj, prefix]);
      return obj;
    };

    for (const k of Array.isArray(story.keywords) ? story.keywords : []) {
      const word = oneLine(k && typeof k === "object" ? k.word : k, LIMITS.word);
      if (!word || out.story.keywords.length >= LIMITS.keywords || out.story.keywords.some(x => x.word === word)) continue;
      out.story.keywords.push(keep({ id: "", word }, k && k.id, "k"));
    }
    for (const p of Array.isArray(src.players) ? src.players : []) {
      if (!p || typeof p !== "object" || out.players.length >= LIMITS.players) continue;
      out.players.push(keep({
        id: "",
        name: oneLine(p.name, LIMITS.name),
        job: oneLine(p.job, LIMITS.name),
        hp: p.hp === "" || p.hp == null ? null : int(p.hp, 0, LIMITS.hp),
        num: int(p.num, 1, FACES) || 1,
      }, p.id, "p"));
    }
    for (const e of Array.isArray(src.events) ? src.events : []) {
      if (!e || typeof e !== "object") continue;
      let ev = null;
      if (e.type === "check") {
        const face = int(e.face, 1, FACES), from = oneLine(e.from, LIMITS.word), to = oneLine(e.to, LIMITS.word);
        if (!face || !from || !to || typeof e.by !== "string") continue;
        ev = { type: "check", id: "", by: e.by, from, to, kw: typeof e.kw === "string" && e.kw ? e.kw : null,
               face, ok: e.ok === true, force: e.ok !== true && e.force === true };
      } else if (e.type === "hp") {
        const d = int(e.d, -LIMITS.hp, LIMITS.hp);
        if (!d || typeof e.pl !== "string") continue;
        ev = { type: "hp", id: "", pl: e.pl, d };
      } else if (e.type === "reveal") {
        if (typeof e.kw !== "string") continue;
        ev = { type: "reveal", id: "", kw: e.kw };
      } else if (e.type === "end") {
        ev = { type: "end", id: "", scary: e.scary === true };
      }
      if (ev) out.events.push(keep(ev, e.id, "e"));
    }
    for (const [obj, prefix] of fresh) obj.id = prefix + ++highest;
    out.seq = Math.max(highest + 1, int(src.seq, 1, 1e9) || 1);
    return out;
  }

  // ---------------------------------------------------------------- play

  /**
   * The board worked out from the state. players / keywords carry their current values; steps are the
   * record, one per event that took effect, and hold only what the players may know (names and words,
   * never ids of keywords): the GM's record, the text for the chat and the players' screen all use them.
   */
  function derive(state) {
    const players = state.players.map(p => ({ id: p.id, name: p.name, job: p.job, num: p.num, hp: p.hp, cur: p.hp, mad: false }));
    const byPlayer = new Map(players.map(p => [p.id, p]));
    const keywords = state.story.keywords.map(k => ({ id: k.id, word: k.word, fixed: false, to: "", by: null, order: 0, shown: false }));
    const byKeyword = new Map(keywords.map(k => [k.id, k]));
    const swaps = [], steps = [];
    let fixed = 0, result = null, lastCheck = null;

    const isMad = p => p.cur != null && p.cur <= 0;
    const everyoneMad = () => players.length > 0 && players.every(isMad);
    const nameOf = p => (p ? p.name : null);

    for (const ev of state.events) {
      if (result) break;          // nothing happens after the end (the board does not add such events)
      if (ev.type === "check") {
        const p = byPlayer.get(ev.by) || null;
        const step = { kind: "check", id: ev.id, name: nameOf(p), from: ev.from, to: ev.to, face: ev.face, ok: ev.ok,
                       force: ev.force, keyword: null, left: 0, before: p ? p.cur : null, after: p ? p.cur : null, mad: false };
        if (!ev.ok && p && p.cur != null) {
          const was = isMad(p);
          p.cur -= 1;
          step.after = p.cur;
          p.mad = isMad(p);
          step.mad = p.mad && !was;
        }
        // On a success the GM tells whether the word was a keyword; on a failure nobody learns it.
        if (ev.ok || ev.force) {
          const k = ev.kw ? byKeyword.get(ev.kw) : null;
          const swap = { from: ev.from, to: ev.to, by: nameOf(p), kw: false };
          if (k && !k.fixed) {
            k.fixed = true; k.to = ev.to; k.by = nameOf(p); k.order = ++fixed;
            swap.kw = true;
          }
          step.keyword = swap.kw;
          swaps.push(swap);
        }
        step.left = keywords.length - fixed;
        steps.push(step);
        lastCheck = step;
        if (keywords.length && fixed === keywords.length) result = "pl";
        else if (everyoneMad()) result = "gm-mad";
      } else if (ev.type === "hp") {
        const p = byPlayer.get(ev.pl);
        if (!p || p.cur == null) continue;
        const was = isMad(p), before = p.cur;
        p.cur = Math.max(-LIMITS.hp, Math.min(LIMITS.hp * 2, p.cur + ev.d));
        p.mad = isMad(p);
        steps.push({ kind: "hp", id: ev.id, name: p.name, before, after: p.cur, mad: p.mad && !was, back: was && !p.mad });
        if (everyoneMad()) result = "gm-mad";
      } else if (ev.type === "reveal") {
        const k = byKeyword.get(ev.kw);
        if (!k || k.fixed || k.shown) continue;
        k.shown = true;
        steps.push({ kind: "reveal", id: ev.id, word: k.word });
      } else if (ev.type === "end") {
        result = ev.scary ? "gm-story" : "draw";
        steps.push({ kind: "end", id: ev.id, scary: ev.scary });
      }
    }
    if (result) steps.push({ kind: "result", id: "result", result, fixed, total: keywords.length });
    return { players, keywords, swaps, steps, fixed, total: keywords.length, result, lastCheck };
  }

  // ---------------------------------------------------------------- the story as it reads now

  /**
   * Where needle is in hay. Letters are compared without case (English, Korean and Japanese texts keep
   * their positions), unless lower-casing would change the length of the text.
   */
  function indexesOf(hay, needle) {
    const out = [];
    if (!needle || !hay) return out;
    const lowHay = hay.toLowerCase(), lowNeedle = needle.toLowerCase();
    const plain = lowHay.length !== hay.length || lowNeedle.length !== needle.length;
    const h = plain ? hay : lowHay, n = plain ? needle : lowNeedle;
    for (let i = h.indexOf(n); i >= 0; i = h.indexOf(n, i + n.length)) out.push(i);
    return out;
  }

  function replaceAt(str, at, length, to) {
    let out = "", pos = 0;
    for (const i of at) { out += str.slice(pos, i) + to; pos = i + length; }
    return out + str.slice(pos);
  }

  /**
   * The story in pieces, in reading order: plain text ({ orig, cur, swap: false }) and replaced words
   * ({ orig: the word in the story, cur: what it is now, swap: true, kw: a keyword was corrected }).
   * Every successful correction replaces the word everywhere in the story; a later correction may change
   * the new word again (幽霊 -> 財宝 -> 宝くじ: the piece keeps 幽霊 as orig).
   */
  function segments(text, swaps) {
    let segs = text ? [{ orig: text, cur: text, swap: false, kw: false }] : [];
    for (const sw of swaps) {
      const next = [];
      for (const seg of segs) {
        const at = indexesOf(seg.cur, sw.from);
        if (!at.length) { next.push(seg); continue; }
        if (seg.swap) { next.push({ ...seg, cur: replaceAt(seg.cur, at, sw.from.length, sw.to), kw: seg.kw || sw.kw }); continue; }
        let pos = 0;
        for (const i of at) {
          if (i > pos) next.push({ orig: seg.cur.slice(pos, i), cur: seg.cur.slice(pos, i), swap: false, kw: false });
          next.push({ orig: seg.cur.slice(i, i + sw.from.length), cur: sw.to, swap: true, kw: sw.kw });
          pos = i + sw.from.length;
        }
        if (pos < seg.cur.length) next.push({ orig: seg.cur.slice(pos), cur: seg.cur.slice(pos), swap: false, kw: false });
      }
      segs = next;
    }
    return segs;
  }

  /** How many times word is in the story as it reads now. */
  function countIn(segs, word) {
    return segs.reduce((n, seg) => n + indexesOf(seg.cur, word).length, 0);
  }

  /** Plain text split into pieces, marking the given words ({ text, word }); the longer word wins where two start together. */
  function markWords(str, words) {
    const hits = [];
    for (const w of words) if (w) for (const i of indexesOf(str, w)) hits.push({ i, end: i + w.length, w });
    if (!hits.length) return [{ text: str, word: null }];
    hits.sort((a, b) => a.i - b.i || b.end - a.end);
    const out = [];
    let pos = 0;
    for (const h of hits) {
      if (h.i < pos) continue;
      if (h.i > pos) out.push({ text: str.slice(pos, h.i), word: null });
      out.push({ text: str.slice(h.i, h.end), word: h.w });
      pos = h.end;
    }
    if (pos < str.length) out.push({ text: str.slice(pos), word: null });
    return out;
  }

  /**
   * Which keyword not yet corrected the corrected word most likely is: the same word ("same"), or the only
   * keyword that contains it or is contained in it ("near"). "many" / "none": the GM chooses.
   */
  function guessKeyword(keywords, from) {
    const f = oneLine(from, LIMITS.word).toLowerCase();
    if (!f) return { id: null, how: "none" };
    const open = keywords.filter(k => !k.fixed);
    const same = open.find(k => k.word.toLowerCase() === f);
    if (same) return { id: same.id, how: "same" };
    const near = open.filter(k => { const w = k.word.toLowerCase(); return w.includes(f) || f.includes(w); });
    if (near.length === 1) return { id: near[0].id, how: "near" };
    return { id: null, how: near.length ? "many" : "none" };
  }

  // ---------------------------------------------------------------- texts (the record, the chat)

  function personName(name) {
    return name == null ? t("（いなくなった PL）") : name || t("（名前なし）");
  }

  function resultText(result) {
    if (result === "pl") return t("【決着】プレイヤーの勝ち！ キーワードをすべて直し、百物語の完成を止めた");
    if (result === "gm-mad") return t("【決着】GM の勝ち。プレイヤーは全員発狂した");
    if (result === "gm-story") return t("【決着】GM の勝ち。怖い話のまま、百物語が完成してしまった");
    if (result === "draw") return t("【決着】引き分け。キーワードは残ったが、怖い話ではなくなった");
    return "";
  }

  function vars(step) {
    return { name: personName(step.name), from: step.from, to: step.to, face: step.face, n: step.left, a: step.before, b: step.after, word: step.word };
  }

  /** What follows the head of a correction: fear points lost, the GM's ruling, keyword or not, madness. */
  function checkDetails(step, showCount) {
    const v = vars(step), parts = [];
    if (!step.ok && step.before != null) parts.push(t("恐怖耐久値 {a} → {b}", v));
    if (step.force) parts.push(t("GM の判断で書き換えた"));
    if (step.keyword === true) parts.push(showCount ? t("★キーワードだった！ 残り {n}", v) : t("★キーワードだった！"));
    else if (step.keyword === false) parts.push(t("キーワードではなかった"));
    if (step.mad) parts.push(t("{name} は発狂した……", v));
    return parts;
  }

  /** One line for a step of derive(): the record, and the text to paste into the chat. */
  function lineOf(step, opts) {
    const showCount = !opts || opts.showCount !== false;
    const v = vars(step);
    const parts = [];
    if (step.kind === "check") {
      parts.push(step.ok ? t("【修正成功】{name}「{from}」→「{to}」（出目 {face}）", v) : t("【修正失敗】{name}「{from}」→「{to}」（出目 {face}）", v));
      parts.push(...checkDetails(step, showCount));
    } else if (step.kind === "hp") {
      parts.push(t("{name} の恐怖耐久値 {a} → {b}", v));
      if (step.mad) parts.push(t("{name} は発狂した……", v));
      if (step.back) parts.push(t("{name} は正気に戻った", v));
    } else if (step.kind === "reveal") {
      parts.push(t("【公開】キーワードのひとつは「{word}」", v));
    } else if (step.kind === "end") {
      parts.push(step.scary ? t("【語り終え】怖い話のまま終わった") : t("【語り終え】怖い話ではなくなった"));
    } else if (step.kind === "result") {
      parts.push(resultText(step.result));
    }
    return parts.join(" ");
  }

  function playerLine(p) {
    const v = { name: personName(p.name), job: p.job, num: p.num, cur: p.cur == null ? "?" : Math.max(0, p.cur), hp: p.hp == null ? "?" : p.hp };
    const line = p.job ? t("・{name}（{job}・数字 {num}）恐怖耐久値 {cur} / {hp}", v) : t("・{name}（数字 {num}）恐怖耐久値 {cur} / {hp}", v);
    return p.mad ? line + " " + t("［発狂］") : line;
  }

  /** The state of play so far, for the chat: only what the players may know. */
  function summaryText(state, d) {
    const title = state.story.showTitle ? state.story.title : "";
    const lines = [title ? t("【怪談白物語】{title}", { title }) : t("【怪談白物語】")];
    lines.push(state.story.showCount ? t("直したキーワード {n} / {total}", { n: d.fixed, total: d.total }) : t("直したキーワード {n}", { n: d.fixed }));
    for (const k of d.keywords.filter(x => x.fixed).sort((a, b) => a.order - b.order)) {
      lines.push(t("・「{word}」→「{to}」（{name}）", { word: k.word, to: k.to, name: personName(k.by) }));
    }
    for (const k of d.keywords.filter(x => !x.fixed && x.shown)) lines.push(t("・「{word}」（公開・まだ直していない）", { word: k.word }));
    if (d.players.length) lines.push(t("プレイヤー"));
    for (const p of d.players) lines.push(playerLine(p));
    if (d.result) lines.push(resultText(d.result));
    return lines.join("\n");
  }

  /** The whole record, for a report after the session. The keywords are listed only once the game is over. */
  function logText(state, d) {
    const title = state.story.title;
    const lines = [title ? t("【怪談白物語】{title}", { title }) : t("【怪談白物語】")];
    for (const p of state.players) lines.push(playerLine({ ...p, cur: p.hp, mad: false }));
    lines.push("");
    d.steps.forEach((step, i) => lines.push((i + 1) + ". " + lineOf(step, { showCount: true })));
    if (d.result && d.keywords.length) {
      lines.push("", t("キーワード（答え合わせ）"));
      for (const k of d.keywords) {
        lines.push(k.fixed ? t("・「{word}」→「{to}」（{name}）", { word: k.word, to: k.to, name: personName(k.by) })
          : t("・「{word}」（直せなかった）", { word: k.word }));
      }
    }
    return lines.join("\n");
  }

  /** What the players' screen gets: nothing from the story text, the memo or keywords not yet corrected. */
  function publicState(state, d) {
    const count = state.story.showCount;
    return {
      app: APP, v: VERSION,
      title: state.story.showTitle ? state.story.title : "",
      showCount: count,
      total: count ? d.total : null,
      hidden: count ? d.keywords.filter(k => !k.fixed && !k.shown).length : null,
      fixed: d.keywords.filter(k => k.fixed).sort((a, b) => a.order - b.order).map(k => ({ word: k.word, to: k.to, by: k.by })),
      shown: d.keywords.filter(k => !k.fixed && k.shown).map(k => ({ word: k.word })),
      players: d.players.map(p => ({ name: p.name, job: p.job, num: p.num, hp: p.hp, cur: p.cur, mad: p.mad })),
      swaps: d.swaps.filter(s => !s.kw).map(s => ({ from: s.from, to: s.to, by: s.by })),
      steps: d.steps.slice(-10),
      last: d.lastCheck,
      result: d.result,
    };
  }

  window.HakuModel = {
    APP, VERSION, FACES, LIMITS,
    defaultState, newId, normalize, derive,
    indexesOf, segments, countIn, markWords, guessKeyword,
    personName, resultText, checkDetails, lineOf, summaryText, logText, publicState,
  };
})();
