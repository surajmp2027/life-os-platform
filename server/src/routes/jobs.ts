import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";

export const jobsRouter = Router();
jobsRouter.use(requireAuth);

// Poll a background job. Only the owner can see it.
jobsRouter.get("/:id", async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!/^[a-f0-9]{24}$/.test(id)) return res.status(404).json({ error: "Not found" });
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job || job.userId !== req.userId) return res.status(404).json({ error: "Not found" });
  res.json({ id: job.id, status: job.status, progress: job.progress, step: job.step, result: job.result, error: job.error });
});
