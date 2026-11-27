import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, requireAdmin, AuthedRequest } from "../lib/auth";
import { addDays } from "../lib/stats";
import { clearKnowledgeCache } from "../lib/rag";
import { z } from "zod";

export const adminRouter = Router();
// TOTP-verified session AND admin role are both required for every admin route
adminRouter.use(requireAuth, requireAdmin);

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Platform analytics. Aggregates only: admins never see journals, weights, moods or other personal health data.
 */
adminRouter.get("/stats", async (_req, res) => {
  const t = day(new Date());
  const d30 = addDays(t, -29), d14 = addDays(t, -13);
  const since30 = new Date(d30 + "T00:00:00Z");
  const since7 = new Date(addDays(t, -7) + "T00:00:00Z");

  const [users, onboarded, active7, disabled, recentUsers, roadmaps, topicsTotal, topicsDone, tracks, userTracks, usage, attempts, correct, qaBank, chunks, logs7] =
    await Promise.all([
      prisma.user.count({ where: { role: "user" } }),
      prisma.profile.count({ where: { onboarded: true } }),
      prisma.user.count({ where: { role: "user", lastLoginAt: { gte: since7 } } }),
      prisma.user.count({ where: { disabled: true } }),
      prisma.user.findMany({ where: { role: "user", createdAt: { gte: since30 } }, select: { createdAt: true } }),
      prisma.roadmap.count(),
      prisma.topic.count(),
      prisma.topic.count({ where: { status: "done" } }),
      prisma.track.findMany(),
      prisma.userTrack.groupBy({ by: ["trackId"], _count: { _all: true } }),
      prisma.aiUsage.findMany({ where: { date: { gte: d14 } } }),
      prisma.attempt.count(),
      prisma.attempt.count({ where: { correct: true } }),
      prisma.qaBank.count(),
      prisma.knowledgeChunk.count(),
      prisma.logEntry.count({ where: { date: { gte: addDays(t, -6) } } }),
    ]);

  // Funnel and feedback (aggregates only)
  const [verified, rmUsers, logUsers, fbRows] = await Promise.all([
    prisma.user.count({ where: { role: "user", emailVerifiedAt: { not: null } } }),
    prisma.roadmap.findMany({ distinct: ["userId"], select: { userId: true } }),
    prisma.logEntry.findMany({ distinct: ["userId"], select: { userId: true } }),
    prisma.feedback.findMany({ select: { kind: true, rating: true } }),
  ]);
  const fb: Record<string, { up: number; down: number }> = {};
  for (const r of fbRows) { const e = (fb[r.kind] ??= { up: 0, down: 0 }); r.rating > 0 ? e.up++ : e.down++; }

  const signups: Record<string, number> = {};
  for (let i = 0; i < 30; i++) signups[addDays(d30, i)] = 0;
  for (const u of recentUsers) { const k = day(u.createdAt); if (k in signups) signups[k]++; }

  const ai: Record<string, { calls: number; tokens: number }> = {};
  for (let i = 0; i < 14; i++) ai[addDays(d14, i)] = { calls: 0, tokens: 0 };
  for (const u of usage) if (u.date in ai) { ai[u.date].calls += u.count; ai[u.date].tokens += u.tokens; }

  const popularity = userTracks
    .map((g) => ({ track: tracks.find((x) => x.id === g.trackId)?.name ?? "Unknown", users: g._count._all }))
    .sort((a, b) => b.users - a.users);

  res.json({
    totals: {
      users, onboarded, active7, disabled, roadmaps, topicsTotal, topicsDone,
      topicCompletionPct: topicsTotal ? Math.round((topicsDone / topicsTotal) * 100) : 0,
      onboardingRatePct: users ? Math.round((onboarded / users) * 100) : 0,
      quizAttempts: attempts, quizAccuracyPct: attempts ? Math.round((correct / attempts) * 100) : null,
      logEntries7d: logs7,
    },
    funnel: [
      { label: "Signed up", value: users },
      { label: "Email verified", value: verified },
      { label: "Finished setup", value: onboarded },
      { label: "Created a roadmap", value: rmUsers.length },
      { label: "Logged a day", value: logUsers.length },
      { label: "Active in 7 days", value: active7 },
    ],
    feedback: Object.entries(fb).map(([kind, v]) => ({ kind, ...v })),
    signups: Object.entries(signups).map(([date, value]) => ({ date, value })),
    aiUsage: Object.entries(ai).map(([date, v]) => ({ date, ...v })),
    aiTotals14d: Object.values(ai).reduce((s, v) => ({ calls: s.calls + v.calls, tokens: s.tokens + v.tokens }), { calls: 0, tokens: 0 }),
    trackPopularity: popularity,
    rag: { knowledgeChunks: chunks, sharedQaTopics: qaBank },
  });
});

// Basic account info only (no health data)
adminRouter.get("/users", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = 20;
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const where = { role: "user", ...(q ? { email: { contains: q } } : {}) };
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * size, take: size,
      select: { id: true, email: true, name: true, createdAt: true, lastLoginAt: true, disabled: true, profile: { select: { onboarded: true } }, _count: { select: { roadmaps: true, logs: true } } },
    }),
  ]);
  res.json({ page, pages: Math.max(1, Math.ceil(total / size)), total, users: rows.map((u) => ({ ...u, onboarded: !!u.profile?.onboarded, profile: undefined })) });
});

adminRouter.patch("/users/:id", async (req: AuthedRequest, res) => {
  const p = z.object({ disabled: z.boolean() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const target = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!target) return res.status(404).json({ error: "Not found" });
  if (target.role === "admin") return res.status(403).json({ error: "Cannot change another admin" });
  await prisma.user.update({ where: { id: target.id }, data: { disabled: p.data.disabled } });
  await prisma.auditLog.create({ data: { adminId: req.userId!, action: p.data.disabled ? "disable-user" : "enable-user", target: target.email } });
  res.json({ ok: true });
});

adminRouter.get("/audit", async (_req, res) => {
  res.json(await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }));
});

// Admin-managed knowledge base for RAG
adminRouter.get("/knowledge", async (_req, res) => {
  res.json(await prisma.knowledgeChunk.findMany({ orderBy: [{ kind: "asc" }, { title: "asc" }], select: { id: true, kind: true, track: true, title: true, tags: true } }));
});

adminRouter.post("/knowledge", async (req: AuthedRequest, res) => {
  const p = z.object({
    kind: z.enum(["roadmap", "gym", "diet", "schedule", "interview"]),
    track: z.string().optional(), tags: z.array(z.string()).default([]),
    title: z.string().min(2).max(120), text: z.string().min(20).max(2500),
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const c = await prisma.knowledgeChunk.create({ data: { ...p.data, track: p.data.track ?? null } });
  clearKnowledgeCache();
  await prisma.auditLog.create({ data: { adminId: req.userId!, action: "add-knowledge", target: c.title } });
  res.json(c);
});

adminRouter.delete("/knowledge/:id", async (req: AuthedRequest, res) => {
  const c = await prisma.knowledgeChunk.findUnique({ where: { id: String(req.params.id) } });
  if (!c) return res.status(404).json({ error: "Not found" });
  await prisma.knowledgeChunk.delete({ where: { id: c.id } });
  clearKnowledgeCache();
  await prisma.auditLog.create({ data: { adminId: req.userId!, action: "delete-knowledge", target: c.title } });
  res.json({ ok: true });
});
