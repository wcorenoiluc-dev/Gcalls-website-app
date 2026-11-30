# Gcalls CRM 0.1.1 (storage-only) + Shell 0.4.10 /lien-he/ form — local handoff

Date: 2026-11-30. Status: **READY_FOR_DEPLOY_LOCAL_ONLY**. Nothing deployed, form not enabled on production.
Worktree `App/gcalls-crm-0.1.0`, branch `feature/gcalls-crm-0.1.0`, HEAD `cbf291f`, all changes **uncommitted**.

## Scope

- One CRM (`gcalls-crm`), one receiver: `POST /wp-json/gcalls-crm/v1/leads`. The form lives only on `/lien-he/`.
  The old `LeadForm` is still used by the estimator (`/uoc-tinh-chi-phi/`), but it has no backend
  (`VITE_LEAD_API_URL` is empty), so it is not a second receiver. The product-page dialog (WIP
  `ConsultationDialog.tsx`) is kept on disk but **not mounted**: `SiteLayout.tsx` is identical to HEAD, so
  the menu and every CTA behave as before.
- `GCALLS_CRM_STORAGE_ONLY` (default **true** in `gcalls-crm.php`). It is enforced in code, so no saved
  setting can turn these back on:
  - Email, the thank-you page, Lark, HubSpot, Lark notifications, PII trash/purge and name overwrite all
    read as OFF in `Settings::on()`. Only `public_form` can be switched.
  - Admin ops other than `update` and `settings` are refused with `storage_only`. That covers the
    connection tests, resend, sync, trash, restore and purge. The test buttons are hidden.
  - No cron event is scheduled, and an existing one is cleared. Expired rate buckets (HMAC only) are
    deleted inline.
  - The success response has `redirect: null`, and the form shows "Gcalls đã nhận đăng ký và sẽ liên hệ
    tư vấn" in place.
- PII fix found during acceptance: when the INSERT failed, `wpdb::print_error()` wrote the full SQL to
  the PHP error log, including name, email and phone. The insert now suppresses that output and logs
  only `gcalls-crm: lead insert failed (db_error)`. The negative control (below) shows that the log
  leaked PII before this fix.
- Admin → Gcalls CRM → **Đăng ký website** (the list view was renamed). There is a new "Nhu cầu" column.
  The detail page shows the time, the form page URL and UTM.

## Files changed (vs HEAD cbf291f)

| File | Change |
|---|---|
| `wordpress/wp-content/plugins/gcalls-crm/gcalls-crm.php` | 0.1.1, STORAGE_ONLY constant |
| `…/includes/class-settings.php` | lock in `on()`, `storage_only()` |
| `…/includes/class-jobs.php` | no cron in storage-only |
| `…/includes/class-rest.php` | WIP (form config, privacy_url 1D) + `redirect` null + inline rate cleanup |
| `…/includes/class-leads.php` | PII-free DB error logging |
| `…/includes/class-admin.php` | WIP + "Đăng ký website", "Nhu cầu", op lock, storage-only notice |
| `…/includes/class-hubspot.php` | WIP only (unreachable while locked) |
| `src/pages/ContactPage.tsx`, `src/lib/leads/consultation.ts`, `src/components/lead/ConsultationForm.tsx` | WIP form (unchanged by this task) |
| `src/i18n/messages/vi.ts` | WIP + success text |
| `src/components/lead/ConsultationDialog.tsx` | WIP, **not mounted** |
| `wordpress/wp-content/plugins/gcalls-react-shell/gcalls-react-shell.php` | WIP 0.4.10 |
| `wordpress/tests/crm/gcalls-crm-harness.php` | WIP + defines STORAGE_ONLY=false for the full mock suite |
| `wordpress/tests/crm/crm-suite.mjs`, `scripts/crm-form-fixture.mjs` | WIP, untouched |
| `wordpress/tests/crm/acceptance-storage-only/*` | **new** acceptance runner (not shipped) |

The pre-task WIP is preserved in `Gcalls/GCALLS-CRM-RECOVERY-20261126/task-2-minimal/`:
`WIP-BEFORE.patch`, `pre-edit/worktree-wip.tgz` and `FILE-HASHES-BEFORE.tsv`.

## Acceptance (local, fake data). The 72 PASS from Task 1D is not reused.

`node wordpress/tests/crm/acceptance-storage-only/run.mjs --scratch <new dir> --evidence <dir>`
**54/54 PASS, exit 0.**

The run uses WP 7.1.5 and PHP 8.3 in Playground, bound to 127.0.0.1. Outbound traffic is refused at
the Node layer and the PHP layer. Plugins are installed **from the built ZIPs**, and every CRM flag
is stored ON, so the run also proves that the lock holds.

