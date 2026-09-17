/**
 * A deadline for every WordPress request.
 *
 * On 2026-09-18 a reader watched `/blog/` hold its skeletons and never resolve.
 * The archive had an `AbortController` — but only for unmount. Nothing stopped a
 * request that simply never answered, so the promise stayed pending, `.then`
 * and `.catch` never ran, and the component sat in `loading` for as long as the
 * tab was open. Measured with the posts request stalled: seven skeletons still
 * on screen after fourteen seconds, no error, no retry.
 *
 * A hung request is not a slow request. Slow ends; hung does not. The only
 * thing that turns one into the other is a clock.
 *
 * `DEFAULT_DEADLINE_MS` is 12s against a measured normal load of ~4.7s, so a
 * healthy response has well over double its usual budget before anything gives
 * up. Longer would mean a reader staring at grey boxes; shorter would fail real
 * requests on a bad connection.
 */
export const DEFAULT_DEADLINE_MS = 12_000

/** Why a request stopped, when it was not a plain HTTP failure. */
export type DeadlineOutcome = 'timeout' | 'aborted'

/**
 * Thrown when the deadline fires.
 *
 * Distinct from `WpRequestError` because the two mean different things to the
 * caller and to the reader: a 500 is an answer, a timeout is the absence of
 * one. Only the latter is worth retrying immediately.
 */
export class WpTimeoutError extends Error {
  readonly outcome: DeadlineOutcome = 'timeout'
  constructor(readonly ms: number) {
    super(`Máy chủ nội dung không phản hồi sau ${Math.round(ms / 1000)} giây.`)
    this.name = 'WpTimeoutError'
  }
}

/** True when this error is a deliberate cancellation, not a fault. */
export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError'
}

/**
 * Combines a caller's abort signal with a deadline.
 *
 * Returns the signal to pass to `fetch` and a `finish()` the caller MUST call
 * in a `finally`, so the timer is cleared whether the request succeeded, failed
 * or was cancelled. A timer left running holds a callback — and, in a component
 * that mounts and unmounts repeatedly, an accumulating pile of them.
 *
 * `AbortSignal.timeout` is used when the runtime has it (every browser this
 * ships to, and Node 18+), because it cancels the transfer itself rather than
 * only rejecting the promise. The fallback does the same job with a timer and
 * an `AbortController`; both genuinely abort the request, which is the point —
 * flipping a UI flag while the socket stays open is not a timeout, it is a
 * relabelled hang.
 *
 * `timedOut()` distinguishes the two reasons a combined signal can fire: the
 * deadline, or the caller. They look identical to `fetch`, which throws the
 * same `AbortError` for both, and the caller needs to tell a timeout (show an
 * error, offer a retry) from an unmount (say nothing at all).
 */
export function withDeadline(
  ms: number = DEFAULT_DEADLINE_MS,
  caller?: AbortSignal,
): { signal: AbortSignal; finish: () => void; timedOut: () => boolean } {
  let expired = false

  const supportsNative = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
  const supportsAny = typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function'

  if (supportsNative && supportsAny) {
    const deadline = AbortSignal.timeout(ms)
    const onExpire = () => { expired = true }
    deadline.addEventListener('abort', onExpire, { once: true })
    const signal = caller ? AbortSignal.any([caller, deadline]) : deadline
    return {
      signal,
      finish: () => deadline.removeEventListener('abort', onExpire),
      timedOut: () => expired,
    }
  }

  /* Fallback: one controller, aborted by whichever comes first. */
  const controller = new AbortController()
  const timer = setTimeout(() => {
    expired = true
    controller.abort()
  }, ms)
  const onCallerAbort = () => controller.abort()
  caller?.addEventListener('abort', onCallerAbort, { once: true })

  return {
    signal: controller.signal,
    finish: () => {
      clearTimeout(timer)
      caller?.removeEventListener('abort', onCallerAbort)
    },
    timedOut: () => expired,
  }
}

/**
 * Runs `task` under a deadline and normalises how it can end.
 *
 * Rethrows a `WpTimeoutError` when the clock won, and the original `AbortError`
 * when the caller did — so a component that unmounted mid-flight can stay
 * silent instead of reporting a fault to somebody who has already left.
 */
export async function runWithDeadline<T>(
  task: (signal: AbortSignal) => Promise<T>,
  ms: number = DEFAULT_DEADLINE_MS,
  caller?: AbortSignal,
): Promise<T> {
  const { signal, finish, timedOut } = withDeadline(ms, caller)
  try {
    return await task(signal)
  } catch (e) {
    if (isAbortError(e) && timedOut()) throw new WpTimeoutError(ms)
    throw e
  } finally {
    finish()
  }
}
