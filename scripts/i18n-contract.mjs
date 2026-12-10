#!/usr/bin/env node
/**
 * i18n contract: locale resolution, Polylang slugs, the multilingual route
 * registry and the switcher's visibility rule — run without a browser.
 *
 *   node scripts/i18n-contract.mjs
 *
 * Since 0.4.7 the switcher always renders (VI + the pending languages); what
 * it LINKS is switcherEntries() — asserted here — and alternatesFor() still
 * decides hreflang. Also checks that the plugin's PHP fallback constants and
 * generated public-ui.json agree with the TS sources.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const cache = {}
function load(rel) {
  const file = path.join(ROOT, rel)
  if (cache[file]) return cache[file]
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const mod = { exports: {} }
  cache[file] = mod.exports
  const req = (spec) => load(path.join(path.dirname(rel), spec.replace(/^\.\//, '') + '.ts'))
  new Function('module', 'exports', 'require', js)(mod, mod.exports, req)
  return mod.exports
}

const L = load('src/i18n/locales.ts')
const R = load('src/i18n/routes.ts')
const S = load('src/i18n/switcher.ts')
let pass = 0
const fails = []
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fails.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }

// Locale resolution — a prefix only counts as a whole first segment.
eq('resolve /', L.resolveLocale('/'), 'vi')
eq('resolve vi slug starting with en', L.resolveLocale('/english-lesson-for-sales/'), 'vi')
eq('resolve /enx', L.resolveLocale('/enx'), 'vi')
eq('resolve /en', L.resolveLocale('/en'), 'en')
eq('resolve /en/x/', L.resolveLocale('/en/x/'), 'en')
eq('resolve /zh-hans/x/', L.resolveLocale('/zh-hans/x/'), 'zh')
eq('resolve /ko/', L.resolveLocale('/ko/'), 'ko')
eq('strip /th/a/', L.stripLocale('/th/a/'), '/a/')
eq('strip vi', L.stripLocale('/gcalls-plus-webphone/'), '/gcalls-plus-webphone/')
eq('localize / ja', L.localizePath('/', 'ja'), '/ja/')
eq('localize vi', L.localizePath('/blog/', 'vi'), '/blog/')
eq('polylang slugs', ['vi', 'en', 'th', 'ja', 'ko', 'zh'].map(L.polylangSlug), ['vi', 'en', 'th', 'ja', 'ko', 'zh-hans'])
eq('wp locales', L.LOCALES.map((l) => l.wpLocale), ['vi', 'en_US', 'th', 'ja', 'ko_KR', 'zh_CN'])
eq('switcher labels', L.LOCALES.map((l) => l.label), ['VI', 'EN', 'TH', 'JA', 'KO', 'ZH'])

// Production state: only Vietnamese public, no approved translation.
eq('public locales', L.PUBLIC_LOCALES().map((l) => l.code), ['vi'])
eq('registry empty', Object.keys(R.TRANSLATED_ROUTES).length, 0)
for (const p of ['/', '/blog/', '/gcalls-plus-webphone/', '/lien-he/']) eq(`no hreflang alternates on ${p}`, R.alternatesFor(p).length < 2, true)
// Switcher entries today: VI current (links to the page itself), 5 pending, no other link.
for (const p of ['/', '/blog/', '/lien-he/']) {
  const e = S.switcherEntries(p, 'vi')
  eq(`switcher kinds ${p}`, e.map((x) => [x.locale.code, x.kind]), [['vi', 'current'], ['en', 'pending'], ['th', 'pending'], ['ja', 'pending'], ['ko', 'pending'], ['zh', 'pending']])
  eq(`switcher vi href ${p}`, e[0].href, p)
  eq(`switcher pending have no href ${p}`, e.filter((x) => x.kind === 'pending').some((x) => 'href' in x), false)
}
// On a hidden-locale URL (should never be linked, but can be typed) VI is still current.
eq('hidden locale url keeps VI current', S.switcherEntries('/a/', 'en').find((x) => x.kind === 'current').locale.code, 'vi')
eq('switcher names', L.LOCALES.map((l) => l.name), ['Tiếng Việt', 'English', 'ไทย', '日本語', '한국어', '中文'])

// Plugin data: generated public-ui.json == TS sources; PHP fallback constants == generated data.
const UI = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/public-ui.json'), 'utf8'))
eq('public-ui locales', UI.locales.map((l) => [l.code, l.label, l.name, l.public]), L.LOCALES.map((l) => [l.code, l.label, l.name, l.public]))
eq('public-ui contact', [UI.contact.phoneHref, UI.contact.messengerHref, UI.contact.zaloHref], ['tel:+842873025469', 'https://m.me/gcallsvietnam', 'https://zalo.me/2550381247068031429'])
const php = fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/includes/class-react-shell-public-ui.php'), 'utf8')
const phpConst = (n) => (php.match(new RegExp(`const ${n}\\s*=\\s*'([^']+)'`)) || [])[1]
eq('php fallback phoneHref', phpConst('FALLBACK_PHONE_HREF'), UI.contact.phoneHref)
eq('php fallback messenger', phpConst('FALLBACK_MESSENGER_HREF'), UI.contact.messengerHref)
eq('php fallback zalo', phpConst('FALLBACK_ZALO_HREF'), UI.contact.zaloHref)
eq('php fallback phone', phpConst('FALLBACK_PHONE'), UI.contact.phone)
eq('no fake translated path', R.translatedPath('/gcalls-plus-webphone/', 'en'), null)

// Simulated future state: EN public + one approved translation, TH hidden with one.
const en = L.LOCALES.find((l) => l.code === 'en')
en.public = true
R.TRANSLATED_ROUTES['/gcalls-plus-webphone/'] = { en: '/en/gcalls-plus-webphone/', th: '/th/gcalls-plus-webphone/' }
R.TRANSLATED_ROUTES['/bad/'] = { en: '/bad-en/' } // missing locale prefix: must be rejected
eq('alternates translated page', R.alternatesFor('/gcalls-plus-webphone/').map((a) => [a.locale.code, a.href]), [['vi', '/gcalls-plus-webphone/'], ['en', '/en/gcalls-plus-webphone/']])
eq('hidden TH never listed', R.alternatesFor('/gcalls-plus-webphone/').some((a) => a.locale.code === 'th'), false)
eq('untranslated page keeps switcher hidden', R.alternatesFor('/lien-he/').length, 1)
eq('entry without prefix rejected', R.translatedPath('/bad/', 'en'), null)

console.log(`i18n-contract: ${pass} passed, ${fails.length} failed`)
for (const f of fails) console.log('  FAIL ' + f)
process.exit(fails.length ? 1 : 0)
