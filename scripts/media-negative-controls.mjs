#!/usr/bin/env node
/**
 * M9 — negative controls for the media contract.
 *
 * Every control mutates REAL SOURCE (PHP, TypeScript, or the generated
 * manifest), runs the guard that is supposed to catch it, and requires that
 * guard to fail. A control that passes while the mutation is installed is
 * reported as INERT and fails the suite, because a guard nobody can break is a
 * guard that proves nothing.
 *
 * Each control asserts three things, in order:
 *   1. the mutation actually changed the file (byte comparison, not intent);
 *   2. the guard then FAILS, naming the assertion it was meant to protect;
 *   3. after restore, the guard PASSES again.
 *
 * The PHP-side controls need the Playground fixture running on :9700.
 *
 * Usage: node scripts/media-negative-controls.mjs
 */
import fs from 'node:fs'
import { execSync } from 'node:child_process'

const FIXTURE = 'http://127.0.0.1:9700/?gcalls_m7=run'

const MEDIA_PHP = 'wordpress/wp-content/plugins/gcalls-content-studio/includes/class-media.php'
const SCHEMA_PHP = 'wordpress/wp-content/plugins/gcalls-content-studio/includes/class-schema.php'
const MEDIA_TS = 'src/lib/gcallsContent/media.ts'
const SECTION_BLOG = 'src/content/sections/blog.ts'
const MANIFEST = 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'
const VOICEBOT = 'src/components/voicebot/sections.tsx'

/**
 * Runs the PHP harness, restarting the fixture if it has died.
 *
 * Playground runs WordPress in WASM with a finite heap, and a suite that
 * reloads mutated PHP repeatedly can exhaust it ("memory access out of
 * bounds"). A crash must not be read as "the guard did not fire" — that would
 * silently convert a dead fixture into a passing control — so a failed fetch
 * reboots and retries once, and a second failure is reported as an error
 * rather than as a result.
 */
async function harness(attempt = 0) {
  try {
    const res = await fetch(FIXTURE)
    return await res.json()
  } catch (e) {
    if (attempt > 0) throw new Error(`fixture unreachable: ${e.message}`)
    execSync('bash /tmp/boot-fixture.sh', { stdio: 'ignore' })
    return harness(attempt + 1)
  }
}

/** Runs a node guard; returns {ok, out}. */
function guard(cmd) {
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, out }
  } catch (e) {
    return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }
  }
}

/**
 * A control is a mutation plus the verifier that must notice it.
 * `expect` names the assertion (or guard output) that has to fail.
 */
