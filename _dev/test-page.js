// node _dev/test-page.js  - works the pages like a GM and checks what comes out. No server is needed.
// Needs Playwright (npm i playwright; NODE_PATH may point to where it is). CHANNEL=msedge uses the installed Edge.
// The parts run side by side, each in its own browser context. The clipboard is replaced by window.__clip, so a run
// never touches the clipboard of the person at this computer.
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "..");
const URL_ = "http://localhost/hakumonogatari-board/"; // never asked for: the files are handed over from ROOT
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml" };
const STATE = "hakumonogatari-board.state", PUBLIC = "hakumonogatari-board.public";
const JP = /[、-ヿ㐀-鿿！-；＝？-｠]/;
let failed = 0, passed = 0, browser = null;
const errors = [], reports = [];
setTimeout(() => { console.error("timed out"); process.exit(2); }, 90000).unref();

function fakeClipboard() {
  window.__clip = null;
  if (navigator.clipboard) navigator.clipboard.writeText = async text => { window.__clip = text; };
}

async function open(title, opts, query, base) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, locale: "ja-JP", acceptDownloads: true }, opts));
  ctx.setDefaultTimeout(5000);
  await ctx.addInitScript(fakeClipboard);
  if (!base) await ctx.route("http://localhost/**", route => {
    const name = new URL(route.request().url()).pathname.replace("/hakumonogatari-board/", "") || "index.html";
    route.fulfill({ body: fs.readFileSync(path.join(ROOT, name)), contentType: TYPES[path.extname(name)] || "application/octet-stream" });
  });
  const lines = [];
  reports.push({ title, lines });
  const ok = (name, cond, extra) => {
    if (cond) passed++; else failed++;
    lines.push((cond ? "✓ " : "✗ ") + name + (!cond && extra !== undefined ? "\n    " + JSON.stringify(extra) : ""));
  };
  const watch = page => {
    page.on("pageerror", e => errors.push(title + ": " + e));
    page.on("console", m => { if (m.type() === "error") errors.push(title + ": " + m.text()); });
    page.on("dialog", d => d.accept());
    return page;
  };
  const go = async q => { const p = watch(await ctx.newPage()); await p.goto((base || URL_) + (q || "")); return p; };
  const page = await go(query);
  const text = (sel, p) => (p || page).$eval(sel, e => e.textContent);
  return {
    ctx, page, ok, go, watch, text,
    same: (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want }),
    tab: name => page.click(`[data-tab="${name}"]`),
    state: p => (p || page).evaluate(k => JSON.parse(localStorage.getItem(k)), STATE),
    // the sample story and three players: ミナト 3 / number 1, ユキ 4 / number 2, ハル 1 / number 3
    async fill(sample) {
      await page.click('[data-tab="story"]');
      await page.selectOption("#sample", sample || "steps");
      await page.click("#loadSample");
      await page.click('[data-tab="players"]');
      for (const [i, [name, hp]] of [["ミナト", 3], ["ユキ", 4], ["ハル", 1]].entries()) {
        await page.click("#addPl");
        const row = page.locator("#plRows .pl-row").nth(i);
        await row.locator("input").nth(0).fill(name);
        await row.locator("input").nth(2).fill(String(hp));
        await row.locator("input").nth(2).blur();
      }
      await page.click('[data-tab="play"]');
    },
    async correct(who, from, to, face) {
      await page.click(`#who button >> nth=${who}`);
      await page.fill("#from", from);
      await page.fill("#to", to);
      await page.click(`[data-face="${face}"]`);
    },
    close: () => ctx.close(),
  };
}

