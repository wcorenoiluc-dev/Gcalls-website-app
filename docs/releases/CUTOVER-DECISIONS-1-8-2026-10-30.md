# Cutover decisions 1–8 — checkpoint 2026-10-30 (tối)

Tiếp nối `CUTOVER-P1-P9-2026-10-30.md` (MIGRATION_HELD). Ghi lên production: **0**. Ghi lên demo: **0**.
Không đổi PHP, không import, không cài plugin, không publish bài nào.

**FINAL_STATUS = LIVE_AUTH_REQUIRED** — dừng ở Decision 1. Lý do: chưa có phiên 1Panel và chưa có phiên wp-admin gcalls.co. Ngoài ra, extension Claude in Chrome bị ngắt kết nối giữa lượt (4 lần gọi liên tiếp đều báo "not connected").

## Auth (đo lúc 20:50 +07)

| Hệ thống | Kết quả |
|---|---|
| gcalls.co/wp-admin | `wp-login.php?reauth=1` → **chưa đăng nhập** |
| ashernguyenxuanthuy.com/wp-admin | **đã đăng nhập** (Browser 1, admin bar có) |
| 1Panel `onehost-wphn032504.000nethost.com:2023` | trang `/login` → **chưa đăng nhập**; chưa biết gcalls.co có nằm trên account này không |

Không nhập mật khẩu ở bất kỳ đâu (owner phải tự đăng nhập).

## Decision 1 — Backup: CHƯA LÀM
Cần owner đăng nhập 1Panel (hoặc hosting của gcalls.co). PRODUCTION_SNAPSHOT / DATABASE_BACKUP / FILES_BACKUP = NO. ROLLBACK_READY = NO.

## Decision 2 — Rehearsal: CHƯA TẠO MÔI TRƯỜNG
Đã đọc được từ Site Health của demo:
- WP 7.1.3, PHP 8.3.35, MariaDB 11.4.8;
- prefix `Qyr_default`;
- DB charset `utf8mb4`, **collation mặc định `utf8mb4_unicode_520_ci`**. Collation này có trên MariaDB 10.5.

Đây mới là collation mặc định của kết nối, **chưa phải kiểm kê từng bảng/cột**. Bảng của plugin, và các bảng tạo ra không khai báo COLLATE, vẫn có thể mang `uca1400_*`. Cần phpMyAdmin (1Panel) để chạy:

```sql
SELECT TABLE_NAME, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE();
SELECT TABLE_NAME, COLUMN_NAME, COLLATION_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND COLLATION_NAME IS NOT NULL AND COLLATION_NAME NOT IN ('utf8mb4_unicode_520_ci','utf8mb4_unicode_ci','utf8mb4_general_ci');
```

COLLATION_COMPATIBILITY = UNKNOWN cho đến khi có kết quả của 2 truy vấn trên.

## Decision 3 — Authors / posts: BASELINE PRODUCTION XONG, DEMO CHƯA ĐỐI CHIẾU
File: `post-reconcile-prod-baseline-2026-10-30.tsv`. Có 191 dòng, mỗi dòng gồm slug, author, date, featured_media, Yoast title/desc/canonical/OG/robots/schema và class trong URL map.

11 tác giả production (REST công khai), kèm số bài publish:

| id | slug | bài publish |
|---|---|---|
| 19 | admingcalls | 128 |
| 3 | cuongquoc | 15 |
| 5 | huyenphan | 13 |
| 4 | giangpham | 10 |
| 2 | lyhoang2490 | 9 |
| 9 | anhvan | 8 |
| 22 | phanthinhuhao… | 2 |
| 15 | nguyenvinhthuy | 2 |
| 8 | tripham | 2 |
| 26 | thanhhuytrannguyen… | 1 |
| 17 | phamletrucquynh… | 1 |

⚠ Có 3 tác giả lấy **địa chỉ email làm display name** (id 17, 22, 26). Các email này đang công khai qua `/wp-json/wp/v2/users` và trang author của production. Khi tạo lại trên demo phải đặt display name là tên người, không dùng email.

