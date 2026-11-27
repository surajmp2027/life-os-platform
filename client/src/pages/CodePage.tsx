import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { PageHeader, Spinner } from '../components/ui'
import { api, type Roadmap, type Snippet } from '../api'
import { compileCode } from '../lib/compile'
import { challenges, LANG_LABEL, type Lang } from '../data/challenges'

const CodeEditor = lazy(() => import('../components/CodeEditor'))

interface Line { level: string; text: string }
interface Out { lines: Line[]; error: string | null; running: boolean; ms: number | null; ran: boolean }
const EMPTY: Out = { lines: [], error: null, running: false, ms: null, ran: false }

const PASSED_KEY = 'lifeos_code_passed'
const readPassed = (): string[] => { try { return JSON.parse(localStorage.getItem(PASSED_KEY) || '[]') } catch { return [] } }
const draftKey = (l: Lang) => `lifeos_code_draft_${l}`
const readDraft = (l: Lang) => { try { return localStorage.getItem(draftKey(l)) } catch { return null } }

const firstOf = (l: Lang) => challenges.find((c) => c.lang === l)!
const isDark = () => {
  const t = document.documentElement.dataset.theme
  return t ? t === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches
}

export function SharedSnippetPage() {
  const { shareId } = useParams()
  const [s, setS] = useState<{ title: string; lang: string; code: string } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    api<{ title: string; lang: string; code: string }>(`/snippets/shared/${shareId}`, { token: null })
      .then(setS)
      .catch((e: any) => setErr(e.message))
  }, [shareId])
  return (
    <div style={{ maxWidth: 820, margin: '32px auto', padding: '0 16px' }}>
      <PageHeader title={s?.title || 'Shared snippet'} subtitle={s ? LANG_LABEL[s.lang as Lang] || s.lang : ''} />
      {err && <div className="err" role="alert">{err}</div>}
      {s && <pre className="console">{s.code}</pre>}
    </div>
  )
}

