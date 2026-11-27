import { useEffect, useState } from 'react'
import { api, getToken, type Plans } from '../api'
import { Alerts } from '../components/Charts'
import Icon from '../components/Icon'
import { Empty, PageHeader, SkeletonCards } from '../components/ui'
import { FeedbackBar } from '../components/FeedbackBar'

type Kind = 'gym' | 'diet' | 'schedule'

export default function PlansPage({ online }: { online: boolean }) {
  const [plans, setPlans] = useState<Plans | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => { api<Plans>('/plans').then(setPlans).catch((e) => setErr(e.message)) }, [])

  const gen = async (kind: Kind) => {
    setBusy(kind); setErr('')
    try {
      const r = await api<any>(`/plans/${kind}`, { method: 'POST' })
      setPlans((p) => ({ ...(p ?? { gym: null, diet: null, schedule: null }), [kind]: r, flags: r.flags ?? p?.flags }))
    } catch (e: any) { setErr(e.message) }
    setBusy('')
  }

  const downloadIcs = async () => {
    setErr('')
    try {
      const res = await fetch('/api/plans/calendar.ics', {
        credentials: 'include',
        headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      })
      if (!res.ok) throw new Error('Could not export calendar')
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = 'life-os-schedule.ics'; a.click()
      URL.revokeObjectURL(a.href)
    } catch (e: any) { setErr(e.message) }
  }

  const btn = (kind: Kind, label: string, disabled = false) => (
    <button className={plans?.[kind] ? 'ghost sm' : 'sm'} disabled={!online || !!busy || disabled} onClick={() => gen(kind)}>
      <Icon name={plans?.[kind] ? 'refresh' : 'sparkles'} size={15} />
      {busy === kind ? 'Generating…' : plans?.[kind] ? 'Regenerate' : `Generate ${label}`}
    </button>
  )

  if (!plans && !err) return <SkeletonCards n={3} />

  return (
    <>
      <PageHeader title="Gym, diet & schedule" subtitle="Personalised to your body, goal and day. Your diet is matched to your gym plan." />
      <Alerts flags={plans?.flags ?? []} />
      {!online && <div className="callout warn"><Icon name="info" size={18} /><span>You're offline. Saved plans are readable; generating needs internet.</span></div>}
      {err && <div className="err" role="alert">{err}</div>}

      <div className="card">
        <div className="row between">
          <div className="section-title" style={{ marginBottom: 0 }}><Icon name="fitness" /><h2 style={{ margin: 0 }}>Gym plan</h2></div>
          {btn('gym', 'gym plan')}
        </div>
        {!plans?.gym && <Empty icon="fitness" title="No gym plan yet">Generate a safe, progressive weekly plan.</Empty>}
        {plans?.gym?.notes && <p className="muted" style={{ marginTop: 10 }}>{plans.gym.notes}</p>}
        {plans?.gym?.days.map((d) => (
          <details key={d.day} style={{ marginTop: 6, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
            <summary><b>{d.day}</b> <span className="muted">· {d.focus}</span></summary>
            {d.warmup && <p className="muted">Warm-up: {d.warmup}</p>}
            {d.exercises.length > 0 && <div className="scroll"><table>
              <thead><tr><th>Exercise</th><th>Sets × reps</th><th>Notes</th></tr></thead>
              <tbody>{d.exercises.map((e, i) => (
                <tr key={i}><td><b>{e.name}</b></td><td style={{ whiteSpace: 'nowrap' }}>{e.sets} × {e.reps}</td><td className="muted">{e.notes}</td></tr>
              ))}</tbody>
            </table></div>}
          </details>
        ))}
        {plans?.gym && <FeedbackBar kind="gym" refId={plans.gym.id} />}
      </div>

      <div className="card">
        <div className="row between">
          <div className="section-title" style={{ marginBottom: 0 }}><Icon name="food" /><h2 style={{ margin: 0 }}>Diet plan</h2></div>
          {btn('diet', 'diet plan', !plans?.gym)}
        </div>
        {!plans?.gym && <p className="muted" style={{ marginTop: 10 }}>Generate a gym plan first. The diet is built around your training days.</p>}
        {plans?.gym && !plans.diet && <Empty icon="food" title="No diet plan yet">Generate meals timed around your workouts.</Empty>}
        {plans?.diet && (
          <>
            {(plans.diet as any).adjusted && <div className="callout warn" style={{ marginTop: 10 }}><Icon name="info" size={18} /><span>The calorie target was adjusted into a safe range for your body and goal.</span></div>}
            <div className="row" style={{ margin: '12px 0' }}>
              <span className="tag" style={{ fontSize: '.85rem' }}>{plans.diet.kcalTarget} kcal</span>
              {plans.diet.proteinG ? <span className="tag" style={{ fontSize: '.85rem' }}>{plans.diet.proteinG} g protein</span> : null}
            </div>
            <div className="scroll"><table><tbody>
              {plans.diet.meals.map((m, i) => (
                <tr key={i}><td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{m.time}</td><td><b>{m.name}</b><br /><span className="muted">{m.items}</span></td><td className="muted" style={{ whiteSpace: 'nowrap' }}>{m.kcal ? m.kcal + ' kcal' : ''}</td></tr>
              ))}
            </tbody></table></div>
            <h3 style={{ marginTop: 14 }}>Rules</h3>
            <ul>{plans.diet.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            <FeedbackBar kind="diet" refId={plans.diet.id} />
          </>
        )}
      </div>

      <div className="card">
        <div className="row between">
          <div className="section-title" style={{ marginBottom: 0 }}><Icon name="clock" /><h2 style={{ margin: 0 }}>Daily schedule</h2></div>
          <div className="row" style={{ gap: 8 }}>
            {plans?.schedule && (
              <button className="ghost sm" disabled={!online} onClick={downloadIcs} title="Import into Google Calendar, Apple Calendar, or Outlook">
                <Icon name="download" size={14} /> Google Calendar (.ics)
              </button>
            )}
            {btn('schedule', 'schedule')}
          </div>
        </div>
        {!plans?.schedule && <Empty icon="clock" title="No schedule yet">Get a balanced day across business, study and health.</Empty>}
        {plans?.schedule && (['weekday', 'weekend'] as const).map((k) => (
          <details key={k} open={k === 'weekday'} style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
            <summary><b>{k === 'weekday' ? 'Monday to Friday' : 'Saturday and Sunday'}</b></summary>
            <div className="scroll"><table><tbody>
              {plans.schedule![k].map((s, i) => (
                <tr key={i}><td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{s.time}</td><td>{s.activity}</td><td><span className={'tag ' + s.track}>{s.track}</span></td></tr>
              ))}
            </tbody></table></div>
          </details>
        ))}
        {plans?.gym && <FeedbackBar kind="gym" refId={plans.gym.id} />}
      </div>

      <p className="muted" style={{ textAlign: 'center' }}>General guidance, not medical advice. Check with a doctor or dietitian if you have a health condition.</p>
    </>
  )
}