const CONTROLS = [
  // ---- PHP: the resolver and the publish gates -----------------------------
  {
    name: 'invalid-attachment-id',
    file: MEDIA_PHP,
    find: "if ( 'attachment' !== get_post_type( $id ) || ! wp_attachment_is_image( $id ) ) {",
    replace: "if ( false ) {",
    verify: 'php',
    expect: /C7|deleted attachment/i,
  },
  {
    name: 'deleted-attachment',
    file: MEDIA_PHP,
    find: "'attachmentStatus' => self::STATUS_MISSING,",
    replace: "'attachmentStatus' => self::STATUS_OK,",
    verify: 'php',
    expect: /C7/i,
  },
  {
    name: 'unsupported-mime',
    file: MEDIA_PHP,
    find: "if ( ! in_array( $mime, self::ALLOWED_MIME, true ) ) {",
    replace: "if ( false ) {",
    verify: 'php',
    expect: /C8 unsupported image MIME/i,
  },
  {
    name: 'blocked-pii-media',
    file: MEDIA_PHP,
    find: "if ( Schema::filename_blocked( $filename ) ) {",
    replace: "if ( false ) {",
    verify: 'php',
    expect: /C9/i,
  },
  {
    name: 'missing-alt',
    file: SCHEMA_PHP,
    find: '$errors[] = "required:{$prefix}{$key}Alt";',
    replace: '/* control: alt requirement removed */',
    verify: 'php',
    expect: /C5/i,
  },
  {
    name: 'decorative-with-alt',
    file: MEDIA_PHP,
    find: "$resolved['alt']         = $decorative ? '' : (string) ( $fields[ $key . self::SUFFIX_ALT ] ?? '' );",
    replace: "$resolved['alt']         = (string) ( $fields[ $key . self::SUFFIX_ALT ] ?? '' );",
    verify: 'php',
    expect: /C6 decorative image carries no alt/i,
  },
  {
    name: 'invalid-display-mode',
    file: SCHEMA_PHP,
    find: "if ( ! in_array( $choice, $options, true ) ) {",
    replace: "if ( false ) {",
    verify: 'php',
    expect: /display mode allowlist|visual mode allowlist/i,
  },
  {
    name: 'focal-out-of-range',
    file: SCHEMA_PHP,
    find: "$clean[ $key ] = max( $min, min( $max, (int) round( (float) $value ) ) );",
    replace: "$clean[ $key ] = (int) round( (float) $value );",
    verify: 'php',
    expect: /focal/i,
  },
  {
    name: 'legacy-home-recropped',
    file: MEDIA_PHP,
    find: "$dm_default = is_array( $dm_field ) && isset( $dm_field['default'] ) ? (string) $dm_field['default'] : 'natural';",
    replace: "$dm_default = is_array( $dm_field ) && isset( $dm_field['default'] ) ? (string) $dm_field['default'] : 'cover';",
    verify: 'php',
    expect: /legacy hero renders natural/i,
  },
  {
    name: 'reset-does-not-restore-default',
    file: SCHEMA_PHP,
    find: "case 'image':\n\t\t\t\t\t$image = self::sanitize_image( $value );",
    replace: "case 'image':\n\t\t\t\t\tif ( empty( $value ) ) { $clean[ $key ] = array( 'id' => 1, 'url' => 'x', 'width' => 1, 'height' => 1, 'filename' => 'x' ); break; }\n\t\t\t\t\t$image = self::sanitize_image( $value );",
    verify: 'php',
    expect: /C12|C13/i,
  },

  // ---- TypeScript: the render contract ------------------------------------
  {
    name: 'visual-mode-ignored',
    file: MEDIA_TS,
    find: "return media !== null && media.visualMode === 'media'",
    replace: 'return media !== null',
    verify: 'node',
    cmd: 'npm run test:media-contract --silent',
    expect: /mockup slot holding an image but left on default/i,
  },

  // ---- Schema/render agreement --------------------------------------------
  {
    name: 'orphan-field',
    verify: 'node',
    cmd: 'node scripts/content-schema-audit.mjs --break=orphan-field',
    breaker: true,
    expect: /CONTROL OK/i,
  },
  {
    name: 'schema-without-render',
    file: SECTION_BLOG,
    find: 'export const BLOG_HERO_CONTENT = withMediaSlots(BLOG_HERO_DEFAULTS, BLOG_HERO_SLOTS)',
    replace:
      "export const BLOG_HERO_CONTENT = { ...withMediaSlots(BLOG_HERO_DEFAULTS, BLOG_HERO_SLOTS), ghostField: 'nothing renders me' }",
    verify: 'node',
    cmd: 'node wordpress/scripts/generate-content-manifest.mjs && node scripts/content-schema-audit.mjs',
    expect: /every schema field is read by the component/i,
    regenerate: true,
  },
  {
    name: 'render-without-schema',
    file: VOICEBOT,
    find: '<VoicebotHandoffMockup />',
    replace: '<VoicebotHandoffMockup />\n        <VoicebotCampaignMockup />',
    verify: 'node',
    cmd: 'node scripts/visual-render-site-inventory.mjs',
    expect: /authored visual\(s\) render with no media slot/i,
  },
  {
    name: 'duplicate-slot-key',
    file: MANIFEST,
    json: true,
    mutate: (m) => {
      const page = m.pages.find((p) => p.key === 'hubspot')
      const sec = page.sections.find((s) => s.key === 'uiPreview')
      /*
       * Two slots cannot have equal names inside one object, so a duplicate
       * key shows up as a SHARED GROUP: promoting `visualAlt` to its own image
       * slot means `visual` and `visualAlt` now both own `visualAlt*`, and
       * editing one moves the other.
       */
      sec.fields.visualAlt = { ...sec.fields.visual }
      return m
    },
    verify: 'node',
    cmd: 'node scripts/media-manifest-guard.mjs',
    expect: /shares the key group|is both a sibling|duplicate|collision/i,
  },
  {
    name: 'dynamic-blog-image-frozen',
    verify: 'node',
    cmd: 'node scripts/content-schema-audit.mjs --break=frozen-dynamic',
    breaker: true,
    expect: /CONTROL OK/i,
  },
]

