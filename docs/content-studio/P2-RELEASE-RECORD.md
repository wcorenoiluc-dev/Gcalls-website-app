# P2 release — Content Studio 0.3.0 + React Shell 0.4.0 (DEPLOYED, accepted)

Production: ashernguyenxuanthuy.com (WordPress 7.1.3). Deployed 2026-10-24 by
the owner's wp-admin session (Plugins → Add New → Upload → "Thay thế bản hiện
tại với bản đã tải lên"), CS first, then Shell. Audit trail of the work that
led here: `P2-URL-AUDIT-RECORD.md`.

## Versions

| component | before | after |
|---|---|---|
| Gcalls Content Studio | 0.2.12 | **0.3.0** |
| Gcalls React Shell | 0.3.14 | **0.4.0** |
| Gcalls Core | 0.10.12 | 0.10.12 (not touched) |
| gcalls-theme | 0.8.8 | 0.8.8 (not touched) |
| WordPress | 7.1.3 | 7.1.3 |

Source: branch `feature/international-industries-resources-content`, commit
`271e305fd0fd29c54d094e96b7ddf32488521200` (packages), clean tree.

## Packages

Built A in the repo and B in a fresh worktree (`npm ci --offline`) at 271e305:
byte-identical. Each `.sha256` sidecar contains `<sha256>  <filename>`; the
sha256 in it equals the ZIP's own (`shasum -a 256` vs `cat`, 64 hex chars).

| file | sha256 (= sidecar content) |
|---|---|
| gcalls-content-studio-0.3.0-271e305.zip | `b8bee0749e93156515e0c9a095c90ec24f109ac1ebee812eafcd928e2793f024` |
| gcalls-react-shell-0.4.0-271e305.zip | `05eafb66087e455bd448f9cb673a42bb31aea08a2158fb20436318f4fb0f5920` |
| rollback gcalls-content-studio-0.2.12-e4794e0.zip | `d9cb2eb48f05e288e94973d25937cfcb114da2a328d69a78fcd2ddec343efcfb` |
| rollback gcalls-react-shell-0.3.14.zip | `a7468495dc147cfcd98a6df2555af6844a8e2d929307be34c579f60f0028e281` |

The bytes chosen in the browser's file input were hashed in-page before each
upload: equal to the table. The CS ZIP is byte-identical to the 992bbfd and
08af6e9 ones (Content Studio unchanged since d72173a).

Checks: single root, `unzip -t` clean, headers 0.3.0 / 0.4.0, every non-dist
file tracked and identical to HEAD, dist identical to the build, Vite-manifest
self-check 0 missing, no map/log/env/local path/secret; manifest v3, 78 slots,
7 groups, no `id` repeater sub-field.

