#!/usr/bin/env node
/**
 * The A–P media matrix and the responsive sweep, measured in a real browser
 * against the owned fixture.
 *
 * Every case is applied through the PRODUCT's write path (Schema + Store, via
 * the P2 fixture harness) and then read back off the rendered public page. A
 * harness that asserted on the row it had just written would prove only that
 * PHP can store an array; what matters is what the visitor sees, so that is
 * what is measured.
 *
 * Cases O and P are not media states — they are invariance claims (a reordered
 * manifest, and a route walked A→B→C→A) and are measured as such.
 *
 * Usage:
 *   node scripts/media-matrix-ap.mjs --base=http://127.0.0.1:9777
 *   node scripts/media-matrix-ap.mjs --base=... --break=<case>
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (name, fallback = null) => {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) return fallback
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}

const BASE = arg('base')
const BREAK = typeof arg('break') === 'string' ? arg('break') : null
if (!BASE) {
  console.error('INCONCLUSIVE — no --base given (and there is deliberately no default)')
  process.exit(2)
}
if (String(BASE).includes(':9600')) {
  console.error('refusing :9600 — that install belongs to GCALLS-WP-LOCAL')
  process.exit(2)
}

const WIDTHS = [1440, 1100, 900, 768, 390, 360, 320]
const HOME = '/'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass, detail: String(detail) })

const json = async (url) => JSON.parse(execFileSync('curl', ['-fsS', url], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }))

/* ── Provenance, before anything is measured ──────────────────────────── */

const identity = await json(`${BASE}/?gcalls_fixture_identity=1`)
const provenance = {
  base: BASE,
  marker: identity.marker,
  pid: fs.existsSync(path.join(ROOT, `wordpress/fixture/.run/fixture-${new URL(BASE).port}.pid`))
    ? Number(fs.readFileSync(path.join(ROOT, `wordpress/fixture/.run/fixture-${new URL(BASE).port}.pid`), 'utf8').trim())
    : null,
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  fixtureCommit: identity.sourceCommit,
  versions: identity.versions,
  measuredAt: new Date().toISOString(),
}
if (provenance.sourceCommit.slice(0, 7) !== String(identity.sourceCommit).slice(0, 7)) {
  check('provenance: the fixture is THIS working tree', false, `${provenance.sourceCommit.slice(0, 7)} vs ${identity.sourceCommit}`)
} else {
  check('provenance: the fixture is THIS working tree', true, identity.sourceCommit)
}

/* ── What the page says about itself ──────────────────────────────────── */

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()

/*
 * Failures are split by ORIGIN, because only one kind is evidence about P2.
 *
 * The fixture runs with `networking: false`, so every external request fails by
 * design — asserting on those would be measuring the sandbox. They are still
 * RECORDED, because one of them is a real pre-existing defect: the theme sends
 * the Google Fonts v1 `|` separator to the v2 endpoint (see
 * docs/defects). That bug predates P2 and is not fixed here; it is reported
 * rather than swept into a passing count.
 */
const fixtureHost = new URL(BASE).host
const networkFailures = []
const thirdPartyFailures = []
const record = (url, detail) => {
  const entry = `${detail} ${url}`
  if (new URL(url).host === fixtureHost) networkFailures.push(entry)
  else thirdPartyFailures.push(entry)
}
page.on('requestfailed', (r) => record(r.url(), r.failure()?.errorText ?? 'failed'))
page.on('response', (r) => {
  if (r.status() >= 400) record(r.url(), String(r.status()))
})

