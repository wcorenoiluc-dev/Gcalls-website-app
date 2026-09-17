import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_DEADLINE_MS, WpTimeoutError, isAbortError, runWithDeadline } from './deadline'

/**
 * One request, one state — per resource, never shared.
 *
 * `/blog/` used to run on a single `loading` boolean covering the featured
 * post, the article list and the hub filters together. That is why a stalled
 * featured request produced an empty page: the archive waited on a `ready` flag
 * derived from it, so a fetch that never answered stopped a list that had
 * nothing to do with it. Measured: the featured request hung, and the posts
 * request was never issued at all.
 *
 * Giving each resource its own state is the fix, and it is also what lets the
 * page degrade honestly — the hub filters can fail while the articles render,
 * because nothing connects them any more.
 *
 * `empty` is deliberately distinct from `success`: "the server said there are
 * no articles" and "we never found out" must never render the same sentence.
 * `timeout` is distinct from `error` for the same reason — one is worth
 * retrying straight away, the other probably is not.
 */
export type ResourceState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'empty' }
  | { status: 'error'; message: string }
  | { status: 'timeout'; message: string }

export interface WpResource<T> {
  state: ResourceState<T>
  /** Re-runs THIS resource only. A failing hub list must not refetch articles. */
  retry: () => void
  /** Increments on every retry; useful as a stable React key. */
  attempt: number
}

/**
 * Fetches one resource, with a deadline and last-write-wins protection.
 *
 * `requestId` is the load-bearing part. Every run takes the next number and
 * checks it before touching state, so a slow response that lands after a newer
 * one is discarded instead of overwriting it. Aborting the old request is not
 * enough on its own: a response already in flight when `abort()` is called can
 * still resolve, and without the check the stale list wins.
 *
 * `isEmpty` decides which successes are "nothing to show" rather than leaving
 * every caller to re-derive it and get it subtly different.
 */
export function useWpResource<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  options: { deadlineMs?: number; isEmpty?: (data: T) => boolean; enabled?: boolean } = {},
): WpResource<T> {
  const { deadlineMs = DEFAULT_DEADLINE_MS, isEmpty, enabled = true } = options
  const [state, setState] = useState<ResourceState<T>>({ status: 'idle' })
  const [attempt, setAttempt] = useState(0)

  const requestIdRef = useRef(0)
  const latestRef = useRef(0)

  /*
   * The fetcher usually closes over props and so is a new function on every
   * render. Depending on it directly would refetch forever, so the caller's
   * `deps` decide when to re-run and the ref keeps the newest implementation.
   */
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const emptyRef = useRef(isEmpty)
  emptyRef.current = isEmpty

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle' })
      return
    }
    const id = ++requestIdRef.current
    latestRef.current = id
    const caller = new AbortController()
    setState({ status: 'loading' })

    runWithDeadline((signal) => fetcherRef.current(signal), deadlineMs, caller.signal)
      .then((data) => {
        // A response from a superseded request must never win.
        if (id !== latestRef.current) return
        if (emptyRef.current?.(data)) {
          setState({ status: 'empty' })
          return
        }
        setState({ status: 'success', data })
      })
      .catch((e: unknown) => {
        if (id !== latestRef.current) return
        // The caller cancelled — unmount or a newer request. Not a fault.
        if (isAbortError(e)) return
        if (e instanceof WpTimeoutError) {
          setState({ status: 'timeout', message: e.message })
          return
        }
        setState({
          status: 'error',
          message: e instanceof Error ? e.message : 'Không tải được nội dung.',
        })
      })

    return () => caller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt, enabled, deadlineMs])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  return { state, retry, attempt }
}

/** True while this resource is still waiting — the only time a skeleton is honest. */
export function isPending<T>(s: ResourceState<T>): boolean {
  return s.status === 'loading' || s.status === 'idle'
}

/** True when the resource failed in a way the reader should be told about. */
export function isFailed<T>(s: ResourceState<T>): s is
  | { status: 'error'; message: string }
  | { status: 'timeout'; message: string } {
  return s.status === 'error' || s.status === 'timeout'
}
