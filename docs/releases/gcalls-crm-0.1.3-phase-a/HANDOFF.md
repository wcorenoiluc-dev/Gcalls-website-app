# Gcalls CRM 0.1.3 + React Shell 0.4.12 — Phase A (lead source + thank-you page)

Status 2026-12-01: **built and tested locally, NOT deployed.** Production stays CRM 0.1.2 + Shell 0.4.11, form ON.
Branch `feature/gcalls-crm-0.1.3-source-thankyou` (base 671cd4e = live). Nothing was sent to production; the
verified test lead was only read (attribution columns, no PII).

## 1. Why the test lead shows Other/Unknown (traced on production, read-only)

| Step | Production value (lead #1) | Verdict |
|---|---|---|
| Landing URL | `https://gcalls.co/lien-he/?utm_source=chatgpt.com` | UTM present |
| Shell payload | `buildAttribution()` sends `utm_source` from the page URL, `first_utm` too | sent |
| Stored | `utm_source=chatgpt.com`, `first_utm={"utm_source":"chatgpt.com"}`, `form_page_url`/`first_landing_page` keep it; `utm_medium` empty, no referrer, no click id | **kept** |
| Classified | `Leads::classify()`: UTM present, source matches none of Facebook/LinkedIn/TikTok/Zalo/Google, medium ≠ referral → `Other/Unknown` | **no rule** |
| Admin | "Nguồn" showed only `lead_source` | origin hidden |

So the UTM was **not lost**. The classifier had no rule for AI assistants, and the Admin did not show the stored
origin. ChatGPT adds `utm_source=chatgpt.com` (no medium) to the links it shows.

## 2. Change

CRM 0.1.3 (14 files, DB_VERSION unchanged = 4, no migration, existing rows not rewritten):
- `classify()`: new label **AI Assistant** (utm_source chatgpt/openai/perplexity/gemini/copilot/claude, or referrer
  chatgpt.com, perplexity.ai, gemini.google.com, copilot.microsoft.com, claude.ai). A UTM that matches no rule is
  **Other (UTM)** (was Other/Unknown). No data → **Direct**; nothing is guessed.
- Filtered origin and label are separate: the stored `utm_*`, click-id and `referrer_url` columns are the origin,
  `lead_source` is the label. The Admin "Nguồn" cell shows both, e.g. `AI Assistant — utm_source=chatgpt.com`,
  `Referral — referrer=blog.example.org`, `Direct — không có UTM/referrer`. Old rows keep their stored label and also
  get the origin shown (the production lead will read `Other/Unknown — utm_source=chatgpt.com`).
- Lead-source filter and the Lark single-select list use one constant (`Leads::SOURCE_LABELS`).
- `/cam-on-dang-ky/` (the existing virtual route): no longer locked by STORAGE_ONLY (it is a local page that sends
  nothing out); still OFF until the owner ticks "2. Trang cảm ơn". Rendered through the React Shell (same header/footer
  as every page) when the Shell serves all routes, else the theme fallback. `X-Robots-Tag: noindex, nofollow`,
  `<meta robots noindex>`, Rank Math title/robots/canonical overridden, not in any sitemap, ignores the query string.
  Redirect only after the API answers 201 (row committed). Email/Lark/HubSpot/deletion stay locked.

Shell 0.4.12 (React + version only; PHP unchanged):
- Before going to the thank-you page the form page URL is reduced to path + safe UTM/click ids
  (`history.replaceState`), so the next page's referrer (what GA4 reads as `dr`) carries no other query.
- UTM/click-id values that look like an email or phone are dropped client-side too (same rule as the server).

## 3. Tests (from the release ZIPs, WordPress 7.1.5 / PHP 8.3 Playground, fake data, outbound refused)

- `wordpress/tests/crm/phase-a/run.mjs`: **101/101** — `evidence-phase-a/`, `PHASE-A-OUTPUT.txt`.
  Cases by real form submit: ChatGPT UTM, Facebook UTM, external referrer without UTM (query stripped), ChatGPT referrer
  without UTM, direct, UTM carrying email/phone (+ `email=` param), unknown UTM; legacy row display; thank-you after
  commit only, URL without query, filtered referrer, GA4 `page_location` clean, dataLayer clean, Shell header/footer
  at 390/1280, noindex header+meta, title, not in sitemap, readable without JS; DB write failure → no redirect, form
  kept, retry saves once and redirects; thank-you OFF → 404 + success in place; lock still holds (0 CRM HTTP, 0 mail,
  0 jobs); no PII in external requests, console, URLs, Playground output.
- Storage-only regression (`acceptance-storage-only/run.mjs`, thank-you stored OFF, other flags ON): **67/67** — dedupe
  10-minute window, same-UUID replay/concurrency, DB failure, privacy gate, permissions (editor…subscriber, anonymous,
  no public read route, health 401), package hygiene, no PII anywhere.
- `test:header` PASS, `test:cta`, `test:measurement`, `test:header-admin-bar` (see OUTPUT), `tsc -b` 0, `wp:lint` 0, eslint on changed files 0.

## 4. Packages

| ZIP | sha256 |
|---|---|
| `gcalls-crm-0.1.3.zip` (git archive 4df0dc3, 14 files) | `2d456c026af7311087d83877ecf1e0ea1d69979deaf8228e40185c5916b2022b` |
| `gcalls-react-shell-0.4.12.zip` (package:react-shell @ 4df0dc3, 112 files) | `bc86bb4fb9c365f2be5bb8bc51152429cd4103ea1071a5bf849dc6fb1673aa0d` |

Copies: `GCALLS-CRM-RECOVERY-20261126/task-6-phase-a/packages/`.

## 5. Owner decision before enabling the thank-you page

The published policy §3 says: «Khi bạn gửi thành công, màn hình hiển thị một mã đăng ký dạng GC-…». With the
redirect, the thank-you page does **not** show the code (no URL parameter, no browser storage, as §2 promises). Options:
1. (Recommended) Approve this §3 sentence first, then tick "Trang cảm ơn":
   «Khi bạn gửi thành công, website chuyển tới trang cảm ơn để xác nhận Gcalls đã nhận đăng ký.» (The code stays in
   Admin; it will reach the visitor by the confirmation email in Phase C.)
2. Keep the in-place success (code shown): deploy 0.1.3/0.4.12 but leave "Trang cảm ơn" unticked.

Deploying the packages alone changes nothing visible on /lien-he/ while the flag is off, except the Admin source column.

## 6. Deploy (after approval only)

1. Snapshot DB + `gcalls-crm` + `gcalls-react-shell` outside webroot (SHA256).
2. Upload `gcalls-crm-0.1.3.zip` → Replace current. Upload `gcalls-react-shell-0.4.12.zip` → Replace current.
3. Check: Admin list shows `Other/Unknown — utm_source=chatgpt.com` on the existing lead, count unchanged; `/lien-he/`
   form + consent link; 38 routes 200; `/cam-on-dang-ky/` 404 while the flag is off.
4. Only after the §3 decision: tick "2. Trang cảm ơn" → `/cam-on-dang-ky/` 200 noindex with the Shell header. No test
   lead on production unless the owner sends one.

## 7. Rollback

- Thank-you only: untick "Trang cảm ơn" (form returns to in-place success).
- CRM: upload `gcalls-crm-0.1.2.zip` (`0d7efff6…`). No schema change, so the rows written by 0.1.3 stay valid; new
  labels (`AI Assistant`, `Other (UTM)`) remain on those rows and display as text.
- Shell: upload `gcalls-react-shell-0.4.11.zip` (`da347b2a…`) — the live version.
