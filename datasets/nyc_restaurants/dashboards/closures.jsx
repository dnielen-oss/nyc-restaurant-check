import React from "react";
import { useQuery } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, usePageData, ready, firstRow,
  fmt, fmt1, pct, fmtDay, plural, picked, pickedZip,
} from "./shared/ui.jsx";
import { ChartCss, Bars, Trend, RestaurantList } from "./shared/charts.jsx";
import { SelectionPanel } from "./shared/selection.jsx";
import { trendChange, TREND_NOTE } from "./shared/trend.js";

// CLOSURES page (queries in closures.malloy). A closure is counted once, from "closed" until
// "re-opened" (DECISIONS.md #10). Inspectors close a restaurant when it is a public health hazard.

export default function Dashboard({ givens: rawGivens }) {
  const { datesQ, dates, period, ratingGivens, wait, req } = usePageData(rawGivens);
  const cardQ = useQuery(req("closure_cards"));
  const nowQ = useQuery(req("closed_now_card"));
  const trendQ = useQuery(req("closure_trend"));
  const boroQ = useQuery(req("closures_by_borough"));
  const reasonQ = useQuery(req("closure_reasons"));
  const visitsQ = useQuery(req("closing_visits"));
  const recentQ = useQuery(req("recent_closures"));

  const boro = picked(rawGivens.BOROUGH), zip = pickedZip(rawGivens);
  const where = zip ? `ZIP code ${zip}` : boro || "New York City";
  const c = wait ? null : firstRow(cardQ), now = wait ? null : firstRow(nowQ);
  const reasons = wait ? null : ready(reasonQ);
  const visits = wait ? null : firstRow(visitsQ);
  const nVisits = visits ? Number(visits.inspection_count) : 0;
  const topReason = reasons && reasons.length ? reasons[0] : null;
  const boros = wait ? null : ready(boroQ);
  const cityRate = boros && boros.length ? 1000 * boros.reduce((t, r) => t + Number(r.closure_count), 0) / Math.max(1, boros.reduce((t, r) => t + Number(r.inspection_count), 0)) : null;
  const trend = wait ? null : ready(trendQ);
  const points = trend ? trend.filter((r) => Number(r.inspection_count) >= 50).map((r) => ({ x: String(r.trend_month).slice(0, 10), y: Number(r.closures_per_1000), note: `per 1,000 inspections (${fmt(r.closure_count)} closures)` })) : null;
  const change = trend ? trendChange(trend, "closures_per_1000", "inspection_count") : null;
  const recent = wait ? null : ready(recentQ);
  const errors = [datesQ, cardQ, nowQ, trendQ, boroQ, reasonQ, visitsQ, recentQ].map((x) => x.error);

  return (
    <PageShell current="closures" filtersBar={<FilterBar givens={rawGivens} period={period} />}
               panel={<SelectionPanel givens={ratingGivens} ratingLabel={period.ratingLabel} />}>
      <ChartCss />
      <header>
        <h1>Which restaurants did inspectors close?</h1>
        <p className="nr-lead">Inspectors close a restaurant when it is a risk to health.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a borough, ZIP code or cuisine.", target: "filters" },
        { text: "See why restaurants are closed.", target: "reasons" },
        { text: "Open a recently closed restaurant.", target: "recent" },
      ]} words={[
        ["Closure", " inspectors shut it until problems are fixed."],
        ["Reopened", " a new inspection let it open again."],
        ["Closed right now", " still closed at its newest inspection."],
      ]} />
      <FriendlyError errors={errors} />

      <h2 className="nr-h2" id="glance">How many restaurants were closed in {where}?</h2>
      <p className="nr-answer" style={{ margin: 0 }}>{c ? `${plural(c.restaurants_closed, "restaurant")} closed at least once. Time: ${period.label}.` : "…"}</p>
      <div className="nr-tiles">
        <Tile q="Closed right now" loading={!now} value={now ? fmt(now.closed_now_count) : "…"} unit="restaurants"
              line={now ? "Still closed at their newest inspection." : ""} compare={now ? `Of ${plural(now.inspected_count, "inspected restaurant")}.` : ""} />
        <Tile q="Closed twice or more" loading={!c} value={c ? fmt(c.closed_twice) : "…"} unit="restaurants"
              line={c ? `Of ${plural(c.restaurants_closed, "restaurant")} closed, ${period.label}.` : ""}
              compare={c && Number(c.restaurants_closed) ? `That is ${pct(Number(c.closed_twice) / Number(c.restaurants_closed))} of them.` : ""} />
        <Tile q="Most common problem at closures" loading={!reasons || !visits} value={reasons && visits ? (topReason ? topReason.violation_group : "None") : "…"}
              line={topReason && nVisits ? `Found at ${pct(Number(topReason.inspection_count) / nVisits)} of closing visits.` : reasons ? "No closures with these filters." : ""}
              compare={reasons ? "One visit can find several problems." : ""} />
        <Tile q="Borough with the most closures" loading={!boros} value={boros ? (boros.length ? boros[0].borough : "None") : "…"}
              line={boros && boros.length ? `${fmt1(boros[0].closures_per_1000)} per 1,000 inspections.` : ""}
              compare={boros && cityRate != null ? `NYC: ${fmt1(cityRate)}. Ignores the Borough and ZIP filters.` : ""} />
      </div>

      <div className="nr-two">
        <section className="nr-card" id="reasons">
          <h3>Why are restaurants closed?</h3>
          <p className="nr-answer">{reasons && visits ? (topReason ? `${topReason.violation_group === "Pests" ? "Pest" : topReason.violation_group} problems are the most common reason.` : "No closures with these filters.") : "…"}</p>
          <Bars loading={!reasons || !visits} max={nVisits || 1} rows={reasons && visits ? reasons.map((r) => ({
            key: r.violation_group, label: r.violation_group, value: Number(r.inspection_count),
            text: pct(Number(r.inspection_count) / Math.max(1, nVisits)), color: r.violation_group === "Pests" ? C.steps[4] : C.navy,
            title: `${fmt(r.inspection_count)} of ${fmt(nVisits)} closing visits`,
          })) : null} empty="No closures with these filters." />
          <p className="nr-note">Share of closing visits that found each kind of problem, {period.label}.</p>
        </section>
        <section className="nr-card" id="trend">
          <h3>Are closures going up or down?</h3>
          <p className="nr-answer">{change ? change.text("Closures per 1,000 inspections", fmt1) : "…"}</p>
          <Trend loading={!points} points={points} show={(x) => fmt1(x)} color={C.steps[4]}
                 label="Closures per 1,000 inspections, by month" note={`Closures per 1,000 inspections, by month. ${TREND_NOTE}`} />
        </section>
      </div>

      <section className="nr-card" id="boroughs">
        <h3>Which boroughs have the most closures?</h3>
        <p className="nr-answer">{boros && boros.length > 1 ? `${boros[0].borough} has the most; ${boros[boros.length - 1].borough} the fewest.` : "…"}</p>
        <Bars loading={!boros} rows={boros ? boros.map((r) => ({
          key: r.borough, label: r.borough, value: Number(r.closures_per_1000), text: fmt1(r.closures_per_1000),
          sub: `${plural(r.closure_count, "closure")}`, color: C.navy, title: `${fmt(r.inspection_count)} inspections`,
        })) : null} />
        <p className="nr-note">Closures per 1,000 inspections, {period.label}. Follows the Cuisine filter only.</p>
      </section>

      <section className="nr-card" id="recent">
        <h3>Which restaurants were closed most recently?</h3>
        <p className="nr-answer">{recent ? (recent.length ? `${recent.filter((r) => r.still_closed).length} of the newest ${recent.length} are still closed.` : "None with these filters.") : "…"}</p>
        <RestaurantList loading={!recent} rows={recent ? recent.map((r) => ({ ...r, key: r.inspection_date,
          right: <>Closed {fmtDay(r.inspection_date)}<br /><b style={{ color: r.still_closed ? C.worseText : C.betterText }}>{r.still_closed ? "Still closed" : "Reopened"}</b></> })) : null}
                        empty="No closures with these filters." />
      </section>

      <AboutBox summary={<>Closures come from the city's restaurant inspections. Newest inspection {dates ? fmtDay(dates.newest_inspection) : "…"}.</>}
        groups={[
          { title: "How closures are counted", items: [
            "A closure runs from the visit that closed the restaurant until it reopened.",
            "Failed reopening visits during a closure are not counted again.",
            "“Closed right now” means its newest closing has no reopening after it yet.",
            "Closures are rare: under 2 in 100 inspections close a restaurant.",
          ] },
          { title: "Time", items: [
            <>Cards and charts follow the Time filter: {period.label}.</>,
            "“Closed right now” is today, whatever the Time filter.",
            "The trend starts in Jan 2024. Older months are thin.",
          ] },
        ]} />
    </PageShell>
  );
}
