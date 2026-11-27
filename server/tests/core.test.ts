import { describe, it, expect } from "vitest";
import { base32Encode, base32Decode, hotp, totp, verifyTotp, generateSecret, encryptSecret, decryptSecret } from "../src/lib/totp";
import { bmi, bmiCategory, clampKcal, estimateTdee, profileFlags, wellbeingAlerts, currentStreak, rolloutPhase } from "../src/lib/safety";
import { bm25Rank, tokenize, type Chunk } from "../src/lib/rag";
import { weekStartOf, weekStats, addDays } from "../src/lib/stats";
import { knowledge } from "../src/data/knowledge";

// RFC 6238 test secret "12345678901234567890"
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("matches RFC 6238 vectors (6-digit tail of the 8-digit values)", () => {
    expect(totp(RFC_SECRET, 59_000)).toBe("287082");
    expect(totp(RFC_SECRET, 1111111109_000)).toBe("081804");
    expect(totp(RFC_SECRET, 2000000000_000)).toBe("279037");
  });
  it("matches RFC 4226 HOTP vectors", () => {
    expect(hotp(RFC_SECRET, 0)).toBe("755224");
    expect(hotp(RFC_SECRET, 1)).toBe("287082");
  });
  it("base32 round-trips", () => {
    const buf = Buffer.from([1, 2, 3, 250, 251, 252, 9]);
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });
  it("verifies within +-1 step and rejects others", () => {
    const now = 1_700_000_000_000;
    const code = totp(RFC_SECRET, now);
    expect(verifyTotp(RFC_SECRET, code, now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, code, now + 30_000)).toBe(true);
    expect(verifyTotp(RFC_SECRET, code, now + 120_000)).toBe(false);
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBe(false);
  });
  it("encrypts secrets at rest and rejects tampering", () => {
    const s = generateSecret();
    const enc = encryptSecret(s);
    expect(enc).not.toContain(s);
    expect(decryptSecret(enc)).toBe(s);
    const parts = enc.split(".");
    parts[2] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });
});

describe("safety", () => {
  const p = { age: 24, heightCm: 170, weightKg: 45, gender: null };
  it("categorises BMI", () => {
    expect(bmi(45, 170)).toBe(15.6);
    expect(bmiCategory(15.6)).toBe("severely-underweight");
    expect(bmiCategory(22)).toBe("normal");
    expect(bmiCategory(null)).toBe("unknown");
  });
  it("clamps gain targets into a safe window and never below 1500", () => {
    const tdee = estimateTdee(p);
    expect(clampKcal(900, p, "gain")).toBe(Math.max(1500, tdee + 200));
    expect(clampKcal(9000, p, "gain")).toBeLessThanOrEqual(tdee + 700);
    expect(clampKcal(500, p, "lose")).toBeGreaterThanOrEqual(1500);
    expect(clampKcal(NaN, p, "maintain")).toBeGreaterThanOrEqual(1500);
  });
  it("flags weight loss for an underweight user as urgent", () => {
    const f = profileFlags({ ...p, gymGoal: "lose" });
    expect(f.some((x) => x.code === "lose-underweight" && x.level === "urgent")).toBe(true);
    expect(profileFlags({ ...p, gymGoal: "gain" }).some((x) => x.code === "lose-underweight")).toBe(false);
  });
  it("flags very high stress with low mood", () => {
    const f = profileFlags({ age: 30, heightCm: 175, weightKg: 70, gymGoal: "maintain", stressLevel: 10, moodBaseline: 2 });
    expect(f.some((x) => x.code === "mental")).toBe(true);
  });
  it("detects sustained low mood, low sleep and fast weight change", () => {
    const logs = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"].map((date, i) => ({ date, mood: 2, sleepHours: 4.5, weightKg: 50 - i * 0.5 }));
    const codes = wellbeingAlerts(logs).map((f) => f.code);
    expect(codes).toContain("low-mood");
    expect(codes).toContain("low-sleep");
    expect(wellbeingAlerts([{ date: "2026-01-01", mood: 7 }])).toEqual([]);
  });
  it("computes streaks and does not break on an unlogged today", () => {
    expect(currentStreak(["2026-03-08", "2026-03-09", "2026-03-10"], "2026-03-10")).toBe(3);
    expect(currentStreak(["2026-03-08", "2026-03-09"], "2026-03-10")).toBe(2);
    expect(currentStreak(["2026-03-01"], "2026-03-10")).toBe(0);
  });
  it("phases the rollout by week", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    expect(rolloutPhase(start, new Date("2026-01-03T00:00:00Z")).phase).toBe(1);
    expect(rolloutPhase(start, new Date("2026-01-20T00:00:00Z")).phase).toBe(2);
    expect(rolloutPhase(start, new Date("2026-02-05T00:00:00Z")).phase).toBe(3);
    expect(rolloutPhase(start, new Date("2026-03-01T00:00:00Z")).phase).toBe(4);
  });
});

