import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { prisma } from "./prisma";
import { logger } from "./logger";

/**
 * Provider selection (server/.env):
 *   AI_PROVIDER=anthropic            (default)  uses ANTHROPIC_API_KEY (or AI_API_KEY)
 *   AI_PROVIDER=openai-compatible               uses AI_BASE_URL + AI_API_KEY, e.g.
 *       OpenAI    AI_BASE_URL=https://api.openai.com/v1
 *       DeepSeek  AI_BASE_URL=https://api.deepseek.com
 *       Ollama    AI_BASE_URL=http://localhost:11434/v1  (no key needed)
 *   AI_MODEL overrides the model name.
 */
export type Provider = "anthropic" | "openai-compatible";
export const provider = (): Provider => (process.env.AI_PROVIDER === "openai-compatible" ? "openai-compatible" : "anthropic");
export const modelName = () => process.env.AI_MODEL || (provider() === "anthropic" ? "claude-sonnet-5-5" : "gpt-4o-mini");

export class AiUnavailable extends Error {}

interface Opts { userId?: string; maxTokens?: number; kind?: string }
type Msg = { role: "user" | "assistant"; content: string };
interface ModelReply { text: string; inputTokens: number; outputTokens: number }

const TIMEOUT_MS = 90_000;
const JSON_SUFFIX = "\nReply with ONLY compact valid JSON. No markdown, no commentary.";

export function aiConfigured(): boolean {
  if (provider() === "anthropic") return !!(process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY);
  return !!process.env.AI_BASE_URL;
}

async function callAnthropic(system: string, messages: Msg[], maxTokens: number): Promise<ModelReply> {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY;
  if (!apiKey) throw new AiUnavailable("ANTHROPIC_API_KEY not set");
  const client = new Anthropic({ apiKey });
  const msg = await client.messages.create({
    model: modelName(),
    max_tokens: maxTokens,
    system: [{ type: "text", text: system + JSON_SUFFIX, cache_control: { type: "ephemeral" } }],
    messages,
  });
  return {
    text: msg.content.map((b: any) => (b.type === "text" ? b.text : "")).join(""),
    inputTokens: msg.usage?.input_tokens ?? 0,
    outputTokens: msg.usage?.output_tokens ?? 0,
  };
}

/** Works with any service that speaks the OpenAI chat-completions format. Uses plain fetch, no extra dependency. */
export async function callOpenAiCompatible(system: string, messages: Msg[], maxTokens: number, fetchImpl: typeof fetch = fetch): Promise<ModelReply> {
  const base = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  if (!base) throw new AiUnavailable("AI_BASE_URL not set");
  const key = process.env.AI_API_KEY;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(base);
  if (!key && !local) throw new AiUnavailable("AI_API_KEY not set");

  const send = async (withJsonMode: boolean) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      return await fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model: modelName(),
          max_tokens: maxTokens,
          temperature: 0.3,
          messages: [{ role: "system", content: system + JSON_SUFFIX }, ...messages],
          ...(withJsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await send(true);
  if (res.status === 400) {
    // some servers do not support response_format; retry once without it
    const body = await res.clone().text().catch(() => "");
    if (/response_format|json_object|json mode/i.test(body)) res = await send(false);
  }
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`AI provider returned ${res.status}: ${body}`);
  }
  const data: any = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("AI provider returned no text");
  return { text, inputTokens: data?.usage?.prompt_tokens ?? 0, outputTokens: data?.usage?.completion_tokens ?? 0 };
}

const callModel = (system: string, messages: Msg[], maxTokens: number) =>
  provider() === "anthropic" ? callAnthropic(system, messages, maxTokens) : callOpenAiCompatible(system, messages, maxTokens);

async function recordTokens(userId: string | undefined, tokens: number) {
  if (!userId || !tokens) return;
  const date = new Date().toISOString().slice(0, 10);
  await prisma.aiUsage
    .upsert({ where: { userId_date: { userId, date } }, update: { tokens: { increment: tokens } }, create: { userId, date, count: 0, tokens } })
    .catch(() => {});
}

