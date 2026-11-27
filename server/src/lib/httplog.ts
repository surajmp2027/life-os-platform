import { randomUUID } from "crypto";
import pinoHttp from "pino-http";
import { logger } from "./logger";
import type { AuthedRequest } from "./auth";

/**
 * One log line per request: method, path (no query string), status, duration, request id, user id and IP.
 * The request id is also returned as the X-Request-Id header so a user report can be matched to the log.
 */
export const httpLogger = pinoHttp({
  logger,
  genReqId: (_req, res) => {
    const id = randomUUID();
    res.setHeader("X-Request-Id", id);
    return id;
  },
  autoLogging: { ignore: (req) => req.url === "/api/health" || req.url === "/api/ready" || !req.url?.startsWith("/api") },
  customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
  customSuccessMessage: (req, res) => `${req.method} ${(req.url ?? "").split("?")[0]} ${res.statusCode}`,
  customErrorMessage: (req, res) => `${req.method} ${(req.url ?? "").split("?")[0]} ${res.statusCode} failed`,
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, path: String(req.url ?? "").split("?")[0], ip: req.remoteAddress }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
  customProps: (req) => ({ userId: (req as unknown as AuthedRequest).userId }),
});
