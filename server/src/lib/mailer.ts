import nodemailer, { type Transporter } from "nodemailer";
import { logger } from "./logger";

/**
 * Email delivery.
 *  - SMTP_URL set (e.g. smtps://user:pass@smtp.example.com:465): real email via nodemailer. MAIL_FROM sets the sender.
 *  - Otherwise (local development): the email is written to the log, including any links, so you can click them.
 * APP_URL is the public address of the web app, used to build links (default http://localhost:5173).
 */
export const appUrl = () => (process.env.APP_URL || process.env.CLIENT_ORIGIN?.split(",")[0] || "http://localhost:5173").replace(/\/+$/, "");

export interface Mail { to: string; subject: string; text: string }

let transport: Transporter | null | undefined;
const getTransport = () => {
  if (transport !== undefined) return transport;
  transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
  return transport;
};

export async function sendMail(mail: Mail): Promise<void> {
  const t = getTransport();
  if (!t) {
    // Development fallback: no real delivery. Links are intentionally visible in the local log.
    logger.info({ event: "mail_console", subject: mail.subject, to: mail.to, body: mail.text }, "email (not sent: SMTP_URL not set)");
    return;
  }
  try {
    await t.sendMail({ from: process.env.MAIL_FROM || "Life OS <no-reply@localhost>", ...mail });
    logger.info({ event: "mail_sent", subject: mail.subject }, "email sent");
  } catch (e) {
    // Email problems must never break sign-up or reset flows
    logger.error({ event: "mail_failed", subject: mail.subject, err: e instanceof Error ? e.message : String(e) }, "email failed");
  }
}

export const mails = {
  welcome: (to: string, name: string | undefined, verifyLink: string): Mail => ({
    to, subject: "Welcome to Life OS",
    text: `Hi ${name || "there"},\n\nWelcome to Life OS. Please confirm your email address:\n${verifyLink}\n\nThe link works for 24 hours.\n\nNext steps: finish the short setup, generate your roadmap, and log your first day.\n\nLife OS gives general guidance, not medical advice.`,
  }),
  verify: (to: string, link: string): Mail => ({ to, subject: "Confirm your email", text: `Confirm your email address:\n${link}\n\nThe link works for 24 hours.` }),
  reset: (to: string, link: string): Mail => ({
    to, subject: "Reset your Life OS password",
    text: `Someone asked to reset the password for this account.\n\nReset it here (valid for 1 hour):\n${link}\n\nIf this was not you, ignore this email. Your password stays the same.`,
  }),
  passwordChanged: (to: string): Mail => ({ to, subject: "Your password was changed", text: "Your Life OS password was just changed. If this was not you, reset it again now and contact support." }),
  locked: (to: string, minutes: number): Mail => ({ to, subject: "Sign-ins paused on your account", text: `There were several failed sign-in attempts on your account, so sign-ins are paused for ${minutes} minutes. If this was not you, consider resetting your password.` }),
  adminFailedLogin: (to: string, attempts: number, ip: string, stage: string): Mail => ({
    to,
    subject: `[Security Alert] Repeated failed admin ${stage} attempts`,
    text: `There were ${attempts} consecutive failed admin ${stage} attempts from IP ${ip} at ${new Date().toISOString()}.\n\nIf this was not you, verify your ADMIN_IP_ALLOWLIST and rotate your admin password.`,
  }),
};
