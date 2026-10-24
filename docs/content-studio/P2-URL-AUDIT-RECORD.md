# P2 — URL field audit, fix and re-verification

Status: **not deployed**. Production is unchanged (CS 0.2.12, Shell 0.3.14,
Core 0.10.12, Theme 0.8.8, WP 7.1.3). Release versions stay CS 0.3.0 /
Shell 0.4.0 — they were bumped in d72173a and never deployed.

The 992bbfd packages (`gcalls-content-studio-0.3.0-992bbfd.zip`,
`gcalls-react-shell-0.4.0-992bbfd.zip`) are **SUPERSEDED_NOT_DEPLOYED**: their
Shell carries the 21 url fields below with no effect. They stay in
`wordpress/dist/` untouched, with their sidecars, as evidence.

## The 21 url fields that had no effect (U1)

Found by the text-orphan audit (`notRenderedInInitialView`, url subset) and
again, independently, by `scripts/url-field-effect-audit.mjs` against the
992bbfd Shell: exactly these 21, no others. "Published" is `—` on every row:
production has nothing published on these sections.

Classes: A LINK_CONSUMER_MISSING 12 · E ROUTE_OR_ANCHOR (self-route row) 9 ·
B / C / D / F 0.

| # | route | section | field | type | default | published | component | intended consumer | actual consumer (before) | expected | actual (before) | class |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | /san-pham/ | finalCta | primaryCta.path | url | `/lien-he/` | — | ProductsHubPage/SolutionsHubPage → HubLayout → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) — path ignored when lead is set | href = published path (contact route → lead form) | href always the lead form | A |
| 2 | /gcalls-plus-webphone/ | finalCta | primaryCta.path | url | `/lien-he/` | — | GcallsPlusPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 3 | /qc-bot-ai/ | finalCta | primaryCta.path | url | `/lien-he/` | — | QaQcCenterPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 4 | /qc-bot-ai/ | finalCta | secondaryCta.path | url | `/lien-he/` | — | QaQcCenterPage → FinalCtaBand | secondary CTA `<a href>` | leadCtaHref(CONSULT_LEAD) — field not read | same | same | A |
| 5 | /gcalls-cx/ | finalCta | primaryCta.path | url | `/lien-he/` | — | GcallsCxPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 6 | /gcalls-cx/ | finalCta | secondaryCta.path | url | `/lien-he/` | — | GcallsCxPage → FinalCtaBand | secondary CTA `<a href>` | leadCtaHref(CONSULT_LEAD) — field not read | same | same | A |
| 7 | /voicebot-ai/ | finalCta | primaryCta.path | url | `/lien-he/` | — | VoicebotAiPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 8 | /giai-phap/ | finalCta | primaryCta.path | url | `/lien-he/` | — | SolutionsHubPage → HubLayout → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 9 | /tong-dai-tich-hop-crm/ | finalCta | primaryCta.path | url | `/lien-he/` | — | CRMIntegrationPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 10 | /tong-dai-tich-hop-helpdesk/ | finalCta | primaryCta.path | url | `/lien-he/` | — | HelpdeskIntegrationPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 11 | /tong-dai-tich-hop-pos/ | finalCta | primaryCta.path | url | `/lien-he/` | — | POSIntegrationPage → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 12 | /blog/ | finalCta | primaryCta.path | url | `/lien-he/` | — | BlogPage → resources/sections → FinalCtaBand | primary CTA `<a href>` | leadCtaHref(lead) | same | same | A |
| 13 | /qc-bot-ai/ | boundaries | items[3].path | url (repeater) | `/qc-bot-ai/` (current row) | — | qa-qc/sections QaQcBoundaries | row `<a href>` unless the row is this page | current by INDEX → no link, path never read | self path → marked current; other path → link | no effect; `current` came from the default row at the same index | E |
| 14 | /gcalls-cx/ | boundaries | items[1].path | url (repeater) | `/gcalls-cx/` (current row) | — | gcalls-cx/sections CxBoundaries | same | same | same | same | E |
| 15 | /tong-dai-tich-hop-crm/ | boundaries | items[0].path | url (repeater) | `/tong-dai-tich-hop-crm/` | — | IntegrationBoundaries | same | same | same | same | E |
| 16 | /tong-dai-tich-hop-helpdesk/ | boundaries | items[0].path | url (repeater) | `/tong-dai-tich-hop-helpdesk/` | — | IntegrationBoundaries | same | same | same | same | E |
| 17 | /tong-dai-tich-hop-pos/ | boundaries | items[0].path | url (repeater) | `/tong-dai-tich-hop-pos/` | — | IntegrationBoundaries | same | same | same | same | E |
| 18 | /tich-hop/salesforce/ | relationships | items[2].path | url (repeater) | `/tich-hop/salesforce/` | — | IntegrationBoundaries | same | same | same | same | E |
| 19 | /tich-hop/zoho-crm/ | boundary | items[2].path | url (repeater) | `/tich-hop/zoho-crm/` | — | IntegrationBoundaries | same | same | same | same | E |
| 20 | /tich-hop/freshdesk/ | boundary | items[2].path | url (repeater) | `/tich-hop/freshdesk/` | — | IntegrationBoundaries | same | same | same | same | E |
| 21 | /tich-hop/zendesk/ | boundary | items[2].path | url (repeater) | `/tich-hop/zendesk/` | — | IntegrationBoundaries | same | same | same | same | E |