describe("rag", () => {
  const chunks: Chunk[] = knowledge.map((k, i) => ({ id: String(i), kind: k.kind, track: k.track ?? null, tags: k.tags, title: k.title, text: k.text }));
  it("tokenizes without stopwords", () => {
    expect(tokenize("The Spark and PySpark joins")).toEqual(["spark", "pyspark", "joins"]);
  });
  it("retrieves the Spark chunk for a Spark query", () => {
    const top = bm25Rank("pyspark data skew shuffle", chunks)[0];
    expect(top.doc.title).toMatch(/Spark/i);
  });
  it("retrieves the right diet chunk by diet type", () => {
    expect(bm25Rank("vegetarian paneer protein", chunks.filter((c) => c.kind === "diet"))[0].doc.title).toMatch(/Vegetarian/i);
    expect(bm25Rank("non-veg eggs chicken weight gain underweight", chunks.filter((c) => c.kind === "diet"))[0].doc.title).toMatch(/Non-veg/i);
  });
  it("returns nothing for gibberish", () => {
    expect(bm25Rank("zzzqqq", chunks)).toEqual([]);
  });
  it("keeps every chunk small enough to save tokens", () => {
    for (const c of knowledge) expect(c.text.length).toBeLessThan(900);
  });
});

describe("stats", () => {
  it("finds Monday of the week", () => {
    expect(weekStartOf("2026-03-11")).toBe("2026-03-09"); // Wednesday
    expect(weekStartOf("2026-03-09")).toBe("2026-03-09");
    expect(weekStartOf("2026-03-15")).toBe("2026-03-09"); // Sunday
  });
  it("aggregates a week", () => {
    const logs = [
      { date: "2026-03-09", gymDone: true, mealsDone: ["a", "b"], habits: ["Study"], mood: 6, sleepHours: 7, weightKg: 45 },
      { date: "2026-03-10", gymDone: false, mealsDone: ["a"], habits: ["Study", "Business work"], mood: 8, sleepHours: 8, weightKg: 45.4 },
      { date: "2026-03-20", gymDone: true, mealsDone: [], habits: [], mood: 1 }, // other week
    ];
    const s = weekStats(logs, "2026-03-09", 4);
    expect(s.daysLogged).toBe(2);
    expect(s.gymSessions).toBe(1);
    expect(s.studyDays).toBe(2);
    expect(s.avgMood).toBe(7);
    expect(s.weightStart).toBe(45);
    expect(s.weightEnd).toBe(45.4);
    expect(s.mealAdherencePct).toBe(38); // 3 of 8
    expect(addDays("2026-03-09", 6)).toBe("2026-03-15");
  });
});

import { checkAdminPassword } from "../src/lib/admin";

describe("admin password policy", () => {
  it("allows the documented dev default outside production", () => {
    expect(checkAdminPassword("suraj@123", false)).toBeNull();
  });
  it("rejects too-short passwords everywhere", () => {
    expect(checkAdminPassword("short", false)).not.toBeNull();
  });
  it("refuses the documented default and short passwords in production", () => {
    expect(checkAdminPassword("suraj@123", true)).toMatch(/default/i);
    expect(checkAdminPassword("Abcdef1234", true)).toMatch(/12/);
    expect(checkAdminPassword("a-Long-Passphrase-42", true)).toBeNull();
  });
});