| Area | Result |
|---|---|
| Package | CRM ZIP 14 files, Shell ZIP 110 files. No tests/harness/seed/.mjs/.map. No `gcalls-crm-test`, `gcrmt_` or `dump` string. Public routes are only `/gcalls-crm/v1/leads` (POST) and `/health` (cap-gated) |
| Submit | Form on /lien-he/ → success text only after the row exists. Admin list has exactly 1 row with name, email, phone, product, need, source and email/Lark status `disabled`. The detail page shows time, page URL, UTM from the landing URL and consent |
| Same submission_uuid | Replay → 200 `replay:true`, same code, no new row. 8 concurrent → 1 row, one 201 |
| Same email + phone, new submit | Separate row, marked "Khách đã từng đăng ký (1)" |
| DB write fails (real wpdb error) | HTTP 500 `{"code":"storage_failed"}` (no PII), alert shown, no success. All fields + consent kept. Retry after recovery saves exactly once |
| Privacy page unpublished | Form replaced by hotline/Messenger notice. POST → 503 `privacy_policy_missing`, nothing stored |
| Permissions | Editor, author, contributor and subscriber get 403 on the list and on detail, with no code or PII in the page. Anonymous → 403. No GET route for leads. `/health` → 401 |
| Locked | Effective flags = `public_form` only. 11 admin ops refused. Outbound HTTP from CRM code 0, mail 0, jobs 0, cron none, `/cam-on-dang-ky/` 404 |
| No PII | Debug log (only the fixed db_error line), Playground stdout, console, navigated URLs, dataLayer and all 18 external requests (aborted; 11 analytics). No new lead event in the dataLayer |
| CTA | The `/lien-he/` CTA on /gcalls-plus-webphone/ still navigates, with no dialog |

Non-CRM outbound (blocked): WP core version/plugin/theme update checks to api.wordpress.org. These are
attributed by backtrace, and CRM code made 0 such calls.

**Negative controls (each must fail):**
- `--break=log` (wpdb error output restored) → exit 1, `log.debug_log_no_pii` FAIL (7 KB of log with PII).
- `--break=lock` (lock lifted) → exit 1. The lock, thank-you, cron and success-in-place checks FAIL.

Other guards: `tsc -b` 0, eslint 0, `wp:lint` 93 files 0 problems, `test:header` 38/38, `test:cta`
PASS, and `test:measurement` ALL CHECKS PASS (all three exit 0).

Packages (deterministic, same SHA in 3 runs; copies in `task-2-minimal/packages/`):
- `gcalls-crm.zip` `415d7bb74e9b5b7fc7e49d7a3792066f312aefea8ad05449a8fca3bb1c2c9848`
- `gcalls-react-shell.zip` (0.4.10) `3f80961c9410f1e5e1e31a4e2b58365718c368cdeb77954176e714dd707c18d7`.
  This ZIP is for local acceptance only. The official Shell package (`package:react-shell`) refuses
  uncommitted source, so a commit must come before the release ZIP.

## Still blocking production (owner)

1. **Privacy policy.** `https://gcalls.co/chinh-sach-bao-mat/` returns 404 (checked 2026-11-30), so the
   form stays closed on production. That gate is correct and stays. The 2026-11-04 draft
   (`docs/releases/lead-form-2026-11-04/PRIVACY-POLICY-DRAFT.md` on `1bc8746`) describes the old
   HubSpot/Gmail flow and is **wrong for this build**. The owner must approve text that says:
   - Required fields: Họ tên, Email, Số điện thoại, Sản phẩm quan tâm, and the consent box. Optional
     fields: Tên doanh nghiệp, Chức vụ, Nhu cầu.
   - Recorded automatically: submit time, consent time, the form page URL and title, the external
     referrer, and UTM/gclid/fbclid only if they were in the URL. Also the device type. The IP is not
     stored; an HMAC of it is kept for about 20 minutes to limit rate.
   - Data is stored only in the WordPress database on Gcalls' hosting. It is not sent to HubSpot, Lark
     or email in this phase.
   - Every submission is kept separately. Repeats are flagged and never merged. Reference code format
     is `GC-YYMMDD-XXXXX`.
   - Owner to fill in: legal entity name, tax ID, address, the data-request email, the hosting
     provider, the **retention period** (no automatic deletion exists now; PII deletion is locked), and
     the response time for data requests.
2. **Staging guard.** Production's `guard-switches.txt` has `forms`, and its regex
   `#^/gcalls[^/]*/v\d+/(lead|contact|form|submit)#i` matches `/gcalls-crm/v1/leads`. The deploy must
   decide on that switch; until then the endpoint is blocked even with the form ON.
3. Commit, then build the official Shell package. The Shell lane must be reconciled with the live
   version (0.4.9 per the GA4 record).

## Rollback (for the future deploy; nothing to roll back now)

- Fastest: Gcalls CRM → Cấu hình → untick "Form công khai". /lien-he/ shows the hotline/Messenger
  notice, the endpoint returns 503, and leads are kept.
- Remove the CRM: deactivate `gcalls-crm`. The form config disappears, the form hides, and the tables
  and options are kept. `uninstall.php` drops data only if `GCALLS_CRM_UNINSTALL_DELETE_DATA` is true.
- Shell: before deploy, snapshot the live Shell ZIP. To roll back, upload it with "Replace current".
  /lien-he/ then returns to the previous form.
- DB: the deploy adds only `{prefix}gcalls_crm_*` tables and `gcalls_crm_*` options. Take a DB export
  before activation.
