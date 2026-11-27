import { useEffect, useState } from 'react'
import { api } from '../api'
import Icon from '../components/Icon'
import { PageHeader, SkeletonCards } from '../components/ui'

type TemplateId = 'classic-ats' | 'modern-tech' | 'minimal-exec'

interface ResumeInput {
  fullName: string; email: string; phone: string; location: string; links: string
  education: string; internships: string; projects: string; certifications: string; extraNotes: string
}

interface StructuredResume {
  fullName: string; email: string; phone?: string; location?: string; links: string[]
  headline: string; summary: string; skills: string[]
  experience: { role: string; company: string; period: string; bullets: string[] }[]
  projects: { name: string; tech?: string; bullets: string[] }[]
  education: { degree: string; school: string; year: string; grade?: string }[]
  certifications: string[]
}

interface AtsReport {
  score: number
  checks: { label: string; ok: boolean; tip?: string }[]
  matchedKeywords: string[]
  missingKeywords: string[]
}

interface ResumeState {
  template: TemplateId
  trackSlug: string
  input: ResumeInput
  generated: StructuredResume | null
  ats: AtsReport | null
  platform: { tracks: { slug: string; name: string }[]; doneTopics: string[]; inProgressTopics: string[]; targetPackage?: string; aiConfigured: boolean }
}

interface AnalyzeResponse {
  ats: AtsReport
  analysis: {
    verdict: string
    strengths: string[]
    gaps: string[]
    rewrites: { before: string; after: string }[]
    actionPlan: string[]
  }
  extractedChars: number
}

const TEMPLATES: { id: TemplateId; name: string; desc: string }[] = [
  { id: 'classic-ats', name: 'Classic ATS', desc: 'Single-column serif/sans standard. 99% parser compatibility.' },
  { id: 'modern-tech', name: 'Modern Tech', desc: 'Crisp accent rules & skills pills for engineering roles.' },
  { id: 'minimal-exec', name: 'Minimal Executive', desc: 'Clean high-contrast typography with compact density.' },
]

