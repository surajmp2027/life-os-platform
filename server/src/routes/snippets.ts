import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { randomToken } from "../lib/security";

export const snippetsRouter = Router();

const MAX_CODE = 20_000;
const MAX_SNIPPETS = 50;
const LANGS = ["react", "ts", "js"] as const;

// Public read-only access to a snippet the owner chose to share. Returns only title, language and code.
const publicLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });
snippetsRouter.get("/shared/:shareId", publicLimiter, async (req, res) => {
  const s = await prisma.snippet.findUnique({ where: { shareId: String(req.params.shareId) } });
  if (!s || !s.shared) return res.status(404).json({ error: "Not found" });
  res.json({ title: s.title, lang: s.lang, code: s.code });
});

snippetsRouter.use(requireAuth);

snippetsRouter.get("/", async (req: AuthedRequest, res) => {
  res.json(await prisma.snippet.findMany({ where: { userId: req.userId! }, orderBy: { updatedAt: "desc" }, take: MAX_SNIPPETS }));
});

const createInput = z.object({ title: z.string().trim().min(1).max(80), lang: z.enum(LANGS), code: z.string().max(MAX_CODE) });

snippetsRouter.post("/", async (req: AuthedRequest, res) => {
  const p = createInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Give the snippet a title (max 80 characters). Code can be up to 20,000 characters." });
  const userId = req.userId!;
  if ((await prisma.snippet.count({ where: { userId } })) >= MAX_SNIPPETS) return res.status(409).json({ error: `You can keep up to ${MAX_SNIPPETS} snippets. Delete one first.` });
  res.json(await prisma.snippet.create({ data: { ...p.data, userId, shareId: randomToken(9) } }));
});

const patchInput = z.object({ title: z.string().trim().min(1).max(80).optional(), code: z.string().max(MAX_CODE).optional(), shared: z.boolean().optional() });

snippetsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  const p = patchInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const s = await prisma.snippet.findUnique({ where: { id: String(req.params.id) } });
  if (!s || s.userId !== req.userId) return res.status(404).json({ error: "Not found" });
  res.json(await prisma.snippet.update({ where: { id: s.id }, data: p.data }));
});

snippetsRouter.delete("/:id", async (req: AuthedRequest, res) => {
  const s = await prisma.snippet.findUnique({ where: { id: String(req.params.id) } });
  if (!s || s.userId !== req.userId) return res.status(404).json({ error: "Not found" });
  await prisma.snippet.delete({ where: { id: s.id } });
  res.json({ ok: true });
});
