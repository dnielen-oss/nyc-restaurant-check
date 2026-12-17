// Charts and lists shared by the pages, drawn as plain HTML and SVG in the site's colors:
//   Bars        labeled horizontal bars (a ranking or a mix), hover shows the exact number;
//   Trend       one line over months, hover shows the month and value;
//   GradeBadge  a restaurant's letter grade (A blue = better, C rust = worse, pending gray);
//   RestaurantList  a clickable list of restaurants that opens the restaurant page.
// While a query loads they show a gray placeholder, never zeros.
import React, { useMemo, useRef, useState } from "react";
import { filters } from "@malloyyo/dashboard";
import { C, fmt, fmtMonth, fmtDay, titleCase, useGoTo } from "./ui.jsx";

const CSS = `
.nr-bars { display: grid; gap: 7px; margin-top: 8px; }
.nr-bar { display: grid; grid-template-columns: minmax(120px, 34%) 1fr auto; gap: 10px; align-items: center; font-size: 14px; }
.nr-bar.click { cursor: pointer; border-radius: 6px; }
.nr-bar.click:hover .nr-bar-l, .nr-bar.click:focus-visible .nr-bar-l { text-decoration: underline; }
.nr-bar-l { line-height: 1.25; }
.nr-bar-l small { display: block; color: ${C.sub}; font-size: 12px; }
.nr-bar-t { height: 16px; background: ${C.line}; border-radius: 4px; overflow: hidden; }
.nr-bar-f { height: 100%; border-radius: 4px; }
.nr-bar-v { font-weight: 700; font-variant-numeric: tabular-nums; min-width: 56px; text-align: right; }
.nr-ph { background: ${C.line}; border-radius: 6px; }
.nr-trend { position: relative; }
.nr-trend svg { display: block; width: 100%; overflow: visible; }
.nr-trend text { font-size: 12px; fill: ${C.sub}; font-family: inherit; }
.nr-badge { display: inline-flex; align-items: center; justify-content: center; font-weight: 800; border-radius: 8px; flex: none; }
.nr-rlist { list-style: none; margin: 6px 0 0; padding: 0; font-size: 14px; }
.nr-rlist li { border-top: 1px solid ${C.line}; }
.nr-rlist li:first-child { border-top: 0; }
.nr-rlist li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; padding: 2px 0; }
.nr-rlist button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 34px 1fr; gap: 10px; align-items: center; width: 100%;
  padding: 7px 6px; cursor: pointer; border-radius: 6px; }
.nr-rlist button:hover, .nr-rlist button:focus-visible { background: ${C.pickedSoft}; outline: none; }
.nr-rlist .n { font-weight: 700; }
.nr-rlist .m { color: ${C.sub}; font-size: 12.5px; }
.nr-rlist .r { text-align: right; font-size: 13px; color: ${C.sub}; line-height: 1.45; padding-right: 6px; }
.nr-rlist .r a { color: ${C.accent}; white-space: nowrap; }
@media (max-width: 700px) { .nr-rlist li { grid-template-columns: 1fr; } .nr-rlist .r { text-align: left; padding-left: 50px; } }
.nr-rlist .r b { color: ${C.text}; }
`;
export const ChartCss = () => <style>{CSS}</style>;

export const Placeholder = ({ height = 160 }) => <div className="nr-ph" style={{ height }} aria-label="Loading" />;