export default function ResumePage({ online }: { online: boolean }) {
  const [tab, setTab] = useState<'builder' | 'analyze'>('builder')
  const [state, setState] = useState<ResumeState | null>(null)
  const [template, setTemplate] = useState<TemplateId>('classic-ats')
  const [trackSlug, setTrackSlug] = useState('full-stack')
  const [input, setInput] = useState<ResumeInput>({
    fullName: '', email: '', phone: '', location: '', links: '',
    education: '', internships: '', projects: '', certifications: '', extraNotes: '',
  })
  const [generated, setGenerated] = useState<StructuredResume | null>(null)
  const [ats, setAts] = useState<AtsReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  // Upload & Analyze state
  const [resumeText, setResumeText] = useState('')
  const [fileBase64, setFileBase64] = useState('')
  const [fileName, setFileName] = useState('')
  const [prompt, setPrompt] = useState('Check my ATS score, missing skills for my target role, and rewrite weak bullet points.')
  const [analyzeRes, setAnalyzeRes] = useState<AnalyzeResponse | null>(null)

  useEffect(() => {
    api<ResumeState>('/resume').then((d) => {
      setState(d)
      setTemplate(d.template)
      setTrackSlug(d.trackSlug)
      setInput(d.input)
      setGenerated(d.generated)
      setAts(d.ats)
    }).catch((e) => setErr(e.message))
  }, [])

  const setField = (k: keyof ResumeInput, v: string) => setInput((prev) => ({ ...prev, [k]: v }))

  const saveDraft = async () => {
    setErr(''); setMsg('')
    try {
      await api('/resume', { method: 'PUT', body: { template, trackSlug, input } })
      setMsg('Draft saved')
      setTimeout(() => setMsg(''), 2000)
    } catch (e: any) { setErr(e.message) }
  }

  const generate = async () => {
    setBusy(true); setErr(''); setMsg('')
    try {
      const r = await api<{ generated: StructuredResume; ats: AtsReport; usedFallback: boolean }>('/resume/generate', {
        method: 'POST',
        body: { template, trackSlug, input },
      })
      setGenerated(r.generated)
      setAts(r.ats)
      setMsg(r.usedFallback ? 'Assembled from your roadmap & inputs (AI key not set).' : 'ATS resume generated!')
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const onFile = (file?: File) => {
    if (!file) return
    setFileName(file.name)
    const reader = new FileReader()
    reader.onload = () => {
      const res = String(reader.result || '')
      const b64 = res.includes(',') ? res.split(',')[1] : ''
      setFileBase64(b64)
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        try { setResumeText(atob(b64)) } catch { /* ignore */ }
      }
    }
    reader.readAsDataURL(file)
  }

  const analyze = async () => {
    setBusy(true); setErr(''); setAnalyzeRes(null)
    try {
      const r = await api<AnalyzeResponse>('/resume/analyze', {
        method: 'POST',
        body: { resumeText: resumeText.trim() || undefined, fileBase64: fileBase64 || undefined, fileName, prompt, trackSlug },
      })
      setAnalyzeRes(r)
    } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  if (!state && !err) return <SkeletonCards n={3} />

  const scoreColor = (s: number) => (s >= 90 ? 'var(--ok)' : s >= 70 ? 'var(--warn)' : 'var(--bad)')

  return (
    <>
      <PageHeader
        title="ATS Resume Studio"
        subtitle="Build a 90+ ATS-friendly resume from your Life OS learning progress, or upload your own resume for a custom check."
        actions={
          <div className="tabs-row" role="tablist" style={{ marginBottom: 0 }}>
            <button role="tab" aria-selected={tab === 'builder'} className={tab === 'builder' ? 'on' : ''} onClick={() => setTab('builder')}>Resume Builder</button>
            <button role="tab" aria-selected={tab === 'analyze'} className={tab === 'analyze' ? 'on' : ''} onClick={() => setTab('analyze')}>Upload &amp; Check</button>
          </div>
        }
      />

      {err && <div className="err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="callout" role="status" style={{ marginBottom: 12 }}><Icon name="check" size={16} /><span>{msg}</span></div>}

      {tab === 'builder' ? (
        <div className="resume-layout">
          <div>
            <div className="card">
              <div className="section-title"><Icon name="sparkles" /><h2>1. Track &amp; Template</h2></div>
              <label htmlFor="rtrack">Target learning track</label>
              <select id="rtrack" value={trackSlug} onChange={(e) => setTrackSlug(e.target.value)}>
                {(state?.platform.tracks.length ? state.platform.tracks : [{ slug: trackSlug, name: trackSlug }]).map((tr) => (
                  <option key={tr.slug} value={tr.slug}>{tr.name}</option>
                ))}
              </select>
              <p className="muted" style={{ marginTop: 8 }}>
                Platform data synced: <b>{state?.platform.doneTopics.length ?? 0}</b> completed topics, <b>{state?.platform.inProgressTopics.length ?? 0}</b> in progress.
              </p>

              <label>Choose ATS template</label>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginTop: 6 }}>
                {TEMPLATES.map((tp) => (
                  <button
                    key={tp.id}
                    type="button"
                    className={'card flat' + (template === tp.id ? ' tpl-active' : '')}
                    style={{ textAlign: 'left', marginBottom: 0, cursor: 'pointer', borderColor: template === tp.id ? 'var(--primary)' : undefined, background: template === tp.id ? 'var(--primary-soft)' : undefined }}
                    onClick={() => setTemplate(tp.id)}
                  >
                    <b>{tp.name}</b>
                    <div className="muted" style={{ fontSize: '.78rem', marginTop: 4 }}>{tp.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="section-title"><Icon name="user" /><h2>2. Your Details</h2></div>
              <div className="grid">
                <div><label htmlFor="rname">Full name</label><input id="rname" value={input.fullName} onChange={(e) => setField('fullName', e.target.value)} /></div>
                <div><label htmlFor="remail">Email</label><input id="remail" value={input.email} onChange={(e) => setField('email', e.target.value)} /></div>
                <div><label htmlFor="rphone">Phone</label><input id="rphone" placeholder="+91 98..." value={input.phone} onChange={(e) => setField('phone', e.target.value)} /></div>
                <div><label htmlFor="rloc">Location</label><input id="rloc" placeholder="Bengaluru, India" value={input.location} onChange={(e) => setField('location', e.target.value)} /></div>
              </div>
              <label htmlFor="rlinks">Links (LinkedIn, GitHub, Portfolio — comma separated)</label>
              <input id="rlinks" placeholder="github.com/you, linkedin.com/in/you" value={input.links} onChange={(e) => setField('links', e.target.value)} />

              <label htmlFor="redu">Education</label>
              <textarea id="redu" rows={2} placeholder="B.Tech CSE, VTU, 2025, 8.6 CGPA" value={input.education} onChange={(e) => setField('education', e.target.value)} />

              <label htmlFor="rint">Internships / Work experience (one per line or role + impact)</label>
              <textarea id="rint" rows={3} placeholder="Software Intern at Acme (May–Aug 2025): Built REST APIs in Node.js reducing response time by 35%" value={input.internships} onChange={(e) => setField('internships', e.target.value)} />

              <label htmlFor="rproj">Projects (optional — AI also pulls from your completed roadmap)</label>
              <textarea id="rproj" rows={3} placeholder="Life OS Platform - Full-stack MERN app with JWT auth and RAG" value={input.projects} onChange={(e) => setField('projects', e.target.value)} />

              <label htmlFor="rcert">Certifications / Achievements</label>
              <input id="rcert" placeholder="AWS Cloud Practitioner, 50+ LeetCode solved" value={input.certifications} onChange={(e) => setField('certifications', e.target.value)} />

              <div className="row" style={{ marginTop: 14 }}>
                <button disabled={!online || busy} onClick={generate}>
                  <Icon name="sparkles" size={16} /> {busy ? 'Building ATS Resume…' : 'Build ATS Resume (90+)'}
                </button>
                <button type="button" className="ghost" onClick={saveDraft}>Save draft</button>
                {generated && (
                  <button type="button" className="ghost" onClick={() => window.print()}>
                    <Icon name="download" size={16} /> Print / Save PDF
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            {ats && (
              <div className="card">
                <div className="row between">
                  <h2 style={{ margin: 0 }}>ATS Score</h2>
                  <span style={{ fontSize: '1.4rem', fontWeight: 800, color: scoreColor(ats.score) }}>{ats.score}/100</span>
                </div>
                <div className="bar" style={{ marginTop: 8 }}><div style={{ width: ats.score + '%', background: scoreColor(ats.score) }} /></div>
                <ul style={{ marginTop: 10, paddingLeft: 18 }}>
                  {ats.checks.map((c) => (
                    <li key={c.label} style={{ color: c.ok ? 'var(--ok)' : 'var(--warn)', fontSize: '.85rem' }}>
                      {c.ok ? '✓ ' : '• '}{c.label}{!c.ok && c.tip ? ` — ${c.tip}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {generated ? (
              <div className={`resume-sheet tpl-${template}`} aria-label="Resume preview">
                <header className="rs-head">
                  <h1>{generated.fullName}</h1>
                  <div className="rs-sub">{generated.headline}</div>
                  <div className="rs-contact">
                    {[generated.email, generated.phone, generated.location, ...(generated.links || [])].filter(Boolean).join(' · ')}
                  </div>
                </header>

                <section>
                  <h3>SUMMARY</h3>
                  <p>{generated.summary}</p>
                </section>

                <section>
                  <h3>SKILLS</h3>
                  <p>{generated.skills.join(' • ')}</p>
                </section>

                {generated.experience.length > 0 && (
                  <section>
                    <h3>EXPERIENCE</h3>
                    {generated.experience.map((ex, i) => (
                      <div key={i} className="rs-item">
                        <div className="rs-row"><b>{ex.role} — {ex.company}</b><span>{ex.period}</span></div>
                        <ul>{ex.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
                      </div>
                    ))}
                  </section>
                )}

                {generated.projects.length > 0 && (
                  <section>
                    <h3>PROJECTS</h3>
                    {generated.projects.map((pr, i) => (
                      <div key={i} className="rs-item">
                        <div className="rs-row"><b>{pr.name}</b>{pr.tech && <span>{pr.tech}</span>}</div>
                        <ul>{pr.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
                      </div>
                    ))}
                  </section>
                )}

                <section>
                  <h3>EDUCATION</h3>
                  {generated.education.map((ed, i) => (
                    <div key={i} className="rs-row">
                      <span><b>{ed.degree}</b>, {ed.school}{ed.grade ? ` (${ed.grade})` : ''}</span>
                      <span>{ed.year}</span>
                    </div>
                  ))}
                </section>

                {generated.certifications.length > 0 && (
                  <section>
                    <h3>CERTIFICATIONS</h3>
                    <ul>{generated.certifications.map((c, i) => <li key={i}>{c}</li>)}</ul>
                  </section>
                )}
              </div>
            ) : (
              <div className="card">
                <p className="muted mb0">Fill in your details and click <b>Build ATS Resume (90+)</b> to preview your formatted, print-ready resume here.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid" style={{ alignItems: 'start' }}>
          <div className="card">
            <div className="section-title"><Icon name="book" /><h2>Upload or paste your resume</h2></div>
            <label htmlFor="rfile">Upload resume (.pdf, .txt, .md)</label>
            <input id="rfile" type="file" accept=".pdf,.txt,.md" onChange={(e) => onFile(e.target.files?.[0])} />
            {fileName && <p className="muted" style={{ marginTop: 6 }}>Loaded: <b>{fileName}</b></p>}

            <label htmlFor="rpaste">Or paste resume text</label>
            <textarea id="rpaste" rows={8} placeholder="Paste your resume content here..." value={resumeText} onChange={(e) => setResumeText(e.target.value)} />

            <label htmlFor="rprompt">What do you want checked? (free text)</label>
            <textarea id="rprompt" rows={3} placeholder="e.g. Check if my resume fits a 20 LPA Data Engineering role, what skills are missing, and rewrite weak bullets." value={prompt} onChange={(e) => setPrompt(e.target.value)} />

            <button style={{ marginTop: 12 }} disabled={!online || busy || (!resumeText.trim() && !fileBase64) || !prompt.trim()} onClick={analyze}>
              <Icon name="sparkles" size={16} /> {busy ? 'Analyzing…' : 'Check my resume'}
            </button>
          </div>

          <div>
            {analyzeRes ? (
              <>
                <div className="card">
                  <div className="row between">
                    <h2 style={{ margin: 0 }}>ATS Score</h2>
                    <span style={{ fontSize: '1.5rem', fontWeight: 800, color: scoreColor(analyzeRes.ats.score) }}>{analyzeRes.ats.score}/100</span>
                  </div>
                  <div className="bar" style={{ margin: '8px 0 12px' }}><div style={{ width: analyzeRes.ats.score + '%', background: scoreColor(analyzeRes.ats.score) }} /></div>
                  <p>{analyzeRes.analysis.verdict}</p>
                  {analyzeRes.ats.missingKeywords.length > 0 && (
                    <p className="muted">Missing keywords: <b>{analyzeRes.ats.missingKeywords.join(', ')}</b></p>
                  )}
                </div>

                {analyzeRes.analysis.strengths.length > 0 && (
                  <div className="card">
                    <h3 style={{ color: 'var(--ok)' }}>Strengths</h3>
                    <ul>{analyzeRes.analysis.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                  </div>
                )}

                {analyzeRes.analysis.gaps.length > 0 && (
                  <div className="card">
                    <h3 style={{ color: 'var(--warn)' }}>What needs fixing</h3>
                    <ul>{analyzeRes.analysis.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
                  </div>
                )}

                {analyzeRes.analysis.rewrites.length > 0 && (
                  <div className="card">
                    <h3>Suggested bullet rewrites</h3>
                    {analyzeRes.analysis.rewrites.map((rw, i) => (
                      <div key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid var(--border)' : undefined }}>
                        <div className="muted">Before: {rw.before}</div>
                        <div style={{ color: 'var(--ok)', marginTop: 4 }}>After: {rw.after}</div>
                      </div>
                    ))}
                  </div>
                )}

                {analyzeRes.analysis.actionPlan.length > 0 && (
                  <div className="card">
                    <h3>Next steps</h3>
                    <ul>{analyzeRes.analysis.actionPlan.map((a, i) => <li key={i}>{a}</li>)}</ul>
                  </div>
                )}
              </>
            ) : (
              <div className="card">
                <p className="muted mb0">Upload or paste your resume and tell us what you want checked. You will get an ATS score, missing keyword list, gaps, and bullet rewrites.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
