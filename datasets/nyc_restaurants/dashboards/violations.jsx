import React from "react";
import { useQuery } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, usePageData, ready, firstRow,
  fmt, fmt1, pct, fmtDay, plural, picked, pickedZip,
} from "./shared/ui.jsx";
import { ChartCss, Bars, Trend, RestaurantList } from "./shared/charts.jsx";
import { SelectionPanel } from "./shared/selection.jsx";
import { ZipMapSection } from "./shared/zipmap.jsx";
import { trendChange, TREND_NOTE } from "./shared/trend.js";

// VIOLATIONS & PESTS page (queries in violations.malloy). Violations are what the inspector found,
// not complaints. Pests here are found INSIDE the restaurant by its inspector; rat signs come from
// separate rodent inspections of the whole building lot (DECISIONS.md #11).

// "Non-food contact surface or equipment made of unacceptable material, not kept clean, ..." ->
// "Non-food contact surface or equipment made of unacceptable material" (the full text is in the hover).
const shortName = (v) => {
  const s = String(v || "");
  let cut = s.split(/, (?=[a-z])/)[0];
  if (cut.length < 25) cut = s; // "Food, supplies or equipment ..." would leave just "Food"
  return cut.length > 90 ? cut.slice(0, 88).replace(/\s+\S*$/, "") + "…" : cut;
};
const RODENT_TEXT = {
  "Passed": ["Passed", "No active rat signs found.", C.steps[0]],
  "Active rat signs": ["Active rat signs", "Fresh signs of rats at the building.", C.steps[4]],
  "Failed for another reason": ["Failed for another reason", "For example garbage or harborage.", C.steps[3]],
};

