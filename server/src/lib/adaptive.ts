import { addDays } from "./stats";

export interface DayLite { date: string; gymDone: boolean; habits: string[]; sleepHours?: number | null }
export interface Suggestion { code: string; message: string; action?: "lighter-gym" | "lighter-schedule" }

/**
 * Looks at the last 14 days and proposes a lighter plan when the current one is clearly not being followed.
 * It needs at least 7 logged days, so new users are never told they are "falling behind".
 */
export function adaptiveSuggestions(logs: DayLite[], today: string): Suggestion[] {
  const from = addDays(today, -13);
  const w = logs.filter((l) => l.date >= from && l.date <= today);
  if (w.length < 7) return [];
  const out: Suggestion[] = [];

  const gym = w.filter((l) => l.gymDone).length;
  if (gym <= 2) {
    out.push({
      code: "gym-light",
      message: `You trained ${gym} time${gym === 1 ? "" : "s"} in the last two weeks. A lighter 2-day plan you can keep beats a 3-day plan you skip.`,
      action: "lighter-gym",
    });
  }

  const study = w.filter((l) => l.habits.includes("Study")).length;
  const business = w.filter((l) => l.habits.includes("Business work")).length;
  if (study < 4 || business < 3) {
    out.push({
      code: "schedule-light",
      message: `Study blocks happened ${study} time${study === 1 ? "" : "s"} and business blocks ${business} in two weeks. Shorter daily blocks are easier to sustain.`,
      action: "lighter-schedule",
    });
  }

  const sleeps = w.filter((l) => l.sleepHours != null).map((l) => l.sleepHours as number);
  if (sleeps.length >= 5) {
    const a = sleeps.reduce((x, y) => x + y, 0) / sleeps.length;
    if (a < 6) out.push({ code: "recovery", message: `You average ${a.toFixed(1)} hours of sleep. Recovery first: protect sleep before adding more study or training.` });
  }
  return out.slice(0, 3);
}
