/**
 * The media contract, exercised against the real module.
 *
 * This asserts the decisions that decide what a visitor sees — which mode
 * wins, when the built-in visual comes back, what a legacy row resolves to —
 * on the SHIPPED `src/lib/gcallsContent/media.ts`, not on a restatement of it.
 * A test that re-implements the rule it is checking passes when the rule is
 * wrong, which is the failure mode this release keeps running into.
 *
 * Run: npm run test:media-contract
 */
import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditProvenance } from './lib/audit-provenance.mjs'

const out = join(mkdtempSync(join(tmpdir(), 'gcalls-media-')), 'media.mjs')
await build({
  entryPoints: ['src/lib/gcallsContent/media.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: out,
  logLevel: 'silent',
})
const { readMedia, readMediaSlot, usesMedia, focalPosition } = await import(pathToFileURL(out).href)

let pass = 0
const failures = []
function check(name, condition, detail = '') {
  if (condition) {
    pass += 1
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
  }
}

/** A resolved attachment as WordPress would hand it over. */
const ok = (extra = {}) => ({
  attachmentId: 42,
  id: 42,
  url: 'https://example.test/wp-content/uploads/shot.webp',
  width: 1600,
  height: 900,
  filename: 'shot.webp',
  mime: 'image/webp',
  srcset: 'https://example.test/shot-800.webp 800w',
  sizes: '(max-width: 800px) 100vw, 800px',
  attachmentStatus: 'ok',
  alt: 'Giao diện mẫu',
  decorative: false,
  displayMode: 'contain',
  focalPoint: { x: 50, y: 50 },
  visualMode: 'media',
  ...extra,
})

/* --- default wins on doubt ------------------------------------------------ */

check('empty slot renders the built-in visual', readMediaSlot({ visual: null }, 'visual') === null)

check(
  'mockup slot holding an image but left on default renders the mockup',
  !usesMedia(readMediaSlot({ visual: ok({ visualMode: 'default' }), visualVisualMode: 'default' }, 'visual')),
)

check(
  'mockup slot switched to media renders the image',
  usesMedia(readMediaSlot({ visual: ok(), visualVisualMode: 'media' }, 'visual')),
)

check(
  'removing the image returns to the mockup even while mode says media',
  readMediaSlot({ visual: null, visualVisualMode: 'media' }, 'visual') === null,
)

/* --- unusable attachments fall back, never render broken ------------------ */

for (const status of ['missing', 'blocked', 'unsupported_mime']) {
  check(`${status} attachment falls back to the built-in visual`, readMedia(ok({ attachmentStatus: status })) === null)
}
check('a value with no url falls back', readMedia(ok({ url: '' })) === null)
check('a value with no attachment id falls back', readMedia(ok({ attachmentId: 0, id: 0 })) === null)

/* --- legacy 0.2.9 rows ---------------------------------------------------- */

const legacy = { id: 7, url: 'https://example.test/hero.png', width: 1200, height: 800, filename: 'hero.png' }
const legacyRead = readMedia(legacy)
check('legacy row still resolves', legacyRead !== null)
check(
  'legacy row renders at natural size, not cover',
  legacyRead?.displayMode === 'natural',
  `got ${legacyRead?.displayMode}`,
)
check('legacy row is treated as media, not as an unset mockup', usesMedia(legacyRead))
check('legacy row without focal data centres', focalPosition({ ...legacyRead, displayMode: 'cover' }) === '50% 50%')

/* --- siblings, which only the client can fold during live preview --------- */

const preview = readMediaSlot(
  {
    visual: { id: 9, url: 'https://example.test/p.jpg', width: 100, height: 100, filename: 'p.jpg' },
    visualAlt: 'Ảnh xem trước',
    visualDisplayMode: 'cover',
    visualFocalX: 25,
    visualFocalY: 80,
    visualVisualMode: 'media',
  },
  'visual',
)
check('unresolved sibling alt is read', preview?.alt === 'Ảnh xem trước')
check('unresolved sibling display mode is read', preview?.displayMode === 'cover')
check('unresolved sibling focal point is read', focalPosition(preview) === '25% 80%')

/* --- focal point only means something for cover --------------------------- */

check('focal point is ignored for contain', focalPosition(ok({ displayMode: 'contain', focalPoint: { x: 10, y: 10 } })) === undefined)
check('focal point is ignored for natural', focalPosition(ok({ displayMode: 'natural' })) === undefined)
check('focal point out of range is clamped', readMedia(ok({ displayMode: 'cover', focalPoint: { x: 999, y: -5 } }))?.focalPoint.x === 100)

/* --- alt policy ----------------------------------------------------------- */

check('decorative image carries no alt', readMedia(ok({ decorative: true, alt: 'leaked.webp' }))?.alt === '')
check(
  'decorative sibling also blanks alt',
  readMediaSlot({ visual: ok(), visualDecorative: true, visualAlt: 'leaked' }, 'visual')?.alt === '',
)

/* --- allowlists ----------------------------------------------------------- */

check('unknown display mode falls back', readMedia(ok({ displayMode: 'zoom' }), 'contain')?.displayMode === 'contain')
check('unknown visual mode is treated as media', readMedia(ok({ visualMode: 'javascript:' }))?.visualMode === 'media')

/* -------------------------------------------------------------------------- */

const total = pass + failures.length
console.log(`media-contract-audit: ${pass}/${total} checks`)
if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures) console.log(`  ✗ ${f}`)
  process.exit(1)
}
console.log('PASS — default wins on doubt, legacy rows are unchanged, nothing broken ever renders.')
writeFileSync('scripts/media-contract-results.json', JSON.stringify({ provenance: auditProvenance(null), pass, total, failures }, null, 2))
