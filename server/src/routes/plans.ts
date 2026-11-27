import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { aiQuota } from "../lib/limits";
import { generateJson, AiUnavailable } from "../lib/ai";
import { retrieve } from "../lib/rag";
import { bmi, bmiCategory, clampKcal, profileFlags, type Goal } from "../lib/safety";
import { gymSchema, dietSchema, scheduleSchema } from "../lib/schemas";
import { computeReadiness, energyAwareSchedule, type ScheduleSlot } from "../lib/readiness";
import { buildScheduleIcs } from "../lib/calendar";
import { addDays } from "../lib/stats";

export const plansRouter = Router();
plansRouter.use(requireAuth);

const SAFETY = "Fitness/nutrition coach. Be conservative: progressive overload, no extreme diets. Not medical advice.";

const getProfile = (userId: string) => prisma.profile.findUnique({ where: { userId } });

function aiError(e: unknown, res: Response) {
  if (e instanceof AiUnavailable) return res.status(503).json({ error: "AI is unavailable right now. Try again when online." });
  console.error(e);
  return res.status(502).json({ error: "AI generation failed. Please retry." });
}

type P = NonNullable<Awaited<ReturnType<typeof getProfile>>>;
const flagsFor = (p: P) =>
  profileFlags({ age: p.age!, heightCm: p.heightCm!, weightKg: p.weightKg!, gymGoal: (p.gymGoal ?? "maintain") as Goal, stressLevel: p.stressLevel, moodBaseline: p.moodBaseline });

// Plans we refuse to generate because they would be harmful, not just unusual
const blocked = (p: P) => flagsFor(p).find((f) => f.code === "lose-underweight" || (f.code === "bmi-severe" && p.gymGoal !== "gain"));

plansRouter.get("/", async (req: AuthedRequest, res) => {
  const where = { userId: req.userId!, active: true };
  const today = new Date().toISOString().slice(0, 10);
  const since = addDays(today, -6);
  const [gym, diet, schedule, profile, recentLogs] = await Promise.all([
    prisma.gymPlan.findFirst({ where, orderBy: { createdAt: "desc" } }),
    prisma.dietPlan.findFirst({ where, orderBy: { createdAt: "desc" } }),
    prisma.schedule.findFirst({ where, orderBy: { createdAt: "desc" } }),
    getProfile(req.userId!),
    prisma.logEntry.findMany({ where: { userId: req.userId!, date: { gte: since } }, orderBy: { date: "asc" } }),
  ]);
  const readiness = computeReadiness(recentLogs, today);
  const isWeekend = [0, 6].includes(new Date().getDay());
  const rawSlots = schedule ? ((isWeekend ? schedule.weekend : schedule.weekday) as unknown as ScheduleSlot[]) : [];
  const energySchedule = energyAwareSchedule(rawSlots, readiness);
  res.json({ gym, diet, schedule, readiness, energySchedule, flags: profile?.onboarded ? flagsFor(profile) : [] });
});

plansRouter.get("/calendar.ics", async (req: AuthedRequest, res) => {
  const [schedule, user] = await Promise.all([
    prisma.schedule.findFirst({ where: { userId: req.userId!, active: true }, orderBy: { createdAt: "desc" } }),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { timezone: true } }),
  ]);
  if (!schedule) return res.status(404).json({ error: "Generate a schedule first" });
  const ics = buildScheduleIcs(
    (schedule.weekday as unknown as ScheduleSlot[]) ?? [],
    (schedule.weekend as unknown as ScheduleSlot[]) ?? [],
    user?.timezone || "Asia/Kolkata",
  );
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="life-os-schedule.ics"');
  res.send(ics);
});

plansRouter.post("/gym", aiQuota, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const p = await getProfile(userId);
  if (!p?.onboarded) return res.status(400).json({ error: "Complete onboarding first" });
  const b = blocked(p);
  if (b) return res.status(422).json({ error: b.message });
  const lighter = req.body?.intensity === "lighter";
  try {
    const context = await retrieve(`${p.gymGoal} ${p.gymExperience} ${p.equipment} gym progression`, { kind: "gym", k: 3, maxChars: 1600 });
    const data = await generateJson(
      SAFETY,
      `Weekly gym plan.${lighter ? " The user struggled to keep up, so make it LIGHTER: exactly 2 training days, at most 40 minutes, simple compound exercises." : ""} Age ${p.age}, ${p.heightCm} cm, ${p.weightKg} kg (BMI ${bmi(p.weightKg, p.heightCm)}, ${bmiCategory(bmi(p.weightKg, p.heightCm))}), goal ${p.gymGoal}, ${p.gymExperience}, equipment ${p.equipment}.
${context ? `Guidelines:\n${context}\n` : ""}JSON: {"notes":"progression + safety, max 60 words","days":[{"day":"Mon","focus","warmup","exercises":[{"name","sets":"3","reps":"6-10","notes"}]}]}. All 7 days; rest days have empty exercises.`,
      gymSchema,
      { userId, maxTokens: 2200, kind: "gym" },
    );
    await prisma.gymPlan.updateMany({ where: { userId, active: true }, data: { active: false } });
    const plan = await prisma.gymPlan.create({ data: { userId, goal: p.gymGoal ?? "maintain", notes: data.notes, days: data.days } });
    res.json({ ...plan, flags: flagsFor(p) });
  } catch (e) {
    aiError(e, res);
  }
});

