# P2 release — R1 record (gates), NOT packaged, NOT deployed

Planned versions (owner, 2026-10-23): Content Studio 0.2.12 → **0.3.0**, React Shell
0.3.14 → **0.4.0**, Theme 0.8.8 unchanged, Core: production's 0.10.12 unchanged (the
fixture's Core 0.9.7 is never a package or a rollback). No bump has been made.

Code measured: **34882ac**. The commit after it adds only artifacts and this file.

## R0 — production, read-only (2026-10-23)

CS 0.2.12, Shell 0.3.14, Core 0.10.12, Theme 0.8.8, all active. 38 routes (16 editable,
22 review, manifest v2), 0 drafts, published content on `home` only (v24, revision 1852).
Re-read at 07:03Z: identical, route by route (hashes in the off-repo snapshot).

## What R1 found and fixed

1. **Dotted schema keys never rendered** (de9c690, Shell). Content Studio stores
   `primaryCta.label` as one flat key; components declare `primaryCta: { label }` and
   `mergeKnown()` asks `'primaryCta' in source`. 193 dotted keys in 69 sections on 15
   of 16 content routes; the audit's 199 = those 193 + label/path of the 3 dotted
   `related.links` repeaters. Present since manifest v2 (live). Fixed by
   `expandDottedFields()` before `mergeKnown()`, declared keys only (generated
   registry), prototype-safe, flat over nested, order-independent. Storage untouched.
2. **sourceDirty counted result files** (9d9158b, harness).
3. **Fixture WordPress floated to 7.1.3** (34882ac, harness). php-wasm's heap fails
   there after a few harness requests; pinned to 7.1.1, the version P3 measured.
   Production runs 7.1.3 on real PHP + MariaDB.

## Gates at 34882ac

| Gate | Result |
|---|---|
| build:wordpress, tree clean after | PASS |
| typecheck / verify:shell / PHP lint (71 files) | PASS |
| ESLint, whole repo | 1 error, pre-existing and unchanged (`scripts/build-product-media-manifest.mjs:20`, recorded in P3); 0 in changed files |
| manifest / media contract / dotted registry `--check` | up to date — 78 slots, 7 groups; 193 dotted keys |
| media-gates, content-schema, media-manifest, media-contract, media-ui | PASS |
| dotted-fields contract | 34/34, registry 193/193, 8/8 controls fire, INERT 0 |
| media-groups (PHP layer) | 86/86, 8/8 controls fire |
| text-orphan (38 routes) | orphan fields 0, consumers 0, duplicates 0, inconclusive 0; 4/4 controls fire |
| dotted render, end to end | 31/31; strip-flat control fires |
| responsive sweep 38×3 + control | PASS + fires |
| fixture routes / preview UI / Unicode | 38/38 / 424/424 / 83/83 |
| media matrix / composite UI | 62/62 / 23/23 |
| child preservation (7 groups) | **2 of 3 runs 154/154**; run 1 151/154 — the UI publish confirmation exceeded 30 s on `gcallsPlus.performance` (byte-identical 21/21 in that run too) |
| child preservation control | fires |
| media responsive 6×8 | 337/337 |
| fixture ownership | 14/14, INERT 0 |

Every artifact: sourceCommit 34882ac, sourceDirty false; fixture-backed ones
matchesSource true with marker, base and CS/Shell/Theme/Core/WP versions.

## Separate finding, not fixed

21 `url` fields reach the stored row and are read, but never become an href: list
items marked `current` (no self-link) and `finalCta.primaryCta.path` wherever the page
passes a lead context (FinalCtaBand links the canonical lead form). Editable, no effect.

## Production writes

None. R0 and the re-read used GET only; no Content Studio POST endpoint was called.
