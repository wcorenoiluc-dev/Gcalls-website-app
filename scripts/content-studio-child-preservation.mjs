#!/usr/bin/env node
/**
 * The whole/child cycle, driven through the real editor for all 7 groups, with
 * the stored child rows compared BYTE FOR BYTE — values and key presence.
 *
 * Why byte-for-byte: a probe of the P2 build found every layer passing a
 * semantic comparison while the editor had quietly written `…Decorative:
 * false` into four children that never had the key. The editor sent its
 * defaults-merged form state as the draft, so any save materialised every
 * default the row lacked. "Renders the same" hid a stored-value change; only a
 * serialized comparison with presence sees it.
 *
 * Per group:
 *   seed   distinct image/alt/decorative/fit/focal/mode per child, with some
 *          keys deliberately ABSENT (presence is part of the snapshot)
 *   UI     pick the whole image in the WP media modal → children leave the DOM
 *          and the tab order, the live preview renders the whole → publish
 *   fresh  editor → "Quay về hình mô phỏng mặc định" → children return at once
 *          → publish → fresh editor → every child row identical to the seed
 *   UI     pick an image for ONE child → only that child's image key changed
 *   public the page renders the layers again, with that child's new image
 *
 * It WRITES content, so it refuses the demo fixture on :9777; run it on a
 * fixture you own (scripts/run-fixture-suites.mjs does).
 *
 * Usage:
 *   node scripts/content-studio-child-preservation.mjs --base=http://127.0.0.1:98xx [--only=<groupId>]
 *   node scripts/content-studio-child-preservation.mjs --base=... --break=materialize-defaults
 */
import fs from 'node:fs'
import path from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (name, fallback = null) => {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) return fallback
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}
const BASE = typeof arg('base') === 'string' ? arg('base').replace(/\/$/, '') : null
const BREAK = typeof arg('break') === 'string' ? arg('break') : null
const ONLY = typeof arg('only') === 'string' ? arg('only') : null
const CONTROLS = ['materialize-defaults']
if (!BASE) { console.error('INCONCLUSIVE — no --base given (and there is deliberately no default)'); process.exit(2) }
if (/:(9600|9777)(\/|$)/.test(BASE)) { console.error(`refusing ${BASE} — this suite writes content; use a fixture it owns, not the demo or a foreign install`); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}"`); process.exit(2) }

const tmp = await mkdtemp(path.join(tmpdir(), 'gcalls-cp-'))
await build({ entryPoints: [path.join(ROOT, 'scripts/p1-entry.ts')], outfile: path.join(tmp, 'c.mjs'), bundle: true, format: 'esm', platform: 'node', target: 'node20', logLevel: 'silent', alias: { '@': path.join(ROOT, 'src') } })
const { MEDIA_GROUPS } = await import(pathToFileURL(path.join(tmp, 'c.mjs')).href)

const SUFFIXES = ['', 'Alt', 'Decorative', 'DisplayMode', 'FocalX', 'FocalY', 'VisualMode']
const slotKey = (id) => id.split('.').pop()
const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
// Draft requests the control actually rewrote — zero means the control is INERT.
const controlHits = []

async function openEditor(route, section) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  const page = await context.newPage()
  if (BREAK === 'materialize-defaults') {
    // Reproduces the pre-fix editor: the draft carries the defaults-merged form.
    let intercepted = 0
    page.on('close', () => { if (intercepted) controlHits.push(intercepted) })
    await page.route((u) => /\/gcalls\/v1\/content\/[^/?&]+\/draft/.test(decodeURIComponent(u.href)), async (r) => {
      // Only the EDITOR's saves are rewritten; the suite's own seed is not.
      if (r.request().method() !== 'POST' || r.request().headers()['x-gcalls-suite']) return r.continue()
      intercepted++
      const body = JSON.parse(r.request().postData() || '{}')
      const defaults = await page.evaluate(([rt, s]) => window.GcallsContentStudio.manifest.pages.find((p) => p.key === rt).sections.find((x) => x.key === s).defaults, [route, body.section])
      await r.continue({ postData: JSON.stringify({ ...body, fields: { ...defaults, ...body.fields } }) })
    })
  }
  await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${route}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelector('.gcs-accordion__btn'), null, { timeout: 30000 })
  const label = await page.evaluate(([rt, s]) => window.GcallsContentStudio.manifest.pages.find((p) => p.key === rt).sections.find((x) => x.key === s).label, [route, section])
  const btn = page.locator('.gcs-accordion__btn').filter({ has: page.locator('.gcs-accordion__label', { hasText: label }) }).first()
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click()
  await page.waitForTimeout(600)
  return page
}

