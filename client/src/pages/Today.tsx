import { useCallback, useEffect, useState } from 'react'
import { api, type LogEntry, type Plans } from '../api'
import Icon from '../components/Icon'
import { Empty, PageHeader } from '../components/ui'

const todayStr = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, local time
const QUEUE_KEY = 'lifeos_log_queue'
const HABITS = ['Study', 'Business work', 'Meditate/walk', 'No phone after curfew']

const readQueue = (): Record<string, Partial<LogEntry>> => {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '{}') } catch { return {} }
}

async function flushQueue() {
  const q = readQueue()
  for (const date of Object.keys(q)) {
    try { await api(`/logs/${date}`, { method: 'PUT', body: q[date] }); delete q[date] } catch { break }
  }
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)) } catch { /* ignore */ }
}

export default function Today({ online }: { online: boolean }) {
  const date = todayStr()
  const [plans, setPlans] = useState<Plans | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [log, setLog] = useState<Partial<LogEntry>>({ gymDone: false, mealsDone: [], habits: [] })
  const [useEnergyMode, setUseEnergyMode] = useState(true)
  const [saved, setSaved] = useState('')

  const load = useCallback(async () => {
    try {
      const [p, l] = await Promise.all([api<Plans>('/plans'), api<LogEntry[]>('/logs?days=60')])
      setPlans(p); setLogs(l)
      const t = l.find((x) => x.date === date)
      setLog({ gymDone: false, mealsDone: [], habits: [], ...(t ?? {}), ...(readQueue()[date] ?? {}) })
    } catch { /* offline with no cache */ }
  }, [date])

  useEffect(() => { flushQueue().then(load) }, [load, online])

  const save = async (patch: Partial<LogEntry>) => {
    const next = { ...log, ...patch }
    setLog(next)
    const body = {
      weightKg: next.weightKg, mood: next.mood, sleepHours: next.sleepHours,
      waistCm: next.waistCm, chestCm: next.chestCm, armCm: next.armCm,
      gymDone: next.gymDone, mealsDone: next.mealsDone, habits: next.habits, journal: next.journal,
    }
    try {
      await api(`/logs/${date}`, { method: 'PUT', body })
      setSaved('Saved')
    } catch {
      const q = readQueue(); q[date] = body
      try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)) } catch { /* ignore */ }
      setSaved('Saved on this device. Will sync when online.')
    }
    setTimeout(() => setSaved(''), 2500)
  }

  const isWeekend = [0, 6].includes(new Date().getDay())
  const rawSlots = plans?.schedule ? (isWeekend ? plans.schedule.weekend : plans.schedule.weekday) : []
  const energyAdjusted = !!plans?.energySchedule?.adjusted
  const slots = energyAdjusted && useEnergyMode ? plans!.energySchedule!.slots : rawSlots
  const googleCalUrl = (s: { time: string; activity: string; track: string }) => {
    const m = s.time.match(/(\d{1,2}):(\d{2})/)
    const hh = m ? String(Math.min(23, Number(m[1]))).padStart(2, '0') : '09'
    const mm = m ? m[2] : '00'
    const d = date.replace(/-/g, '')
    const endMin = Number(hh) * 60 + Number(mm) + 45
    const eh = String(Math.min(23, Math.floor(endMin / 60))).padStart(2, '0')
    const em = String(endMin % 60).padStart(2, '0')
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`[Life OS · ${s.track}] ${s.activity}`)}&dates=${d}T${hh}${mm}00/${d}T${eh}${em}00`
  }
  const nowHHMM = new Date().toTimeString().slice(0, 5)
  const nextIdx = slots.findIndex((s) => s.time.slice(0, 5) >= nowHHMM)
  const toggleIn = (arr: string[] = [], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const mealsDone = log.mealsDone?.length ?? 0
  const mealsTotal = plans?.diet?.meals.length ?? 0
  const pretty = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <>
      <PageHeader title="Today" subtitle={pretty}
        actions={<span className="muted" role="status" aria-live="polite" style={{ minHeight: 22 }}>{saved && <><Icon name="check" size={14} /> {saved}</>}</span>} />

      <div className="card">
        <div className="section-title"><Icon name="activity" /><h2>Daily check-in</h2></div>
        <div className="grid">
          <div><label htmlFor="wt">Weight (kg)</label>
            <input id="wt" type="number" inputMode="decimal" step="0.1" defaultValue={log.weightKg ?? ''} key={'w' + log.weightKg}
              onBlur={(e) => e.target.value && save({ weightKg: +e.target.value })} /></div>
          <div><label htmlFor="md">Mood (1-10)</label>
            <input id="md" type="number" inputMode="numeric" min={1} max={10} defaultValue={log.mood ?? ''} key={'m' + log.mood}
              onBlur={(e) => e.target.value && save({ mood: +e.target.value })} /></div>
          <div><label htmlFor="sl">Sleep last night (h)</label>
            <input id="sl" type="number" inputMode="decimal" step="0.5" defaultValue={log.sleepHours ?? ''} key={'s' + log.sleepHours}
              onBlur={(e) => e.target.value && save({ sleepHours: +e.target.value })} /></div>
          <div><label htmlFor="wa">Waist (cm, optional)</label>
            <input id="wa" type="number" inputMode="decimal" step="0.5" defaultValue={log.waistCm ?? ''} key={'wa' + log.waistCm}
              onBlur={(e) => e.target.value && save({ waistCm: +e.target.value })} /></div>
          <div><label htmlFor="ch">Chest (cm, optional)</label>
            <input id="ch" type="number" inputMode="decimal" step="0.5" defaultValue={log.chestCm ?? ''} key={'ch' + log.chestCm}
              onBlur={(e) => e.target.value && save({ chestCm: +e.target.value })} /></div>
          <div><label htmlFor="ar">Arm (cm, optional)</label>
            <input id="ar" type="number" inputMode="decimal" step="0.5" defaultValue={log.armCm ?? ''} key={'ar' + log.armCm}
              onBlur={(e) => e.target.value && save({ armCm: +e.target.value })} /></div>
        </div>
        <label>Habits</label>
        <div className="row">
          <button className={'chip' + (log.gymDone ? ' on' : '')} aria-pressed={!!log.gymDone} onClick={() => save({ gymDone: !log.gymDone })}>
            {log.gymDone && <Icon name="check" size={14} />}Gym done
          </button>
          {HABITS.map((h) => (
            <button key={h} className={'chip' + (log.habits?.includes(h) ? ' on' : '')} aria-pressed={!!log.habits?.includes(h)} onClick={() => save({ habits: toggleIn(log.habits, h) })}>
              {log.habits?.includes(h) && <Icon name="check" size={14} />}{h}
            </button>
          ))}
        </div>
        <label htmlFor="jr">Journal</label>
        <textarea id="jr" rows={3} defaultValue={log.journal ?? ''} key={'j' + log.journal} placeholder="What went well? What would you change?"
          onBlur={(e) => e.target.value !== (log.journal ?? '') && save({ journal: e.target.value })} />
      </div>

      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="row between">
            <div className="section-title" style={{ marginBottom: 0 }}><Icon name="food" /><h2 style={{ margin: 0 }}>Meals</h2></div>
            {plans?.diet && <span className="tag">{mealsDone}/{mealsTotal} eaten</span>}
          </div>
          {!plans?.diet && <Empty icon="food" title="No diet plan yet">Create one in Gym & Diet.</Empty>}
          {plans?.diet && (
            <>
              <p className="muted" style={{ margin: '6px 0 10px' }}>{plans.diet.kcalTarget} kcal target</p>
              {plans.diet.meals.map((m) => {
                const on = !!log.mealsDone?.includes(m.name)
                return (
                  <label key={m.time + m.name} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', color: 'var(--text)', margin: 0, padding: '10px 0', borderTop: '1px solid var(--border)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={on} onChange={() => save({ mealsDone: toggleIn(log.mealsDone, m.name) })} style={{ marginTop: 2 }} />
                    <span><b style={{ textDecoration: on ? 'line-through' : 'none', opacity: on ? .6 : 1 }}>{m.time} · {m.name}</b><br /><span className="muted">{m.items}</span></span>
                  </label>
                )
              })}
            </>
          )}
        </div>

        <div className="card">
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="section-title" style={{ marginBottom: 0 }}>
              <Icon name="clock" />
              <h2 style={{ margin: 0 }}>{isWeekend ? 'Weekend' : 'Weekday'} schedule</h2>
            </div>
            {plans?.readiness && (
              <span className="tag">Readiness {plans.readiness.score}/100 ({plans.readiness.level})</span>
            )}
          </div>
          {energyAdjusted && (
            <div className="callout warn" style={{ marginBottom: 10 }}>
              <Icon name="info" size={16} />
              <div style={{ flex: 1 }}>
                <span>{useEnergyMode ? 'Low readiness detected — showing lighter energy-aware blocks.' : 'Showing original schedule.'}</span>
              </div>
              <button type="button" className="ghost sm" onClick={() => setUseEnergyMode((v) => !v)}>
                {useEnergyMode ? 'Show original' : 'Use energy-aware'}
              </button>
            </div>
          )}
          {slots.length === 0
            ? <Empty icon="clock" title="No schedule yet">Generate one in Gym & Diet.</Empty>
            : <div className="scroll"><table><tbody>
                {slots.map((s, i) => (
                  <tr key={i} style={i === nextIdx ? { background: 'var(--primary-soft)' } : undefined}>
                    <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{s.time}</td>
                    <td>
                      {s.activity}
                      {i === nextIdx && <span className="tag" style={{ marginLeft: 8, background: 'var(--primary)', color: 'var(--on-primary)' }}>next</span>}
                    </td>
                    <td><span className={'tag ' + s.track}>{s.track}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <a href={googleCalUrl(s)} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: '.78rem' }} title="Add to Google Calendar">+Cal</a>
                    </td>
                  </tr>
                ))}
              </tbody></table></div>}
        </div>
      </div>

      {logs.filter((l) => l.weightKg).length > 1 && (
        <p className="muted" style={{ textAlign: 'center' }}>
          Recent weight: {logs.filter((l) => l.weightKg).slice(-6).map((w) => w.weightKg).join(' → ')} kg
        </p>
      )}
    </>
  )
}
