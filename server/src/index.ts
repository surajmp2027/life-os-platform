import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import fs from "fs";
import { authRouter } from "./routes/auth";
import { onboardingRouter } from "./routes/onboarding";
import { roadmapRouter } from "./routes/roadmap";
import { plansRouter } from "./routes/plans";
import { logsRouter } from "./routes/logs";
import { dashboardRouter } from "./routes/dashboard";
import { accountRouter } from "./routes/account";
import { adminRouter } from "./routes/admin";
import { jobsRouter } from "./routes/jobs";
import { feedbackRouter } from "./routes/feedback";
import { snippetsRouter } from "./routes/snippets";
import { billingRouter } from "./routes/billing";
import { codeRouter } from "./routes/code";
import { pushRouter, startPushReminders } from "./routes/push";
import { resumeRouter } from "./routes/resume";
import { reportError } from "./lib/sentry";
import { apiLimiter } from "./lib/limits";
import { logger } from "./lib/logger";
import { httpLogger } from "./lib/httplog";
import { prisma } from "./lib/prisma";
import { startRetention } from "./lib/retention";
import { modelName, provider, aiConfigured } from "./lib/ai";

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}

const app = express();
app.set("trust proxy", 1);
app.use(httpLogger); // first, so every request (including rejected ones) gets an id and a log line
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use("/api", apiLimiter);

// Liveness (is the process up) and readiness (can it reach the database). Use these for uptime checks.
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/ready", async (_req, res) => {
  try {
    await prisma.$runCommandRaw({ ping: 1 });
    res.json({ ok: true, db: "up", ai: aiConfigured() ? "configured" : "not configured" });
  } catch (e) {
    logger.error({ event: "ready_failed", err: e instanceof Error ? e.message : String(e) }, "readiness check failed");
    res.status(503).json({ ok: false, db: "down" });
  }
});

// Per-route rate limits for auth live inside the auth router (refresh/me are intentionally lighter)
app.use("/api/auth", authRouter);
app.use("/api/onboarding", onboardingRouter);
app.use("/api/roadmaps", roadmapRouter);
app.use("/api/jobs", jobsRouter);
app.use("/api/plans", plansRouter);
app.use("/api/logs", logsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/feedback", feedbackRouter);
app.use("/api/snippets", snippetsRouter);
app.use("/api/billing", billingRouter);
app.use("/api/code", codeRouter);
app.use("/api/push", pushRouter);
app.use("/api/resume", resumeRouter);
app.use("/api/account", accountRouter);
app.use("/api/admin", adminRouter);

// Serve the built React app (single-origin deploy). Docker copies client/dist to server/public.
const publicDir = path.join(__dirname, "..", "..", "public");
if (fs.existsSync(publicDir)) {
  // Code playground sandbox: the page is loaded in an iframe with sandbox="allow-scripts" (opaque origin).
  // It needs eval + blob workers to run user code, but gets NO network (connect-src 'none'), no forms, no base URI.
  app.get("/sandbox.html", (_req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self' 'unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    );
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });
  // A sandboxed frame has origin "null", so its module scripts need CORS + CORP on the (public) built assets.
  app.use("/assets", (_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });
  app.use(express.static(publicDir, { index: false, maxAge: "1h" }));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(publicDir, "index.html"));
  });
}

app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Malformed ids (e.g. /topics/abc) are "not found", not a server fault
  if (err?.code === "P2023" || err?.name === "PrismaClientValidationError") return res.status(404).json({ error: "Not found" });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  const requestId = (req as any).id;
  logger.error({ event: "unhandled_error", requestId, path: req.path, err: { message: err?.message, stack: err?.stack } }, "unhandled error");
  reportError(err, { requestId, path: req.path });
  res.status(500).json({ error: "Server error", requestId });
});

process.on("unhandledRejection", (reason) => {
  logger.error({ event: "unhandled_rejection", err: reason instanceof Error ? { message: reason.message, stack: reason.stack } : String(reason) }, "unhandled rejection");
  reportError(reason, { type: "unhandledRejection" });
});
process.on("uncaughtException", (err) => {
  logger.fatal({ event: "uncaught_exception", err: { message: err.message, stack: err.stack } }, "uncaught exception");
  reportError(err, { type: "uncaughtException" });
  setTimeout(() => process.exit(1), 200);
});

const port = Number(process.env.PORT) || 4000;
const server = app.listen(port, () => {
  logger.info(
    { event: "startup", port, env: process.env.NODE_ENV || "development", aiProvider: provider(), aiModel: modelName(), aiConfigured: aiConfigured(), adminIpAllowList: !!process.env.ADMIN_IP_ALLOWLIST, smtp: !!process.env.SMTP_URL },
    `API listening on http://localhost:${port}`,
  );
  // Jobs that were running when the server stopped can never finish
  prisma.job
    .updateMany({ where: { status: { in: ["queued", "running"] } }, data: { status: "failed", error: "The server restarted. Please try again." } })
    .catch(() => {});
  startRetention();
  startPushReminders();
});

function shutdown(signal: string) {
  logger.info({ event: "shutdown", signal }, "shutting down");
  server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
