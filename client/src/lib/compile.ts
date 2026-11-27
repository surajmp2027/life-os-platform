import type { Lang } from '../data/challenges'

const AMBIENT_TYPES = `
declare var console: { log(...a: any[]): void; error(...a: any[]): void; warn(...a: any[]): void; info(...a: any[]): void };
declare function setTimeout(fn: (...a: any[]) => void, ms?: number): number;
declare function clearTimeout(id: number): void;
interface Array<T> {
  length: number; push(...items: T[]): number; pop(): T | undefined;
  map<U>(fn: (v: T, i: number) => U): U[]; filter(fn: (v: T, i: number) => unknown): T[];
  forEach(fn: (v: T, i: number) => void): void; reduce<U>(fn: (acc: U, v: T) => U, init: U): U;
  includes(v: T): boolean; join(sep?: string): string; slice(start?: number, end?: number): T[];
  reverse(): T[]; sort(fn?: (a: T, b: T) => number): T[]; some(fn: (v: T) => unknown): boolean;
  every(fn: (v: T) => unknown): boolean; find(fn: (v: T) => unknown): T | undefined;
  [n: number]: T;
}
interface String {
  length: number; trim(): string; toLowerCase(): string; toUpperCase(): string;
  split(sep: string | RegExp): string[]; replace(a: string | RegExp, b: string): string;
  includes(s: string): boolean; slice(start?: number, end?: number): string;
  startsWith(s: string): boolean; endsWith(s: string): boolean;
  [n: number]: string;
}
interface Number { toFixed(d?: number): string; toString(): string; }
interface Boolean {}
interface Function { apply(thisArg: any, args?: any[]): any; }
interface Object {}
interface RegExp {}
interface Promise<T> { then<U>(fn: (v: T) => U | Promise<U>): Promise<U>; catch(fn: (e: any) => any): Promise<T>; }
declare var Promise: { all<T>(ps: Promise<T>[]): Promise<T[]>; resolve<T>(v: T): Promise<T>; new<T>(fn: (res: (v: T) => void, rej: (e: any) => void) => void): Promise<T>; };
declare var Map: { new<K, V>(): { get(k: K): V | undefined; set(k: K, v: V): any; has(k: K): boolean; delete(k: K): boolean; size: number } };
declare var Set: { new<T>(): { add(v: T): any; has(v: T): boolean; delete(v: T): boolean; size: number } };
declare var Math: { max(...a: number[]): number; min(...a: number[]): number; floor(x: number): number; ceil(x: number): number; round(x: number): number; abs(x: number): number; random(): number };
declare var JSON: { stringify(v: any): string; parse(s: string): any };
declare var Object: { keys(o: any): string[]; values(o: any): any[]; entries(o: any): [string, any][] };
declare var Date: { now(): number; new(): any };
type Record<K extends string | number | symbol, V> = { [P in K]: V };
`

/**
 * Type-checks TypeScript (on demand) and strips types/JSX to CommonJS with Sucrase.
 */
export async function typeCheckTs(code: string, jsx: boolean): Promise<string[]> {
  const ts = await import('typescript')
  const fileName = jsx ? 'main.tsx' : 'main.ts'
  const options: import('typescript').CompilerOptions = {
    noEmit: true,
    strict: false,
    noImplicitAny: false,
    strictNullChecks: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    jsx: jsx ? ts.JsxEmit.ReactJSX : ts.JsxEmit.None,
    noLib: true,
    skipLibCheck: true,
  }
  const files: Record<string, string> = {
    'lib.d.ts': AMBIENT_TYPES,
    [fileName]: code,
  }
  const host: import('typescript').CompilerHost = {
    getSourceFile: (name, langVersion) =>
      files[name] !== undefined ? ts.createSourceFile(name, files[name], langVersion) : undefined,
    writeFile: () => {},
    getDefaultLibFileName: () => 'lib.d.ts',
    useCaseSensitiveFileNames: () => true,
    getCanonicalFileName: (f) => f,
    getCurrentDirectory: () => '',
    getNewLine: () => '\n',
    fileExists: (f) => files[f] !== undefined,
    readFile: (f) => files[f],
    directoryExists: () => true,
    getDirectories: () => [],
  }
  const program = ts.createProgram([fileName, 'lib.d.ts'], options, host)
  const diags = ts.getPreEmitDiagnostics(program, program.getSourceFile(fileName))
  // Ignore missing 'react' module diagnostic in standalone TSX check
  return diags
    .filter((d) => !(d.code === 2307 && String(d.messageText).includes('react')))
    .map((d) => {
      const pos = d.file && d.start != null ? d.file.getLineAndCharacterOfPosition(d.start) : null
      const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n')
      return pos ? `Line ${pos.line + 1}: ${msg}` : msg
    })
}

export async function compileCode(code: string, lang: Lang): Promise<string> {
  if (lang === 'python' || lang === 'sql') return code
  if (lang === 'ts' || lang === 'react') {
    const errors = await typeCheckTs(code, lang === 'react').catch(() => [])
    if (errors.length > 0) throw new Error('Type error:\n' + errors.slice(0, 5).join('\n'))
  }
  const { transform } = await import('sucrase')
  try {
    return transform(code, {
      transforms: lang === 'react' ? ['typescript', 'jsx', 'imports'] : ['typescript', 'imports'],
      jsxRuntime: 'automatic',
      production: true,
      disableESTransforms: true,
    }).code
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error('Syntax error: ' + msg.replace(/^Error:\s*/, ''))
  }
}