// rows: [{ key, label, sub, value, text, color, title, onClick }]; max: the full bar (default: largest).
export function Bars({ rows, max, loading, empty = "Nothing to show for these filters." }) {
  if (loading || !rows) return <Placeholder height={120} />;
  if (!rows.length) return <p className="nr-note">{empty}</p>;
  const top = max != null ? max : Math.max(...rows.map((r) => Number(r.value) || 0), 0) || 1;
  return (
    <div className="nr-bars" role="list">
      {rows.map((r) => (
        <div key={r.key || r.label} role="listitem" className={`nr-bar${r.onClick ? " click" : ""}`} title={r.title || ""}
             tabIndex={r.onClick ? 0 : undefined} onClick={r.onClick}
             onKeyDown={r.onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.onClick(); } } : undefined}>
          <span className="nr-bar-l"><span className={r.city ? "nr-city" : undefined}>{r.label}</span>{r.sub ? <small>{r.sub}</small> : null}</span>
          <span className="nr-bar-t"><span className="nr-bar-f" style={{ display: "block", width: `${Math.max(0.5, (100 * Number(r.value || 0)) / top)}%`, background: r.color || C.navy }} /></span>
          <span className="nr-bar-v" style={{ color: r.textColor || C.text }}>{r.text}</span>
        </div>
      ))}
    </div>
  );
}

// A "nice" top for an axis: 1, 2, 2.5 or 5 times a power of ten.
function niceTop(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// points: [{ x: "2024-03-01", y: number }] in time order. show(y) formats a value; label: what y is.
export function Trend({ points, show, color = C.navy, height = 210, label, loading, zeroBased = true, note }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 760, H = height, L = 46, R = 12, T = 10, B = 26;
  const pts = useMemo(() => (points || []).filter((p) => p.y != null && !Number.isNaN(Number(p.y))), [points]);
  if (loading || !points) return <Placeholder height={height} />;
  if (pts.length < 2) return <p className="nr-note">Not enough months to draw a trend.</p>;
  const ys = pts.map((p) => Number(p.y));
  // Round axis steps: 4 or so ticks at a "nice" step, from a round bottom to a round top.
  const lo = zeroBased ? 0 : Math.min(...ys), hi = Math.max(...ys);
  const step = niceTop((hi - lo || hi || 1) / 4);
  const bottom = zeroBased ? 0 : Math.max(0, Math.floor(lo / step) * step);
  const top = Math.max(bottom + step, Math.ceil(hi / step) * step);
  const t0 = Date.parse(pts[0].x), t1 = Date.parse(pts[pts.length - 1].x);
  const X = (x) => L + ((Date.parse(x) - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const Y = (y) => T + (1 - (Number(y) - bottom) / (top - bottom || 1)) * (H - T - B);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
  const ticks = [];
  for (let t = bottom; t <= top + step / 2; t += step) ticks.push(Math.round(t / step) * step);
  const years = [];
  for (let y = new Date(t0).getUTCFullYear(); y <= new Date(t1).getUTCFullYear(); y++) {
    const t = Date.UTC(y, 0, 1);
    if (t >= t0 && t <= t1) years.push({ y, x: L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R) });
  }
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = null;
    for (const p of pts) { const dx = Math.abs(X(p.x) - sx); if (!best || dx < best.dx) best = { p, dx }; }
    setHover(best && best.p);
  };
  const hx = hover ? X(hover.x) : 0;
  return (
    <div className="nr-trend">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseMove={move} onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={C.line} />
            <text x={L - 6} y={Y(t) + 4} textAnchor="end">{show(t)}</text>
          </g>
        ))}
        {years.map((y) => (
          <g key={y.y}>
            <line x1={y.x} x2={y.x} y1={T} y2={H - B} stroke={C.line} strokeDasharray="2 3" />
            <text x={y.x + 3} y={H - 8}>{y.y}</text>
          </g>
        ))}
        <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        {hover ? <circle cx={hx} cy={Y(hover.y)} r="5" fill={color} stroke="#fff" strokeWidth="2" /> : null}
      </svg>
      {hover ? (
        <div className="nr-hover" style={{ top: 0, ...(hx > W * 0.65 ? { right: `${100 - (100 * hx) / W + 1}%` } : { left: `${(100 * hx) / W + 1}%` }) }}>
          <b>{fmtMonth(hover.x)}</b><br />{show(hover.y)} {hover.note || ""}
        </div>
      ) : null}
      {note ? <p className="nr-note">{note}</p> : null}
    </div>
  );
}

