# gcalls.co — media backlog, last 16 blog URLs, hotline, pings, form readiness (2026-11-02)

Scope: the new production site only (gcalls.co, cPanel account `fdmibjophosting`, docroot `~/public_html`, DB `gnext`, PHP 8.3.36).
Not touched: the demo hosts, `xvfjmtpchosting`, the old DB `_74` (read-only via the rollback `wp-config.php`, never written), `public_html-old-20261102-080416`, guard switches, backups.

## Phase 0 — scope + snapshot
- Identity, versions, rollback dir, guard file (600), quota 5273 MB: PASS.
- Snapshot `~/gcalls-next-private/snapshots/pre-media-form-20261102-110811/` (dir 700, files 600):

| file | sha256 (prefix) |
|---|---|
| gnext.sql.gz (4,081,455 B) | e47ca1d467efb638… |
| plugins-core-theme.tar.gz (623,106 B) | 49a3efd070240654… |
| posts-map.csv | fc7f89d5e533e71b… |
| media-map.csv | cfb7455c1c37730f… |

## Phase 1 — hotline + bit.ly (`scripts/hotline-bitly.php`)
- Old hotline matches before: **5** (posts 285, 314, 315, 323, 324 — all drafts then). Options/meta/terms/theme/plugin files: 0.
- After: **0**. New: display `028 7302 5469`, link `tel:+842873025469` (5 replacements). Live check on the published posts: 0 old / correct tel.
- bit.ly removed: 2 (posts 292, 293). The whole "TẢI TẠI ĐÂY" anchor was removed because a download CTA without its target is misleading.

## Phase 2 — media + the 16 remaining blog URLs
Rules: no dead-CDN, no unknown-copyright or found images. No image generation tool was approved, so the new images are **code-generated illustrations** (`scripts/illustration-gen.mjs`): SVG → WebP via sharp, Gcalls violet palette, one topical motif per post (headset, CRM nodes, cloud, analytics, checklist, globe, funnel…). They contain no text, numbers, third-party logos or fake product UI. Each was QA'd as a contact sheet.

| counter | value |
|---|---|
| MEDIA_BACKLOG_BEFORE (slots/files) | 108 = 22 dead-CDN `<img>` slots in 4 drafts + 20 missing local files in 5 drafts + 1 missing featured (398) + 53 replacement slots in published posts whose CDN images were stripped earlier + 12 new-site posts with no featured image (found by the post-run audit) |
| AFFECTED_POST_COUNT | 75 = 53 published + 10 of the 16 drafts (198, 206, 252, 277, 287, 393, 394, 395, 396, 398) + 12 new-site posts (100–109, 112, 117) |
| NEW_IMAGES_CREATED | 70 (57 inline 1600×900 + 13 featured 1200×630), all WebP, ASCII names, Vietnamese alt `Hình minh họa cho bài viết “…”`, attached to their post — `MEDIA-MANIFEST.tsv` |
| Legacy files restored | 20 copied from the rollback uploads (`copy`, same relative path, source untouched); **1 withdrawn**: `2022/07/SMS1-2-1.png` (post 287) is a CRM screenshot with real contact names/phones and the old hotline burnt in — removed from the post, restored copy deleted, rollback original kept |
| MEDIA_BACKLOG_AFTER | **0** — site-wide audit of 181 published posts: dead-CDN slots 0, missing local files 0, posts without featured image 0 |

Other content fixes (visible text guarded identical, revisions + `backup/<id>.pre-media.html` kept):
- Dead internal links unlinked (text kept), only for paths verified 404/410 live: `/guideline/baocaothongke/`, `/blog/kien-thuc/quan-ly/`, `/en/products/en-gcalls-plus-webphone/`, `/gridtel-tong-dai-dau-so-nuoc-ngoai/`, `/gcalls-va-doanh-nghiep-sme/`, `/gcalls-nhung-cau-chuyen-ve-gcalls/`, `/chinh-sach-bao-mat/`, two `/blog/…-phan-1/`, `/gcalls-dang-ky-dung-thu/`, `/chay-quang-cao-tren-shopee-tu-a-den-z/` (410), `/dieu-khoan-dich-vu/`.
- Published in 2 batches (P1 10, P2 6) with slug/date/author/content-hash drift guard: **16/16**, 0 reverted.
- Media batches: D1/D2 (drafts), M1–M6 (published, 53), F1/F2 (featured, 12). Every batch was verified for 200, self canonical, robots, `wp-post-image`, all images 200, no dead CDN, in sitemap, and 3 viewports (1440/820/390) with no horizontal overflow, no broken images, and the illustration rendered. M2+M3 were applied together (20 posts) before being verified as two batches of 10 — a deviation from the ≤10 rule; both passed.

Result: **BLOG_URLS_200 = 163/163**, REMAINING_404 = 0, sitemap 220/220 = 200 (Rank Math regenerated via WP-CLI).

## Phase 3 — pingback/trackback
- Before: `_pingme` 153, `_encloseme` 153, 1 `do_pings` cron event, pingback flag on, ping_sites set.
- After: 0 / 0 / 0, `default_ping_status=closed`, ping_sites empty. mu-plugin `gcalls-production-tweaks.php` (+4 filters: `pings_open` false, XML-RPC pingback methods removed, no `X-Pingback`, `pre_ping` empties the queue), `php -l` clean, backup `.pre-pings`.

