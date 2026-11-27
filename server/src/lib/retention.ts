import { prisma } from "./prisma";
import { logger } from "./logger";

/**
 * Data retention. Anything not needed any more is deleted automatically (runs at startup and daily).
 *   - AI usage counters:             90 days
 *   - Used or expired email tokens:  7 days after expiry
 *   - Expired or revoked sessions:   7 days after expiry/revocation
 *   - Finished or failed jobs:       30 days
 * Health logs, plans and journals are kept until the user deletes them or their account.
 * Log files rotate daily and keep 14 days (see logger.ts).
 */
export async function runRetention(now = new Date()): Promise<Record<string, number>> {
  const days = (n: number) => new Date(now.getTime() - n * 86400_000);
  const result: Record<string, number> = {};
  const run = async (name: string, fn: () => Promise<{ count: number }>) => {
    try { result[name] = (await fn()).count; } catch (e) { logger.error({ event: "retention_failed", name, err: String(e) }, "retention step failed"); }
  };
  await run("aiUsage", () => prisma.aiUsage.deleteMany({ where: { date: { lt: days(90).toISOString().slice(0, 10) } } }));
  await run("authTokens", () => prisma.authToken.deleteMany({ where: { expiresAt: { lt: days(7) } } }));
  await run("refreshExpired", () => prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: days(7) } } }));
  await run("refreshRevoked", () => prisma.refreshToken.deleteMany({ where: { revokedAt: { lt: days(7) } } }));
  await run("jobs", () => prisma.job.deleteMany({ where: { createdAt: { lt: days(30) } } }));
  logger.info({ event: "retention_done", ...result }, "retention done");
  return result;
}

export function startRetention() {
  void runRetention();
  const timer = setInterval(() => void runRetention(), 24 * 3600_000);
  timer.unref();
}
