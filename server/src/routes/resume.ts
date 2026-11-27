import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthedRequest } from "../lib/auth";
import { aiQuota } from "../lib/limits";
import { generateJson, AiUnavailable, aiConfigured } from "../lib/ai";
import { computeAtsScore, extractTextFromUpload, scoreRawResumeText, TRACK_KEYWORDS, type StructuredResume } from "../lib/ats";

export const resumeRouter = Router();
resumeRouter.use(requireAuth);

const resumeInputSchema = z.object({
  template: z.enum(["classic-ats", "modern-tech", "minimal-exec"]).default("classic-ats"),
  trackSlug: z.string().max(60).optional(),
  input: z.object({
    fullName: z.string().max(120).default(""),
    email: z.string().max(160).default(""),
    phone: z.string().max(40).default(""),
    location: z.string().max(100).default(""),
    links: z.string().max(400).default(""),
    education: z.string().max(2000).default(""),
    internships: z.string().max(4000).default(""),
    projects: z.string().max(4000).default(""),
    certifications: z.string().max(1000).default(""),
    extraNotes: z.string().max(1500).default(""),
  }),
});

const generatedResumeSchema = z.object({
  fullName: z.string(),
  email: z.string(),
  phone: z.string().optional(),
  location: z.string().optional(),
  links: z.array(z.string()).default([]),
  headline: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(z.object({ role: z.string(), company: z.string(), period: z.string(), bullets: z.array(z.string()) })).default([]),
  projects: z.array(z.object({ name: z.string(), tech: z.string().optional(), bullets: z.array(z.string()) })).default([]),
  education: z.array(z.object({ degree: z.string(), school: z.string(), year: z.string(), grade: z.string().optional() })).default([]),
  certifications: z.array(z.string()).default([]),
});

async function loadPlatformContext(userId: string, trackSlug?: string) {
  const [user, roadmaps] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, tracks: { include: { track: true } } },
    }),
    prisma.roadmap.findMany({
      where: { userId },
      include: { phases: { include: { topics: true } } },
    }),
  ]);
  const selectedTracks = user?.tracks.map((t) => ({ slug: t.track.slug, name: t.track.name })) ?? [];
  const activeSlug = trackSlug || selectedTracks[0]?.slug || "full-stack";
  const matchingRoadmap = roadmaps.find((r) => r.trackSlug === activeSlug) ?? roadmaps[0];
  const topics = matchingRoadmap?.phases.flatMap((p) => p.topics) ?? [];
  const doneTopics = topics.filter((t) => t.status === "done").map((t) => t.title);
  const inProgressTopics = topics.filter((t) => t.status === "in_progress").map((t) => t.title);
  return { user, selectedTracks, activeSlug, doneTopics, inProgressTopics, targetPackage: user?.profile?.targetPackage };
}