## Phase 4–6 — Core 0.10.14 lead form, HubSpot, SMTP: STOPPED before coding (owner input required)
Pre-coding inventory (brief requirement):
- Live Core = 0.10.12 = commit `f27aeba` (byte-compared earlier on 2026-11-02). f27aeba has no lead module.
- Transplant candidates (from `ec28b86` + `2ba4c5b`): `includes/class-leads.php` (1122 lines, self-contained, namespace `Gcalls\Core`, WP API only, uses `Content_Pages::renders_form()`, which exists at f27aeba), `wordpress/tests/leads-test.php` (450), `assets/js/lead-form.js`, `assets/css/lead-form.css`.
- Expected Core changes: `gcalls-core.php` (version + require + `Leads::init()`), `readme.txt` Stable tag, `class-leads.php` (new), tests (new), and a REST route for the React form.

**Out-of-scope dependencies, reported before expanding:**
1. Visitors never see Core's `[gcalls_lead_form]` shortcode. React Shell 0.4.2 renders all 38 routes, so the visible form, the product-page modal and the blog-end CTA must ship in a **React Shell release** (`src/components/lead/LeadForm.tsx`, `ContactPage.tsx`, `submitLead.ts`). Core alone cannot deliver the form UI.
2. The module's field model (name, company, **email**, phone, need, message) differs from the brief (Name, Company, Phone, Interest Product, consent, honeypot; no Email). The schema and the server validation have to change.
3. The module's design says "no outbound HTTP". The HubSpot Forms API adapter has to be a new, separately gated class.
4. **Privacy Policy page does not exist** (`/chinh-sach-bao-mat/` = 404). The form needs a Privacy Policy link and consent text, so the owner must supply the policy text.
5. Interest Product list: 3 of the brief's labels have **no product route in the live catalog**: "Đầu số 1800/1900/VoIP", "Contact Center", "Thuê ngoài nhân sự". They need owner confirmation (proposed list below).

Proposed Interest Product list (label → value key → live source):

| label | key | live source |
|---|---|---|
| Gcalls Plus / Webphone | `gcalls_plus` | /gcalls-plus-webphone/ |
| Tích hợp CRM | `integration_crm` | /tong-dai-tich-hop-crm/ |
| Tích hợp Helpdesk | `integration_helpdesk` | /tong-dai-tich-hop-helpdesk/ |
| Tích hợp POS | `integration_pos` | /tong-dai-tich-hop-pos/ |
| Tổng đài quốc tế | `international` | /tong-dai-quoc-te/ |
| Đầu số 1800/1900/VoIP | `numbers_voip` | **no route — owner confirm** |
| Gcalls CX đa kênh | `gcalls_cx` | /gcalls-cx/ |
| Voicebot AI | `voicebot` | /voicebot-ai/ |
| AI QC Bot | `qc_bot` | /qc-bot-ai/ |
| Contact Center | `contact_center` | **no route — owner confirm** |
| Thuê ngoài nhân sự | `outsourcing` | **no route — owner confirm** (closest: /nganh/bpo/ is an industry page) |
| Khác / Cần tư vấn | `other` | — |

Proposed route → form position (no page gets two forms):

| routes | position |
|---|---|
| /lien-he/ | full inline form (replaces the current fail-closed form) |
| /gcalls-plus-webphone/, /qc-bot-ai/, /voicebot-ai/, /gcalls-cx/, /tong-dai-tich-hop-crm/, /tong-dai-tich-hop-helpdesk/, /tong-dai-tich-hop-pos/, /tong-dai-quoc-te/ | header/hero CTA "Đăng ký tư vấn" opens a modal/drawer with Interest Product preselected |
| single blog posts | blog-end CTA opens the same modal (Interest = Khác/Cần tư vấn) |
| /uoc-tinh-chi-phi/ | keeps its own QuoteRequestForm (not duplicated) |
| other routes | CTA links to /lien-he/ |

HubSpot owner checklist (needed before any real config): Portal ID; Form GUID; internal property name for Interest Product (do not guess); workflow / pipeline / owner assignment; approved consent text and Privacy Policy URL; approved test data (name/phone that may be submitted).
SMTP: `socialgcalls@gmail.com` as sender and recipient, From name "Gcalls". The owner enters the Gmail App Password on the server. Nothing has been configured or sent.

## Phase 7 — Cloudflare
Chrome is not signed in to Cloudflare (login page) → **CLOUDFLARE_AUTH_REQUIRED**. Current behaviour: `https://www` → apex in 1×301 with the query kept. `http://www` → `https://www` → apex takes 2 hops.

## Phase 8 — acceptance
- 163 old URLs 200; sitemap 220/220 200; 43×301 to the expected destination; 20×410.
- Robots `index, follow`, `blog_public=1`.
- 38 routes × 3 viewports: 113/114 PASS (overflow 0, broken images 0, failed requests 0). The 1 FAIL is `/` desktop console error = `GET /favicon.ico 404`: the site has **no Site Icon** (`site_icon_url` empty, no `<link rel=icon>`), so Chrome fetches /favicon.ico on the first page of a fresh browser. Pre-existing and not caused by this lane; it reproduced on both sweep runs. Adding a favicon is a brand-asset decision, left to the owner.
- PHP fatal 0 (error_log 4 pre-existing lines); Content Studio 38 routes / 78 slots / 7 groups; versions Core 0.10.12, Shell 0.4.2, CS 0.3.0.
- Rollback dir + guard-switches.txt (600) intact; old DB `_74` never written.