const parts = {
  async play() {
    const { page, ok, same, text, tab, state, fill, correct, close } = await open("a game from the start to the end");
    ok("empty at first: the die is off, and the page says what to do", await page.isDisabled("#roll") && /「参加者」タブ/.test(await text("#why")));
    ok("the lead says it is unofficial and where the rules are", /非公式/.test(await text("header")) && /ルールブック/.test(await text("header")));
    await fill();
    same("the sample brings ten keywords", await page.$$eval("#kwPlay li", l => l.length), 10);
    same("the players get different numbers", await page.$$eval("#who button small", l => l.map(x => x.textContent)), ["1", "2", "3"]);

    await correct(0, "鏡", "おにぎり", 5);
    ok("a success on a keyword", /【修正成功】ミナト「鏡」→「おにぎり」（出目 5） ★キーワードだった！ 残り 9/.test(await text("#status")), await text("#status"));
    ok("every 鏡 in the story is rewritten", await page.$$eval("#story ins", l => l.length > 1 && l.every(x => x.textContent === "おにぎり")));
    same("the fields are empty again", [await page.inputValue("#from"), await page.inputValue("#to")], ["", ""]);
    await correct(1, "踊り場", "ダンスホール", 4);
    ok("a success on another word", /キーワードではなかった/.test(await text("#status")), await text("#status"));
    await correct(1, "足音", "拍手", 2);
    ok("a failure costs one fear point", /【修正失敗】ユキ.*恐怖耐久値 4 → 3/.test(await text("#status")), await text("#status"));
    same("and leaves the word in the field for the next try", await page.inputValue("#from"), "足音");
    await page.click("#verdict button");
    ok("the GM lets it through", /GM の判断で書き換えた ★キーワードだった！ 残り 8/.test(await text("#status")), await text("#status"));
    await correct(2, "裸足", "長靴", 3);
    ok("at 0 a player goes mad and can no longer correct", /発狂/.test(await text("#status")) && await page.isDisabled("#who button >> nth=2"), await text("#status"));

    await page.click("#undo");
    ok("undo brings the player back", !(await page.isDisabled("#who button >> nth=2")));
    await page.click("#redo");
    ok("redo", await page.isDisabled("#who button >> nth=2"));
    await page.click('#hpList .hp-row >> nth=0 >> button >> nth=0');
    await page.click('#hpList .hp-row >> nth=0 >> button >> nth=0');
    ok("two clicks on −1 make one line", /ミナト の恐怖耐久値 3 → 1$/.test(await text("#lastLine")), await text("#lastLine"));
    await page.click("#kwPlay li:not(.fixed) button >> nth=0");
    ok("a keyword is shown to the players", /【公開】キーワードのひとつは「西階段」/.test(await text("#lastLine")), await text("#lastLine"));
    await page.fill("#from", "手");
    ok("a word that is part of one keyword is guessed", /キーワード「白い手」と一部が重なる/.test(await text("#fromInfo")), await text("#fromInfo"));
    await page.click("#endSafe");
    ok("the end: a draw", /引き分け/.test(await text("#score .banner")) && await page.isDisabled("#roll"), await text("#score"));
    await page.click("#copyLog");
    ok("the record holds the answers after the end", /キーワード（答え合わせ）/.test(await page.evaluate(() => window.__clip)) && /懐中電灯/.test(await page.evaluate(() => window.__clip)));
    await page.click("#newGame");
    same("a new game keeps the story and the players", await page.evaluate(() => [document.querySelectorAll("#kwPlay li.fixed").length, document.querySelectorAll("#who button").length, document.querySelectorAll("#log li").length]), [0, 3, 0]);

    await page.click("#who button >> nth=0");
    await page.fill("#from", "文化祭"); await page.fill("#to", "カラオケ大会");
    await page.click("#roll");
    await page.waitForTimeout(500);
    const ev = (await state()).events[0];
    ok("the page's own die: 1 to 6, and the result follows it", ev && ev.face >= 1 && ev.face <= 6 && ev.ok === (ev.face !== 1), ev);
    await close();
  },

  async playersScreen() {
    const { ctx, page, ok, same, text, tab, fill, correct, go, watch, close } = await open("the players' screen");
    await fill();
    await tab("story");
    await page.fill("#memo", "だれにも見せないメモ");
    await page.locator("#memo").blur();
    await tab("play");
    const [pl] = await Promise.all([ctx.waitForEvent("page"), page.click("#openPl")]);
    watch(pl);
    await pl.waitForSelector("#plBody:not([hidden])");
    ok("the button opens it, and only it is shown", await pl.isVisible("#plView") && !(await pl.isVisible("main")) && !(await pl.isVisible("footer")));
    ok("it names the game, the circle, and says it is unofficial", /怪談白物語.*サークルないつお＠おまじなラジオ.*非公式/.test(await text(".pl-foot", pl)));
    await correct(0, "鏡", "おにぎり", 5);
    await pl.waitForFunction(() => /修正成功/.test(document.querySelector("#plBody").textContent));
    await correct(1, "足音", "拍手", 2);
    await pl.waitForFunction(() => /修正失敗/.test(document.querySelector(".pl-verdict").textContent));
    const seen = await pl.evaluate(k => ({ text: document.querySelector("#plView").textContent, stored: localStorage.getItem(k) }), PUBLIC);
    const secret = ["西階段", "午前零時", "十三段目", "懐中電灯", "裸足", "上履き", "名前", "白い手", "だれにも見せないメモ", "文化祭"];
    same("no story, no memo, no keyword that is still hidden", secret.filter(w => seen.text.includes(w) || seen.stored.includes(w)), []);
    ok("the number of keywords", /1 \/ 10/.test(seen.text) && /？？？ × 9/.test(seen.text));
    await tab("story");
    await page.uncheck("#showCount");
    await pl.waitForFunction(() => !/\/ 10/.test(document.querySelector("#plBody").textContent));
    ok("the number can be kept from the players", !/？？？/.test(await text("#plBody", pl)));
    await tab("play");
    await page.click("#endScary");
    await pl.waitForSelector(".pl-result");
    ok("the GM wins: the candle goes out", await pl.$eval("#plCandle", e => e.classList.contains("out")) && /GM の勝ち/.test(await text(".pl-result", pl)));
    await pl.reload();
    ok("kept over a reload", await pl.isVisible(".pl-result"));
    const alone = await go("?view=pl");
    ok("a second one shows the same", /GM の勝ち/.test(await text("#plBody", alone)));
    await close();

    const other = await open("the players' screen without a board", null, "?view=pl");
    ok("it says what to do", await other.page.isVisible("#plWait") && !(await other.page.isVisible("#plBody")));
    await other.close();
  },

  async saving() {
    const { page, ok, same, text, tab, state, fill, correct, go, close } = await open("saving");
    await fill("laundry");
    await correct(0, "終電", "宇宙船", 4);
    await page.reload();
    same("a change right before a reload is kept", [await page.$$eval("#story ins", l => l.length), await text("#status")], [1, "前回の続きを読み込みました。"]);

    // Two windows of the board: the one closed later, untouched, must not bring its old state back.
    const old = await go();
    await old.waitForTimeout(600);
    await correct(1, "洗濯物", "ぬいぐるみ", 5);
    await page.waitForTimeout(600);
    await old.close({ runBeforeUnload: true });
    await page.waitForTimeout(300);
    same("closing another, untouched window does not undo it", (await state()).events.length, 2);

    await tab("save");
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#saveProject")]);
    const saved = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "haku-test-")), file.suggestedFilename());
    await file.saveAs(saved);
    same("the file is named after the story", file.suggestedFilename(), "深夜のコインランドリー.hakumonogatari.json");
    const data = JSON.parse(fs.readFileSync(saved, "utf8"));
    same("and holds the whole work", [data.app, data.version, data.state.players.length, data.state.events.length], ["hakumonogatari-board", 1, 3, 2]);
    await page.click("#resetAll");
    same("start over: everything is empty", await page.evaluate(() => [document.querySelector("#text").value, document.querySelectorAll("#kwPlay li .word").length, document.querySelectorAll("#who button").length]), ["", 0, 0]);
    await page.setInputFiles("#projectFile", saved);
    await page.waitForFunction(() => document.querySelectorAll("#who button").length === 3);
    ok("the file brings it back", (await page.$$eval("#story ins", l => l.length)) >= 2 && /を開きました/.test(await text("#status")), await text("#status"));
    const wrong = path.join(path.dirname(saved), "other.json");
    fs.writeFileSync(wrong, JSON.stringify({ app: "another-tool", state: {} }));
    await page.setInputFiles("#projectFile", wrong);
    await page.waitForFunction(() => /このツールのファイルではありません/.test(document.querySelector("#status").textContent));
    same("another tool's file changes nothing", await page.$$eval("#who button", l => l.length), 3);
    fs.rmSync(path.dirname(saved), { recursive: true, force: true });
    await close();
  },

  async choosing() {
    const { page, ok, same, text, tab, fill, close } = await open("choosing words with the mouse");
    await fill();
    await page.click("#story mark >> nth=0");
    same("a click on a marked keyword", [await page.inputValue("#from"), await page.evaluate(() => document.activeElement.id)], ["西階段", "to"]);
    const drag = async word => {
      const r = await page.evaluate(w => {
        const walker = document.createTreeWalker(document.querySelector("#story"), NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const n = walker.currentNode, i = n.nodeValue.indexOf(w);
          if (i < 0) continue;
          n.parentElement.scrollIntoView({ block: "center" });
          const range = document.createRange(); range.setStart(n, i); range.setEnd(n, i + w.length);
          const b = range.getBoundingClientRect();
          return { x1: b.left + 1, x2: b.right - 1, y: b.top + b.height / 2 };
        }
      }, word);
      await page.mouse.move(r.x1, r.y); await page.mouse.down(); await page.mouse.move(r.x2, r.y, { steps: 5 }); await page.mouse.up();
    };
    await drag("文化祭");
    same("a word drawn over with the mouse", await page.inputValue("#from"), "文化祭");
    await tab("story");
    await drag("踊り場");
    same("on the story tab it goes to the new keyword", await page.inputValue("#newKw"), "踊り場");
    await page.press("#newKw", "Enter");
    same("Enter adds it", [await page.$$eval("#chips li", l => l.length), await page.inputValue("#newKw")], [11, ""]);
    await page.click("#addKw");
    ok("an empty one is refused, with a reason", /足すキーワードを入れてください/.test(await text("#status")));
    await close();
  },

  async touch() {
    const { ctx, page, ok, same, text, tab, fill, close } = await open("a phone", { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await fill();
    ok("nothing on the page is wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= 375 && innerWidth === 375));
    await page.locator("#story mark").nth(0).scrollIntoViewIfNeeded();
    await page.locator("#story mark").nth(0).tap();
    same("a tap on a marked keyword", await page.inputValue("#from"), "西階段");
    await page.waitForTimeout(400);
    ok("and the next field comes into view", await page.$eval("#to", e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    await page.fill("#from", "");
    await page.locator("#from").blur();

    // Press and hold, as DevTools does it (Playwright has no call for it). mousePressed gets no answer: do not wait for it.
    const cdp = await ctx.newCDPSession(page);
    const at = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.querySelector("#story"), NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const n = walker.currentNode, i = n.nodeValue.indexOf("友人");
        if (i < 0) continue;
        const range = document.createRange(); range.setStart(n, i); range.setEnd(n, i + 2);
        range.startContainer.parentElement.scrollIntoView();
        const stage = document.querySelector("#storyStage"); stage.scrollIntoView({ block: "center" });
        stage.scrollTop += range.getBoundingClientRect().top - stage.getBoundingClientRect().top - stage.clientHeight / 2;
        const b = range.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }
    });
    await cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
    cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", clickCount: 1 }).catch(() => {});
    await page.waitForTimeout(1300);
    cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "left", clickCount: 1 }).catch(() => {});
    await page.waitForTimeout(700);
    const held = await page.evaluate(() => ({ selected: String(getSelection()), from: document.querySelector("#from").value, focus: document.activeElement.id }));
    ok("a word pressed and held goes into the field", held.selected && held.from === held.selected.trim(), held);
    ok("without taking the focus (the selection stays)", held.focus !== "to" && held.focus !== "from", held);
    await close();
  },

  async languages() {
    for (const lang of ["ja", "en", "ko"]) {
      const { page, ok, same, text, tab, go, close } = await open("in " + lang, null, "?lang=" + lang);
      await tab("story");
      await page.selectOption("#sample", "closet");
      await page.click("#loadSample");
      await tab("players");
      for (let i = 0; i < 2; i++) {
        await page.click("#addPl");
        const row = page.locator("#plRows .pl-row").nth(i);
        await row.locator("input").nth(2).fill("3");
        await row.locator("input").nth(2).blur();
      }
      await tab("play");
      const kw = await page.$$eval("#kwPlay .word", l => l.map(x => x.textContent));
      const correct = async (who, from, face) => { await page.click(`#who button >> nth=${who}`); await page.fill("#from", from); await page.fill("#to", "XYZ"); await page.click(`[data-face="${face}"]`); };
      await correct(0, kw[0], 5); await correct(1, "zzz", 5); await correct(1, kw[1], 2);
      await page.click("#verdict button");
      await page.click("#kwPlay li:not(.fixed) button >> nth=0");
      await page.click("#hpList button >> nth=1");
      for (const name of ["story", "players", "save", "play"]) await tab(name);
      for (const id of ["#copyLast", "#copySummary"]) await page.click(id);
      await page.click("#endScary");
      const pl = await go("?view=pl&lang=" + lang);
      const left = p => p.evaluate(source => {
        const JP = new RegExp(source), out = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const n = walker.currentNode, e = n.parentElement;
          if (JP.test(n.nodeValue) && !e.closest("script,style,[data-lang-switch]") && e.getClientRects().length) out.push(n.nodeValue.trim().slice(0, 40));
        }
        return { out, missing: [...window.I18n.missing], title: document.title };
      }, JP.source);
      const a = await left(page), b = await left(pl);
      if (lang === "ja") ok("the page is in Japanese", a.out.length > 20 && b.out.length > 5);
      else same("no text without a translation, and no Japanese left", [a.missing, b.missing, a.out, b.out, JP.test(a.title), JP.test(b.title)], [[], [], [], [], false, false]);
      ok("no gap left unfilled", !/\{\w+\}|undefined|NaN/.test(await text("body", page) + await text("#plView", pl)));
      await close();
    }
  },

  // index.html opened from the folder, without a server
  async fromFolder() {
    const { ctx, page, ok, text, fill, correct, watch, close } = await open("opened as a file", null, "", pathToFileURL(path.join(ROOT, "index.html")).href);
    await fill();
    const [pl] = await Promise.all([ctx.waitForEvent("page"), page.click("#openPl")]);
    watch(pl);
    await pl.waitForSelector("#plBody:not([hidden])");
    await correct(0, "鏡", "おにぎり", 5);
    await pl.waitForFunction(() => /修正成功/.test(document.querySelector("#plBody").textContent));
    ok("the board and the players' screen work together", /1 \/ 10/.test(await text("#plBody", pl)));
    await page.reload();
    ok("the work is kept", /前回の続き/.test(await text("#status")) && (await page.$$eval("#who button", l => l.length)) === 3);
    await close();
  },
};

(async () => {
  browser = await chromium.launch({ channel: process.env.CHANNEL || undefined });
  const only = process.argv.slice(2);
  await Promise.all(Object.entries(parts).filter(([name]) => !only.length || only.includes(name)).map(async ([name, run]) => {
    try { await run(); } catch (err) { failed++; errors.push(name + ": " + (err && err.stack || err)); }
  }));
  await browser.close();
  for (const r of reports) console.log("== " + r.title + "\n" + r.lines.map(l => "  " + l).join("\n"));
  if (errors.length) console.log("== errors\n" + errors.map(e => "  ✗ " + e).join("\n"));
  console.log(`\n${passed} passed, ${failed} failed, ${errors.length} errors`);
  process.exitCode = failed || errors.length ? 1 : 0;
})();
