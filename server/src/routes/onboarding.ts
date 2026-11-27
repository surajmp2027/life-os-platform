import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { profileInput } from "../lib/schemas";

export const onboardingRouter = Router();
onboardingRouter.use(requireAuth);

// List for the multi-select shown after login
onboardingRouter.get("/tracks", async (_req, res) => {
  res.json(await prisma.track.findMany({ orderBy: { name: "asc" } }));
});

onboardingRouter.post("/", async (req: AuthedRequest, res) => {
  const p = profileInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input", details: p.error.flatten() });
  const { trackSlugs, ...profile } = p.data;
  const userId = req.userId!;
  const tracks = await prisma.track.findMany({ where: { slug: { in: trackSlugs } } });
  if (!tracks.length) return res.status(400).json({ error: "Select at least one valid track" });

  await prisma.profile.upsert({
    where: { userId },
    update: { ...profile, onboarded: true },
    create: { ...profile, userId, onboarded: true },
  });
  await prisma.userTrack.deleteMany({ where: { userId } });
  await prisma.userTrack.createMany({ data: tracks.map((t) => ({ userId, trackId: t.id })) });
  res.json({ ok: true });
});
