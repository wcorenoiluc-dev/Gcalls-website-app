# P1 — the media-group contract

Status: **contract + guard landed, render-site rollout not begun.**
Suite: `npm run test:media-groups` — 56/56 (contract 28, real PHP 28), 8 controls fire.

## What P1 settles

A composite visual can be replaced two ways at once: one image for the whole
stage, or one image per layer. Both sets of values exist simultaneously, so
something has to decide which renders — and the thing that decides must not be
array order, manifest order or render order, because all three move for reasons
that have nothing to do with what belongs on screen.

P1 makes the decision **declared**:

```
group  { groupId, wholeSlotId, layerSlotIds, precedence: "whole-over-layers", preserveLayerValues: true }
slot   { mediaSlotId, visualRole, groupId | null, slotKind, defaultDisplayMode, fallbackOwner, routeCapability }
```

`src/content/mediaResolve.ts` reads `precedence` and `slotKind` and nothing
else. Reorder anything — the contract array, the manifest's fields, the content
object, `layerSlotIds` — and the outcome is identical; the suite plants each
reorder and proves it, in JavaScript and again in PHP.

## The seven rules, and where each is proved

| Rule | Proof |
|---|---|
| 1 whole with valid media overrides all layers | `rule 1`, control `whole-does-not-win`, control `order-precedence` |
| 2 layer values remain stored while whole is active | `rule 2`, control `layer-not-preserved` |
| 3 removing whole restores the configured layers | `rule 3` |
| 4 removing one layer restores only that layer's mockup | `rule 4` ×2 |
| 5 invalid/deleted/blocked whole falls back to the layers | `rule 5` ×3 (missing, blocked, unsupported_mime), control `invalid-whole-not-fallen-back` |
| 6 invalid child falls back only that child | `rule 6`, control `invalid-layer-takes-siblings` |
| 7 reordering cannot change rendering | `rule 7` ×2 in JS, `reorder:` ×3 in PHP |

## Legacy

All 55 shipped `mediaSlotId`s keep their storage keys byte-for-byte. No
migration, no rename, no change to `SCHEMA_VERSION` (still 2 — it describes the
stored record, which P1 does not touch). The suite compares the slot ids and
every slot default against `HEAD`'s manifest, not against a list written by
hand.

`MANIFEST_VERSION` goes 2 → 3: additive keys only (`capability`, `mediaGroups`,
`mediaSlots`, `Field.media`), so Content Studio 0.2.12 reading a manifest 3 sees
everything it saw before and no groups.

## The 80 slots

`src/content/mediaContract.ts` is **generated** from the P0 render-graph
inventory and the shipped manifest (`npm run media:contract`, `--check` in CI).
Hand-transcribing 80 slot ids produces a table that looks right and nobody can
check; the generator is the reviewable artefact.

```
SLOTS 80 = SHIPPED 55 + PLANNED 25      GROUPS 9
```

`shipped` — an editable field in `content-manifest.json` today.
`planned` — named by the contract, **not** an editable field. It arrives with
the render rollout, mounted and consumed in the same change. Nothing declares a
control that does nothing: the schema audit's "every declared field is read by
the component" rule stays intact, and `PUBLIC_DEFAULT_CHANGED` stays `NO`.

## Media-only routes

Seven routes (`internationalCalling`, `education`, `finance`, `insurance`,
`realEstate`, `ecommerce`, `bpo`) carry `capability: "media"`.

Enforcement is in the **schema**, not in the admin's markup: on a media route
`Schema::sanitize()` narrows the field schema to media keys before it looks at
a single value, so a non-media key is never sanitized, never defaulted, never
stored and never echoed back. A declared non-media key sent to a media route is
refused **by name** (`not_media_key:<key>`); an undeclared key is still dropped
quietly, because noise is not an attack. `Schema::media_only_violations()`
refuses the whole route if the manifest ever declares copy on it, and SEO is
closed to media routes at the REST layer.

The badge `CÓ THỂ CHỈNH ẢNH` appears when a media route actually exposes a
media field. Until the rollout these seven expose none, so they keep the review
label — a badge promising picture editing above a page with no picture control
is a worse lie than a dull accurate one.

## Running it

```
npm run media:contract                 # regenerate the contract table
npm run media:contract -- --check      # fail if stale
npm run test:media-groups              # full suite, boots the fixture on :9777
npm run test:media-groups -- --no-php  # contract + resolver only
npm run test:media-groups -- --break=<control>
```

Controls: `duplicate-slot-id`, `cross-route-leak`, `order-precedence`,
`whole-does-not-win`, `layer-not-preserved`, `invalid-whole-not-fallen-back`,
`invalid-layer-takes-siblings`, `media-only-accepts-text`. Each plants a defect
in what the system is **given** — never in the expected value — and the run must
fail.

The fixture is `wordpress/fixture/boot.sh`, port 9777 by default, never :9600.
