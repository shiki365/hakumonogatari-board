// _dev/make-ogp.js - ogp.png (1200x630) for the board, with the local Edge (not part of the tool).
//   node _dev/make-ogp.js [http://localhost:8765/hakumonogatari-board/]
// Headless Edge driven over the DevTools protocol, without Playwright. ogp-seed.html plays a short sample game into
// localStorage of a throwaway profile; ogp-card.html then shows the real players' screen from it beside the title, in
// the look of the other tools' cards.
// Needs the folder above this one served at http://localhost:8765 (or pass the address). CAPTURE_DEBUG_PORT changes
// the port Edge listens on.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const TOOL = path.resolve(__dirname, "..");
const EDGE = process.env.EDGE || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = (process.argv[2] || "http://localhost:8765/hakumonogatari-board/").replace(/\/?$/, "/");
const PORT = Number(process.env.CAPTURE_DEBUG_PORT) || 9353;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let ws, nextId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "haku-ogp-"));
  const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-prefers-reduced-motion", "--no-first-run",
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1200,630", "about:blank"], { stdio: "ignore" });
  try {
    let page;
    for (let i = 0; i < 100 && !page; i++) {
      try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page"); } catch (e) { /* starting */ }
      if (!page) await sleep(200);
    }
    if (!page) throw new Error("Edge did not start (port " + PORT + ")");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener("open", r));
    ws.addEventListener("message", ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    });
    await send("Page.enable");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
    await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: BASE + "_dev/ogp-seed.html" }); await sleep(1500);
    await send("Page.navigate", { url: BASE + "_dev/ogp-card.html" }); await sleep(2500);
    const png = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
    fs.writeFileSync(path.join(TOOL, "ogp.png"), Buffer.from(png.data, "base64"));
    console.log("ogp.png", Math.round(fs.statSync(path.join(TOOL, "ogp.png")).size / 1024), "KB");
  } finally {
    try { ws && ws.close(); } catch (e) { /* closing */ }
    edge.kill();
    await sleep(800);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