// A letter grade. A blue (better), B warm gray, C rust (worse); anything else is a gray word.
export function GradeBadge({ grade, size = 30 }) {
  const g = String(grade || "");
  const letter = /^[ABC]$/.test(g);
  const bg = g === "A" ? C.steps[0] : g === "B" ? C.steps[2] : g === "C" ? C.steps[4] : C.line;
  const fg = g === "B" ? C.text : letter ? "#fff" : C.sub;
  return (
    <span className="nr-badge" title={letter ? `Grade ${g}` : g}
          style={{ width: letter ? size : "auto", minWidth: size, height: size, fontSize: letter ? size * 0.6 : 11, padding: letter ? 0 : "0 6px", background: bg, color: fg, lineHeight: 1.1, textAlign: "center" }}>
      {letter ? g : g === "Grade pending" ? "Pend." : g === "Not yet graded" || g === "No grade yet" || g === "Not inspected yet" ? "–" : g}
    </span>
  );
}

// Open a restaurant's page (RESTAURANT = its CAMIS id).
export function useOpenRestaurant() {
  const goTo = useGoTo();
  return (camis) => goTo("restaurant", { RESTAURANT: filters.oneOf(String(camis)) }, false);
}

// The city's own rows for one restaurant (NYC Open Data). The city's ABCEats site has no link per
// restaurant, so this is the official record we can point to (DECISIONS.md #25).
export const cityRecordUrl = (camis) => `https://data.cityofnewyork.us/resource/43nn-pn8j.json?camis=${encodeURIComponent(String(camis))}`;

const day = (x) => (x ? String(x).slice(0, 10) : "");
// What happened after the listed inspection: inspected again? graded again?
export function sinceText(r, date) {
  const d = day(date), n = day(r.newest_inspection), g = day(r.grade_date);
  if (!n || n <= d) return "No inspection since.";
  const graded = g && g > d;
  if (graded && /^[ABC]$/.test(String(r.current_grade))) return `Inspected again ${fmtDay(n)}. Grade now: ${r.current_grade}.`;
  if (graded && r.current_grade === "Grade pending") return `Inspected again ${fmtDay(n)}. Grade pending.`;
  return `Inspected again ${fmtDay(n)}.`;
}

// Lists that name restaurants, made fair (DECISIONS.md #25): each row says what was found and when,
// what happened since, the grade it has now, and links to its page and the city's record.
// rows: [{ camis, name, address, zip_area, cuisine, current_grade, grade_date, newest_inspection,
//          what (e.g. "Graded C"), date, extra (node, optional) }]
export function RestaurantList({ rows, loading, empty = "No restaurants match these filters." }) {
  const open = useOpenRestaurant();
  if (loading || !rows) return <Placeholder height={160} />;
  if (!rows.length) return <p className="nr-note">{empty}</p>;
  return (
    <ul className="nr-rlist">
      {rows.map((r) => (
        <li key={`${r.camis}-${r.key || r.date || ""}`}>
          <button type="button" onClick={() => open(r.camis)} title="Open this restaurant's page">
            <span title={`Grade now: ${r.current_grade}`}><GradeBadge grade={r.current_grade} /></span>
            <span><span className="n nr-city">{titleCase(r.name)}</span><br />
              <span className="m">{titleCase(r.address)}{r.zip_area ? `, ${r.zip_area}` : ""}{r.cuisine ? ` · ${r.cuisine}` : ""}</span></span>
          </button>
          <div className="r">
            <b>{r.what} {fmtDay(r.date)}</b>{r.extra ? <> · {r.extra}</> : null}<br />
            <span>{sinceText(r, r.date)}</span>{" "}
            <a href={cityRecordUrl(r.camis)} target="_blank" rel="noopener noreferrer" title="The city's own inspection rows for this restaurant (NYC Open Data, opens in a new tab)">City record ↗</a>
          </div>
        </li>
      ))}
    </ul>
  );
}

export { fmt, fmtDay };
