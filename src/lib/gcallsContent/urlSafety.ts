/**
 * Href safety for Content Studio `url` fields, applied before `mergeKnown()`.
 *
 * Content Studio's sanitizer already refuses unsafe URLs on save
 * (`Schema::sanitize_url`). This is the same policy on the reading side, so a
 * value that reaches the Shell some other way — an older stored row, the live
 * preview's postMessage — cannot become an anchor href either.
 *
 * Accepted, exactly as stored (a valid value is never rewritten):
 *   - a site path `/…` (not `//…`) and a fragment `#…`;
 *   - absolute `http://` and `https://` URLs with a host;
 *   - `mailto:` and `tel:` with something after the colon.
 *
 * Refused — the key is dropped so the component's default applies:
 *   - every other scheme: `javascript:`, `data:`, `vbscript:`, …;
 *   - protocol-relative `//host`, and any backslash (browsers read `/\host`
 *     as `//host`);
 *   - control characters anywhere, or whitespace at either end (browsers
 *     strip both before parsing, which is how `\tjavascript:` gets through);
 *   - the empty string — an empty href is a link to the current page.
 *
 * Only declared `url` paths are checked; every other value is passed through
 * untouched, and the input is never mutated.
 */

const UNSAFE = new Set(['__proto__', 'prototype', 'constructor'])
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/

type Row = Record<string, unknown>

function isPlainObject(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key)
}

/** `value` when it is a safe href, otherwise null. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null
  if (CONTROL.test(value) || value !== value.trim() || value.includes('\\')) return null
  if (value.startsWith('//')) return null
  if (value.startsWith('/') || value.startsWith('#')) return value
  const lower = value.toLowerCase()
  if (lower.startsWith('mailto:') || lower.startsWith('tel:')) return value.slice(value.indexOf(':') + 1).trim() ? value : null
  if (/^https?:\/\/[^/?#\s]+/i.test(value)) return value
  return null
}

/** Segments of a declared url path (`items[].path` → items, [], path), or null when unsafe. */
function urlPath(declared: string): string[] | null {
  const segments = declared.split('.').flatMap((s) => (s.endsWith('[]') ? [s.slice(0, -2), '[]'] : [s]))
  if (segments.some((s) => s === '' || UNSAFE.has(s))) return null
  return segments
}

function dropAt(node: unknown, segments: string[]): unknown {
  const [head, ...rest] = segments
  if (head === '[]') {
    if (!Array.isArray(node)) return node
    let changed = false
    const out = node.map((item) => {
      const next = dropAt(item, rest)
      if (next !== item) changed = true
      return next
    })
    return changed ? out : node
  }
  if (!isPlainObject(node) || !hasOwn(node, head)) return node
  if (rest.length === 0) {
    const value = node[head]
    if (typeof value !== 'string' || safeHref(value) !== null) return node
    const out = { ...node }
    delete out[head]
    return out
  }
  const next = dropAt(node[head], rest)
  return next === node[head] ? node : { ...node, [head]: next }
}

/**
 * Returns `source` without the declared url values that are not safe hrefs.
 * `source` itself is returned when nothing had to be dropped.
 */
export function dropUnsafeUrls(source: unknown, declared: readonly string[] | undefined): unknown {
  if (!declared || declared.length === 0 || !isPlainObject(source)) return source
  let out: unknown = source
  for (const key of declared) {
    const segments = urlPath(key)
    if (segments) out = dropAt(out, segments)
  }
  return out
}
