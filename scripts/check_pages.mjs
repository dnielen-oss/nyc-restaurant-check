// Checks every page of a built site in headless Chrome, at laptop widths (DECISIONS.md #26):
//   1. the filter bar is one row (all its fields share one top edge) and fits its width;
//   2. nothing is cut off: no sideways scrolling, no box wider than the card it sits in;
//   3. no visible sentence is over 15 words, outside "About this data". The city's own wording
//      (violation texts, restaurant names) is marked class="nr-city" and skipped.
// Usage:  node scripts/check_pages.mjs http://localhost:8020/site_local [widths, default 1280,1440]
// Set CHROME to Chrome's path if it isn't the default Windows one. Exits 1 if any check fails.
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const base = (process.argv[2] || "http://localhost:8020/site_local").replace(/\/$/, "");
const widths = (process.argv[3] || "1280,1440").split(",").map(Number);
const PAGES = ["overview.html", "grades.html", "violations.html", "closures.html", "restaurant.html", "restaurant.html?%24RESTAURANT=50098804"];
const MAX_WORDS = 15;
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const PORT = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, "--no-first-run", "--hide-scrollbars",
  `--user-data-dir=${path.join(os.tmpdir(), `nr-check-${PORT}`)}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;

// Runs in the page. Returns { loaded, problems: [text] }.
const CHECK = `(() => {
  const busy = document.querySelectorAll('.nr-ph').length || [...document.querySelectorAll('.nr-tile .v, h1, .nr-answer')].some((e) => e.innerText.includes('…'));
  if (busy) return { loaded: false };
  const out = [];
  const W = document.documentElement.clientWidth;
  // 1. filter bar
  const bar = document.querySelector('.nr-filters-inner');
  if (bar) {
    const kids = [...bar.children].filter((k) => k.offsetParent !== null);
    const tops = kids.map((k) => Math.round(k.getBoundingClientRect().bottom));
    if (Math.max(...tops) - Math.min(...tops) > 6) out.push('filter bar is more than one row');
    if (bar.scrollWidth > bar.clientWidth + 1) out.push('filter bar is wider than the page');
  }
  // 2. cut off
  if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways (' + document.documentElement.scrollWidth + ' > ' + W + ')');
  for (const card of document.querySelectorAll('.nr-card, .nr-tile, .nr-sel, .nr-howto')) {
    const r = card.getBoundingClientRect();
    for (const e of card.querySelectorAll('*')) {
      if (e.offsetParent === null || e.closest('.js-plotly-plot') || e.closest('.nr-hover')) continue;
      const q = e.getBoundingClientRect();
      if (q.width && q.right > r.right + 2) { out.push('sticks out of its box: "' + (e.innerText || e.className).slice(0, 50) + '"'); break; }
      const cs = getComputedStyle(e);
      if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1 && e.innerText.trim()) {
        out.push('text cut off: "' + e.innerText.slice(0, 50) + '"'); break;
      }
    }
  }
  // 3. sentence length: visible text, outside About and the city's own wording
  const words = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const blocks = new Map();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent.trim()) continue;
    if (el.closest('.nr-about, .nr-city, script, style, option, .nr-hover, .js-plotly-plot, [aria-hidden="true"]')) continue;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
    const block = el.closest('p, li, h1, h2, h3, td, th, button, label, .nr-tile, div');
    blocks.set(block, (blocks.get(block) || '') + ' ' + n.textContent); // separate elements are separate words
  }
  const seen = new Set();
  for (const text of blocks.values()) {
    for (const s of text.replace(/\\s+/g, ' ').split(/(?<=[.!?])\\s+(?=[A-Z“"(0-9])/)) {
      const count = s.split(' ').filter((w) => /[A-Za-z0-9]/.test(w)).length;
      if (count > ${MAX_WORDS} && !seen.has(s)) { seen.add(s); out.push('sentence of ' + count + ' words: "' + s.trim() + '"'); }
    }
  }
  return { loaded: true, problems: out };
})()`;

let failed = 0;
try {
  let target;
  for (let k = 0; k < 150 && !target; k++) { // up to 45 s: a cold runner can start Chrome slowly
    await sleep(300);
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page"); } catch {}
  }
  if (!target) throw new Error("Chrome did not start");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
  await send("Page.enable");
  for (const W of widths) {
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const page of PAGES) {
      await send("Page.navigate", { url: `${base}/${page}` });
      let res = { loaded: false };
      for (let k = 0; k < 90 && !res.loaded; k++) { await sleep(1000); res = (await evalJs(CHECK)) || { loaded: false }; }
      if (!res.loaded) { failed++; console.log(`FAIL ${W}px ${page}: did not finish loading`); continue; }
      await sleep(1500);
      const again = await evalJs(CHECK);
      if (again && again.loaded) res = again; // a page still settling keeps the first result
      if (res.problems.length) { failed++; console.log(`FAIL ${W}px ${page}`); for (const p of res.problems) console.log("   - " + p); }
      else console.log(`ok   ${W}px ${page}`);
    }
  }
} catch (e) { console.error(e.message); failed++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); }
process.exitCode = failed ? 1 : 0;
