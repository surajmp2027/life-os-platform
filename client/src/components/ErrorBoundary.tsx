import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { hasError: boolean; message: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something went wrong.' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="card" style={{ maxWidth: 520, margin: '48px auto' }}>
        <h2>Something went wrong</h2>
        <p className="muted">{this.state.message}</p>
        <button onClick={() => { this.setState({ hasError: false, message: '' }); window.location.reload() }}>
          Reload page
        </button>
      </div>
    )
  }
}