## Fix (11735c8, Shell only)

- `FinalCtaBand`, QQ/CX secondary CTA: `leadAwareHref(path, lead)` — the lead
  form only when the published path IS the contact route; any other path is
  the href as published.
- Boundary tables: a row is current when its `path` is this page
  (`src/lib/currentRow.ts`); `current: false` still forces a link. Change the
  path and it becomes a link to the new path.
- `src/lib/gcallsContent/urlSafety.ts`: declared url fields only (generated
  `urlFields.ts`, 104 fields in 82 sections), flat and nested, after
  `expandDottedFields`, before `mergeKnown`. Kept as stored: `/…`, `#…`,
  `http(s)://host…`, `mailto:…`, `tel:…`. Refused (key dropped, the
  component's DECLARED default applies — never a different, invented
  destination): `javascript:`, `data:`, `vbscript:`, any other scheme, `//…`,
  backslashes, control characters, edge whitespace, empty string, non-strings.
  Content Studio already rejects these on save; this covers older stored rows
  and preview postMessage.
- No CS storage, sanitizer, migration or stored-value change. No label or
  sibling field touched. Default render unchanged: a 6724-anchor href snapshot
  (38 routes × 2 viewports) differs only by the fixture port inside WordPress
  permalinks on /blog/.

## Tests (6b26502)

- `test:url-fields` — real pages rendered to markup; 152/152, 17/17 groups,
  9/9 mutants fired (no-url-consumer, wrong-field, precedence-reversed,
  accepts-javascript, wrong-route, sanitizer-drops-path, href-unchanged,
  current-by-index, undeclared-accepted), INERT 0.
- `test:url-effect` — every url instance on 38 routes in a real browser:
  204/204 with effect; controls rename-field and no-trap fired. Against the
  992bbfd Shell: exactly the 21 above without effect.
- `test:url-render` — stored payload → REST draft/publish → normalizer →
  component → DOM href for all 21: 151/151, 21/21; controls no-publish,
  wrong-route, lost-path each failed 21/21.
- `dotted-fields-render` blog case now expects the published `/referral/`.

## Child preservation — a harness race, fixed (b418733)

R1 at 6b26502 had child preservation 148/154 on WP 7.1.1 (6 "whole chosen"
UI checks, gcallsPlus.hero and hubspot.uiPreview); reruns 151/154, 154/154,
154/154. An instrumented off-repo copy timed the editor's `media/check`
round trip at 416–953 ms over 42 picks; the 953 ms pick read the form at the
harness's fixed 700 ms with the children still present, and the same form
showed only the whole slot once the response arrived. The editor is correct;
the harness now waits for that response (≤ 15 s) instead of 700 ms. No
assertion changed. R1 at b418733: 154/154 on 7.1.1 and on 7.1.3.

