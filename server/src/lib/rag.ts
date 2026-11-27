import { prisma } from "./prisma";

export interface Chunk { id: string; kind: string; track: string | null; tags: string[]; title: string; text: string }

const STOP = new Set("a an the and or of to in for on with is are be as at by it this that from your you i my me we our can should will".split(" "));

export function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9+#.\s]/g, " ").split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, "")).filter((t) => t.length > 1 && !STOP.has(t));
}

/** Okapi BM25 over a small in-memory corpus. No embeddings API needed, so retrieval costs zero tokens. */
export function bm25Rank(query: string, docs: Chunk[], k1 = 1.4, b = 0.75): { doc: Chunk; score: number }[] {
  const q = tokenize(query);
  if (!q.length || !docs.length) return [];
  const toks = docs.map((d) => tokenize(`${d.title} ${d.title} ${d.tags.join(" ")} ${d.text}`));
  const avg = toks.reduce((s, t) => s + t.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  return docs.map((doc, i) => {
    const tf = new Map<string, number>();
    for (const w of toks[i]) tf.set(w, (tf.get(w) ?? 0) + 1);
    let score = 0;
    for (const w of new Set(q)) {
      const f = tf.get(w); if (!f) continue;
      const n = df.get(w) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * toks[i].length) / avg)));
    }
    return { doc, score };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
}

let cache: { at: number; chunks: Chunk[] } | null = null;
async function allChunks(): Promise<Chunk[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.chunks;
  const chunks = (await prisma.knowledgeChunk.findMany()) as Chunk[];
  cache = { at: Date.now(), chunks };
  return chunks;
}
export const clearKnowledgeCache = () => { cache = null; };

/** Returns the top-k relevant chunks as a compact context block, capped by characters to bound token use. */
export async function retrieve(query: string, opts: { kind?: string; track?: string; k?: number; maxChars?: number } = {}): Promise<string> {
  const { kind, track, k = 3, maxChars = 1800 } = opts;
  let pool = await allChunks();
  if (kind) pool = pool.filter((c) => c.kind === kind);
  if (track) pool = pool.filter((c) => !c.track || c.track === track);
  const ranked = bm25Rank(query, pool).slice(0, k);
  let out = "", used = 0;
  for (const { doc } of ranked) {
    const piece = `[${doc.title}] ${doc.text}\n`;
    if (used + piece.length > maxChars) break;
    out += piece; used += piece.length;
  }
  return out.trim();
}
