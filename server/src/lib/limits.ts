import rateLimit from "express-rate-limit";
import { Response, NextFunction } from "express";
import { prisma } from "./prisma";
import { AuthedRequest } from "./auth";
import { events } from "./logger";

const onLimit = (kind: string) => (req: any, res: Response, _next: NextFunction, options: any) => {
  events.warn("rate_limited", { kind, ip: req.ip, path: String(req.originalUrl ?? "").split("?")[0], requestId: req.id });
  res.status(options.statusCode).send(options.message);
};
export const apiLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, handler: onLimit("api") });
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
  handler: onLimit("auth"),
});

export const DAILY_AI_LIMIT = Number(process.env.DAILY_AI_LIMIT) || 15;
export const PRO_AI_LIMIT = Number(process.env.PRO_AI_LIMIT) || 100;

export function limitForPlan(plan?: string | null, expiresAt?: Date | null): number {
  if (plan === "pro" && (!expiresAt || expiresAt > new Date())) return PRO_AI_LIMIT;
  return DAILY_AI_LIMIT;
}

export async function userAiLimit(userId: string): Promise<number> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { plan: true, planExpiresAt: true } });
  return limitForPlan(user?.plan, user?.planExpiresAt);
}

/** Per-user daily cap on AI generation calls, stored in the DB so restarts don't reset it. */
export async function aiQuota(req: AuthedRequest, res: Response, next: NextFunction) {
  const userId = req.userId!;
  const date = new Date().toISOString().slice(0, 10);
  const [existing, limit] = await Promise.all([
    prisma.aiUsage.findUnique({ where: { userId_date: { userId, date } } }),
    userAiLimit(userId),
  ]);
  if ((existing?.count ?? 0) >= limit)
    return res.status(429).json({ error: `Daily AI limit reached (${limit}). Try again tomorrow or upgrade your plan.` });
  // count on response success only
  res.on("finish", () => {
    if (res.statusCode < 400) {
      prisma.aiUsage
        .upsert({ where: { userId_date: { userId, date } }, update: { count: { increment: 1 } }, create: { userId, date, count: 1 } })
        .catch(() => {});
    }
  });
  next();
}

/** For background jobs: check before starting, record only when the generation succeeded. */
export async function hasQuota(userId: string): Promise<boolean> {
  const date = new Date().toISOString().slice(0, 10);
  const [existing, limit] = await Promise.all([
    prisma.aiUsage.findUnique({ where: { userId_date: { userId, date } } }),
    userAiLimit(userId),
  ]);
  return (existing?.count ?? 0) < limit;
}
export async function recordAiUse(userId: string): Promise<void> {
  const date = new Date().toISOString().slice(0, 10);
  await prisma.aiUsage
    .upsert({ where: { userId_date: { userId, date } }, update: { count: { increment: 1 } }, create: { userId, date, count: 1 } })
    .catch(() => {});
}
