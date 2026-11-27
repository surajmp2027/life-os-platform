import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { Empty, PageHeader } from '../components/ui'
import { FeedbackBar } from '../components/FeedbackBar'
import { api, type JobStatus, type Phase, type Question, type Roadmap, type Topic, type Track } from '../api'
import { challenges } from '../data/challenges'

const NEXT: Record<Topic['status'], Topic['status']> = { not_started: 'in_progress', in_progress: 'done', done: 'not_started' }
const ICON = { not_started: 'circle', in_progress: 'half', done: 'checkcircle' }
const LABEL = { not_started: 'Not started', in_progress: 'In progress', done: 'Done' }

function QuestionCard({ q }: { q: Question }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [result, setResult] = useState<{ correct: boolean; answer: string } | null>(null)
  const [show, setShow] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')

  const submit = async (body: { selected?: string; selfCorrect?: boolean }) => {
    setErr('')
    try { return await api<{ correct: boolean; answer: string }>(`/roadmaps/questions/${q.id}/attempt`, { method: 'POST', body }) }
    catch (e: any) { setErr(e.message); return null }
  }
  const pick = async (o: string) => {
    if (result) return
    setPicked(o)
    const r = await submit({ selected: o }); if (r) setResult(r)
  }
  const selfGrade = async (ok: boolean) => { if (await submit({ selfCorrect: ok })) setDone(true) }

  return (
    <div className="card" style={{ background: 'var(--bg)' }}>
      <span className="tag">{q.type}</span> <b>{q.question}</b>
      {q.type === 'quiz' && q.options.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {q.options.map((o) => {
            const isRight = result && o.trim().toLowerCase() === result.answer.trim().toLowerCase()
            const isWrong = result && picked === o && !result.correct
            return (
              <button key={o} className="ghost" disabled={!!result} onClick={() => pick(o)}
                style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, borderColor: isRight ? 'var(--ok)' : isWrong ? 'var(--bad)' : undefined }}>
                {isRight ? '✓ ' : isWrong ? '✗ ' : ''}{o}
              </button>
            )
          })}
          {result && <p style={{ color: result.correct ? 'var(--ok)' : 'var(--bad)' }}>{result.correct ? 'Correct' : `Not quite. Answer: ${result.answer}`}</p>}
        </div>
      )}
      {q.type === 'interview' && (
        <>
          <div style={{ marginTop: 8 }}>
            <button className="ghost" onClick={() => setShow(!show)}>{show ? 'Hide answer' : 'Show answer'}</button>
          </div>
          {show && (
            <>
              <p>{q.answer}</p>
              {!done
                ? <div className="row"><span className="muted">Did you get it?</span>
                    <button className="ghost" onClick={() => selfGrade(true)}>Yes</button>
                    <button className="ghost" onClick={() => selfGrade(false)}>Not yet</button></div>
                : <p className="muted">Recorded.</p>}
            </>
          )}
        </>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  )
}

function TopicRow({ t, online, onStatus, onEdit, onDelete }: {
  t: Topic; online: boolean
  onStatus: (s: Topic['status']) => void; onEdit: (title: string, details: string) => void; onDelete: () => void
}) {
  const [qs, setQs] = useState<Question[] | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(t.title)
  const [details, setDetails] = useState(t.details ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const loadQs = async () => {
    setOpen(!open)
    if (qs || open) return
    setBusy(true); setErr('')
    try { setQs(await api<Question[]>(`/roadmaps/topics/${t.id}/questions`)) } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '12px 0' }}>
      {editing ? (
        <div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Topic title" />
          <textarea rows={2} style={{ marginTop: 6 }} value={details} onChange={(e) => setDetails(e.target.value)} aria-label="Topic details" />
          <div className="row" style={{ marginTop: 6 }}>
            <button disabled={!title.trim()} onClick={() => { onEdit(title.trim(), details.trim()); setEditing(false) }}>Save</button>
            <button className="ghost" onClick={() => { setEditing(false); setTitle(t.title); setDetails(t.details ?? '') }}>Cancel</button>
            <button className="ghost" style={{ color: 'var(--bad)' }} onClick={() => { if (confirm('Delete this topic?')) onDelete() }}><Icon name="trash" size={15} /> Delete</button>
          </div>
        </div>
      ) : (
        <div className="topic" style={{ border: 0, padding: 0 }}>
          <button className={'ghost status ' + t.status} aria-label={`${LABEL[t.status]}. Tap to change`} title={LABEL[t.status]} onClick={() => onStatus(NEXT[t.status])}><Icon name={ICON[t.status]} size={20} /></button>
          <div className="body">
            <b>{t.title}</b> {t.weeks && <span className="tag">wk {t.weeks}</span>}
            {t.details && <div className="muted">{t.details}</div>}
            {t.resources.length > 0 && <div className="muted">Resources: {t.resources.join(' · ')}</div>}
          </div>
          <div className="actions">
            {(() => {
              const lower = t.title.toLowerCase()
              const match = challenges.find((c) => c.topicKeywords?.some((kw) => lower.includes(kw)))
              return match ? <Link to={`/code?challenge=${match.id}`} className="ghost sm" style={{ textDecoration: 'none' }}>Practice</Link> : null
            })()}
            <button className="ghost sm" aria-label="Edit topic" onClick={() => setEditing(true)}><Icon name="edit" size={14} /></button>
            <button className="ghost sm" onClick={loadQs} disabled={!online && !qs}>Q&amp;A</button>
          </div>
        </div>
      )}
      {open && (
        <div style={{ marginTop: 8, paddingLeft: 12 }}>
          {busy && <p className="muted">Loading questions…</p>}
          {err && <div className="err">{err}</div>}
          {qs?.map((q) => <QuestionCard key={q.id} q={q} />)}
        </div>
      )}
    </div>
  )
}

