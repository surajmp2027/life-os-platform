import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";

export const logsRouter = Router();
logsRouter.use(requireAuth);

const logInput = z.object({
  weightKg: z.number().min(25).max(250).optional(),
  mood: z.number().int().min(1).max(10).optional(),
  sleepHours: z.number().min(0).max(24).optional(),
  gymDone: z.boolean().optional(),
  mealsDone: z.array(z.string()).optional(),
  habits: z.array(z.string()).optional(),
  journal: z.string().max(5000).optional(),
  waistCm: z.number().min(30).max(250).optional(),
  chestCm: z.number().min(30).max(250).optional(),
  armCm: z.number().min(10).max(100).optional(),
});

logsRouter.get("/", async (req: AuthedRequest, res) => {
  const days = Math.min(Number(req.query.days) || 30, 365);
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  res.json(await prisma.logEntry.findMany({ where: { userId: req.userId!, date: { gte: since } }, orderBy: { date: "asc" } }));
});

// Upsert one day's log (YYYY-MM-DD); safe to replay when offline changes sync
logsRouter.put("/:date", async (req: AuthedRequest, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.params.date))) return res.status(400).json({ error: "Bad date" });
  const p = logInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const userId = req.userId!;
  res.json(
    await prisma.logEntry.upsert({
      where: { userId_date: { userId, date: String(req.params.date) } },
      update: p.data,
      create: { ...p.data, userId, date: String(req.params.date) },
    }),
  );
});