const api = (page, p, body) => page.evaluate(async ([p, body]) => {
  const c = window.GcallsContentStudio
  const r = await fetch(c.restUrl.replace(/\/$/, '') + '/' + p, { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: { 'X-WP-Nonce': c.wpNonce, 'Content-Type': 'application/json', 'X-Gcalls-Suite': 'seed' }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => null) }
}, [p, body])

/** A distinct PNG per slot, uploaded like any editor upload. */
const upload = (page, name, hue) => page.evaluate(async ([name, hue]) => {
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 500
  const g = cv.getContext('2d'); g.fillStyle = `hsl(${hue},65%,50%)`; g.fillRect(0, 0, 800, 500)
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'))
  const r = await fetch('/wp-json/wp/v2/media', { method: 'POST', credentials: 'same-origin', headers: { 'X-WP-Nonce': window.GcallsContentStudio.wpNonce, 'Content-Disposition': `attachment; filename=${name}.png`, 'Content-Type': 'image/png' }, body: blob })
  const j = await r.json(); return { id: j.id, title: j.title?.raw ?? name }
}, [name, hue])

/** The stored row, as the server holds it (edit context: draft over published). */
async function storedRow(page, g) {
  const r = await api(page, `content/${g.route}?context=edit`)
  return { ...(r.json?.sections?.[g.section] ?? {}), ...(r.json?.draft?.[g.section] ?? {}) }
}

/** Serialized child rows — every suffix, with presence, attachment by id. */
function childSnapshot(row, keys) {
  const out = {}
  for (const k of keys) {
    const one = {}
    for (const sfx of SUFFIXES) {
      if (!Object.prototype.hasOwnProperty.call(row, k + sfx)) continue
      const v = row[k + sfx]
      one[k + sfx] = sfx === '' && v && typeof v === 'object' ? { id: v.id ?? v.attachmentId ?? null } : v
    }
    out[k] = JSON.stringify(one)
  }
  return out
}

async function publishViaUi(page) {
  await page.locator('[data-gcs-action="publish"]').click()
  await page.locator('.gcs-modal button', { hasText: 'Cập nhật website' }).last().click()
  return page.locator('.gcs-notice--success', { hasText: 'Đã cập nhật website' }).waitFor({ timeout: 30000 }).then(() => true, () => false)
}

/** Picks attachment `title` for slot `key` through the WP media modal. */
async function pickViaUi(page, g, key, title) {
  const slot = page.locator(`.gcs-composite[data-composite-group="${g.groupId}"] [data-media-slot="${key}"]`)
  await slot.locator('.gcs-image button').filter({ hasNotText: 'Quay về hình mô phỏng mặc định' }).first().click()
  const modal = page.locator('.media-modal:visible')
  await modal.waitFor({ timeout: 15000 })
  await modal.locator('.media-menu-item, .media-router button, .media-router a', { hasText: /Thư viện|Media Library/ }).first().click().catch(() => {})
  await modal.locator('#media-search-input, .search').first().fill(title)
  const item = modal.locator(`li.attachment[aria-label="${title}"]`)
  await item.waitFor({ timeout: 15000 })
  await item.click()
  // The editor applies a pick only after its own `media/check` round trip, so
  // wait for that response rather than a fixed delay: on a loaded fixture it
  // has taken 953 ms, and a 700 ms sleep then read the form before the pick.
  const checked = page.waitForResponse((r) => /media(%2F|\/)check/.test(r.url()), { timeout: 15000 })
  await modal.locator('.media-button-select').click()
  await checked
  await page.waitForTimeout(300)
}

