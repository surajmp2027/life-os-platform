import { useCallback, useEffect, useState } from 'react'
import { api, type AdminStats } from '../api'
import { BarChart, LineChart, Stat } from '../components/Charts'
import Icon from '../components/Icon'
import { Logo, PageHeader } from '../components/ui'

// Admin session lives in sessionStorage (cleared when the tab closes) and is separate from the normal user session
const KEY = 'lifeos_admin_token'
const getTok = () => { try { return sessionStorage.getItem(KEY) } catch { return null } }
const setTok = (t: string | null) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY) } catch { /* ignore */ } }
export const setAdminToken = setTok

type Step = 'login' | 'setup' | 'code'

/** Username/email + password, then authenticator code (with QR enrolment on first login). Used by /admin and the sign-in tab. */
export function AdminLoginFlow({ onDone }: { onDone: (token: string) => void }) {
  const [step, setStep] = useState<Step>('login')
  const [f, setF] = useState({ email: '', password: '' })
  const [code, setCode] = useState('')
  const [mfaToken, setMfaToken] = useState('')
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [pendingToken, setPendingToken] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = await api<{ mfaRequired?: boolean; mfaSetupRequired?: boolean; mfaToken?: string; token?: string }>('/auth/login', { method: 'POST', body: f, token: null })
      if (!r.mfaToken) throw new Error('This account is not an administrator.')
      setMfaToken(r.mfaToken)
      if (r.mfaSetupRequired) {
        setSetup(await api('/auth/mfa/setup', { method: 'POST', body: { mfaToken: r.mfaToken }, token: null }))
        setStep('setup')
      } else setStep('code')
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const verify = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = await api<{ token: string; backupCodes?: string[] }>('/auth/mfa/verify', { method: 'POST', body: { mfaToken, code }, token: null })
      if (r.backupCodes?.length) {
        setBackupCodes(r.backupCodes)
        setPendingToken(r.token)
      } else {
        onDone(r.token)
      }
    } catch (e: any) {
      setErr(e.message)
      if (/expired/i.test(e.message)) setStep('login')
    }
    setBusy(false)
  }

  if (backupCodes) {
    return (
      <div>
        <h2>Save your backup codes</h2>
        <p className="muted">Each code works once if you lose your authenticator app. Store them somewhere safe — they will not be shown again.</p>
        <div className="card" style={{ background: 'var(--bg)', fontFamily: 'monospace', fontSize: '.9rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {backupCodes.map((c) => <div key={c}>{c}</div>)}
        </div>
        <button className="full" style={{ marginTop: 12 }} onClick={() => onDone(pendingToken)}>I saved these codes, continue</button>
      </div>
    )
  }

  if (step === 'login') {
    return (
      <form onSubmit={login}>
        <label htmlFor="aid">Username or email</label>
        <input id="aid" required autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="admin username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <label htmlFor="apw">Password</label>
        <input id="apw" type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        {err && <div className="err" role="alert">{err}</div>}
        <button className="full" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
      </form>
    )
  }
  return (
    <form onSubmit={verify}>
      {step === 'setup' && setup && (
        <>
          <h2>Set up your authenticator</h2>
          <p className="muted">Scan this QR code with Google Authenticator, Authy or 1Password, then enter the 6-digit code to finish.</p>
          <img src={setup.qr} alt="Authenticator QR code" width={200} height={200} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />
          <p className="muted">Can't scan? Enter this key manually:<br /><code style={{ wordBreak: 'break-all' }}>{setup.secret}</code></p>
        </>
      )}
      {step === 'code' && <><h2>Two-step verification</h2><p className="muted">Enter the 6-digit code from your authenticator app, or an 11-character backup code.</p></>}
      <label htmlFor="acode">Authenticator or backup code</label>
      <input id="acode" autoComplete="one-time-code" maxLength={12} required autoFocus placeholder="123456 or a1b2c-d3e4f" value={code} onChange={(e) => setCode(e.target.value.trim())} />
      {err && <div className="err" role="alert">{err}</div>}
      <button className="full" disabled={busy || code.length < 6}>{busy ? 'Verifying…' : 'Verify'}</button>
      <p className="auth-switch"><button type="button" onClick={() => { setStep('login'); setCode(''); setErr('') }}>Back</button></p>
    </form>
  )
}

function AdminLogin({ onDone }: { onDone: (token: string) => void }) {
  return (
    <div className="auth-panel" style={{ minHeight: '100vh' }}>
      <div className="auth-card">
        <div className="row" style={{ marginBottom: 24 }}><Logo /><span className="admin-badge"><Icon name="lock" size={11} /> Admin</span></div>
        <h1>Admin sign in</h1>
        <p className="muted">Password and authenticator code required.</p>
        <AdminLoginFlow onDone={onDone} />
      </div>
    </div>
  )
}

interface UserRow { id: string; email: string; name?: string; createdAt: string; lastLoginAt?: string; disabled: boolean; onboarded: boolean; _count: { roadmaps: number; logs: number } }
interface KRow { id: string; kind: string; track?: string; title: string; tags: string[] }

function Overview({ token }: { token: string }) {
  const [s, setS] = useState<AdminStats | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { api<AdminStats>('/admin/stats', { token }).then(setS).catch((e) => setErr(e.message)) }, [token])
  if (!s) return <p className="muted">{err || 'Loading…'}</p>
  const t = s.totals
  return (
    <>
      <div className="stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Stat icon="users" label="Users" value={t.users} sub={`${t.active7} active in 7 days`} />
        <Stat icon="checkcircle" label="Onboarded" value={`${t.onboardingRatePct}%`} sub={`${t.onboarded} users`} />
        <Stat icon="roadmap" label="Roadmaps" value={t.roadmaps} sub={`${t.topicCompletionPct}% topics done`} />
        <Stat icon="book" label="Quiz accuracy" value={t.quizAccuracyPct == null ? '–' : `${t.quizAccuracyPct}%`} sub={`${t.quizAttempts} answers`} />
        <Stat icon="sparkles" label="AI calls (14d)" value={s.aiTotals14d.calls} sub={`${s.aiTotals14d.tokens.toLocaleString()} tokens`} />
        <Stat icon="database" label="RAG knowledge" value={s.rag.knowledgeChunks} sub={`${s.rag.sharedQaTopics} shared Q&A topics`} />
      </div>
      <div className="grid" style={{ marginBottom: 16 }}>
        <div className="card"><LineChart data={s.signups} label="Signups (30 days)" /></div>
        <div className="card"><BarChart data={s.aiUsage.map((a) => ({ label: a.date.slice(5), value: a.calls }))} label="AI calls per day" color="var(--warn)" /></div>
        <div className="card"><BarChart data={s.aiUsage.map((a) => ({ label: a.date.slice(5), value: a.tokens }))} label="Tokens per day" color="var(--ok)" /></div>
      </div>
      <div className="card">
        <h2>Track popularity</h2>
        {s.trackPopularity.length === 0 && <p className="muted">No data yet.</p>}
        <div className="scroll"><table><tbody>{s.trackPopularity.map((x) => <tr key={x.track}><td>{x.track}</td><td>{x.users}</td></tr>)}</tbody></table></div>
      </div>
      <p className="muted">Admins see aggregates and basic account info only. Journals, weights, moods and health answers are never shown here.</p>
    </>
  )
}

