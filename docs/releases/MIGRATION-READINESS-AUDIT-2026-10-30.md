# Migration readiness audit — demo → production (All-in-One WP Migration)

Ngày: 2026-10-30 · Chế độ: CHỈ ĐỌC. Không import, không bật bảo trì, không ghi production.

- Demo = `https://ashernguyenxuanthuy.com`
- Production = `https://gcalls.co`

**FINAL_STATUS = MIGRATION_HELD**

## 0. Giới hạn bằng chứng

- Mọi số liệu dưới đây lấy từ HTTP ẩn danh: REST `X-WP-Total`, `/wp-json/`, HTML trang chủ, sitemap, `robots.txt` và status code.
- **Không có phiên đăng nhập trên site nào.** Chrome bị chuyển về `wp-login.php?reauth=1`, còn CLI không có cookie.
- Vì vậy các mục sau **CHƯA XÁC MINH**: WP/PHP của production, danh sách plugin đầy đủ kể cả bản inactive, mu-plugins, users/roles, options, cron, SMTP, API keys/webhooks, custom tables, table prefix, upload limit, dung lượng đĩa trống và snapshot.
- Không có mục CHƯA XÁC MINH nào được tính là PASS.

## A. Inventory

| Mục | Demo | Production |
|---|---|---|
| Site/home URL | ashernguyenxuanthuy.com | gcalls.co |
| Timezone (REST) | Asia/Ho_Chi_Minh | rỗng (UTC offset) |
| WordPress | 7.1.x (đã ghi nhận trước đó) | CHƯA XÁC MINH (generator bị ẩn) |
| PHP | 8.3.25 LiteSpeed, memory 512M (1Panel, 2026-09) | CHƯA XÁC MINH (có namespace `litespeed/v1`) |
| Theme | `gcalls-theme` + plugin `gcalls-react-shell` | `applounge` (RadiantThemes, có Redux 4.3.12) |
| Builder | Elementor 4.2.3 | Elementor 3.14.1 + Elementor Pro, ElementsKit (+lite), PowerPack, Essential Addons |
| SEO | Rank Math | **Yoast** (`sitemap_index.xml`) |
| Forms | Gcalls Core lead form `/lien-he/` (bị chặn bởi INFRA_ONESHIELD_BLOCKED) | **Contact Form 7, HubSpot (leadin), ar-contactus** |
| SMTP | CHƯA XÁC MINH | **FluentSMTP** (namespace `fluent-smtp`) |
| Bảo mật/cache | OneShield edge | Wordfence, LiteSpeed Cache |
| Analytics | Không có GA/GTM/Pixel trong HTML | **GTM-MCGXVX7, G-6BE69TFJJZ, UA-133186917-1, Site Kit 1.80.0** |
| Khác | `gcalls/v1`, `mcp`, `wp-abilities` | GTranslate, Link Whisper Premium, **HighwayPro (redirect/short link)**, Templately, Extendify, bsf-core |
| Robots | noindex ở 4 lớp; `robots.txt` Disallow | **Được index**, `robots.txt` Disallow rỗng |
| All-in-One WP Migration | Không thấy dấu vết (`ai1wm-backups/` 404) | **Thư mục `ai1wm-backups/` tồn tại** (placeholder "Kangaroos cannot jump here"); trạng thái plugin hiện tại CHƯA XÁC MINH |
| Users | 401 ẩn danh | 401 ẩn danh; **11 author id khác nhau** trên bài publish |
| Comments | 0 | 0 (công khai) |

## B. Data drift

