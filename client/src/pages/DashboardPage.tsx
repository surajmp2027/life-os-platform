import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, streamPost, type Dashboard, type Plans, type Review } from '../api'
import { Alerts, Heatmap, LineChart, Stat } from '../components/Charts'
import Icon from '../components/Icon'
import { Empty, PageHeader, SkeletonCards } from '../components/ui'

const TRACK_LABEL: Record<string, string> = {
  'full-stack': 'Full Stack', 'data-engineering': 'Data Engineering', 'data-science': 'Data Science', 'devops-cloud': 'DevOps & Cloud',
  'qa-testing': 'QA & Testing', 'ai-ml': 'AI / ML', mobile: 'Mobile', cybersecurity: 'Cybersecurity',
  'ui-ux-design': 'UI/UX Design', 'exam-prep': 'Exam Prep',
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

export default function DashboardPage({ online }: { online: boolean }) {
  const [d, setD] = useState<Dashboard | null>(null)
  const [nextSlot, setNextSlot] = useState<{ time: string; activity: string; track: string } | null>(null)
  const [chartTab, setChartTab] = useState<'wellbeing' | 'body' | 'compare'>('wellbeing')
  const [review, setReview] = useState<Review | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [dash, rv, pl] = await Promise.all([
        api<Dashboard>('/dashboard'),
        api<{ review: Review | null }>('/dashboard/review'),
        api<Plans>('/plans').catch(() => null),
      ])
      setD(dash); setReview(rv.review)
      if (pl?.schedule) {
        const isWknd = [0, 6].includes(new Date().getDay())
        const slots = pl.energySchedule?.adjusted ? pl.energySchedule.slots : (isWknd ? pl.schedule.weekend : pl.schedule.weekday)
        const now = new Date().toTimeString().slice(0, 5)
        setNextSlot(slots.find((s) => s.time.slice(0, 5) >= now) ?? slots[0] ?? null)
      }
    } catch (e: any) { setErr(e.message) }
  }, [])
  useEffect(() => { load() }, [load])

  const [streamingText, setStreamingText] = useState('')

  const genReview = async () => {
    setBusy(true); setErr(''); setStreamingText('')
    try {
      await streamPost('/dashboard/review/stream', (ev) => {
        if (ev.error) { setErr(ev.error); return }
        if (ev.delta) setStreamingText((t) => t + ev.delta)
        if (ev.done && ev.summary) setReview({ summary: ev.summary, wins: [], fixes: [] })
      })
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const applyLighter = async (action: 'lighter-gym' | 'lighter-schedule') => {
    setBusy(true); setErr('')
    try {
      await api(action === 'lighter-gym' ? '/plans/gym' : '/plans/schedule', { method: 'POST', body: { intensity: 'lighter' } })
      await load()
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const useFreeze = async () => {
    setBusy(true); setErr('')
    try {
      await api('/dashboard/streak-freeze', { method: 'POST' })
      await load()
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  if (!d) return <>{err ? <div className="err" role="alert">{err}</div> : <SkeletonCards n={4} />}</>
  const w = d.week
  const wDelta = w.weightStart != null && w.weightEnd != null ? Math.round((w.weightEnd - w.weightStart) * 10) / 10 : null

  return (
    <>
      <PageHeader title={`${greeting()}${d.name ? `, ${d.name.split(' ')[0]}` : ''}`} subtitle="Here's how your week is going." />
      {nextSlot && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 10 }}>
            <Icon name="clock" size={18} style={{ color: 'var(--primary)' }} />
            <span><b>Next up:</b> {nextSlot.time} · {nextSlot.activity}</span>
            <span className={'tag ' + nextSlot.track}>{nextSlot.track}</span>
          </div>
          <Link to="/today" className="ghost sm" style={{ textDecoration: 'none' }}>Log today →</Link>
        </div>
      )}
      <Alerts flags={d.alerts} />

      {d.suggestions && d.suggestions.length > 0 && (
        <div className="card" style={{ borderLeft: '3px solid var(--warn)' }}>
          <div className="section-title"><Icon name="sparkles" /><h2>Adaptive suggestions</h2></div>
          {d.suggestions.map((s) => (
            <div key={s.code} className="row between" style={{ marginTop: 8, gap: 10 }}>
              <span>{s.message}</span>
              {s.action && (
                <button className="ghost sm" disabled={!online || busy} onClick={() => applyLighter(s.action!)}>
                  Lighten plan
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card hero">
        <span className="pill"><Icon name="target" size={14} /> Week {d.rollout.week} · Phase {d.rollout.phase} of 4</span>
        <h2 style={{ marginTop: 10 }}>This phase</h2>
        <p className="mb0">{d.rollout.focus}</p>
      </div>

      <div className="stats">
        <Stat label="Streak" icon="flame" value={`${d.streak}d`} sub={d.streakFreeze ? `${d.streakFreeze.maxPerMonth - d.streakFreeze.usedThisMonth}/${d.streakFreeze.maxPerMonth} freezes left` : 'days with any log'} />
        <Stat label="Readiness" icon="activity" value={d.readiness ? `${d.readiness.score}/100` : '–'} sub={d.readiness ? d.readiness.level : 'log sleep & mood'} />
        <Stat label="Gym this week" icon="fitness" value={`${w.gymSessions}/3`} sub="sessions" />
        <Stat label="Meals on plan" icon="food" value={w.mealAdherencePct == null ? '–' : `${w.mealAdherencePct}%`} sub="this week" />
        <Stat label="Quiz accuracy" icon="book" value={d.quiz.accuracy == null ? '–' : `${d.quiz.accuracy}%`} sub={`${d.quiz.attempts} answers`} />
      </div>

      {(d.readiness || d.streakFreeze) && (
        <div className="card">
          <div className="row between" style={{ gap: 12 }}>
            <div>
              {d.readiness && (
                <>
                  <div className="section-title" style={{ marginBottom: 4 }}>
                    <Icon name="activity" />
                    <h2 style={{ margin: 0 }}>Readiness: {d.readiness.score}/100</h2>
                    <span className="tag" style={{ marginLeft: 8 }}>{d.readiness.level}</span>
                  </div>
                  <p className="muted mb0">{d.readiness.headline} {d.readiness.advice}</p>
                  <div className="row" style={{ gap: 6, marginTop: 8 }}>
                    <span className="tag">Sleep: {d.readiness.factors.latestSleep ?? '–'}h (7d avg {d.readiness.factors.sleepAvg7d ?? '–'}h)</span>
                    <span className="tag">Mood: {d.readiness.factors.latestMood ?? '–'}/10</span>
                    <span className="tag">3d Gym: {d.readiness.factors.gymLast3Days} sessions</span>
                  </div>
                </>
              )}
            </div>
            {d.streakFreeze && (
              <button className="ghost sm" disabled={!online || busy || d.streakFreeze.usedThisMonth >= d.streakFreeze.maxPerMonth} onClick={useFreeze}>
                <Icon name="shield" size={14} /> Freeze yesterday ({d.streakFreeze.maxPerMonth - d.streakFreeze.usedThisMonth} left)
              </button>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <div className="section-title"><Icon name="roadmap" /><h2>Progress by track</h2></div>
        {d.roadmaps.length === 0 && <Empty icon="roadmap" title="No roadmap yet">Generate one for your target job. <Link to="/roadmap">Open Roadmap</Link></Empty>}
        {d.roadmaps.map((r) => (
          <div key={r.id} style={{ marginBottom: 14 }}>
            <div className="row between" style={{ marginBottom: 6 }}>
              <span><b>{TRACK_LABEL[r.track] ?? r.track}</b> <span className="muted">· {r.target}</span></span>
              <span className="muted">{r.done}/{r.total} · <b style={{ color: 'var(--text)' }}>{r.percent}%</b></span>
            </div>
            <div className="bar"><div style={{ width: r.percent + '%' }} /></div>
          </div>
        ))}
        {d.roadmaps.length > 0 && <p className="muted mb0">{w.topicsDone ?? 0} topic{(w.topicsDone ?? 0) === 1 ? '' : 's'} completed this week.</p>}
      </div>

      <div className="row between" style={{ marginBottom: 10 }}>
        <div className="tabs-row" role="tablist" style={{ marginBottom: 0 }}>
          <button role="tab" aria-selected={chartTab === 'wellbeing'} className={chartTab === 'wellbeing' ? 'on' : ''} onClick={() => setChartTab('wellbeing')}>Wellbeing</button>
          <button role="tab" aria-selected={chartTab === 'body'} className={chartTab === 'body' ? 'on' : ''} onClick={() => setChartTab('body')}>Body</button>
          <button role="tab" aria-selected={chartTab === 'compare'} className={chartTab === 'compare' ? 'on' : ''} onClick={() => setChartTab('compare')}>Compare</button>
        </div>
      </div>

      {chartTab === 'wellbeing' && (
        <div className="grid" style={{ marginBottom: 16 }}>
          <div className="card"><LineChart data={d.series.weight} label="Weight" unit=" kg" /></div>
          <div className="card"><LineChart data={d.series.mood} label="Mood" unit="/10" color="var(--warn)" min={1} max={10} /></div>
          <div className="card"><LineChart data={d.series.sleep} label="Sleep" unit=" h" color="var(--ok)" min={0} max={10} /></div>
        </div>
      )}

      {chartTab === 'body' && (
        <div className="grid" style={{ marginBottom: 16 }}>
          <div className="card"><LineChart data={d.series.waist ?? []} label="Waist" unit=" cm" /></div>
          <div className="card"><LineChart data={d.series.chest ?? []} label="Chest" unit=" cm" color="var(--ok)" /></div>
          <div className="card"><LineChart data={d.series.arm ?? []} label="Arm" unit=" cm" color="var(--warn)" /></div>
        </div>
      )}

      {chartTab === 'compare' && d.compare && (
        <div className="grid" style={{ marginBottom: 16 }}>
          {([['Weekly comparison (7d)', d.compare.week], ['Monthly comparison (30d)', d.compare.month]] as const).map(([title, c]) => {
            if (!c?.current || !c?.previous) return null
            const dDays = c.current.daysLogged - c.previous.daysLogged
            const dGym = c.current.gymSessions - c.previous.gymSessions
            const dStudy = c.current.studyDays - c.previous.studyDays
            const fmtDelta = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
            return (
              <div className="card" key={title}>
                <div className="section-title"><Icon name="activity" /><h2>{title}</h2></div>
                <div className="scroll"><table><tbody>
                  <tr><td>Days logged</td><td style={{ textAlign: 'right' }}><b>{c.current.daysLogged}</b> <span className="muted">(prev {c.previous.daysLogged}, {fmtDelta(dDays)})</span></td></tr>
                  <tr><td>Gym sessions</td><td style={{ textAlign: 'right' }}><b>{c.current.gymSessions}</b> <span className="muted">(prev {c.previous.gymSessions}, {fmtDelta(dGym)})</span></td></tr>
                  <tr><td>Study days</td><td style={{ textAlign: 'right' }}><b>{c.current.studyDays}</b> <span className="muted">(prev {c.previous.studyDays}, {fmtDelta(dStudy)})</span></td></tr>
                  <tr><td>Avg sleep</td><td style={{ textAlign: 'right' }}><b>{c.current.avgSleep ?? '–'} h</b> <span className="muted">(prev {c.previous.avgSleep ?? '–'} h)</span></td></tr>
                </tbody></table></div>
              </div>
            )
          })}
        </div>
      )}

      <div className="grid" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="section-title"><Icon name="activity" /><h2>Consistency</h2></div>
          <p className="muted">Last 12 weeks</p>
          <Heatmap dates={d.heatmap} />
        </div>
        <div className="card">
          <div className="section-title"><Icon name="today" /><h2>This week</h2></div>
          <div className="scroll"><table><tbody>
            <tr><td>Days logged</td><td style={{ textAlign: 'right' }}><b>{w.daysLogged}/7</b></td></tr>
            <tr><td>Study days</td><td style={{ textAlign: 'right' }}><b>{w.studyDays}/5</b></td></tr>
            <tr><td>Business days</td><td style={{ textAlign: 'right' }}><b>{w.businessDays}/5</b></td></tr>
            <tr><td>Mind (meditate / walk)</td><td style={{ textAlign: 'right' }}><b>{w.mindDays}</b></td></tr>
            <tr><td>Avg sleep · mood</td><td style={{ textAlign: 'right' }}><b>{w.avgSleep ?? '–'} h · {w.avgMood ?? '–'}</b></td></tr>
            <tr><td>Weight change</td><td style={{ textAlign: 'right' }}><b>{wDelta == null ? '–' : `${wDelta > 0 ? '+' : ''}${wDelta} kg`}</b></td></tr>
          </tbody></table></div>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <div className="section-title" style={{ marginBottom: 0 }}><Icon name="sparkles" /><h2 style={{ margin: 0 }}>Weekly review</h2></div>
          <button className="sm" disabled={!online || busy} onClick={genReview}>{busy ? 'Thinking…' : review ? 'Refresh' : 'Get my review'}</button>
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        {streamingText && busy && <p style={{ marginTop: 12 }}>{streamingText}</p>}
        {(!busy || !streamingText) && review ? (
          <div style={{ marginTop: 12 }}>
            <p>{review.summary}</p>
            <div className="grid">
              {review.wins.length > 0 && <div><h3 style={{ color: 'var(--ok)' }}>Wins</h3><ul>{review.wins.map((x) => <li key={x}>{x}</li>)}</ul></div>}
              {review.fixes.length > 0 && <div><h3 style={{ color: 'var(--warn)' }}>Next week</h3><ul>{review.fixes.map((x) => <li key={x}>{x}</li>)}</ul></div>}
            </div>
          </div>
        ) : <p className="muted" style={{ marginTop: 8 }}>A short coaching note from this week's numbers. Best on Friday.</p>}
      </div>

      <p className="muted" style={{ textAlign: 'center' }}>AI today: {d.ai.callsToday}/{d.ai.limit} generations · {d.ai.tokensToday.toLocaleString()} tokens</p>
    </>
  )
}
