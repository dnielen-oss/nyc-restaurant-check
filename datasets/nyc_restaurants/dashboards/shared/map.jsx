// Street maps (Plotly choroplethmap on CARTO's free "voyager" tiles, no Mapbox token), from
// Seattle Rent Check's shared/map.jsx: the map is created once, data is added only after its style
// has loaded, updates run one after another, and visitors see a short message if drawing fails.
import React, { useEffect, useMemo, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { C, rgba, STEP_TEXT } from "./ui.jsx";

function styleReady(el) {
  return new Promise((resolve) => {
    const m = el && el._fullLayout && el._fullLayout.map && el._fullLayout.map._subplot && el._fullLayout.map._subplot.map;
    const ok = () => !m || !m.isStyleLoaded || m.isStyleLoaded();
    if (ok()) return resolve();
    let finished = false;
    const done = () => { if (finished) return; finished = true; clearInterval(poll); clearTimeout(t); resolve(); };
    const poll = setInterval(() => { if (ok()) done(); }, 100);
    const t = setTimeout(done, 10000);
    m.once("idle", done);
  });
}

// The id under the mouse: a restaurant dot ("r:<id>") wins over the ZIP code area under it.
function pointId(e) {
  const pts = (e && e.points) || [];
  const p = pts.find((x) => typeof x.customdata === "string" && x.customdata.startsWith("r:")) || pts[0];
  return p ? (p.location != null ? p.location : p.customdata) : null;
}

// Hovering a shape calls onHover(id, {x, y, w, h}) or onHover(null); clicking calls onClick(id).
export function SafeMap({ traces, view, height, viewKey, onHover, onClick, ariaLabel }) {
  const ref = useRef(null);
  const queue = useRef(Promise.resolve());
  const created = useRef(false);
  const lastKey = useRef(null);
  const hover = useRef(onHover); hover.current = onHover;
  const click = useRef(onClick); click.current = onClick;
  const mouse = useRef(null);
  const onMove = (e) => {
    const r = ref.current && ref.current.getBoundingClientRect();
    if (r) mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const layout = { height, margin: { l: 0, r: 0, t: 0, b: 0 }, paper_bgcolor: "rgba(0,0,0,0)", showlegend: false,
      map: { style: "carto-voyager", ...view }, uirevision: viewKey };
    const config = { responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ["toImage", "select2d", "lasso2d"] };
    const anchor = { type: "scattermap", lat: [], lon: [], hoverinfo: "skip", showlegend: false };
    const data = [anchor, ...traces.filter((t) => (t.locations && t.locations.length) || (t.lat && t.lat.length))
      .map((t) => (t.type === "scattermap" ? { showlegend: false, ...t }
        : { type: "choroplethmap", below: "", featureidkey: "id", showscale: false, ...t }))];
    queue.current = queue.current.then(async () => {
      if (!created.current) {
        await Plotly.newPlot(el, [anchor], layout, config);
        created.current = true;
        const at = () => mouse.current;
        el.on("plotly_hover", (e) => {
          const id = pointId(e);
          hover.current && hover.current(id != null ? id : null, at());
        });
        el.on("plotly_unhover", () => hover.current && hover.current(null));
        el.on("plotly_click", (e) => {
          const id = pointId(e);
          if (id != null && click.current) click.current(id);
        });
      }
      await styleReady(el);
      await Plotly.react(el, data, layout, config);
      if (lastKey.current !== viewKey) {
        lastKey.current = viewKey;
        await Plotly.relayout(el, { "map.center": view.center, "map.zoom": view.zoom });
      }
      setFailed(false);
    }).catch((err) => { console.error("[map]", err); setFailed(true); });
  }, [traces, view, height, viewKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    // Only resize a map that is on screen; a failed resize is harmless, so it is ignored.
    const ro = new ResizeObserver(() => {
      if (el._fullLayout && el.offsetParent !== null && el.clientWidth > 0) Promise.resolve(Plotly.Plots.resize(el)).catch(() => {});
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => { if (ref.current) Plotly.purge(ref.current); }, []);

  return (
    <div style={{ position: "relative" }} onMouseMove={onMove}>
      <div ref={ref} role="img" aria-label={ariaLabel} style={{ width: "100%", height, borderRadius: 8, overflow: "hidden", background: C.chrome }} />
      {failed ? (
        <div style={{ position: "absolute", left: 12, right: 12, top: 12, background: C.card, border: `1px solid ${C.border}`,
          borderLeft: `6px solid ${C.worseText}`, borderRadius: 8, padding: "8px 12px", fontSize: 14 }}>
          The map didn't load. Please reload the page.
        </div>
      ) : null}
    </div>
  );
}

// New York City (with a little margin).
export const NYC_BOUNDS = { lat0: 40.495, lat1: 40.915, lon0: -74.26, lon1: -73.70 };

// Center and zoom that fit a box into a map of width x height pixels (512-pixel tiles).
export function fitBounds({ lat0, lat1, lon0, lon1 }, width, height, pad = 1.06) {
  const lat = (lat0 + lat1) / 2;
  const lonSpan = Math.max(lon1 - lon0, 0.004) * pad, latSpan = Math.max(lat1 - lat0, 0.003) * pad;
  const zLon = Math.log2((360 * width) / (512 * lonSpan));
  const zLat = Math.log2((360 * height * Math.cos((lat * Math.PI) / 180)) / (512 * latSpan));
  return { center: { lat, lon: (lon0 + lon1) / 2 }, zoom: Math.max(8.5, Math.min(15, zLon, zLat)) };
}

// Box around a GeoJSON geometry (text or object).
export function boundsOf(shape) {
  const g = typeof shape === "string" ? JSON.parse(shape) : shape;
  let lat0 = 90, lat1 = -90, lon0 = 180, lon1 = -180;
  const walk = (c) => {
    if (typeof c[0] === "number") { lon0 = Math.min(lon0, c[0]); lon1 = Math.max(lon1, c[0]); lat0 = Math.min(lat0, c[1]); lat1 = Math.max(lat1, c[1]); }
    else c.forEach(walk);
  };
  walk(g.coordinates);
  return { lat0, lat1, lon0, lon1 };
}

// The rings of a GeoJSON (Multi)Polygon as one line: { lat: [...], lon: [...] }, rings split by null.
function outline(shape) {
  const g = typeof shape === "string" ? JSON.parse(shape) : shape;
  const polys = g.type === "MultiPolygon" ? g.coordinates : [g.coordinates];
  const lat = [], lon = [];
  for (const poly of polys) for (const ring of poly) { for (const [x, y] of ring) { lon.push(x); lat.push(y); } lon.push(null); lat.push(null); }
  return { lat, lon };
}

// Plotly colorscale for z = step 0..4: one flat color per step.
const stepScale = (colors) => colors.map((c, i) => [i / 4, c]);

// ── ZIP code areas in five steps, much better ... much worse ─────────────────────────────────
// rows: [{ id, shape, step (0..4 or null) }]. Areas with step null are gray ("not enough data").
// pick: id picked (taxi-yellow outline over a dark edge; the map zooms to it); focus: id hovered in
// the list (dark outline). onPick(id) when an area is clicked (clicking the picked one clears it).
// dots (optional): restaurants on top, [{ id, lat, lon, ...}]; dotHover(dot) is its hover text and
// onDot(id) opens it. They are dark with a white ring, so they show on every step color.
export function StepMap({ rows, hover, pick = "", focus = null, onPick, height = 760, ariaLabel, opacity = 0.78, dots = null, dotHover, onDot }) {
  const [hov, setHov] = useState(null);
  // The map's real width, so the city fits it exactly (DECISIONS.md #20).
  const box = useRef(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => { const w = Math.round(el.clientWidth); if (w > 0) setWidth((old) => (Math.abs(old - w) > 8 ? w : old)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The five boroughs: the box around every ZIP code area on the map.
  const cityBounds = useMemo(() => {
    if (!rows.length) return NYC_BOUNDS;
    return rows.reduce((b, r) => { const x = boundsOf(r.shape);
      return { lat0: Math.min(b.lat0, x.lat0), lat1: Math.max(b.lat1, x.lat1), lon0: Math.min(b.lon0, x.lon0), lon1: Math.max(b.lon1, x.lon1) }; },
      { lat0: 90, lat1: -90, lon0: 180, lon1: -180 });
  }, [rows]);
  const geo = useMemo(() => ({ type: "FeatureCollection",
    features: rows.map((r) => ({ type: "Feature", id: r.id, properties: {}, geometry: JSON.parse(r.shape) })) }), [rows]);
  const withStep = rows.filter((r) => r.step != null), noStep = rows.filter((r) => r.step == null);
  const pickOn = pick && rows.some((r) => r.id === pick);
  const focusOn = focus && focus !== pick && rows.some((r) => r.id === focus);
  const traces = useMemo(() => [
    { name: "none", geojson: geo, locations: noStep.map((r) => r.id), z: noStep.map(() => 0),
      colorscale: [[0, C.noData], [1, C.noData]], marker: { opacity: 0.85, line: { width: 0.8, color: "#ffffff" } }, hoverinfo: "none" },
    { name: "steps", geojson: geo, locations: withStep.map((r) => r.id), z: withStep.map((r) => r.step), zmin: 0, zmax: 4,
      colorscale: stepScale(C.steps), marker: { opacity, line: { width: 0.9, color: "#ffffff" } }, hoverinfo: "none" },
    ...(focusOn ? [{ name: "focus", geojson: geo, locations: [focus], z: [0], colorscale: [[0, rgba(C.navy, 0.1)], [1, rgba(C.navy, 0.1)]],
      marker: { line: { width: 3, color: C.navy } }, hoverinfo: "skip" }] : []),
    // picked: a dark edge under a taxi-yellow line (line layers, so the width shows on any color)
    ...(pickOn ? [
      { type: "scattermap", mode: "lines", name: "pick-edge", ...outline(rows.find((r) => r.id === pick).shape),
        line: { width: 8, color: C.header }, hoverinfo: "skip" },
      { type: "scattermap", mode: "lines", name: "pick", ...outline(rows.find((r) => r.id === pick).shape),
        line: { width: 4, color: C.picked }, hoverinfo: "skip" }] : []),
    ...(dots && dots.length ? [
      { type: "scattermap", mode: "markers", name: "dot-ring", lat: dots.map((d) => d.lat), lon: dots.map((d) => d.lon),
        marker: { size: 13, color: "#ffffff" }, hoverinfo: "skip" },
      { type: "scattermap", mode: "markers", name: "dots", lat: dots.map((d) => d.lat), lon: dots.map((d) => d.lon),
        customdata: dots.map((d) => `r:${d.id}`), marker: { size: 9, color: C.header }, hoverinfo: "none" }] : []),
  ], [geo, rows, pickOn ? pick : "", focusOn ? focus : "", opacity, dots]);
  const pickRow = pickOn ? rows.find((r) => r.id === pick) : null;
  const view = useMemo(() => (pickRow ? fitBounds(boundsOf(pickRow.shape), width, height, 6) : fitBounds(cityBounds, width, height, 1.02)),
    [width, height, pickRow, cityBounds]);
  const isDot = (id) => typeof id === "string" && id.startsWith("r:");
  const dot = hov && isDot(hov.id) && dots ? dots.find((d) => `r:${d.id}` === hov.id) : null;
  const row = hov && !dot ? rows.find((r) => r.id === hov.id) : null;
  const flip = hov && hov.pos && hov.pos.x > hov.pos.w - 300;
  return (
    <div ref={box} style={{ position: "relative" }} onMouseLeave={() => setHov(null)}>
      <SafeMap traces={traces} view={view} height={height} viewKey={`step-map-${pickRow ? pick : "all"}-${width}`} ariaLabel={ariaLabel}
               onHover={(id, pos) => setHov(id ? { id, pos } : null)}
               onClick={(id) => {
                 if (isDot(id)) { if (onDot) onDot(id.slice(2)); return; }
                 if (onPick && rows.some((r) => r.id === id)) onPick(id === pick ? "" : id);
               }} />
      {(row || dot) && hov.pos ? (
        <div className="nr-hover" style={{ top: Math.min(hov.pos.y + 14, height - 120), ...(flip ? { right: hov.pos.w - hov.pos.x + 14 } : { left: hov.pos.x + 14 }) }}>
          {dot ? dotHover(dot) : hover(row)}
        </div>
      ) : null}
    </div>
  );
}

// Legend: five labeled boxes, "Much better: 94% or more", ..., plus gray "Not enough data".
// ranges[step] = [lowest, highest] value in that step (or null); fmtV formats a value.
// higherIsBetter decides which end of each range is the open one.
export function StepLegend({ ranges, fmtV, higherIsBetter }) {
  const label = (i) => {
    const r = ranges[i];
    if (!r) return null;
    const lo = fmtV(r[0]), hi = fmtV(r[1]);
    // step 0 is "much better": for A grades that is the HIGHEST values, otherwise the lowest
    const isTop = higherIsBetter ? i === 0 : i === 4, isBottom = higherIsBetter ? i === 4 : i === 0;
    if (isTop) return `${lo} or more`;
    if (isBottom) return `under ${higherIsBetter ? fmtV(ranges.slice(0, i).reverse().find(Boolean)?.[0] ?? r[1]) : fmtV(ranges.slice(i + 1).find(Boolean)?.[0] ?? r[1])}`;
    return lo === hi ? lo : `${lo}–${hi}`;
  };
  return (
    <div className="nr-steplegend" role="list" aria-label="Map key">
      {STEP_TEXT.map((n, i) => (label(i) ? (
        <div key={n} role="listitem" className="nr-step">
          <span className="nr-step-box" style={{ background: C.steps[i] }} />
          <span><b>{n}</b> {i === 2 ? "for NYC" : "than most of NYC"}: {label(i)}</span>
        </div>
      ) : null))}
      <div role="listitem" className="nr-step">
        <span className="nr-step-box" style={{ background: C.noData, border: `1px dashed ${C.faint}` }} />
        <span>Not enough inspections to compare</span>
      </div>
    </div>
  );
}