/** The hero stage's rendered state: which branch drew, and what images exist. */
async function readStage() {
  await page.goto(`${BASE}${HOME}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-composite-stage="home.hero"]', { timeout: 15000 })
  return page.evaluate(() => {
    const stage = document.querySelector('[data-composite-stage="home.hero"]')
    const imgs = [...stage.querySelectorAll('img')]
    return {
      render: stage.getAttribute('data-composite-render'),
      images: imgs.map((i) => ({
        src: i.currentSrc || i.src,
        alt: i.alt,
        mode: i.getAttribute('data-editable-visual'),
        objectFit: getComputedStyle(i).objectFit,
        objectPosition: getComputedStyle(i).objectPosition,
        natural: i.naturalWidth,
        complete: i.complete,
      })),
      // A visual frame with neither an image nor any drawn content is the
      // failure a media rollout produces most often.
      blankFrames: [...stage.querySelectorAll(':scope > div')].filter((d) => {
        const r = d.getBoundingClientRect()
        return r.width > 24 && r.height > 24 && !d.querySelector('img, svg, canvas') && d.textContent.trim() === ''
      }).length,
    }
  })
}

const apply = async (c) => json(`${BASE}/?gcalls_p2=${c}`)
const state = async () => json(`${BASE}/?gcalls_p2_state=1`)

/* ── A–N: the media states ───────────────────────────────────────────── */

// A — default whole + default children
await apply('a')
let s = await readStage()
const DEFAULT_IMAGES = s.images.length
check('A: defaults render the layered composition with no editor images', s.render === 'layers' && s.images.length === 0, `${s.render}, ${s.images.length} img`)
check('A: no blank visual frame at the default', s.blankFrames === 0, s.blankFrames)

// B — whole custom image
await apply(BREAK === 'whole-ignored' ? 'a' : 'b')
s = await readStage()
check('B: a valid whole image replaces the composite', s.render === 'whole' && s.images.length === 1, `${s.render}, ${s.images.length} img`)
check('B: the whole image actually loaded', s.images.every((i) => i.complete && i.natural > 0), JSON.stringify(s.images.map((i) => i.natural)))

// C — remove whole, children configured
await apply('c')
s = await readStage()
check('C: removing the whole restores the configured children', s.render === 'layers' && s.images.length === 5, `${s.render}, ${s.images.length} img`)

// D — one child custom
await apply('d')
s = await readStage()
check('D: one child image replaces only that child', s.render === 'layers' && s.images.length === 1, `${s.render}, ${s.images.length} img`)

// E — several children
await apply('e')
s = await readStage()
check('E: three child images render three replacements', s.render === 'layers' && s.images.length === 3, `${s.render}, ${s.images.length} img`)

// F — mixed
await apply('f')
s = await readStage()
check('F: mixed custom and default children', s.render === 'layers' && s.images.length === 2, `${s.render}, ${s.images.length} img`)

// G/H/I — display modes
await apply('g')
s = await readStage()
check('G: contain does not crop', s.images[0]?.objectFit === 'contain', s.images[0]?.objectFit)
await apply('h')
s = await readStage()
check('H: cover crops to the declared focal point', s.images[0]?.objectFit === 'cover' && /25%\s+75%/.test(s.images[0]?.objectPosition ?? ''), `${s.images[0]?.objectFit} @ ${s.images[0]?.objectPosition}`)
await apply('i')
s = await readStage()
check('I: natural keeps the image at its own proportions', s.images[0]?.mode === 'natural' && s.images[0]?.objectFit === 'fill', `${s.images[0]?.mode}/${s.images[0]?.objectFit}`)

// J/K/L — unusable whole falls back to the layers
for (const [c, label] of [['j', 'deleted attachment'], ['k', 'unsupported MIME'], ['l', 'blocked attachment']]) {
  await apply(c)
  s = await readStage()
  const key = c.toUpperCase()
  check(`${key}: a whole with a ${label} falls back to the layered composition`,
    s.render === 'layers', `${s.render}, ${s.images.length} img`)
  check(`${key}: nothing broken is rendered`, s.images.every((i) => i.complete && i.natural > 0), s.images.filter((i) => !i.natural).length)
}

// L also has to prove the children survived an unusable whole.
const preserved = await state()
check('J–L: the children stored under an unusable whole are intact',
  Object.values(preserved.layers).filter((l) => l.value).length === 5,
  Object.values(preserved.layers).filter((l) => l.value).length)

// M — reset one child
await apply('m')
s = await readStage()
check('M: resetting one child restores its mockup and leaves the rest', s.render === 'layers' && s.images.length === 4, `${s.render}, ${s.images.length} img`)

// N — reset the whole group
await apply('n')
s = await readStage()
check('N: resetting the group returns every slot to its default', s.render === 'layers' && s.images.length === DEFAULT_IMAGES, `${s.render}, ${s.images.length} img`)

/* ── O: manifest field reorder ───────────────────────────────────────── */

await apply('c')
const beforeReorder = await readStage()
const reordered = await json(`${BASE}/?gcalls_p1=run`)
const reorderChecks = (reordered.checks ?? []).filter((c) => c.name.startsWith('reorder:'))
check('O: the server reorder controls all hold', reorderChecks.length > 0 && reorderChecks.every((c) => c.pass),
  reorderChecks.filter((c) => !c.pass).map((c) => c.name).join(', ') || `${reorderChecks.length} checks`)
const afterReorder = await readStage()
check('O: the rendered stage is identical across a manifest reorder',
  JSON.stringify(beforeReorder.images) === JSON.stringify(afterReorder.images) && beforeReorder.render === afterReorder.render, '')

/* ── P: route switch A→B→C→A ─────────────────────────────────────────── */

const ROUTE_WALK = ['/', '/gcalls-plus-webphone/', '/nganh/giao-duc/', '/']
const walkStates = []
for (const route of ROUTE_WALK) {
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' })
  walkStates.push(
    await page.evaluate(() => ({
      path: location.pathname,
      stages: [...document.querySelectorAll('[data-composite-stage]')].map((s) => s.getAttribute('data-composite-stage') + ':' + s.getAttribute('data-composite-render')),
      brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
    })),
  )
}
check('P: every route in the walk rendered', walkStates.length === 4 && walkStates.every((w) => w.brokenImages === 0),
  walkStates.map((w) => `${w.path}:${w.brokenImages}`).join(' '))
check('P: returning to the first route reproduces its state exactly',
  JSON.stringify(walkStates[0].stages) === JSON.stringify(walkStates[3].stages),
  `${walkStates[0].stages} vs ${walkStates[3].stages}`)

/* ── Responsive sweep ────────────────────────────────────────────────── */

await apply('f') // a mixed state: some editor images, some mockups
const responsive = []
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${BASE}${HOME}`, { waitUntil: 'networkidle' })
  const probe = await page.evaluate(() => {
    const doc = document.documentElement
    const stage = document.querySelector('[data-composite-stage="home.hero"]')
    const section = stage?.closest('section')
    const sr = section?.getBoundingClientRect()
    const st = stage?.getBoundingClientRect()
    return {
      overflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
      brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
      blankFrames: stage
        ? [...stage.querySelectorAll(':scope > div')].filter((d) => {
            const r = d.getBoundingClientRect()
            return r.width > 24 && r.height > 24 && !d.querySelector('img, svg, canvas') && d.textContent.trim() === ''
          }).length
        : 0,
      // The stage must stay inside its own section — a floated mockup escaping
      // its band is the classic symptom of a media swap changing layout.
      escapesSection: sr && st ? Math.max(0, Math.round(st.right - sr.right)) + Math.max(0, Math.round(sr.left - st.left)) : 0,
      // Panel visibility must follow the EXISTING responsive rules, not the
      // presence of an image: the three lg-only floats stay hidden on phones.
      visibleFloats: stage
        ? [...stage.querySelectorAll(':scope > div')].filter((d) => d.getBoundingClientRect().width > 0).length
        : 0,
    }
  })
  responsive.push({ width, ...probe })
}
for (const r of responsive) {
  check(`responsive ${r.width}: no horizontal overflow`, r.overflow === 0, `${r.overflow}px`)
  check(`responsive ${r.width}: no broken image`, r.brokenImages === 0, r.brokenImages)
  check(`responsive ${r.width}: no blank visual frame`, r.blankFrames === 0, r.blankFrames)
  check(`responsive ${r.width}: the stage stays inside its section`, r.escapesSection === 0, `${r.escapesSection}px`)
}
/*
 * The Gcalls Plus hero is the one stage P2 physically refactored — one mockup
 * became three panel components — so its responsive contract is checked
 * directly rather than inferred from the home hero's. The contact list is
 * `hidden sm:flex` and must stay that way: splitting a component must not
 * change which panels a phone shows.
 */
