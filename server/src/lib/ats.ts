import zlib from "zlib";

export interface AtsCheck {
  label: string;
  ok: boolean;
  tip?: string;
}

export interface AtsReport {
  score: number;
  checks: AtsCheck[];
  matchedKeywords: string[];
  missingKeywords: string[];
}

export const TRACK_KEYWORDS: Record<string, string[]> = {
  "full-stack": ["TypeScript", "React", "Node.js", "REST", "SQL", "MongoDB", "Docker", "Git", "Testing", "CI/CD"],
  "data-engineering": ["Python", "SQL", "Spark", "Airflow", "ETL", "Kafka", "BigQuery", "Data Warehouse", "Docker", "dbt"],
  "data-science": ["Python", "SQL", "Pandas", "Machine Learning", "Statistics", "Scikit-Learn", "Visualization", "A/B Testing"],
  "devops-cloud": ["Linux", "Docker", "Kubernetes", "Terraform", "CI/CD", "AWS", "Prometheus", "Grafana", "Networking"],
  "qa-testing": ["Playwright", "Selenium", "API Testing", "Postman", "CI/CD", "Test Plan", "SQL", "Automation", "Bug Tracking"],
  "ai-ml": ["Python", "PyTorch", "Machine Learning", "LLM", "RAG", "Embeddings", "FastAPI", "Evaluation", "NLP"],
  mobile: ["React Native", "Flutter", "TypeScript", "REST", "Offline Storage", "State Management", "Testing", "CI/CD"],
  cybersecurity: ["OWASP", "Networking", "Linux", "IAM", "Vulnerability", "SIEM", "Cryptography", "Incident Response"],
  "ui-ux-design": ["Figma", "Wireframing", "Prototyping", "Usability Testing", "Design System", "Accessibility", "User Research"],
  "exam-prep": ["Quantitative Aptitude", "Data Interpretation", "Analytical Reasoning", "Time Management", "Research"],
};

const ACTION_VERBS = [
  "built", "designed", "implemented", "developed", "engineered", "led", "automated",
  "optimized", "reduced", "improved", "deployed", "architected", "delivered", "created",
  "migrated", "tested", "analyzed", "streamlined", "launched", "scaled",
];

export interface StructuredResume {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  links?: string[];
  headline?: string;
  summary: string;
  skills: string[];
  experience: { role: string; company: string; period: string; bullets: string[] }[];
  projects: { name: string; tech?: string; bullets: string[] }[];
  education: { degree: string; school: string; year: string; grade?: string }[];
  certifications?: string[];
}

export function computeAtsScore(resume: StructuredResume, trackSlug?: string | null): AtsReport {
  const checks: AtsCheck[] = [];
  let score = 0;

  const hasContact = !!(resume.fullName?.trim() && resume.email?.includes("@") && (resume.phone?.trim() || resume.location?.trim()));
  checks.push({ label: "Complete contact details (name, email, phone/location)", ok: hasContact, tip: "Add phone and city alongside email." });
  if (hasContact) score += 15;

  const summaryWords = (resume.summary || "").trim().split(/\s+/).filter(Boolean).length;
  const noFirstPerson = !/\b(I|me|my|myself)\b/i.test(resume.summary || "");
  const goodSummary = summaryWords >= 20 && summaryWords <= 85 && noFirstPerson;
  checks.push({ label: "Concise ATS summary (20–85 words, no first-person pronouns)", ok: goodSummary, tip: "Keep summary 20–85 words without 'I' or 'my'." });
  if (goodSummary) score += 15;

  const skillCount = (resume.skills || []).filter((s) => s.trim()).length;
  const goodSkills = skillCount >= 6;
  checks.push({ label: "At least 6 relevant technical/core skills listed", ok: goodSkills, tip: "List at least 6 scannable skills." });
  if (goodSkills) score += 15;

  const allBullets = [
    ...(resume.experience || []).flatMap((e) => e.bullets || []),
    ...(resume.projects || []).flatMap((p) => p.bullets || []),
  ];
  const fullText = [
    resume.headline || "",
    resume.summary || "",
    ...(resume.skills || []),
    ...allBullets,
  ].join(" ").toLowerCase();

  const verbHits = allBullets.filter((b) => ACTION_VERBS.some((v) => b.trim().toLowerCase().startsWith(v) || fullText.includes(v))).length;
  const goodVerbs = allBullets.length >= 3 && verbHits >= Math.min(3, allBullets.length);
  checks.push({ label: "Strong action verbs in experience/project bullets", ok: goodVerbs, tip: "Start bullets with Built, Designed, Optimized, Deployed, etc." });
  if (goodVerbs) score += 15;

  const metricHits = allBullets.filter((b) => /(\d+%|\d+x|\$\d+|\d+\+|\b\d+\s*(ms|s|users|req|gb|hrs|hours|days|tests)\b)/i.test(b)).length;
  const goodMetrics = metricHits >= 2;
  checks.push({ label: "Quantified impact (at least 2 bullets with numbers or %)", ok: goodMetrics, tip: "Add measurable outcomes like 'reduced latency by 35%' or '15+ endpoints'." });
  if (goodMetrics) score += 15;

  const hasEdu = (resume.education || []).some((e) => e.degree?.trim() && e.school?.trim());
  checks.push({ label: "Education section included", ok: hasEdu, tip: "Add your degree, institution, and graduation year." });
  if (hasEdu) score += 10;

  const kwPool = TRACK_KEYWORDS[trackSlug || "full-stack"] || TRACK_KEYWORDS["full-stack"];
  const matchedKeywords = kwPool.filter((k) => fullText.includes(k.toLowerCase()));
  const missingKeywords = kwPool.filter((k) => !fullText.includes(k.toLowerCase()));
  const kwRatio = kwPool.length ? matchedKeywords.length / kwPool.length : 1;
  const goodKw = kwRatio >= 0.4;
  checks.push({ label: `Role keyword coverage (${matchedKeywords.length}/${kwPool.length} core terms)`, ok: goodKw, tip: `Include missing role keywords: ${missingKeywords.slice(0, 4).join(", ")}` });
  score += Math.min(15, Math.round(kwRatio * 20));

  return { score: Math.min(100, score), checks, matchedKeywords, missingKeywords };
}

