import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { events } from "../lib/logger";

export const feedbackRouter = Router();
feedbackRouter.use(requireAuth);

const input = z.object({
  kind: z.enum(["roadmap", "gym", "diet", "schedule", "qa"]),
  refId: z.string().max(40).default(""),
  rating: z.union([z.literal(1), z.literal(-1)]),
  comment: z.string().trim().max(500).optional(),
});

// One rating per user per item; sending again changes it
feedbackRouter.post("/", async (req: AuthedRequest, res) => {
  const p = input.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const userId = req.userId!;
  const { kind, refId, rating, comment } = p.data;
  await prisma.feedback.upsert({
    where: { userId_kind_refId: { userId, kind, refId } },
    update: { rating, comment },
    create: { userId, kind, refId, rating, comment },
  });
  events.info("feedback", { userId, kind, rating });
  res.json({ ok: true });
});

// The user's own ratings, so thumbs show as selected
feedbackRouter.get("/mine", async (req: AuthedRequest, res) => {
  const rows = await prisma.feedback.findMany({ where: { userId: req.userId! }, select: { kind: true, refId: true, rating: true } });
  res.json(rows);
});
