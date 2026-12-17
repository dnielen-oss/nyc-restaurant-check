// Shared by every page of "NYC Restaurant Check": colors, CSS, the page frame (navy header with
// centered page tabs, one-row filter bar, centered 1240 px column), number formats, ratings, and the
// cards, "How to use this page" box, "About this data" box and restaurant search the pages use.
// Built from Seattle Rent Check's shared/ui.jsx (DECISIONS.md #14).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { filters, useGiven, useQuery, useUrlState } from "@malloyyo/dashboard";
import { usePick } from "./ranked.jsx";

// ── Colors: one meaning = one color, everywhere (cards, maps, charts, tables) ───────────────
// The "Brownstone" palette (brownstone and limestone on a warm off-white, patina-green links), chosen
// by the user after stage 3 (DECISIONS.md #18). MEANING colors (DECISIONS.md #15):
//   better = blue, worse = rust (a colorblind-safe pair), about average = warm gray,
//   what you picked = taxi yellow, drawn with a dark edge so it shows on any color.
const FRAME = {
  header: "#3B2F2A", headerLine: "#2E2420", tabText: "#EADFD3", underline: "#D8BC94",
  navy: "#4A3328", text: "#2A221E", sub: "#5E534C", faint: "#7A6F67",
  bg: "#FAF6F0", card: "#FFFFFF", border: "#E4D9CB", line: "#EFE7DC", inputBorder: "#A69683",
  chrome: "#F2EADF", chromeLine: "#DCCDB9", accent: "#2F6660", accentSoft: "#E3EFEC",
  noteText: "#4A3A30", noteBg: "#F4EEE6",
};
export const C = {
  // meanings: the same in both palettes
  picked: "#F2B705",        // taxi yellow: what you picked (map outline, picked list item)
  pickedSoft: "#FFF3CC",
  // five steps from much better to much worse (blue - warm gray - rust)
  steps: ["#1F6390", "#8EBAD9", "#D3CEC3", "#E5A57A", "#A64B1C"],
  betterText: "#1F6390",    // 6.5:1 on white
  worseText: "#96431A",     // 6.6:1 on white
  averageText: "#5A5650",
  noData: "#F7F7F5",        // not enough data: near white, dashed edge in legends
  ...FRAME,
};
// "#1D6B45" -> "rgba(29,107,69,0.5)"
export const rgba = (hex, a) => `rgba(${[1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).join(",")},${a})`;

// ── Ratings: better or worse than most of NYC ──────────────────────────────────────────────
// The model's ratings are 0 (much lower) ... 4 (much higher) than the other rated ZIP code areas
// (zip_stats). For A grades higher is better; for everything else higher is worse. The pages turn
// them into ONE direction: 0 much better ... 4 much worse, so a rating can't be misread
// (DECISIONS.md #16). "Much lower / much higher" stays in the hover text.
export const RATINGS = [
  { key: "grade_rating", short: "A grades", label: "A grades", higherIsBetter: true, what: "share of A grades" },
  { key: "closure_rating", short: "Closures", label: "Closures", higherIsBetter: false, what: "closures per 1,000 inspections" },
  { key: "critical_rating", short: "Critical", label: "Critical violations", higherIsBetter: false, what: "share of inspections with a critical violation" },
  { key: "pest_rating", short: "Pests", label: "Pests found", higherIsBetter: false, what: "share of inspections finding pests" },
  { key: "rodent_rating", short: "Rat signs", label: "Rat signs at buildings", higherIsBetter: false, what: "share of restaurant buildings with rat signs", none: "Fewer than 20 restaurant buildings had a rodent inspection." },
];
export const STEP_TEXT = ["Much better", "Better", "About average", "Worse", "Much worse"];
export const STEP_SHORT = ["Much better", "Better", "Average", "Worse", "Much worse"];
const RAW_TEXT = ["Much lower", "Lower", "About average", "Higher", "Much higher"];
// 0 much better ... 4 much worse, or null
export const betterWorse = (rating, higherIsBetter) => (rating == null ? null : higherIsBetter ? 4 - Number(rating) : Number(rating));
export const stepColor = (s) => (s == null ? C.noData : C.steps[s]);
export const stepTextColor = (s) => (s == null ? C.sub : s <= 1 ? C.betterText : s >= 3 ? C.worseText : C.averageText);
export const ratingHover = (r, rating) => (rating == null ? r.none || "Not enough inspections to compare."
  : `${RAW_TEXT[Number(rating)]} ${r.what} than most NYC ZIP codes.`);

