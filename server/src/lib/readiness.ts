import { addDays } from "./stats";

export interface ReadinessLog {
  date: string;
  sleepHours?: number | null;
  mood?: number | null;
  gymDone?: boolean;
}

export interface ReadinessResult {
  score: number;
  level: "high" | "moderate" | "low";
  headline: string;
  advice: string;
  factors: {
    latestSleep: number | null;
    sleepAvg7d: number | null;
    latestMood: number | null;
    gymLast3Days: number;
  };
}

export interface ScheduleSlot {
  time: string;
  activity: string;
  track: string;
}

export interface AdjustedSlot extends ScheduleSlot {
  swapped?: boolean;
  originalActivity?: string;
}

/**
 * Computes a 0-100 daily Readiness Score from recent sleep, mood, and training load.
 */
export function computeReadiness(logs: ReadinessLog[], today: string): ReadinessResult {
  const recent7 = logs.filter((l) => l.date >= addDays(today, -6) && l.date <= today);
  const recent3 = logs.filter((l) => l.date >= addDays(today, -2) && l.date <= today);
  const todayLog = logs.find((l) => l.date === today);
  const latestWithSleep = [...recent7].reverse().find((l) => l.sleepHours != null);
  const latestWithMood = [...recent7].reverse().find((l) => l.mood != null);

  const sleeps = recent7.filter((l) => l.sleepHours != null).map((l) => l.sleepHours as number);
  const sleepAvg7d = sleeps.length ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10 : null;
  const latestSleep = todayLog?.sleepHours ?? latestWithSleep?.sleepHours ?? null;
  const latestMood = todayLog?.mood ?? latestWithMood?.mood ?? null;
  const gymLast3Days = recent3.filter((l) => l.gymDone).length;

  let score = 72; // neutral baseline when no logs exist yet

  if (latestSleep != null) {
    if (latestSleep >= 7.5) score += 15;
    else if (latestSleep >= 6.5) score += 5;
    else if (latestSleep >= 5.5) score -= 12;
    else score -= 26;
  }
  if (sleepAvg7d != null && sleepAvg7d < 6.5) {
    score -= Math.round((6.5 - sleepAvg7d) * 8);
  }
  if (latestMood != null) {
    if (latestMood >= 7) score += 10;
    else if (latestMood <= 4) score -= 18;
    else if (latestMood <= 5) score -= 6;
  }
  if (gymLast3Days >= 3) {
    score -= 8; // consecutive training days suggest a recovery bias
  }

  score = Math.max(15, Math.min(100, Math.round(score)));
  const level: ReadinessResult["level"] = score >= 75 ? "high" : score >= 50 ? "moderate" : "low";

  const headline =
    level === "high"
      ? "High readiness — great day for deep focus and training."
      : level === "moderate"
        ? "Moderate readiness — stick to steady, sustainable blocks."
        : "Low readiness — protect energy with lighter study and recovery.";

  const advice =
    level === "low"
      ? "Sleep or mood dipped recently. Heavy blocks are swapped to light revision and mobility today."
      : level === "moderate"
        ? "Keep your core study and workout blocks, and avoid extra late-night strain."
        : "Your sleep and mood support full intensity across study, business, and gym.";

  return {
    score,
    level,
    headline,
    advice,
    factors: { latestSleep, sleepAvg7d, latestMood, gymLast3Days },
  };
}

/**
 * Adjusts schedule blocks when readiness is low or recovery-biased.
 */
export function energyAwareSchedule(
  slots: ScheduleSlot[],
  readiness: ReadinessResult,
): { adjusted: boolean; mode: "normal" | "recovery"; reason: string; slots: AdjustedSlot[] } {
  if (readiness.level !== "low" || !slots.length) {
    return { adjusted: false, mode: "normal", reason: readiness.headline, slots };
  }

  const adjustedSlots: AdjustedSlot[] = slots.map((s) => {
    const tr = s.track.toLowerCase();
    const act = s.activity;
    if (tr === "study" || /dsa|system design|deep|coding|project/i.test(act)) {
      return {
        ...s,
        swapped: true,
        originalActivity: act,
        activity: `Light revision & flashcards (swapped from: ${act})`,
      };
    }
    if (tr === "health" && /gym|workout|lift|strength|hiit|run/i.test(act)) {
      return {
        ...s,
        swapped: true,
        originalActivity: act,
        activity: `20m mobility & walk (recovery swap from: ${act})`,
      };
    }
    return s;
  });

  return {
    adjusted: adjustedSlots.some((s) => s.swapped),
    mode: "recovery",
    reason: readiness.advice,
    slots: adjustedSlots,
  };
}
