// Access token lives in memory only; long-lived session uses the httpOnly refresh cookie.
let accessToken: string | null = null
let refreshing: Promise<string | null> | null = null

export const getToken = () => accessToken
export const setToken = (t: string | null) => { accessToken = t }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function refreshSession(): Promise<string | null> {
  if (refreshing) return refreshing
  refreshing = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'lifeos' },
      })
      if (!res.ok) { accessToken = null; return null }
      const data = await res.json().catch(() => ({}))
      accessToken = data.token ?? null
      return accessToken
    } catch {
      return null
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null; _retry?: boolean } = {}): Promise<T> {
  const tok = opts.token !== undefined ? opts.token : accessToken
  let res: Response
  try {
    res = await fetch('/api' + path, {
      method: opts.method ?? 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
  } catch {
    throw new ApiError('You are offline. This action needs an internet connection.', 0)
  }
  if (res.status === 401 && opts.token === undefined && !opts._retry && !path.startsWith('/auth/')) {
    const next = await refreshSession()
    if (next) return api<T>(path, { ...opts, _retry: true })
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && opts.token === undefined) setToken(null)
  if (!res.ok) throw new ApiError(data.error || 'Request failed', res.status)
  return data as T
}

export async function streamPost(path: string, onEvent: (ev: { delta?: string; done?: boolean; summary?: string; error?: string }) => void): Promise<void> {
  let tok = accessToken
  if (!tok) tok = await refreshSession()
  const res = await fetch('/api' + path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
  })
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(data.error || 'Streaming failed', res.status)
  }
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const parts = buf.split('\n\n')
    buf = parts.pop() ?? ''
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'))
      if (!line) continue
      try { onEvent(JSON.parse(line.slice(5).trim())) } catch { /* ignore */ }
    }
  }
}

// ---- Types ----
export interface Track { id: string; slug: string; name: string }
export interface Topic { id: string; title: string; details?: string; weeks?: string; resources: string[]; status: 'not_started' | 'in_progress' | 'done' }
export interface Phase { id: string; title: string; goal: string; milestone?: string; topics: Topic[] }
export interface Roadmap {
  id: string; trackSlug: string; targetPackage: string; summary?: string; checklist: string[]
  phases: Phase[]; progress: { done: number; total: number; percent: number }
}
export interface Question { id: string; type: 'quiz' | 'interview'; question: string; answer: string; options: string[] }
export interface GymPlan { id: string; notes?: string; days: { day: string; focus: string; warmup?: string; exercises: { name: string; sets: string; reps: string; notes?: string }[] }[] }
export interface DietPlan { id: string; kcalTarget: number; proteinG?: number; meals: { time: string; name: string; items: string; kcal?: number }[]; rules: string[] }
export interface Slot { time: string; activity: string; track: string; swapped?: boolean; originalActivity?: string }
export interface Schedule { id: string; weekday: Slot[]; weekend: Slot[] }
export interface Readiness {
  score: number; level: 'high' | 'moderate' | 'low'; headline: string; advice: string
  factors: { latestSleep: number | null; sleepAvg7d: number | null; latestMood: number | null; gymLast3Days: number }
}
export interface EnergySchedule { adjusted: boolean; mode: 'normal' | 'recovery'; reason: string; slots: Slot[] }
export interface Flag { level: 'info' | 'warn' | 'urgent'; code: string; message: string }
export interface Plans { gym: GymPlan | null; diet: DietPlan | null; schedule: Schedule | null; readiness?: Readiness; energySchedule?: EnergySchedule; flags?: Flag[] }
export interface LogEntry {
  date: string; weightKg?: number; mood?: number; sleepHours?: number
  waistCm?: number; chestCm?: number; armCm?: number
  gymDone: boolean; mealsDone: string[]; habits: string[]; journal?: string
}

export interface Point { date: string; value: number }
export interface WeekStats {
  weekStart: string; daysLogged: number; gymSessions: number; studyDays: number; businessDays: number; mindDays: number
  avgMood: number | null; avgSleep: number | null; weightStart: number | null; weightEnd: number | null; mealAdherencePct: number | null
  topicsDone?: number
}
export interface PeriodCompare {
  current: { daysLogged: number; gymSessions: number; studyDays: number; avgSleep: number | null; avgMood: number | null; mealAdherencePct: number | null }
  previous: { daysLogged: number; gymSessions: number; studyDays: number; avgSleep: number | null; avgMood: number | null; mealAdherencePct: number | null }
}
export interface Suggestion { code: string; message: string; action?: 'lighter-gym' | 'lighter-schedule' }
export interface Dashboard {
  name?: string; streak: number
  streakFreeze?: { usedThisMonth: number; maxPerMonth: number; activeToday: boolean; dates: string[] }
  readiness?: Readiness
  rollout: { week: number; phase: number; focus: string }
  week: WeekStats
  series: { weight: Point[]; mood: Point[]; sleep: Point[]; waist?: Point[]; chest?: Point[]; arm?: Point[] }
  compare?: { week: PeriodCompare; month: PeriodCompare }
  suggestions?: Suggestion[]
  roadmaps: { id: string; track: string; target: string; done: number; total: number; percent: number }[]
  quiz: { attempts: number; accuracy: number | null }
  ai: { callsToday: number; limit: number; tokensToday: number }
  alerts: Flag[]; heatmap: string[]
}
export interface Review { summary: string; wins: string[]; fixes: string[] }
export interface JobStatus { id: string; status: 'queued' | 'running' | 'done' | 'failed'; progress: number; step?: string; result?: { roadmapId?: string }; error?: string }
export interface Snippet { id: string; title: string; lang: 'react' | 'ts' | 'js'; code: string; shareId: string; shared: boolean; updatedAt: string }
export interface AdminStats {
  totals: Record<string, number | null>
  signups: Point[]
  aiUsage: { date: string; calls: number; tokens: number }[]
  aiTotals14d: { calls: number; tokens: number }
  trackPopularity: { track: string; users: number }[]
  rag: { knowledgeChunks: number; sharedQaTopics: number }
  funnel?: { step: string; users: number }[]
}