// ── Page CSS ────────────────────────────────────────────────────────────────────────────────
const CSS = `
html, body { background: ${C.bg} !important; color: ${C.text}; margin: 0; }
.nr-page {
  --dash-bg: ${C.bg}; --dash-fg: ${C.text}; --dash-muted: ${C.sub}; --dash-border: ${C.border};
  --dash-accent: ${C.navy}; --dash-control-bg: #fff; --dash-controls-bg: #fff; --dash-panel-bg: #fff;
  --dash-chip-bg: ${C.accentSoft}; --dash-chip-fg: ${C.navy}; --dash-radius: 8px;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: ${C.text}; background: ${C.bg}; min-height: 100vh; font-size: 15px;
}
.nr-sticky { position: sticky; top: 0; z-index: 50; box-shadow: 0 2px 6px rgba(20,30,45,.12); }
.nr-top { background: ${C.header}; color: #fff; border-bottom: 1px solid ${C.headerLine}; }
.nr-top-inner { max-width: 1240px; margin: 0 auto; padding: 0 24px; box-sizing: border-box; display: grid;
  grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: stretch; gap: 16px; height: 58px; }
.nr-brand { display: flex; align-items: center; font-weight: 700; font-size: 19px; color: #fff; text-decoration: none; white-space: nowrap; }
.nr-brand:hover { text-decoration: underline; }
.nr-tabs { display: flex; justify-content: center; min-width: 0; overflow-x: auto; scrollbar-width: none; } /* narrow screens: the tabs scroll, not the page */
@media (max-width: 1000px) { .nr-tabs { justify-content: flex-start; } }
.nr-tab { background: none; border: 0; color: ${C.tabText}; font: inherit; font-size: 15px; padding: 0 13px; display: flex; align-items: center;
  cursor: pointer; border-top: 3px solid transparent; border-bottom: 3px solid transparent; white-space: nowrap; }
.nr-tab:hover { color: #fff; }
.nr-tab[aria-current="page"] { color: #fff; font-weight: 600; border-bottom-color: ${C.underline}; }
.nr-tab[aria-disabled="true"] { opacity: .55; cursor: default; }
.nr-filters { background: ${C.chrome}; border-bottom: 1px solid ${C.chromeLine}; }
.nr-filters-inner { max-width: 1240px; margin: 0 auto; padding: 10px 24px 12px; box-sizing: border-box; display: flex; align-items: flex-end;
  gap: 12px; flex-wrap: nowrap; }
.nr-flabel { color: ${C.sub}; margin-bottom: 4px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; white-space: nowrap; }
.nr-field { display: flex; flex-direction: column; min-width: 0; }
.nr-field select { font: inherit; font-size: 15.5px; min-height: 42px; border: 1px solid ${C.inputBorder}; border-radius: 8px; padding: 6px 8px;
  background: #fff; color: ${C.text}; width: 100%; box-sizing: border-box; }
.nr-f-boro { flex: 0 1 160px; } .nr-f-zip { flex: 0 1 230px; } .nr-f-cuisine { flex: 0 1 200px; }
.nr-search { position: relative; flex: 1 1 200px; min-width: 150px; }
.nr-search input { width: 100%; box-sizing: border-box; min-height: 42px; font: inherit; font-size: 15.5px; padding: 6px 12px;
  border: 1px solid ${C.inputBorder}; border-radius: 8px; color: ${C.text}; background: #fff; }
.nr-search.wide { flex: 1 1 600px; max-width: 760px; }
.nr-search.big { max-width: 640px; }
.nr-search.big input { min-height: 50px; font-size: 17px; }
.nr-search input::placeholder { color: ${C.faint}; }
.nr-results { position: absolute; z-index: 60; top: 100%; left: 0; right: 0; margin-top: 4px; background: #fff; border: 1px solid ${C.border};
  border-radius: 8px; box-shadow: 0 6px 18px rgba(20,30,45,.15); overflow: hidden; min-width: 320px; }
.nr-results button { all: unset; box-sizing: border-box; display: grid; gap: 1px; width: 100%; padding: 7px 12px; cursor: pointer; font-size: 14px; }
.nr-results button:hover, .nr-results button:focus { background: ${C.pickedSoft}; }
.nr-results .meta { color: ${C.sub}; font-size: 12.5px; }
.nr-results .empty { padding: 8px 12px; color: ${C.sub}; font-size: 13px; }
.nr-seg { display: inline-flex; border: 1px solid ${C.inputBorder}; border-radius: 8px; overflow: hidden; background: #fff; }
.nr-seg button { all: unset; cursor: pointer; padding: 0 11px; min-height: 40px; display: inline-flex; align-items: center; font-size: 14.5px;
  color: ${C.text}; white-space: nowrap; }
.nr-seg button + button { border-left: 1px solid ${C.inputBorder}; }
.nr-seg button[aria-pressed="true"] { background: ${C.navy}; color: #fff; font-weight: 600; }
.nr-seg button:focus-visible { outline: 2px solid ${C.accent}; outline-offset: -2px; }
.nr-seg.small button { min-height: 32px; padding: 0 10px; font-size: 14px; }
.nr-clear { all: unset; cursor: pointer; margin-left: auto; min-height: 42px; box-sizing: border-box; padding: 0 13px; display: inline-flex;
  align-items: center; border-radius: 8px; white-space: nowrap; border: 1px solid ${C.navy}; color: ${C.navy}; background: #fff; font-size: 14px; font-weight: 700; }
.nr-clear:hover { background: ${C.navy}; color: #fff; }
.nr-clear:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.nr-main { max-width: 1240px; margin: 0 auto; padding: 22px 24px 48px; display: grid; gap: 18px; box-sizing: border-box; }
.nr-main h1 { margin: 2px 0 4px; font-size: 32px; line-height: 1.15; color: ${C.navy}; }
.nr-lead { margin: 0; color: ${C.sub}; font-size: 17px; line-height: 1.45; }
.nr-h2 { margin: 6px 0 -8px; font-size: 22px; font-weight: 700; color: ${C.navy}; scroll-margin-top: 230px; }
.nr-period-tag { display: inline-block; margin: 0 0 12px; font-size: 13.5px; font-weight: 600; color: ${C.noteText}; background: ${C.noteBg}; border: 1px solid ${C.chromeLine}; border-radius: 6px; padding: 4px 10px; }
.nr-answer { margin: 0 0 12px; font-size: 15px; color: ${C.text}; line-height: 1.45; }
.nr-card { background: ${C.card}; border: 1px solid ${C.border}; border-radius: 10px; padding: 18px 20px; min-width: 0; scroll-margin-top: 230px; }
.nr-card h3 { margin: 0 0 4px; font-size: 19px; font-weight: 700; color: ${C.navy}; }
.nr-note { margin: 8px 0 0; font-size: 13px; color: ${C.sub}; line-height: 1.45; }
/* "How to use this page": compact, centered steps that jump to their sections */
.nr-howto { background: ${C.chrome}; border: 1px solid ${C.chromeLine}; border-left: 5px solid ${C.navy}; border-radius: 10px; padding: 10px 18px; text-align: center; }
.nr-howto h2 { margin: 0 0 6px; font-size: 17px; color: ${C.navy}; }
.nr-steps { display: flex; flex-wrap: wrap; gap: 6px 34px; justify-content: center; margin: 0; padding: 0; list-style: none; counter-reset: step; }
.nr-steps li { display: flex; gap: 9px; align-items: center; font-size: 16px; font-weight: 600; line-height: 1.35; }
.nr-steps li::before { counter-increment: step; content: counter(step); flex: none; width: 26px; height: 26px; border-radius: 50%; background: ${C.navy};
  color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; }
.nr-steps a { color: ${C.navy}; text-decoration: none; border-bottom: 1px dashed ${C.inputBorder}; }
.nr-steps a:hover, .nr-steps a:focus-visible { border-bottom-style: solid; outline: none; }
.nr-words { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 26px; margin-top: 8px; padding-top: 6px; border-top: 1px solid ${C.chromeLine};
  font-size: 14px; color: ${C.sub}; }
.nr-words b { color: ${C.text}; margin-right: 5px; }
/* KPI cards */
.nr-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.nr-tile { background: ${C.card}; border: 1px solid ${C.border}; border-radius: 10px; padding: 14px 16px; border-top: 5px solid ${C.navy}; }
.nr-tile .q { font-size: 13.5px; color: ${C.sub}; font-weight: 700; }
.nr-tile .v { font-size: 34px; font-weight: 800; line-height: 1.1; margin: 6px 0 2px; font-variant-numeric: tabular-nums; color: ${C.text}; }
.nr-tile .v small { font-size: 15px; font-weight: 600; color: ${C.sub}; margin-left: 5px; }
.nr-tile .l { font-size: 14px; line-height: 1.4; margin-top: 4px; }
.nr-tile .c { font-size: 13px; color: ${C.sub}; margin-top: 6px; line-height: 1.35; }
.nr-tile .r { display: inline-block; margin-top: 8px; font-size: 13px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
/* "Your selection" */
.nr-sel { background: ${C.card}; border-bottom: 1px solid ${C.border}; }
.nr-sel-inner { max-width: 1240px; margin: 0 auto; padding: 10px 24px; box-sizing: border-box; display: flex; gap: 22px; align-items: flex-start; }
.nr-sel.slim .nr-sel-inner { padding: 7px 24px; align-items: baseline; gap: 12px; font-size: 14px; color: ${C.sub}; }
.nr-sel-k { font-size: 11.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: ${C.sub}; }
.nr-sel-head { flex: 0 0 220px; min-width: 0; }
.nr-sel-title { font-size: 21px; font-weight: 800; color: ${C.navy}; line-height: 1.2; margin-top: 2px; }
.nr-sel-sub { font-size: 13px; color: ${C.sub}; line-height: 1.35; }
.nr-sel-how { display: inline-block; margin-top: 4px; font-size: 12.5px; color: ${C.accent}; }
.nr-sel-ratings { flex: 1 1 auto; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px 16px; }
.nr-sel-ratings .nr-sel-k { font-size: 12.5px; letter-spacing: .03em; color: ${C.text}; }
.nr-sel-period { grid-column: 1 / -1; font-size: 12.5px; color: ${C.sub}; margin-top: 2px; }
.nr-sel-rating .v { font-size: 16.5px; font-weight: 800; line-height: 1.25; margin-top: 2px; }
.nr-sel-near { flex: 0 0 250px; display: grid; gap: 4px; padding-left: 20px; border-left: 1px solid ${C.line}; font-size: 13.5px; line-height: 1.4; }
.nr-sel-near b { font-weight: 700; }
.nr-sel-toggle { flex: none; background: none; border: 1px solid ${C.chromeLine}; border-radius: 6px; padding: 3px 10px; font-size: 12.5px; color: ${C.navy}; cursor: pointer; }
.nr-sel.closed .nr-sel-inner { padding: 6px 24px; align-items: center; }
.nr-sel.closed .nr-sel-head { flex: 1 1 auto; }
.nr-sel.closed .nr-sel-title { display: inline; font-size: 16px; margin-right: 8px; }
.nr-sel.closed .nr-sel-sub { display: inline; }
.nr-scale { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; margin-top: 5px; width: 100%; max-width: 120px; }
.nr-scale span { height: 7px; border-radius: 2px; }
/* two cards side by side */
.nr-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.nr-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.nr-table th { text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: .03em; color: ${C.sub}; border-bottom: 1px solid ${C.border}; padding: 6px 8px; }
.nr-table td { border-bottom: 1px solid ${C.line}; padding: 7px 8px; vertical-align: top; }
.nr-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
.nr-tag { display: inline-block; font-size: 12px; font-weight: 700; border-radius: 999px; padding: 1px 8px; margin: 1px 4px 1px 0; }
.nr-alert { background: ${C.card}; border: 1px solid ${C.border}; border-left: 6px solid ${C.worseText}; border-radius: 10px; padding: 10px 16px; font-size: 15px; }
/* map + clickable list */
.nr-mapwrap { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px; align-items: start; }
.nr-mapctl { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-bottom: 10px; }
.nr-mapctl .nr-flabel { margin: 0; }
.nr-check { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; cursor: pointer; }
.nr-check input { width: 16px; height: 16px; accent-color: ${C.navy}; margin: 0; }
.nr-dot-key { width: 10px; height: 10px; border-radius: 50%; background: ${C.header}; box-shadow: 0 0 0 2px #fff, 0 0 0 3px ${C.chromeLine}; }
.nr-steplegend { display: grid; gap: 3px; margin-top: 10px; font-size: 13px; color: ${C.text}; }
.nr-step { display: flex; align-items: center; gap: 8px; }
.nr-step-box { width: 22px; height: 14px; border-radius: 3px; border: 1px solid rgba(0,0,0,.12); flex: none; }
.nr-legend-row { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 10px; font-size: 13px; }
.nr-ranked { list-style: none; counter-reset: rk; margin: 4px 0 0; padding: 0; font-size: 14px; }
.nr-ranked li { counter-increment: rk; border-radius: 6px; margin: 0 0 2px; }
.nr-ranked li > button:first-child { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 24px 1fr auto; column-gap: 4px; width: 100%;
  padding: 5px 8px; border-radius: 6px; cursor: pointer; line-height: 1.35; }
.nr-ranked li > button:first-child::before { content: counter(rk) "."; color: ${C.sub}; grid-row: span 2; }
.nr-ranked li:hover > button:first-child, .nr-ranked li > button:first-child:focus-visible { background: ${C.accentSoft}; outline: none; }
.nr-ranked li.on > button:first-child { background: ${C.pickedSoft}; box-shadow: inset 4px 0 0 ${C.picked}; }
.nr-ranked-t { font-weight: 700; }
.nr-ranked-v { font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
.nr-ranked-s { color: ${C.sub}; font-size: 12.5px; grid-column: 2 / 4; }
.nr-ranked-link { all: unset; cursor: pointer; display: inline-block; margin: 2px 0 6px 32px; font-size: 13px; font-weight: 600; color: ${C.accent}; text-decoration: underline; }
.nr-hover { position: absolute; z-index: 20; background: #fff; border: 1px solid ${C.border}; border-radius: 8px; box-shadow: 0 4px 14px rgba(20,30,45,.18);
  padding: 9px 12px; font-size: 13px; line-height: 1.45; color: ${C.text}; pointer-events: none; width: max-content; max-width: 290px; }
.nr-hover b { font-size: 14px; }
.nr-hint { margin: 0; font-size: 13px; color: ${C.sub}; background: ${C.chrome}; border-radius: 6px; padding: 5px 10px; }
/* About */
.nr-about { font-size: 13.5px; color: ${C.sub}; line-height: 1.5; scroll-margin-top: 230px; }
.nr-about-sum { margin: 2px 0 10px; font-size: 14px; color: ${C.text}; max-width: 900px; }
.nr-about-toggle { all: unset; cursor: pointer; display: inline-flex; padding: 6px 14px; border-radius: 8px; border: 1px solid ${C.navy}; color: ${C.navy};
  background: #fff; font-size: 14px; font-weight: 700; }
.nr-about-toggle:hover { background: ${C.navy}; color: #fff; }
.nr-about-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 6px 28px; margin-top: 12px; }
.nr-about-group h4 { margin: 8px 0 0; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: ${C.navy}; }
.nr-about ul { margin: 6px 0 0; padding-left: 18px; }
.nr-about li { margin: 4px 0; }
.nr-friendly { background: ${C.card}; border: 1px solid ${C.border}; border-left: 6px solid ${C.worseText}; border-radius: 10px; padding: 10px 16px; font-size: 14px; }
.nr-loading { opacity: .55; transition: opacity .2s; }
/* about 1024-1280 px: tighter filter bar, still one row */
@media (max-width: 1300px) {
  .nr-filters-inner { gap: 9px; padding: 10px 16px 12px; }
  .nr-f-boro { flex-basis: 130px; } .nr-f-zip { flex-basis: 190px; } .nr-f-cuisine { flex-basis: 160px; }
  .nr-seg button { padding: 0 9px; font-size: 14px; }
  .nr-sel-near { flex-basis: 220px; }
}
@media (max-width: 1100px) {
  .nr-filters-inner { flex-wrap: wrap; }
  .nr-sel-inner { flex-wrap: wrap; }
  .nr-sel-ratings { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .nr-sel-near { flex: 1 1 100%; padding-left: 0; border-left: 0; }
  .nr-mapwrap { grid-template-columns: minmax(0, 1fr); }
  .nr-two { grid-template-columns: minmax(0, 1fr); }
  .nr-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .nr-sticky { position: static; }
  .nr-tiles { grid-template-columns: 1fr; }
  .nr-top-inner { grid-template-columns: 1fr; height: auto; padding: 8px 12px; }
  .nr-tabs { flex-wrap: wrap; justify-content: flex-start; }
  .nr-tab { padding: 6px 8px; }
  .nr-sel-ratings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;

// ── Pages and navigation ─────────────────────────────────────────────────────────────────────
// Tabs in the navy header, Title Case. "ready: false" tabs are drawn but not yet clickable (stage 4).
export const PAGES = [
  { slug: "overview", label: "Overview", ready: true },
  { slug: "grades", label: "Grades & Scores", ready: true },
  { slug: "violations", label: "Violations & Pests", ready: true },
  { slug: "closures", label: "Closures", ready: true },
  { slug: "restaurant", label: "Find a Restaurant", ready: true },
];
export const RESTAURANT_PAGE_READY = true;
const KEEP = ["BOROUGH", "ZIP", "CUISINE"];

// Open another page with filters set (malloyyo's own "navigate" message, as Seattle's useGoTo).
// keep: carry the current Borough, ZIP and Cuisine along. extra: givens to set.
export function useGoTo() {
  const vals = { BOROUGH: useGiven("BOROUGH").value, ZIP: useGiven("ZIP").value, CUISINE: useGiven("CUISINE").value };
  return (slug, extra = {}, keep = true) => {
    const givens = {};
    if (keep) for (const k of KEEP) if (vals[k]) givens[k] = String(vals[k]);
    for (const [k, v] of Object.entries(extra)) if (v) givens[k] = String(v);
    window.parent.postMessage({ type: "navigate", dashboard: slug, givens }, "*");
  };
}

function Tabs({ current }) {
  const goTo = useGoTo();
  return (
    <nav className="nr-tabs" aria-label="Pages">
      {PAGES.map((p) => (
        <button key={p.slug} className="nr-tab" aria-current={p.slug === current ? "page" : undefined}
                aria-disabled={!p.ready ? "true" : undefined} aria-label={!p.ready ? `${p.label} (coming soon)` : undefined}
                onClick={() => p.ready && p.slug !== current && goTo(p.slug)}>{p.label}</button>
      ))}
    </nav>
  );
}

// The page frame: navy header with tabs, the filter bar and "Your selection" (pinned), then the page.
export function PageShell({ current, filtersBar, panel, children }) {
  const goTo = useGoTo();
  return (
    <div className="nr-page">
      <style>{CSS}</style>
      <div className="nr-sticky">
        <div className="nr-top"><div className="nr-top-inner">
          <a className="nr-brand" href="overview.html" onClick={(e) => { e.preventDefault(); goTo("overview", {}, false); }}>NYC Restaurant Check</a>
          <Tabs current={current} />
          <span aria-hidden="true" />
        </div></div>
        {filtersBar ? <div className="nr-filters"><div className="nr-filters-inner">{filtersBar}</div></div> : null}
        {panel}
      </div>
      <main className="nr-main">{children}</main>
    </div>
  );
}

// ── Filters ──────────────────────────────────────────────────────────────────────────────────
// A filter's value as plain text ("11211"), or "" for all.
export const picked = (src) => {
  if (!src) return "";
  const v = filters.values(String(src));
  return v && v.length ? v[0] : "";
};
export const pickedZip = (givens) => picked(givens && givens.ZIP);

// The time window: "Last 12 months" (default) or "Since 2022", as a filter on inspection dates.
// The window ends at the newest inspection in the data (build_info), not today (DECISIONS.md #12).
export function usePeriod(info) {
  const [years, setYears] = useUrlState("years", "12");
  const newest = info && String(info.newest_inspection).slice(0, 10);
  const from12 = info && String(info.last_12_months_from).slice(0, 10);
  const recent = years !== "all";
  const filter = !info ? null : recent ? filters.dateRange(from12, newest) : filters.dateRange("2022-01-01", newest);
  const label = !info ? "…" : recent ? `last 12 months, to ${fmtMonth(newest)}` : "since 2022";
  // ZIP code ratings and map colors always use inspections since 2022 (DECISIONS.md #19).
  const ratingFilter = !info ? null : filters.dateRange("2022-01-01", newest);
  const ratingLabel = !info ? "…" : `since 2022 (Jan 2022 to ${fmtMonth(newest)})`;
  return { years, setYears, recent, filter, label, newest, ratingFilter, ratingLabel };
}

// What every page needs first: the data dates, the time window, and the givens for its queries.
// givens: the filters plus PERIOD (the time switch); ratingGivens: the filters plus PERIOD since 2022,
// for ZIP code ratings. req(name[, which]) is a useQuery request that waits for the dates, so no
// number is drawn with the wrong time window.
export function usePageData(rawGivens) {
  const datesQ = useQuery({ query: "data_dates" });
  const dates = firstRow(datesQ);
  const period = usePeriod(dates);
  const key = JSON.stringify(rawGivens || {});
  const givens = useMemo(() => ({ ...rawGivens, PERIOD: period.filter || "" }), [key, period.filter]);
  const ratingGivens = useMemo(() => ({ ...rawGivens, PERIOD: period.ratingFilter || "" }), [key, period.ratingFilter]);
  const wait = !period.filter;
  const req = (name, which) => (wait ? { skip: true } : { query: name, givens: which || givens });
  return { datesQ, dates, period, givens, ratingGivens, wait, req };
}
// A query's rows, or null while waiting or loading (so pages show "…" or a placeholder, never 0).
export const ready = (q) => (q && !q.loading && q.rows ? q.rows : q && q.rows && q.rows.length ? q.rows : null);

// One select for a given, with options from a suggest query: [{ value, label }].
function GivenSelect({ name, label, allText, options, className }) {
  const g = useGiven(name);
  const now = picked(g.value);
  return (
    <label className={`nr-field ${className}`}>
      <span className="nr-flabel">{label}</span>
      <select value={now} onChange={(e) => g.set(e.target.value ? filters.oneOf(e.target.value) : "")} aria-label={label}>
        <option value="">{allText}</option>
        {now && !options.some((o) => o.value === now) ? <option value={now}>{now}</option> : null}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

// The filter bar on every page: Borough, ZIP code, Cuisine, restaurant search, the time window, Clear.
// The menus narrow each other (zip_suggest follows the borough; cuisine_suggest the borough and ZIP).
export function FilterBar({ givens, period, restaurantOnly = false }) {
  if (restaurantOnly) return <RestaurantBar givens={givens} />;
  return <FullFilterBar givens={givens} period={period} />;
}

// The restaurant page's bar: the search box, wide, and Clear (back to no restaurant).
function RestaurantBar({ givens }) {
  const restG = useGiven("RESTAURANT");
  const [searchKey, setSearchKey] = useState(0);
  return (
    <>
      <RestaurantSearch key={searchKey} givens={givens} wide />
      <button className="nr-clear" onClick={() => { restG.set(""); setSearchKey((k) => k + 1); }} aria-disabled={!restG.value}>Clear filters</button>
    </>
  );
}

function FullFilterBar({ givens, period }) {
  const boroG = useGiven("BOROUGH"), zipG = useGiven("ZIP"), cuisineG = useGiven("CUISINE");
  const [pick, setPick] = usePick();
  const [searchKey, setSearchKey] = useState(0);
  const boroQ = useQuery({ query: "borough_suggest" });
  const zipQ = useQuery({ query: "zip_suggest", givens });
  const cuisineQ = useQuery({ query: "cuisine_suggest", givens });
  const boroughs = (boroQ.rows || []).filter((r) => r.borough_name !== "Unknown").map((r) => ({ value: r.borough_name, label: r.borough_name }));
  const zips = (zipQ.rows || []).map((r) => ({ value: r.zip_area, label: `${r.zip_area} · ${shortHoods(r.neighborhoods)}` }));
  const cuisines = (cuisineQ.rows || []).map((r) => ({ value: r.cuisine, label: r.cuisine }));
  const anySet = !!(boroG.value || zipG.value || cuisineG.value || pick || (period && !period.recent));
  const clear = () => { boroG.set(""); zipG.set(""); cuisineG.set(""); setPick(""); period && period.setYears("12"); setSearchKey((k) => k + 1); };
  return (
    <>
      <GivenSelect name="BOROUGH" label="Borough" allText="All boroughs" options={boroughs} className="nr-f-boro" />
      <GivenSelect name="ZIP" label="ZIP code" allText="All ZIP codes" options={zips} className="nr-f-zip" />
      <GivenSelect name="CUISINE" label="Cuisine" allText="All cuisines" options={cuisines} className="nr-f-cuisine" />
      <RestaurantSearch key={searchKey} givens={givens} />
      {period ? (
        <div className="nr-field">
          <span className="nr-flabel">Time</span>
          <Switch label="Time" value={period.recent ? "12" : "all"} onChange={period.setYears}
                  options={[["12", "Last 12 months"], ["all", "Since 2022"]]} />
        </div>
      ) : null}
      <button className="nr-clear" onClick={clear} aria-disabled={!anySet}>Clear filters</button>
    </>
  );
}

// Type part of a name or address; matching restaurants appear below. The city writes both in capitals.
export function RestaurantSearch({ givens, wide = false, big = false }) {
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [soon, setSoon] = useState(false);
  const goTo = useGoTo();
  useEffect(() => { const t = setTimeout(() => setTyped(text.trim().toUpperCase().replace(/\s+/g, " ")), 250); return () => clearTimeout(t); }, [text]);
  const ready = typed.length >= 3;
  const q = useQuery(ready ? { query: "restaurant_search", givens: { ...givens, RESTAURANT_SEARCH: filters.contains(typed) } } : { skip: true });
  const rows = ready ? q.rows || [] : [];
  const pick = (r) => {
    if (!RESTAURANT_PAGE_READY) { setSoon(true); return; }
    setOpen(false);
    goTo("restaurant", { RESTAURANT: filters.oneOf(String(r.camis)) }, false);
  };
  return (
    <div className={`nr-search${wide ? " wide" : ""}${big ? " big" : ""}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setSoon(false); } }}>
      {big ? null : <div className="nr-flabel">Find a restaurant</div>}
      <input type="search" value={text} placeholder={big ? "Type a restaurant name or address, e.g. Joe's Pizza" : "Name or address"} aria-label="Find a restaurant by name or address"
             onChange={(e) => { setText(e.target.value); setOpen(true); setSoon(false); }} onFocus={() => setOpen(true)}
             onKeyDown={(e) => { if (e.key === "Enter" && rows[0]) pick(rows[0]); if (e.key === "Escape") setOpen(false); }} />
      {open && ready ? (
        <div className="nr-results" role="listbox">
          {soon ? <div className="empty">Restaurant pages are coming next.</div> : null}
          {q.loading && !rows.length ? <div className="empty">Searching…</div>
            : rows.length === 0 ? <div className="empty">No restaurant found for “{text}”.</div>
            : rows.map((r) => (
              <button key={r.camis} role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}>
                <span>{titleCase(r.name)}</span>
                <span className="meta">{titleCase(r.address)}{r.zip_area ? `, ${r.zip_area}` : ""} · {r.cuisine || "Cuisine not listed"} · {/^[ABC]$/.test(r.current_grade) ? `Grade ${r.current_grade}` : r.current_grade}</span>
              </button>
            ))}
        </div>
      ) : null}
    </div>
  );
}