Trên demo, tạo tài khoản user mới là việc agent không được làm. Owner tạo 11 user (role author/editor, không cần cho đăng nhập), sau đó agent gán lại `author` cho từng bài theo slug.

| Chỉ số | Production | Demo |
|---|---|---|
| PRODUCTION_PUBLISHED | 191 | — |
| DEMO_PUBLISHED | — | 18 (anon; 7 trùng slug production + 11 bài mới) |
| Draft trên demo / không thấy khi ẩn danh | — | 164 |
| 410 | 20 | — |
| PRODUCTION_DRAFT, PRODUCTION_PRIVATE | cần admin gcalls.co (P3: 70 / 2) | — |
| DEMO_DRAFT, DEMO_PRIVATE | — | cần admin demo (P3: 230 / 2) |

Các chỉ số khác:
- MISSING_POSTS = 0 ngoài 20 bài 410 (P3);
- DUPLICATE_SLUGS = 0 (P3);
- AUTHOR_MAPPED = 0/250 (cả 250 bài vẫn là author 2);
- production publish không có featured image: 8;
- production publish không có Yoast description: 17.

## Decision 4 — Media: BẢNG QUYẾT ĐỊNH (ĐỀ XUẤT) XONG
File: `media-decisions-2026-10-30.tsv`, 792 dòng, đúng các cột POST / IMAGE_URL / STATUS / SOURCE_AVAILABLE / CONTAINS_PII / ACTION / REPLACEMENT / FINAL_URL.

| Action (đề xuất) | Số dòng | Nguồn |
|---|---|---|
| RESTORE | 586 | 442 đã có trong thư viện demo (GCALLS-050) + 144 còn sống trên gcalls.co, cần nhập |
| REMOVE_WITH_FALLBACK | 178 | host `cdn.cdn.gcalls.co` chết, không có nguồn |
| MANUAL_REVIEW | 25 | 9 nghi PII + 16 `<img>` không có src |
| REPLACE | 3 | bản trùng → bản canonical |

Mọi dòng đều là đề xuất. Chưa dòng nào thành FINAL vì:
- chưa đọc `content.raw` của bài 388–396, 287, 398;
- 144 ảnh chưa được nhập;
- 9 ảnh PII chưa được owner duyệt.

BROKEN_POST_IMAGES ≥ 178 + 43 (chưa xác minh) + 1 (bài 287).

## Decision 5 — SEO: CHƯA CHẠY
Phía nguồn (Yoast, 191 bài publish) đã có trong baseline TSV. Phía đích (Rank Math meta của demo) cần REST đã đăng nhập. SEO_MIGRATION = NOT_STARTED. Không báo PASS.

## Decision 6 — URL map
Giữ nguyên: 173 KEEP, 43 × 301, 20 × 410. Đề xuất cho 21 MANUAL_REVIEW: xem bảng P7 trong `CUTOVER-P1-P9-2026-10-30.md`.

Ba nhóm sau là **PENDING_BUSINESS_DECISION**:
- đầu số 1800/1900/VoIP (4 URL);
- `/gcalls-mobile-app/`;
- thuê ngoài nhân sự telesales.

URL_MAP_APPROVED = NO.

## Decision 7 — Form: FORM_CONFIG_REQUIRED
Cần admin gcalls.co để kiểm kê CF7 / HubSpot / FluentSMTP. Không đoán portal 4178172. Chưa sửa OneShield.

## Decision 8 — ai1wm: CHƯA LÀM (phụ thuộc Decision 1 + 2).

## Owner cần làm để chạy tiếp
1. Mở Chrome "Browser 1" và kết nối lại extension Claude.
2. Đăng nhập 1Panel, và cho biết gcalls.co nằm trên account/hosting nào.
3. Đăng nhập wp-admin gcalls.co.
4. Tạo 11 user tác giả trên demo (display name = tên người), hoặc cho phép dùng WXR authors import.
5. Trả lời 3 câu PENDING_BUSINESS_DECISION và 9 ảnh PII.
6. Cung cấp cấu hình lead thật: HubSpot portal/form/pipeline/owner, email nhận, SMTP sender.
