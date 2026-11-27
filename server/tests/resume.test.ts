import { describe, it, expect } from "vitest";
import { computeAtsScore, extractTextFromUpload, scoreRawResumeText } from "../src/lib/ats";

describe("ATS Resume Scorer", () => {
  it("scores 90+ for a complete, quantified, track-aligned resume", () => {
    const report = computeAtsScore(
      {
        fullName: "Suraj M",
        email: "suraj@example.com",
        phone: "+91 9876543210",
        location: "Bengaluru",
        headline: "Full Stack Engineer",
        summary:
          "Results-driven Full Stack Engineer experienced in TypeScript, React, Node.js, SQL, MongoDB, and Docker. Delivered scalable web applications with automated CI/CD pipelines and strong testing discipline.",
        skills: ["TypeScript", "React", "Node.js", "REST", "SQL", "MongoDB", "Docker", "Git", "Testing", "CI/CD"],
        experience: [
          {
            role: "Software Intern",
            company: "TechCorp",
            period: "2025",
            bullets: [
              "Built REST APIs in Node.js and TypeScript serving 10,000+ daily requests.",
              "Optimized MongoDB queries, reducing p95 latency by 42%.",
            ],
          },
        ],
        projects: [
          {
            name: "Life OS",
            tech: "React, Node.js, Docker",
            bullets: [
              "Designed isolated code sandbox with 30+ automated tests and CI/CD deployment.",
            ],
          },
        ],
        education: [{ degree: "B.Tech CSE", school: "VTU", year: "2025" }],
      },
      "full-stack",
    );
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.checks.every((c) => c.ok)).toBe(true);
  });

  it("identifies missing keywords and metrics on raw uploaded resume text", () => {
    const raw = `John Doe
john@example.com | +91 9999999999
Summary: Hardworking student looking for an opportunity.
Skills: HTML, CSS
Education: B.Sc Computer Science
Experience: Worked on a website.`;
    const report = scoreRawResumeText(raw, "data-engineering");
    expect(report.score).toBeLessThan(70);
    expect(report.missingKeywords).toContain("Python");
    expect(report.missingKeywords).toContain("SQL");
  });

  it("extracts plain text from base64-encoded upload", () => {
    const b64 = Buffer.from("Suraj\nSkills: Python, SQL, Spark", "utf8").toString("base64");
    expect(extractTextFromUpload(b64, "resume.txt")).toContain("Python, SQL, Spark");
  });
});
