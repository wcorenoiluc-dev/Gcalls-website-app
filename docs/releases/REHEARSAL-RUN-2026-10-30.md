# Rehearsal run — checkpoint 2026-10-30 (22:40 +07)

Scope: SOURCE_DEMO = ashernguyenxuanthuy.com, REHEARSAL = gcalls.ashernguyenxuanthuy.com, PRODUCTION = gcalls.co.

Writes in this run:
- production: **0**
- demo: **0**
- `wp_posts`: **0**
- media uploads: **0**

**FINAL_STATUS = LIVE_AUTH_REQUIRED.** The run stopped at step I.1 (backup of SOURCE_DEMO). Stop condition K.1 applies: there is no valid backup yet. Every write on the demo depends on that backup, so this run did only read-only audits and produced local artifacts.

## Auth / environment (measured 22:15 +07, Chrome "Browser 2" macOS)

| System | State |
|---|---|
| demo wp-admin | **logged in** as gcalls_owner |
| 1Panel `onehost-wphn032504.000nethost.com:2023` | **login page.** No session. |
| gcalls.ashernguyenxuanthuy.com | DNS resolves to 103.75.184.31, the same IP as the demo. HTTP serves the hosting's default **"Welcome"** page. HTTPS fails with `tlsv1 alert access denied`. **There is no site, no SSL and no document root.** |
| gcalls.co | Not touched. |

## Demo inventory (REST, authenticated, read-only)

**Plugins** (all active):
- elementor 4.2.3
- gcalls-content-studio **0.3.0**
- gcalls-core **0.10.12**
- gcalls-react-shell **0.4.1**
- seo-by-rank-math 1.0.276
- **updraftplus 1.26.7.** This plugin is new since the last checkpoint.

**Yoast is not installed on the demo.** The "Yoast → Rank Math" migration (section F) therefore has no Yoast data to read on the demo. The source is production's Yoast meta, which is already captured in `post-reconcile-prod-baseline-2026-10-30.tsv` (191 rows). Migrating it means writing `rank_math_*` post meta on the demo, matched by slug.

**Posts:**

| Status | Count |
|---|---|
| publish | 18 |
| draft | 230 |
| private | 2 |
| trash | 1 |

- The 230 drafts all date from 2020–2023: 6 + 46 + 91 + 87. They include the 164 posts that production published.
- 68 drafts have no featured image.
- The 18 published posts are the 2026 articles (IDs 100–117).
- Private posts: 234 and 297.

**Pages:** 38 publish, 2 draft, 1 trash.

**Media:** 741.

**Users:**

| ID | Slug | Role | Notes |
|---|---|---|---|
| 2 | gcalls_owner | administrator | Author of **all 250 posts.** |
| 3 | nhuptq | editor | |
| 4 | lyhtm | administrator | |

There is no `gcalls` author yet.

**Test content found:** none. One slug matches /test|demo/, post 414 `product-demo-la-gi…`. It is a real legacy article, not a test post.

## AUTHOR — new finding, PII/security

`/wp-json/wp/v2/users` returns 401 to anonymous visitors, which is correct. However, the **Rank Math schema on every post page publishes `"name":"gcalls_owner"`.** It also publishes the author URL `/author/gcalls_owner/` and a Gravatar hash of the admin's email address.

- `gcalls_owner` is the **admin login name**.
- A Gravatar hash lets anyone confirm a guessed email address.
- `?author=2` returns 200 with the title "gcalls_owner - Gcalls". `/author/gcalls_owner/` returns 404.

Fix (needs owner OK):
1. The owner creates a user with display name `Gcalls`, slug `gcalls`, role author, an internal email address and no login use. The agent does not create accounts.
2. Reassign all posts to that user.
3. Re-check the schema, `?author=`, REST and the HTML.

The alternative is to rename user 2's display name and nicename to "Gcalls"/"gcalls". That changes an admin account, so it needs explicit approval.

## PII — 9 suspected images

**None of these images is publicly reachable on the demo.**
- All 6 posts that use them are **draft**.
- None of the 9 files is in the demo media library.

The 3 live files are still public on **gcalls.co**, but this run does not touch production.

