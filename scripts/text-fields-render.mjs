#!/usr/bin/env node
/**
 * The 24 text fields that used to be editable with no effect, end to end
 * through Content Studio's real REST and editor.
 *
 * Content (overview.description on crm / helpdesk / pos / hubspot, blog
 * faq.h2): draft → publish → stored row byte-identical → the text on the public
 * page, inside the section it belongs to; then restore-defaults → the default
 * text again and no stored row.
 *
 * Technical (benefits.items[].n on qcCenter / gcallsCx, helpdesk
 * useCases.items[].n, platforms[].id on crm / helpdesk, testimonials
 * items[].id on gcallsPlus and home):
 *   - the editor renders no control for them;
 *   - a payload that sends them anyway is stored without them;
 *   - the public page keeps every element id and anchor it had before.
 *
 * Writes content, so it runs only on a fixture that proves it is this tree.
 *
 * Usage:
 *   node scripts/text-fields-render.mjs --base=http://127.0.0.1:98xx
 *   node scripts/text-fields-render.mjs --base=... --break=<control>
 *     no-publish   drafts saved, never published → every content DOM check must fail
 *     wrong-route  each row published to another route → every content DOM check must fail
 *     lost-key     the key is sent misspelled → every content DOM check must fail
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
const CONTROLS = ['no-publish', 'wrong-route', 'lost-key']
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:(9600|9777)(\/|$)/.test(BASE)) { console.error('refusing the demo / foreign port — this suite writes content'); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}" — one of ${CONTROLS.join(', ')}`); process.exit(2) }

const identity = JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '20', `${BASE}/?gcalls_fixture_identity=1`], { encoding: 'utf8' }))
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
if (String(identity.sourceCommit).slice(0, 7) !== head.slice(0, 7)) { console.error(`INCONCLUSIVE — fixture is ${identity.sourceCommit}, tree is ${head.slice(0, 7)}`); process.exit(2) }

const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const page = (key) => MANIFEST.pages.find((p) => p.key === key)
const sectionOf = (route, key) => page(route).sections.find((s) => s.key === key)
const s0 = (t) => sectionOf(t.route, t.section)

const CONTENT = [
  { route: 'crmIntegration', section: 'overview', key: 'description', where: 'section[aria-labelledby="tong-quan-crm"]', value: 'Mô tả CRM đã xuất bản — kiểm thử ổ ữ 1' },
  { route: 'helpdeskIntegration', section: 'overview', key: 'description', where: 'section[aria-labelledby="tong-quan-helpdesk"]', value: 'Mô tả Helpdesk đã xuất bản — kiểm thử ổ ữ 2' },
  { route: 'posIntegration', section: 'overview', key: 'description', where: 'section[aria-labelledby="tong-quan-pos"]', value: 'Mô tả POS đã xuất bản — kiểm thử ổ ữ 3' },
  { route: 'hubspot', section: 'overview', key: 'description', where: 'section[aria-labelledby="tong-quan-hubspot"]', value: 'Mô tả HubSpot đã xuất bản — kiểm thử ổ ữ 4' },
  { route: 'blog', section: 'faq', key: 'h2', where: 'h2[id$="-faq"]', value: 'Hỏi đáp blog đã xuất bản — kiểm thử ổ ữ 5' },
]
const TECH = [
  { route: 'qcCenter', section: 'benefits', list: 'items', sub: 'n' },
  { route: 'gcallsCx', section: 'benefits', list: 'items', sub: 'n' },
  { route: 'helpdeskIntegration', section: 'useCases', list: 'items', sub: 'n' },
  { route: 'crmIntegration', section: 'platforms', list: 'platforms', sub: 'id' },
  { route: 'helpdeskIntegration', section: 'platforms', list: 'platforms', sub: 'id' },
  { route: 'gcallsPlus', section: 'testimonials', list: 'items', sub: 'id' },
  { route: 'home', section: 'testimonials', list: 'items', sub: 'id' },
]

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 300) })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const admin = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await admin.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 90000 })
if (!(await admin.evaluate(() => !!window.GcallsContentStudio))) { console.error('INCONCLUSIVE — no Content Studio bootstrap'); process.exit(2) }

/** POST one REST action as the admin and return the route's stored section afterwards. */
async function rest(route, section, action, fields) {
  return admin.evaluate(async ({ route, section, action, fields }) => {
    const g = window.GcallsContentStudio
    const H = { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }
    const get = async () => (await fetch(`${g.restUrl}/content/${route}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
    const out = {}
    if (action === 'publish' || action === 'draft') {
      const save = await fetch(`${g.restUrl}/content/${route}/draft`, { method: 'POST', headers: H, body: JSON.stringify({ section, fields }) })
      out.save = save.status
      out.saveBody = (await save.text()).slice(0, 300)
      if (action === 'publish' && save.status === 200) {
        const meta = (await get()).meta
        const pub = await fetch(`${g.restUrl}/content/${route}/publish`, { method: 'POST', headers: H, body: JSON.stringify({ section, fields, baseVersion: meta?.version }) })
        out.publish = pub.status
        out.pubBody = (await pub.text()).slice(0, 300)
      }
    } else if (action === 'restore-defaults') {
      const r = await fetch(`${g.restUrl}/content/${route}/restore-defaults`, { method: 'POST', headers: H, body: JSON.stringify({ section }) })
      out.restore = r.status
      out.restoreBody = (await r.text()).slice(0, 300)
    }
    const after = await get()
    out.published = after.sections?.[section] ?? null
    out.draft = after.draft?.sections?.[section] ?? null
    return out
  }, { route, section, action, fields })
}

/** The public page: status, the text inside `where`, every element id and anchor. */
async function render(route, where) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const res = await p.goto(`${BASE}${page(route).path}?cb=${Date.now()}`, { waitUntil: 'networkidle', timeout: 60000 })
  if (route === 'blog') await p.waitForTimeout(2500)
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
  const dom = await p.evaluate((where) => ({
    where: where ? [...document.querySelectorAll(where)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | ') : null,
    ids: [...document.querySelectorAll('#root [id]')].map((e) => e.id).filter((id) => !/^radix-|^:r/.test(id)),
    hrefs: [...document.querySelectorAll('#root a[href]')].map((a) => a.getAttribute('href')),
    text: document.querySelector('#root')?.innerText ?? '',
    techInMarkup: (document.querySelector('#root')?.outerHTML ?? '').includes('ZTECH'),
    routePath: window.__GCALLS_SHELL_CONFIG__?.routePath ?? null,
  }), where)
  await p.close()
  return { status: res?.status() ?? 0, ...dom }
}

/* ── Defaults, before anything is written ─────────────────────────────── */
const before = {}
for (const c of CONTENT) {
  const dom = await render(c.route, c.where)
  const def = sectionOf(c.route, c.section).defaults[c.key]
  before[c.route] = dom
  check(`[${c.route}.${c.section}.${c.key}] default renders in its place`, dom.status === 200 && dom.where.includes(def), dom.where)
}
for (const t of TECH) if (!before[t.route]) before[t.route] = await render(t.route, null)

/* ── Content: publish → DOM; restore-defaults → default ──────────────── */
for (const c of CONTENT) {
  const key = BREAK === 'lost-key' ? `${c.key}Zz` : c.key
  const target = BREAK === 'wrong-route' ? (c.route === 'crmIntegration' ? 'helpdeskIntegration' : 'crmIntegration') : c.route
  const targetSection = BREAK === 'wrong-route' && !sectionOf(target, c.section) ? 'overview' : c.section
  const s = await rest(target, targetSection, BREAK === 'no-publish' ? 'draft' : 'publish', { [key]: c.value })
  check(`[${c.route}.${c.section}.${c.key}] draft saved`, s.save === 200, `${s.save} ${s.saveBody}`)
  if (!BREAK) {
    check(`[${c.route}.${c.section}.${c.key}] published`, s.publish === 200, `${s.publish} ${s.pubBody}`)
    check(`[${c.route}.${c.section}.${c.key}] stored byte-identical`, s.published?.[c.key] === c.value, JSON.stringify(s.published?.[c.key]))
  }
  const dom = await render(c.route, c.where)
  check(`[${c.route}.${c.section}.${c.key}] published value renders in its place`, dom.status === 200 && dom.routePath === page(c.route).path && dom.where.includes(c.value), dom.where)
  if (BREAK) continue
  check(`[${c.route}.${c.section}.${c.key}] ids unchanged after publish`, JSON.stringify(dom.ids) === JSON.stringify(before[c.route].ids))
  const r = await rest(c.route, c.section, 'restore-defaults')
  check(`[${c.route}.${c.section}.${c.key}] restore-defaults accepted`, r.restore === 200, `${r.restore} ${r.restoreBody}`)
  check(`[${c.route}.${c.section}.${c.key}] no stored row after restore`, !r.published || !(c.key in r.published), JSON.stringify(r.published))
  const back = await render(c.route, c.where)
  const def = sectionOf(c.route, c.section).defaults[c.key]
  check(`[${c.route}.${c.section}.${c.key}] default renders again after restore`, back.where.includes(def) && !back.where.includes(c.value), back.where)
  check(`[${c.route}.${c.section}.${c.key}] page identical to before after restore`, back.text === before[c.route].text && JSON.stringify(back.hrefs) === JSON.stringify(before[c.route].hrefs))
}

if (!BREAK) {
  /* ── Technical: no editor control ──────────────────────────────────── */
  for (const t of TECH) {
    const ui = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    await ui.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${t.route}`, { waitUntil: 'networkidle', timeout: 90000 })
    await ui.waitForFunction(() => document.querySelector('.gcs-accordion__btn'), null, { timeout: 30000 })
    const btn = ui.locator('.gcs-accordion__btn').filter({ has: ui.locator('.gcs-accordion__label', { hasText: s0(t).label }) }).first()
    if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click()
    await ui.waitForTimeout(800)
    const fields = await ui.evaluate((section) => [...document.querySelectorAll(`.gcs-field[data-section="${section}"]`)].map((f) => f.dataset.field), t.section)
    const listFields = fields.filter((f) => f.startsWith(`${t.list}.`))
    const exposed = listFields.filter((f) => f.split('.').pop() === t.sub)
    check(`[${t.route}.${t.section}.${t.list}[].${t.sub}] editor shows the list's other controls`, listFields.length > 0, fields.slice(0, 8).join(','))
    check(`[${t.route}.${t.section}.${t.list}[].${t.sub}] no editor control`, listFields.length > 0 && exposed.length === 0, exposed.join(','))
    await ui.close()
  }

  /* ── Technical: a payload that sends them anyway ─────────────────────── */
  for (const t of TECH) {
    const s = sectionOf(t.route, t.section)
    const items = s.defaults[t.list].map((it, i) => ({ ...it, [t.sub]: `ZTECH-${t.sub}-${i}` }))
    const r = await rest(t.route, t.section, 'publish', { [t.list]: items })
    const stored = r.published?.[t.list]
    check(`[${t.route}.${t.section}] payload with ${t.sub} accepted or refused cleanly`, r.save === 200 || r.save === 400, `${r.save} ${r.saveBody}`)
    check(`[${t.route}.${t.section}] ${t.list}[].${t.sub} never stored`, !JSON.stringify(r.published ?? {}).includes('ZTECH') && !JSON.stringify(r.draft ?? {}).includes('ZTECH'), JSON.stringify(stored)?.slice(0, 200))
    const dom = await render(t.route, null)
    check(`[${t.route}.${t.section}] nothing of it in the page`, !dom.text.includes('ZTECH'))
    check(`[${t.route}.${t.section}] nothing of it in any attribute`, !dom.techInMarkup)
    check(`[${t.route}.${t.section}] element ids unchanged`, JSON.stringify(dom.ids) === JSON.stringify(before[t.route].ids), `${dom.ids.length} vs ${before[t.route].ids.length}`)
    check(`[${t.route}.${t.section}] anchors unchanged`, JSON.stringify(dom.hrefs) === JSON.stringify(before[t.route].hrefs))
    await rest(t.route, t.section, 'restore-defaults')
  }
}
await browser.close()

const failures = checks.filter((c) => !c.pass)
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass || !c.detail ? '' : ` — ${c.detail}`}`)
const domChecks = checks.filter((c) => /published value renders in its place/.test(c.name))
if (BREAK) {
  const fired = domChecks.length === CONTENT.length && domChecks.every((c) => !c.pass)
  console.log(fired ? `control "${BREAK}" fired — ${domChecks.length}/${domChecks.length} content DOM checks failed` : `CONTROL DID NOT FIRE — ${BREAK} (${domChecks.filter((c) => !c.pass).length}/${domChecks.length} failed)`)
  process.exit(fired ? 0 : 1)
}
fs.writeFileSync(path.join(ROOT, 'scripts/text-fields-render-results.json'), JSON.stringify({ suite: 'text fields end to end', provenance: auditProvenance(BASE, { root: ROOT, identity }), total: checks.length, passed: checks.length - failures.length, contentFieldsProven: domChecks.filter((c) => c.pass).length, checks }, null, 2) + '\n')
console.log(`${checks.length - failures.length}/${checks.length} · content fields with a published DOM effect ${domChecks.filter((c) => c.pass).length}/${CONTENT.length}`)
process.exit(failures.length || domChecks.length !== CONTENT.length ? 1 : 0)
