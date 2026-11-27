import { logger } from "./logger";

interface ParsedDsn {
  endpoint: string;
  key: string;
  projectId: string;
}

function parseDsn(dsn?: string): ParsedDsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, "");
    if (!u.username || !projectId) return null;
    return {
      endpoint: `${u.protocol}//${u.host}/api/${projectId}/store/`,
      key: u.username,
      projectId,
    };
  } catch {
    return null;
  }
}

const parsed = parseDsn(process.env.SENTRY_DSN);

/**
 * Lightweight optional error reporter compatible with Sentry's store API.
 * No-op unless SENTRY_DSN is configured. Never throws.
 */
export function reportError(err: unknown, context: Record<string, unknown> = {}): void {
  if (!parsed) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const payload = {
    event_id: crypto.randomUUID().replace(/-/g, ""),
    timestamp: new Date().toISOString(),
    platform: "node",
    environment: process.env.NODE_ENV || "development",
    level: "error",
    exception: {
      values: [{ type: e.name, value: e.message }],
    },
    extra: context,
  };
  fetch(parsed.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.key}, sentry_client=life-os/1.0`,
    },
    body: JSON.stringify(payload),
  }).catch((sendErr) => {
    logger.warn({ event: "sentry_send_failed", err: String(sendErr) }, "failed to send error to Sentry");
  });
}
