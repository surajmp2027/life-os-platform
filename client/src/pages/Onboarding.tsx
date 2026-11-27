import { useEffect, useState } from 'react'
import { api, type Track } from '../api'
import { Logo, PageHeader } from '../components/ui'
import Icon from '../components/Icon'

const MENTAL_GOALS = ['Reduce stress', 'Sleep better', 'Stay focused', 'Reduce phone use', 'Build confidence', 'Beat burnout']
const STEPS = ['Career', 'Body & gym', 'Your day', 'Wellbeing']

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)
  const [tracks, setTracks] = useState<Track[]>([])
  const [slugs, setSlugs] = useState<string[]>([])
  const [mental, setMental] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({
    age: '', heightCm: '', weightKg: '', gender: '', dietType: 'non-veg', gymGoal: 'gain',
    gymExperience: 'beginner', equipment: 'office-gym', workStart: '11:00', workEnd: '19:00',
    wakeTime: '07:00', sleepTime: '23:30', hoursBusiness: '2', hoursStudy: '1', targetPackage: '',
    stressLevel: '5', sleepQuality: '5', moodBaseline: '5',
  })
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  const toggle = (arr: string[], v: string, fn: (a: string[]) => void) =>
    fn(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  useEffect(() => { api<Track[]>('/onboarding/tracks').then(setTracks).catch((e) => setErr(e.message)) }, [])

  const bmi = +f.weightKg && +f.heightCm ? (+f.weightKg / (+f.heightCm / 100) ** 2).toFixed(1) : null
  const valid = [slugs.length > 0, +f.age >= 10 && +f.heightCm >= 100 && +f.weightKg >= 25, true, true][step]

  const submit = async () => {
    setErr(''); setBusy(true)
    try {
      await api('/onboarding', {
        method: 'POST',
        body: {
          age: +f.age, heightCm: +f.heightCm, weightKg: +f.weightKg, gender: f.gender || undefined,
          dietType: f.dietType, gymGoal: f.gymGoal, gymExperience: f.gymExperience, equipment: f.equipment,
          workStart: f.workStart, workEnd: f.workEnd, wakeTime: f.wakeTime, sleepTime: f.sleepTime,
          hoursBusiness: +f.hoursBusiness, hoursStudy: +f.hoursStudy, targetPackage: f.targetPackage || undefined,
          stressLevel: +f.stressLevel, sleepQuality: +f.sleepQuality, moodBaseline: +f.moodBaseline,
          mentalGoals: mental, trackSlugs: slugs,
        },
      })
      onDone()
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const slider = (k: 'stressLevel' | 'sleepQuality' | 'moodBaseline', label: string, lo: string, hi: string) => (
    <div>
      <label htmlFor={k}>{label}: <b style={{ color: 'var(--text)' }}>{f[k]}</b>/10</label>
      <input id={k} type="range" min={1} max={10} value={f[k]} onChange={(e) => set(k, e.target.value)} />
      <div className="row between muted" style={{ fontSize: '.78rem' }}><span>{lo}</span><span>{hi}</span></div>
    </div>
  )

  return (
    <div className="onb">
      <Logo />
      <div style={{ height: 20 }} />
      <PageHeader title="Let's set up your plan" subtitle="A few quick questions so everything fits you. You can change these later." />

      <div className="stepper" role="list" aria-label="Progress">
        {STEPS.map((s, i) => (
          <div key={s} role="listitem" className={'step ' + (i < step ? 'done' : i === step ? 'current' : '')} aria-current={i === step ? 'step' : undefined}>
            <div className="step-bar" /><span>{i + 1}. {s}</span>
          </div>
        ))}
      </div>

      {step === 0 && (
        <div className="card">
          <div className="section-title"><Icon name="roadmap" /><h2>Career tracks</h2></div>
          <p className="muted">Pick one or more. Each gets its own roadmap.</p>
          <div className="row">
            {tracks.map((t) => (
              <button key={t.id} type="button" aria-pressed={slugs.includes(t.slug)} className={'chip' + (slugs.includes(t.slug) ? ' on' : '')} onClick={() => toggle(slugs, t.slug, setSlugs)}>
                {slugs.includes(t.slug) && <Icon name="check" size={14} />}{t.name}
              </button>
            ))}
          </div>
          <label htmlFor="pkg">Target package (optional)</label>
          <input id="pkg" value={f.targetPackage} onChange={(e) => set('targetPackage', e.target.value)} placeholder="e.g. 20 LPA" />
          <div className="field-hint">Used to shape your roadmap. Salary targets are estimates, not guarantees.</div>
        </div>
      )}

      {step === 1 && (
        <div className="card">
          <div className="section-title"><Icon name="fitness" /><h2>Body & gym</h2></div>
          <div className="grid">
            <div><label htmlFor="age">Age</label><input id="age" type="number" inputMode="numeric" value={f.age} onChange={(e) => set('age', e.target.value)} /></div>
            <div><label htmlFor="h">Height (cm)</label><input id="h" type="number" inputMode="decimal" value={f.heightCm} onChange={(e) => set('heightCm', e.target.value)} /></div>
            <div><label htmlFor="w">Weight (kg)</label><input id="w" type="number" inputMode="decimal" value={f.weightKg} onChange={(e) => set('weightKg', e.target.value)} /></div>
            <div><label htmlFor="g">Gender (optional)</label>
              <select id="g" value={f.gender} onChange={(e) => set('gender', e.target.value)}>
                <option value="">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
              </select></div>
          </div>
          {bmi && <p className="muted" style={{ marginTop: 8 }}>Your BMI: <b style={{ color: 'var(--text)' }}>{bmi}</b></p>}
          <div className="grid" style={{ marginTop: 6 }}>
            <div><label htmlFor="goal">Gym goal</label>
              <select id="goal" value={f.gymGoal} onChange={(e) => set('gymGoal', e.target.value)}>
                <option value="gain">Gain weight / muscle</option><option value="lose">Lose fat</option><option value="maintain">Maintain</option>
              </select></div>
            <div><label htmlFor="exp">Experience</label>
              <select id="exp" value={f.gymExperience} onChange={(e) => set('gymExperience', e.target.value)}>
                <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
              </select></div>
            <div><label htmlFor="eq">Equipment</label>
              <select id="eq" value={f.equipment} onChange={(e) => set('equipment', e.target.value)}>
                <option value="home">Home / bodyweight</option><option value="office-gym">Office gym</option><option value="full-gym">Full gym</option>
              </select></div>
            <div><label htmlFor="diet">Diet type</label>
              <select id="diet" value={f.dietType} onChange={(e) => set('dietType', e.target.value)}>
                <option value="non-veg">Non-vegetarian</option><option value="egg">Eggetarian</option><option value="veg">Vegetarian</option>
              </select></div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card">
          <div className="section-title"><Icon name="clock" /><h2>Your day</h2></div>
          <div className="grid">
            <div><label htmlFor="wake">Wake up</label><input id="wake" type="time" value={f.wakeTime} onChange={(e) => set('wakeTime', e.target.value)} /></div>
            <div><label htmlFor="sleep">Sleep</label><input id="sleep" type="time" value={f.sleepTime} onChange={(e) => set('sleepTime', e.target.value)} /></div>
            <div><label htmlFor="ws">Work starts</label><input id="ws" type="time" value={f.workStart} onChange={(e) => set('workStart', e.target.value)} /></div>
            <div><label htmlFor="we">Work ends</label><input id="we" type="time" value={f.workEnd} onChange={(e) => set('workEnd', e.target.value)} /></div>
            <div><label htmlFor="hb">Business hours / day</label><input id="hb" type="number" step="0.5" min="0" max="8" value={f.hoursBusiness} onChange={(e) => set('hoursBusiness', e.target.value)} /></div>
            <div><label htmlFor="hs">Study hours / day</label><input id="hs" type="number" step="0.5" min="0" max="8" value={f.hoursStudy} onChange={(e) => set('hoursStudy', e.target.value)} /></div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card">
          <div className="section-title"><Icon name="moon" /><h2>Wellbeing check-in</h2></div>
          <p className="muted">Private to you. It helps protect your sleep and recovery in the schedule. This is not medical advice.</p>
          <div className="grid">
            {slider('stressLevel', 'Stress level', 'Calm', 'Very stressed')}
            {slider('sleepQuality', 'Sleep quality', 'Poor', 'Great')}
            {slider('moodBaseline', 'Usual mood', 'Low', 'High')}
          </div>
          <label>What would you like help with?</label>
          <div className="row">
            {MENTAL_GOALS.map((g) => (
              <button key={g} type="button" aria-pressed={mental.includes(g)} className={'chip' + (mental.includes(g) ? ' on' : '')} onClick={() => toggle(mental, g, setMental)}>{g}</button>
            ))}
          </div>
        </div>
      )}

      {err && <div className="err" role="alert">{err}</div>}
      <div className="onb-actions">
        {step > 0 ? <button className="ghost" onClick={() => setStep(step - 1)}>Back</button> : <span />}
        {step < 3
          ? <button disabled={!valid} onClick={() => setStep(step + 1)}>Continue</button>
          : <button disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Finish setup'}</button>}
      </div>
    </div>
  )
}