| # | Image | Demo post (status) | PII found | Decision | Result |
|---|---|---|---|---|---|
| 1 | `gcalls.co/…/2022/07/SMS1-2-1.png` (sha256 `c0474a82…7449`) | 287 `dich-vu-tin-nhan-sms-brandname-la-gi` (draft), hot-linked in body | **YES**: 10 personal names + 10 mobile numbers (contact list, SMS recipient, call log), initials | **REPLACE_WITH_MOCK_DATA** | Local file `docs/releases/pii-redacted/sms-brandname-gui-tin-mau-redacted.webp`, 2235×1117, sha256 `1c684ea8d8b51f0703c10ea53dddbec09e2f2318d58b592263ec43f604982815`. Pixels were rewritten, not overlaid: names → "Khách hàng A…G / mẫu", phones → 0900 000 0xx, initials → KH. The bottom rows under the floating buttons were cropped off. What remains is the Gcalls office address and hotline 0898587099, which are company data. **Not uploaded** (no backup). Proposed alt: "Giao diện gửi SMS Brandname từ danh bạ Gcalls (dữ liệu mẫu)". |
| 2 | `gcalls.co/…/2023/07/Screenshot-2023-07-14-at-11.12.43.png` (`cea1ae44…be05e`) | 398 (draft). Already localised as `2026/09/9-viec-nen-…-01.webp` | No. Stock photo + title card | **SAFE_KEEP** | No change |
| 3 | `gcalls.co/…/2023/07/Screenshot-2023-07-14-at-11.17.47.png` (`e3573aef…04422`) | 398 (draft). Already localised as `…-02.webp` | No. Stock photo | **SAFE_KEEP** | No change |
| 4 | `cdn.cdn.gcalls.co/…/2021/07/Screenshot-2021-06-21-at-17.51.50.png` | 212, 213, 227 + 55 more slugs (all draft) | Unverifiable: the host is dead and gcalls.co returns 404 | **REMOVE** | Pending. Strip the `<img>` from post bodies after backup. |
| 5 | `cdn.gcalls.co/…/2021/07/Screenshot-2021-06-21-at-17.51.50.png` | `cach-viet-ban-tu-danh-gia-…` (draft) | Unverifiable (dead) | **REMOVE** | Pending |
| 6 | `…/2021/10/Screenshot-2021-10-25-at-04.06.37.png` | 212 (draft) | Unverifiable (dead) | **REMOVE** | Pending |
| 7 | `…/2021/10/Screenshot-2021-10-31-at-21.37.27.png` | 213 (draft) | Unverifiable (dead) | **REMOVE** | Pending |
| 8 | `…/2021/10/Screenshot-2021-10-31-at-21.40.42.png` | 213 (draft) | Unverifiable (dead) | **REMOVE** | Pending |
| 9 | `…/2022/01/Screen-Shot-2022-01-24-at-05.45.58.png` | 227 (draft) | Unverifiable (dead) | **REMOVE** | Pending |

The original `SMS1-2-1.png` is kept outside git, in the session scratchpad only, and is not committed.

## SEO (anonymous, demo)

Pages checked: `/`, one post, `/lien-he/`, `/blog/`.

| Check | Result |
|---|---|
| Status | 200 |
| `<title>` | exactly 1 |
| meta description | exactly 1 |
| JSON-LD | 1–2 blocks |
| `x-robots-tag` header | `noindex, nofollow, noarchive, nosnippet, noimageindex` |
| meta robots | `noindex, nofollow` |
| robots.txt | disallows the whole site |
| `/sitemap_index.xml` | 200, served by Rank Math |

**Canonical = 0 on every page.** Rank Math drops the canonical on noindex pages, so canonical parity cannot be measured on the demo or the rehearsal while noindex is on. It must be checked with a temporary index override on the rehearsal, or after cutover.

SEO_MIGRATION_STATUS = NOT_STARTED. No Yoast→Rank Math write has been made.

## What blocks the rest