export default function CodePage() {
  const [searchParams] = useSearchParams()
  const initialChallenge = challenges.find((c) => c.id === searchParams.get('challenge'))
  const [lang, setLang] = useState<Lang>(initialChallenge?.lang ?? 'react')
  const [challengeId, setChallengeId] = useState<string>(initialChallenge?.id ?? 'free')
  const [code, setCode] = useState(() => initialChallenge?.starter ?? readDraft('react') ?? firstOf('react').starter)
  const [out, setOut] = useState<Out>(EMPTY)
  const [tab, setTab] = useState<'preview' | 'console'>('preview')
  const [frameKey, setFrameKey] = useState(0)
  const [passed, setPassed] = useState<string[]>(readPassed)
  const [verdict, setVerdict] = useState<'pass' | 'fail' | null>(null)
  const [testDetails, setTestDetails] = useState<{ visibleOk: boolean; hiddenOk: boolean } | null>(null)
  const [hiddenMsg, setHiddenMsg] = useState('')
  const [topicBanner, setTopicBanner] = useState('')
  const [runnerConfigured, setRunnerConfigured] = useState<boolean | null>(null)

  const [snippets, setSnippets] = useState<Snippet[]>([])
  const [snipTitle, setSnipTitle] = useState('')
  const [snipMsg, setSnipMsg] = useState('')

  const iframeRef = useRef<HTMLIFrameElement>(null)
  const runId = useRef(0)
  const pending = useRef<{ id: number; mode: 'react' | 'js'; code: string } | null>(null)
  const readyTimer = useRef<number>(0)
  const linesRef = useRef<Line[]>([])
  const challenge = challenges.find((c) => c.id === challengeId)

  const loadSnippets = useCallback(() => {
    api<Snippet[]>('/snippets').then(setSnippets).catch(() => {})
  }, [])
  useEffect(() => {
    loadSnippets()
    api<{ runnerConfigured: boolean }>('/code/status').then((r) => setRunnerConfigured(r.runnerConfigured)).catch(() => {})
  }, [loadSnippets])

  const markRelatedTopic = useCallback(async (keywords?: string[]) => {
    if (!keywords?.length) return
    try {
      const roadmaps = await api<Roadmap[]>('/roadmaps')
      const match = roadmaps
        .flatMap((r) => r.phases.flatMap((p) => p.topics))
        .find((t) => t.status !== 'done' && keywords.some((kw) => t.title.toLowerCase().includes(kw)))
      if (match) {
        await api(`/roadmaps/topics/${match.id}`, { method: 'PATCH', body: { status: 'done' } })
        setTopicBanner(`Marked roadmap topic done: "${match.title}"`)
      }
    } catch { /* ignore if offline or unauthenticated */ }
  }, [])

  const evaluateChallenge = useCallback((lines: Line[]) => {
    const ch = challenges.find((c) => c.id === challengeId)
    if (!ch?.expected) return
    const visibleLines: string[] = []
    let hiddenPass = !ch.hiddenTest
    let hiddenFailMsg = ''
    for (const l of lines) {
      if (l.level === 'error') continue
      if (l.text === '__HIDDEN_PASS__') { hiddenPass = true; continue }
      if (l.text.startsWith('__HIDDEN_FAIL__:')) { hiddenPass = false; hiddenFailMsg = l.text.slice(16).trim(); continue }
      visibleLines.push(l.text)
    }
    const outputOk = visibleLines.join('\n').trim() === ch.expected.trim()
    const ok = outputOk && hiddenPass
    setTestDetails({ visibleOk: outputOk, hiddenOk: hiddenPass })
    setHiddenMsg(!outputOk ? '' : hiddenFailMsg || (ch.hiddenTest && !hiddenPass ? 'Hidden edge-case test did not pass.' : ''))
    setVerdict(ok ? 'pass' : 'fail')
    if (ok) {
      setPassed((p) => {
        if (p.includes(ch.id)) return p
        const next = [...p, ch.id]
        try { localStorage.setItem(PASSED_KEY, JSON.stringify(next)) } catch { /* ignore */ }
        return next
      })
      void markRelatedTopic(ch.topicKeywords)
    }
  }, [challengeId, markRelatedTopic])

  const finish = useCallback((ms: number | null) => {
    setOut((o) => ({ ...o, running: false, ms, ran: true }))
    evaluateChallenge(linesRef.current)
  }, [evaluateChallenge])

  // Messages from the sandbox iframe. Only the iframe we created is trusted.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return
      const m = e.data
      if (!m || typeof m !== 'object') return
      if (m.type === 'ready') {
        const p = pending.current
        if (p) {
          clearTimeout(readyTimer.current)
          pending.current = null
          iframeRef.current?.contentWindow?.postMessage({ type: 'run', ...p }, '*')
        }
        return
      }
      if (m.id !== runId.current) return
      if (m.type === 'log') {
        const line = { level: String(m.level), text: String(m.text) }
        if (line.text !== '__HIDDEN_PASS__' && !line.text.startsWith('__HIDDEN_FAIL__:')) {
          setOut((o) => ({ ...o, lines: [...o.lines, line].slice(-500) }))
        }
        linesRef.current = [...linesRef.current, line].slice(-500)
      } else if (m.type === 'error') {
        setOut((o) => ({ ...o, error: o.error ? o.error + '\n' + String(m.message) : String(m.message) }))
      } else if (m.type === 'done') {
        finish(typeof m.ms === 'number' ? m.ms : null)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [finish])

  useEffect(() => () => clearTimeout(readyTimer.current), [])

  const run = async () => {
    linesRef.current = []
    setVerdict(null); setHiddenMsg(''); setTopicBanner('')
    setOut({ ...EMPTY, running: true })
    setTab(lang === 'react' ? 'preview' : 'console')

    if (lang === 'python' || lang === 'sql') {
      const started = performance.now()
      try {
        const r = await api<{ stdout: string; stderr: string; code: number }>('/code/run', { method: 'POST', body: { lang, code } })
        const lines: Line[] = r.stdout ? r.stdout.trimEnd().split('\n').map((text) => ({ level: 'log', text })) : []
        linesRef.current = lines
        setOut({ lines, error: r.stderr || null, running: false, ms: Math.round(performance.now() - started), ran: true })
        evaluateChallenge(lines)
      } catch (e: any) {
        setOut({ ...EMPTY, error: e.message, ran: true })
      }
      return
    }

    let compiled: string
    try {
      const source = challenge?.hiddenTest ? `${code}\n${challenge.hiddenTest}` : code
      compiled = await compileCode(source, lang)
    } catch (e) {
      setOut({ ...EMPTY, error: e instanceof Error ? e.message : String(e), ran: true })
      return
    }
    const id = ++runId.current
    pending.current = { id, mode: lang === 'react' ? 'react' : 'js', code: compiled }
    setFrameKey((k) => k + 1)
    clearTimeout(readyTimer.current)
    readyTimer.current = window.setTimeout(() => {
      if (pending.current?.id === id) {
        pending.current = null
        setOut({ ...EMPTY, error: 'The sandbox did not start. Check your connection and try again.', ran: true })
      }
    }, 6000)
  }

  const chooseLang = (l: Lang) => {
    setLang(l); setChallengeId('free'); setOut(EMPTY); setVerdict(null); setHiddenMsg(''); setTopicBanner('')
    setCode(readDraft(l) ?? firstOf(l).starter)
  }
  const chooseChallenge = (id: string) => {
    setChallengeId(id); setOut(EMPTY); setVerdict(null); setHiddenMsg(''); setTopicBanner('')
    const ch = challenges.find((c) => c.id === id)
    setCode(ch ? ch.starter : readDraft(lang) ?? firstOf(lang).starter)
  }
  const edit = (v: string) => {
    setCode(v)
    if (challengeId === 'free') { try { localStorage.setItem(draftKey(lang), v) } catch { /* ignore */ } }
  }
  const reset = () => {
    const ch = challenge ?? firstOf(lang)
    setCode(ch.starter); setOut(EMPTY); setVerdict(null); setHiddenMsg(''); setTopicBanner('')
    if (challengeId === 'free') { try { localStorage.removeItem(draftKey(lang)) } catch { /* ignore */ } }
  }

  const saveSnippet = async () => {
    if (!snipTitle.trim()) return
    setSnipMsg('')
    try {
      const snippetLang = lang === 'react' || lang === 'ts' || lang === 'js' ? lang : 'js'
      await api('/snippets', { method: 'POST', body: { title: snipTitle.trim(), lang: snippetLang, code } })
      setSnipTitle('')
      setSnipMsg('Saved!')
      loadSnippets()
    } catch (e: any) { setSnipMsg(e.message) }
  }

  const toggleShare = async (s: Snippet) => {
    try {
      const updated = await api<Snippet>(`/snippets/${s.id}`, { method: 'PATCH', body: { shared: !s.shared } })
      setSnippets((list) => list.map((x) => (x.id === s.id ? updated : x)))
      if (updated.shared) {
        const url = `${window.location.origin}/code/shared/${updated.shareId}`
        navigator.clipboard?.writeText(url).catch(() => {})
        setSnipMsg(`Share link copied: ${url}`)
      }
    } catch (e: any) { setSnipMsg(e.message) }
  }

  const deleteSnippet = async (id: string) => {
    try { await api(`/snippets/${id}`, { method: 'DELETE' }); loadSnippets() } catch { /* ignore */ }
  }

  const list = challenges.filter((c) => c.lang === lang)
  const gradable = list.filter((c) => !!c.expected)
  const solvedCount = gradable.filter((c) => passed.includes(c.id)).length

  return (
    <div onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run() } }}>
      <PageHeader title="Code playground" subtitle="Write React, TypeScript, JavaScript, Python or SQL."
        actions={<button onClick={run} disabled={out.running || ((lang === 'python' || lang === 'sql') && runnerConfigured === false)}><Icon name="play" size={16} /> {out.running ? 'Running…' : 'Run'}<span className="muted kbd" style={{ color: 'inherit', opacity: .7 }}>Ctrl+Enter</span></button>} />

      <div className="card">
        <div className="row between">
          <div className="row">
            {(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
              <button key={l} className={'chip' + (lang === l ? ' on' : '')} aria-pressed={lang === l} onClick={() => chooseLang(l)}>{LANG_LABEL[l]}</button>
            ))}
          </div>
          {gradable.length > 0 && <span className="tag">Solved {solvedCount}/{gradable.length}</span>}
        </div>
        {(lang === 'python' || lang === 'sql') && runnerConfigured === false && (
          <div className="callout warn" style={{ marginTop: 10 }}>
            <Icon name="info" size={16} />
            <span>External container runner (<code>CODE_RUNNER_URL</code>) is not configured on this server. Switch to React, TypeScript, or JavaScript to run in the browser sandbox.</span>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <label htmlFor="ch" style={{ marginTop: 0 }}>Exercise</label>
            <select id="ch" value={challengeId} onChange={(e) => chooseChallenge(e.target.value)}>
              <option value="free">Free coding (my own code)</option>
              {list.map((c) => <option key={c.id} value={c.id}>{c.title}{passed.includes(c.id) ? ' ✓' : ''}</option>)}
            </select>
          </div>
          <button className="ghost" style={{ alignSelf: 'flex-end' }} onClick={reset}><Icon name="refresh" size={15} /> Reset</button>
        </div>
        {challenge && <p className="muted" style={{ marginTop: 12, marginBottom: 0 }}>{challenge.prompt}</p>}
      </div>

      {verdict && (
        <div className={'callout ' + (verdict === 'pass' ? '' : 'warn')} role="status">
          <Icon name={verdict === 'pass' ? 'checkcircle' : 'info'} size={18} style={{ color: verdict === 'pass' ? 'var(--ok)' : undefined }} />
          <div>
            <b>{verdict === 'pass' ? 'Passed! Visible and hidden tests passed.' : 'Not quite yet.'}</b>
            {testDetails && (
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <span className="tag" style={{ color: testDetails.visibleOk ? 'var(--ok)' : 'var(--bad)' }}>{testDetails.visibleOk ? '✓' : '✗'} Visible output</span>
                {challenge?.hiddenTest && <span className="tag" style={{ color: testDetails.hiddenOk ? 'var(--ok)' : 'var(--bad)' }}>{testDetails.hiddenOk ? '✓' : '✗'} Hidden edge cases</span>}
              </div>
            )}
            {topicBanner && <div style={{ color: 'var(--ok)', marginTop: 4 }}>{topicBanner}</div>}
            {hiddenMsg && <div className="muted" style={{ marginTop: 4 }}>{hiddenMsg}</div>}
            {verdict === 'fail' && !hiddenMsg && challenge?.expected && <div className="muted">Expected output:<pre className="console" style={{ marginTop: 6 }}>{challenge.expected}</pre></div>}
          </div>
        </div>
      )}

      <div className="code-grid">
        <div className="card flat" style={{ padding: 0, overflow: 'hidden', marginBottom: 0 }}>
          <Suspense fallback={<Spinner label="Loading editor" />}>
            <CodeEditor value={code} onChange={edit} jsx={lang === 'react'} dark={isDark()} />
          </Suspense>
        </div>

        <div className="card flat" style={{ marginBottom: 0 }}>
          <div className="row between" style={{ marginBottom: 10 }}>
            <div className="tabs-row" role="tablist" style={{ marginBottom: 0 }}>
              {lang === 'react' && <button role="tab" aria-selected={tab === 'preview'} className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}>Preview</button>}
              <button role="tab" aria-selected={tab === 'console' || lang !== 'react'} className={tab === 'console' || lang !== 'react' ? 'on' : ''} onClick={() => setTab('console')}>Console{out.lines.length ? ` (${out.lines.length})` : ''}</button>
            </div>
            <span className="muted" role="status" aria-live="polite">{out.running ? 'Running…' : out.ran && out.ms != null ? `Done in ${out.ms} ms` : ''}</span>
          </div>

          {out.error && <div className="err" role="alert" style={{ whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '.85rem' }}>{out.error}</div>}

          {frameKey > 0 && (
            <iframe key={frameKey} ref={iframeRef} src="/sandbox.html" sandbox="allow-scripts" title="Code preview"
              className="sandbox-frame" style={{ display: lang === 'react' && tab === 'preview' ? 'block' : 'none' }} />
          )}

          {(tab === 'console' || lang !== 'react') && (
            <pre className="console" aria-label="Console output">
              {out.lines.length === 0 && !out.running ? <span className="muted">{out.ran ? 'No console output.' : 'Press Run to see output here.'}</span> : null}
              {out.lines.map((l, i) => <div key={i} className={'cl ' + l.level}>{l.text}</div>)}
            </pre>
          )}
          {lang === 'react' && tab === 'preview' && frameKey === 0 && <p className="muted">Press Run to render your component here.</p>}
        </div>
      </div>

      {(lang === 'react' || lang === 'ts' || lang === 'js') && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="section-title"><Icon name="code" /><h2>Saved snippets</h2></div>
          <div className="row">
            <input value={snipTitle} onChange={(e) => setSnipTitle(e.target.value)} placeholder="Snippet title" style={{ flex: 1, minWidth: 180 }} />
            <button className="sm" disabled={!snipTitle.trim()} onClick={saveSnippet}>Save snippet</button>
          </div>
          {snipMsg && <p className="muted" style={{ marginTop: 8 }}>{snipMsg}</p>}
          {snippets.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {snippets.map((s) => (
                <div key={s.id} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                  <button type="button" className="ghost sm" onClick={() => { setLang(s.lang); setChallengeId('free'); setCode(s.code) }}>
                    <b>{s.title}</b> <span className="muted">({s.lang})</span>
                  </button>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className={'chip' + (s.shared ? ' on' : '')} onClick={() => toggleShare(s)}>{s.shared ? 'Shared' : 'Share'}</button>
                    <button type="button" className="ghost sm" style={{ color: 'var(--bad)' }} onClick={() => deleteSnippet(s.id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="muted" style={{ marginTop: 14 }}>
        JS/TS/React runs in this browser inside an isolated sandbox with TypeScript type checking and a 5s timeout.
        Python and SQL run in an external isolated container runner when configured.
      </p>
    </div>
  )
}