export function Switch({ label, value, options, onChange, small = false }) {
  return (
    <div role="group" aria-label={label} className={`nr-seg${small ? " small" : ""}`}>
      {options.map(([v, text]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

// ── Page parts ───────────────────────────────────────────────────────────────────────────────
// A KPI card: what is counted, the big number, one plain line, an optional comparison line, and an
// optional rating chip (better / worse than most of NYC) colored by its step.
export function Tile({ q, value, unit, line, compare, step = null, stepLabel = null, loading }) {
  const color = step == null ? C.navy : C.steps[step];
  return (
    <div className={"nr-tile" + (loading ? " nr-loading" : "")} style={{ borderTopColor: color }}>
      <div className="q">{q}</div>
      <div className="v">{value}{unit ? <small>{unit}</small> : null}</div>
      {line ? <div className="l">{line}</div> : null}
      {compare ? <div className="c">{compare}</div> : null}
      {step != null && stepLabel ? (
        <div className="r" style={{ color: stepTextColor(step), background: rgba(C.steps[step], step === 2 ? 0.6 : 0.18) }}>{stepLabel}</div>
      ) : null}
    </div>
  );
}

// "How to use this page": three short steps, each a link that jumps to its section (below the pinned
// header). target "filters" focuses the first filter. words: the "Words to know" line.
export function HowTo({ steps, words }) {
  const go = (e, target) => {
    e.preventDefault();
    if (target === "filters") { const el = document.querySelector(".nr-filters select"); if (el) el.focus(); return; }
    const el = document.getElementById(target);
    if (!el) return;
    const pinned = document.querySelector(".nr-sticky");
    const y = el.getBoundingClientRect().top + window.scrollY - (pinned ? pinned.getBoundingClientRect().height : 0) - 12;
    window.scrollTo({ top: y, behavior: "smooth" });
  };
  return (
    <section className="nr-howto" aria-label="How to use this page">
      <h2>How to use this page</h2>
      <ol className="nr-steps">
        {steps.map((s) => <li key={s.target}><a href={`#${s.target}`} onClick={(e) => go(e, s.target)}>{s.text}</a></li>)}
      </ol>
      {words && words.length ? (
        <div className="nr-words">{words.map(([w, t]) => <span key={w}><b>{w}:</b>{t}</span>)}</div>
      ) : null}
    </section>
  );
}

// "About this data": a heading, a short summary and a "Show all details" button (collapsed).
// Opens by itself for a link to #about.
export function AboutBox({ summary, groups }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const show = () => { setOpen(true); setTimeout(() => ref.current && ref.current.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
    if (window.location.hash === "#about") show();
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href="#about"]') : null;
      if (a) { e.preventDefault(); show(); }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return (
    <section className="nr-card nr-about" id="about" ref={ref}>
      <h3>About this data</h3>
      <p className="nr-about-sum">{summary}</p>
      <button type="button" className="nr-about-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide details" : "Show all details"}
      </button>
      {open ? (
        <div className="nr-about-groups">
          {groups.map((g) => (
            <div className="nr-about-group" key={g.title}>
              <h4>{g.title}</h4>
              <ul>{g.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

// Visitors never see raw error text; the details go to the browser console.
export function FriendlyError({ errors }) {
  const list = (errors || []).filter(Boolean);
  useEffect(() => { for (const e of list) console.error("[dashboard]", e); }, [list.map(String).join("|")]);
  if (!list.length) return null;
  return <div className="nr-friendly" role="status">Some numbers didn't load. Please reload the page.</div>;
}

// ── Formats ──────────────────────────────────────────────────────────────────────────────────
// Every number is whole or has one decimal. A missing value while loading shows "…", never "0".
export const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
export const fmt1 = (n) => (n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 }));
// A share as a whole percent ("91%"), one decimal below 10% ("1.7%").
export const pct = (s) => {
  if (s == null || Number.isNaN(Number(s))) return "–";
  const v = 100 * Number(s);
  return v > 0 && v < 10 ? `${fmt1(v)}%` : `${fmt(v)}%`;
};
// "about 1 in 6"
export const oneIn = (s) => (!s ? "–" : `about 1 in ${fmt(1 / Number(s))}`);
export function toDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v;
  return new Date(String(v).slice(0, 10) + "T00:00:00Z");
}
export const fmtDay = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "–");
export const fmtMonth = (v) => (toDate(v) ? toDate(v).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }) : "–");
export const plural = (n, one, many) => `${fmt(n)} ${Number(n) === 1 ? one : many || one + "s"}`;
// "JOE ALLEN" -> "Joe Allen"; "326 WEST 46 STREET" -> "326 West 46 Street"
export const titleCase = (s) => String(s || "").toLowerCase().replace(/(^|[\s\-/(&.'])([a-z])/g, (m, a, b) => a + b.toUpperCase())
  .replace(/'S\b/g, "'s");
// "Williamsburg, East Williamsburg, South Williamsburg" -> first two names
export const shortHoods = (s) => String(s || "").split(", ").slice(0, 2).join(", ");
// Rows of a query, or null while it is loading (so cards show "…", never 0).
export const rowsOf = (q) => (q && q.rows && q.rows.length ? q.rows : q && !q.loading && q.rows ? q.rows : null);
export const firstRow = (q) => { const r = rowsOf(q); return r && r.length ? r[0] : null; };
