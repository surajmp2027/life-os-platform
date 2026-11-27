import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { knowledge } from "../src/data/knowledge";
import { moreKnowledge } from "../src/data/more-knowledge";

const allKnowledge = [...knowledge, ...moreKnowledge];
import { ensureAdmin } from "../src/lib/admin";

const prisma = new PrismaClient();

const tracks = [
  ["full-stack", "Full Stack Development"],
  ["data-engineering", "Data Engineering"],
  ["data-science", "Data Science & Analytics"],
  ["devops-cloud", "DevOps & Cloud"],
  ["qa-testing", "QA & Test Automation"],
  ["ai-ml", "AI / Machine Learning"],
  ["mobile", "Mobile App Development"],
  ["cybersecurity", "Cybersecurity"],
  ["ui-ux-design", "UI/UX Design"],
  ["exam-prep", "Competitive Exam Prep"],
];

async function main() {
  for (const [slug, name] of tracks) {
    await prisma.track.upsert({ where: { slug }, update: { name }, create: { slug, name } });
  }
  // Re-seed the RAG knowledge base (curated content is the source of truth)
  await prisma.knowledgeChunk.deleteMany();
  await prisma.knowledgeChunk.createMany({
    data: allKnowledge.map((k) => ({ kind: k.kind, track: k.track ?? null, tags: k.tags, title: k.title, text: k.text })),
  });
  console.log(`Seeded ${tracks.length} tracks and ${allKnowledge.length} knowledge chunks`);

  // Default platform admin from env. Created only if missing; an existing admin and its authenticator are left untouched.
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (username && password) {
    const email = process.env.ADMIN_EMAIL || `${username}@lifeos.local`;
    const r = await ensureAdmin(prisma, { username, email, password, resetMfa: false, createOnly: true });
    console.log(`Admin ${username}: ${r}`);
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