## R1 at b418733

All artifacts: sourceCommit b418733, sourceDirty false, fixtureCommit b418733,
CS 0.3.0, Shell 0.4.0, Theme 0.8.8, fixture Core 0.9.7 (repo Core — never to
be deployed over production 0.10.12), PHP 8.3 (php-wasm). Off-repo evidence:
`offrepo-p2-release/r1-b418733`, `r1-b418733-wp713`,
`composite-rerun-b418733`, `child-rerun-6b26502`.

| gate | WP 7.1.1 | WP 7.1.3 |
|---|---|---|
| build / tree clean / typecheck / PHP lint (71 files) | PASS | — (version-independent) |
| ESLint (src + changed scripts) | PASS 0 errors | — |
| manifest / media-contract up to date, verify-shell | PASS | — |
| media gates, schema, manifest, contract, UI | PASS | — |
| dotted contract | 34/34, registry 193/193, 8/8 controls | — |
| url contract | 152/152, 9/9 controls, INERT 0 | — |
| media groups (PHP layer) | 86/86, 8/8 controls | 86/86 |
| text orphan | orphan 0, url without effect 0, 4/4 controls | orphan 0 |
| dotted render | 31/31, control fired | 31/31 |
| url effect | 204/204, 2/2 controls | 204/204 |
| url render | 151/151 (21/21), 3/3 controls | 151/151 (21/21) |
| routes | 38/38 | 38/38 |
| responsive sweep 38×3 (+ control) | PASS | PASS |
| preview UI | 424/424 | 424/424 |
| Unicode round-trip | 83/83 | 83/83 |
| child preservation (+ control) | 154/154 | 154/154 |
| media responsive | 337/337 | 337/337 |
| media matrix | 62/62 | INCONCLUSIVE_ON_WP713 |
| composite UI | 23/23 ×2 (see below) | 23/23 |
| fixture ownership | 14/14, INERT 0 | 14/14 |

- ESLint repo-wide reports 1 error: a parse error in
  `scripts/build-product-media-manifest.mjs`, unchanged since 19076d3, not
  shipped, identical in the d72173a R1.
- Composite UI on 7.1.1 in the R1 run: the fixture process died before the
  suite's first request (`aliveAtEnd: false`, connection refused, 24 s); no
  product assertion ran. Rerun twice on fresh owned fixtures at b418733:
  23/23, 23/23, fixture logs kept.
- Media matrix on 7.1.3: php-wasm "memory access out of bounds" in sqlite
  close on the first seed request (empty reply, 14 s); product code not
  reached, assertions not run. Fixture and suite logs contain 0 PHP Fatal /
  Parse / Warning lines. Not a PASS.

## Separate finding — 24 editable text fields with no visible effect

Not url fields, not introduced by P2: all are declared editable in production's
Shell 0.3.14 manifest, and the set is identical in the d72173a R1. Of the 55
`notRenderedInInitialView` text entries:

- 30 by design: FAQ answers 2–6, collapsed until opened.
- 1 conditional: `blog.archive.allFilterLabel`, shown only when topic hubs exist.
- 24 without effect: `benefits.items[].n` (qcCenter, gcallsCx — 8),
  `helpdeskIntegration.useCases.items[].n` (4), `platforms.platforms[].id`
  (crm 4, helpdesk 3) — React keys only; `overview.description` on crm,
  helpdesk, pos, hubspot — not passed to the component; `blog.faq.h2` — only
  `faq.items` is read.

Closed in 9a94448 / 70f50c0 — see "Text fields — closed" below.

## Packages — 08af6e9 (PRE_DEPLOY_READY, not deployed)

Built at 08af6e9 (= b418733 + this record and R1 artifacts; nothing under
`src/` or `wordpress/wp-content/` differs). Build A in this tree, build B in a
fresh detached worktree with `npm ci --offline`: byte-identical. Copied into
`wordpress/dist/` under new names; no existing file overwritten.

