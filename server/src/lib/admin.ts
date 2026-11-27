import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";

// Passwords that are public knowledge (documented in .env.example). Refused in production.
const KNOWN_DEFAULTS = new Set(["suraj@123"]);

export function checkAdminPassword(password: string, production: boolean): string | null {
  if (production) {
    if (KNOWN_DEFAULTS.has(password)) return "Refusing to use the documented default admin password in production. Choose a strong one.";
    if (password.length < 12) return "In production the admin password must be at least 12 characters.";
  } else if (password.length < 8) return "Admin password must be at least 8 characters.";
  return null;
}

/**
 * Creates (or updates) the platform admin. The authenticator (TOTP) is enrolled at the first admin login.
 * resetMfa=true clears the authenticator so it can be re-enrolled (lost-phone recovery).
 */
export async function ensureAdmin(
  prisma: PrismaClient,
  opts: { username?: string; email: string; password: string; resetMfa: boolean; createOnly?: boolean },
): Promise<"created" | "updated" | "exists"> {
  const email = opts.email.toLowerCase();
  const username = opts.username?.trim().toLowerCase() || undefined;
  const problem = checkAdminPassword(opts.password, process.env.NODE_ENV === "production");
  if (problem) throw new Error(problem);

  if (username) {
    const clash = await prisma.user.findFirst({ where: { username } });
    if (clash && clash.email !== email) throw new Error(`Username "${username}" is already used by another account.`);
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && opts.createOnly) return "exists";
  const passwordHash = await bcrypt.hash(opts.password, 12);
  if (!existing) {
    await prisma.user.create({ data: { email, username, passwordHash, role: "admin", name: "Platform Admin" } });
    return "created";
  }
  await prisma.user.update({
    where: { email },
    data: { role: "admin", username, passwordHash, disabled: false, ...(opts.resetMfa ? { totpEnabled: false, totpSecret: null, totpLastStep: null, failedLogins: 0, lockedUntil: null, backupCodes: [] } : {}) },
  });
  return "updated";
}