// Diet is built from the active gym plan and goal, and the calorie target is clamped to a safe window
plansRouter.post("/diet", aiQuota, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const p = await getProfile(userId);
  if (!p?.onboarded) return res.status(400).json({ error: "Complete onboarding first" });
  const b = blocked(p);
  if (b) return res.status(422).json({ error: b.message });
  const gym = await prisma.gymPlan.findFirst({ where: { userId, active: true }, orderBy: { createdAt: "desc" } });
  if (!gym) return res.status(400).json({ error: "Generate a gym plan first" });
  const trainingDays = (gym.days as any[]).filter((d) => d.exercises?.length).map((d) => d.day).join(",");
  try {
    const context = await retrieve(`${p.dietType} ${p.gymGoal} diet protein`, { kind: "diet", k: 2, maxChars: 1200 });
    const data = await generateJson(
      SAFETY,
      `Daily Indian-friendly diet. ${p.dietType}, age ${p.age}, ${p.heightCm} cm, ${p.weightKg} kg, goal ${p.gymGoal}. Wake ${p.wakeTime ?? "07:00"}, sleep ${p.sleepTime ?? "23:30"}, office ${p.workStart ?? "11:00"}-${p.workEnd ?? "19:00"}. Gym days: ${trainingDays} (add pre/post-workout meals).
${context ? `Guidelines:\n${context}\n` : ""}JSON: {"kcalTarget":int,"proteinG":int,"meals":[{"time":"07:20","name":"Breakfast","items":"short","kcal":int}],"rules":[str]}. Max 8 meals, 5 rules.`,
      dietSchema,
      { userId, maxTokens: 1500, kind: "diet" },
    );
    const kcalTarget = clampKcal(data.kcalTarget, { age: p.age!, heightCm: p.heightCm!, weightKg: p.weightKg!, gender: p.gender }, (p.gymGoal ?? "maintain") as Goal);
    const rules = [...data.rules, "This is general guidance, not medical advice. Check with a doctor or dietitian if you have a health condition."];
    await prisma.dietPlan.updateMany({ where: { userId, active: true }, data: { active: false } });
    const plan = await prisma.dietPlan.create({ data: { userId, kcalTarget, proteinG: data.proteinG, meals: data.meals, rules } });
    res.json({ ...plan, flags: flagsFor(p), adjusted: kcalTarget !== Math.round(data.kcalTarget) });
  } catch (e) {
    aiError(e, res);
  }
});

// Weekday/weekend schedule across business, study, and health & mind, phased per the gradual rollout
plansRouter.post("/schedule", aiQuota, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const p = await getProfile(userId);
  if (!p?.onboarded) return res.status(400).json({ error: "Complete onboarding first" });
  const tracks = await prisma.userTrack.findMany({ where: { userId }, include: { track: true } });
  const lighter = req.body?.intensity === "lighter";
  try {
    const context = await retrieve(`weekday schedule study business gym ${p.stressLevel! >= 7 ? "stress sleep mental health" : "habits"}`, { kind: "schedule", k: 3, maxChars: 1600 });
    const data = await generateJson(
      "Realistic time-management coach. Sustainable schedule with buffers, meals, sleep, phone-free wind-down.",
      `Mon-Fri and weekend schedule${lighter ? " (LIGHTER version: cut study and business blocks by about a third and keep generous buffers)" : ""} around a job ${p.workStart ?? "11:00"}-${p.workEnd ?? "19:00"}. Wake ${p.wakeTime ?? "07:00"}, sleep ${p.sleepTime ?? "23:30"}. Tracks: business ${p.hoursBusiness ?? 2}h/day, study ${p.hoursStudy ?? 1}h/day on [${tracks.map((t) => t.track.name).join(", ")}], health & mind (gym, meals, journaling/meditation). Stress ${p.stressLevel}/10, sleep quality ${p.sleepQuality}/10: protect sleep.
${context ? `Reference:\n${context}\n` : ""}JSON: {"weekday":[{"time":"07:00","activity":"short","track":"business|study|health|work|other"}],"weekend":[same]}.`,
      scheduleSchema,
      { userId, maxTokens: 2200, kind: "schedule" },
    );
    await prisma.schedule.updateMany({ where: { userId, active: true }, data: { active: false } });
    res.json(await prisma.schedule.create({ data: { userId, weekday: data.weekday, weekend: data.weekend } }));
  } catch (e) {
    aiError(e, res);
  }
});