const plusPanels = []
for (const width of [1440, 768, 390, 320]) {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${BASE}/gcalls-plus-webphone/`, { waitUntil: 'networkidle' })
  plusPanels.push(
    await page.evaluate((w) => {
      const stage = document.querySelector('[data-composite-stage="gcallsPlus.hero"]')
      const grid = stage?.querySelector('.grid')
      const cells = grid ? [...grid.children] : []
      return {
        width: w,
        render: stage?.getAttribute('data-composite-render') ?? null,
        visibleCells: cells.filter((c) => c.getBoundingClientRect().width > 0).length,
        totalCells: cells.length,
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
      }
    }, width),
  )
}
const plusWide = plusPanels.find((p) => p.width === 1440)
const plusPhone = plusPanels.find((p) => p.width === 390)
check('Gcalls Plus: the hero still mounts three panels', plusWide.totalCells === 3, `${plusWide.totalCells} cells`)
check('Gcalls Plus: all three panels show at desktop width', plusWide.visibleCells === 3, plusWide.visibleCells)
check('Gcalls Plus: the contact list stays hidden at phone width, as before P2',
  plusPhone.visibleCells === 2, `${plusPhone.visibleCells} of ${plusPhone.totalCells} at 390`)
for (const p of plusPanels) {
  check(`Gcalls Plus ${p.width}: no overflow, no broken image`, p.overflow === 0 && p.brokenImages === 0, `${p.overflow}px / ${p.brokenImages}`)
}

const wide = responsive.find((r) => r.width === 1440)
const narrow = responsive.find((r) => r.width === 390)
check('responsive: the desktop-only floats are not forced onto mobile',
  narrow.visibleFloats < wide.visibleFloats, `${narrow.visibleFloats} at 390 vs ${wide.visibleFloats} at 1440`)

await apply('n') // leave the fixture at its defaults for the owner
await context.close()
await browser.close()

/* ── Report ──────────────────────────────────────────────────────────── */

check('network: no failed or 4xx/5xx request from the fixture itself', networkFailures.length === 0, networkFailures.slice(0, 3).join('; '))

const failures = checks.filter((c) => !c.pass)
for (const c of failures) console.log(`FAIL  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`)

const out = {
  suite: 'P2 A–P media matrix + responsive sweep',
  provenance,
  widths: WIDTHS,
  responsive,
  gcallsPlusPanels: plusPanels,
  networkFailures,
  // Reported, not asserted. See the comment on `record` above.
  thirdPartyFailures: [...new Set(thirdPartyFailures)],
  total: checks.length,
  passed: checks.length - failures.length,
  checks,
}
fs.writeFileSync(path.join(ROOT, 'scripts/media-matrix-ap-results.json'), JSON.stringify(out, null, 2) + '\n')
console.log(`${out.passed}/${out.total} — fixture ${provenance.marker} @ ${provenance.fixtureCommit}${BREAK ? ` — control ${BREAK}` : ''}`)

if (BREAK) {
  if (!failures.length) { console.error(`CONTROL DID NOT FIRE: ${BREAK}`); process.exit(1) }
  console.log(`control "${BREAK}" fired: ${failures.length} failure(s)`)
  process.exit(0)
}
process.exit(failures.length === 0 ? 0 : 1)
