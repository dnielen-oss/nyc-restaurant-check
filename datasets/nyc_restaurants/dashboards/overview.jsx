import React, { useMemo } from "react";
import { useQuery } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, Switch, usePeriod,
  RATINGS, STEP_TEXT, betterWorse, stepTextColor, ratingHover,
  fmt, fmt1, pct, fmtDay, fmtMonth, plural, picked, pickedZip, rowsOf, firstRow, shortHoods,
} from "./shared/ui.jsx";
import { ZipMapSection } from "./shared/zipmap.jsx";
import { SelectionPanel } from "./shared/selection.jsx";

// Main page: "How clean are NYC's restaurants?" (queries in overview.malloy). Written for people
// choosing where to eat, skimming on a phone: short sentences, the point first, details in
// "About this data" at the bottom. Words: "restaurant" for every food place the city grades,
// "inspection" for one visit, "critical violation" as the city names it, "rat signs" for
// active rat signs found by a rodent inspection at the building.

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
      <ZipMapSection zips={wait ? null : rowsOf(zipsQ)} boro={boro} zipFilter={zip} cuisine={cuisine} period={period.ratingLabel} />
      <About dates={dates} />
    </PageShell>
  );
}
