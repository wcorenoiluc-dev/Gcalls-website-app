// Read-only post-deploy check: CRM 0.1.3 + Shell 0.4.12 on gcalls.co.
// Anonymous, GET only, never fills or submits the form, GA4 collect hits aborted.
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = 'https://gcalls.co'
const inv = JSON.parse(fs.readFileSync('/Users/macos/Desktop/Gcalls/App/gcalls-crm-0.1.0/scripts/content-route-inventory.json', 'utf8'))
const ROUTES = inv.rows.map((r) => r.path)
const res = []
const check = (n, ok, d = '') => { res.push({ n, ok: !!ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`) }
const bust = () => 'v0412=' + Date.now()

// 1. 38 routes 200 + bundle
let bundles = new Set()
for (const p of ROUTES) {
  const r = await fetch(`${BASE}${p}?${bust()}`, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 gcalls-postdeploy-check' } })
  const h = r.status === 200 ? await r.text() : ''
  const b = (h.match(/gcalls-react-shell\/dist\/assets\/(main-[\w-]+\.js)\?ver=([\w.]+)/) || h.match(/(main-[\w-]+\.js)/) || [])
  if (b[1]) bundles.add(b[1] + (b[2] ? '@' + b[2] : ''))
  check(`route ${p}`, r.status === 200, `HTTP ${r.status}`)
}
check('bundle.single_0412', bundles.size === 1 && [...bundles][0].startsWith('main-Ch_fQ1dZ.js'), [...bundles].join(','))

// 2. thank-you route OFF
const ty = await fetch(`${BASE}/cam-on-dang-ky/?${bust()}`, { redirect: 'manual' })
check('thankyou.off_404', ty.status === 404, `HTTP ${ty.status}`)

// 3. form config endpoint state as emitted on /lien-he/ (no POST)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const w of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
    const posts = []
    await ctx.route('**/*', (r) => {
      const req = r.request(); const u = req.url()
      if (req.method() !== 'GET' && /(^|\.)gcalls\.co$/.test(new URL(u).hostname)) posts.push(req.method() + ' ' + u)
      if (/google-analytics\.com\/(g\/)?collect|google\.com\/g\/collect|analytics\.google\.com/.test(u)) return r.abort()
      if (/gcalls-crm\/v1\/leads/.test(u) && req.method() === 'POST') return r.abort()
      return r.continue()
    })
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', (e) => errs.push(String(e)))
    const r = await page.goto(`${BASE}/lien-he/?utm_source=chatgpt.com&${bust()}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-lead-form]', { timeout: 15000 }).catch(() => {})
    const d = await page.evaluate(() => ({
      state: document.querySelector('[data-lead-form]')?.getAttribute('data-lead-state') ?? null,
      cfg: window.gcallsCrmForm ? { enabled: window.gcallsCrmForm.enabled, thankYouUrl: window.gcallsCrmForm.thankYouUrl ?? null, privacy: window.gcallsCrmForm.privacyUrl ?? window.gcallsCrmForm.privacy_url ?? null } : null,
      consent: !!document.querySelector('input[name=consent]'),
      consentLink: [...document.querySelectorAll('[data-lead-form] a')].map((a) => a.getAttribute('href')).filter((h) => /chinh-sach-bao-mat/.test(h || '')),
      submit: !!document.querySelector('[data-lead-form] button[type=submit]'),
      ls: Object.keys(localStorage).filter((k) => /gcalls|lead|utm/i.test(k)),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      header: !!document.querySelector('header[data-gcalls-menu-mode]'),
    }))
    check(`lien-he.${w}.http200`, r.status() === 200, String(r.status()))
    check(`lien-he.${w}.form_enabled`, d.state && d.state !== 'disabled' && d.submit, JSON.stringify({ state: d.state, submit: d.submit }))
    check(`lien-he.${w}.thankyou_url_off`, d.cfg && !d.cfg.thankYouUrl, JSON.stringify(d.cfg))
    check(`lien-he.${w}.consent_and_policy_link`, d.consent && d.consentLink.length > 0, d.consentLink.join(','))
    check(`lien-he.${w}.no_browser_storage`, d.ls.length === 0, d.ls.join(','))
    check(`lien-he.${w}.header_no_overflow`, d.header && d.overflow <= 0, `overflow=${d.overflow}`)
    check(`lien-he.${w}.no_js_errors`, errs.length === 0, errs.join(' | ').slice(0, 300))
    check(`lien-he.${w}.no_non_get_to_site`, posts.length === 0, posts.join(','))
    await page.screenshot({ path: `/private/tmp/claude-501/-Users-macos-Desktop-Gcalls-App-Gcalls-website-app/b46e6ff9-ba64-4bf3-b859-4b132612c6b0/scratchpad/lien-he-${w}.png`, fullPage: false })
    await ctx.close()
  }
} finally { await browser.close() }
const f = res.filter((r) => !r.ok)
console.log(`\n${res.length - f.length}/${res.length} PASS`)
process.exit(f.length ? 1 : 0)
