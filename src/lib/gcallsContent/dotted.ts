/**
 * Dotted schema keys, read the way Content Studio stores them.
 *
 * The manifest names a nested default by its path — `primaryCta.label`,
 * `before.steps`, `related.links` — and Content Studio's sanitizer keeps that
 * path as ONE flat key in the stored row: `{ "primaryCta.label": "…" }`. The
 * components declare the nested shape (`primaryCta: { label }`), and
 * `mergeKnown()` only asks `'primaryCta' in source`, so every such edit was
 * published and never rendered — 193 fields on 15 routes.
 *
 * This expands exactly the dotted keys the manifest declares for one route and
 * section, before `mergeKnown()` sees the row. Nothing else is unflattened: an
 * undeclared dotted key stays a flat key, which `mergeKnown()` then ignores
 * like any other unknown key.
 *
 * Rules:
 *   - only own enumerable properties are read; the prototype chain never is;
 *   - a path with an empty, `__proto__`, `prototype` or `constructor` segment
 *     is refused, and a top-level key with one of those names is not copied;
 *   - when a field arrives both nested and flat, the flat value wins — it is
 *     what Content Studio stored — and nested siblings are kept;
 *   - keys are applied in sorted order, so the result does not depend on the
 *     order the object's keys came in;
 *   - values are moved as they are: `false`, `0`, `''`, `null`, arrays and
 *     image objects are never coerced, and the input is never mutated.
 */

const UNSAFE = new Set(['__proto__', 'prototype', 'constructor'])

type Row = Record<string, unknown>

function isPlainObject(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key)
}

/** A shallow copy of `source`'s own enumerable keys, minus unsafe names. */
function ownCopy(source: Row): Row {
  const out: Row = {}
  for (const key of Object.keys(source)) {
    if (!UNSAFE.has(key)) out[key] = source[key]
  }
  return out
}

/** The segments of a declared dotted key, or null when it is not a safe path. */
export function dottedPath(key: string): string[] | null {
  const segments = key.split('.')
  if (segments.length < 2) return null
  if (segments.some((s) => s === '' || UNSAFE.has(s))) return null
  return segments
}

/**
 * Returns `source` with each declared dotted key moved to its nested path.
 * `source` itself is returned when there is nothing to expand.
 */
export function expandDottedFields(source: unknown, declared: readonly string[] | undefined): unknown {
  if (!declared || declared.length === 0 || !isPlainObject(source)) return source

  const present: Array<[string, string[]]> = []
  for (const key of declared) {
    const path = hasOwn(source, key) ? dottedPath(key) : null
    if (path) present.push([key, path])
  }
  if (present.length === 0) return source
  present.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

  const out = ownCopy(source)
  for (const [key, path] of present) {
    let node = out
    for (const segment of path.slice(0, -1)) {
      const current = hasOwn(node, segment) ? node[segment] : undefined
      const next = isPlainObject(current) ? ownCopy(current) : {}
      node[segment] = next
      node = next
    }
    node[path[path.length - 1]] = source[key]
    delete out[key]
  }
  return out
}
