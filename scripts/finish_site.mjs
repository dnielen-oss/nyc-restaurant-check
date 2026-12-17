// Finish the built site after `malloyyo dashboard bundle` (run by scripts/bundle_site.py).
//
//   node scripts/finish_site.mjs <built site folder, e.g. site_local or docs>
//
// 1. malloyyo draws its own black top bar with a page dropdown, with no setting to change it.
//    The pages have their own navy header with page tabs (dashboards/shared/ui.jsx),
//    so hide malloyyo's bar, or the page would show two headers.
// 2. The start page (index.html) opens the main page.
// Safe to run twice.
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir || !fs.existsSync(path.join(dir, "index.html"))) {
  console.error("usage: node scripts/finish_site.mjs <built site folder>");
  process.exit(1);
}

const cssFile = path.join(dir, "assets", "site.css");
if (fs.existsSync(cssFile)) {
  let css = fs.readFileSync(cssFile, "utf8");
  if (!css.includes("/* hide dash-nav */")) {
    css += "\n/* hide dash-nav */ .dash-nav{display:none!important}\n";
    fs.writeFileSync(cssFile, css);
    console.log("  malloyyo's top bar hidden (the pages have their own header with tabs)");
  }
} else {
  console.warn("  WARNING: assets/site.css not found; malloyyo's top bar is still shown");
}

const index = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>NYC Restaurant Check</title>
<meta http-equiv="refresh" content="0; url=./overview.html">
<link rel="canonical" href="./overview.html">
</head><body style="font-family:system-ui,sans-serif;padding:24px">
<p>Opening <a href="./overview.html">NYC Restaurant Check</a>…</p>
</body></html>
`;
fs.writeFileSync(path.join(dir, "index.html"), index);
console.log("  index.html opens the main page");