export default function Dashboard({ givens: rawGivens }) {
  const { datesQ, dates, period, ratingGivens, wait, req } = usePageData(rawGivens);
  const cardQ = useQuery(req("violation_cards"));
  const cityQ = useQuery(req("city_violation_cards"));
  const ratQ = useQuery(req("rodent_cards"));
  const kindQ = useQuery(req("violation_kinds"));
  const topQ = useQuery(req("top_violations"));
  const pestQ = useQuery(req("pest_kinds"));
  const trendQ = useQuery(req("pest_trend"));
  const recentQ = useQuery(req("recent_pests"));

  const zipsQ = useQuery(req("map_zips", ratingGivens));
  const boro = picked(rawGivens.BOROUGH), zip = pickedZip(rawGivens), cuisine = picked(rawGivens.CUISINE);
  const where = zip ? `ZIP code ${zip}` : boro || "New York City";
  const scoped = !!(zip || boro || cuisine);
  const v = wait ? null : firstRow(cardQ), city = wait ? null : firstRow(cityQ), rat = wait ? null : firstRow(ratQ);
  const pests = wait ? null : ready(pestQ);
  const topPest = pests && pests.length ? pests[0] : null;
  const kinds = wait ? null : ready(kindQ);
  const top = wait ? null : ready(topQ);
  const trend = wait ? null : ready(trendQ);
  const points = trend ? trend.filter((r) => Number(r.inspection_count) >= 30).map((r) => ({ x: String(r.trend_month).slice(0, 10), y: Number(r.pest_rate), note: `of ${fmt(r.inspection_count)} inspections` })) : null;
  const change = trend ? trendChange(trend, "pest_rate", "inspection_count") : null;
  const recent = wait ? null : ready(recentQ);
  const nInsp = v ? Number(v.inspection_count) : 0;
  const errors = [zipsQ, datesQ, cardQ, cityQ, ratQ, kindQ, topQ, pestQ, trendQ, recentQ].map((x) => x.error);
  const nyc = (txt) => (scoped && city ? txt : "");
  const ratRows = rat ? ["Passed", "Active rat signs", "Failed for another reason"].map((k) => {
    const n = Number(k === "Passed" ? rat.passed_count : k === "Active rat signs" ? rat.active_signs_count : rat.failed_other_count);
    return { key: k, label: RODENT_TEXT[k][0], sub: RODENT_TEXT[k][1], value: n, color: RODENT_TEXT[k][2],
      text: pct(n / Math.max(1, Number(rat.rodent_inspection_count))), title: `${fmt(n)} rodent inspections` };
  }) : null;

  return (
    <PageShell current="violations" filtersBar={<FilterBar givens={rawGivens} period={period} />}
               panel={<SelectionPanel givens={ratingGivens} ratingLabel={period.ratingLabel} />}>
      <ChartCss />
      <header>
        <h1>What do inspectors find?</h1>
        <p className="nr-lead">Violations, pests inside restaurants, and rat signs at their buildings.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a borough, ZIP code or cuisine.", target: "filters" },
        { text: "See the most common problems.", target: "kinds" },
        { text: "Check pests and rat signs.", target: "pests" },
      ]} words={[
        ["Violation", " a problem the inspector found."],
        ["Critical", " could make people sick."],
        ["Pests", " found inside by the inspector."],
        ["Rat signs", " found at the building."],
      ]} />
      <FriendlyError errors={errors} />

      <h2 className="nr-h2" id="glance">What did inspectors find in {where}?</h2>
      <p className="nr-answer" style={{ margin: 0 }}>{v ? `About ${fmt(v.violations_per_inspection)} violations per inspection. Time: ${period.label}.` : "…"}</p>
      <div className="nr-tiles">
        <Tile q="Violations per inspection" loading={!v} value={v ? fmt1(v.violations_per_inspection) : "…"}
              line={v ? `${fmt(v.total_violations)} violations at ${plural(v.inspection_count, "inspection")}.` : ""}
              compare={v ? `${nyc(`NYC: ${fmt1(city && city.violations_per_inspection)}. `)}Lower is better.` : ""} />
        <Tile q="Inspections that found pests inside" loading={!v} value={v ? pct(v.pest_rate) : "…"}
              line={v ? `${fmt(v.pest_inspection_count)} inspections found mice, rats, roaches or flies.` : ""}
              compare={v ? `${nyc(`NYC: ${pct(city && city.pest_rate)}. `)}Lower is better.` : ""} />
        <Tile q="Pest found most often" loading={!pests} value={pests ? (topPest ? topPest.pest_type : "None") : "…"}
              line={pests ? (topPest ? `Found at ${plural(topPest.inspection_count, "inspection")}, ${period.label}.` : "No pests found with these filters.") : ""}
              compare={pests && topPest && nInsp ? `That is ${pct(Number(topPest.inspection_count) / nInsp)} of all inspections.` : ""} />
        <Tile q="Rodent inspections that found rat signs" loading={!rat} value={rat ? pct(rat.active_signs_share) : "…"}
              line={rat ? `${fmt(rat.active_signs_count)} of ${plural(rat.rodent_inspection_count, "rodent inspection")} at restaurant buildings.` : ""}
              compare={rat ? `At the building, not one restaurant${cuisine ? " (all cuisines)" : ""}.` : ""} />
      </div>

      <div className="nr-two">
        <section className="nr-card" id="kinds">
          <h3>What kinds of problems do inspectors find?</h3>
          <p className="nr-answer">{kinds && kinds.length && nInsp ? `${kinds[0].violation_group === "Pests" ? "Pest" : kinds[0].violation_group} problems are most common: ${pct(Number(kinds[0].inspection_count) / nInsp)} of inspections.` : "…"}</p>
          <Bars loading={!kinds || !v} rows={kinds && v ? kinds.map((r) => ({
            key: r.violation_group, label: r.violation_group === "Pests" ? "Pests or what attracts them" : r.violation_group, value: Number(r.inspection_count),
            text: pct(Number(r.inspection_count) / nInsp), color: r.violation_group === "Pests" ? C.steps[4] : C.navy,
            sub: Number(r.critical_violation_count) ? `${pct(Number(r.critical_violation_count) / Number(r.violation_count))} of these are critical` : "None critical",
            title: `${fmt(r.violation_count)} violations at ${fmt(r.inspection_count)} inspections`,
          })) : null} max={nInsp || 1} />
          <p className="nr-note">Share of inspections with this kind of violation, {period.label}. “Pests or what attracts them” also counts gaps and garbage.</p>
        </section>
        <section className="nr-card" id="top">
          <h3>Which violations are most common?</h3>
          <p className="nr-answer">{top && top.length ? `The top one is ${top[0].severity === "Critical" ? "critical" : "not critical"}: ${shortName(top[0].violation).toLowerCase()}.` : "…"}</p>
          <Bars loading={!top} rows={top ? top.map((r, i) => ({
            key: `${i}`, city: true, label: shortName(r.violation), value: Number(r.violation_count), text: fmt(r.violation_count),
            sub: r.severity === "Critical" ? "Critical" : "Not critical", color: r.severity === "Critical" ? C.steps[4] : C.steps[2],
            title: r.violation,
          })) : null} />
          <p className="nr-note">Rust bars are critical violations. Hover a bar for the city's full wording.</p>
        </section>
      </div>

      <div className="nr-two" id="pests">
        <section className="nr-card">
          <h3>Which pests do inspectors find inside?</h3>
          <p className="nr-answer">{pests ? (topPest ? `${topPest.pest_type} are found most often.` : "No pests found with these filters.") : "…"}</p>
          <Bars loading={!pests || !v} rows={pests && v ? pests.map((r) => ({
            key: r.pest_type, label: r.pest_type, value: Number(r.inspection_count), text: pct(Number(r.inspection_count) / Math.max(1, nInsp)),
            color: C.steps[4], title: `${fmt(r.inspection_count)} inspections`,
          })) : null} max={pests && pests.length ? Number(pests[0].inspection_count) : 1} empty="No pests found with these filters." />
          <p className="nr-note">Share of inspections where the inspector found them, or signs of them, inside.</p>
        </section>
        <section className="nr-card">
          <h3>Are pests found more or less often?</h3>
          <p className="nr-answer">{change ? change.text("Pest findings", pct) : "…"}</p>
          <Trend loading={!points} points={points} show={pct} color={C.steps[4]}
                 label="Share of inspections that found pests, by month" note={`Share of inspections that found pests, by month. ${TREND_NOTE}`} />
        </section>
      </div>

      <ZipMapSection title="Where do inspectors find the most problems?" measures={["critical", "pest", "rodent"]} zips={wait ? null : ready(zipsQ)}
                     boro={boro} zipFilter={zip} cuisine={cuisine} period={period.ratingLabel} />

      <section className="nr-card" id="rats">
        <h3>What did rodent inspections find at restaurant buildings?</h3>
        <p className="nr-answer">{rat ? `${pct(Number(rat.passed_count) / Math.max(1, Number(rat.rodent_inspection_count)))} passed; ${pct(rat.active_signs_share)} found active rat signs.` : "…"}</p>
        <Bars loading={!ratRows} rows={ratRows} max={rat ? Number(rat.rodent_inspection_count) : 1} />
        <p className="nr-note">City rodent inspections of buildings with restaurants, {period.label}. A building can hold several restaurants and homes. These results are for the building, not one restaurant.</p>
      </section>

      <section className="nr-card" id="recent">
        <h3>Where were pests found most recently?</h3>
        <p className="nr-answer">{recent ? (recent.length ? "The newest inspections that found pests inside are below." : "None with these filters.") : "…"}</p>
        <RestaurantList loading={!recent} rows={recent ? recent.map((r) => ({ ...r, what: "Pests found", date: r.inspection_date, extra: plural(r.pest_findings, "finding") })) : null}
                        empty="No pests found with these filters." />
        <p className="nr-note">A restaurant may have fixed the problem since. The badge is its grade now.</p>
      </section>

      <AboutBox summary={<>Violations come from the city's restaurant inspections; rat signs from its rodent inspections. Newest inspection {dates ? fmtDay(dates.newest_inspection) : "…"}.</>}
        groups={[
          { title: "Violations", items: [
            "A violation is a problem the inspector found. It is not a complaint from the public.",
            "Critical violations are the ones most likely to make people sick.",
            "Kinds of problems are grouped from the city's wording. Codes changed over time, so we don't use them.",
          ] },
          { title: "Pests and rat signs", items: [
            "Pests: the restaurant's inspector found mice, rats, roaches or flies inside, or signs of them.",
            "Rat signs: a separate rodent inspection of the whole building found fresh signs of rats.",
            "A building can hold several restaurants and homes. Rat signs are never blamed on one restaurant.",
            "Rodent results ignore the Cuisine filter: they belong to the building.",
          ] },
          { title: "Time", items: [
            <>Cards and charts follow the Time filter: {period.label}.</>,
            "The trend starts in Jan 2024. Older months are thin.",
          ] },
        ]} />
    </PageShell>
  );
}