function Users({ token }: { token: string }) {
  const [rows, setRows] = useState<UserRow[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(() => {
    api<{ users: UserRow[]; pages: number }>(`/admin/users?page=${page}&q=${encodeURIComponent(q)}`, { token })
      .then((r) => { setRows(r.users); setPages(r.pages) }).catch((e) => setErr(e.message))
  }, [token, page, q])
  useEffect(() => { load() }, [load])
  const toggle = async (u: UserRow) => {
    if (!confirm(`${u.disabled ? 'Enable' : 'Disable'} ${u.email}?`)) return
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled }, token }); load() } catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="card">
      <input placeholder="Search by email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
      {err && <div className="err">{err}</div>}
      <div className="scroll"><table>
        <thead><tr><th>Email</th><th>Joined</th><th>Last login</th><th>Setup</th><th>Roadmaps</th><th>Logs</th><th /></tr></thead>
        <tbody>{rows.map((u) => (
          <tr key={u.id}>
            <td>{u.email}{u.disabled && <span className="tag" style={{ marginLeft: 6, color: 'var(--bad)' }}>disabled</span>}</td>
            <td>{u.createdAt.slice(0, 10)}</td><td>{u.lastLoginAt?.slice(0, 10) ?? '–'}</td>
            <td>{u.onboarded ? 'done' : 'pending'}</td><td>{u._count.roadmaps}</td><td>{u._count.logs}</td>
            <td><button className="ghost" onClick={() => toggle(u)}>{u.disabled ? 'Enable' : 'Disable'}</button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
        <span className="muted">Page {page} of {pages}</span>
        <button className="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  )
}

function Knowledge({ token }: { token: string }) {
  const [rows, setRows] = useState<KRow[]>([])
  const [f, setF] = useState({ kind: 'roadmap', track: '', tags: '', title: '', text: '' })
  const [err, setErr] = useState('')
  const load = useCallback(() => { api<KRow[]>('/admin/knowledge', { token }).then(setRows).catch((e) => setErr(e.message)) }, [token])
  useEffect(() => { load() }, [load])
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    try {
      await api('/admin/knowledge', { method: 'POST', token, body: { kind: f.kind, track: f.track || undefined, tags: f.tags.split(',').map((x) => x.trim()).filter(Boolean), title: f.title, text: f.text } })
      setF({ ...f, title: '', text: '', tags: '' }); load()
    } catch (e: any) { setErr(e.message) }
  }
  const del = async (r: KRow) => { if (confirm(`Delete "${r.title}"?`)) { await api(`/admin/knowledge/${r.id}`, { method: 'DELETE', token }).catch((e) => setErr(e.message)); load() } }
  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Add knowledge chunk</h2>
        <p className="muted">Short, factual chunks (under about 900 characters) are retrieved per request, which keeps prompts and token use small.</p>
        <div className="grid">
          <div><label>Kind</label><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{['roadmap', 'gym', 'diet', 'schedule', 'interview'].map((k) => <option key={k}>{k}</option>)}</select></div>
          <div><label>Track slug (optional)</label><input value={f.track} onChange={(e) => setF({ ...f, track: e.target.value })} placeholder="data-engineering" /></div>
        </div>
        <label>Title</label><input required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <label>Tags (comma separated)</label><input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} />
        <label>Text</label><textarea required minLength={20} rows={4} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        {err && <div className="err">{err}</div>}
        <div style={{ marginTop: 10 }}><button>Add</button></div>
      </form>
      <div className="card">
        <h2>{rows.length} chunks</h2>
        <div className="scroll"><table><tbody>{rows.map((r) => (
          <tr key={r.id}><td><span className="tag">{r.kind}</span></td><td>{r.title}<div className="muted">{r.track ?? 'all tracks'} · {r.tags.join(', ')}</div></td><td><button className="ghost" onClick={() => del(r)}>Delete</button></td></tr>
        ))}</tbody></table></div>
      </div>
    </>
  )
}

