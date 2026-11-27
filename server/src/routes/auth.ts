import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { signToken, verifyToken, requireAuth, AuthedRequest } from "../lib/auth";
import { generateSecret, encryptSecret, decryptSecret, verifyTotp, otpauthUri } from "../lib/totp";
import { authLimiter } from "../lib/limits";
import { events, maskEmail } from "../lib/logger";
import { appUrl, mails, sendMail } from "../lib/mailer";
import {
  REFRESH_COOKIE, REFRESH_DAYS, adminAllowList, clearRefreshCookie, consumeBackupCode, generateBackupCodes,
  getCookie, ipAllowed, looksLikeBackupCode, randomToken, setRefreshCookie, sha256,
} from "../lib/security";

export const authRouter = Router();

export const PRIVACY_VERSION = "2026-11";
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const refreshLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });

const password = z.string().min(8).max(200);
const registerInput = z.object({
  email: z.string().email().max(160),
  password,
  name: z.string().trim().max(80).optional(),
  consent: z.literal(true, { message: "Please accept the privacy policy to continue" }),
});
// `email` may hold an email address or an admin username (e.g. "suraj.mp")
const loginInput = z.object({ email: z.string().trim().min(2).max(120), password: z.string().min(1).max(200) });

// A fixed hash so unknown emails cost the same time as wrong passwords
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
const GENERIC_LOGIN_ERROR = "Wrong email or password";

async function startSession(req: Request, res: Response, userId: string) {
  const token = randomToken(48);
  await prisma.refreshToken.create({
    data: {
      userId, hash: sha256(token), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400_000),
      userAgent: String(req.headers["user-agent"] ?? "").slice(0, 200), ip: req.ip,
    },
  });
  setRefreshCookie(res, token);
}

async function issueEmailToken(userId: string, type: "verify-email" | "reset-password", hours: number) {
  await prisma.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  const token = randomToken(32);
  await prisma.authToken.create({ data: { userId, type, hash: sha256(token), expiresAt: new Date(Date.now() + hours * 3600_000) } });
  return token;
}

authRouter.post("/register", authLimiter, async (req, res) => {
  const p = registerInput.safeParse(req.body);
  if (!p.success) {
    const consentIssue = p.error.issues.some((i) => i.path[0] === "consent");
    return res.status(400).json({ error: consentIssue ? "Please accept the privacy policy to continue" : "Valid email and 8+ character password required" });
  }
  const email = p.data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return res.status(409).json({ error: "Email already registered" });
  // role is never taken from input: admins are created only via seed / create-admin
  const user = await prisma.user.create({
    data: {
      email, name: p.data.name, passwordHash: await bcrypt.hash(p.data.password, 10), lastLoginAt: new Date(),
      consentAt: new Date(), consentVersion: PRIVACY_VERSION,
    },
  });
  const verify = await issueEmailToken(user.id, "verify-email", 24);
  void sendMail(mails.welcome(email, user.name ?? undefined, `${appUrl()}/verify?token=${verify}`));
  await startSession(req, res, user.id);
  events.info("register", { userId: user.id, ip: req.ip, requestId: (req as any).id });
  res.json({ token: signToken(user.id), onboarded: false });
});

authRouter.post("/login", authLimiter, async (req, res) => {
  const p = loginInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid input" });
  const id = p.data.email.toLowerCase();
  const ctx = { ip: req.ip, requestId: (req as any).id, identifier: maskEmail(id) };
  const user = id.includes("@")
    ? await prisma.user.findUnique({ where: { email: id }, include: { profile: true } })
    : await prisma.user.findFirst({ where: { username: id, role: "admin" }, include: { profile: true } });

  const ok = await bcrypt.compare(p.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user) { events.warn("login_failed", { ...ctx, reason: "unknown_user" }); return res.status(401).json({ error: GENERIC_LOGIN_ERROR }); }
  if (user.disabled) { events.warn("login_blocked", { ...ctx, userId: user.id, reason: "disabled" }); return res.status(401).json({ error: GENERIC_LOGIN_ERROR }); }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    events.warn("login_blocked", { ...ctx, userId: user.id, reason: "locked" });
    return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
  }

  if (!ok) {
    const failed = user.failedLogins + 1;
    const lock = failed >= MAX_FAILED;
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : user.lockedUntil } });
    events.warn(user.role === "admin" ? "admin_login_failed" : "login_failed", { ...ctx, userId: user.id, failedLogins: failed });
    if (lock) {
      events.warn("account_locked", { ...ctx, userId: user.id, minutes: LOCK_MINUTES });
      if (user.role !== "admin") void sendMail(mails.locked(user.email, LOCK_MINUTES));
    }
    if (user.role === "admin" && failed >= 3) {
      const alertTo = process.env.ADMIN_ALERT_EMAIL || user.email;
      void sendMail(mails.adminFailedLogin(alertTo, failed, req.ip ?? "unknown", "password"));
    }
    return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
  }

  if (user.role === "admin") {
    if (!ipAllowed(req.ip, adminAllowList())) {
      events.warn("admin_ip_blocked", { ...ctx, userId: user.id });
      return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
    }
    // Password alone never opens an admin session: a TOTP (or backup code) step is mandatory
    const mfaToken = signToken(user.id, { scope: "mfa-pending" });
    events.info("admin_password_ok", { ...ctx, userId: user.id });
    return res.json(user.totpEnabled ? { mfaRequired: true, mfaToken } : { mfaSetupRequired: true, mfaToken });
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null } });
  await startSession(req, res, user.id);
  events.info("login_success", { ...ctx, userId: user.id });
  res.json({ token: signToken(user.id), onboarded: !!user.profile?.onboarded });
});

