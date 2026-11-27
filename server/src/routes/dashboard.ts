import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { aiQuota, limitForPlan } from "../lib/limits";
import { generateJson, streamText, AiUnavailable } from "../lib/ai";
import { currentStreak, profileFlags, rolloutPhase, wellbeingAlerts, type Goal } from "../lib/safety";
import { addDays, comparePeriods, weekStartOf, weekStats } from "../lib/stats";
import { adaptiveSuggestions } from "../lib/adaptive";
import { computeReadiness } from "../lib/readiness";
import { z } from "zod";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const today = () => new Date().toISOString().slice(0, 10);

async function loadCore(userId: string) {
  const since = addDays(today(), -90);
  const [user, logs, roadmaps, diet, attempts, usage] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, include: { profile: true } }),
    prisma.logEntry.findMany({ where: { userId, date: { gte: since } }, orderBy: { date: "asc" } }),
    prisma.roadmap.findMany({ where: { userId }, include: { phases: { include: { topics: true } } } }),
    prisma.dietPlan.findFirst({ where: { userId, active: true }, orderBy: { createdAt: "desc" } }),
    prisma.attempt.findMany({ where: { userId } }),
    prisma.aiUsage.findUnique({ where: { userId_date: { userId, date: today() } } }),
  ]);
  const mealsPerDay = Array.isArray(diet?.meals) ? (diet!.meals as unknown[]).length : 0;
  return { user, logs, roadmaps, mealsPerDay, attempts, usage };
}

dashboardRouter.get("/", async (req: AuthedRequest, res) => {
  const { user, logs, roadmaps, mealsPerDay, attempts, usage } = await loadCore(req.userId!);
  if (!user) return res.status(404).json({ error: "Not found" });
  const p = user.profile;
  const t = today();
  const loggedDates = logs.filter((l) => l.gymDone || l.habits.length || l.mealsDone.length || l.weightKg != null || l.mood != null || l.journal).map((l) => l.date);

  const series = (pick: (l: (typeof logs)[number]) => number | null | undefined) =>
    logs.slice(-30).filter((l) => pick(l) != null).map((l) => ({ date: l.date, value: pick(l) as number }));

  const alerts = [
    ...wellbeingAlerts(logs),
    ...(p?.onboarded ? profileFlags({ age: p.age!, heightCm: p.heightCm!, weightKg: p.weightKg!, gymGoal: (p.gymGoal ?? "maintain") as Goal, stressLevel: p.stressLevel, moodBaseline: p.moodBaseline }) : []),
  ];

  const topicsAll = roadmaps.flatMap((r) => r.phases.flatMap((ph) => ph.topics));
  const weekStart = weekStartOf(t);
  const doneThisWeek = topicsAll.filter((x) => x.completedAt && x.completedAt.toISOString().slice(0, 10) >= weekStart).length;
  const right = attempts.filter((a) => a.correct).length;
  const freezes = user.streakFreezes ?? [];
  const monthPrefix = t.slice(0, 7);
  const usedThisMonth = freezes.filter((d) => d.startsWith(monthPrefix)).length;
  const readiness = computeReadiness(logs, t);

  res.json({
    name: user.name,
    streak: currentStreak(loggedDates, t, freezes),
    streakFreeze: { usedThisMonth, maxPerMonth: 2, activeToday: freezes.includes(t), dates: freezes.slice(-6) },
    readiness,
    rollout: rolloutPhase(user.createdAt),
    week: { ...weekStats(logs, weekStart, mealsPerDay), topicsDone: doneThisWeek },
    series: {
      weight: series((l) => l.weightKg), mood: series((l) => l.mood), sleep: series((l) => l.sleepHours),
      waist: series((l) => l.waistCm), chest: series((l) => l.chestCm), arm: series((l) => l.armCm),
    },
    compare: { week: comparePeriods(logs, t, 7, mealsPerDay), month: comparePeriods(logs, t, 30, mealsPerDay) },
    suggestions: adaptiveSuggestions(logs, t),
    roadmaps: roadmaps.map((r) => {
      const tp = r.phases.flatMap((ph) => ph.topics);
      const done = tp.filter((x) => x.status === "done").length;
      return { id: r.id, track: r.trackSlug, target: r.targetPackage, done, total: tp.length, percent: tp.length ? Math.round((done / tp.length) * 100) : 0 };
    }),
    quiz: { attempts: attempts.length, accuracy: attempts.length ? Math.round((right / attempts.length) * 100) : null },
    ai: { callsToday: usage?.count ?? 0, limit: limitForPlan(user.plan, user.planExpiresAt), tokensToday: usage?.tokens ?? 0 },
    alerts,
    heatmap: loggedDates.filter((d) => d >= addDays(t, -83)),
  });
});