function Audit({ token }: { token: string }) {
  const [rows, setRows] = useState<{ id: string; action: string; target?: string; createdAt: string }[]>([])
  useEffect(() => { api<typeof rows>('/admin/audit', { token }).then(setRows).catch(() => {}) }, [token])
  return (
    <div className="card"><h2>Admin actions</h2>
      {rows.length === 0 && <p className="muted">Nothing yet.</p>}
      <div className="scroll"><table><tbody>{rows.map((r) => <tr key={r.id}><td>{r.createdAt.slice(0, 16).replace('T', ' ')}</td><td>{r.action}</td><td>{r.target}</td></tr>)}</tbody></table></div>
    </div>
  )
}

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(getTok())
  const [tab, setTab] = useState<'overview' | 'users' | 'knowledge' | 'audit'>('overview')
  const done = (t: string) => { setTok(t); setToken(t) }
  const logout = () => { setTok(null); setToken(null) }
  if (!token) return <AdminLogin onDone={done} />
  return (
    <div className="main" style={{ paddingBottom: 48 }}>
      <div className="row between" style={{ marginBottom: 18 }}>
        <div className="row"><Logo size={30} /><span className="admin-badge"><Icon name="shield" size={11} /> Admin</span></div>
        <button className="ghost sm" onClick={logout}><Icon name="logout" size={15} /> Sign out</button>
      </div>
      <PageHeader title="Platform overview" subtitle="Aggregate platform health. No personal health data is shown here." />
      <div className="tabs-row" role="tablist">
        {(['overview', 'users', 'knowledge', 'audit'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {tab === 'overview' && <Overview token={token} />}
      {tab === 'users' && <Users token={token} />}
      {tab === 'knowledge' && <Knowledge token={token} />}
      {tab === 'audit' && <Audit token={token} />}
    </div>
  )
}
