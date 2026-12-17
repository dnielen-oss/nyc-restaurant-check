// Ranked lists next to maps, the same on every page (from Seattle Rent Check):
//   - hovering an item outlines its area on the map;
//   - clicking it picks it: taxi-yellow outline, the map zooms to it, "Your selection" shows it;
//   - a picked ZIP code gets a "Filter page to this ZIP code" link;
//   - clicking it again, or Clear filters, goes back to all of NYC.
// The picked id lives in the page address as "pick", so Clear filters can reset it.
import React from "react";
import { filters, useGiven, useUrlState } from "@malloyyo/dashboard";

export const usePick = () => useUrlState("pick", "");

// items: [{ id, title, value, sub, color }]
export function RankedList({ items, pick, setPick, setFocus, label }) {
  const zipG = useGiven("ZIP");
  return (
    <ol className="nr-ranked" aria-label={label}>
      {items.map((it) => {
        const on = pick === it.id;
        return (
          <li key={it.id} className={on ? "on" : ""} onMouseEnter={() => setFocus(it.id)} onMouseLeave={() => setFocus(null)}>
            <button type="button" aria-pressed={on} onClick={() => setPick(on ? "" : it.id)}
                    onFocus={() => setFocus(it.id)} onBlur={() => setFocus(null)}>
              <span className="nr-ranked-t">{it.title}</span>
              <span className="nr-ranked-v" style={{ color: it.color }}>{it.value}</span>
              {it.sub ? <span className="nr-ranked-s">{it.sub}</span> : null}
            </button>
            {on ? (
              <button type="button" className="nr-ranked-link" onClick={() => { setPick(""); zipG.set(filters.oneOf(it.id)); }}>
                Filter page to this ZIP code →
              </button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
