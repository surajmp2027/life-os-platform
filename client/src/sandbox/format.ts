/**
 * Formats a console value for display. Must stay self-contained (no outer references):
 * its source text is also injected into the Web Worker via fmt.toString().
 */
export function fmt(v: unknown, depth = 0): string {
  if (typeof v === 'string') return depth ? JSON.stringify(v) : v
  if (v === undefined) return 'undefined'
  if (v === null) return 'null'
  if (typeof v === 'function') return '[Function ' + (v.name || 'anonymous') + ']'
  if (typeof v === 'bigint') return v + 'n'
  if (typeof v === 'symbol') return v.toString()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Error) return v.name + ': ' + v.message
  if (typeof v === 'object') {
    try {
      const seen = new WeakSet<object>()
      const out = JSON.stringify(
        v,
        (_k, x) => {
          if (typeof x === 'bigint') return x + 'n'
          if (typeof x === 'function') return '[Function]'
          if (typeof x === 'undefined') return '[undefined]'
          if (x instanceof Map) return { Map: Array.from(x.entries()) }
          if (x instanceof Set) return { Set: Array.from(x.values()) }
          if (x instanceof Error) return x.name + ': ' + x.message
          if (x && typeof x === 'object') {
            if (seen.has(x)) return '[Circular]'
            seen.add(x)
          }
          return x
        },
      )
      return out.length > 4000 ? out.slice(0, 4000) + '… (truncated)' : out
    } catch {
      return '[Object]'
    }
  }
  return String(v)
}