const composite = (page, g) => page.evaluate((gid) => {
  const b = document.querySelector(`.gcs-composite[data-composite-group="${gid}"]`)
  if (!b) return null
  const foc = [...b.querySelectorAll('input,select,textarea,button,a[href],[tabindex]')].filter((e) => e.getClientRects().length && e.tabIndex >= 0)
  return {
    slots: [...b.querySelectorAll('[data-media-slot]')].map((s) => s.dataset.mediaSlot),
    focusOwners: [...new Set(foc.map((e) => e.closest('[data-media-slot]')?.dataset.mediaSlot ?? 'note'))],
    note: b.querySelector('.gcs-composite__note')?.textContent ?? null,
  }
}, g.groupId)

/** Walks the real tab order and reports every slot that ever took focus. */
async function tabWalk(page, g) {
  const seen = new Set()
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0) })
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('Tab')
    const owner = await page.evaluate((gid) => {
      const a = document.activeElement
      return a && a.closest(`.gcs-composite[data-composite-group="${gid}"]`) ? (a.closest('[data-media-slot]')?.dataset.mediaSlot ?? 'note') : null
    }, g.groupId)
    if (owner) seen.add(owner)
  }
  return [...seen]
}

const previewRender = (page, g) => page.frameLocator('.gcs-preview__frame').locator(`[data-composite-stage="${g.groupId}"]`).first()
  .getAttribute('data-composite-render', { timeout: 20000 }).catch(() => null)