| file | sha256 |
|---|---|
| gcalls-content-studio-0.3.0-08af6e9.zip | `b8bee0749e93156515e0c9a095c90ec24f109ac1ebee812eafcd928e2793f024` |
| └ .sha256 sidecar content | equals the ZIP sha256 above (MATCH) |
| gcalls-react-shell-0.4.0-08af6e9.zip | `b0a4cae6279d7478afb9c81c3e72e8098481bf05220b43369e426bedba056acb` |
| └ .sha256 sidecar content | equals the ZIP sha256 above (MATCH) |
| rollback gcalls-content-studio-0.2.12-e4794e0.zip | `d9cb2eb48f05e288e94973d25937cfcb114da2a328d69a78fcd2ddec343efcfb` |
| └ .sha256 sidecar content | equals the ZIP sha256 above (MATCH) |
| rollback gcalls-react-shell-0.3.14.zip | `a7468495dc147cfcd98a6df2555af6844a8e2d929307be34c579f60f0028e281` |
| └ .sha256 sidecar content | equals the ZIP sha256 above (MATCH) |

Correction (ece554f listed, on the sidecar rows, the hash OF the sidecar file —
not a ZIP hash): each `.sha256` file contains `<zip sha256>  <filename>`, and
that sha256 equals the ZIP's own, verified with `shasum -a 256` + `cat`.

**SUPERSEDED_NOT_DEPLOYED** — the Shell source changed after 08af6e9 (text
fields, below); neither 08af6e9 ZIP is to be deployed.

The CS ZIP is byte-identical to the superseded 992bbfd CS ZIP: Content Studio
has not changed since d72173a and packaging is deterministic. Only the Shell
changed.

Checks: single root each, `unzip -t` clean, headers CS 0.3.0 / Shell 0.4.0,
every non-dist file tracked and identical to HEAD, dist identical to the
build, Vite-manifest self-check 0 missing, no map/log/env/local path/secret.
The Shell bundle carries the url-field registry; the 992bbfd one does not.

Smoke from the extracted ZIPs, mounted read-only (tree hashes equal before
and after), each suite on its own owned fixture, WP 7.1.1, provenance 08af6e9:
media matrix 62/62 · composite 23/23 · routes 38/38 · dotted render 31/31 ·
text orphan 0 · preview UI PASS · Unicode PASS · child preservation 154/154 ·
url effect 0 without effect · url render 151/151 (21/21) · interim CS 0.3.0 +
Shell 0.3.14 (rollback ZIP) 9/9. Evidence: `offrepo-p2-release/r4-packages-08af6e9`,
`r4-smoke-08af6e9`.

## Text fields — closed (fix 9a94448, tests 70f50c0, Shell only)

| route | section | field key | type | purpose | consumer before | decision |
|---|---|---|---|---|---|---|
| qcCenter | benefits | items[0–3].n | text | React key "01"…"04" | `key=` only | TECHNICAL_NOT_EDITABLE |
| gcallsCx | benefits | items[0–3].n | text | React key | `key=` only | TECHNICAL_NOT_EDITABLE |
| helpdeskIntegration | useCases | items[0–3].n | text | React key | `key=` only | TECHNICAL_NOT_EDITABLE |
| crmIntegration | platforms | platforms[0–3].id | text | React key | `key=` only | TECHNICAL_NOT_EDITABLE |
| helpdeskIntegration | platforms | platforms[0–2].id | text | React key | `key=` only | TECHNICAL_NOT_EDITABLE |
| crmIntegration | overview | description | textarea | section lead | none | CONTENT_MUST_RENDER → `IntegrationWorkflow lead` |
| helpdeskIntegration | overview | description | textarea | section lead | none | CONTENT_MUST_RENDER → `IntegrationWorkflow lead` |
| posIntegration | overview | description | textarea | section lead | none | CONTENT_MUST_RENDER → `IntegrationWorkflow lead` |
| hubspot | overview | description | textarea | section lead | none | CONTENT_MUST_RENDER → `IntegrationWorkflow lead` |
| blog | faq | h2 | text | FAQ heading | none (heading built from breadcrumb) | CONTENT_MUST_RENDER → `ResourceFaqSection title` |
| gcallsPlus | testimonials | items[0–2].id | text | React key + `data-testimonial` | `key=`, `data-testimonial=` | TECHNICAL_NOT_EDITABLE (found later, d7a1092) |