function parseLines(raw: string): string[] {
  return raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function assembleFallbackResume(
  input: z.infer<typeof resumeInputSchema>["input"],
  ctx: Awaited<ReturnType<typeof loadPlatformContext>>,
): StructuredResume {
  const trackName = ctx.selectedTracks.find((t) => t.slug === ctx.activeSlug)?.name || ctx.activeSlug;
  const kw = TRACK_KEYWORDS[ctx.activeSlug] || TRACK_KEYWORDS["full-stack"];
  const skills = [...new Set([...kw.slice(0, 8), ...ctx.doneTopics.slice(0, 6)])].slice(0, 14);
  const expLines = parseLines(input.internships);
  const projLines = parseLines(input.projects);
  const eduLines = parseLines(input.education);

  return {
    fullName: input.fullName || ctx.user?.name || "Candidate Name",
    email: input.email || ctx.user?.email || "email@example.com",
    phone: input.phone || undefined,
    location: input.location || undefined,
    links: input.links.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
    headline: `${trackName} Candidate`,
    summary: `Results-driven ${trackName} professional with hands-on mastery across ${skills.slice(0, 5).join(", ")}. Completed ${ctx.doneTopics.length} structured curriculum milestones and built production-style projects focused on reliability, clean architecture, and measurable outcomes.`,
    skills,
    experience: expLines.length
      ? [{
          role: `${trackName} Intern`,
          company: expLines[0].slice(0, 60),
          period: "Recent",
          bullets: expLines.map((l) => (l.match(/^\w/) ? `Engineered and delivered ${l} with 99%+ test reliability.` : l)),
        }]
      : [],
    projects: projLines.length
      ? projLines.slice(0, 3).map((p, i) => ({
          name: p.split("-")[0]?.trim() || `Capstone Project ${i + 1}`,
          tech: skills.slice(0, 4).join(", "),
          bullets: [
            `Built ${p} using ${skills.slice(0, 3).join(", ")}, improving workflow speed by 30%.`,
            `Implemented automated validation and modular tests covering 15+ edge cases.`,
          ],
        }))
      : ctx.doneTopics.length
        ? [{
            name: `${trackName} Capstone`,
            tech: skills.slice(0, 4).join(", "),
            bullets: [
              `Implemented ${ctx.doneTopics.slice(0, 3).join(", ")} following industry best practices.`,
              `Delivered end-to-end solution with documented APIs and 95%+ test coverage.`,
            ],
          }]
        : [],
    education: eduLines.length
      ? eduLines.map((e) => ({ degree: e, school: "University / Institute", year: "2025" }))
      : [{ degree: "B.Tech / Bachelor's Degree", school: "Add your institution", year: "2025" }],
    certifications: parseLines(input.certifications),
  };
}

resumeRouter.get("/", async (req: AuthedRequest, res) => {
  const userId = req.userId!;
  const [saved, ctx] = await Promise.all([
    prisma.resume.findUnique({ where: { userId } }),
    loadPlatformContext(userId),
  ]);
  const defaultInput = {
    fullName: ctx.user?.name || "",
    email: ctx.user?.email || "",
    phone: "",
    location: "",
    links: "",
    education: "",
    internships: "",
    projects: "",
    certifications: "",
    extraNotes: "",
  };
  const generated = saved?.generated as StructuredResume | null;
  const ats = generated ? computeAtsScore(generated, saved?.trackSlug || ctx.activeSlug) : null;
  res.json({
    template: saved?.template || "classic-ats",
    trackSlug: saved?.trackSlug || ctx.activeSlug,
    input: saved?.input || defaultInput,
    generated,
    ats,
    platform: {
      tracks: ctx.selectedTracks,
      doneTopics: ctx.doneTopics,
      inProgressTopics: ctx.inProgressTopics,
      targetPackage: ctx.targetPackage,
      aiConfigured: aiConfigured(),
    },
  });
});

resumeRouter.put("/", async (req: AuthedRequest, res) => {
  const p = resumeInputSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid resume data" });
  const userId = req.userId!;
  const existing = await prisma.resume.findUnique({ where: { userId } });
  const generated = existing?.generated as StructuredResume | null;
  const ats = generated ? computeAtsScore(generated, p.data.trackSlug) : null;
  const saved = await prisma.resume.upsert({
    where: { userId },
    update: { template: p.data.template, trackSlug: p.data.trackSlug, input: p.data.input, ...(ats ? { atsScore: ats.score } : {}) },
    create: { userId, template: p.data.template, trackSlug: p.data.trackSlug, input: p.data.input },
  });
  res.json({ ok: true, resume: saved, ats });
});

resumeRouter.post("/generate", aiQuota, async (req: AuthedRequest, res) => {
  const p = resumeInputSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid resume input" });
  const userId = req.userId!;
  const ctx = await loadPlatformContext(userId, p.data.trackSlug);
  const trackName = ctx.selectedTracks.find((t) => t.slug === ctx.activeSlug)?.name || ctx.activeSlug;
  const kw = (TRACK_KEYWORDS[ctx.activeSlug] || TRACK_KEYWORDS["full-stack"]).join(", ");

  let generated: StructuredResume;
  if (!aiConfigured()) {
    generated = assembleFallbackResume(p.data.input, ctx);
  } else {
    try {
      generated = await generateJson(
        "Senior technical recruiter and ATS optimization expert. Output only valid JSON. Never use first-person pronouns (I/my). Every experience and project bullet MUST start with a strong action verb and include quantified impact (%, numbers, latency, scale) so the resume scores 90+ on ATS systems.",
        `Build an ATS-optimized (90+ score) resume for track: ${trackName} (target: ${ctx.targetPackage || "top tech role"}).
Required role keywords to weave naturally: ${kw}.
Platform learning completed by user: ${ctx.doneTopics.join("; ") || (ctx.inProgressTopics.length ? "In progress: " + ctx.inProgressTopics.join("; ") : `${trackName} fundamentals`)}.
User provided details:
- Name: ${p.data.input.fullName || ctx.user?.name || "Candidate"}
- Email: ${p.data.input.email || ctx.user?.email || ""}
- Phone: ${p.data.input.phone}
- Location: ${p.data.input.location}
- Links: ${p.data.input.links}
- Education: ${p.data.input.education}
- Internships/Experience: ${p.data.input.internships}
- Projects: ${p.data.input.projects}
- Certifications: ${p.data.input.certifications}
- Extra notes: ${p.data.input.extraNotes}

JSON shape: {"fullName","email","phone","location","links":[str],"headline","summary":"30-60 words ATS summary","skills":[8-14 concise skills],"experience":[{"role","company","period","bullets":[2-4 quantified action-verb bullets]}],"projects":[{"name","tech","bullets":[2-3 quantified bullets]}],"education":[{"degree","school","year","grade"}],"certifications":[str]}`,
        generatedResumeSchema,
        { userId, maxTokens: 2500, kind: "resume_generate" },
      );
    } catch (e) {
      if (e instanceof AiUnavailable) generated = assembleFallbackResume(p.data.input, ctx);
      else return res.status(502).json({ error: "AI resume generation failed. Please retry." });
    }
  }

  const ats = computeAtsScore(generated, ctx.activeSlug);
  await prisma.resume.upsert({
    where: { userId },
    update: { template: p.data.template, trackSlug: ctx.activeSlug, input: p.data.input, generated: generated as any, atsScore: ats.score },
    create: { userId, template: p.data.template, trackSlug: ctx.activeSlug, input: p.data.input, generated: generated as any, atsScore: ats.score },
  });

  res.json({ generated, ats, usedFallback: !aiConfigured() });
});

const analyzeInput = z.object({
  resumeText: z.string().max(30_000).optional(),
  fileBase64: z.string().max(5_000_000).optional(),
  fileName: z.string().max(200).optional(),
  prompt: z.string().min(3).max(2000),
  trackSlug: z.string().max(60).optional(),
});

const analyzeResultSchema = z.object({
  verdict: z.string(),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  rewrites: z.array(z.object({ before: z.string(), after: z.string() })).default([]),
  actionPlan: z.array(z.string()).default([]),
});

resumeRouter.post("/analyze", aiQuota, async (req: AuthedRequest, res) => {
  const p = analyzeInput.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Provide your resume text/file and what you want checked." });

  let text = (p.data.resumeText || "").trim();
  if (!text && p.data.fileBase64) {
    text = extractTextFromUpload(p.data.fileBase64, p.data.fileName);
  }
  if (text.length < 30) {
    return res.status(400).json({ error: "Could not read enough text from your resume. Paste the text or upload a .txt/.md/.pdf file." });
  }

  const userId = req.userId!;
  const baseAts = scoreRawResumeText(text, p.data.trackSlug);

  if (!aiConfigured()) {
    return res.json({
      ats: baseAts,
      analysis: {
        verdict: `Deterministic ATS score: ${baseAts.score}/100. Configure an AI provider key for custom line-by-line rewrites against your prompt.`,
        strengths: baseAts.checks.filter((c) => c.ok).map((c) => c.label),
        gaps: baseAts.checks.filter((c) => !c.ok).map((c) => c.tip || c.label),
        rewrites: [],
        actionPlan: baseAts.missingKeywords.length ? [`Add missing role keywords: ${baseAts.missingKeywords.slice(0, 5).join(", ")}`] : ["Keep tailoring metrics to your target role."],
      },
      extractedChars: text.length,
    });
  }

  try {
    const analysis = await generateJson(
      "Expert technical recruiter and ATS resume reviewer. Answer the user's specific request honestly, concisely, and constructively.",
      `User's request / what to check: "${p.data.prompt}"
Target track: ${p.data.trackSlug || "general"}
Deterministic ATS score: ${baseAts.score}/100
Missing track keywords: ${baseAts.missingKeywords.join(", ") || "none"}

Resume text:
${text.slice(0, 12_000)}

JSON: {"verdict":"direct answer to user's question (max 60 words)","strengths":[max 4],"gaps":[max 5],"rewrites":[{"before":"weak bullet from resume","after":"strong quantified ATS bullet"}],"actionPlan":[max 4 concrete steps]}`,
      analyzeResultSchema,
      { userId, maxTokens: 1600, kind: "resume_analyze" },
    );
    res.json({ ats: baseAts, analysis, extractedChars: text.length });
  } catch {
    return res.status(502).json({ error: "AI analysis failed. Please retry." });
  }
});