/** Pulls the first JSON object out of a model reply, tolerating code fences and surrounding text. */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("No JSON object in reply");
  return JSON.parse(text.slice(start, end + 1));
}

/**
 * Calls the configured model and returns JSON validated against `schema`. Server-side only.
 * Token savers: small max_tokens per task, cached system prompt (Anthropic), retrieved context instead of long prompts,
 * and a single retry that sends only the validation error. Every call is logged (no prompt text, no personal data).
 */
export async function generateJson<T>(system: string, prompt: string, schema: z.ZodType<T>, opts: Opts = {}): Promise<T> {
  if (!aiConfigured()) throw new AiUnavailable("AI provider is not configured");
  const messages: Msg[] = [{ role: "user", content: prompt }];
  const started = Date.now();
  let inTok = 0, outTok = 0, attempts = 0;
  let lastErr: unknown;
  const log = (ok: boolean, extra: object = {}) =>
    logger[ok ? "info" : "warn"](
      { event: "ai_call", kind: opts.kind ?? "other", provider: provider(), model: modelName(), userId: opts.userId, ok, attempts: Math.min(attempts, 2), ms: Date.now() - started, inputTokens: inTok, outputTokens: outTok, ...extra },
      ok ? "ai_call ok" : "ai_call failed",
    );

  for (attempts = 1; attempts <= 2; attempts++) {
    let reply: ModelReply;
    try {
      reply = await callModel(system, messages, opts.maxTokens ?? 3000);
    } catch (e) {
      lastErr = e;
      break; // API/network errors: don't spend more tokens retrying here
    }
    inTok += reply.inputTokens; outTok += reply.outputTokens;
    try {
      const out = schema.parse(extractJson(reply.text));
      await recordTokens(opts.userId, inTok + outTok);
      log(true);
      return out;
    } catch (parseErr) {
      lastErr = parseErr;
      messages.push({ role: "assistant", content: reply.text.slice(0, 500) });
      messages.push({ role: "user", content: "That JSON was invalid for the required shape. Resend only the corrected JSON." });
    }
  }
  await recordTokens(opts.userId, inTok + outTok);
  log(false, { error: lastErr instanceof Error ? lastErr.message.slice(0, 200) : String(lastErr).slice(0, 200) });
  throw lastErr;
}

/**
 * Streams plain-text AI output chunk by chunk using Anthropic or OpenAI-compatible SSE.
 */
export async function streamText(
  system: string,
  prompt: string,
  onChunk: (delta: string) => void,
  opts: Opts = {},
): Promise<string> {
  if (!aiConfigured()) throw new AiUnavailable("AI provider is not configured");
  const maxTokens = opts.maxTokens ?? 1200;
  let full = "";
  let inTok = 0;
  let outTok = 0;

  if (provider() === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY;
    if (!apiKey) throw new AiUnavailable("ANTHROPIC_API_KEY not set");
    const client = new Anthropic({ apiKey });
    const stream = client.messages.stream({
      model: modelName(),
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: prompt }],
    });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        full += event.delta.text;
        onChunk(event.delta.text);
      }
    }
    const finalMsg = await stream.finalMessage();
    inTok = finalMsg.usage?.input_tokens ?? 0;
    outTok = finalMsg.usage?.output_tokens ?? 0;
  } else {
    const base = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
    if (!base) throw new AiUnavailable("AI_BASE_URL not set");
    const key = process.env.AI_API_KEY;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model: modelName(),
          max_tokens: maxTokens,
          temperature: 0.4,
          stream: true,
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`AI provider returned ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        for (const line of buf.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            const j = JSON.parse(payload);
            const delta = j?.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta) {
              full += delta;
              onChunk(delta);
            }
          } catch { /* ignore partial SSE line */ }
        }
        const lastNl = buf.lastIndexOf("\n");
        buf = lastNl >= 0 ? buf.slice(lastNl + 1) : buf;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  await recordTokens(opts.userId, inTok + outTok);
  return full;
}