19 technical + 5 content = the 24 reported; 3 more technical found by the stricter audit (below) = 27. None of the 19 is a DOM id or anchor: each was
used only as a React `key`. They are declared `structural` on their section
and stripped from the manifest (schema and defaults), so the editor has no
control and Content Studio's repeater sanitizer (keeps schema keys only) drops
them from any payload — no CSS hiding, no CS change. The lists are now keyed
by index; the n/id values stay in the source constants, nothing renders them.
`blog.faq.h2` defaults to the heading already shown ("Câu hỏi thường gặp —
Blog"), so the default blog page is unchanged. The four integration pages gain
the description paragraph that was declared but never shown — the only change
to default public DOM; ids and hrefs on all 38 routes are identical before and
after (DOM snapshot at 1440, ece554f vs 70f50c0: idsChanged 0, hrefsChanged 0).
Production stores no row for any of these sections.

Tests:
- `test:text-fields` (SSR + manifest): 48/48, 5/5 mutants fired (lead
  unwired, lead reads default, FAQ title unwired, structural ignored,
  technical renders).
- `test:text-effect` (real browser, in-memory override, every text instance
  its own sentinel, collapsed content opened, hubs answered): 2514/2514 with
  effect, 0 without; 4/4 controls fired (rename-field, no-trap, no-expand,
  no-hubs).
- `test:text-render` (REST on owned fixture): 5 content fields publish →
  stored byte-identical → visible in DOM → ids unchanged → restore-defaults →
  default DOM; editor shows 0 n/id controls; a payload carrying n/id is never
  stored (draft or published) and never rendered, ids/anchors unchanged:
  85/85; 3/3 controls fired (no-publish, wrong-route, lost-key).

TEXT_FIELDS_NON_RENDERING 0 · ORPHAN_TEXT_FIELDS 0 · TECHNICAL_FIELDS_EXPOSED 0.
The 31 `notRenderedInInitialView` text entries left are 30 FAQ answers
(visible once opened) and `blog.archive.allFilterLabel` (visible once a hub
exists) — both proven by `test:text-effect`.

## R1 at 70f50c0

All artifacts: sourceCommit 70f50c0, sourceDirty false, fixtureCommit
70f50c0, every fixture alive at end. Off-repo: `offrepo-p2-release/r1-70f50c0`,
`r1-70f50c0-wp713`.

| gate | WP 7.1.1 | WP 7.1.3 |
|---|---|---|
| build / typecheck / PHP lint (71 files) | PASS | — |
| tree clean after build | only the then-uncommitted `text-fields-render-results.json` (a result file, committed here) | — |
| ESLint repo-wide | 1 error = the known parse error in `scripts/build-product-media-manifest.mjs` (not shipped); src 0 errors | — |
| manifest (38 pages, 240 sections, 1588 fields) / media contract 78/78, 7 groups / verify-shell | PASS | — |
| media gates, schema, manifest, contract, UI | PASS | — |
| dotted contract | 34/34, 8/8 controls | — |
| url contract | 152/152, 9/9 controls, INERT 0 | — |
| text contract | 48/48, 5/5 controls, INERT 0 | — |
| media groups (PHP) | 86/86, 8/8 controls | 86/86 |
| text orphan | orphan 0, consumers 0, 4/4 controls | orphan 0 |
| dotted render | 31/31, control fired | 31/31 |
| url effect | 204/204, 2/2 controls | 204/204 |
| url render | 151/151 (21/21), 3/3 controls | 151/151 (21/21) |
| text effect | 2514/2514, 4/4 controls | 2514/2514 |
| text render | 85/85 (5/5), 3/3 controls | 85/85 (5/5) |
| routes | 38/38 | 38/38 |
| responsive sweep 38×3 (+ control) | PASS | PASS |
| preview UI | 424/424 | 424/424 |
| Unicode round-trip | 83/83 | 83/83 |
| child preservation (+ control) | 154/154 | 154/154 |
| media responsive | 337/337 | 337/337 |
| media matrix | 62/62 | 62/62 |
| composite UI | 23/23 | 23/23 |
| fixture ownership | 14/14, INERT 0 | 14/14 |

## Three more technical fields (fix d7a1092, tests 14233c2)

`test:text-effect` at 70f50c0 counted a sentinel in ANY attribute as an
effect, so `gcallsPlus.testimonials.items[].id` — read only by the React key
and `data-testimonial` — passed. The audit now accepts only rendered text, the
title and user-facing attributes (alt, title, aria-label, placeholder, meta
content); `id`, `data-*` and `class` do not count. Run against 7515bef it
reported exactly those 3 instances and nothing else. Fix: `structural:
['items[].id']`, list keyed by index, `data-testimonial` read from the source
constant (a stored value cannot reach it). New control `attr-only` (one
field's text moved into a data- attribute → reported). Contract and REST suites
cover the field: mutant `testimonial-attr-from-row`; REST check that no stored
technical value reaches any attribute.

The 7515bef packages (scratchpad only, never copied to `wordpress/dist/`) are
superseded by this change.

The other `n` sub-fields left in the manifest (56 lists: problems, steps,
capabilities, flow…) are the visible numbered badges ("01"…): each component
prints `{item.n}`; proven by the visible-only audit.

## R1 at 14233c2

All artifacts: sourceCommit 14233c2, sourceDirty false, fixtureCommit
14233c2, every fixture alive at end. Off-repo: `r1-14233c2`,
`r1-14233c2-wp713`, `r1-14233c2-wp713-retry`.

| gate | WP 7.1.1 | WP 7.1.3 |
|---|---|---|
| build / tree clean / typecheck / PHP lint | PASS (clean) | — |
| ESLint repo-wide | known parse error in `scripts/build-product-media-manifest.mjs` only | — |
| manifest / media contract 78, 7 groups / verify-shell / media + schema gates | PASS | — |
| dotted / url / text contracts | 34/34 · 152/152 · 53/53 (6/6 controls), INERT 0 | — |
| media groups (PHP) | 86/86, 8/8 controls | 86/86 |
| text orphan | orphan 0, 4/4 controls | orphan 0 |
| dotted render | 31/31 | 31/31 |
| url effect / render | 204/204 · 151/151 (21/21) | same |
| text effect (visible only) | 2511/2511, 5/5 controls | 2511/2511 |
| text render | 98/98 (5/5), 3/3 controls | 98/98 |
| routes / responsive / preview UI / Unicode | 38/38 · PASS · 424/424 · 83/83 | same |
| child preservation / media responsive | 154/154 · 337/337 | same |
| media matrix | 62/62 | INCONCLUSIVE_ON_WP713 |
| composite UI | 23/23 | INCONCLUSIVE_ON_WP713 |
| fixture ownership | 14/14, INERT 0 | 14/14 |

7.1.3 media matrix and composite UI: php-wasm "memory access out of bounds"
(sqlite / zend allocator) before the first assertion, in the R1 run and in one
retry each; 0 PHP Fatal/Parse/Warning lines; fixture logs kept. Not a PASS.
Both passed on 7.1.3 at 70f50c0 (62/62, 23/23), and nothing they exercise
changed since.

## Production

Re-read 2026-10-24 by GET only (owner's session): CS 0.2.12, Core 0.10.12,
Shell 0.3.14 active; Theme 0.8.8; home content v24 — identical to R0. No write
endpoint called; nothing uploaded, activated or rolled back.
