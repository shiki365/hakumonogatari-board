/*!
 * app.v1.js - 怪談白物語 進行ボード (the page)
 *
 * One index.html, two pages:
 *   - the GM's board: the play controls, the story, the players and saving on the left; the score, the story
 *     as it reads now, the text for the chat and the record on the right.
 *   - ?view=pl: the players' screen, which shows only what the players may know. The board keeps that part
 *     (HakuModel.publicState) in localStorage; a players' screen open in the same browser redraws on the
 *     storage event. Nothing is sent anywhere.
 * Everything starts after i18n.v1.js has translated the page (its DOMContentLoaded handler runs first), so
 * what is put in from here on is either translated with t() already or the user's own text, which stays as
 * it is (the boxes that hold it carry translate="no").
 */
(function () {
  "use strict";

  const t = (text, vars) => (window.I18n ? window.I18n.t(text, vars)
    : vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text);
  const $ = sel => document.querySelector(sel);
  const $$ = sel => [...document.querySelectorAll(sel)];
  const M = window.HakuModel;
  const S = window.HakuStories;
  const lang = window.I18n ? window.I18n.lang : "ja";

  const KEY = M.APP;
  const STATE_KEY = KEY + ".state";
  const PUBLIC_KEY = KEY + ".public";
  const TAB_KEY = KEY + ".tab";
  const ORIG_KEY = KEY + ".orig";
  const HISTORY_MAX = 150;
  const PLAYERS_MODE = new URLSearchParams(location.search).get("view") === "pl";
  const RESULTS = ["pl", "gm-mad", "gm-story", "draw"];

  // ---------------------------------------------------------------- small helpers

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else if (key === "disabled" || key === "checked" || key === "selected") node[key] = true;
      else if (key === "value") node.value = value;
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
    return node;
  }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (err) { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }

  function status(message, isError) {
    const node = $("#status");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("error", !!isError);
  }

  const clean = (value, max) => String(value).replace(/\s+/g, " ").trim().slice(0, max || M.LIMITS.word);
  const nameOf = name => M.personName(name);

  /** ●●○ for the fear points, then "2/3". */
  function pips(p) {
    const box = el("span", { class: "pips" });
    if (p.cur == null) {
      box.append(el("span", { class: "lost", text: "?" }));
      box.setAttribute("aria-label", t("恐怖耐久値は未入力"));
      return box;
    }
    const cur = Math.max(0, p.cur), most = Math.min(12, Math.max(p.hp || 0, cur));
    for (let i = 0; i < most; i++) box.append(el("span", { class: i < cur ? null : "lost", text: i < cur ? "●" : "○" }));
    box.append(el("span", { class: "num", text: cur + "/" + p.hp }));
    box.setAttribute("aria-label", t("恐怖耐久値 {cur} / {hp}", { cur, hp: p.hp }));
    return box;
  }

  /** A player on the score and on the players' screen. */
  function playerCard(p) {
    return el("div", { class: "card" + (p.mad ? " mad" : "") },
      el("span", { class: "nm" }, nameOf(p.name), p.mad ? el("span", { class: "badge", text: t("発狂") }) : null),
      el("span", { class: "sub", text: p.job ? t("{job}・数字 {num}", { job: p.job, num: p.num }) : t("数字 {num}", { num: p.num }) }),
      pips(p));
  }

  async function copyText(text, done) {
    if (!text) { status(t("コピーするものがまだありません。"), true); return; }
    try {
      await navigator.clipboard.writeText(text);
      status(done);
    } catch (err) {
      status(t("コピーできませんでした。ブラウザがクリップボードを使わせていないようです。"), true);
    }
  }

  const boot = PLAYERS_MODE ? startPlayersScreen : startBoard;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // ================================================================ the GM's board

  function startBoard() {
    let state = loadState();
    const restored = !!storageGet(STATE_KEY);
    let past = [], future = [], snapshot = JSON.stringify(state);
    let frame = 0, saveTimer = 0, lastPublic = "";
    // The correction being entered: who, and which keyword it is (guessed from the word until the GM picks one).
    const ui = { d: M.derive(state), who: null, kw: null, kwChosen: false };

    function loadState() {
      const raw = storageGet(STATE_KEY);
      if (!raw) return M.defaultState();
      try { return M.normalize(JSON.parse(raw)); } catch (err) { return M.defaultState(); }
    }

    // ---------------------------------------------------------------- history and saving

    function commit() {
      const now = JSON.stringify(state);
      if (now === snapshot) return false;
      past.push(snapshot);
      if (past.length > HISTORY_MAX) past.shift();
      future = [];
      snapshot = now;
      return true;
    }

    function undo() {
      commit();
      if (!past.length) return;
      future.push(snapshot);
      snapshot = past.pop();
      state = JSON.parse(snapshot);
      afterJump(t("元に戻しました。"));
    }

    function redo() {
      if (!future.length) return;
      past.push(snapshot);
      snapshot = future.pop();
      state = JSON.parse(snapshot);
      afterJump(t("やり直しました。"));
    }

    function afterJump(message) {
      fillInputs();
      renderPlayerRows();
      render();
      status(message);
    }

    function updateUndo() {
      $("#undo").disabled = !past.length && JSON.stringify(state) === snapshot;
      $("#redo").disabled = !future.length;
    }

    function scheduleSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 400);
    }
    function saveNow() {
      clearTimeout(saveTimer);
      saveTimer = 0;
      if (!storageSet(STATE_KEY, JSON.stringify(state))) status(t("このブラウザでは自動で保存できません。終わる前に「保存」タブからファイルに保存してください。"), true);
    }
    // Closed or reloaded before those 400 ms were over. Only then: saving every time would put an old state over
    // what another window of the board has saved since.
    window.addEventListener("pagehide", () => { if (saveTimer) saveNow(); });

    function requestRender() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
    }

    // ---------------------------------------------------------------- drawing

    function render() {
      cancelAnimationFrame(frame);
      frame = 0;
      const d = M.derive(state);
      ui.d = d;
      renderWho(d);
      renderKeywordChoice(d);
      renderWhy(d);
      renderVerdict(d);
      renderHp(d);
      renderKeywordPlay(d);
      $("#endScary").disabled = $("#endSafe").disabled = !!d.result;
      $("#newGame").disabled = !state.events.length;
      renderChips(d);
      renderPlayerNotes(d);
      renderScore(d);
      renderStory(d);
      renderLast(d);
      renderLog(d);
      updateUndo();
      sharePublic(d);
      scheduleSave();
    }

    // Rebuilding a box loses the focus; put it back on the element with the same data-key.
    function rebuild(box, kids) {
      const active = document.activeElement;
      const key = active && box.contains(active) ? active.getAttribute("data-key") : null;
      box.replaceChildren(...kids);
      if (key) {
        const again = [...box.querySelectorAll("[data-key]")].find(n => n.getAttribute("data-key") === key);
        if (again && !again.disabled) again.focus();
      }
    }

    // ---- left: the correction

    function renderWho(d) {
      if (ui.who && !d.players.some(p => p.id === ui.who && !p.mad)) ui.who = null;
      const kids = d.players.map(p => el("button", {
        type: "button", "data-key": p.id, "aria-pressed": String(ui.who === p.id), disabled: p.mad,
        "aria-label": t("{name}（数字 {num}）", { name: nameOf(p.name), num: p.num }),
        title: p.mad ? t("発狂しているので、もう指摘できません。") : null,
        onclick: () => { ui.who = p.id; renderWho(ui.d); renderWhy(ui.d); },
      }, nameOf(p.name), el("small", { text: String(p.num) })));
      if (!d.players.length) kids.push(el("span", { class: "none", text: t("「参加者」タブで PL を足してください。") }));
      rebuild($("#who"), kids);
    }

    function renderKeywordChoice(d) {
      const open = d.keywords.filter(k => !k.fixed);
      let how = "chosen";
      if (!ui.kwChosen) {
        const guess = M.guessKeyword(d.keywords, $("#from").value);
        ui.kw = guess.id;
        how = guess.how;
      }
      if (ui.kw && !open.some(k => k.id === ui.kw)) ui.kw = null;
      const sel = $("#kw");
      sel.replaceChildren(el("option", { value: "", text: t("キーワードではない") }), ...open.map(k => el("option", { value: k.id, text: k.word })));
      sel.value = ui.kw || "";
      sel.disabled = !open.length;

      const from = clean($("#from").value), parts = [];
      if (!from) parts.push(t("「いまの本文」で言葉を選ぶと、「どの言葉を」に入ります。"));
      else {
        const n = M.countIn(M.segments(state.story.text, d.swaps), from);
        parts.push(n ? t("本文に {n} か所あります。成功すると、すべて書き換わります。", { n })
          : t("本文にない言葉です（成功しても本文は変わりませんが、記録には残ります）。"));
        const k = d.keywords.find(x => x.id === ui.kw);
        if (how === "same" && k) parts.push(t("キーワード「{word}」です。", { word: k.word }));
        else if (how === "near" && k) parts.push(t("キーワード「{word}」と一部が重なるので選んでおきました。違うときは選び直してください。", { word: k.word }));
        else if (how === "many") parts.push(t("一部が重なるキーワードが複数あります。当たるものを選んでください。"));
      }
      $("#fromInfo").textContent = parts.join(" ");
    }

    // Why the die cannot be rolled yet, and whether that is only a field left to fill in (soft).
    function blockReason(d) {
      if (d.result) return [t("決着がついています。続けるときは「↶ 戻す」か「記録を消して新しいゲーム」を使ってください。"), false];
      if (!d.players.length) return [t("「参加者」タブで PL を足してください。"), false];
      if (d.players.some(p => p.hp == null)) return [t("恐怖耐久値が空の PL がいます（「参加者」タブ）。"), false];
      if (!ui.who) return [t("指摘した人を選んでください。"), true];
      if (!clean($("#from").value)) return [t("どの言葉を直すかを入れてください。"), true];
      if (!clean($("#to").value)) return [t("何に変えるかを入れてください。"), true];
      return ["", true];
    }

    function renderWhy(d) {
      const [why, soft] = blockReason(d);
      $("#roll").disabled = !!why;
      for (const btn of $$("[data-face]")) btn.disabled = !!why;
      const node = $("#why");
      node.hidden = !why;
      node.textContent = why;
      node.classList.toggle("soft", soft);
    }

    function rollD6() {
      const buf = new Uint8Array(1);
      do crypto.getRandomValues(buf); while (buf[0] >= 252);   // 252 = 6 * 42: no bias
      return buf[0] % 6 + 1;
    }

    function judge(face) {
      const [why] = blockReason(M.derive(state));
      if (why) { status(why, true); return; }
      const p = state.players.find(x => x.id === ui.who);
      const ok = face !== p.num;
      state.events.push({ type: "check", id: M.newId(state, "e"), by: p.id, from: clean($("#from").value), to: clean($("#to").value),
                          kw: ui.kw || null, face, ok, force: false });
      commit();
      // A failed word may be tried again by another player, so it stays in the fields.
      if (ok) { $("#from").value = ""; $("#to").value = ""; ui.kwChosen = false; }
      render();
      status(M.lineOf(ui.d.lastCheck, { showCount: state.story.showCount }));
    }

    function forceLast() {
      const ev = state.events[state.events.length - 1];
      if (!ev || ev.type !== "check" || ev.ok || ev.force) return;
      ev.force = true;
      commit();
      if (clean($("#from").value) === ev.from) { $("#from").value = ""; $("#to").value = ""; ui.kwChosen = false; }
      render();
      status(M.lineOf(ui.d.lastCheck, { showCount: state.story.showCount }));
    }

    function renderVerdict(d) {
      const box = $("#verdict"), step = d.lastCheck;
      box.hidden = !step;
      if (!step) { box.replaceChildren(); return; }
      box.className = "verdict " + (step.ok ? "ok" : "ng");
      const kids = [
        el("span", { class: "head " + (step.ok ? "ok" : "ng"), text: step.ok ? t("成功") : t("失敗") }),
        el("span", { text: M.lineOf(step, { showCount: state.story.showCount }) }),
      ];
      if (step.ok) {
        const owners = state.players.filter(p => p.num === step.face).map(p => nameOf(p.name));
        if (owners.length) kids.push(el("span", { class: "owners", text: t("出目 {face} を選んでいる人: {names}", { face: step.face, names: owners.join(t("、")) }) }));
      }
      const last = state.events[state.events.length - 1];
      if (last && last.type === "check" && last.id === step.id && !last.ok && !last.force) {
        kids.push(el("div", { class: "btns" }, el("button", { type: "button", class: "small", text: t("それでも書き換える（GM の判断）"), onclick: forceLast })));
      }
      box.replaceChildren(...kids);
    }

    // ---- left: fear points, keywords, the end

    function addHp(id, delta) {
      const last = state.events[state.events.length - 1];
      // Clicks in a row on the same player make one change in the record.
      if (last && last.type === "hp" && last.pl === id) {
        last.d += delta;
        if (!last.d) state.events.pop();
      } else state.events.push({ type: "hp", id: M.newId(state, "e"), pl: id, d: delta });
      commit();
      render();
    }

    function renderHp(d) {
      const kids = d.players.map(p => el("div", { class: "hp-row" + (p.mad ? " mad" : "") },
        el("span", { class: "nm", text: nameOf(p.name) }),
        pips(p),
        el("button", { type: "button", class: "small", "data-key": p.id + "-", text: "−1", disabled: p.cur == null || !!d.result,
                       "aria-label": t("{name} の恐怖耐久値を 1 減らす", { name: nameOf(p.name) }), onclick: () => addHp(p.id, -1) }),
        el("button", { type: "button", class: "small", "data-key": p.id + "+", text: "+1", disabled: p.cur == null || !!d.result,
                       "aria-label": t("{name} の恐怖耐久値を 1 増やす", { name: nameOf(p.name) }), onclick: () => addHp(p.id, 1) })));
      if (!d.players.length) kids.push(el("p", { class: "desc", text: t("PL を足すと、ここに出ます。") }));
      rebuild($("#hpList"), kids);
    }

    function reveal(id) {
      state.events.push({ type: "reveal", id: M.newId(state, "e"), kw: id });
      commit();
      render();
      status(t("キーワードをひとつ公開しました。"));
    }

    function renderKeywordPlay(d) {
      const kids = d.keywords.map(k => {
        let tail;
        if (k.fixed) tail = el("span", { class: "state", text: t("→「{to}」（{name}）", { to: k.to, name: nameOf(k.by) }) });
        else if (k.shown) tail = el("span", { class: "state", text: t("公開した") });
        else tail = el("button", { type: "button", class: "small", "data-key": k.id, text: t("公開"), disabled: !!d.result,
                                   "aria-label": t("「{word}」を PL に公開する", { word: k.word }), onclick: () => reveal(k.id) });
        return el("li", { class: k.fixed ? "fixed" : null }, el("span", { class: "word", text: k.word }), tail);
      });
      if (!d.keywords.length) kids.push(el("li", {}, el("span", { class: "state", text: t("「怪談」タブでキーワードを決めてください。") })));
      rebuild($("#kwPlay"), kids);
    }

    function endStory(scary) {
      if (M.derive(state).result) return;
      state.events.push({ type: "end", id: M.newId(state, "e"), scary });
      commit();
      render();
      status(M.resultText(ui.d.result));
    }

    function newGame() {
      if (!state.events.length) return;
      if (!confirm(t("判定と恐怖耐久値の記録を消して、同じ怪談と参加者で始め直します。よろしいですか？"))) return;
      state.events = [];
      commit();
      $("#from").value = ""; $("#to").value = ""; ui.kwChosen = false;
      render();
      status(t("新しいゲームを始めました。"));
    }

    // ---- left: the story tab

    function fillInputs() {
      $("#title").value = state.story.title;
      $("#text").value = state.story.text;
      $("#memo").value = state.story.memo;
      $("#showTitle").checked = state.story.showTitle;
      $("#showCount").checked = state.story.showCount;
    }

    function addKeyword(raw) {
      const word = clean(raw || "");
      if (!word) { status(t("足すキーワードを入れてください。"), true); return false; }
      if (state.story.keywords.some(k => k.word === word)) { status(t("「{word}」はもうキーワードにあります。", { word }), true); return false; }
      if (state.story.keywords.length >= M.LIMITS.keywords) { status(t("キーワードは {n} 個までです。", { n: M.LIMITS.keywords }), true); return false; }
      state.story.keywords.push({ id: M.newId(state, "k"), word });
      commit();
      render();
      status(t("キーワード「{word}」を足しました。", { word }));
      return true;
    }

    function removeKeyword(id) {
      const k = state.story.keywords.find(x => x.id === id);
      if (!k) return;
      state.story.keywords = state.story.keywords.filter(x => x.id !== id);
      commit();
      render();
      status(t("キーワード「{word}」を消しました。", { word: k.word }));
    }

    function renderChips(d) {
      const segs = M.segments(state.story.text, []);
      const kids = d.keywords.map(k => {
        const n = M.countIn(segs, k.word);
        return el("li", { class: n ? null : "absent" },
          el("span", { text: k.word }),
          el("small", { text: n ? t("×{n}", { n }) : t("本文にない") }),
          el("button", { type: "button", "data-key": k.id, text: "×", "aria-label": t("キーワード「{word}」を消す", { word: k.word }),
                         onclick: () => removeKeyword(k.id) }));
      });
      rebuild($("#chips"), kids);
      $("#kwCount").textContent = d.keywords.length ? t("キーワードは {n} 個です（基本は 10 個）。", { n: d.keywords.length })
        : t("本文の中で言葉を選んで「本文で選んだ言葉を足す」を押すか、上の欄に打って足します。");
    }

    function fillSamples() {
      const sel = $("#sample");
      sel.replaceChildren(...S.list(lang).map(s => el("option", { value: s.key, text: s.title })));
    }

    function loadSample() {
      const s = S.get($("#sample").value, lang);
      if (!s) return;
      const busy = state.story.text.trim() || state.story.keywords.length || state.events.length;
      if (busy && !confirm(t("いまの本文・キーワード・記録を、見本の怪談「{title}」に置き換えます。よろしいですか？", { title: s.title }))) return;
      state.story.title = s.title;
      state.story.text = s.text;
      state.story.keywords = s.keywords.map(word => ({ id: M.newId(state, "k"), word }));
      state.events = [];
      commit();
      fillInputs();
      $("#from").value = ""; $("#to").value = ""; ui.kwChosen = false;
      render();
      status(t("見本の怪談「{title}」を読み込みました。", { title: s.title }));
    }

    // ---- left: the players tab

    function freeNumber() {
      for (let n = 1; n <= M.FACES; n++) if (!state.players.some(p => p.num === n)) return n;
      return 1;
    }

    function addPlayer() {
      if (state.players.length >= M.LIMITS.players) { status(t("PL は {n} 人までです。", { n: M.LIMITS.players }), true); return; }
      state.players.push({ id: M.newId(state, "p"), name: t("PL{n}", { n: state.players.length + 1 }), job: "", hp: null, num: freeNumber() });
      commit();
      renderPlayerRows();
      render();
      const rows = $$("#plRows .pl-row");
      const input = rows.length && rows[rows.length - 1].querySelector("input");
      if (input) { input.focus(); input.select(); }
    }

    function removePlayer(id) {
      const p = state.players.find(x => x.id === id);
      if (!p) return;
      const used = state.events.some(ev => ev.by === id || ev.pl === id);
      if (used && !confirm(t("「{name}」を参加者から消します。この PL の判定は「いなくなった PL」として記録に残ります。よろしいですか？", { name: nameOf(p.name) }))) return;
      state.players = state.players.filter(x => x.id !== id);
      commit();
      renderPlayerRows();
      render();
      status(t("「{name}」を消しました。", { name: nameOf(p.name) }));
    }

    function renderPlayerRows() {
      const rows = state.players.map(p => {
        const name = el("input", { type: "text", value: p.name, maxlength: M.LIMITS.name, placeholder: t("名前"), autocomplete: "off" });
        name.addEventListener("input", () => { p.name = name.value.slice(0, M.LIMITS.name); requestRender(); });
        name.addEventListener("change", () => { p.name = clean(name.value, M.LIMITS.name); name.value = p.name; commit(); render(); });
        const job = el("input", { type: "text", value: p.job, maxlength: M.LIMITS.name, placeholder: t("職業"), autocomplete: "off" });
        job.addEventListener("input", () => { p.job = job.value.slice(0, M.LIMITS.name); requestRender(); });
        job.addEventListener("change", () => { p.job = clean(job.value, M.LIMITS.name); job.value = p.job; commit(); render(); });
        const hp = el("input", { type: "number", min: 0, max: M.LIMITS.hp, step: 1, value: p.hp == null ? "" : String(p.hp), placeholder: "?" });
        // Numbers only on "change": typing "12" must not count as 1 first.
        hp.addEventListener("change", () => {
          const n = Math.round(Number(hp.value));
          p.hp = hp.value.trim() === "" || !Number.isFinite(n) ? null : Math.min(M.LIMITS.hp, Math.max(0, n));
          hp.value = p.hp == null ? "" : String(p.hp);
          commit();
          render();
        });
        const num = el("select", {}, ...Array.from({ length: M.FACES }, (x, i) => el("option", { value: String(i + 1), text: String(i + 1) })));
        num.value = String(p.num);
        num.addEventListener("change", () => { p.num = Number(num.value); commit(); render(); });
        return el("div", { class: "pl-row", "data-id": p.id },
          el("label", {}, el("span", { text: t("名前") }), name),
          el("label", {}, el("span", { text: t("職業") }), job),
          el("label", {}, el("span", { text: t("恐怖耐久値") }), hp),
          el("label", {}, el("span", { text: t("数字") }), num),
          el("button", { type: "button", class: "small del", text: "×", "aria-label": t("「{name}」を消す", { name: nameOf(p.name) }),
                         onclick: () => removePlayer(p.id) }));
      });
      if (!rows.length) rows.push(el("p", { class: "desc", text: t("まだ PL がいません。「PL を足す」で、遊ぶ人数ぶん足してください。") }));
      $("#plRows").replaceChildren(...rows);
      $("#addPl").disabled = state.players.length >= M.LIMITS.players;
    }

    const paletteLine = p => t("1D6!={num} 修正判定", { num: p.num });

    function renderPlayerNotes(d) {
      const warn = [];
      for (let n = 1; n <= M.FACES; n++) {
        const same = d.players.filter(p => p.num === n);
        if (same.length > 1) warn.push(t("数字 {num} が重なっています: {names}", { num: n, names: same.map(p => nameOf(p.name)).join(t("、")) }));
      }
      const empty = d.players.filter(p => p.hp == null);
      if (empty.length) warn.push(t("恐怖耐久値が空です: {names}", { names: empty.map(p => nameOf(p.name)).join(t("、")) }));
      const node = $("#plWarn");
      node.hidden = !warn.length;
      node.textContent = warn.join(" ");

      const kids = d.players.map(p => el("div", {},
        el("span", { class: "nm", text: nameOf(p.name) }),
        el("code", { text: paletteLine(p) }),
        el("button", { type: "button", class: "small", "data-key": p.id, text: t("コピー"),
                       "aria-label": t("{name} のチャットパレットの行をコピー", { name: nameOf(p.name) }),
                       onclick: () => copyText(paletteLine(p), t("{name} のチャットパレットの行をコピーしました。", { name: nameOf(p.name) })) })));
      if (!kids.length) kids.push(el("p", { class: "desc", text: t("PL を足すと、ここに一人ずつの行が出ます。") }));
      rebuild($("#palette"), kids);
    }

    // ---- left: saving

    function safeName(name) {
      return (name || t("怪談白物語")).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 60);
    }

    function saveProject() {
      saveNow();
      const blob = new Blob([JSON.stringify({ app: M.APP, version: M.VERSION, state }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = el("a", { href: url, download: safeName(state.story.title) + ".hakumonogatari.json" });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status(t("ファイルに保存しました。"));
    }

    function openProject(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        let data = null;
        try { data = JSON.parse(String(reader.result)); } catch (err) { data = null; }
        if (!data || data.app !== M.APP || !data.state) { status(t("このツールのファイルではありません。"), true); return; }
        state = M.normalize(data.state);
        commit();
        $("#from").value = ""; $("#to").value = ""; ui.who = null; ui.kwChosen = false;
        fillInputs();
        renderPlayerRows();
        render();
        status(t("「{name}」を開きました。", { name: file.name }));
      };
      reader.onerror = () => status(t("ファイルを読めませんでした。"), true);
      reader.readAsText(file);
    }

    function resetAll() {
      if (!confirm(t("本文・キーワード・参加者・記録をすべて消して、最初の状態に戻します。よろしいですか？"))) return;
      state = M.defaultState();
      commit();
      $("#from").value = ""; $("#to").value = ""; ui.who = null; ui.kwChosen = false;
      fillInputs();
      renderPlayerRows();
      render();
      status(t("最初の状態に戻しました。"));
    }

    // ---- right: the score, the story, the chat, the record

    function renderScore(d) {
      const boxes = el("span", { class: "boxes", "aria-hidden": "true" });
      const order = [...d.keywords.filter(k => k.fixed), ...d.keywords.filter(k => !k.fixed && k.shown), ...d.keywords.filter(k => !k.fixed && !k.shown)];
      for (const k of order) boxes.append(el("i", { class: k.fixed ? "on" : k.shown ? "shown" : null }));
      const kids = [el("div", { class: "track" }, el("span", { class: "label", text: t("直したキーワード") }), el("b", { text: d.fixed + " / " + d.total }), boxes)];
      kids.push(d.players.length ? el("div", { class: "cards" }, ...d.players.map(playerCard))
        : el("p", { class: "empty", text: t("「参加者」タブで PL を足すと、ここに恐怖耐久値が出ます。") }));
      if (d.result) kids.push(el("p", { class: "banner " + d.result, text: M.resultText(d.result) }));
      $("#score").replaceChildren(...kids);
    }

    function renderStory(d) {
      const box = $("#story");
      box.classList.toggle("hide-orig", !$("#showOrig").checked);
      if (!state.story.text.trim()) {
        box.replaceChildren(el("p", { class: "empty", text: t("「怪談」タブで本文を書くか貼ると、ここに出ます。見本の怪談も読み込めます。") }));
        return;
      }
      const open = d.keywords.filter(k => !k.fixed).map(k => k.word);
      const nodes = [];
      for (const seg of M.segments(state.story.text, d.swaps)) {
        if (seg.swap) {
          nodes.push(el("span", { class: "swap" + (seg.kw ? " kw" : "") }, el("del", { text: seg.orig }), el("ins", { text: seg.cur })));
          continue;
        }
        for (const piece of M.markWords(seg.cur, open)) nodes.push(piece.word ? el("mark", { text: piece.text }) : document.createTextNode(piece.text));
      }
      box.replaceChildren(...nodes);
    }

    // A word chosen in the story goes into the field of the tab that is open: a new keyword on the story tab,
    // the word being corrected anywhere else. Then the next field gets the focus, except while a word is being
    // chosen with a finger: there the focus would drop the selection and open the keyboard.
    function pickFromStory(ev) {
      const box = $("#story"), sel = getSelection();
      let word = sel && !sel.isCollapsed && box.contains(sel.anchorNode) && box.contains(sel.focusNode) ? sel.toString() : "";
      if (!word && ev && ev.type === "click") {
        const hit = ev.target.closest && ev.target.closest("mark, ins");
        if (hit && box.contains(hit)) word = hit.textContent;
      }
      // A long selection is a stroke of the mouse across the text, not a word.
      word = word.replace(/\s+/g, " ").trim();
      if (!word || word.length > M.LIMITS.word) return;
      // Beside the story the fields are in view already; on a narrow screen they are above it, so go there.
      const goTo = field => { if (ev) field.focus({ preventScroll: matchMedia("(min-width: 861px)").matches }); };
      if (currentTab() === "story") {
        $("#newKw").value = word;
        goTo($("#newKw"));
        status(t("「{word}」を、足すキーワードの欄に入れました。", { word }));
        return;
      }
      $("#from").value = word;
      ui.kwChosen = false;
      if (currentTab() !== "play") switchTab("play");
      renderKeywordChoice(ui.d);
      renderWhy(ui.d);
      goTo($("#to"));
      status(t("「{word}」を「どの言葉を」に入れました。", { word }));
    }

    // Pressing and holding a word on a touch screen selects it, with no mouseup or click after it: only the
    // selection changes, also while its handles are dragged.
    function wireTouchPick() {
      let touching = false, timer = 0;
      $("#story").addEventListener("pointerdown", ev => { touching = ev.pointerType === "touch"; });
      document.addEventListener("selectionchange", () => {
        if (!touching) return;
        clearTimeout(timer);
        timer = setTimeout(() => pickFromStory(null), 350);
      });
    }

    function renderLast(d) {
      const node = $("#lastLine"), step = d.steps[d.steps.length - 1];
      node.classList.toggle("empty", !step);
      node.textContent = step ? M.lineOf(step, { showCount: state.story.showCount }) : t("判定をすると、ここにチャットに貼る文が出ます。");
    }

    function renderLog(d) {
      const items = d.steps.map(step => el("li", { text: M.lineOf(step, { showCount: true }) }));
      $("#log").replaceChildren(...items);
      $("#log").hidden = !items.length;
      let empty = $("#logEmpty");
      if (!items.length && !empty) {
        empty = el("p", { class: "empty", id: "logEmpty", text: t("まだ記録はありません。") });
        $("#log").after(empty);
      } else if (items.length && empty) empty.remove();
      $("#copyLog").disabled = !items.length;
    }

    function sharePublic(d) {
      const json = JSON.stringify(M.publicState(state, d));
      if (json === lastPublic) return;
      lastPublic = json;
      storageSet(PUBLIC_KEY, json);
    }

    function openPlayersScreen() {
      const url = location.pathname + "?view=pl&lang=" + encodeURIComponent(lang);
      const win = window.open(url, KEY + "-players", "popup,width=980,height=760");
      if (!win) { status(t("新しい窓を開けませんでした。ブラウザのポップアップの設定を確かめてください。"), true); return; }
      status(t("PL 用の画面を開きました。画面共有では、その窓だけを共有してください。"));
    }

    // ---------------------------------------------------------------- tabs

    function currentTab() {
      const on = $('[data-tab][aria-selected="true"]');
      return on ? on.dataset.tab : "play";
    }

    function switchTab(name) {
      for (const btn of $$("[data-tab]")) btn.setAttribute("aria-selected", String(btn.dataset.tab === name));
      for (const panel of $$("[data-tab-panel]")) panel.hidden = panel.dataset.tabPanel !== name;
      storageSet(TAB_KEY, name);
    }

    function wireTabs() {
      for (const btn of $$("[data-tab]")) btn.addEventListener("click", () => switchTab(btn.dataset.tab));
      // Arrow keys / Home / End move between the tabs, as in the WAI-ARIA tabs pattern.
      $(".tabbar").addEventListener("keydown", ev => {
        const tabs = $$("[data-tab]"), i = tabs.indexOf(document.activeElement);
        const next = i < 0 ? undefined : { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[ev.key];
        if (next === undefined) return;
        ev.preventDefault();
        const tab = tabs[(next + tabs.length) % tabs.length];
        tab.focus();
        switchTab(tab.dataset.tab);
      });
      const saved = storageGet(TAB_KEY);
      if (saved && $(`[data-tab="${saved}"]`)) switchTab(saved);
    }

    // ---------------------------------------------------------------- wiring

    wireTabs();
    fillSamples();
    fillInputs();
    $("#showOrig").checked = storageGet(ORIG_KEY) !== "0";

    $("#roll").addEventListener("click", () => judge(rollD6()));
    for (const btn of $$("[data-face]")) btn.addEventListener("click", () => judge(Number(btn.dataset.face)));
    $("#from").addEventListener("input", () => { ui.kwChosen = false; renderKeywordChoice(ui.d); renderWhy(ui.d); });
    $("#to").addEventListener("input", () => renderWhy(ui.d));
    $("#kw").addEventListener("change", () => { ui.kw = $("#kw").value || null; ui.kwChosen = true; renderKeywordChoice(ui.d); });
    $("#endScary").addEventListener("click", () => endStory(true));
    $("#endSafe").addEventListener("click", () => endStory(false));
    $("#newGame").addEventListener("click", newGame);

    $("#loadSample").addEventListener("click", loadSample);
    $("#title").addEventListener("input", () => { state.story.title = $("#title").value.slice(0, M.LIMITS.title); requestRender(); });
    $("#title").addEventListener("change", () => { state.story.title = clean($("#title").value, M.LIMITS.title); $("#title").value = state.story.title; commit(); render(); });
    $("#text").addEventListener("input", () => { state.story.text = $("#text").value.slice(0, M.LIMITS.text); requestRender(); });
    $("#text").addEventListener("change", () => { commit(); render(); });
    $("#memo").addEventListener("input", () => { state.story.memo = $("#memo").value.slice(0, M.LIMITS.memo); scheduleSave(); });
    $("#memo").addEventListener("change", () => { commit(); updateUndo(); });
    $("#showTitle").addEventListener("change", () => { state.story.showTitle = $("#showTitle").checked; commit(); render(); });
    $("#showCount").addEventListener("change", () => { state.story.showCount = $("#showCount").checked; commit(); render(); });
    $("#addKw").addEventListener("click", () => { if (addKeyword($("#newKw").value)) $("#newKw").value = ""; });
    $("#newKw").addEventListener("keydown", ev => {
      // Not the Enter that confirms the Japanese input method.
      if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); if (addKeyword($("#newKw").value)) $("#newKw").value = ""; }
    });
    $("#kwFromText").addEventListener("click", () => {
      const area = $("#text"), word = area.value.slice(area.selectionStart, area.selectionEnd);
      if (!clean(word)) { status(t("本文の中で、キーワードにする言葉を選んでから押してください。"), true); return; }
      addKeyword(word);
    });

    $("#addPl").addEventListener("click", addPlayer);
    $("#saveProject").addEventListener("click", saveProject);
    $("#openProject").addEventListener("click", () => $("#projectFile").click());
    $("#projectFile").addEventListener("change", () => { openProject($("#projectFile").files[0]); $("#projectFile").value = ""; });
    $("#resetAll").addEventListener("click", resetAll);

    $("#openPl").addEventListener("click", openPlayersScreen);
    $("#showOrig").addEventListener("change", () => { storageSet(ORIG_KEY, $("#showOrig").checked ? "1" : "0"); renderStory(ui.d); });
    $("#undo").addEventListener("click", undo);
    $("#redo").addEventListener("click", redo);
    $("#story").addEventListener("mouseup", pickFromStory);
    $("#story").addEventListener("click", pickFromStory);
    $("#story").addEventListener("keyup", pickFromStory);
    wireTouchPick();
    $("#copyLast").addEventListener("click", () => {
      const step = ui.d.steps[ui.d.steps.length - 1];
      copyText(step ? M.lineOf(step, { showCount: state.story.showCount }) : "", t("いまの結果をコピーしました。チャットに貼れます。"));
    });
    $("#copySummary").addEventListener("click", () => copyText(M.summaryText(state, ui.d), t("経過をコピーしました。チャットに貼れます。")));
    $("#copyLog").addEventListener("click", () => copyText(M.logText(state, ui.d), t("記録をコピーしました。")));

    document.addEventListener("keydown", ev => {
      const target = ev.target, tag = target && target.tagName;
      // Inside the text and number fields, Ctrl+Z belongs to the field.
      if (tag === "TEXTAREA" || (tag === "INPUT" && /^(text|number|search)$/.test(target.type))) return;
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
      const k = ev.key.toLowerCase();
      if (k === "z" && !ev.shiftKey) { ev.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && ev.shiftKey)) { ev.preventDefault(); redo(); }
    });

    renderPlayerRows();
    render();
    status(restored ? t("前回の続きを読み込みました。") : t("準備ができました。「怪談」タブで本文を入れるか、見本の怪談を読み込んでください。"));
  }

  // ================================================================ the players' screen (?view=pl)

  function startPlayersScreen() {
    document.title = t("PL 用の画面 | 怪談白物語 進行ボード");
    $("#plView").hidden = false;
    let lastId = null;

    function read() {
      let data = null;
      try { data = JSON.parse(storageGet(PUBLIC_KEY) || "null"); } catch (err) { data = null; }
      return data && typeof data === "object" && data.app === M.APP ? data : null;
    }

    const str = value => (typeof value === "string" ? value : "");
    const list = value => (Array.isArray(value) ? value.filter(x => x && typeof x === "object") : []);

    function lastBox(step, showCount) {
      if (!step || step.kind !== "check") {
        return el("div", { class: "pl-box pl-last" },
          el("div", { class: "pl-die", text: "?" }),
          el("div", {}, el("p", { class: "pl-verdict", text: t("指摘を待っています") }),
            el("p", { class: "pl-sub", text: t("怖い話をさえぎって、言葉を直そう。") })));
      }
      const ok = step.ok === true;
      const details = M.checkDetails(step, showCount);
      return el("div", { class: "pl-box pl-last " + (ok ? "ok" : "ng") + (step.id !== lastId ? " pop" : "") },
        el("div", { class: "pl-die", text: String(Number(step.face) || "?") }),
        el("div", {},
          el("p", { class: "pl-verdict", text: ok ? t("修正成功！") : t("修正失敗……") }),
          el("p", { class: "pl-words", text: t("「{from}」→「{to}」", { from: str(step.from), to: str(step.to) }) }),
          el("p", { class: "pl-sub", text: [nameOf(step.name), ...details].join(" / ") })));
    }

    function keywordsBox(data) {
      const items = [];
      for (const k of list(data.fixed)) {
        items.push(el("li", {}, t("「{word}」→「{to}」", { word: str(k.word), to: str(k.to) }), " ", el("span", { class: "by", text: nameOf(k.by) })));
      }
      for (const k of list(data.shown)) items.push(el("li", { class: "hint", text: t("「{word}」（公開・まだ直していない）", { word: str(k.word) }) }));
      if (data.showCount && Number(data.hidden) > 0) items.push(el("li", { class: "q", text: t("？？？ × {n}", { n: Number(data.hidden) }) }));
      if (!items.length) items.push(el("li", { class: "q", text: t("まだありません") }));
      const count = data.showCount ? list(data.fixed).length + " / " + (Number(data.total) || 0) : String(list(data.fixed).length);
      const box = el("section", { class: "pl-box" }, el("h2", {}, el("span", { text: t("直したキーワード") }), el("b", { text: count })), el("ol", { class: "pl-list" }, items));
      const swaps = list(data.swaps);
      if (swaps.length) {
        box.append(el("h2", { class: "later" }, el("span", { text: t("ほかに書き換えた言葉") })),
          el("ul", { class: "pl-list small" }, swaps.map(s => el("li", {}, t("「{word}」→「{to}」", { word: str(s.from), to: str(s.to) }), " ", el("span", { class: "by", text: nameOf(s.by) })))));
      }
      return box;
    }

    function playersBox(data) {
      const players = list(data.players).map(p => ({ name: str(p.name), job: str(p.job), num: Number(p.num) || 1,
        hp: Number.isFinite(p.hp) ? p.hp : null, cur: Number.isFinite(p.cur) ? p.cur : null, mad: p.mad === true }));
      return el("section", { class: "pl-box" }, el("h2", {}, el("span", { text: t("プレイヤー") })),
        players.length ? el("div", { class: "pl-players" }, players.map(playerCard)) : el("p", { class: "pl-sub", text: t("まだいません") }));
    }

    function recentBox(data) {
      const steps = list(data.steps);
      if (!steps.length) return null;
      return el("section", { class: "pl-box" }, el("h2", {}, el("span", { text: t("これまでの流れ") })),
        el("ol", { class: "pl-list small" }, steps.map(step => el("li", { text: M.lineOf(step, { showCount: !!data.showCount }) }))));
    }

    function draw() {
      const data = read();
      $("#plWait").hidden = !!data;
      $("#plBody").hidden = !data;
      if (!data) { $("#plTitle").textContent = ""; return; }
      const result = RESULTS.includes(data.result) ? data.result : null;
      $("#plTitle").textContent = str(data.title);
      $("#plCandle").classList.toggle("out", result === "gm-mad" || result === "gm-story");
      const last = data.last && typeof data.last === "object" ? data.last : null;
      $("#plBody").replaceChildren(...[
        result ? el("p", { class: "banner pl-result " + result, text: M.resultText(result) }) : null,
        lastBox(last, !!data.showCount),
        el("div", { class: "pl-grid" }, keywordsBox(data), playersBox(data)),
        recentBox(data),
      ].filter(Boolean));
      lastId = last ? last.id : null;
    }

    window.addEventListener("storage", ev => { if (ev.key === PUBLIC_KEY || ev.key === null) draw(); });
    draw();
  }
})();
