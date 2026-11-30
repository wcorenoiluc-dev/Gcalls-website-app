# Deploy runbook: Gcalls CRM 0.1.2 + Shell 0.4.10 (form /lien-he/, storage-only)

Status 2026-11-30: **packages ready, NOT deployed.** Waiting on the owner's approval of the full
privacy policy text (PRIVACY-POLICY-DRAFT.md) plus the step-0 owner inputs.

## What changed in 0.1.2 (counting rule)

0.1.1 stored every submission as its own lead. 0.1.2 implements the counting rule the owner
approved on 2026-11-30: same email + phone + products inside 10 minutes of the FIRST send keeps one
row and raises `submission_count`; ten minutes on, or a different product, is a new lead; a retry
carrying the same `submission_uuid` changes nothing. Lark, HubSpot, SMTP, notifications and the
automatic delete stay OFF — the storage-only lock is untouched.

Schema: `leads` gains `dedupe_key`, `dedupe_slot`, `submission_count`, `last_submission_at` and
`UNIQUE KEY dedupe_window (dedupe_key, dedupe_slot)`; a new `gcalls_crm_submissions` table claims
each `submission_uuid` once. DB_VERSION 2 -> 4. There is no CRM data on production to migrate.

**Portability warning for anyone editing this code.** Production is MariaDB; the acceptance harness
runs the same plugin on SQLite inside Playground. The first attempt used `DATE_SUB`, `FIND_IN_SET`,
`CONCAT_WS` and `UPDATE ... ORDER BY ... LIMIT`; the SQLite layer ignored them **without an error**
and every submission quietly became its own lead. The shipped code therefore uses only
`INSERT IGNORE`, `SELECT ... ORDER BY ... LIMIT 1` and `UPDATE ... WHERE id = N`, and computes the
10-minute cutoff in PHP. `rows_affected` after an UPDATE is also unreliable on SQLite, so nothing
depends on it; only the INSERT paths read it.

## Verified live state (2026-11-30, public reads only)

| Item | Live |
|---|---|
| Shell | 0.4.9. `main-DmmNG7qn.js`, `main-DJw7PcvH.css`, `public-ui.{js,css}` are **byte-identical** to `wordpress/dist/gcalls-react-shell-0.4.9.zip` (sha256 `57ce798a…`) in the main repo. A clean rebuild of `de8dd13` reproduces the same bundle. |
| Core / Measurement / Theme | 0.10.12 / 0.4.0 / 0.8.8 |
| CRM | not installed (`/wp-json/gcalls-crm/v1/leads` 404) |
| `/chinh-sach-bao-mat/` | 404 |
| Hosting | 202.92.5.49 = turboweb-102303.000nethost.com, iNET Media (VN). `www` goes through Cloudflare for the 301 only |

Note: `hotfix/gcalls-react-shell-0.4.9` @ 18a196d (menu from 1024px) is a **different lineage** and is not
what is live. These packages are built on `de8dd13` = live.

## Packages (from commits, reproducible)

| ZIP | sha256 | Source |
|---|---|---|
| `wordpress/dist/gcalls-crm-0.1.2.zip` | `0d7efff6dfc88f506e879b965f7cb191097805828be731764eac4b472fe778b5` | `git archive 5a412ce:…/gcalls-crm` (14 files) — **install this one** |
| `wordpress/dist/gcalls-crm-0.1.1.zip` | `4e6e8aca5e2478e3f9bd16e8e2b779e949a7a779eb5a5509f7c4c4bed6f3b54b` | `git archive 8681c50:…/gcalls-crm` (14 files) — superseded |
| `wordpress/dist/gcalls-react-shell-0.4.10.zip` | `ecbe050361572b3091c96c549e2db6267557e89760f068e05a84c9e73a774400` | `package:react-shell` @ 8681c50 (110 files) |
| Rollback Shell | `57ce798a6cbdc3b037bbc89c8cdce2e9bd5d8cd3000dfaad6a66925eafc28d08` | main repo `wordpress/dist/gcalls-react-shell-0.4.9.zip` = live |