function AddTopic({ phaseId, onAdded }: { phaseId: string; onAdded: () => void }) {
  const [title, setTitle] = useState('')
  const [err, setErr] = useState('')
  const add = async () => {
    setErr('')
    try { await api(`/roadmaps/phases/${phaseId}/topics`, { method: 'POST', body: { title: title.trim() } }); setTitle(''); onAdded() }
    catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <input style={{ flex: 1, minWidth: 160 }} placeholder="Add your own topic" value={title} onChange={(e) => setTitle(e.target.value)} />
      <button className="ghost sm" disabled={!title.trim()} onClick={add}><Icon name="plus" size={15} /> Add</button>
      {err && <span className="err">{err}</span>}
    </div>
  )
}

export default function RoadmapPage({ online }: { online: boolean }) {
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([])
  const [tracks, setTracks] = useState<Track[]>([])
  const [mine, setMine] = useState<string[]>([])
  const [weak, setWeak] = useState<{ id: string; title: string; accuracy: number; attempts: number }[]>([])
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState('')
  const [job, setJob] = useState<JobStatus | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [r, t, me, w] = await Promise.all([
        api<Roadmap[]>('/roadmaps'), api<Track[]>('/onboarding/tracks'),
        api<{ tracks: { track: Track }[]; profile?: { targetPackage?: string } }>('/auth/me'),
        api<typeof weak>('/roadmaps/weak-topics'),
      ])
      setRoadmaps(r); setTracks(t); setMine(me.tracks.map((x) => x.track.slug)); setWeak(w)
      setTarget((cur) => cur || me.profile?.targetPackage || '')
    } catch (e: any) { setErr(e.message) }
  }, [])
  useEffect(() => { load() }, [load])

  const generate = async (slug: string) => {
    setBusy(slug); setErr(''); setJob(null)
    try {
      const { jobId } = await api<{ jobId: string }>('/roadmaps/generate', { method: 'POST', body: { trackSlug: slug, targetPackage: target || undefined } })
      while (true) {
        const j = await api<JobStatus>(`/jobs/${jobId}`)
        setJob(j)
        if (j.status === 'done') { await load(); break }
        if (j.status === 'failed') { setErr(j.error || 'Generation failed.'); break }
        await new Promise((r) => setTimeout(r, 1200))
      }
    } catch (e: any) { setErr(e.message) }
    setBusy(''); setJob(null)
  }

  const regenPhase = async (p: Phase) => {
    if (!confirm('Replace the topics you have not finished in this phase? Completed topics are kept.')) return
    setBusy(p.id); setErr('')
    try { await api(`/roadmaps/phases/${p.id}/regenerate`, { method: 'POST' }); await load() } catch (e: any) { setErr(e.message) }
    setBusy('')
  }

  const patch = async (topicId: string, body: Partial<Topic>, optimistic?: Partial<Topic>) => {
    if (optimistic) {
      setRoadmaps((rs) => rs.map((r) => {
        const phases = r.phases.map((p) => ({ ...p, topics: p.topics.map((x) => (x.id === topicId ? { ...x, ...optimistic } : x)) }))
        const all = phases.flatMap((p) => p.topics); const done = all.filter((x) => x.status === 'done').length
        return { ...r, phases, progress: { done, total: all.length, percent: all.length ? Math.round((done / all.length) * 100) : 0 } }
      }))
    }
    try { await api(`/roadmaps/topics/${topicId}`, { method: 'PATCH', body }) }
    catch (e: any) { setErr(e.message + ' Your change was not saved.'); load() }
  }
  const remove = async (id: string) => { try { await api(`/roadmaps/topics/${id}`, { method: 'DELETE' }); await load() } catch (e: any) { setErr(e.message) } }

  const name = (slug: string) => tracks.find((t) => t.slug === slug)?.name ?? slug
  const missing = mine.filter((s) => !roadmaps.some((r) => r.trackSlug === s))

  return (
    <>
      <PageHeader title="Roadmap" subtitle="Your syllabus, topic by topic, with quizzes and interview practice." />
      <div className="card">
        <label htmlFor="tp">Target package</label>
        <input id="tp" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 20 LPA" />
        <p className="muted">Salary targets are estimates, not guarantees. The roadmap is built from a curated syllabus and adapted to your time and goal.</p>
        <div className="row">
          {missing.map((s) => (
            <button key={s} disabled={!online || !!busy} onClick={() => generate(s)}>
              <Icon name="sparkles" size={16} />{busy === s ? 'Generating…' : `Generate: ${name(s)}`}
            </button>
          ))}
        </div>
        {!online && <p className="muted">Needs internet to generate.</p>}
        {job && (
          <div style={{ marginTop: 12 }}>
            <div className="row between"><span className="muted">{job.step || 'Working…'}</span><span className="muted">{job.progress}%</span></div>
            <div className="bar"><div style={{ width: job.progress + '%' }} /></div>
          </div>
        )}
        {err && <div className="err" role="alert">{err}</div>}
      </div>

      {weak.length > 0 && (
        <div className="callout warn" style={{ display: 'block' }}>
          <b>Revise these</b>
          <p className="muted">Topics where your quiz accuracy is below 60%.</p>
          <ul>{weak.map((w) => <li key={w.id}>{w.title} <span className="muted">· {w.accuracy}% over {w.attempts} answers</span></li>)}</ul>
        </div>
      )}

      {roadmaps.map((r) => (
        <div className="card" key={r.id}>
          <div className="row between">
            <h2>{name(r.trackSlug)} <span className="muted" style={{ fontWeight: 400 }}>· {r.targetPackage}</span></h2>
            <span>{r.progress.done}/{r.progress.total} · {r.progress.percent}%</span>
          </div>
          <div className="bar"><div style={{ width: r.progress.percent + '%' }} /></div>
          {r.summary && <p className="muted">{r.summary}</p>}
          {r.phases.map((p, i) => (
            <details key={p.id} open={i === 0} style={{ marginTop: 12 }}>
              <summary><b>{p.title}</b> <span className="muted">· {p.topics.filter((t) => t.status === 'done').length}/{p.topics.length}</span></summary>
              <p className="muted">{p.goal}{p.milestone ? ` Milestone: ${p.milestone}` : ''}</p>
              {p.topics.map((t) => (
                <TopicRow key={t.id + t.title + (t.details ?? '')} t={t} online={online}
                  onStatus={(s) => patch(t.id, { status: s }, { status: s })}
                  onEdit={(title, details) => patch(t.id, { title, details }, { title, details })}
                  onDelete={() => remove(t.id)} />
              ))}
              <AddTopic phaseId={p.id} onAdded={load} />
              <div style={{ marginTop: 8 }}>
                <button className="ghost" disabled={!online || !!busy} onClick={() => regenPhase(p)}>{busy === p.id ? 'Regenerating…' : 'Regenerate this phase'}</button>
              </div>
            </details>
          ))}
          {r.checklist.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary><b>Before you apply</b></summary>
              <ul>{r.checklist.map((c) => <li key={c}>{c}</li>)}</ul>
            </details>
          )}
          <FeedbackBar kind="roadmap" refId={r.id} />
        </div>
      ))}
      {roadmaps.length === 0 && missing.length === 0 && <Empty icon="roadmap" title="No roadmaps yet">Pick tracks in Settings to get started.</Empty>}
    </>
  )
}
