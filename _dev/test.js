#!/usr/bin/env node
/*
 * _dev/test.js - checks for model.v1.js and stories.v1.js (no browser needed).
 *
 *   node _dev/test.js
 *
 * The sample stories (every keyword is in its story, in all three languages), play worked out from events
 * (corrections, failures, madness, the GM's ruling, the end), the story as it reads after corrections,
 * reading broken saved data, and that the players' screen never gets the story, the memo or a keyword
 * that has not been corrected or shown.
 */
"use strict";
const path = require("path");
const assert = require("assert");

global.window = {};
require(path.join(__dirname, "..", "stories.v1.js"));
require(path.join(__dirname, "..", "model.v1.js"));
const M = window.HakuModel, S = window.HakuStories;

let checks = 0;
const ok = (cond, message) => { assert.ok(cond, message); checks++; };
const eq = (a, b, message) => { assert.deepStrictEqual(a, b, message); checks++; };

// ---- sample stories
for (const key of S.keys()) {
  for (const lang of S.languages) {
    const s = S.get(key, lang);
    ok(s && s.title && s.text, `${key}/${lang}: has a title and a text`);
    eq(s.keywords.length, 10, `${key}/${lang}: ten keywords`);
    eq(new Set(s.keywords).size, 10, `${key}/${lang}: keywords are unique`);
    const segs = M.segments(s.text, []);
    for (const w of s.keywords) ok(M.countIn(segs, w) > 0, `${key}/${lang}: "${w}" is in the story`);
    // The title is shown to the players: it must not give a keyword away.
    for (const w of s.keywords) ok(!M.indexesOf(s.title, w).length, `${key}/${lang}: the title does not contain "${w}"`);
    // No keyword sits only inside another keyword (it could never be marked on its own).
    for (const w of s.keywords) {
      const alone = M.markWords(s.text, s.keywords).some(p => p.word === w);
      ok(alone, `${key}/${lang}: "${w}" is marked somewhere`);
    }
  }
}

// ---- a game
function game() {
  const st = M.defaultState();
  const s = S.get("steps", "ja");
  st.story.title = s.title;
  st.story.text = s.text;
  st.story.memo = "GM だけのメモ";
  st.story.keywords = s.keywords.map(word => ({ id: M.newId(st, "k"), word }));
  st.players = [
    { id: M.newId(st, "p"), name: "あお", job: "職業A", hp: 2, num: 3 },
    { id: M.newId(st, "p"), name: "きい", job: "", hp: 1, num: 5 },
  ];
  return st;
}
const kwId = (st, word) => st.story.keywords.find(k => k.word === word).id;
const check = (st, by, from, to, face, kw) => {
  const p = st.players[by];
  st.events.push({ type: "check", id: M.newId(st, "e"), by: p.id, from, to, kw: kw || null, face, ok: face !== p.num, force: false });
};