Smoke from the extracted ZIPs (read-only mounts, tree hashes equal before and
after, own fixture per suite, WP 7.1.1): media matrix 62/62 · composite 23/23
(rerun; first attempt's fixture was gone before the first request) · routes
38/38 · dotted render 31/31 · text orphan 0 · preview UI PASS · Unicode PASS ·
child preservation 154/154 · url effect 0 without · url render 151/151 (21/21)
· text effect 0 without · text render 98/98 (5/5) · interim CS 0.3.0 + Shell
0.3.14 (rollback ZIP) 9/9. Evidence: `offrepo-p2-release/r4-packages-271e305`,
`r4-smoke-271e305`.

### Superseded, never deployed (kept, not overwritten)

| packages | reason |
|---|---|
| `*-992bbfd.zip` | 21 url fields with no effect |
| `*-08af6e9.zip` | 24 text fields with no effect (closed 9a94448) |
| `*-7515bef.zip` (scratchpad only) | gcallsPlus testimonial id exposed (closed d7a1092) |

Notes: `wordpress/dist/SUPERSEDED_NOT_DEPLOYED-992bbfd.txt`, `-08af6e9.txt`.

## Deploy

| step | time (UTC) | result |
|---|---|---|
| pre-deploy snapshot (Gate D) | 07:11 | matches R0: manifest v2 sha d65e6481…, content list 1fc6798f…, home v24 rev 1852, drafts 0, 18 posts, 38/38 HTTP 200, all 0.3.14 |
| upload CS 0.3.0 → replace | ~09:46 | "Plugin đã được cập nhật thành công" |
| interim check | ~09:50 | CS 0.3.0 + Shell 0.3.14 + Core 0.10.12 active; no fatal, no maintenance; CS admin asset `ver=0.3.0`, editor renders 38 routes; manifest/content/rows/posts identical to pre-deploy; 38/38 HTTP 200 |
| upload Shell 0.4.0 → replace | 09:57 | "Plugin đã được cập nhật thành công" |
| post check | 09:58 | Shell 0.4.0 active; public `pluginVersion` 0.4.0, entry `assets/main-DrjUiHtm.js` (= build); theme asset ver 0.8.8 |

## Live acceptance (read-only)

No publish / draft / restore / discard call. Browser checks in the owner's
session; CLI audits by headless Chrome against the public site, with any
override in page memory only. Evidence: `offrepo-p2-release/F-live-acceptance`,
`D-predeploy-snapshot-2026-10-24.md`.

| check | result |
|---|---|
| plugins | CS 0.3.0, Shell 0.4.0 active; Core 0.10.12, Theme 0.8.8 unchanged |
| manifest | v3 / schema 2, canonical sha = repo 271e305 (`91fdbb9f…`); 38 routes: content 16, media 7, review 15 |
| media | 78 slots (78 unique), editor shows 78/78 image controls on 21 routes, 0 missing, 0 extra |
| composite | 7/7 groups, whole-over-layers, 0 planned; editor child controls: home hero 6, home workFromAnywhere 3, gcallsPlus 4 + 3, crm 3, hubspot 3, salesforce 3 = 25 (7 wholes + 18 layers) |
| technical fields in editor | 0 (`id`, `anchorId`, structural `n`), every section of the 23 editable routes opened, 2727 controls read |
| content fields | `overview.description` and blog `faq.h2` present in the editor |
| url fields | live `url-field-effect`: 204/204 with effect, 0 without (21/21 url fields) |
| text fields | live `text-field-effect` (visible text only): 2510/2511; the one, `blog.archive.emptyLabel`, renders only for an empty archive — proven live with the posts list answered empty in memory (visible) and real posts (hidden, as designed). 0 fields without effect |
| text orphan | live: orphan fields 0, orphan consumers 0, 38/38 |
| preview (editor, 38 routes) | route mismatch 0, stale 0, blank 0, broken images 0, overflow 0, all 0.4.0, preview height 324 px (device-sized) |
| responsive sweep 38 × 3 | 114/114 HTTP 200 + React root, broken images 0, horizontal overflow 0; failures only `/_osh/collect` (OneShield edge beacon) ×2 and one 404 console line from a non-site host on desktop `/` (not reproduced in 4 reloads; no site-host request failed) — third-party, pre-existing class |
| public DOM, 38 routes before vs after | ids 0 changed, hrefs 0 changed, img src 0 changed; text changed on crm, helpdesk, pos, hubspot only — each exactly one added line = that route's declared `overview.description` |
| blog | 18 published posts, duplicate slugs 0, ids and modified times unchanged |
| stored content | drafts 0; version / revision / publishedAt unchanged on all 38 routes; home v24 rev 1852, updatedAt 2026-10-03 |

The home `?context=edit` sections hash differs from the pre-deploy read: CS
0.3.0 returns stored sections through `Media::resolve_sections()` against the
active manifest, and manifest v3 adds five hero media layers (`stageVisual`,
`recordingCard`, `kpiCard`, `incomingCallCard`, `dialPad` + siblings) that now
appear resolved empty. Stored record untouched (version, revision, updatedAt);
the interim read with the old manifest was identical. The content list hash
differs for the same reason (labels/status come from the manifest).

WP 7.1.3 Playground: media matrix and composite UI at 14233c2 are
INCONCLUSIVE_ON_WP713 (php-wasm crash before the first assertion; passed on
7.1.3 at 70f50c0). Production is 7.1.3 and the live checks above cover both.

## Production writes

- Two plugin uploads through wp-admin (CS, then Shell). WordPress's upload
  flow stores each ZIP as a temporary attachment (package 1854, 1855) and
  deletes it after install — the only `wp_posts` rows touched, created and
  removed by core.
- Plugin directories `gcalls-content-studio/` and `gcalls-react-shell/`
  replaced.
- No content, draft, option, theme, Core, homepage or post change. Browser
  sessionStorage used for the before/after DOM baseline was cleared.

## Rollback

Not used. Artifacts ready in `wordpress/dist/` (table above). Order if needed:
Shell 0.3.14 first; CS 0.2.12 only if CS is the cause or the pair is unsafe.

## Not started

Homepage consolidation (WAITING_FOR_P2 → may now be planned; not begun).
