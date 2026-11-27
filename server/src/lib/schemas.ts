import { z } from "zod";

export const roadmapSchema = z.object({
  summary: z.string(),
  checklist: z.array(z.string()),
  phases: z.array(z.object({
    title: z.string(), goal: z.string(), milestone: z.string().optional(),
    topics: z.array(z.object({
      weeks: z.string().optional(), title: z.string(), details: z.string().optional(),
      resources: z.array(z.string()).default([]),
    })),
  })),
});

export const questionsSchema = z.object({
  questions: z.array(z.object({
    type: z.enum(["quiz", "interview"]), question: z.string(), answer: z.string(),
    options: z.array(z.string()).default([]),
  })),
});

export const gymSchema = z.object({
  notes: z.string().optional(),
  days: z.array(z.object({
    day: z.string(), focus: z.string(), warmup: z.string().optional(),
    exercises: z.array(z.object({ name: z.string(), sets: z.string(), reps: z.string(), notes: z.string().optional() })),
  })),
});

export const dietSchema = z.object({
  kcalTarget: z.number(), proteinG: z.number().optional(),
  meals: z.array(z.object({ time: z.string(), name: z.string(), items: z.string(), kcal: z.number().optional() })),
  rules: z.array(z.string()),
});

const slot = z.object({ time: z.string(), activity: z.string(), track: z.enum(["business", "study", "health", "work", "other"]) });
export const scheduleSchema = z.object({ weekday: z.array(slot), weekend: z.array(slot) });

export const profileInput = z.object({
  age: z.number().int().min(10).max(100),
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(25).max(250),
  gender: z.string().optional(),
  dietType: z.enum(["veg", "non-veg", "egg"]),
  gymGoal: z.enum(["gain", "lose", "maintain"]),
  gymExperience: z.enum(["beginner", "intermediate", "advanced"]),
  equipment: z.enum(["home", "office-gym", "full-gym"]),
  workStart: z.string().optional(), workEnd: z.string().optional(),
  wakeTime: z.string().optional(), sleepTime: z.string().optional(),
  hoursBusiness: z.number().min(0).max(8).optional(),
  hoursStudy: z.number().min(0).max(8).optional(),
  targetPackage: z.string().optional(),
  stressLevel: z.number().int().min(1).max(10),
  sleepQuality: z.number().int().min(1).max(10),
  moodBaseline: z.number().int().min(1).max(10),
  mentalGoals: z.array(z.string()).default([]),
  trackSlugs: z.array(z.string()).min(1),
});

export const topicsSchema = z.object({
  topics: z.array(z.object({
    weeks: z.string().optional(), title: z.string(), details: z.string().optional(),
    resources: z.array(z.string()).default([]),
  })),
});