let gi = 0
for (const g of MEDIA_GROUPS) {
  gi++
  if (ONLY && g.groupId !== ONLY) continue
  const P = g.groupId
  try {
    const wk = slotKey(g.wholeSlotId)
    const lks = g.layerSlotIds.map(slotKey)
    let page = await openEditor(g.route, g.section)
    const def = await page.evaluate(([rt, s]) => { const x = window.GcallsContentStudio.manifest.pages.find((p) => p.key === rt).sections.find((y) => y.key === s); return { fields: x.fields, defaults: x.defaults, path: window.GcallsContentStudio.manifest.pages.find((p) => p.key === rt).path } }, [g.route, g.section])
    const has = (k) => Object.prototype.hasOwnProperty.call(def.fields, k)

    // ── seed: distinct values, and some keys deliberately absent ──
    const img = {}
    for (const [i, k] of lks.entries()) img[k] = await upload(page, `cp-${gi}-${k}`, (i * 67 + gi * 23) % 360)
    const whole = await upload(page, `cp-${gi}-whole`, (gi * 41 + 180) % 360)
    const replacement = await upload(page, `cp-${gi}-replacement`, (gi * 13 + 90) % 360)
    const row = { ...(await storedRow(page, g)) }
    for (const [k, v] of Object.entries(def.defaults || {})) if (!(k in row)) row[k] = v
    lks.forEach((k, i) => {
      row[k] = { id: img[k].id }
      if (has(`${k}Alt`)) row[`${k}Alt`] = `Ảnh ${P} ${k} #${i}`
      if (has(`${k}VisualMode`)) row[`${k}VisualMode`] = 'media'
      if (has(`${k}DisplayMode`)) row[`${k}DisplayMode`] = ['cover', 'contain', 'natural'][i % 3]
      if (has(`${k}FocalX`)) row[`${k}FocalX`] = 13 + i * 7
      if (has(`${k}FocalY`)) row[`${k}FocalY`] = 81 - i * 9
      if (has(`${k}Decorative`)) row[`${k}Decorative`] = i % 2 === 1
      // Presence is part of the contract: the first child has NO decorative
      // key, and (unless it is cover) no focal keys either.
      if (i === 0) delete row[`${k}Decorative`]
      if (i === 2) { delete row[`${k}FocalX`]; delete row[`${k}FocalY`] }
    })
    row[wk] = null
    if (has(`${wk}VisualMode`)) row[`${wk}VisualMode`] = 'default'
    const v0 = (await api(page, `content/${g.route}`)).json?.version ?? 0
    const d = await api(page, `content/${g.route}/draft`, { section: g.section, fields: row, baseVersion: v0 })
    const pub = await api(page, `content/${g.route}/publish`, { baseVersion: d.json?.meta?.version ?? v0 })
    check(`${P}: seed published`, d.status === 200 && pub.status === 200, `${d.status}/${pub.status} ${JSON.stringify(d.json?.errors ?? pub.json?.message ?? '')}`)
    const S0 = childSnapshot(await storedRow(page, g), lks)
    const absent = lks.filter((k, i) => i === 0 && !S0[k].includes(`"${k}Decorative"`))
    check(`${P}: seed holds distinct children with an absent key`, new Set(Object.values(S0)).size === lks.length && absent.length === 1, absent.join(','))

    // ── UI: choose the whole image ──
    await page.context().close(); page = await openEditor(g.route, g.section)
    await pickViaUi(page, g, wk, whole.title)
    let ui = await composite(page, g)
    check(`${P}: whole chosen in UI → only the whole slot in the DOM`, ui?.slots.join() === wk, ui?.slots.join())
    check(`${P}: whole chosen → nothing focusable belongs to a child`, ui && ui.focusOwners.every((o) => o === wk || o === 'note'), ui?.focusOwners.join())
    const walked = await tabWalk(page, g)
    check(`${P}: whole chosen → the tab order never reaches a child`, walked.every((o) => o === wk || o === 'note'), walked.join())
    check(`${P}: whole chosen → the live preview renders the whole`, (await previewRender(page, g)) === 'whole', await previewRender(page, g))
    check(`${P}: whole chosen → publish via UI`, await publishViaUi(page))
    let stored = await storedRow(page, g)
    check(`${P}: whole stored`, (stored[wk]?.id ?? stored[wk]?.attachmentId) === whole.id, JSON.stringify(stored[wk])?.slice(0, 80))
    let diff = lks.filter((k) => childSnapshot(stored, [k])[k] !== S0[k])
    check(`${P}: whole active → every child row byte-identical`, diff.length === 0, diff.map((k) => `${k}: ${childSnapshot(stored, [k])[k]} ≠ ${S0[k]}`).join(' ; '))

    // ── fresh editor: remove the whole ──
    await page.context().close(); page = await openEditor(g.route, g.section)
    ui = await composite(page, g)
    check(`${P}: fresh editor with whole active → children still absent`, ui?.slots.join() === wk && !!ui?.note, ui?.slots.join())
    const remove = page.locator(`.gcs-composite[data-composite-group="${P}"] [data-media-slot="${wk}"] button`, { hasText: 'Quay về hình mô phỏng mặc định' })
    check(`${P}: the remove button exists`, (await remove.count()) === 1, await remove.count())
    await remove.first().click()
    await page.waitForTimeout(400)
    ui = await composite(page, g)
    check(`${P}: remove → child controls return immediately`, ui?.slots.length === 1 + lks.length && ui.note === null, ui?.slots.join())
    check(`${P}: remove → the live preview renders the layers`, (await previewRender(page, g)) === 'layers', await previewRender(page, g))
    check(`${P}: remove → publish via UI`, await publishViaUi(page))
    await page.context().close(); page = await openEditor(g.route, g.section)
    ui = await composite(page, g)
    check(`${P}: fresh editor after remove → every child control present`, ui?.slots.length === 1 + lks.length && ui.note === null, ui?.slots.join())
    stored = await storedRow(page, g)
    diff = lks.filter((k) => childSnapshot(stored, [k])[k] !== S0[k])
    check(`${P}: after the cycle → every child row byte-identical, presence included`, diff.length === 0, diff.map((k) => `${k}: ${childSnapshot(stored, [k])[k]} ≠ ${S0[k]}`).join(' ; '))
    check(`${P}: after the cycle → the whole no longer wins`, !stored[wk] || stored[`${wk}VisualMode`] === 'default', `${JSON.stringify(stored[wk])?.slice(0, 50)} / ${stored[`${wk}VisualMode`]}`)

    // ── UI: replace ONE child's image ──
    const target = lks[1] ?? lks[0]
    await pickViaUi(page, g, target, replacement.title)
    check(`${P}: one child picked → publish via UI`, await publishViaUi(page))
    stored = await storedRow(page, g)
    const after = childSnapshot(stored, lks)
    const expected = JSON.parse(S0[target]); expected[target] = { id: replacement.id }
    check(`${P}: one child picked → exactly that child's image key changed`, after[target] === JSON.stringify(expected), `${after[target]} vs ${JSON.stringify(expected)}`)
    const others = lks.filter((k) => k !== target && after[k] !== S0[k])
    check(`${P}: one child picked → every other child byte-identical`, others.length === 0, others.join(','))

    // ── public page: layers, with the replaced child ──
    const pub2 = await (await browser.newContext()).newPage()
    await pub2.goto(`${BASE}${def.path}`, { waitUntil: 'networkidle' })
    const stage = pub2.locator(`[data-composite-stage="${P}"]`).first()
    const render = await stage.getAttribute('data-composite-render', { timeout: 20000 }).catch(() => null)
    const srcs = await stage.locator('img').evaluateAll((els) => els.map((e) => e.currentSrc || e.src)).catch(() => [])
    check(`${P}: public page renders the layers`, render === 'layers', render)
    check(`${P}: public page shows the replaced child image`, srcs.some((s) => s.includes(`cp-${gi}-replacement`)), srcs.map((s) => s.split('/').pop()).join(','))
    await pub2.context().close()
    await page.context().close()
  } catch (error) {
    check(`${P}: suite ran`, false, error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
}
await browser.close()

const failures = checks.filter((c) => !c.pass)
for (const c of failures) console.log(`FAIL  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`)
const groups = [...new Set(checks.map((c) => c.name.split(':')[0]))]
const groupsPassed = groups.filter((gid) => checks.filter((c) => c.name.startsWith(`${gid}:`)).every((c) => c.pass))
const byteChecks = checks.filter((c) => /byte-identical/.test(c.name))
const summary = {
  suite: 'content-studio child preservation (UI)',
  total: checks.length,
  passed: checks.length - failures.length,
  groups: `${groupsPassed.length}/${groups.length}`,
  byteIdentical: `${byteChecks.filter((c) => c.pass).length}/${byteChecks.length}`,
  control: BREAK,
}
if (!BREAK) fs.writeFileSync(path.join(ROOT, 'scripts/content-studio-child-preservation-results.json'), JSON.stringify({ provenance: auditProvenance(BASE, { root: ROOT }), ...summary, checks }, null, 2) + '\n')
console.log(`${summary.passed}/${summary.total} checks · groups ${summary.groups} · byte-identical ${summary.byteIdentical}${BREAK ? ` · control ${BREAK}` : ''}`)
if (BREAK) {
  const hits = controlHits.reduce((a, b) => a + b, 0)
  const fired = hits > 0 && failures.some((c) => /byte-identical/.test(c.name))
  console.log(`control rewrote ${hits} draft request(s)${hits ? '' : ' — INERT'}`)
  console.log(fired ? `control "${BREAK}" fired: ${failures.length} failure(s)` : `CONTROL DID NOT FIRE: "${BREAK}"`)
  process.exit(fired ? 0 : 1)
}
process.exit(failures.length === 0 && groups.length === (ONLY ? 1 : 7) ? 0 : 1)