{
  const st = game();
  check(st, 0, "鏡", "おにぎり", 1, kwId(st, "鏡"));
  let d = M.derive(st);
  eq(d.fixed, 1, "a success on a keyword corrects it");
  eq(d.steps[0].keyword, true, "the record says it was a keyword");
  eq(d.steps[0].left, 9, "nine left");
  const segs = M.segments(st.story.text, d.swaps);
  ok(segs.some(x => x.swap && x.orig === "鏡" && x.cur === "おにぎり" && x.kw), "the story reads おにぎり where 鏡 was");
  eq(M.countIn(segs, "鏡"), 0, "no 鏡 left in the story");
  eq(M.countIn(segs, "おにぎり"), M.countIn(M.segments(st.story.text, []), "鏡"), "every 鏡 was replaced");

  check(st, 0, "踊り場", "ダンスホール", 6, null);
  d = M.derive(st);
  eq(d.fixed, 1, "a success on another word is not a keyword");
  eq(d.steps[1].keyword, false, "the record says it was not a keyword");

  check(st, 0, "おにぎり", "梅干し", 2, null);
  d = M.derive(st);
  const chain = M.segments(st.story.text, d.swaps).find(x => x.swap && x.orig === "鏡");
  eq(chain.cur, "梅干し", "a replaced word can be replaced again, keeping the original");

  check(st, 0, "足音", "拍手", 3, kwId(st, "足音"));   // failure: 3 is あお's number
  d = M.derive(st);
  eq(d.fixed, 1, "a failure corrects nothing");
  eq(d.steps[3].keyword, null, "a failure does not tell whether it was a keyword");
  eq(d.players[0].cur, 1, "a failure costs one fear point");
  eq(d.lastCheck.ok, false, "the last check is the failure");

  st.events[st.events.length - 1].force = true;     // the GM lets it through anyway
  d = M.derive(st);
  eq(d.fixed, 2, "the GM's ruling corrects the keyword");
  eq(d.players[0].cur, 1, "the fear point stays lost");

  st.events.push({ type: "reveal", id: M.newId(st, "e"), kw: kwId(st, "名前") });
  d = M.derive(st);
  ok(d.keywords.find(k => k.word === "名前").shown, "a keyword can be shown");

  check(st, 1, "裸足", "長靴", 5, kwId(st, "裸足"));   // きい fails and goes mad
  d = M.derive(st);
  ok(d.players[1].mad && d.steps[d.steps.length - 1].mad, "at 0 a player goes mad");
  eq(d.result, null, "one player left: no result yet");

  st.events.push({ type: "hp", id: M.newId(st, "e"), pl: st.players[1].id, d: 1 });
  d = M.derive(st);
  ok(!d.players[1].mad && d.steps[d.steps.length - 1].back, "a fear point back brings the player back");

  st.events.push({ type: "hp", id: M.newId(st, "e"), pl: st.players[1].id, d: -1 });
  check(st, 0, "西階段", "東階段", 3, kwId(st, "西階段"));
  d = M.derive(st);
  eq(d.result, "gm-mad", "every player mad: the GM wins");
  eq(d.steps[d.steps.length - 1].kind, "result", "the record ends with the result");

  check(st, 0, "午前零時", "正午", 1, kwId(st, "午前零時"));
  eq(M.derive(st).steps.filter(s => s.kind === "check").length, d.steps.filter(s => s.kind === "check").length, "nothing happens after the end");
}

{
  const st = game();
  for (const k of st.story.keywords) check(st, 0, k.word, "なにか" + k.word.length, 1, k.id);
  const d = M.derive(st);
  eq(d.fixed, 10, "every keyword corrected");
  eq(d.result, "pl", "the players win");
}

{
  const st = game();
  st.events.push({ type: "end", id: M.newId(st, "e"), scary: true });
  eq(M.derive(st).result, "gm-story", "told to the end and still scary: the GM wins");
  st.events[0].scary = false;
  eq(M.derive(st).result, "draw", "told to the end and no longer scary: a draw");
}

// ---- guessing the keyword, finding words
{
  const kws = [{ id: "k1", word: "赤いスカート", fixed: false }, { id: "k2", word: "鏡", fixed: false }, { id: "k3", word: "手鏡の箱", fixed: false }];
  eq(M.guessKeyword(kws, "鏡"), { id: "k2", how: "same" }, "the same word");
  eq(M.guessKeyword(kws, "スカート"), { id: "k1", how: "near" }, "a part of one keyword");
  eq(M.guessKeyword(kws, "手鏡").how, "many", "a part that overlaps two keywords");
  eq(M.guessKeyword(kws, "幽霊"), { id: null, how: "none" }, "no keyword");
  eq(M.indexesOf("Grandma told grandma", "grandma"), [0, 13], "letters without case");
  eq(M.markWords("abcd", ["bc", "abc"]).map(p => p.word), ["abc", null], "the longer word wins where two start together");
}

