import { useEffect, useState } from 'react'
import { api, getToken, setToken } from '../api'
import Icon from '../components/Icon'
import { PageHeader } from '../components/ui'
import { t, useLang, type AppLang } from '../lib/i18n'

export function applyTheme(t: string | null) {
  try {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t
    else delete document.documentElement.dataset.theme
  } catch { /* ignore */ }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)))
}

interface BillingInfo {
  plan: 'free' | 'pro'
  planExpiresAt: string | null
  dailyAiLimit: number
  plans: { id: 'free' | 'pro'; name: string; priceInr: number; dailyAiLimit: number; features: string[] }[]
}

export default function SettingsPage({ email, onLogout }: { email: string; onLogout: () => void }) {
  const [lang, changeLang] = useLang()
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('lifeos_theme') || 'auto' } catch { return 'auto' } })
  const [notif, setNotif] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const [reminders, setReminders] = useState(() => { try { return localStorage.getItem('lifeos_reminders') === '1' } catch { return false } })
  const [pushConfigured, setPushConfigured] = useState(false)
  const [pushActive, setPushActive] = useState(false)
  const [billing, setBilling] = useState<BillingInfo | null>(null)
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    applyTheme(theme === 'auto' ? null : theme)
    try { localStorage.setItem('lifeos_theme', theme) } catch { /* ignore */ }
  }, [theme])

  useEffect(() => {
    api<BillingInfo>('/billing/plan').then(setBilling).catch(() => {})
    api<{ configured: boolean }>('/push/vapid-key').then((r) => setPushConfigured(r.configured)).catch(() => {})
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker.ready.then((reg) => reg.pushManager.getSubscription()).then((s) => setPushActive(!!s)).catch(() => {})
    }
  }, [])

  const toggleReminders = async () => {
    if (!reminders && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission(); setNotif(p)
      if (p !== 'granted') { setMsg('Notifications are blocked in your browser settings.'); return }
    }
    const next = !reminders
    setReminders(next)
    try { localStorage.setItem('lifeos_reminders', next ? '1' : '0') } catch { /* ignore */ }
    setMsg(next ? 'Reminders on. They fire while the app is open or installed.' : 'Reminders off.')
  }

  const toggleServerPush = async () => {
    setMsg('')
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setMsg('Push notifications are not supported in this browser.')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const existing = await reg.pushManager.getSubscription()
      if (existing) {
        await api('/push/subscribe', { method: 'DELETE', body: { endpoint: existing.endpoint } })
        await existing.unsubscribe()
        setPushActive(false)
        setMsg('Server push reminders turned off.')
        return
      }
      const perm = await Notification.requestPermission()
      setNotif(perm)
      if (perm !== 'granted') { setMsg('Notification permission denied.'); return }
      const { publicKey } = await api<{ publicKey: string | null }>('/push/vapid-key')
      if (!publicKey) { setMsg('Server push is not configured on this server.'); return }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) })
      await api('/push/subscribe', { method: 'POST', body: sub.toJSON() })
      setPushActive(true)
      setMsg('Server push reminders enabled! They work even when the app is closed.')
    } catch (e: any) { setMsg(e.message) }
  }

  const switchPlan = async (plan: 'free' | 'pro') => {
    setMsg('')
    try {
      await api('/billing/switch', { method: 'POST', body: { plan } })
      setBilling(await api<BillingInfo>('/billing/plan'))
      setMsg(`Switched to ${plan.toUpperCase()} plan.`)
    } catch (e: any) { setMsg(e.message) }
  }

  const exportData = async () => {
    setMsg('')
    try {
      const res = await fetch('/api/account/export', { credentials: 'include', headers: { Authorization: `Bearer ${getToken()}` } })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = 'life-os-export.json'; a.click()
      URL.revokeObjectURL(a.href)
    } catch (e: any) { setMsg(e.message) }
  }

  const del = async () => {
    setMsg('')
    try { await api('/account', { method: 'DELETE', body: { password: pw } }); setToken(null); onLogout() }
    catch (e: any) { setMsg(e.message) }
  }

  return (
    <>
      <PageHeader title={t('settings.title', lang)} subtitle={email} actions={<button className="ghost sm" onClick={onLogout}><Icon name="logout" size={15} /> {t('settings.logout', lang)}</button>} />

      <div className="card">
        <div className="section-title"><Icon name="book" /><h2>{t('settings.language', lang)}</h2></div>
        <div className="row">
          {([['en', 'English'], ['hi', 'हिन्दी (Hindi)'], ['kn', 'ಕನ್ನಡ (Kannada)']] as [AppLang, string][]).map(([code, label]) => (
            <button key={code} className={'chip' + (lang === code ? ' on' : '')} aria-pressed={lang === code} onClick={() => changeLang(code)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="section-title"><Icon name="sun" /><h2>{t('settings.appearance', lang)}</h2></div>
        <div className="row">
          {[['auto', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([th, l]) => (
            <button key={th} className={'chip' + (theme === th ? ' on' : '')} aria-pressed={theme === th} onClick={() => setTheme(th)}>{l}</button>
          ))}
        </div>
      </div>

      {billing && (
        <div className="card">
          <div className="section-title"><Icon name="sparkles" /><h2>{t('settings.plan', lang)}</h2></div>
          <p className="muted">Current plan: <b>{billing.plan.toUpperCase()}</b> · {billing.dailyAiLimit} AI generations/day</p>
          <div className="grid">
            {billing.plans.map((p) => (
              <div key={p.id} className="card flat" style={{ marginBottom: 0, borderColor: billing.plan === p.id ? 'var(--primary)' : undefined }}>
                <div className="row between"><b>{p.name}</b><span>{p.priceInr === 0 ? 'Free' : `₹${p.priceInr}/mo`}</span></div>
                <ul style={{ paddingLeft: 18, margin: '8px 0' }}>{p.features.map((f) => <li key={f} className="muted">{f}</li>)}</ul>
                <button className={billing.plan === p.id ? 'ghost sm' : 'sm'} disabled={billing.plan === p.id} onClick={() => switchPlan(p.id)}>
                  {billing.plan === p.id ? 'Current plan' : `Switch to ${p.name}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="section-title"><Icon name="bell" /><h2>{t('settings.reminders', lang)}</h2></div>
        <p className="muted">Gym, meals, study and wind-down nudges at the times in your schedule.</p>
        <div className="row">
          <button className={'chip' + (reminders ? ' on' : '')} aria-pressed={reminders} onClick={toggleReminders} disabled={notif === 'unsupported'}>
            {reminders ? 'In-app reminders on' : 'Turn on in-app reminders'}
          </button>
          {pushConfigured && (
            <button className={'chip' + (pushActive ? ' on' : '')} aria-pressed={pushActive} onClick={toggleServerPush}>
              {pushActive ? 'Server push on' : 'Enable server push'}
            </button>
          )}
        </div>
        {notif === 'unsupported' && <p className="muted" style={{ marginTop: 8 }}>This browser doesn't support notifications.</p>}
      </div>

      <div className="card">
        <div className="section-title"><Icon name="shield" /><h2>{t('settings.data', lang)}</h2></div>
        <p className="muted">Your health and journal data is private to you. Download a copy, or delete everything.</p>
        <div className="row"><button className="ghost" onClick={exportData}><Icon name="download" size={16} /> Download my data</button></div>
        {!confirm
          ? <div className="row" style={{ marginTop: 10 }}><button className="ghost" style={{ color: 'var(--bad)' }} onClick={() => setConfirm(true)}><Icon name="trash" size={16} /> Delete my account</button></div>
          : (
            <div className="callout urgent" style={{ marginTop: 12, display: 'block' }}>
              <b>This permanently deletes your account and all data.</b>
              <label htmlFor="delpw" style={{ color: 'var(--text)' }}>Enter your password to confirm</label>
              <input id="delpw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
              <div className="row" style={{ marginTop: 10 }}>
                <button className="danger" disabled={!pw} onClick={del}>Delete forever</button>
                <button className="ghost" onClick={() => { setConfirm(false); setPw('') }}>Cancel</button>
              </div>
            </div>
          )}
        {msg && <div className="callout" role="status" style={{ marginTop: 10 }}>{msg}</div>}
      </div>

      <p className="muted" style={{ textAlign: 'center' }}>Life OS gives general guidance, not medical or mental-health treatment. If you are struggling, please talk to a professional. In India, Tele-MANAS: 14416.</p>
    </>
  )
}
