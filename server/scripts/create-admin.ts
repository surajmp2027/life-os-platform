// Usage (PowerShell):
//   $env:ADMIN_USERNAME="suraj.mp"; $env:ADMIN_EMAIL="suraj.mp@lifeos.local"; $env:ADMIN_PASSWORD="..."; npm run create-admin
// Or put the ADMIN_* values in server/.env. Re-running resets the authenticator (lost-phone recovery).
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { ensureAdmin } from "../src/lib/admin";

const prisma = new PrismaClient();

async function main() {
  const username = process.env.ADMIN_USERNAME;
  const email = process.env.ADMIN_EMAIL || (username ? `${username}@lifeos.local` : undefined);
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_USERNAME (or ADMIN_EMAIL) and ADMIN_PASSWORD");
  const r = await ensureAdmin(prisma, { username, email, password, resetMfa: true });
  console.log(`Admin ${r}: ${username ?? email}. Log in from the Admin tab; the authenticator is enrolled on first login.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
