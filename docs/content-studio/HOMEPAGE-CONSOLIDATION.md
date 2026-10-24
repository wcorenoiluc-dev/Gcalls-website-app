# Homepage consolidation — demo for owner acceptance (NOT packaged, NOT deployed)

Lane started after P2 was DEPLOYED_AND_ACCEPTED (`P2-RELEASE-RECORD.md`).
Production at start: CS 0.3.0, Shell 0.4.0, Core 0.10.12, Theme 0.8.8; home
published v24 (rev 1852, drafts 0 — Gate F read, 2026-10-24 10:15 UTC; the
public page re-read 12:52 UTC still serves v24 with sections hero, painPoints,
ecosystem).

Branch `feature/international-industries-resources-content`. Implementation
f71f55b; R1 artifacts 31c9960. Only React Shell source changed: no Content
Studio, Core, Theme, storage, sanitizer, migration or stored-data change, no
publish.

## Goal and outcome

Shorter homepage by removing true duplicates and grouping related sections;
cover the owner's eleven content groups in at most eleven top-level blocks.

| | before (3fad484) | after (f71f55b) |
|---|---|---|
| top-level blocks in `<main>` | 13 sections | 8 groups (17 sections inside) |
| content groups covered | 7 of 11 (no Lĩnh vực, Khách hàng, Đối tác, Blog) | 11 of 11 |
| page height 1440 / 1280 / 1024 | 18 725 / 18 704 / 19 206 | 18 568 / 18 560 / 19 105 |
| page height 768 / 640 | 27 562 / 29 737 | 27 138 / 29 535 |
| page height 430 / 390 / 360 | 36 742 / 37 863 / 39 275 | 36 334 / 37 555 / 39 069 |

Heights are fixture defaults (no stored content), px. The page is shorter at
every width **while carrying four groups it did not have before**.

## Group map

| # | group | sections (CS key) | anchor |
|---|---|---|---|
| 1 | Hero | hero | — |
| 2 | Bộ giải pháp Gcalls (+ Tổng đài số nước ngoài) | solutionBridge, ecosystem — the ecosystem's "Tổng đài quốc tế" card is the short international summary, linking `/giai-phap/tong-dai-quoc-te/` | `#bo-giai-phap`, `#home-ecosystem` (kept) |
| 3 | Gcalls Plus Webphone (+ Lợi ích giải pháp, Phần mềm tổng đài tích hợp) | callTimeline, crm, customerPopup ‖ callWidget (side by side ≥ 1024 px, stacked below), analytics, cloud, workFromAnywhere, integrationCta | `#gcalls-plus-webphone` |
| 4 | Tại sao chọn Gcalls | painPoints (+ loss estimator) | `#tai-sao-chon-gcalls` |
| 5 | Lĩnh vực | industries (new) | `#linh-vuc` |
| 6 | Khách hàng nói gì + Đối tác | testimonials (new), partners (new) | `#khach-hang-doi-tac` |
| 7 | Blog | blog (new; WordPress posts, dynamic) | `#blog-gcalls` |
| 8 | Liên hệ / CTA cuối | useCasesFinalCta | `#lien-he` |

## H1 mapping

| OLD_SECTION | DECISION | NEW_GROUP | FIELDS_PRESERVED | MEDIA_SLOTS_PRESERVED | ANCHOR_PRESERVED | CTA_PRESERVED | RENDER_DECISION |
|---|---|---|---|---|---|---|---|
| hero | KEEP | 1 | all | 6/6 (composite `home.hero`: whole + 5 layers, whole-over-layers) | n/a | 2/2 | unchanged |
| painPoints | MOVE_CONTENT (2nd → 4th) | 4 | all | n/a | n/a | 1/1 | unchanged markup |
| solutionBridge | MERGE_INTO | 2 | all | n/a | n/a | 2/2 | unchanged markup, cluster spacing |
| ecosystem | MERGE_INTO | 2 | all | n/a | `#home-ecosystem` yes | 12/12 | unchanged markup |
| callTimeline | MERGE_INTO | 3 | all | 1/1 | n/a | 1/1 | stat pills REMOVE_DUPLICATE |
| crm | MERGE_INTO | 3 | all | 1/1 | n/a | n/a | stat pills REMOVE_DUPLICATE |
| customerPopup | MERGE_INTO | 3 | all | 1/1 | n/a | n/a | paired with callWidget ≥ lg |
| analytics | MERGE_INTO | 3 | all but 3 (below) | 1/1 | n/a | 1/1 | stat pills + metric grid REMOVE_DUPLICATE |
| cloud | MERGE_INTO | 3 | all | 1/1 | n/a | 1/1 | stat pills REMOVE_DUPLICATE |
| callWidget | MERGE_INTO | 3 | all but 3 (below) | 1/1 | n/a | n/a | integration grid REMOVE_DUPLICATE; popup's panel styling in pair mode only |
| workFromAnywhere | MERGE_INTO | 3 | all | 4/4 (composite `home.workFromAnywhere`: whole + 2 layers; `visual` standalone) | n/a | n/a | unchanged |
| integrationCta | MERGE_INTO | 3 | all | 1/1 | n/a | 2/2 | unchanged, closes the group |
| useCasesFinalCta | KEEP | 8 | all | n/a | n/a | 2/2 | unchanged |
| — (from `/nganh/`) | new section `industries` | 5 | 5 fields | none (cards are text) | — | +7 (6 cards + hub) | reuses hub copy verbatim |
| — (from `/gcalls-plus-webphone/`) | new section `testimonials` | 6 | 4 fields; `items[].id` structural (not editable) | none | — | — | same `TestimonialCard` as the source route |
| — (from `/cong-ty/doi-tac/`) | new section `partners` | 6 | 4 fields | none | — | +1 (`#nhom-hop-tac`) | band; names no partner, no logo |
| — (WordPress posts) | new section `blog` | 7 | 4 fields; `posts` dynamic | none (post images stay WP data) | — | +1 + post links | 3 latest posts, grid hidden when none |