| DATASET | DEMO | PROD | LATEST DEMO | LATEST PROD | ONLY IN DEMO | ONLY IN PROD | MUST PRESERVE | SYNC METHOD | BLOCKER |
|---|---|---|---|---|---|---|---|---|---|
| Posts (publish) | 18 | 191 | 2026-09-11 | 2024-07-03 | 11 net-new | 163 đang là **draft** trên demo, 20 RETIRED_410, 1 MANUAL (bài tiếng Anh) | Có: 163 URL | Publish + sửa media/link trên demo **trước** khi export | **Có** |
| Posts draft/private | 163 draft (đã import) | 70 draft + 2 private (WXR) | — | — | — | 72 | Chủ sở hữu quyết định | Export WXR lưu trữ | Có (chưa quyết) |
| Pages | 38 | 61 | 2026-09-12 | **2026-09-05** (trang chủ 5947) | 37 | **60 slug** (pháp lý, tích hợp, đầu số, tuyển dụng, cảm ơn, về chúng tôi…) | Pháp lý + trang cảm ơn: bắt buộc | Xây trên demo hoặc 301 | **Có** |
| URL đã index (sitemap) | — | 268 | — | — | — | Trên demo: **236 → 404**, 20 → 410, 10 → 200, 2 → 301 | Có | Bản đồ redirect 301 | **Có** |
| Categories / tags | 1 / 0 | 26 / 260 | — | — | — | Toàn bộ; có 4 category spam rỗng (mostbet, vulkan-vegas, pin-up, казино) | Category: có; tag: quyết định | Map hoặc 301 | Có |
| Media | 741 | 2.450 | 2026-09-12 | 2024-09-03 | demo media | ~1.700+; 704 ảnh trong bài vẫn trỏ về gcalls.co/cdn | Ảnh dùng trong bài | Localise trước export | **Có** |
| Content Studio | dữ liệu published + revisions | không có | 2026-10-24 (P2) | — | toàn bộ | — | Có (đi theo demo) | Theo .wpress | Không |
| SEO meta | Rank Math | Yoast title/desc/canonical | — | — | — | Toàn bộ meta Yoast | Có | Import Yoast → Rank Math trên demo | **Có** |
| Analytics | không | GTM/GA4/UA/Site Kit | — | — | — | Toàn bộ | **Có** | Cấu hình lại sau import | **Có** |
| Forms/leads | form demo | CF7 + HubSpot + ar-contactus | — | — | — | Form + đích nhận lead | **Có** | Tái tạo trên demo | **Có** |
| SMTP | ? | FluentSMTP | — | — | — | Cấu hình gửi mail | Có | Cấu hình lại | Có |
| Redirects | 20 rule 410 | HighwayPro + 36 `_wp_old_slug` | — | — | 410s | Toàn bộ | Có | Xuất + map | **Có** |
| Users | ? | ≥11 author | — | — | — | **Bị thay toàn bộ** khi import | Có (author attribution) | Tạo trên demo trước | **Có** |

Dữ liệu phát sinh sau khi dựng demo: production **trang chủ (page 5947) sửa ngày 2026-09-05**, 2 trang sửa 2025-11-01 và 1 trang sửa 2025-05-21. Snapshot `gc-db.sql` mà demo dựng từ đó chưa có ngày được ghi nhận, nên không thể chứng minh demo đã có những chỉnh sửa này.

## C. Demo completion

| Mục | Trạng thái |
|---|---|
| Homepage consolidation | **CHƯA DUYỆT, CHƯA DEPLOY** (`HOMEPAGE-CONSOLIDATION.md`: "Waiting for the owner's acceptance") |
| 38/38 route · 78/78 media · 7/7 composite | PASS lúc phát hành P2 (2026-10-24); chưa chạy lại hôm nay |
| Content Studio | CS 0.3.0 + Shell 0.4.0 live, đã nghiệm thu |
| Blog | **18 publish / 163 draft** — chưa hoàn tất |
| Forms | **FAIL** — `/lien-he/` bị full-page cache ở edge, nonce cũ (INFRA_ONESHIELD_BLOCKED) |
| noindex | Đúng cho demo; **phải gỡ cả 4 lớp** sau cutover |
| Demo/test content, fixture assets, credentials chỉ cho demo | CHƯA XÁC MINH (cần admin) |
| Broken links / console / responsive hôm nay | Chưa chạy lại |
| PII | 5 attachment đã xoá; còn mở phơi nhiễm trên Git công khai và captures bị chặn |