export function scoreRawResumeText(text: string, trackSlug?: string | null): AtsReport {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hasEmail = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text);
  const hasPhone = /(\+?\d[\d\s-]{7,}\d)/.test(text);
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const hasSections = /(experience|internship|project)/i.test(text) && /education/i.test(text) && /skill/i.test(text);
  const metricMatches = text.match(/(\d+%|\d+x|\b\d+\+\b)/g) ?? [];
  const verbHits = ACTION_VERBS.filter((v) => new RegExp(`\\b${v}\\b`, "i").test(text)).length;

  const kwPool = TRACK_KEYWORDS[trackSlug || "full-stack"] || TRACK_KEYWORDS["full-stack"];
  const lower = text.toLowerCase();
  const matchedKeywords = kwPool.filter((k) => lower.includes(k.toLowerCase()));
  const missingKeywords = kwPool.filter((k) => !lower.includes(k.toLowerCase()));

  let score = 0;
  const checks: AtsCheck[] = [
    { label: "Contact info (email & phone)", ok: hasEmail && hasPhone, tip: "Include a clear email and phone number at the top." },
    { label: "Standard ATS sections (Skills, Experience/Projects, Education)", ok: hasSections, tip: "Use standard headings: Summary, Skills, Experience, Projects, Education." },
    { label: "Appropriate length (250–900 words)", ok: wordCount >= 180 && wordCount <= 1000, tip: `Current length is ${wordCount} words; aim for 300–750 words.` },
    { label: "Strong action verbs used", ok: verbHits >= 4, tip: "Start bullets with action verbs (Built, Automated, Optimized, Led)." },
    { label: "Quantified achievements (numbers / %)", ok: metricMatches.length >= 2, tip: "Add measurable numbers or % impact to at least 2–3 bullets." },
    { label: `Role keyword match (${matchedKeywords.length}/${kwPool.length})`, ok: matchedKeywords.length >= 4, tip: `Add relevant keywords: ${missingKeywords.slice(0, 4).join(", ")}` },
  ];

  if (hasEmail && hasPhone) score += 15;
  if (hasSections) score += 20;
  if (wordCount >= 180 && wordCount <= 1000) score += 15;
  if (verbHits >= 4) score += 15;
  if (metricMatches.length >= 2) score += 15;
  score += Math.min(20, Math.round((matchedKeywords.length / Math.max(1, kwPool.length)) * 25));

  return { score: Math.min(100, Math.max(10, score)), checks, matchedKeywords, missingKeywords };
}

/** Extracts readable ASCII/UTF-8 text from plain text or basic PDF buffers without external dependencies. */
export function extractTextFromUpload(base64: string, filename = ""): string {
  const buf = Buffer.from(base64, "base64");
  if (!filename.toLowerCase().endsWith(".pdf") && !buf.subarray(0, 4).toString("utf8").startsWith("%PDF")) {
    return buf.toString("utf8").slice(0, 30_000);
  }
  const raw = buf.toString("latin1");
  const chunks: string[] = [];
  const streamRe = /stream\r?\n([\s\S]*?)endstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw)) !== null) {
    let content = m[1];
    try {
      content = zlib.inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    } catch { /* stream may be uncompressed */ }
    const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([^\]]+)\]\s*TJ/g;
    let t: RegExpExecArray | null;
    while ((t = tjRe.exec(content)) !== null) {
      const piece = (t[1] || t[2] || "").replace(/\\\(/g, "(").replace(/\\\)/g, ")").replace(/\\n/g, "\n");
      const cleaned = piece.replace(/[^\x20-\x7E\n]/g, " ").trim();
      if (cleaned) chunks.push(cleaned);
    }
  }
  const extracted = chunks.join(" ").replace(/\s+/g, " ").trim();
  if (extracted.length >= 40) return extracted.slice(0, 30_000);
  return buf.toString("utf8").replace(/[^\x20-\x7E\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30_000);
}
