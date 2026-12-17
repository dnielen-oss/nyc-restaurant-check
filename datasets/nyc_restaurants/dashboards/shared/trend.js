// The one-sentence answer under a trend chart: the first three months against the last three full
// months, each weighted by its count. "went up from 85% to 88%", or "stayed about the same".
export const TREND_NOTE = "Starts in Jan 2024: older months are thin.";

export function trendChange(rows, field, weight) {
  const usable = rows.filter((r) => r[field] != null && Number(r[weight]) > 0);
  if (usable.length < 7) return null;
  const full = usable.slice(0, -1); // the newest month is not complete yet
  const avg = (part) => {
    const w = part.reduce((t, r) => t + Number(r[weight]), 0);
    return w ? part.reduce((t, r) => t + Number(r[field]) * Number(r[weight]), 0) / w : null;
  };
  const first = avg(full.slice(0, 3)), last = avg(full.slice(-3));
  if (first == null || last == null) return null;
  const rel = first ? (last - first) / first : 0;
  return {
    first, last,
    text: (what, show) => (Math.abs(rel) < 0.05
      ? `${what} stayed about the same: ${show(first)} early 2024, ${show(last)} lately.`
      : `${what} went ${last > first ? "up" : "down"} from ${show(first)} in early 2024 to ${show(last)} lately.`),
  };
}