No section is KEEP_HIDDEN_CONTRACT: every manifest section renders.

### REMOVE_DUPLICATE detail

| removed | why it was a duplicate |
|---|---|
| stat pills under callTimeline / crm / analytics / cloud | same arrays as the floating stat cards; below lg those cards already render in the flow, so the pills showed the same numbers twice |
| analytics metric grid (`metricCards`, 6 cards) | third showing of the same call counts in that section (mockup + floating cards); illustrative figures |
| callWidget "Hệ sinh thái tích hợp" panel | same platform list as integrationCta in the same group |

Six text fields left the schema with those blocks: `analytics.metricsHeading`,
`metricsHighlight`, `metricsNote` ("Các chỉ số quan trọng trong / một màn hình
/ …") and `callWidget.ecosystemHeading`, `ecosystemHighlight`, `ecosystemNote`
("Hệ sinh thái / tích hợp của Gcalls / …"). None is stored on production
(stored home = hero, painPoints, ecosystem), so no published value is lost.

## New connecting copy (all of it)

| text | where | source |
|---|---|---|
| "Xem tất cả bài viết" | blog CTA | **new** (the only invented phrase) |
| "Xem tất cả ngành" | industries CTA | existing nav label |
| "KHÁCH HÀNG NÓI GÌ VỀ GCALLS" | testimonials badge | the owner's group title |
| "Xem các nhóm hợp tác" | partners CTA | the partners page's section name |

Every other new string is verbatim from the source route (industries hub
eyebrow / h1 / description / cards, `/gcalls-plus-webphone/` story h2 / lead /
quotes, partners hero eyebrow / h1 / microcopy, blog h1 / description). No
existing home copy was rewritten.

## Content Studio contract (shipped manifest)

| | before | after |
|---|---|---|
| home sections | 13 | 17 (no duplicate key) |
| home fields (manifest count) | 254 | 265 |
| content fields | 139 | 150 |
| media slots | 17 | 17 — same ids |
| media groups | 2 | 2 — same (hero whole + 5 layers, workFromAnywhere whole + 2) |
| technical fields in home schema | 0 | 0 |
| stored production keys without a consumer | — | 0 (hero 19, painPoints 5, ecosystem 14) |

Preview selectors: callTimeline, crm, analytics, cloud moved from
`main > section:nth-of-type(n)` (broken by any reorder) to
`section[data-home-section="…"]`. All manifest totals: 38 pages, 23 editable,
244 sections, 1599 fields; media 78 slots / 7 groups (unchanged).

## Public DOM, before vs after

| | before | after |
|---|---|---|
| hrefs on `/` | 92 | 102 — none removed; added `/nganh/` ×7, `/blog/`, `/cong-ty/doi-tac/#nhom-hop-tac`, post link |
| ids on `/` | 58 | 69 — none removed; 11 added (group anchors, new headings) |
| inbound links to home anchors | `#home-ecosystem` (internal) | kept |
| other 37 routes | — | ids / hrefs / img / text identical |

The one text difference outside `/` in the first read (`/tich-hop/salesforce/`
"Đã kết nối" vs "Cuộc gọi đến…") is the 2.8 s `setTimeout` in
`IntegrationsSection.tsx` (not touched by this lane); two reads of the same
build flip the same label on `/`.

## Gates (R1 at f71f55b, WP 7.1.1, own fixture per suite)

build · tree clean after build · typecheck · php-lint 71/0 · manifest and
media-contract up to date · verify-shell · media gates / schema / manifest /
contract / UI · dotted 34/34 · url 152/152 · text 58/58 (6/6 mutants) ·
media groups 86/86 (8 controls fired) · text orphan 0 (4 controls) · dotted
render 31/31 · url effect 0 without · url render 151/151 (21/21) · text effect
0 without (5 controls) · text render 106/106 (5/5) · fixture suites 10/10
(responsive 38×3 + control, routes 38/38, preview UI, Unicode, media matrix,
composite UI, child preservation 7 groups + control, media responsive 8
viewports) · fixture ownership 14/14. Provenance f71f55b, sourceDirty false.
Evidence `offrepo-p2-release/r1-f71f55b`.

`eslint .` exits 1 on one error that predates this lane: the parse error in
`scripts/build-product-media-manifest.mjs`, failing identically in every R1
since 601d92f. Files changed here lint clean.

## Responsive (demo fixture, 8 widths)

1440, 1280, 1024, 768, 640, 430, 390, 360: 8 groups, horizontal overflow 0,
escaping elements 0, broken images 0, clipped mockups 0, blank sections 0,
broken anchors 0, repeated text blocks (≥ 40 chars) 0, gaps > 220 px 0,
same-host 4xx 0, 34 visible CTAs at every width. Section padding measured
48 px (≥ 1024) / 44 px (≥ 640) / 36 px. Evidence
`offrepo-p2-release/home-consolidation-31c9960`.

## Not done here

Package, deploy, publish: none. Waiting for the owner's acceptance of the demo.
