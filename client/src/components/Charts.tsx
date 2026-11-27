import type { Point } from '../api'
import Icon from './Icon'

/** Dependency-free responsive SVG charts. */
export function LineChart({ data, label, unit = '', color = 'var(--accent)', min, max }: { data: Point[]; label: string; unit?: string; color?: string; min?: number; max?: number }) {
  if (data.length < 2) {
    return <div className="muted">{label}: log at least 2 days to see a trend.</div>
  }
  const W = 320, H = 110, P = 8
  const vals = data.map((d) => d.value)
  const lo = min ?? Math.min(...vals), hi = max ?? Math.max(...vals)
  const span = hi - lo || 1
  const x = (i: number) => P + (i * (W - 2 * P)) / (data.length - 1)
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P)
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ')
  const last = data[data.length - 1]
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="row between" style={{ marginBottom: 6 }}>
        <b>{label}</b><span className="muted">{last.value}{unit} · {data[0].date.slice(5)} → {last.date.slice(5)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${label} trend, latest ${last.value}${unit}`}>
        <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => <circle key={d.date} cx={x(i)} cy={y(d.value)} r={data.length > 20 ? 0 : 3} fill={color} />)}
        <circle cx={x(data.length - 1)} cy={y(last.value)} r="4" fill={color} />
      </svg>
    </figure>
  )
}

export function BarChart({ data, label, color = 'var(--accent)' }: { data: { label: string; value: number }[]; label: string; color?: string }) {
  const W = 320, H = 110, P = 16
  const hi = Math.max(1, ...data.map((d) => d.value))
  const bw = (W - 2 * P) / data.length
  return (
    <figure style={{ margin: 0 }}>
      <figcaption><b>{label}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H + 14}`} width="100%" role="img" aria-label={label}>
        {data.map((d, i) => {
          const h = (d.value / hi) * (H - P)
          return (
            <g key={d.label}>
              <rect x={P + i * bw + 2} y={H - h} width={Math.max(1, bw - 4)} height={h} rx="3" fill={color}><title>{d.label}: {d.value}</title></rect>
            </g>
          )
        })}
        <text x={P} y={H + 12} fontSize="9" fill="var(--muted)">{data[0]?.label}</text>
        <text x={W - P} y={H + 12} fontSize="9" fill="var(--muted)" textAnchor="end">{data[data.length - 1]?.label}</text>
      </svg>
    </figure>
  )
}

/** 12 weeks x 7 days activity grid, GitHub style. */
export function Heatmap({ dates }: { dates: string[] }) {
  const set = new Set(dates)
  const today = new Date()
  const cells: { d: string; on: boolean }[] = []
  for (let i = 83; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i)
    const k = d.toLocaleDateString('en-CA')
    cells.push({ d: k, on: set.has(k) })
  }
  return (
    <div role="img" aria-label="Activity over the last 12 weeks" style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gridAutoFlow: 'column', gap: 3 }}>
      {cells.map((c) => (
        <div key={c.d} title={c.d} style={{ aspectRatio: '1', borderRadius: 3, background: c.on ? 'var(--ok)' : 'var(--bg)', border: '1px solid var(--line)' }} />
      ))}
    </div>
  )
}

export function Stat({ label, value, sub, icon = "activity" }: { label: string; value: React.ReactNode; sub?: string; icon?: string }) {
  return (
    <div className="stat">
      <div className="stat-top"><span>{label}</span><span className="stat-ico"><Icon name={icon} size={16} /></span></div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function Alerts({ flags }: { flags: { level: string; message: string }[] }) {
  if (!flags.length) return null
  return (
    <>
      {flags.map((f, i) => (
        <div key={i} role="alert" className={"callout " + (f.level === "urgent" ? "urgent" : "warn")}>
          <Icon name={f.level === "urgent" ? "alert" : "info"} size={18} />
          <div><b>{f.level === "urgent" ? "Important" : "Heads up"}</b><br /><span>{f.message}</span></div>
        </div>
      ))}
    </>
  )
}
