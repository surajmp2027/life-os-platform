import { useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, ApiError, getToken, refreshSession, setToken, type Plans } from './api'
import Auth, { ResetPasswordPage, VerifyEmailPage } from './pages/Auth'
import Onboarding from './pages/Onboarding'
import DashboardPage from './pages/DashboardPage'
import Today from './pages/Today'
import RoadmapPage from './pages/RoadmapPage'
import PlansPage from './pages/PlansPage'
import SettingsPage, { applyTheme } from './pages/SettingsPage'
import AdminPage from './pages/AdminPage'
import CodePage, { SharedSnippetPage } from './pages/CodePage'
import ResumePage from './pages/ResumePage'
import Icon from './components/Icon'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Logo, Spinner } from './components/ui'
import { t, useLang } from './lib/i18n'

interface Me { name?: string; email: string; profile?: { onboarded: boolean } | null }

const NAV = [
  { to: '/', key: 'nav.home', icon: 'home', end: true },
  { to: '/today', key: 'nav.today', icon: 'today' },
  { to: '/roadmap', key: 'nav.roadmap', icon: 'roadmap' },
  { to: '/resume', key: 'nav.resume', icon: 'file' },
  { to: '/code', key: 'nav.code', icon: 'code' },
  { to: '/plans', key: 'nav.plans', icon: 'fitness' },
  { to: '/me', key: 'nav.me', icon: 'user' },
]

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

/** Fires a notification when a schedule slot's time arrives (works while the app is open/installed). */
function useReminders(enabled: boolean) {
  const slots = useRef<{ time: string; activity: string }[]>([])
  const fired = useRef(new Set<string>())
  useEffect(() => {
    if (!enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    api<Plans>('/plans').then((p) => {
      const weekend = [0, 6].includes(new Date().getDay())
      slots.current = p.schedule ? (weekend ? p.schedule.weekend : p.schedule.weekday) : []
    }).catch(() => {})
    const tick = () => {
      const now = new Date()
      const hhmm = now.toTimeString().slice(0, 5)
      const key = now.toLocaleDateString('en-CA') + hhmm
      for (const s of slots.current) {
        if (s.time.slice(0, 5) === hhmm && !fired.current.has(key + s.activity)) {
          fired.current.add(key + s.activity)
          new Notification(`${s.time} · ${s.activity}`, { icon: '/icon.svg', tag: 'lifeos' })
        }
      }
    }
    const id = setInterval(tick, 20_000)
    return () => clearInterval(id)
  }, [enabled])
}

export default function App() {
  const loc = useLocation()
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const [unreachable, setUnreachable] = useState(false)
  const online = useOnline()
  const nav = useNavigate()
  const [lang] = useLang()
  const reminders = (() => { try { return localStorage.getItem('lifeos_reminders') === '1' } catch { return false } })()
  useReminders(!!me?.profile?.onboarded && reminders)

  useEffect(() => { try { const t = localStorage.getItem('lifeos_theme'); applyTheme(t === 'auto' ? null : t) } catch { /* ignore */ } }, [])

  const loadMe = async () => {
    try {
      if (!getToken()) await refreshSession()
      if (!getToken()) { setMe(null); setLoading(false); return }
      setMe(await api<Me>('/auth/me')); setUnreachable(false)
    } catch (e) {
      // Only a 401 means logged out. Network trouble must not log the user out.
      if (e instanceof ApiError && e.status === 401) setMe(null)
      else setUnreachable(true)
    }
    setLoading(false)
  }
  useEffect(() => { loadMe() }, [])

  const logout = () => {
    api('/auth/logout', { method: 'POST' }).catch(() => {})
    setToken(null); setMe(null); nav('/')
    // remove cached API responses so the next person on this device cannot read them offline
    try { caches?.delete('api-cache') } catch { /* ignore */ }
  }

  // The admin console has its own login (password + authenticator code) and session
  if (loc.pathname.startsWith('/admin')) return <AdminPage />
  if (loc.pathname.startsWith('/code/shared/')) {
    return (
      <Routes>
        <Route path="/code/shared/:shareId" element={<SharedSnippetPage />} />
      </Routes>
    )
  }
  if (loc.pathname === '/verify') return <VerifyEmailPage onDone={loadMe} />
  if (loc.pathname === '/reset') return <ResetPasswordPage />

  if (loading) return <Spinner />

  const banner = !online && (
    <div className="offline" role="status"><Icon name="info" size={16} /> {t('offline', lang)}</div>
  )

  if (!me && unreachable && getToken()) {
    return (
      <div className="auth-panel" style={{ minHeight: '100vh' }}>
        <div className="card auth-card" style={{ textAlign: 'center' }}>
          <Logo />
          <h2>Can't reach the server</h2>
          <p className="muted">Check your connection. Your saved data is safe.</p>
          <button onClick={() => { setLoading(true); loadMe() }}>Try again</button>
        </div>
      </div>
    )
  }
  if (!me) return <>{banner}<Auth onDone={async () => { await loadMe(); nav('/') }} /></>
  if (!me.profile?.onboarded) return <>{banner}<Onboarding onDone={async () => { await loadMe(); nav('/') }} /></>

  const initial = (me.name || me.email)[0]?.toUpperCase() ?? '?'

  return (
    <div className="app">
      <aside className="sidebar">
        <Logo />
        <nav aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} /> {t(n.key, lang)}</NavLink>
          ))}
        </nav>
        <div className="me">
          <div className="avatar">{initial}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me.name || 'You'}</div>
            <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '.78rem' }}>{me.email}</div>
          </div>
          <button className="ghost sm" onClick={logout} aria-label="Log out" title="Log out" style={{ padding: 6, minHeight: 34 }}><Icon name="logout" size={16} /></button>
        </div>
      </aside>

      <div>
        {banner}
        <div className="topbar"><Logo size={28} /><div className="avatar" style={{ width: 30, height: 30, fontSize: '.85rem' }}>{initial}</div></div>
        <main className="main">
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<DashboardPage online={online} />} />
              <Route path="/today" element={<Today online={online} />} />
              <Route path="/roadmap" element={<RoadmapPage online={online} />} />
              <Route path="/resume" element={<ResumePage online={online} />} />
              <Route path="/code" element={<CodePage />} />
              <Route path="/plans" element={<PlansPage online={online} />} />
              <Route path="/me" element={<SettingsPage email={me.email} onLogout={logout} />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </ErrorBoundary>
        </main>
      </div>

      <nav className="bottomnav" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} size={22} />{t(n.key, lang)}</NavLink>
        ))}
      </nav>
    </div>
  )
}
