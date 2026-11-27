/**
 * Runs inside a sandboxed iframe (sandbox="allow-scripts", opaque origin, no network via CSP).
 * It receives already-compiled CommonJS code from the parent and executes it:
 *  - mode "react": rendered into #root with React
 *  - mode "js": executed in a Web Worker that is terminated after a timeout
 */
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { createRoot, type Root } from 'react-dom/client'
import { fmt } from './format'

type Level = 'log' | 'info' | 'warn' | 'error' | 'debug'
const LEVELS: Level[] = ['log', 'info', 'warn', 'error', 'debug']
const TIMEOUT_MS = 5000
const GRACE_MS = 1500 // let pending timers print before finishing

let currentId = 0
let root: Root | null = null
let worker: Worker | null = null

const post = (m: Record<string, unknown>) => window.parent.postMessage({ ...m, id: currentId }, '*')

for (const level of LEVELS) {
  console[level] = (...args: unknown[]) => post({ type: 'log', level, text: args.map((a) => fmt(a)).join(' ') })
}
window.addEventListener('error', (e) => post({ type: 'error', message: e.message || 'Script error' }))
window.addEventListener('unhandledrejection', (e) => post({ type: 'error', message: 'Unhandled promise rejection: ' + fmt(e.reason) }))

class Boundary extends React.Component<{ children?: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  componentDidCatch(err: Error) { post({ type: 'error', message: err.message }) }
  render() {
    return this.state.err
      ? React.createElement('pre', { style: { color: '#b91c1c', whiteSpace: 'pre-wrap' } }, this.state.err.message)
      : this.props.children
  }
}

function resetRoot() {
  try { root?.unmount() } catch { /* ignore */ }
  root = null
  const old = document.getElementById('root')
  const el = document.createElement('div')
  el.id = 'root'
  old ? old.replaceWith(el) : document.body.appendChild(el)
  return el
}

function runReact(code: string) {
  const el = resetRoot()
  let userRendered = false
  const requireFn = (name: string): unknown => {
    if (name === 'react') return React
    if (name === 'react/jsx-runtime') return jsxRuntime
    if (name === 'react-dom/client') {
      return { createRoot: (target: Element, opts?: object) => { userRendered = true; root = createRoot(target, opts); return root } }
    }
    throw new Error('Cannot import "' + name + '". Only "react" is available in the playground.')
  }
  const mod: { exports: Record<string, unknown> } = { exports: {} }
  new Function('require', 'module', 'exports', code)(requireFn, mod, mod.exports)
  const Component = (mod.exports.default ?? mod.exports.App) as React.ComponentType | undefined
  if (typeof Component === 'function') {
    root = createRoot(el)
    root.render(React.createElement(Boundary, null, React.createElement(Component)))
  } else if (!userRendered) {
    throw new Error('Export a React component, e.g. "export default function App() { return <h1>Hello</h1> }".')
  }
  post({ type: 'done', ms: 0 })
}

// Web Worker source. fmt() is injected so console output is formatted identically.
const workerSrc = `
const fmt = ${fmt.toString()};
const send = (level, args) => postMessage({ type: 'log', level, text: args.map((a) => fmt(a)).join(' ') });
for (const l of ['log','info','warn','error','debug']) console[l] = (...a) => send(l, a);
onmessage = async (e) => {
  try {
    const module = { exports: {} };
    const require = (n) => { throw new Error('Cannot import "' + n + '". Imports are not available in the JS/TS playground.'); };
    await (new Function('require', 'module', 'exports', 'return (async () => {' + e.data + '\\n})()'))(require, module, module.exports);
    postMessage({ type: 'done' });
  } catch (err) {
    postMessage({ type: 'error', message: err && err.message ? String(err.message) : String(err) });
  }
};
self.addEventListener('unhandledrejection', (ev) => postMessage({ type: 'error', message: 'Unhandled promise rejection: ' + fmt(ev.reason) }));
`

function runJs(code: string) {
  worker?.terminate()
  const url = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }))
  const w = new Worker(url)
  worker = w
  const started = performance.now()
  const myId = currentId
  let finished = false
  let runMs: number | null = null // time until the code finished, excluding the wait for pending timers
  const finish = () => {
    if (finished) return
    finished = true
    clearTimeout(killer)
    w.terminate()
    URL.revokeObjectURL(url)
    if (myId === currentId) post({ type: 'done', ms: runMs ?? Math.round(performance.now() - started) })
  }
  const killer = setTimeout(() => {
    post({ type: 'error', message: 'Execution timed out after ' + TIMEOUT_MS / 1000 + ' seconds (possible infinite loop).' })
    finish()
  }, TIMEOUT_MS)
  w.onmessage = (e: MessageEvent) => {
    const m = e.data
    if (myId !== currentId) return
    if (m.type === 'log') post({ type: 'log', level: m.level, text: m.text })
    else if (m.type === 'error') { post({ type: 'error', message: m.message }); finish() }
    else if (m.type === 'done') { runMs = Math.round(performance.now() - started); setTimeout(finish, GRACE_MS) }
  }
  w.onerror = (e) => { post({ type: 'error', message: e.message || 'Worker error' }); finish() }
  w.postMessage(code)
}

window.addEventListener('message', (e: MessageEvent) => {
  if (e.source !== window.parent) return // only the host page may talk to us
  const m = e.data
  if (!m || m.type !== 'run' || typeof m.code !== 'string') return
  currentId = Number(m.id) || 0
  try {
    if (m.mode === 'react') runReact(m.code)
    else runJs(m.code)
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    post({ type: 'done', ms: 0 })
  }
})

window.parent.postMessage({ type: 'ready' }, '*')
