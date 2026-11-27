import path from "path";
import pino, { type Logger, type DestinationStream } from "pino";

/**
 * Local structured logging.
 *  - Console: pretty in development, JSON in production.
 *  - Files (default on): <LOG_DIR>/app.<date>.log (everything) and error.<date>.log (errors only), rotated daily, 14 files kept.
 * Secrets are redacted. Request bodies are never logged.
 *
 * Env: LOG_LEVEL (default info), LOG_DIR (default ./logs), LOG_TO_FILE (default true; "false" to disable).
 */

export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.mfaToken",
  "*.refreshToken",
  "*.code",
  "*.secret",
  "*.apiKey",
  "password",
  "token",
  "mfaToken",
  "authorization",
  "cookie",
];

export function createLogger(stream?: DestinationStream, level = process.env.LOG_LEVEL || "info"): Logger {
  const opts = {
    level,
    base: { service: "life-os-api" },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    formatters: { level: (label: string) => ({ level: label }) },
  };
  return stream ? pino(opts, stream) : pino(opts);
}

function buildDefault(): Logger {
  const isTest = !!process.env.VITEST || process.env.NODE_ENV === "test";
  if (isTest) return createLogger({ write() {} } as DestinationStream, "silent");

  const level = process.env.LOG_LEVEL || "info";
  const dir = path.resolve(process.env.LOG_DIR || "logs");
  const toFile = process.env.LOG_TO_FILE !== "false";
  const prod = process.env.NODE_ENV === "production";

  const targets: pino.TransportTargetOptions[] = [
    prod
      ? { target: "pino/file", level, options: { destination: 1 } }
      : { target: "pino-pretty", level, options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname,service" } },
  ];
  if (toFile) {
    const roll = { frequency: "daily", dateFormat: "yyyy-MM-dd", extension: ".log", mkdir: true, limit: { count: 14 } };
    targets.push({ target: "pino-roll", level, options: { file: path.join(dir, "app"), ...roll } });
    targets.push({ target: "pino-roll", level: "error", options: { file: path.join(dir, "error"), ...roll } });
  }
  try {
    return pino(
      {
        level,
        base: { service: "life-os-api" },
        timestamp: pino.stdTimeFunctions.isoTime,
        redact: { paths: REDACT_PATHS, censor: "[redacted]" },
        formatters: { level: (label: string) => ({ level: label }) },
      },
      pino.transport({ targets }),
    );
  } catch (e) {
    // Never let logging setup stop the API from starting
    const l = createLogger();
    l.error({ err: String(e) }, "file logging unavailable, using console only");
    return l;
  }
}

export const logger = buildDefault();

/** a***@example.com: enough to correlate events without storing the full address in logs. */
export function maskEmail(email: string): string {
  const [name, domain] = String(email).split("@");
  if (!domain) return name.slice(0, 2) + "***";
  return `${name.slice(0, 2)}***@${domain}`;
}

type Ctx = { userId?: string; ip?: string; requestId?: string; [k: string]: unknown };

/** Security and business events. Always written at info/warn so they appear in the app log. */
export const events = {
  info: (event: string, ctx: Ctx = {}) => logger.info({ event, ...ctx }, event),
  warn: (event: string, ctx: Ctx = {}) => logger.warn({ event, ...ctx }, event),
};
