export type Goal = "gain" | "lose" | "maintain";

export function bmi(weightKg?: number | null, heightCm?: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}

export function bmiCategory(b: number | null): "unknown" | "severely-underweight" | "underweight" | "normal" | "overweight" | "obese" {
  if (b === null) return "unknown";
  if (b < 16) return "severely-underweight";
  if (b < 18.5) return "underweight";
  if (b < 25) return "normal";
  if (b < 30) return "overweight";
  return "obese";
}

/** Mifflin-St Jeor; gender unknown uses the midpoint of the male/female constants. Lightly active multiplier. */
export function estimateTdee(p: { age: number; heightCm: number; weightKg: number; gender?: string | null }): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  const c = p.gender === "male" ? 5 : p.gender === "female" ? -161 : -78;
  return Math.round((base + c) * 1.45);
}

/** Keeps an AI-proposed calorie target inside a safe window around maintenance. */
export function clampKcal(
  proposed: number,
  p: { age: number; heightCm: number; weightKg: number; gender?: string | null },
  goal: Goal,
): number {
  const tdee = estimateTdee(p);
  let lo: number, hi: number;
  if (goal === "gain") { lo = tdee + 200; hi = tdee + 700; }
  else if (goal === "lose") { lo = tdee - 600; hi = tdee - 250; }
  else { lo = tdee - 150; hi = tdee + 150; }
  lo = Math.max(lo, 1500);
  hi = Math.max(hi, lo);
  hi = Math.min(hi, 4500);
  const n = Number.isFinite(proposed) ? proposed : tdee;
  return Math.round(Math.min(hi, Math.max(lo, n)));
}

export interface HealthFlag { level: "info" | "warn" | "urgent"; code: string; message: string }

/** Flags shown to the user before/with diet and gym plans. */
export function profileFlags(p: { age: number; heightCm: number; weightKg: number; gymGoal: Goal; stressLevel?: number | null; moodBaseline?: number | null }): HealthFlag[] {
  const flags: HealthFlag[] = [];
  const cat = bmiCategory(bmi(p.weightKg, p.heightCm));
  if (p.age < 18) flags.push({ level: "warn", code: "minor", message: "Under 18: talk to a doctor or parent before changing diet or starting heavy training." });
  if (cat === "severely-underweight") flags.push({ level: "urgent", code: "bmi-severe", message: "Your BMI is very low. Please see a doctor or dietitian before following any plan." });
  if ((cat === "underweight" || cat === "severely-underweight") && p.gymGoal === "lose") flags.push({ level: "urgent", code: "lose-underweight", message: "Weight loss is not advised at your BMI. Consider a gain or maintain goal and check with a doctor." });
  if ((cat === "overweight" || cat === "obese") && p.gymGoal === "gain") flags.push({ level: "warn", code: "gain-overweight", message: "A weight-gain goal may not suit your BMI. Consider maintain or lose, and check with a doctor." });
  if (cat === "obese") flags.push({ level: "warn", code: "bmi-high", message: "Consider a medical check-up before starting intense training." });
  if ((p.stressLevel ?? 0) >= 9 && (p.moodBaseline ?? 10) <= 3)
    flags.push({ level: "urgent", code: "mental", message: "You reported very high stress and low mood. Please consider talking to a professional or someone you trust." });
  return flags;
}

export interface DayLog { date: string; mood?: number | null; sleepHours?: number | null; weightKg?: number | null }

/** Looks at recent logs and returns alerts (not a diagnosis). */
export function wellbeingAlerts(logs: DayLog[]): HealthFlag[] {
  const flags: HealthFlag[] = [];
  const recent = [...logs].sort((a, b) => a.date.localeCompare(b.date)).slice(-7);

  const moods = recent.filter((l) => l.mood != null).slice(-5);
  if (moods.length >= 4 && moods.every((l) => (l.mood as number) <= 3))
    flags.push({ level: "urgent", code: "low-mood", message: "Your mood has been low for several days. Please talk to someone you trust or a mental-health professional. In India you can call Tele-MANAS at 14416." });

  const sleeps = recent.filter((l) => l.sleepHours != null);
  if (sleeps.length >= 4) {
    const avg = sleeps.reduce((s, l) => s + (l.sleepHours as number), 0) / sleeps.length;
    if (avg < 5.5) flags.push({ level: "warn", code: "low-sleep", message: `You averaged ${avg.toFixed(1)} h of sleep. Sleep comes before study or business hours.` });
  }

  const weights = logs.filter((l) => l.weightKg != null).sort((a, b) => a.date.localeCompare(b.date));
  if (weights.length >= 2) {
    const first = weights[0], last = weights[weights.length - 1];
    const days = Math.max(1, (Date.parse(last.date) - Date.parse(first.date)) / 86400000);
    const perWeek = (((last.weightKg as number) - (first.weightKg as number)) / days) * 7;
    if (days >= 7 && Math.abs(perWeek) > 1)
      flags.push({ level: "warn", code: "fast-weight-change", message: `Your weight is changing about ${Math.abs(perWeek).toFixed(1)} kg/week. Faster than 0.5-1 kg/week is hard to sustain safely.` });
  }
  return flags;
}

export function currentStreak(dates: string[], today: string, freezeDates: string[] = []): number {
  const set = new Set([...dates, ...freezeDates]);
  let streak = 0;
  const d = new Date(today + "T00:00:00Z");
  if (!set.has(today)) d.setUTCDate(d.getUTCDate() - 1); // today not yet logged doesn't break the streak
  while (set.has(d.toISOString().slice(0, 10))) { streak++; d.setUTCDate(d.getUTCDate() - 1); }
  return streak;
}

/** The PDF's gradual rollout: weeks 1-2, 3-4, 5-6, 7+. */
export function rolloutPhase(createdAt: Date, now = new Date()): { week: number; phase: 1 | 2 | 3 | 4; focus: string } {
  const week = Math.max(1, Math.floor((now.getTime() - createdAt.getTime()) / (7 * 86400000)) + 1);
  if (week <= 2) return { week, phase: 1, focus: "Wake on time, never skip breakfast, sleep on time, phone curfew." };
  if (week <= 4) return { week, phase: 2, focus: "Add morning study and gym on top of the basics." };
  if (week <= 6) return { week, phase: 3, focus: "Add the evening business block." };
  return { week, phase: 4, focus: "Full system. Track weight and project progress weekly." };
}
