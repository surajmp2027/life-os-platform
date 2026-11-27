import { useState } from 'react'
import { api } from '../api'

export function FeedbackBar({ kind, refId = '' }: { kind: 'roadmap' | 'gym' | 'diet' | 'schedule' | 'qa'; refId?: string }) {
  const [rating, setRating] = useState<1 | -1 | null>(null)
  const [saved, setSaved] = useState(false)

  const rate = async (r: 1 | -1) => {
    setRating(r)
    try {
      await api('/feedback', { method: 'POST', body: { kind, refId, rating: r } })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch { /* ignore */ }
  }

  return (
    <div className="row" style={{ gap: 6, marginTop: 8, alignItems: 'center' }}>
      <span className="muted" style={{ fontSize: '.82rem' }}>Helpful?</span>
      <button type="button" className={'chip' + (rating === 1 ? ' on' : '')} aria-pressed={rating === 1} onClick={() => rate(1)}>Yes</button>
      <button type="button" className={'chip' + (rating === -1 ? ' on' : '')} aria-pressed={rating === -1} onClick={() => rate(-1)}>No</button>
      {saved && <span className="muted" style={{ fontSize: '.8rem' }}>Thanks!</span>}
    </div>
  )
}
