import crypto from "crypto";
import type { Request, Response } from "express";

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
/** URL-safe random token. Only its sha256 is stored, so a database leak does not expose live tokens. */
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

// ---------- admin backup codes ----------
const BACKUP_RE = /^[a-f0-9]{5}-[a-f0-9]{5}$/;
export const looksLikeBackupCode = (s: string) => BACKUP_RE.test(s.trim().toLowerCase());
export function generateBackupCodes(n = 8): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: n }, () => {
    const h = crypto.randomBytes(5).toString("hex");
    return `${h.slice(0, 5)}-${h.slice(5)}`;
  });
  return { plain, hashes: plain.map((c) => sha256(c)) };
}
/** Returns the remaining hashes if the code was valid (and consumed), otherwise null. */
export function consumeBackupCode(hashes: string[], code: string): string[] | null {
  const h = sha256(code.trim().toLowerCase());
  const i = hashes.findIndex((x) => crypto.timingSafeEqual(Buffer.from(x), Buffer.from(h)));
  if (i < 0) return null;
  return hashes.filter((_, idx) => idx !== i);
}

// ---------- admin IP allow-list ----------
function ipv4ToInt(ip: string): number | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}
const normalizeIp = (ip: string) => (ip.startsWith("::ffff:") ? ip.slice(7) : ip === "::1" ? "127.0.0.1" : ip);

/** Empty list means no restriction. Entries are exact IPs or IPv4 CIDR ranges (e.g. 203.0.113.0/24). */
export function ipAllowed(ip: string | undefined, allowList: string[]): boolean {
  if (!allowList.length) return true;
  if (!ip) return false;
  const addr = normalizeIp(ip);
  const n = ipv4ToInt(addr);
  return allowList.some((entry) => {
    const e = entry.trim();
    if (!e) return false;
    if (!e.includes("/")) return normalizeIp(e) === addr;
    const [base, bitsStr] = e.split("/");
    const bits = Number(bitsStr);
    const b = ipv4ToInt(base);
    if (n === null || b === null || !(bits >= 0 && bits <= 32)) return false;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (n & mask) === (b & mask);
  });
}
export const adminAllowList = () => (process.env.ADMIN_IP_ALLOWLIST || "").split(",").map((s) => s.trim()).filter(Boolean);

// ---------- cookies (no cookie-parser dependency) ----------
export function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export const REFRESH_COOKIE = "lo_rt";
export const REFRESH_DAYS = 30;
const cookieBase = () => ({ httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/api/auth" });
export const setRefreshCookie = (res: Response, token: string) => res.cookie(REFRESH_COOKIE, token, { ...cookieBase(), maxAge: REFRESH_DAYS * 86400_000 });
export const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, cookieBase());
