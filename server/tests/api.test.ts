import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import http from "http";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: any) =>
        where?.id === "507f1f77bcf86cd799439011"
          ? { id: "507f1f77bcf86cd799439011", role: "user", disabled: false }
          : null,
      ),
    },
  },
}));
import { authRouter } from "../src/routes/auth";
import { roadmapRouter } from "../src/routes/roadmap";
import { snippetsRouter } from "../src/routes/snippets";
import { billingRouter } from "../src/routes/billing";
import { codeRouter } from "../src/routes/code";
import { adminRouter } from "../src/routes/admin";
import { limitForPlan, DAILY_AI_LIMIT, PRO_AI_LIMIT } from "../src/lib/limits";
import { reportError } from "../src/lib/sentry";
import { signToken } from "../src/lib/auth";

let server: http.Server;
let baseUrl = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRouter);
  app.use("/api/roadmaps", roadmapRouter);
  app.use("/api/snippets", snippetsRouter);
  app.use("/api/billing", billingRouter);
  app.use("/api/code", codeRouter);
  app.use("/api/admin", adminRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("API security & isolation", () => {
  it("rejects unauthenticated access to protected routes", async () => {
    for (const path of ["/api/roadmaps", "/api/snippets", "/api/billing/plan", "/api/admin/stats"]) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status).toBe(401);
    }
  });

  it("rejects non-MFA user tokens on admin routes", async () => {
    const userTok = signToken("507f1f77bcf86cd799439011");
    const res = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${userTok}` },
    });
    expect(res.status).toBe(403);
  });

  it("requires privacy consent on registration", async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "password123" }),
    });
    expect(res.status).toBe(400);
    const body: any = await res.json();
    expect(body.error).toMatch(/privacy policy/i);
  });

  it("blocks refresh without X-Requested-With header", async () => {
    const res = await fetch(`${baseUrl}/api/auth/refresh`, { method: "POST" });
    expect(res.status).toBe(403);
  });

  it("returns 503 for Python/SQL runner when CODE_RUNNER_URL is unset", async () => {
    const tok = signToken("507f1f77bcf86cd799439011");
    const res = await fetch(`${baseUrl}/api/code/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ lang: "python", code: "print(1)" }),
    });
    expect(res.status).toBe(503);
  });
});

describe("Plan limits & Sentry helper", () => {
  it("ties daily AI limit to free vs pro plan", () => {
    expect(limitForPlan("free", null)).toBe(DAILY_AI_LIMIT);
    expect(limitForPlan("pro", new Date(Date.now() + 86400_000))).toBe(PRO_AI_LIMIT);
    expect(limitForPlan("pro", new Date(Date.now() - 86400_000))).toBe(DAILY_AI_LIMIT);
  });

  it("reportError is a safe no-op without SENTRY_DSN", () => {
    expect(() => reportError(new Error("test error"), { route: "/test" })).not.toThrow();
  });
});
