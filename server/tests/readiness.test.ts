import { describe, it, expect } from "vitest";
import { computeReadiness, energyAwareSchedule } from "../src/lib/readiness";
import { currentStreak } from "../src/lib/safety";
import { buildScheduleIcs } from "../src/lib/calendar";

describe("Readiness & Energy-aware schedule", () => {
  it("computes high readiness for good sleep and mood", () => {
    const r = computeReadiness(
      [{ date: "2026-11-26", sleepHours: 8, mood: 8, gymDone: false }],
      "2026-11-26",
    );
    expect(r.score).toBeGreaterThanOrEqual(75);
    expect(r.level).toBe("high");
  });

  it("computes low readiness for poor sleep and low mood and swaps heavy blocks", () => {
    const r = computeReadiness(
      [
        { date: "2026-11-25", sleepHours: 4.5, mood: 3, gymDone: true },
        { date: "2026-11-26", sleepHours: 4.5, mood: 3, gymDone: true },
      ],
      "2026-11-26",
    );
    expect(r.level).toBe("low");
    const adj = energyAwareSchedule(
      [
        { time: "07:30", activity: "DSA practice", track: "study" },
        { time: "18:00", activity: "Heavy strength gym", track: "health" },
        { time: "11:00", activity: "Day job", track: "work" },
      ],
      r,
    );
    expect(adj.adjusted).toBe(true);
    expect(adj.mode).toBe("recovery");
    expect(adj.slots[0].swapped).toBe(true);
    expect(adj.slots[1].swapped).toBe(true);
    expect(adj.slots[2].swapped).toBeUndefined();
  });
});

describe("Streak Freeze & Calendar ICS", () => {
  it("preserves streak across a frozen day", () => {
    const logged = ["2026-11-23", "2026-11-24", "2026-11-26"];
    expect(currentStreak(logged, "2026-11-26", [])).toBe(1);
    expect(currentStreak(logged, "2026-11-26", ["2026-11-25"])).toBe(4);
  });

  it("generates RFC 5545 ICS calendar for weekday and weekend slots", () => {
    const ics = buildScheduleIcs(
      [{ time: "08:00", activity: "Study TypeScript", track: "study" }],
      [{ time: "10:00", activity: "Gym", track: "health" }],
    );
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=SA,SU");
    expect(ics).toContain("SUMMARY:[study] Study TypeScript");
    expect(ics).toContain("END:VCALENDAR");
  });
});