// Trades the httpOnly refresh cookie for a short-lived access token, and rotates the cookie.
authRouter.post("/refresh", refreshLimiter, async (req, res) => {
  if (req.headers["x-requested-with"] !== "lifeos") return res.status(403).json({ error: "Forbidden" });
  const raw = getCookie(req, REFRESH_COOKIE);
  if (!raw) return res.status(401).json({ error: "No session" });
  const rec = await prisma.refreshToken.findUnique({ where: { hash: sha256(raw) } });
  if (!rec) { clearRefreshCookie(res); return res.status(401).json({ error: "No session" }); }

  if (rec.revokedAt) {
    // A rotated token should never come back. Within a short window it is just two tabs racing; later it looks like theft.
    if (Date.now() - rec.revokedAt.getTime() > 10_000) {
      await prisma.refreshToken.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      events.warn("refresh_reuse_detected", { userId: rec.userId, ip: req.ip });
      clearRefreshCookie(res);
      return res.status(401).json({ error: "Session expired" });
    }
  } else {
    if (rec.expiresAt < new Date()) { clearRefreshCookie(res); return res.status(401).json({ error: "Session expired" }); }
    await prisma.refreshToken.update({ where: { id: rec.id }, data: { revokedAt: new Date() } });
  }
  const user = await prisma.user.findUnique({ where: { id: rec.userId }, include: { profile: true } });
  if (!user || user.disabled || user.role === "admin") { clearRefreshCookie(res); return res.status(401).json({ error: "Session expired" }); }
  await startSession(req, res, user.id);
  res.json({ token: signToken(user.id), onboarded: !!user.profile?.onboarded });
});

authRouter.post("/logout", async (req, res) => {
  const raw = getCookie(req, REFRESH_COOKIE);
  if (raw) await prisma.refreshToken.updateMany({ where: { hash: sha256(raw), revokedAt: null }, data: { revokedAt: new Date() } });
  clearRefreshCookie(res);
  res.json({ ok: true });
});

// ---------- password reset ----------
authRouter.post("/forgot", authLimiter, async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  // Always the same answer, so the endpoint cannot be used to discover which emails have accounts
  const answer = { ok: true, message: "If that email has an account, a reset link is on its way." };
  if (!z.string().email().safeParse(email).success) return res.json(answer);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.role === "user" && !user.disabled) {
    const token = await issueEmailToken(user.id, "reset-password", 1);
    void sendMail(mails.reset(email, `${appUrl()}/reset?token=${token}`));
    events.info("password_reset_requested", { userId: user.id, ip: req.ip });
  } else {
    events.info("password_reset_requested", { ip: req.ip, identifier: maskEmail(email), known: false });
  }
  res.json(answer);
});

authRouter.post("/reset", authLimiter, async (req, res) => {
  const p = z.object({ token: z.string().min(20).max(200), password }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Enter a new password of at least 8 characters." });
  const rec = await prisma.authToken.findUnique({ where: { hash: sha256(p.data.token) } });
  if (!rec || rec.type !== "reset-password" || rec.usedAt || rec.expiresAt < new Date())
    return res.status(400).json({ error: "This reset link is invalid or has expired. Request a new one." });
  const user = await prisma.user.findUnique({ where: { id: rec.userId } });
  if (!user || user.disabled) return res.status(400).json({ error: "This reset link is invalid or has expired. Request a new one." });
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(p.data.password, 10), failedLogins: 0, lockedUntil: null } }),
    prisma.authToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
    // every device is signed out after a reset
    prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  void sendMail(mails.passwordChanged(user.email));
  events.info("password_reset_done", { userId: user.id, ip: req.ip });
  res.json({ ok: true });
});

// ---------- email verification ----------
authRouter.post("/verify-email", authLimiter, async (req, res) => {
  const token = String(req.body?.token ?? "");
  const rec = token.length >= 20 ? await prisma.authToken.findUnique({ where: { hash: sha256(token) } }) : null;
  if (!rec || rec.type !== "verify-email" || rec.usedAt || rec.expiresAt < new Date())
    return res.status(400).json({ error: "This confirmation link is invalid or has expired." });
  await prisma.$transaction([
    prisma.user.update({ where: { id: rec.userId }, data: { emailVerifiedAt: new Date() } }),
    prisma.authToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
  ]);
  events.info("email_verified", { userId: rec.userId });
  res.json({ ok: true });
});

