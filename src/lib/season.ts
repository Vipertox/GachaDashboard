import type { Season } from "../model/types";

/** "S1 · Season of Snowfall" bzw. nur der Name, wenn die Nummer fehlt. */
export function seasonLabel(s: Pick<Season, "name" | "short">): string {
  return s.short ? `${s.short} · ${s.name}` : s.name;
}

/** Verstrichener Anteil der Saison, 0 ohne bekannten Beginn. */
export function seasonFraction(s: Season, now: number): number {
  if (!s.start) return 0;
  const total = s.end.getTime() - s.start.getTime();
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now - s.start.getTime()) / total));
}

export const fmtDateTime = (d: Date) =>
  d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
