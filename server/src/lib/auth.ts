import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { prisma } from "./prisma";
import { adminAllowList, ipAllowed } from "./security";
import { events } from "./logger";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set in production");
  return s || "dev-secret";
};

type Scope = "access" | "mfa-pending";

export const signToken = (userId: string, opts: { mfa?: boolean; scope?: Scope } = {}) => {
  const scope = opts.scope ?? "access";
  // User access tokens are short; the long session lives in an httpOnly refresh cookie. Admins get 2 hours; MFA-pending tokens 5 minutes.
  const expiresIn = scope === "mfa-pending" ? "5m" : opts.mfa ? "2h" : "15m";
  return jwt.sign({ sub: userId, scope, mfa: !!opts.mfa }, secret(), { expiresIn });
};

export function verifyToken(token: string): { sub: string; scope: Scope; mfa: boolean } {
  return jwt.verify(token, secret()) as any;
}

export interface AuthedRequest extends Request { userId?: string; mfa?: boolean }

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
  try {
    const p = verifyToken(h.slice(7));
    if (p.scope !== "access") return res.status(401).json({ error: "Invalid token" });
    const u = await prisma.user.findUnique({ where: { id: p.sub }, select: { disabled: true } });
    if (!u || u.disabled) return res.status(401).json({ error: "Account unavailable" });
    req.userId = p.sub;
    req.mfa = p.mfa;
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

/** Admin only: role is re-checked in the DB each request, and the session must have passed TOTP. */
export async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  if (!user || user.disabled || user.role !== "admin" || !req.mfa)
    return res.status(403).json({ error: "Forbidden" });
  if (!ipAllowed(req.ip, adminAllowList())) {
    events.warn("admin_ip_blocked", { userId: user.id, ip: req.ip, stage: "api" });
    return res.status(403).json({ error: "Forbidden" });
  }
  next();
}