authRouter.post("/resend-verification", authLimiter, requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  if (!user) return res.status(404).json({ error: "Not found" });
  if (user.emailVerifiedAt) return res.json({ ok: true, alreadyVerified: true });
  const token = await issueEmailToken(user.id, "verify-email", 24);
  void sendMail(mails.verify(user.email, `${appUrl()}/verify?token=${token}`));
  res.json({ ok: true });
});

// ---------- admin authenticator (TOTP) and backup codes ----------
async function pendingUser(mfaToken: unknown, req: Request) {
  try {
    const p = verifyToken(String(mfaToken));
    if (p.scope !== "mfa-pending") return null;
    if (!ipAllowed(req.ip, adminAllowList())) { events.warn("admin_ip_blocked", { userId: p.sub, ip: req.ip, stage: "mfa" }); return null; }
    const u = await prisma.user.findUnique({ where: { id: p.sub } });
    if (!u || u.role !== "admin" || u.disabled) return null;
    if (u.lockedUntil && u.lockedUntil > new Date()) return null;
    return u;
  } catch { return null; }
}

// First-time enrolment: returns the secret + QR for Google Authenticator / Authy / 1Password
authRouter.post("/mfa/setup", authLimiter, async (req, res) => {
  const user = await pendingUser(req.body?.mfaToken, req);
  if (!user) return res.status(401).json({ error: "Session expired. Log in again." });
  if (user.totpEnabled) return res.status(409).json({ error: "Authenticator already set up" });
  const secret = generateSecret();
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret) } });
  const uri = otpauthUri(user.username ? `${user.username} (${user.email})` : user.email, secret);
  res.json({ secret, uri, qr: await QRCode.toDataURL(uri) });
});

// Verifies a 6-digit authenticator code, or an 11-character backup code. First success enables TOTP and returns backup codes once.
authRouter.post("/mfa/verify", authLimiter, async (req, res) => {
  const user = await pendingUser(req.body?.mfaToken, req);
  if (!user) return res.status(401).json({ error: "Session expired. Log in again." });
  const code = String(req.body?.code ?? "").trim();
  const ctx = { userId: user.id, ip: req.ip, requestId: (req as any).id };

  const fail = async () => {
    const failed = user.failedLogins + 1;
    const lock = failed >= MAX_FAILED;
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null } });
    events.warn("admin_mfa_failed", { ...ctx, failedLogins: failed });
    if (lock) events.warn("account_locked", { ...ctx, minutes: LOCK_MINUTES });
    if (failed >= 3) {
      const alertTo = process.env.ADMIN_ALERT_EMAIL || user.email;
      void sendMail(mails.adminFailedLogin(alertTo, failed, req.ip ?? "unknown", "MFA"));
    }
    return res.status(401).json({ error: "Invalid or already used code" });
  };

  if (looksLikeBackupCode(code)) {
    if (!user.totpEnabled) return fail();
    const remaining = consumeBackupCode(user.backupCodes, code);
    if (!remaining) return fail();
    await prisma.user.update({ where: { id: user.id }, data: { backupCodes: remaining, failedLogins: 0, lastLoginAt: new Date() } });
    events.warn("admin_backup_code_used", { ...ctx, remaining: remaining.length });
    return res.json({ token: signToken(user.id, { mfa: true }), admin: true, backupCodesLeft: remaining.length });
  }

  if (!user.totpSecret) return fail();
  let secret: string;
  try {
    secret = decryptSecret(user.totpSecret);
  } catch {
    events.warn("admin_mfa_decrypt_failed", ctx);
    return res.status(400).json({ error: "Authenticator secret cannot be decrypted (encryption key changed). Run `npm run create-admin` in server/ to reset MFA." });
  }
  const step = Math.floor(Date.now() / 30000);
  const valid = verifyTotp(secret, code);
  // reject code reuse within the same window
  if (!valid || (user.totpLastStep != null && step <= user.totpLastStep)) return fail();

  const firstTime = !user.totpEnabled;
  const codes = firstTime ? generateBackupCodes(8) : null;
  await prisma.user.update({
    where: { id: user.id },
    data: { totpEnabled: true, totpLastStep: step, lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null, ...(codes ? { backupCodes: codes.hashes } : {}) },
  });
  events.info(firstTime ? "admin_mfa_enrolled" : "admin_login_success", ctx);
  res.json({ token: signToken(user.id, { mfa: true }), admin: true, ...(codes ? { backupCodes: codes.plain } : {}) });
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId! },
    include: { profile: true, tracks: { include: { track: true } } },
  });
  if (!user) return res.status(404).json({ error: "Not found" });
  const { passwordHash, totpSecret, totpLastStep, backupCodes, failedLogins, lockedUntil, ...safe } = user;
  res.json({ ...safe, emailVerified: !!user.emailVerifiedAt, isAdmin: user.role === "admin" && !!req.mfa });
});
