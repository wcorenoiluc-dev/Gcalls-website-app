import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * Error boundary for one piece of the header chrome.
 *
 * A throw inside the desktop nav or the language switcher must cost only that
 * piece — never the logo, the menu button or the rest of the page. `onError`
 * lets the header switch to its fallback menu in the same render pass.
 */
export class SafeBoundary extends Component<
  { fallback?: ReactNode; onError?: (error: unknown) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    this.props.onError?.(error)
    if (typeof console !== 'undefined') console.warn('[gcalls] header component failed, using fallback', error, info.componentStack)
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}
