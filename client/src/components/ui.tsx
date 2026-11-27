import Icon from './Icon'

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  )
}

export function Empty({ icon = 'sparkles', title, children }: { icon?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={22} /></div>
      <b>{title}</b>
      {children && <p className="muted">{children}</p>}
    </div>
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <div className="spinner-wrap" role="status" aria-live="polite"><span className="spinner" /><span className="muted">{label}…</span></div>
}

export function SkeletonCards({ n = 3 }: { n?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <div key={i} className="card skeleton" style={{ height: 96 }} />)}</>
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="var(--primary)" />
        <circle cx="16" cy="16" r="8" fill="none" stroke="var(--on-primary)" strokeWidth="3" />
        <circle cx="16" cy="16" r="2.6" fill="var(--on-primary)" />
      </svg>
      <span>Life OS</span>
    </span>
  )
}
