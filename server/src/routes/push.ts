import { Router } from "express";
import webpush from "web-push";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { logger } from "../lib/logger";

export const pushRouter = Router();

const publicKey = process.env.VAPID_PUBLIC_KEY || "";
const privateKey = process.env.VAPID_PRIVATE_KEY || "";
const subject = process.env.VAPID_SUBJECT || "mailto:admin@lifeos.local";

export const pushConfigured = () => !!(publicKey && privateKey);

if (pushConfigured()) {
  webpush.setVapidDetails(subject, publicKey, privateKey);
}

pushRouter.get("/vapid-key", (_req, res) => {
  res.json({ configured: pushConfigured(), publicKey: publicKey || null });
});

pushRouter.use(requireAuth);

const subInput = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(10).max(200),
  }),
});

pushRouter.post("/subscribe", async (req: AuthedRequest, res) => {
  const p = subInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid push subscription" });
  const { endpoint, keys } = p.data;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: req.userId!, p256dh: keys.p256dh, auth: keys.auth },
    create: { userId: req.userId!, endpoint, p256dh: keys.p256dh, auth: keys.auth },
  });
  res.json({ ok: true });
});

pushRouter.delete("/subscribe", async (req: AuthedRequest, res) => {
  const endpoint = String(req.body?.endpoint || "");
  if (endpoint) {
    await prisma.pushSubscription.deleteMany({ where: { userId: req.userId!, endpoint } });
  } else {
    await prisma.pushSubscription.deleteMany({ where: { userId: req.userId! } });
  }
  res.json({ ok: true });
});

pushRouter.post("/test", async (req: AuthedRequest, res) => {
  if (!pushConfigured()) return res.status(503).json({ error: "Server push (VAPID keys) is not configured." });
  const subs = await prisma.pushSubscription.findMany({ where: { userId: req.userId! } });
  if (!subs.length) return res.status(400).json({ error: "No push subscription found for this device." });
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: "Life OS", body: "Server push reminders are active!", url: "/today" }),
      );
      sent++;
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      }
    }
  }
  res.json({ ok: true, sent });
});

const sentRecently = new Set<string>();

/** Background loop that checks schedule slots every minute and sends Web Push reminders. */
export function startPushReminders(): void {
  if (!pushConfigured() || process.env.VITEST) return;
  const tick = async () => {
    try {
      const subs = await prisma.pushSubscription.findMany({ take: 500 });
      if (!subs.length) return;
      const byUser = new Map<string, typeof subs>();
      for (const s of subs) {
        const list = byUser.get(s.userId) ?? [];
        list.push(s);
        byUser.set(s.userId, list);
      }
      const userIds = [...byUser.keys()];
      const [users, schedules] = await Promise.all([
        prisma.user.findMany({ where: { id: { in: userIds }, disabled: false }, select: { id: true, timezone: true } }),
        prisma.schedule.findMany({ where: { userId: { in: userIds }, active: true }, orderBy: { createdAt: "desc" } }),
      ]);
      const schedByUser = new Map<string, (typeof schedules)[number]>();
      for (const sc of schedules) if (!schedByUser.has(sc.userId)) schedByUser.set(sc.userId, sc);

      const now = new Date();
      for (const u of users) {
        const sc = schedByUser.get(u.id);
        if (!sc) continue;
        const tz = u.timezone || "Asia/Kolkata";
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" }).formatToParts(now);
        const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
        const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
        const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
        const hhmm = `${hh}:${mm}`;
        const weekend = wd === "Sat" || wd === "Sun";
        const slots = (weekend ? sc.weekend : sc.weekday) as { time?: string; activity?: string }[];
        if (!Array.isArray(slots)) continue;
        for (const slot of slots) {
          if (String(slot.time || "").slice(0, 5) !== hhmm) continue;
          const dedup = `${u.id}:${now.toISOString().slice(0, 10)}:${hhmm}:${slot.activity}`;
          if (sentRecently.has(dedup)) continue;
          sentRecently.add(dedup);
          if (sentRecently.size > 5000) sentRecently.clear();
          const payload = JSON.stringify({ title: "Life OS Reminder", body: `${slot.time} · ${slot.activity}`, url: "/today" });
          for (const sub of byUser.get(u.id) ?? []) {
            webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload).catch(async (err: any) => {
              if (err?.statusCode === 404 || err?.statusCode === 410) {
                await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
              }
            });
          }
        }
      }
    } catch (e) {
      logger.warn({ event: "push_tick_error", err: e instanceof Error ? e.message : String(e) }, "push reminder tick failed");
    }
  };
  setInterval(tick, 60_000).unref();
}
