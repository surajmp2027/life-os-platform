import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";

export const accountRouter = Router();
accountRouter.use(requireAuth);

// Download all of the user's data
accountRouter.get("/export", async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const [user, roadmaps, gym, diet, schedules, logs, reviews, attempts] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, include: { profile: true, tracks: { include: { track: true } } } }),
    prisma.roadmap.findMany({ where: { userId }, include: { phases: { include: { topics: { include: { questions: true } } } } } }),
    prisma.gymPlan.findMany({ where: { userId } }),
    prisma.dietPlan.findMany({ where: { userId } }),
    prisma.schedule.findMany({ where: { userId } }),
    prisma.logEntry.findMany({ where: { userId } }),
    prisma.review.findMany({ where: { userId } }),
    prisma.attempt.findMany({ where: { userId } }),
  ]);
  if (!user) return res.status(404).json({ error: "Not found" });
  const { passwordHash, totpSecret, totpLastStep, ...safeUser } = user;
  res.setHeader("Content-Disposition", 'attachment; filename="life-os-export.json"');
  res.json({ exportedAt: new Date().toISOString(), user: safeUser, roadmaps, gymPlans: gym, dietPlans: diet, schedules, logs, reviews, quizAttempts: attempts });
});

// Permanently delete the account and everything tied to it. Requires the password.
accountRouter.delete("/", async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return res.status(404).json({ error: "Not found" });
  if (user.role === "admin") return res.status(403).json({ error: "Admin accounts cannot be deleted here" });
  if (!(await bcrypt.compare(String(req.body?.password ?? ""), user.passwordHash)))
    return res.status(401).json({ error: "Wrong password" });

  const roadmaps = await prisma.roadmap.findMany({ where: { userId }, select: { id: true } });
  const phases = await prisma.phase.findMany({ where: { roadmapId: { in: roadmaps.map((r) => r.id) } }, select: { id: true } });
  const topics = await prisma.topic.findMany({ where: { phaseId: { in: phases.map((p) => p.id) } }, select: { id: true } });
  const topicIds = topics.map((t) => t.id);
  await prisma.$transaction([
    prisma.question.deleteMany({ where: { topicId: { in: topicIds } } }),
    prisma.topic.deleteMany({ where: { id: { in: topicIds } } }),
    prisma.phase.deleteMany({ where: { id: { in: phases.map((p) => p.id) } } }),
    prisma.roadmap.deleteMany({ where: { userId } }),
    prisma.attempt.deleteMany({ where: { userId } }),
    prisma.review.deleteMany({ where: { userId } }),
    prisma.aiUsage.deleteMany({ where: { userId } }),
    prisma.logEntry.deleteMany({ where: { userId } }),
    prisma.gymPlan.deleteMany({ where: { userId } }),
    prisma.dietPlan.deleteMany({ where: { userId } }),
    prisma.schedule.deleteMany({ where: { userId } }),
    prisma.userTrack.deleteMany({ where: { userId } }),
    prisma.profile.deleteMany({ where: { userId } }),
    prisma.authToken.deleteMany({ where: { userId } }),
    prisma.refreshToken.deleteMany({ where: { userId } }),
    prisma.feedback.deleteMany({ where: { userId } }),
    prisma.job.deleteMany({ where: { userId } }),
    prisma.snippet.deleteMany({ where: { userId } }),
    prisma.pushSubscription.deleteMany({ where: { userId } }),
    prisma.resume.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);
  res.json({ ok: true });
});
