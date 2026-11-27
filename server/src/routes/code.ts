import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../lib/auth";
import { logger } from "../lib/logger";

export const codeRouter = Router();
codeRouter.use(requireAuth);

codeRouter.get("/status", (_req, res) => {
  res.json({ runnerConfigured: !!process.env.CODE_RUNNER_URL });
});

const runLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });

const runInput = z.object({
  lang: z.enum(["python", "sql"]),
  code: z.string().min(1).max(20_000),
});

/**
 * Proxies Python / SQL execution to an isolated container-based runner service (Piston-compatible).
 * Never executes user code on this API server.
 */
codeRouter.post("/run", runLimiter, async (req, res) => {
  const p = runInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid code payload" });

  const runnerUrl = (process.env.CODE_RUNNER_URL || "").replace(/\/+$/, "");
  if (!runnerUrl) {
    return res.status(503).json({
      error: "Isolated backend runner (CODE_RUNNER_URL, e.g. Piston or Judge0) is not configured on this server.",
    });
  }

  const language = p.data.lang === "sql" ? "sqlite3" : "python";
  const version = "*";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetch(`${runnerUrl}/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language,
        version,
        files: [{ content: p.data.code }],
        run_timeout: 5000,
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const msg = await r.text().catch(() => "");
      return res.status(502).json({ error: `Runner returned ${r.status}: ${msg.slice(0, 200)}` });
    }
    const data: any = await r.json();
    const run = data?.run ?? {};
    res.json({
      stdout: String(run.stdout ?? ""),
      stderr: String(run.stderr ?? ""),
      code: typeof run.code === "number" ? run.code : 0,
    });
  } catch (e: any) {
    logger.warn({ event: "code_runner_error", err: e?.message }, "isolated runner request failed");
    res.status(502).json({ error: "Isolated runner timed out or could not be reached." });
  } finally {
    clearTimeout(timer);
  }
});
