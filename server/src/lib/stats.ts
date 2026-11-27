export interface Log {
  date: string; weightKg?: number | null; mood?: number | null; sleepHours?: number | null
  gymDone: boolean; mealsDone: string[]; habits: string[]
  waistCm?: number | null; chestCm?: number | null; armCm?: number | null
}

/** Monday of the week containing `dateStr` (YYYY-MM-DD), as YYYY-MM-DD. */
export function weekStartOf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

/** Stats for any inclusive date range. Used for weeks and for month-over-month comparison. */
export function rangeStats(logs: Log[], from: string, to: string, mealsPerDay: number) {
  const wk = logs.filter((l) => l.date >= from && l.date <= to);
  const weights = wk.filter((l) => l.weightKg != null).sort((a, b) => a.date.localeCompare(b.date));
  const habitCount = (h: string) => wk.filter((l) => l.habits.includes(h)).length;
  return {
    from,
    daysLogged: wk.length,
    gymSessions: wk.filter((l) => l.gymDone).length,
    studyDays: habitCount("Study"),
    businessDays: habitCount("Business work"),
    mindDays: habitCount("Meditate/walk"),
    avgMood: avg(wk.filter((l) => l.mood != null).map((l) => l.mood as number)),
    avgSleep: avg(wk.filter((l) => l.sleepHours != null).map((l) => l.sleepHours as number)),
    weightStart: weights[0]?.weightKg ?? null,
    weightEnd: weights.length ? weights[weights.length - 1].weightKg ?? null : null,
    mealAdherencePct: mealsPerDay && wk.length ? Math.round((wk.reduce((s, l) => s + Math.min(l.mealsDone.length, mealsPerDay), 0) / (mealsPerDay * wk.length)) * 100) : null,
  };
}

export function weekStats(logs: Log[], weekStart: string, mealsPerDay: number) {
  const s = rangeStats(logs, weekStart, addDays(weekStart, 6), mealsPerDay);
  return { ...s, weekStart };
}

export type WeekStats = ReturnType<typeof weekStats>;

/** This period versus the one before it, e.g. this week vs last week, or the last 30 days vs the 30 before. */
export function comparePeriods(logs: Log[], endDate: string, days: number, mealsPerDay: number) {
  const curFrom = addDays(endDate, -(days - 1));
  const prevTo = addDays(curFrom, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  return { current: rangeStats(logs, curFrom, endDate, mealsPerDay), previous: rangeStats(logs, prevFrom, prevTo, mealsPerDay) };
}