0.4.9 → 0.4.10 changes only `dist/` (new bundle, chunk hashes rotate), `dist/manifest.json` and the version
lines. `public-ui` (call/Messenger), routes, content-manifest and every PHP include are byte-identical.
Measurement, theme and mu-plugins are untouched.

The Shell ZIP is **reused unchanged**: 0.1.2 touches no UI, so `gcalls-react-shell-0.4.10.zip`
(`ecbe0503…`) is still the package to install and 0.4.9 is still the rollback.

Acceptance for 0.1.2: **67/67** (re-run 2026-11-30, evidence `GCALLS-CRM-RECOVERY-20261126/task-4-dedupe/`) from the ZIP that gets installed (`run.mjs --scratch … --evidence …`),
including the five counting cases the policy names. A deliberate sliding-window mutation fails it
57/67, so the suite is known to discriminate. The `--break=lock` control
fails as it should.

## 0. Gate (owner); all items are required before step 2

- [ ] Privacy text approved (`PRIVACY-POLICY-DRAFT.md` or the owner's own text, which must match its §2–5
      facts), with every placeholder filled: legal entity, tax ID, address, data-request email,
      retention period, the person who handles leads manually, response time, legal basis.
- [ ] Fake test data for the live test (name/email/phone the owner approves). It is never printed in a report.
- [ ] Approval of the guard exception (step 3).

## 1. Snapshot (before any change)

- DB export (`fdmibjophosting_gnext`) + `wp-content/plugins/gcalls-react-shell` + `wp-content/mu-plugins`
  to `~/gcalls-next-private/snapshots/pre-crm-<ts>/` (mode 600), with SHA256SUMS. Copy the Mac version
  to `~/Gcalls-private-backups/`.
- Check the 0.4.9 rollback ZIP hash.

## 2. Deploy with the form OFF

1. Plugins → Upload `gcalls-crm-0.1.2.zip` (sha256 `0d7efff6…`) → Activate. Settings: every flag stays as installed
   (all OFF), including "Form công khai".
   Check: Gcalls CRM → Đăng ký website = 0 rows. Cấu hình shows the "Chế độ chỉ lưu" notice.
2. Plugins → Upload `gcalls-react-shell-0.4.10.zip` → "Replace current with uploaded".
   Check: `/lien-he/` shows only the hotline/Messenger notice. Header, menu, footer, call/Messenger
   and the language switcher look as before. The 38-route sweep returns 200. GA4 `page_view` still fires.
3. Publish the approved `/chinh-sach-bao-mat/` → 200. The CRM privacy check reads PASS.

## 3. Staging-guard exception (only if the guard blocks)

The guard (`mu-plugins/gcalls-staging-guard.php`, server-only) blocks POSTs matching
`#^/gcalls[^/]*/v\d+/(lead|contact|form|submit)#i` when `forms` is on, so it also blocks
`/gcalls-crm/v1/leads`. Read the live guard code first, then add **one** exemption:
`POST` + route exactly `/gcalls-crm/v1/leads` + `\GcallsCrm\Settings::on('public_form')`.
Keep `mail`, `http`, `cron`, `trackers` and every other `forms` route unchanged. The CRM needs none of
them. Back up the guard file first.

## 4. Enable and test

1. Tick "Form công khai" → `/lien-he/` renders the form, with the privacy link and the consent box.
2. Submit the approved test data once. Success text appears only after the response. Admin shows 1 row.
3. Replay the same `submission_uuid` (browser devtools "Replay XHR", or curl the captured body with
   `Origin: https://gcalls.co`) → 200 `replay:true`, still 1 row.
4. Check: email/Lark = `disabled`, HubSpot = `not_synced`, the jobs table is empty, no cron event,
   and PHP error_log has no test data.
5. On any failure: untick "Form công khai" immediately. Keep the rows. Report the failing step.

## Rollback

- Form only: untick "Form công khai" (endpoint 503, leads kept).
- Shell: upload the 0.4.9 ZIP with "Replace current".
- CRM: deactivate. The tables and options stay. Data is dropped only with `GCALLS_CRM_UNINSTALL_DELETE_DATA`.
- Guard: restore the backed-up file.
- Privacy page: move it back to draft (only together with turning the form OFF).
