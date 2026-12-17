import React, { useMemo, useState } from "react";
import { useQuery, useUrlState } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, Switch, usePeriod,
  RATINGS, STEP_TEXT, betterWorse, stepTextColor, ratingHover,
  fmt, fmt1, pct, fmtDay, fmtMonth, plural, picked, pickedZip, rowsOf, firstRow, shortHoods,
} from "./shared/ui.jsx";
import { StepMap, StepLegend } from "./shared/map.jsx";
import { RankedList, usePick } from "./shared/ranked.jsx";
import { SelectionPanel } from "./shared/selection.jsx";

// Main page: "How clean are NYC's restaurants?" (queries in overview.malloy). Written for people
// choosing where to eat, skimming on a phone: short sentences, the point first, details in
// "About this data" at the bottom. Words: "restaurant" for every food place the city grades,
// "inspection" for one visit, "critical violation" as the city names it, "rat signs" for
// active rat signs found by a rodent inspection at the building.

const MAP_H = 760; // taller than wide: the five boroughs fill it

// What colors the map. value: the zip_stats field; show: how a value reads; unit: after the value.
const MEASURES = [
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

// ── At a glance: four cards, each a different question ───────────────────────────────────────
function AtAGlance({ where, period, grades, insp, rats, city, cityInsp, cityRats, scoped, cuisine }) {
  const nyc = (v) => (scoped && v != null ? v : null);
  return (
    <div className="nr-tiles">
      <Tile q="Restaurants with an A right now" loading={!grades}
            value={grades ? pct(grades.current_a_share) : "…"}
            line={grades ? `${fmt(grades.current_a_count)} of ${plural(grades.graded_restaurants, "graded restaurant")}.` : ""}
            compare={grades ? `${nyc(city) ? `NYC: ${pct(city.current_a_share)}. ` : ""}Higher is better.` : ""} />
      <Tile q="Inspections with a critical violation" loading={!insp}
            value={insp ? pct(insp.critical_rate) : "…"}
            line={insp ? `${fmt(insp.critical_inspection_count)} of ${plural(insp.inspection_count, "inspection")}, ${period}.` : ""}
            compare={insp ? `${nyc(cityInsp) ? `NYC: ${pct(cityInsp.critical_rate)}. ` : ""}Lower is better.` : ""} />
      <Tile q="Closures by inspectors" loading={!insp || !grades}
            value={insp ? fmt(insp.closure_count) : "…"}
            line={insp && grades ? `${plural(insp.restaurants_closed, "restaurant")} closed, ${period}. ${fmt(grades.closed_now_count)} still closed now.` : ""}
            compare={insp ? `${fmt1(insp.closures_per_1000)} per 1,000 inspections${nyc(cityInsp) ? `. NYC: ${fmt1(cityInsp.closures_per_1000)}` : ""}. Lower is better.` : ""} />
      <Tile q="Restaurant buildings with rat signs" loading={!rats}
            value={rats ? pct(rats.building_active_share) : "…"}
            line={rats ? `${fmt(rats.buildings_with_active_signs)} of ${plural(rats.buildings_inspected, "inspected building")}, ${period}.` : ""}
            compare={rats ? `${nyc(cityRats) ? `NYC: ${pct(cityRats.building_active_share)}. ` : ""}Found at the building, not one restaurant${cuisine ? " (all cuisines)" : ""}.` : ""} />
    </div>
  );
}

// ── The map and its clickable list ───────────────────────────────────────────────────────────
function ZipMap({ zips, boro, zipFilter, cuisine, period }) {
  const [measureId, setMeasureId] = useUrlState("color", "grade");
  const [order, setOrder] = useUrlState("order", "worst");
  const [pick, setPick] = usePick();
  const [focus, setFocus] = useState(null);
  const m = MEASURES.find((x) => x.id === measureId) || MEASURES[0];
  const r = RATINGS.find((x) => x.key === m.rating);
  const step = (z) => betterWorse(z[m.rating], r.higherIsBetter);
  const rows = useMemo(() => (zips || []).map((z) => ({ id: z.zip_area, shape: z.shape_geojson, step: step(z), z })), [zips, measureId]);
  // Legend: the lowest and highest value in each step (step 0 = much better).
  const ranges = useMemo(() => [0, 1, 2, 3, 4].map((s) => {
    const v = rows.filter((x) => x.step === s).map((x) => Number(x.z[m.field]));
    return v.length ? [Math.min(...v), Math.max(...v)] : null;
  }), [rows, measureId]);
  // The list: rated ZIP codes (in the borough filter, if set), worst or best first.
  const ranked = useMemo(() => {
    const list = rows.filter((x) => x.step != null && (!boro || x.z.borough === boro));
    const dir = order === "worst" ? -1 : 1;
    const sign = r.higherIsBetter ? -1 : 1; // sort by "worse" = lower A share, higher everything else
    list.sort((a, b) => dir * (a.step - b.step) || dir * sign * (Number(a.z[m.field]) - Number(b.z[m.field])));
    return list.slice(0, 10);
  }, [rows, order, boro, measureId]);
  const best = useMemo(() => {
    const list = rows.filter((x) => x.step != null && (!boro || x.z.borough === boro));
    const sign = r.higherIsBetter ? -1 : 1;
    list.sort((a, b) => a.step - b.step || sign * (Number(a.z[m.field]) - Number(b.z[m.field])));
    return list.length > 1 ? { top: list[0], bottom: list[list.length - 1] } : null;
  }, [rows, boro, measureId]);
  const name = (x) => `${x.id} (${shortHoods(x.z.neighborhoods).split(", ")[0]})`;
  const fmtV = (v) => (m.id === "closure" ? fmt1(v) : pct(v));
  const loading = !zips;
  const shownPick = pick || zipFilter || "";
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
    <section className="nr-card" id="map">
      <h3>Which ZIP codes do better or worse?</h3>
      <p className="nr-answer">
        {loading || !best ? "…" : <>{m.best}: <b style={{ color: C.betterText }}>{name(best.top)}</b>. {m.worst}: <b style={{ color: C.worseText }}>{name(best.bottom)}</b>.</>}
      </p>
      <p className="nr-period-tag">Rated on inspections {period}. The cards above use the time you picked.</p>
      <div className="nr-mapctl">
        <span className="nr-flabel">Color the map by</span>
        <Switch small label="Color the map by" value={m.id} onChange={(v) => { setMeasureId(v); setFocus(null); }}
                options={MEASURES.map((x) => [x.id, x.label])} />
      </div>
      <div className="nr-mapwrap">
        <div>
          {loading ? <div style={{ height: MAP_H, borderRadius: 8, background: C.chrome, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub }}>Loading the map…</div>
            : <StepMap rows={rows} hover={hover} pick={shownPick} focus={focus} onPick={setPick} height={MAP_H}
                       ariaLabel={`Map of NYC ZIP codes colored by ${m.label.toLowerCase()}`} />}
          <StepLegend ranges={ranges} fmtV={fmtV} higherIsBetter={r.higherIsBetter} />
          <p className="nr-note">{m.what} {cuisine && m.id !== "rodent" ? `${cuisine} restaurants only. ` : ""}{m.id === "rodent" ? "All cuisines. " : ""}{period === "…" ? "" : `Rated on inspections ${period}.`}</p>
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

// ── About this data ─────────────────────────────────────────────────────────────────────────
function About({ dates }) {
  const d = dates || {};
  return (
    <AboutBox
      summary={<>NYC health inspections of restaurants and rodent inspections at their buildings, from NYC Open Data. Updated daily; newest inspection {dates ? fmtDay(d.newest_inspection) : "…"}.</>}
      groups={[
        { title: "Where the data comes from", items: [
          "DOHMH restaurant inspection results: one row per violation found.",
          "DOHMH rodent inspections, matched to restaurants by building lot.",
          "ZIP code areas and neighborhood names from NYC Planning maps.",
          <>City file of {fmtDay(d.city_file_date)}. Site built {fmtDay(d.built_on)}.</>,
        ] },
        { title: "How grades work", items: [
          "A lower score is better: 0–13 is an A, 14–27 a B, 28 or more a C.",
          "“Grade pending” means the restaurant can challenge its grade. It is not a C.",
          "“Right now” is each restaurant's newest grade.",
          "Restaurants that close for good drop out of the city's file.",
        ] },
        { title: "Words on this page", items: [
          "Violation: something the inspector found. Not a complaint from the public.",
          "Critical violation: one that could make people sick.",
          "Closure: inspectors shut the restaurant until it fixes the problems.",
          "Pests: the inspector found mice, rats, roaches or flies inside.",
          "Rat signs: a rodent inspection at the building found active rat signs.",
        ] },
        { title: "How ZIP codes are compared", items: [
          "Each ZIP code is ranked against the others, then split into five equal groups.",
          "“Better” means fewer closures, violations, pests or rat signs, or more A grades.",
          "Behind that: “much lower” to “much higher” numbers. Hover a ZIP code to see them.",
          "A ZIP code needs 100 inspections, 20 of them graded, to be compared.",
          "For rat signs, it needs 20 inspected restaurant buildings.",
          "The five ratings are never added together.",
        ] },
        { title: "Time and places", items: [
          <>“Last 12 months” runs to the newest inspection: {fmtMonth(d.last_12_months_from)} to {fmtMonth(d.newest_inspection)}.</>,
          "“Since 2022” starts on Jan 1, 2022.",
          "Rat signs are per building. Several restaurants can share one building.",
          "Restaurants without a ZIP code still count for NYC and their borough.",
        ] },
      ]} />
  );
}

// ── Page ────────────────────────────────────────────────────────────────────────────────────
export default function Dashboard({ givens: rawGivens }) {
  const datesQ = useQuery({ query: "data_dates" });
  const dates = firstRow(datesQ);
  const period = usePeriod(dates);
  // Every query waits for the dates, so the time window is right from the first number.
  const givens = useMemo(() => ({ ...rawGivens, PERIOD: period.filter || "" }), [JSON.stringify(rawGivens), period.filter]);
  const wait = !period.filter;
  const q = (name) => (wait ? { skip: true } : { query: name, givens });
  const gradesQ = useQuery(q("glance_grades"));
  const inspQ = useQuery(q("glance_inspections"));
  const ratsQ = useQuery(q("glance_rodents"));
  const cityQ = useQuery(q("city_grades"));
  const cityInspQ = useQuery(q("city_inspections"));
  const cityRatsQ = useQuery(q("city_rodents"));
  // The map and "Your selection" rate ZIP codes on inspections since 2022 (DECISIONS.md #19).
  const ratingGivens = useMemo(() => ({ ...rawGivens, PERIOD: period.ratingFilter || "" }), [JSON.stringify(rawGivens), period.ratingFilter]);
  const zipsQ = useQuery(wait ? { skip: true } : { query: "map_zips", givens: ratingGivens });
  const val = (qq) => (wait ? null : firstRow(qq));

  const boro = picked(rawGivens.BOROUGH), zip = pickedZip(rawGivens), cuisine = picked(rawGivens.CUISINE);
  const where = zip ? `ZIP code ${zip}` : boro || "New York City";
  const scoped = !!(zip || boro);
  const grades = val(gradesQ);
  const answer = !grades ? "…" : grades.graded_restaurants
    ? `About ${fmt(10 * grades.current_a_share)} in 10 graded ${cuisine ? `${cuisine} ` : ""}restaurants have an A right now.`
    : "No graded restaurants match these filters.";
  const errors = [datesQ, gradesQ, inspQ, ratsQ, cityQ, cityInspQ, cityRatsQ, zipsQ].map((x) => x.error);

  return (
    <PageShell current="overview" filtersBar={<FilterBar givens={rawGivens} period={period} />}
               panel={<SelectionPanel givens={ratingGivens} ratingLabel={period.ratingLabel} />}>
      <header>
        <h1>How clean are NYC's restaurants?</h1>
        <p className="nr-lead">See inspection grades, closures and rat signs before you eat out.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a borough, ZIP code or cuisine.", target: "filters" },
        { text: "Read the four cards.", target: "glance" },
        { text: "Click a ZIP code on the map.", target: "map" },
      ]} words={[
        ["A grade", " score 0–13; lower is better."],
        ["Critical violation", " could make people sick."],
        ["Closure", " shut by inspectors until fixed."],
        ["Rat signs", " found at the building."],
      ]} />
      <FriendlyError errors={errors} />
      <h2 className="nr-h2" id="glance">How are restaurants doing in {where}?</h2>
      <p className="nr-answer" style={{ margin: 0 }}>{grades ? `${answer} Time: ${period.label}.` : "…"}</p>
      <AtAGlance where={where} period={period.label} grades={grades} insp={val(inspQ)} rats={val(ratsQ)}
                 city={val(cityQ)} cityInsp={val(cityInspQ)} cityRats={val(cityRatsQ)} scoped={scoped} cuisine={cuisine} />
      <ZipMap zips={wait ? null : rowsOf(zipsQ)} boro={boro} zipFilter={zip} cuisine={cuisine} period={period.ratingLabel} />
      <About dates={dates} />
    </PageShell>
  );
}
