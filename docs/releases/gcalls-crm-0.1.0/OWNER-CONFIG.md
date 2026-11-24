# Gcalls CRM 0.1.0 — owner configuration

Never paste a secret into chat. Enter secrets yourself, in one of these places
(checked in this order):

1. `wp-config.php` constants (recommended):
   ```php
   define( 'GCALLS_CRM_SMTP_PASSWORD', '…' );
   define( 'GCALLS_CRM_LARK_APP_ID', 'cli_…' );
   define( 'GCALLS_CRM_LARK_APP_SECRET', '…' );
   define( 'GCALLS_CRM_HUBSPOT_SERVICE_KEY', '…' );
   // optional Lark group notification: custom bot webhook, NOT the group join link
   define( 'GCALLS_CRM_LARK_BOT_WEBHOOK', 'https://open.larksuite.com/open-apis/bot/v2/hook/…' );
   define( 'GCALLS_CRM_LARK_BOT_SECRET', '…' );
   ```
2. A JSON file outside the webroot: `define( 'GCALLS_CRM_SECRETS_FILE', '/home/<user>/gcalls-crm-secrets.json' );`
   with keys `smtp_password`, `lark_app_id`, `lark_app_secret`, `hubspot_token`, `lark_bot_webhook`, `lark_bot_secret`.
   The plugin refuses a file that sits inside the webroot.
3. The settings screen. This only works after `define( 'GCALLS_CRM_ENCRYPTION_KEY', '<random 64 chars>' );`
   in wp-config.php: values are encrypted (libsodium) with that key, which is never stored in the DB.

## Turn features on in this order (Gcalls CRM → Cấu hình)

| # | Flag | Gate before turning on |
|---|------|------------------------|
| 1 | CRM local | plugin active; all flags off; leads table exists |
| 2 | Email | SMTP host/user/password; "Kiểm tra SMTP" to a Gmail inbox; check SPF=pass, DKIM=pass, DMARC, From/Return-Path = info@gcalls.co in "Show original" |
| 3 | Trang cảm ơn | `/cam-on-dang-ky/` returns 200, noindex |
| 4 | Lark Base | Lark app has Base permission (`bitable:app`) and is added to the Base as collaborator with edit rights; "Kiểm tra Lark" PASS; "Tạo field Lark" once (renames `Text` → `Mã lead`, adds 46 fields, saves the before-schema) |
| 5 | Form công khai | privacy page published at the configured URL (else the form refuses with `privacy_policy_missing`) |
| 6 | HubSpot | Service Key with scopes `crm.objects.contacts.read/write` (notes use the same contact scopes); "Kiểm tra HubSpot" PASS |
| 7 | Xóa PII | only after a test lead has reached HubSpot `complete` |

Lark notification is optional; without a bot webhook its status is `DISABLED_PENDING_BOT` and Lark records are unaffected.

## Behaviour contract

- Each submit with a new `submission_uuid` = one lead, one Lark record, one HubSpot note. Same email/phone is never merged or blocked; it gets `repeat_count` and "Khách đã từng đăng ký".
- Same `submission_uuid` (double-click, retries) = one lead / record / note.
- Spam is scored and flagged (`suspected_spam`, `spam_reasons`), never dropped. HubSpot sync of a suspected-spam lead needs an explicit tick.
- HubSpot sync is manual only. `complete` requires contact + note + a readback of the note's association.
- PII delete: trash → 30 days → purge (or manual purge with confirmation). Lark and HubSpot data are never deleted by the plugin.