const results = []
let inert = 0

for (const c of CONTROLS) {
  let before = null
  let mutated = false

  try {
    if (c.file) {
      before = fs.readFileSync(c.file, 'utf8')
      let after
      if (c.json) {
        after = JSON.stringify(c.mutate(JSON.parse(before)), null, 2)
      } else {
        if (!before.includes(c.find)) {
          results.push({ name: c.name, status: 'MUTATION-NOT-APPLIED', detail: 'find string absent' })
          inert += 1
          continue
        }
        after = before.replace(c.find, c.replace)
      }
      if (after === before) {
        results.push({ name: c.name, status: 'MUTATION-NOT-APPLIED', detail: 'file unchanged' })
        inert += 1
        continue
      }
      fs.writeFileSync(c.file, after)
      mutated = true
    }

    // 2. the guard must now fail (or, for a built-in breaker, report CONTROL OK)
    let failed = false
    let out = ''
    if (c.verify === 'php') {
      const report = await harness()
      out = JSON.stringify(report.failures ?? [])
      // A harness that reported nothing at all is a broken fixture, not a
      // passing guard.
      if (typeof report.total !== 'number' || report.total === 0) {
        throw new Error('harness returned no checks — fixture is not healthy')
      }
      failed = (report.failed ?? 0) > 0 && c.expect.test(out)
    } else {
      const r = guard(c.cmd)
      out = r.out
      failed = c.breaker ? c.expect.test(out) : !r.ok && c.expect.test(out)
    }

    results.push({
      name: c.name,
      status: failed ? 'BITES' : 'INERT',
      detail: failed ? '' : out.split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 160),
    })
    if (!failed) inert += 1
  } finally {
    if (mutated && before !== null) fs.writeFileSync(c.file, before)
    if (c.regenerate || c.json) {
      try { execSync('node wordpress/scripts/generate-content-manifest.mjs', { stdio: 'ignore' }) } catch { /* restored below */ }
    }
  }
}

// 3. baseline must be green again
execSync('node wordpress/scripts/generate-content-manifest.mjs', { stdio: 'ignore' })
const baselinePhp = await harness()
const baselineSchema = guard('node scripts/content-schema-audit.mjs')
const baselineSites = guard('node scripts/visual-render-site-inventory.mjs')
const baselineContract = guard('npm run test:media-contract --silent')

const baselineOk =
  (baselinePhp.failed ?? 1) === 0 && baselineSchema.ok && baselineSites.ok && baselineContract.ok

console.log(`media-negative-controls: ${CONTROLS.length} control(s)\n`)
for (const r of results) {
  const mark = r.status === 'BITES' ? '✓' : '✗'
  console.log(`  ${mark} ${r.name.padEnd(34)} ${r.status}${r.detail ? ' — ' + r.detail : ''}`)
}
console.log(`\nbaseline restored and green: ${baselineOk ? 'yes' : 'NO'}`)
console.log(`  php harness      ${baselinePhp.passed}/${baselinePhp.total}`)
console.log(`  schema audit     ${baselineSchema.ok ? 'PASS' : 'FAIL'}`)
console.log(`  render sites     ${baselineSites.ok ? 'PASS' : 'FAIL'}`)
console.log(`  media contract   ${baselineContract.ok ? 'PASS' : 'FAIL'}`)

fs.writeFileSync('scripts/media-negative-control-results.json', JSON.stringify({ results, inert, baselineOk }, null, 2))

if (inert > 0 || !baselineOk) {
  console.log(`\nFAIL — ${inert} inert control(s)${baselineOk ? '' : ', baseline not restored'}`)
  process.exit(1)
}
console.log(`\nPASS — all ${CONTROLS.length} controls bite, baseline restored.`)