## D. Migration safety

| Mục | Trạng thái |
|---|---|
| ai1wm trên cả hai site | Demo: không thấy · Prod: có dấu vết, chưa rõ còn active |
| File export dự kiến | Ước lượng ≥ uploads (741 file) + DB; chưa đo |
| Upload/import limit | CHƯA XÁC MINH (bản free ai1wm có giới hạn kích thước import) |
| PHP memory | Demo 512M; prod ? |
| Đĩa trống ≥ 2,5× | CHƯA XÁC MINH |
| wp-content writable | CHƯA XÁC MINH |
| CDN/WAF | Demo có OneShield; prod có Wordfence + LiteSpeed; giới hạn upload ở edge chưa rõ |
| Admin sau import | Users demo thay toàn bộ users prod; phiên prod sẽ mất |
| Snapshot production | **Chưa có / chưa xác minh** |
| Rollback .wpress | **Chưa có** |
| `.htaccess`/`robots.txt` gốc | ai1wm không chuyển file ở docroot → lớp X-Robots-Tag trong `.htaccess` của demo sẽ không đi theo; ngược lại `blog_public=0` và noindex của Gcalls Core **sẽ đi theo** |

Rủi ro thêm: 4 category spam (mostbet/vulkan-vegas/pin-up/казино) cho thấy production từng bị chèn nội dung. Cần quét malware bản backup production trước khi dùng nó làm rollback.

## E. Cutover plan (DỰ THẢO — chỉ chạy khi mọi blocker ở mục F đã đóng)

| T | Bước | Ai | Kiểm chứng |
|---|---|---|---|
| T−7 ngày | Đóng các blocker; lập bản đồ 301 cho 268 URL; publish 163 bài; import meta Yoast→Rank Math; dựng lại form, SMTP, GTM trên demo | team | sweep 268 URL trên demo: 0 lỗi 404 ngoài ý muốn |
| T−24h | Diễn tập đầy đủ trên bản clone của production (hoặc staging), đo thời gian import | owner | thời gian import thực tế, file .wpress mở được |
| T−60 | **Khoá nội dung** cả hai site (không sửa bài/trang/Content Studio) | owner | thông báo nội bộ |
| T−55 | Snapshot hosting của production (file + DB) **và** xuất .wpress của production | owner | file tải về máy ngoài server, có sha256 |
| T−40 | Export .wpress của demo | owner | sha256, kích thước < giới hạn import |
| T−35 | Kiểm tra lại cả 2 hash, lưu hồ sơ | owner | so khớp |
| T−30 | Bật maintenance trên production | owner | 503 + Retry-After |
| T−25 | Import .wpress demo vào production (ai1wm tự thay URL) | owner | ai1wm báo hoàn tất |
| T−10 | Đăng nhập bằng admin demo; Settings → Permalinks → Save | owner | `/san-pham/` 200 |
| T−8 | Gỡ noindex: bỏ chọn "Discourage", tắt cờ noindex của Gcalls Core, cập nhật `robots.txt` và `.htaccess` của production | owner | `curl -I` + view-source + DOM: index, follow |
| T−5 | Purge LiteSpeed/edge/CDN | owner | `x-*-cache: MISS` lần đầu |
| T−5 → T+15 | Nghiệm thu: 38 route, 268 URL cũ (301/410), form gửi được + mail tới, GTM có hit, sitemap, ảnh, console | team | audit script + gửi form thật |
| T+15 | **Go/No-go.** Pass → tắt maintenance. Fail → rollback | owner | — |
| Rollback | Import .wpress production (hoặc khôi phục snapshot hosting) → permalinks → purge cache → kiểm tra trang chủ + 10 URL | owner | hash backup khớp, site như trước |

