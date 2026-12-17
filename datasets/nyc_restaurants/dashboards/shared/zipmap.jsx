// The ZIP code map with its clickable Best/Worst list, the same on every page (DECISIONS.md #24):
//   - five stepped colors (much better ... much worse) and a labeled legend;
//   - a tag saying ratings use inspections since 2022 (DECISIONS.md #19);
//   - a list beside it: hovering outlines a ZIP code, clicking picks it everywhere
//     (map, list, "Your selection", and the other pages);
//   - optional restaurant dots, which open the restaurant's page.
// The page passes map_zips rows (shared/common.malloy) and which measures it shows.
import React, { useMemo, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import {
  C, Switch, RATINGS, STEP_TEXT, betterWorse, stepTextColor, ratingHover,
  fmt1, pct, fmtDay, plural, shortHoods, titleCase,
} from "./ui.jsx";
import { StepMap, StepLegend } from "./map.jsx";
import { RankedList, usePick } from "./ranked.jsx";
import { useOpenRestaurant } from "./charts.jsx";

export const MAP_H = 760; // taller than wide: the five boroughs fill it (DECISIONS.md #20)

// What can color the map. field: the map_zips value; show: how it reads; unit: after the value.
export const MEASURES = [
  { id: "grade", rating: "grade_rating", field: "grade_a_share", label: "A grades", show: pct, unit: "A grades",
    best: "Most A grades", worst: "Fewest A grades", what: "Share of graded inspections that gave an A." },
  { id: "closure", rating: "closure_rating", field: "closures_per_1000", label: "Closures", show: fmt1, unit: "per 1,000 inspections",
    best: "Fewest closures", worst: "Most closures", what: "Closures by inspectors per 1,000 inspections." },
  { id: "critical", rating: "critical_rating", field: "critical_rate", label: "Critical violations", show: pct, unit: "of inspections",
    best: "Fewest critical violations", worst: "Most critical violations", what: "Share of inspections with a critical violation." },
  { id: "pest", rating: "pest_rating", field: "pest_rate", label: "Pests", show: pct, unit: "of inspections",
    best: "Fewest pests found", worst: "Most pests found", what: "Share of inspections where the inspector found pests." },
  { id: "rodent", rating: "rodent_rating", field: "building_active_share", label: "Rat signs", show: pct, unit: "of buildings",
    best: "Fewest rat signs", worst: "Most rat signs", what: "Share of restaurant buildings where rat signs were found." },
];

// zips: map_zips rows (null while loading). measures: ids this page offers (the first is the default).
// dots: { rows: [{ camis, name, address, latitude, longitude, ... }], label, hover(row) } or null.
export function ZipMapSection({ id = "map", title, zips, boro, zipFilter, cuisine, period, measures = MEASURES.map((m) => m.id), dots = null, timeNote }) {
  const offered = MEASURES.filter((m) => measures.includes(m.id));
  const [measureId, setMeasureId] = useUrlState("color", offered[0].id);
  const [order, setOrder] = useUrlState("order", "worst");
  const [showDots, setShowDots] = useState(true);
  const [pick, setPick] = usePick();
  const [focus, setFocus] = useState(null);
  const open = useOpenRestaurant();
  const m = offered.find((x) => x.id === measureId) || offered[0];
  const r = RATINGS.find((x) => x.key === m.rating);
  const step = (z) => betterWorse(z[m.rating], r.higherIsBetter);
  const rows = useMemo(() => (zips || []).map((z) => ({ id: z.zip_area, shape: z.shape_geojson, step: step(z), z })), [zips, m.id]);
  // Legend: the lowest and highest value in each step (step 0 = much better).
  const ranges = useMemo(() => [0, 1, 2, 3, 4].map((s) => {
    const v = rows.filter((x) => x.step === s).map((x) => Number(x.z[m.field]));
    return v.length ? [Math.min(...v), Math.max(...v)] : null;
  }), [rows, m.id]);
  // Rated ZIP codes (in the borough filter, if set), best first.
  const sorted = useMemo(() => {
    const list = rows.filter((x) => x.step != null && (!boro || x.z.borough === boro));
    const sign = r.higherIsBetter ? -1 : 1;
    return list.sort((a, b) => a.step - b.step || sign * (Number(a.z[m.field]) - Number(b.z[m.field])));
  }, [rows, boro, m.id]);
  const ranked = (order === "worst" ? [...sorted].reverse() : sorted).slice(0, 10);
  const name = (x) => `${x.id} (${shortHoods(x.z.neighborhoods).split(", ")[0]})`;
  const fmtV = (v) => (m.id === "closure" ? fmt1(v) : pct(v));
  const loading = !zips;
  const shownPick = pick || zipFilter || "";
  const dotRows = useMemo(() => (dots && dots.rows && showDots
    ? dots.rows.map((d) => ({ ...d, id: String(d.camis), lat: Number(d.latitude), lon: Number(d.longitude) })) : null), [dots && dots.rows, showDots]);
  const hover = (x) => {
    const z = x.z, s = x.step;
    return (
      <>
        <b>{z.zip_area}</b> · {shortHoods(z.neighborhoods)}<br />
        {s == null ? "Not enough inspections to compare." : (
          <><span style={{ color: stepTextColor(s), fontWeight: 700 }}>{STEP_TEXT[s]} {s === 2 ? "for NYC" : "than most of NYC"}</span><br />
            {m.show(z[m.field])} {m.unit}<br />
            <span style={{ color: C.sub }}>{ratingHover(r, z[m.rating])}</span></>
        )}
        <br /><span style={{ color: C.sub }}>{plural(z.restaurants, "restaurant")} inspected. Click to pick.</span>
      </>
    );
  };
  return (
    <section className="nr-card" id={id}>
      <h3>{title || "Which ZIP codes do better or worse?"}</h3>
      <p className="nr-answer">
        {loading || sorted.length < 2 ? "…" : <>{m.best}: <b style={{ color: C.betterText }}>{name(sorted[0])}</b>. {m.worst}: <b style={{ color: C.worseText }}>{name(sorted[sorted.length - 1])}</b>.</>}
      </p>
      <p className="nr-period-tag">Rated on inspections {period}. {timeNote || "The cards above use the time you picked."}</p>
      {offered.length > 1 || dots ? (
        <div className="nr-mapctl">
          {offered.length > 1 ? (
            <>
              <span className="nr-flabel">Color the map by</span>
              <Switch small label="Color the map by" value={m.id} onChange={(v) => { setMeasureId(v); setFocus(null); }}
                      options={offered.map((x) => [x.id, x.label])} />
            </>
          ) : null}
          {dots ? (
            <label className="nr-check">
              <input type="checkbox" checked={showDots} onChange={(e) => setShowDots(e.target.checked)} />
              <span className="nr-dot-key" aria-hidden="true" /> {dots.label}{dots.rows ? ` (${dots.rows.length})` : ""}
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="nr-mapwrap">
        <div>
          {loading ? <div style={{ height: MAP_H, borderRadius: 8, background: C.chrome, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub }}>Loading the map…</div>
            : <StepMap rows={rows} hover={hover} pick={shownPick} focus={focus} onPick={setPick} height={MAP_H}
                       dots={dotRows} dotHover={dots ? dots.hover : null} onDot={open}
                       ariaLabel={`Map of NYC ZIP codes colored by ${m.label.toLowerCase()}`} />}
          <StepLegend ranges={ranges} fmtV={fmtV} higherIsBetter={r.higherIsBetter} />
          <p className="nr-note">
            {m.what} {cuisine && m.id !== "rodent" ? `${cuisine} restaurants only. ` : ""}{m.id === "rodent" ? "All cuisines. " : ""}
            {period === "…" ? "" : `Rated on inspections ${period}.`}
            {dots ? " Click a dot to open that restaurant." : ""}
          </p>
        </div>
        <div>
          <div className="nr-mapctl" style={{ justifyContent: "space-between" }}>
            <span className="nr-flabel">{boro ? `${boro}: ` : ""}{order === "worst" ? "Worst 10" : "Best 10"}</span>
            <Switch small label="List order" value={order} onChange={setOrder} options={[["worst", "Worst first"], ["best", "Best first"]]} />
          </div>
          <p className="nr-hint">Hover to find it on the map. Click to pick it.</p>
          {loading ? <p className="nr-note">…</p> : (
            <RankedList label={`ZIP codes, ${order} first`} pick={pick} setPick={setPick} setFocus={setFocus}
              items={ranked.map((x) => ({ id: x.id, title: x.id, value: fmtV(x.z[m.field]), color: stepTextColor(x.step),
                sub: `${shortHoods(x.z.neighborhoods)} · ${STEP_TEXT[x.step]}` }))} />
          )}
        </div>
      </div>
    </section>
  );
}

// Hover text for a restaurant dot.
export const restaurantDotHover = (lines) => (d) => (
  <>
    <b>{titleCase(d.name)}</b><br />
    {titleCase(d.address)}{d.zip_area ? `, ${d.zip_area}` : ""}<br />
    {lines(d)}<br />
    <span style={{ color: C.sub }}>Click to open its page.</span>
  </>
);
export { fmtDay };