| Section | Blocker |
|---|---|
| I.1 backup | No 1Panel session. UpdraftPlus is installed, but its default target `wp-content/updraft/` is **inside the public webroot**, which is stop condition K. Either the owner logs into 1Panel (preferred: tar + mysqldump outside the webroot), or UpdraftPlus is pointed at remote storage. |
| I.2–I.4 rehearsal | Needs 1Panel to create a site, document root, DB/user, SSL, Basic Auth and a PHP version for `gcalls.ashernguyenxuanthuy.com`. The panel also has to show whether MariaDB 10.5 is available, and it has no WP-CLI/terminal so far. If no shell exists, `search-replace` must be run another way, for example with a one-off WP-CLI phar via the 1Panel terminal. **Raw SQL is not allowed.** |
| A.2 author | Owner creates user `gcalls`, or approves renaming user 2. |
| B / C writes | Backup first. After that: upload the redacted image, strip the 6 dead-host `<img>`, and import the 144 live media files. |
| D HubSpot | FORM_CONFIG_REQUIRED. Needs the portal ID, form GUID, internal property name for Interest Product, an approved test phone number and HubSpot access to verify and delete the test lead. Portal 4178172 is **not** assumed. |
| E SMTP | SMTP_CREDENTIAL_REQUIRED. Needs a Gmail App Password for socialgcall@gmail.com, entered by the owner directly into the SMTP plugin. No SMTP plugin is installed on the demo yet, so a plugin must be chosen (FluentSMTP matches production). |
| G URL map | 1800/1900/VoIP and outsourcing are now decided as KEEP_200/301 one-to-one, and mobile app → 301 to Gcalls Plus/Webphone. The exact target slugs still need the pages to exist on the demo. |

## Final report

| Field | Value |
|---|---|
| SOURCE_DEMO_STATUS | UP; Shell 0.4.1 / CS 0.3.0 / Core 0.10.12; noindex 4 layers |
| SOURCE_DEMO_BACKUP_FILES | NONE |
| SOURCE_DEMO_BACKUP_SHA256 | NONE |
| REHEARSAL_URL | gcalls.ashernguyenxuanthuy.com (**not provisioned**) |
| REHEARSAL_PHP | UNKNOWN |
| REHEARSAL_MARIADB | UNKNOWN |
| DATABASE_IMPORT_PASS | NOT_RUN |
| COLLATION_COMPATIBILITY | UNKNOWN (default utf8mb4_unicode_520_ci; per-table inventory needs phpMyAdmin) |
| UNICODE_PASS | NOT_RUN |
| POSTS_PUBLISHED | 18 (+2 private) |
| POSTS_DRAFT | 230 (incl. the 164 published on production) |
| AUTHOR_STATUS | NOT_DONE. 250/250 = gcalls_owner, and the login name leaks via schema |
| PII_REVIEWED | 9/9 (3 inspected, 6 unrecoverable) |
| PII_REDACTED | 0 on site (1 redacted file prepared locally) |
| PII_REPLACED | 0 on site |
| PII_REMOVED | 0 on site (6 proposed) |
| MISSING_MEDIA_RESTORED | 0 |
| MISSING_MEDIA_RECREATED | 0 |
| BROKEN_POST_IMAGES | ≥ 178 dead-host + 16 empty `<img>`, all in drafts |
| FEATURED_IMAGES_MISSING | 82 (68 draft + 14 published/private) |
| HUBSPOT_PORTAL_VERIFIED | NO |
| HUBSPOT_FORM_VERIFIED | NO |
| HUBSPOT_FIELD_MAPPING | PROPOSED: Name→firstname, Company→company, Phone→phone, Interest Product→**unknown internal name** |
| HUBSPOT_TEST_PASS | NOT_RUN (FORM_CONFIG_REQUIRED) |
| SMTP_ACCOUNT | socialgcall@gmail.com |
| SMTP_TEST_PASS | NOT_RUN (SMTP_CREDENTIAL_REQUIRED) |
| SEO_MIGRATION_STATUS | NOT_STARTED |
| DUPLICATE_META | 0 (on 4 sampled demo pages) |
| DUPLICATE_CANONICAL | 0, because canonical is absent under noindex |
| SITEMAP_STATUS | Rank Math sitemap_index 200 (contents not audited) |
| URL_KEEP_200 / URL_REDIRECT_301 / URL_GONE_410 | 173 / 43 / 20 (map, **not implemented**) |
| REDIRECT_LOOPS | NOT_RUN |
| TEST_CONTENT_REMOVED | 0 (none found in posts; the hosting-level scan needs 1Panel) |
| SECRETS_EXPOSED | none seen in the sampled HTML; admin login name exposed via schema |
| ROUTES_PASS / MEDIA_SLOTS_PASS / COMPOSITE_GROUPS_PASS | NOT_RUN on rehearsal (demo baseline: 38×3 in `live-demo-audit-2026-10-30.json`) |
| READY_FOR_MANUAL_ACCEPTANCE | NO |
| READY_FOR_PRODUCTION_CUTOVER | NO |
| PUBLIC_WRITES | 0 |
| WP_POSTS_WRITES | 0 |
| FINAL_STATUS | **LIVE_AUTH_REQUIRED** |