// Protect a missed day (up to 2 streak freezes per month)
dashboardRouter.post("/streak-freeze", async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const t = today();
  const target = typeof req.body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date) ? req.body.date : addDays(t, -1);
  if (target > t || target < addDays(t, -7)) {
    return res.status(400).json({ error: "You can only freeze a day within the last 7 days." });
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { streakFreezes: true } });
  if (!user) return res.status(404).json({ error: "Not found" });
  const freezes = user.streakFreezes ?? [];
  if (freezes.includes(target)) return res.json({ ok: true, alreadyFrozen: true });
  const monthPrefix = target.slice(0, 7);
  const usedThisMonth = freezes.filter((d) => d.startsWith(monthPrefix)).length;
  if (usedThisMonth >= 2) {
    return res.status(409).json({ error: "Monthly limit reached: you get 2 streak freezes per month." });
  }
  const next = [...freezes, target].slice(-24);
  await prisma.user.update({ where: { id: userId }, data: { streakFreezes: next } });
  res.json({ ok: true, date: target, usedThisMonth: usedThisMonth + 1, maxPerMonth: 2 });
});

// ---- Weekly review (stats + short AI coaching note) ----
const reviewSchema = z.object({ summary: z.string(), wins: z.array(z.string()).default([]), fixes: z.array(z.string()).default([]) });

function aiError(e: unknown, res: Response) {
  if (e instanceof AiUnavailable) return res.status(503).json({ error: "AI is unavailable right now. Try again when online." });
  console.error(e);
  return res.status(502).json({ error: "AI generation failed. Please retry." });
}

dashboardRouter.get("/review", async (req: AuthedRequest, res) => {
  const { logs, mealsPerDay } = await loadCore(req.userId!);
  const weekStart = weekStartOf(String(req.query.week || today()));
  const stats = weekStats(logs, weekStart, mealsPerDay);
  const saved = await prisma.review.findUnique({ where: { userId_weekStart: { userId: req.userId!, weekStart } } });
  res.json({ stats, review: saved ? { summary: saved.summary, ...(saved.stats as any).ai } : null });
});

dashboardRouter.post("/review", aiQuota, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const { logs, mealsPerDay } = await loadCore(userId);
  const weekStart = weekStartOf(today());
  const stats = weekStats(logs, weekStart, mealsPerDay);
  if (!stats.daysLogged) return res.status(400).json({ error: "Log at least one day this week first." });
  try {
    // Tiny prompt: only the computed numbers, no raw logs or journal text
    const ai = await generateJson(
      "Supportive accountability coach. Be concrete and kind. Never give medical advice.",
      `Weekly stats: ${JSON.stringify(stats)}. Targets: gym 3/wk, study and business 5/wk, sleep 7+ h, mood stable.
JSON: {"summary":"max 50 words","wins":[max 3],"fixes":[max 3 actionable for next week]}.`,
      reviewSchema,
      { userId, maxTokens: 500, kind: "review" },
    );
    await prisma.review.upsert({
      where: { userId_weekStart: { userId, weekStart } },
      update: { stats: { ...stats, ai }, summary: ai.summary },
      create: { userId, weekStart, stats: { ...stats, ai }, summary: ai.summary },
    });
    res.json({ stats, review: ai });
  } catch (e) {
    aiError(e, res);
  }
});

// Streaming weekly coaching note via SSE so replies appear as they generate
dashboardRouter.post("/review/stream", aiQuota, async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const { logs, mealsPerDay } = await loadCore(userId);
  const weekStart = weekStartOf(today());
  const stats = weekStats(logs, weekStart, mealsPerDay);
  if (!stats.daysLogged) return res.status(400).json({ error: "Log at least one day this week first." });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  try {
    const summary = await streamText(
      "Supportive accountability coach. Be concrete and kind. Never give medical advice.",
      `Weekly stats: ${JSON.stringify(stats)}. Targets: gym 3/wk, study and business 5/wk, sleep 7+ h, mood stable. Write a concise 2-3 sentence coaching summary and 2 actionable tips for next week.`,
      (delta) => send({ delta }),
      { userId, maxTokens: 450, kind: "review_stream" },
    );
    await prisma.review.upsert({
      where: { userId_weekStart: { userId, weekStart } },
      update: { stats: { ...stats, ai: { summary, wins: [], fixes: [] } }, summary },
      create: { userId, weekStart, stats: { ...stats, ai: { summary, wins: [], fixes: [] } }, summary },
    });
    send({ done: true, summary });
    res.end();
  } catch (e) {
    send({ error: e instanceof AiUnavailable ? "AI is unavailable right now." : "Streaming failed." });
    res.end();
  }
});
