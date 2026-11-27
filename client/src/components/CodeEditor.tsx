import CodeMirror from '@uiw/react-codemirror'
import { javascript } from '@codemirror/lang-javascript'

export default function CodeEditor({ value, onChange, jsx, dark }: { value: string; onChange: (v: string) => void; jsx: boolean; dark: boolean }) {
  return (
    <CodeMirror
      value={value}
      minHeight="340px"
      maxHeight="560px"
      theme={dark ? 'dark' : 'light'}
      extensions={[javascript({ jsx, typescript: true })]}
      onChange={onChange}
      basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, tabSize: 2 }}
      aria-label="Code editor"
    />
  )
}
