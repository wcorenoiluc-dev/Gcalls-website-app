#!/usr/bin/env node
/**
 * i18n contract: locale resolution, Polylang slugs, the multilingual route
 * registry and the switcher's visibility rule — run without a browser.
 *
 *   node scripts/i18n-contract.mjs
 *
 * The switcher (src/components/navigation/LanguageSwitcher.tsx) renders only
 * when alternatesFor(path).length >= 2, so asserting alternatesFor here is
 * asserting what the header and mobile menu show.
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
eq('switcher labels', L.LOCALES.map((l) => l.label), ['VI', 'EN', 'TH', '日本語', '한국어', '简体中文'])

// Production state: only Vietnamese public, no approved translation.
eq('public locales', L.PUBLIC_LOCALES().map((l) => l.code), ['vi'])
eq('registry empty', Object.keys(R.TRANSLATED_ROUTES).length, 0)
for (const p of ['/', '/blog/', '/gcalls-plus-webphone/', '/lien-he/']) eq(`switcher hidden on ${p}`, R.alternatesFor(p).length < 2, true)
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