// ---- reading broken data
{
  eq(M.normalize(null), M.defaultState(), "null gives the first state");
  eq(M.normalize("nonsense"), M.defaultState(), "a string gives the first state");
  const st = M.normalize({
    story: { title: "  a\n b ", text: "x\r\ny", keywords: [{ id: "k1", word: "鏡" }, { id: "k1", word: "鏡" }, { id: "k1", word: "影" }, "", { word: 3 }] },
    players: [{ id: "p2", name: "A", hp: "7", num: 9 }, { id: "bad", name: "B", hp: "", num: 0 }, null],
    events: [{ type: "check", id: "e5", by: "p2", from: "鏡", to: "", face: 2, ok: true }, { type: "check", id: "e5", by: "p2", from: "鏡", to: "餅", face: 2, ok: true },
             { type: "hp", pl: "p2", d: 0 }, { type: "nope" }, { type: "end", scary: "yes" }],
    seq: 2,
  });
  eq(st.story.title, "a b", "a title is one line");
  eq(st.story.text, "x\ny", "line ends are \\n");
  eq(st.story.keywords.map(k => k.word), ["鏡", "影", "3"], "keywords: no duplicates, no empty ones");
  eq(new Set([...st.story.keywords, ...st.players, ...st.events].map(x => x.id)).size, st.story.keywords.length + st.players.length + st.events.length, "ids are unique");
  eq(st.players.map(p => [p.hp, p.num]), [[7, 6], [null, 1]], "fear points and numbers are kept in range");
  eq(st.events.map(e => e.type), ["check", "end"], "broken events are dropped");
  eq(st.events[1].scary, false, "only true means scary");
  ok(st.seq > Math.max(...[...st.story.keywords, ...st.players, ...st.events].map(x => Number(x.id.slice(1)))), "seq is above every id");
}

// ---- the players' screen and the texts
{
  const st = game();
  check(st, 0, "鏡", "おにぎり", 1, kwId(st, "鏡"));
  check(st, 0, "踊り場", "ダンスホール", 6, null);
  check(st, 0, "足音", "拍手", 3, kwId(st, "足音"));
  st.events.push({ type: "reveal", id: M.newId(st, "e"), kw: kwId(st, "名前") });
  const d = M.derive(st);
  const pub = JSON.stringify(M.publicState(st, d));
  ok(!pub.includes(st.story.memo), "no memo");
  ok(!pub.includes("文化祭"), "no story text");
  for (const k of st.story.keywords) {
    if (["鏡", "名前"].includes(k.word)) ok(pub.includes(k.word), `"${k.word}" is shown (corrected or told)`);
    else if (k.word !== "足音") ok(!pub.includes(k.word), `"${k.word}" is not in the players' data`);
  }
  // 足音 was only tried and failed: the players said it themselves, but the screen must not say it is a keyword.
  ok(!JSON.stringify(M.publicState(st, d).fixed).includes("足音") && !JSON.stringify(M.publicState(st, d).shown).includes("足音"), "a failed try is not marked as a keyword");
  st.story.showCount = false;
  const hidden = M.publicState(st, M.derive(st));
  eq([hidden.total, hidden.hidden], [null, null], "the number of keywords can be kept from the players");

  for (const step of d.steps) {
    const line = M.lineOf(step, { showCount: true });
    ok(line && !/[{}]/.test(line), "a record line is filled in: " + line);
  }
  for (const text of [M.summaryText(st, d), M.logText(st, d)]) ok(text && !/[{}]/.test(text), "a text is filled in");
  ok(!M.summaryText(st, d).includes("白い手"), "the summary does not give away keywords");
  ok(!M.logText(st, d).includes("白い手"), "the record does not list the keywords before the end");
  st.events.push({ type: "end", id: M.newId(st, "e"), scary: false });
  ok(M.logText(st, M.derive(st)).includes("白い手"), "after the end the record lists every keyword");
}

console.log(`model and stories: ${checks} checks passed`);
