# Gcalls CRM — Phase B–D readiness checklist (read-only survey, 2026-12-01)

Nothing here is enabled. Production: CRM 0.1.2 storage-only (Email, Lark, HubSpot, notifications, PII deletion locked
in code by `GCALLS_CRM_STORAGE_ONLY`), form ON, 1 verified test lead.

## Cross-cutting

- [ ] **Lock granularity.** Today the only way to enable Lark/Email/HubSpot is `GCALLS_CRM_STORAGE_ONLY=false` in
      wp-config.php, which unlocks all of them (and PII deletion) at once; the per-feature ticks are then the only
      guard. Before Phase B, ship a CRM build with per-integration locks (e.g. `GCALLS_CRM_ALLOW=lark`), so B, C, D
      are switched on one at a time. **Needs: code change (CRM 0.1.4), owner approval.**
- [ ] **Secrets.** Read from wp-config constants or `GCALLS_CRM_SECRETS_FILE` (JSON outside webroot) or encrypted DB
      (needs `GCALLS_CRM_ENCRYPTION_KEY`). Never pasted in chat. **Needs: someone with cPanel/file access to place them.**
- [ ] **Staging guard.** `guard-switches.txt` has `http` and `mail` ON for production: outbound HTTP (Lark/HubSpot) and
      `wp_mail` are blocked by the guard mu-plugin even after the CRM allows them. Each phase needs one narrow
      exemption, like the existing `POST /gcalls-crm/v1/leads` one. **Needs: owner approval per exemption.**
- [ ] **Policy first.** §4 now says no external system, no automated email. Each phase below lists the policy change;
      the owner approves the text and it is published **before** the feature flag is ticked.
- [ ] Phase A labels `AI Assistant` and `Other (UTM)` must exist as options of Lark "Lead Source" (see B).

## B — Lark Base "CRM - Website"

Already in code (0.1.2): app token `RVRMbi8eXapYBysq50Ej2gD6pUg`, table `tblTKLaCUu57VkxI`, view `vewE3eCaMJ` (defaults
in Settings); field mapping `Lark::schema()` (~35 fields); sync = WordPress row first, then job `lark`; with no stored
record id it **searches `Mã lead` first** and updates instead of creating (max one row per lead code); status
`pending/synced/failed` + `lark_error_code`; retry button "Thử lại Lark" and job retries; a Lark failure never fails the
visitor's submit (row already committed). Notification (`lark_notify`) is separate and needs a custom-bot webhook
(`open.larksuite.com/open-apis/bot/v2/hook/…`); without it status is `DISABLED_PENDING_BOT` and only Base sync runs.

To do (no write to the real Base until approved):
- [ ] Read-only comparison of the Base fields/types with `Lark::schema()` (names, single-select options incl. the two new
      Lead Source labels). Do **not** run "provision" (it creates fields) without approval.
- [ ] Confirm the app has `bitable:app` read/write on that Base only, and who can see the Base in Lark.
- [ ] Decide test target: a copy of the table, or one approved test row on the real Base (then delete by hand).
- Missing access: Lark **App ID + App Secret** of a custom app added to the Base, Base admin to grant it, optional bot
  webhook + secret for the group; guard `http` exemption for `open.larksuite.com` only.
- Policy change: §4 add «Lark Suite (Lark Base) — bảng quản lý khách hàng nội bộ của Gcalls; nhân sự được cấp quyền
  trên Lark xem được»; data location of Lark tenant [owner to confirm region]; §5 retention also applies to the Lark row.

## C — Confirmation email

Already in code: plain-text template (greeting, code `GC-…`, product, hotline), From `info@gcalls.co`, Reply-To
`socialgcalls@gmail.com`, subject «Gcalls đã nhận đăng ký tư vấn của bạn»; sent once, only for a **new** lead after the
row is committed (a same-UUID replay or a counted repeat within 10 minutes returns before the mail step, so no duplicate);
failure → `customer_email_status=failed`, form still succeeds; "Gửi lại email" is manual in Admin.

To do:
- [ ] Owner reviews the template text (transactional only, no marketing line, no unsubscribe needed since not marketing).
- [ ] SMTP for info@gcalls.co: host/port/user (Google Workspace app password or the mail host), SPF/DKIM/DMARC for
      gcalls.co include that sender. Test to an **owner-designated inbox** only.
- [ ] Optional hardening: resend button should refuse when status is already `sent` unless confirmed.
- Missing access: SMTP credentials for info@gcalls.co (placed by owner outside chat), DNS access to check SPF/DKIM,
  guard `mail` exemption scoped to the CRM confirmation only.
- Policy change: §4 replace «không có email tự động» with «Gcalls gửi một email xác nhận tới địa chỉ bạn nhập, từ
  info@gcalls.co qua [nhà cung cấp email]»; §3 the code is in that email.

## D — HubSpot manual sync and data deletion

Already in code: manual button only (single + bulk, bulk needs spam confirmation); contact found by id/email, **existing
contact names are not overwritten** unless "hubspot_overwrite_names" is ticked (default OFF); note created once (searched
by lead code), `complete` only after the note is **read back** associated with the contact, else `partial`/`failed`.
PII deletion: blocked unless HubSpot `complete` + contact id + note id + Lark record id exist (`delete_blocker`);
trash → purge after `trash_days` (30) by cron.

Gaps to fix before D:
- [ ] **Customer deletion requests** cannot be done from Admin for a lead that was never synced (blocker requires
      HubSpot+Lark). Separate flow needed: "Yêu cầu xóa của khách" — Marketing records the request, technical staff
      deletes in WordPress/Lark/HubSpot, audit entry, no dependency on sync state.
- [ ] **12-month retention**: no job exists. Needs a report "hồ sơ quá 12 tháng" for Marketing to hand to technical
      staff; no automatic deletion.
- [ ] Keep `pii_delete` and the purge cron OFF until both flows are approved.
- Missing access: HubSpot **private app token** with contacts + notes read/write (and properties if the custom name
  property is used), HubSpot account region; guard `http` exemption for `api.hubapi.com`; owner approval of no-bulk rule.
- Policy change: §4 add HubSpot (US/EU data center — cross-border transfer notice under Decree 13/2023 if outside
  Vietnam), §5/§6 deletion covers WordPress, Lark and HubSpot copies.

## Not done in this turn (by instruction)

No integration enabled, no schema change on Lark, no real email, no HubSpot call, no deletion, no production write.