Downtime dự kiến: 30–45 phút nếu import < 1 GB; con số thật phải lấy từ buổi diễn tập T−24h.

## F. Kết luận

| Trường | Giá trị |
|---|---|
| DEMO_STATUS | INCOMPLETE — homepage chưa duyệt, blog 18/181, form bị chặn |
| PRODUCTION_STATUS | LIVE, được index, có analytics/forms/SMTP; trang chủ sửa 2026-09-05 |
| DATA_DRIFT | LỚN |
| PRODUCTION_ONLY_DATA | 60 trang, 163 bài (draft trên demo) + 72 draft/private, 25 category/260 tag, ~1.700 media, meta Yoast, redirect HighwayPro, GTM/GA, CF7/HubSpot/FluentSMTP, users |
| DEMO_ONLY_DATA | 37 trang mới, 11 bài mới, Content Studio, theme/plugin Gcalls, 410 rules |
| USERS_REPLACED_ON_IMPORT | CÓ — toàn bộ users production bị thay bằng users demo |
| BLOG_PRESERVATION | FAIL — 236/268 URL đã index sẽ 404 |
| MEDIA_PRESERVATION | FAIL — media production không có trong demo; 704 ảnh trong bài trỏ về host cũ |
| CONTENT_STUDIO_PRESERVATION | PASS (đi theo demo) |
| FORM_AND_SMTP_STATUS | FAIL — form demo bị chặn; CF7/HubSpot/FluentSMTP của production sẽ mất |
| SEO_AND_NOINDEX_STATUS | FAIL — demo noindex 4 lớp; mất Yoast meta + sitemap; không có bản đồ 301 |
| EXPORT_ESTIMATED_SIZE | CHƯA ĐO |
| IMPORT_LIMIT | CHƯA XÁC MINH |
| FREE_DISK | CHƯA XÁC MINH |
| ROLLBACK_READY | KHÔNG |
| EXPECTED_DOWNTIME | 30–45 phút (ước lượng, chưa diễn tập) |
| READY_TO_MIGRATE | KHÔNG |
| FINAL_STATUS | **MIGRATION_HELD** |

### Hành động cần làm (theo thứ tự)

1. **Owner:** duyệt homepage consolidation, rồi package + deploy lên demo.
2. **Owner:** quyết định số phận 163 bài draft (publish/sửa media/link) và bài tiếng Anh; quyết định 72 draft/private của production (lưu WXR hay bỏ).
3. Lập bản đồ 301 cho 268 URL production (dùng `prod-sitemap-urls` của audit này), gồm 60 trang và URL category; thêm 36 `_wp_old_slug` và rule của HighwayPro.
4. Dựng trên demo: Chính sách bảo mật, Điều khoản dịch vụ, trang cảm ơn; form có đích lead + SMTP; GTM-MCGXVX7 / GA4.
5. Import meta Yoast → Rank Math (cho các bài/trang giữ URL).
6. Xem chỉnh sửa trang chủ production ngày 2026-09-05 và đưa phần cần giữ vào demo.
7. Gỡ INFRA_ONESHIELD_BLOCKED (bỏ `/lien-he/` khỏi full-page cache) hoặc xác nhận production không dùng OneShield.
8. **Owner (cần quyền admin/hosting):** đọc WP/PHP/plugin/users/cron/disk/upload limit của production; cài ai1wm trên cả hai; tạo snapshot + .wpress production và lưu ra ngoài server; quét malware bản backup.
9. Diễn tập import trên bản clone, đo downtime, rồi chạy lại audit này.

Cân nhắc: full-site import xoá toàn bộ DB production. Có thể an toàn hơn nếu chuyển **demo sang production rồi chỉ nhập lại các phần cần giữ** (redirect, meta, user) hoặc chuyển theo từng phần thay vì một lần ghi đè. Quyết định này thuộc về owner.
