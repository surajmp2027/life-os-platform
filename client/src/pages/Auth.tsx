import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, setToken } from '../api'
import { AdminLoginFlow, setAdminToken } from './AdminPage'
import Icon from '../components/Icon'
import { Logo } from '../components/ui'

const FEATURES = [
  { icon: 'roadmap', title: 'A roadmap for your target job', text: 'Pick your tracks and package. Get a phased syllabus with topics, quizzes and interview Q&A.' },
  { icon: 'fitness', title: 'Gym and diet that fit together', text: 'Training and nutrition plans built from your body, goal and schedule, with safety limits.' },
  { icon: 'activity', title: 'Track what matters daily', text: 'Study, business work, workouts, meals, sleep and mood in one honest dashboard.' },
]

export function VerifyEmailPage({ onDone }: { onDone: () => void }) {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [status, setStatus] = useState<'loading' | 'ok' | 'err'>('loading')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    const token = params.get('token') || ''
    if (!token) { setStatus('err'); setMsg('Missing verification token.'); return }
    api('/auth/verify-email', { method: 'POST', body: { token }, token: null })
      .then(() => { setStatus('ok'); onDone() })
      .catch((e: any) => { setStatus('err'); setMsg(e.message) })
  }, [params, onDone])

  return (
    <div className="auth-panel" style={{ minHeight: '100vh' }}>
      <div className="auth-card">
        <Logo />
        <h1>Email verification</h1>
        {status === 'loading' && <p className="muted">Verifying your email…</p>}
        {status === 'ok' && <div className="callout" role="status"><Icon name="check" size={18} /><span>Your email is confirmed!</span></div>}
        {status === 'err' && <div className="err" role="alert">{msg}</div>}
        <button className="full" style={{ marginTop: 14 }} onClick={() => nav('/')}>Continue to Life OS</button>
      </div>
    </div>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api('/auth/reset', { method: 'POST', body: { token: params.get('token') || '', password }, token: null })
      setDone(true)
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <div className="auth-panel" style={{ minHeight: '100vh' }}>
      <div className="auth-card">
        <Logo />
        <h1>Reset password</h1>
        {done ? (
          <>
            <div className="callout" role="status"><Icon name="check" size={18} /><span>Password updated. Please log in with your new password.</span></div>
            <button className="full" style={{ marginTop: 14 }} onClick={() => nav('/')}>Back to sign in</button>
          </>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="newpw">New password</label>
            <input id="newpw" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="field-hint">At least 8 characters.</div>
            {err && <div className="err" role="alert">{err}</div>}
            <button className="full" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function Auth({ onDone }: { onDone: () => void }) {
  const nav = useNavigate()
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [notice, setNotice] = useState('')
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login')
  const [f, setF] = useState({ name: '', email: '', password: '', consent: false })
  const [showPrivacy, setShowPrivacy] = useState(false)
  const [err, setErr] = useState('')
  const [okMsg, setOkMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setOkMsg(''); setBusy(true)
    try {
      if (mode === 'forgot') {
        const r = await api<{ message: string }>('/auth/forgot', { method: 'POST', body: { email: f.email }, token: null })
        setOkMsg(r.message)
      } else {
        const body = mode === 'register' ? f : { email: f.email, password: f.password }
        const r = await api<{ token?: string; mfaToken?: string }>(`/auth/${mode}`, { method: 'POST', body })
        if (r.mfaToken) { setRole('admin'); setNotice('That is an administrator account. Sign in here with your password and authenticator code.'); setBusy(false); return }
        setToken(r.token!); onDone()
      }
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <div className="auth">
      <section className="auth-brand" aria-hidden="false">
        <Logo size={36} />
        <div>
          <h2>Build your career and your health, together.</h2>
          <p>One calm place to plan your learning, train smart, eat well and protect your sleep.</p>
          <ul>
            {FEATURES.map((x) => (
              <li key={x.title}>
                <span className="bi"><Icon name={x.icon} size={18} /></span>
                <span><b>{x.title}</b><br /><span style={{ opacity: .8, fontSize: '.92rem' }}>{x.text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <small>General guidance, not medical advice.</small>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <Logo />
          <div className="tabs-row" role="tablist" aria-label="Sign in as" style={{ width: '100%', marginBottom: 20 }}>
            {([['user', 'User'], ['admin', 'Admin']] as const).map(([r, l]) => (
              <button key={r} type="button" role="tab" aria-selected={role === r} className={role === r ? 'on' : ''} style={{ flex: 1 }}
                onClick={() => { setRole(r); setErr(''); setNotice(''); setOkMsg('') }}>{r === 'admin' && <Icon name="lock" size={14} />}{l}</button>
            ))}
          </div>
          {role === 'admin' ? (
            <>
              <h1>Admin sign in</h1>
              <p className="muted">Password and authenticator code required.</p>
              {notice && <div className="callout warn" role="status"><Icon name="info" size={18} /><span>{notice}</span></div>}
              <AdminLoginFlow onDone={(t) => { setAdminToken(t); nav('/admin') }} />
            </>
          ) : (<>
          <h1>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : 'Reset password'}</h1>
          <p className="muted">{mode === 'login' ? 'Log in to continue your plan.' : mode === 'register' ? 'Takes about two minutes to set up.' : 'We will send a one-hour reset link to your email.'}</p>
          <form onSubmit={submit} noValidate={false}>
            {mode === 'register' && (
              <>
                <label htmlFor="name">Name</label>
                <input id="name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </>
            )}
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" placeholder="you@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            {mode !== 'forgot' && (
              <>
                <label htmlFor="password">Password</label>
                <input id="password" type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                {mode === 'register' && <div className="field-hint">At least 8 characters.</div>}
              </>
            )}
            {mode === 'register' && (
              <div style={{ marginTop: 12 }}>
                <label className="row" style={{ gap: 8, alignItems: 'flex-start', margin: 0, cursor: 'pointer', fontWeight: 400 }}>
                  <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} style={{ width: 'auto', marginTop: 3 }} />
                  <span style={{ fontSize: '.88rem' }}>
                    I agree to the <button type="button" className="ghost sm" style={{ padding: '0 4px', display: 'inline' }} onClick={() => setShowPrivacy(!showPrivacy)}>Privacy Policy</button> and consent to storing my fitness, mood, and study logs.
                  </span>
                </label>
                {showPrivacy && (
                  <div className="callout" style={{ marginTop: 8, fontSize: '.82rem', display: 'block' }}>
                    <b>Privacy &amp; Health Data Policy (v2026-11)</b><br />
                    • Life OS stores your profile, body measurements, mood, sleep, and study logs to personalize your plans.<br />
                    • Only computed summaries (never raw journals or personal identifiers) are sent to the configured AI provider.<br />
                    • Admins see aggregate counts only, never your journals, weight, or mood.<br />
                    • You can export or permanently delete all your data anytime in Settings.
                  </div>
                )}
              </div>
            )}
            {err && <div className="err" role="alert">{err}</div>}
            {okMsg && <div className="callout" role="status" style={{ marginTop: 10 }}><Icon name="check" size={18} /><span>{okMsg}</span></div>}
            <button className="full" style={{ marginTop: 14 }} disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : mode === 'register' ? 'Create account' : 'Send reset link'}</button>
          </form>
          <p className="auth-switch muted">
            {mode === 'login' && (
              <>
                <button type="button" onClick={() => { setMode('forgot'); setErr(''); setOkMsg('') }}>Forgot password?</button>
                {' · '}
                <button type="button" onClick={() => { setMode('register'); setErr(''); setOkMsg('') }}>Create an account</button>
              </>
            )}
            {mode !== 'login' && (
              <button type="button" onClick={() => { setMode('login'); setErr(''); setOkMsg('') }}>Back to log in</button>
            )}
          </p>
          </>)}
        </div>
      </section>
    </div>
  )
}
