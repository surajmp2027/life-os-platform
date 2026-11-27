import { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { aiQuota, hasQuota, recordAiUse, DAILY_AI_LIMIT } from "../lib/limits";
import { logger } from "../lib/logger";
import { generateJson, AiUnavailable, aiConfigured } from "../lib/ai";
import { retrieve } from "../lib/rag";
import { roadmapSchema, questionsSchema, topicsSchema } from "../lib/schemas";

export const roadmapRouter = Router();
roadmapRouter.use(requireAuth);

const full = {
  phases: { orderBy: { order: "asc" as const }, include: { topics: { orderBy: { order: "asc" as const } } } },
};

const aiError = (e: unknown, res: Response) => {
  if (e instanceof AiUnavailable) return res.status(503).json({ error: "AI is unavailable right now. Try again when online." });
  console.error(e);
  return res.status(502).json({ error: "AI generation failed. Please retry." });
};

const withProgress = <T extends { phases: { topics: { status: string }[] }[] }>(r: T) => {
  const topics = r.phases.flatMap((p) => p.topics);
  const done = topics.filter((t) => t.status === "done").length;
  return { ...r, progress: { done, total: topics.length, percent: topics.length ? Math.round((done / topics.length) * 100) : 0 } };
};

const ownedTopic = async (id: string, userId: string) => {
  const t = await prisma.topic.findUnique({ where: { id }, include: { phase: { include: { roadmap: true } } } });
  return t && t.phase.roadmap.userId === userId ? t : null;
};
const ownedPhase = async (id: string, userId: string) => {
  const p = await prisma.phase.findUnique({ where: { id }, include: { roadmap: true, topics: true } });
  return p && p.roadmap.userId === userId ? p : null;
};

roadmapRouter.get("/", async (req: AuthedRequest, res) => {
  const list = await prisma.roadmap.findMany({ where: { userId: req.userId! }, include: full, orderBy: { createdAt: "desc" } });
  res.json(list.map(withProgress));
});

const generateInput = z.object({ trackSlug: z.string(), targetPackage: z.string().max(60).optional(), hoursPerWeek: z.number().min(1).max(80).optional() });

async function runRoadmapJob(jobId: string, userId: string, input: z.infer<typeof generateInput>) {
  const step = (progress: number, label: string) => prisma.job.update({ where: { id: jobId }, data: { status: "running", progress, step: label } }).catch(() => {});
  try {
    await step(10, "Reading your profile");
    const [track, profile] = await Promise.all([
      prisma.track.findUnique({ where: { slug: input.trackSlug } }),
      prisma.profile.findUnique({ where: { userId } }),
    ]);
    if (!track) throw new Error("Unknown track");
    const target = input.targetPackage || profile?.targetPackage || "market-competitive salary";
    const hours = input.hoursPerWeek ?? (profile?.hoursStudy ?? 1) * 5 + 2;

    await step(25, "Collecting curated material");
    // RAG: pull only the most relevant curated syllabus chunks instead of asking the model to invent everything
    const context = await retrieve(`${track.name} roadmap ${target}`, { kind: "roadmap", track: track.slug, k: 4, maxChars: 2600 });

    await step(40, "Writing your roadmap");
    const data = await generateJson(
      "Career mentor for software/data roles in India. Salary figures are estimates, never guarantees.",
      `Track: ${track.name}. Target: ${target}. Time: ${hours} h/week.
${context ? `Curated base (adapt it, keep its order and milestones, trim or extend for the time available):
${context}
` : ""}JSON: {"summary","checklist":[str],"phases":[{"title","goal","milestone","topics":[{"weeks":"1-2","title","details":"max 20 words","resources":[str]}]}]}. 3-5 phases, foundations to interview prep.`,
      roadmapSchema,
      { userId, maxTokens: 3500, kind: "roadmap" },
    );

    await step(85, "Saving");
    const roadmap = await prisma.roadmap.create({
      data: {
        userId, trackSlug: track.slug, targetPackage: target, hoursPerWeek: hours,
        summary: data.summary, checklist: data.checklist,
        phases: {
          create: data.phases.map((ph, i) => ({
            order: i, title: ph.title, goal: ph.goal, milestone: ph.milestone,
            topics: { create: ph.topics.map((t, j) => ({ order: j, weeks: t.weeks, title: t.title, details: t.details, resources: t.resources })) },
          })),
        },
      },
    });
    await recordAiUse(userId);
    await prisma.job.update({ where: { id: jobId }, data: { status: "done", progress: 100, step: "Done", result: { roadmapId: roadmap.id } } });
    logger.info({ event: "job_done", jobId, type: "roadmap", userId }, "job done");
  } catch (e) {
    const message = e instanceof AiUnavailable ? "AI is unavailable right now. Try again later." : e instanceof Error && e.message === "Unknown track" ? "Unknown track" : "AI generation failed. Please retry.";
    logger.error({ event: "job_failed", jobId, type: "roadmap", userId, err: e instanceof Error ? e.message : String(e) }, "job failed");
    await prisma.job.update({ where: { id: jobId }, data: { status: "failed", step: "Failed", error: message } }).catch(() => {});
  }
}

// Returns immediately with a job id; the client polls GET /jobs/:id for progress.
roadmapRouter.post("/generate", async (req: AuthedRequest, res) => {
  const p = generateInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const userId = req.userId!;
  if (!(await hasQuota(userId))) return res.status(429).json({ error: `Daily AI limit reached (${DAILY_AI_LIMIT}). Try again tomorrow.` });
  if (!aiConfigured()) return res.status(503).json({ error: "AI is unavailable right now. Try again later." });
  const active = await prisma.job.findFirst({ where: { userId, type: "roadmap", status: { in: ["queued", "running"] }, createdAt: { gt: new Date(Date.now() - 5 * 60_000) } } });
  if (active) return res.status(409).json({ error: "A roadmap is already being generated.", jobId: active.id });
  const job = await prisma.job.create({ data: { userId, type: "roadmap", status: "queued", step: "Queued" } });
  void runRoadmapJob(job.id, userId, p.data);
  res.status(202).json({ jobId: job.id });
});

// Regenerate one phase's remaining topics; completed topics and their progress are kept
roadmapRouter.post("/phases/:id/regenerate", aiQuota, async (req: AuthedRequest, res) => {
  const phase = await ownedPhase(String(req.params.id), req.userId!);
  if (!phase) return res.status(404).json({ error: "Not found" });
  const done = phase.topics.filter((t) => t.status === "done");
  try {
    const context = await retrieve(`${phase.title} ${phase.goal} ${phase.roadmap.trackSlug}`, { kind: "roadmap", track: phase.roadmap.trackSlug, k: 2, maxChars: 1200 });
    const data = await generateJson(
      "Career mentor. Return replacement topics for one roadmap phase.",
      `Track ${phase.roadmap.trackSlug}, target ${phase.roadmap.targetPackage}. Phase: "${phase.title}" (${phase.goal}).
Already done (do not repeat): ${done.map((t) => t.title).join("; ") || "none"}.
${context ? `Reference:\n${context}\n` : ""}JSON: {"topics":[{"weeks","title","details":"max 20 words","resources":[str]}]}. 4-8 topics.`,
      topicsSchema,
      { userId: req.userId, maxTokens: 1500, kind: "phase" },
    );
    await prisma.topic.deleteMany({ where: { phaseId: phase.id, status: { not: "done" } } });
    await prisma.topic.createMany({
      data: data.topics.map((t, j) => ({ phaseId: phase.id, order: done.length + j, weeks: t.weeks, title: t.title, details: t.details, resources: t.resources })),
    });
    res.json(await prisma.phase.findUnique({ where: { id: phase.id }, include: { topics: { orderBy: { order: "asc" } } } }));
  } catch (e) {
    aiError(e, res);
  }
});

roadmapRouter.post("/phases/:id/topics", async (req: AuthedRequest, res) => {
  const p = z.object({ title: z.string().min(1).max(120), details: z.string().max(300).optional() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const phase = await ownedPhase(String(req.params.id), req.userId!);
  if (!phase) return res.status(404).json({ error: "Not found" });
  res.json(await prisma.topic.create({ data: { phaseId: phase.id, order: phase.topics.length, title: p.data.title, details: p.data.details, resources: [] } }));
});

roadmapRouter.patch("/topics/:id", async (req: AuthedRequest, res) => {
  const p = z
    .object({
      status: z.enum(["not_started", "in_progress", "done"]).optional(),
      title: z.string().min(1).max(120).optional(),
      details: z.string().max(300).optional(),
    })
    .safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const topic = await ownedTopic(String(req.params.id), req.userId!);
  if (!topic) return res.status(404).json({ error: "Not found" });
  const data: Record<string, unknown> = { ...p.data };
  if (p.data.status) data.completedAt = p.data.status === "done" ? new Date() : null;
  res.json(await prisma.topic.update({ where: { id: topic.id }, data }));
});

roadmapRouter.delete("/topics/:id", async (req: AuthedRequest, res) => {
  const topic = await ownedTopic(String(req.params.id), req.userId!);
  if (!topic) return res.status(404).json({ error: "Not found" });
  await prisma.question.deleteMany({ where: { topicId: topic.id } });
  await prisma.topic.delete({ where: { id: topic.id } });
  res.json({ ok: true });
});

// Q&A: served from the shared bank when any user already generated it; only new topics cost tokens
const qaKey = (track: string, title: string) => `${track}:${title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;

roadmapRouter.get("/topics/:id/questions", async (req: AuthedRequest, res) => {
  const topic = await ownedTopic(String(req.params.id), req.userId!);
  if (!topic) return res.status(404).json({ error: "Not found" });
  const existing = await prisma.question.findMany({ where: { topicId: topic.id } });
  if (existing.length) return res.json(existing);

  const key = qaKey(topic.phase.roadmap.trackSlug, topic.title);
  const banked = await prisma.qaBank.findUnique({ where: { key } });
  if (banked) {
    await prisma.question.createMany({ data: (banked.questions as any[]).map((q) => ({ ...q, topicId: topic.id })) });
    return res.json(await prisma.question.findMany({ where: { topicId: topic.id } }));
  }
  // Not cached: generation costs tokens, so apply the daily quota only here
  return aiQuota(req, res, async () => {
    try {
      const context = await retrieve(`${topic.title} ${topic.details ?? ""} interview`, { kind: "interview", track: topic.phase.roadmap.trackSlug, k: 2, maxChars: 900 });
      const data = await generateJson(
        "Writes accurate technical quiz and interview questions with correct answers.",
        `Topic: "${topic.title}" (${topic.details ?? ""}), track ${topic.phase.roadmap.trackSlug}.
${context ? `Interview themes:\n${context}\n` : ""}JSON: {"questions":[{"type":"quiz"|"interview","question","answer":"max 40 words","options":[str]}]}. 4 quiz (4 options each; answer must equal one option exactly) + 4 interview (options []).`,
        questionsSchema,
        { userId: req.userId, maxTokens: 1800, kind: "qa" },
      );
      await prisma.qaBank.upsert({ where: { key }, update: { questions: data.questions }, create: { key, questions: data.questions } });
      await prisma.question.createMany({ data: data.questions.map((q) => ({ ...q, topicId: topic.id })) });
      res.json(await prisma.question.findMany({ where: { topicId: topic.id } }));
    } catch (e) {
      aiError(e, res);
    }
  });
});

// Records an answer. Quiz: send {selected}. Interview: send {selfCorrect}.
roadmapRouter.post("/questions/:id/attempt", async (req: AuthedRequest, res) => {
  const p = z.object({ selected: z.string().max(500).optional(), selfCorrect: z.boolean().optional() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const q = await prisma.question.findUnique({ where: { id: String(req.params.id) } });
  if (!q) return res.status(404).json({ error: "Not found" });
  const topic = await ownedTopic(q.topicId, req.userId!);
  if (!topic) return res.status(404).json({ error: "Not found" });
  const norm = (s: string) => s.trim().toLowerCase();
  const correct = p.data.selected !== undefined ? norm(p.data.selected) === norm(q.answer) : !!p.data.selfCorrect;
  await prisma.attempt.create({ data: { userId: req.userId!, questionId: q.id, topicId: q.topicId, correct } });
  res.json({ correct, answer: q.answer });
});

// Topics where accuracy is low: candidates for revision
roadmapRouter.get("/weak-topics", async (req: AuthedRequest, res) => {
  const attempts = await prisma.attempt.findMany({ where: { userId: req.userId! } });
  const by = new Map<string, { total: number; right: number }>();
  for (const a of attempts) {
    const s = by.get(a.topicId) ?? { total: 0, right: 0 };
    s.total++; if (a.correct) s.right++;
    by.set(a.topicId, s);
  }
  const weakIds = [...by.entries()].filter(([, s]) => s.total >= 3 && s.right / s.total < 0.6).map(([id]) => id);
  const topics = await prisma.topic.findMany({ where: { id: { in: weakIds } } });
  res.json(topics.map((t) => ({ id: t.id, title: t.title, accuracy: Math.round((by.get(t.id)!.right / by.get(t.id)!.total) * 100), attempts: by.get(t.id)!.total })));
});
