import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { DAILY_AI_LIMIT, PRO_AI_LIMIT, limitForPlan } from "../lib/limits";
import { events } from "../lib/logger";

export const billingRouter = Router();
billingRouter.use(requireAuth);

export const PLANS = [
  {
    id: "free",
    name: "Free",
    priceInr: 0,
    dailyAiLimit: DAILY_AI_LIMIT,
    features: ["Core career roadmaps", "Gym, diet & daily tracker", "In-browser code playground", `${DAILY_AI_LIMIT} AI generations / day`],
  },
  {
    id: "pro",
    name: "Pro",
    priceInr: 299,
    dailyAiLimit: PRO_AI_LIMIT,
    features: ["Everything in Free", `${PRO_AI_LIMIT} AI generations / day`, "Priority roadmap & review streaming", "Unlimited saved snippets"],
  },
] as const;

billingRouter.get("/plan", async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId! }, select: { plan: true, planExpiresAt: true } });
  if (!user) return res.status(404).json({ error: "Not found" });
  const activePlan = user.plan === "pro" && (!user.planExpiresAt || user.planExpiresAt > new Date()) ? "pro" : "free";
  res.json({
    plan: activePlan,
    planExpiresAt: user.planExpiresAt,
    dailyAiLimit: limitForPlan(user.plan, user.planExpiresAt),
    plans: PLANS,
  });
});

const switchInput = z.object({ plan: z.enum(["free", "pro"]) });

billingRouter.post("/switch", async (req: AuthedRequest, res) => {
  const p = switchInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid plan" });
  if (p.data.plan === "pro" && process.env.NODE_ENV === "production" && !process.env.ALLOW_SELF_SERVE_PRO) {
    return res.status(402).json({ error: "Pro upgrades require an active payment checkout in production." });
  }
  const expiresAt = p.data.plan === "pro" ? new Date(Date.now() + 30 * 86400_000) : null;
  await prisma.user.update({ where: { id: req.userId! }, data: { plan: p.data.plan, planExpiresAt: expiresAt } });
  events.info("plan_changed", { userId: req.userId, plan: p.data.plan });
  res.json({ ok: true, plan: p.data.plan, planExpiresAt: expiresAt, dailyAiLimit: limitForPlan(p.data.plan, expiresAt) });
});
