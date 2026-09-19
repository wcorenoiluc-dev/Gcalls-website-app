# P2 — release plan (NOT executed)

Nothing in P2 has been packaged or deployed. `DEPLOYED_VERSION` is unchanged and
`LIVE_AVAILABLE_SLOTS` is not measurable from here. This file is the plan for
the release step, to be run only after owner acceptance.

## Versions running in the fixture (unbumped, deliberately)

| Component | Fixture | Planned at release |
|---|---|---|
| Content Studio | 0.2.12 | **0.3.0** — composite UI, capability guard, media-only routes |
| React Shell | 0.3.14 | **0.4.0** — 23 new media slots, `CompositeStage`, panel split |
| Theme | 0.8.8 | unchanged |
| Core | 0.9.7 | unchanged |
| Manifest | 3 | 3 (already bumped in P1) |
| Schema | 2 | **2 — do not bump** |

A **minor** bump on both plugins, not a patch: P2 adds a capability model, a new
editor surface and 23 storage keys. `SCHEMA_VERSION` stays 2 because no stored
record changed shape — bumping it would tell every existing row it needs a
migration it does not need.

## Pre-release gates (all currently green, on the fixture)

```
npm run media:contract -- --check
npm run test:media-gates
npm run test:media-groups
npm run test:content-schema && npm run test:media-manifest && npm run test:media-contract
npm run test:media-ui
node scripts/media-matrix-ap.mjs             --base=<fixture>
node scripts/content-studio-composite-ui.mjs --base=<fixture>
node wordpress/scripts/content-studio-preview-ui-audit.mjs --base=<fixture>
node scripts/cs-unicode-roundtrip.mjs        --base=<fixture>
node scripts/fixture-route-verify.mjs        --base=<fixture>
```

Every result file carries a `provenance` block (base, marker, PID, source
commit, fixture commit, plugin versions, `matchesSource`). **A result whose
`matchesSource` is false did not measure this tree — it is not evidence.**

## Deployment reality

The deploy target is **ashernguyenxuanthuy.com**, not gcalls.co, and this
session has no write access to it. A release therefore ends at a built ZIP plus
a checksum; installing it is an owner action.

Before any ZIP is built, re-check the two release traps this project has hit
before:

1. **The exporter's key vocabulary.** A key name the exporter does not know
   silently empties its section. P2 adds 23 keys.
2. **Withheld captures in the package.** A previous ZIP shipped six
   product-gallery `.webp` files that were withheld from publication. The media
   gate must run against the ZIP, not against the working tree.

## Rollback

P2 adds storage keys and never renames or removes one, so reverting the plugins
leaves every existing row readable: the 55 legacy slots are untouched, and the
23 new keys are simply ignored by an older Shell. No data migration, and none to
undo.
