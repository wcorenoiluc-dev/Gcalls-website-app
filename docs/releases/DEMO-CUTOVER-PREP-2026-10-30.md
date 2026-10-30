# Demo → gcalls.co cutover prep (D0–D5) — 2026-10-30

Kiến trúc đã chốt: hoàn thiện demo `ashernguyenxuanthuy.com` → owner nghiệm thu → backup gcalls.co → export demo bằng All-in-One WP Migration → import đè gcalls.co (D6, cần owner duyệt riêng).
Thay thế cho chiến lược selective merge. Audit lần trước: `MIGRATION-READINESS-AUDIT-2026-10-30.md`.

**FINAL_STATUS = LIVE_AUTH_REQUIRED** (chưa đạt DEMO_READY_FOR_CUTOVER)

## D0 — Auth

| Hệ thống | Kết quả |
|---|---|
| ashernguyenxuanthuy.com/wp-admin | 302 → `wp-login.php?reauth=1` (CLI; Chrome không điều hướng ổn định, lần đọc được cũng ra trang login) |
| gcalls.co/wp-admin | 302 → `wp-login.php?reauth=1` (CLI + Chrome) |
| 1Panel | chưa kiểm tra (không có phiên CLI) |

Không nhập credentials. Không ghi lên site nào.

## D1 — Demo

| Mục | Trạng thái |
|---|---|
| Homepage 8 nhóm / 11 nhóm nội dung | Code xong ở `f71f55b` (group map khớp đúng 8 khối yêu cầu; R1 gates pass, xem `docs/content-studio/HOMEPAGE-CONSOLIDATION.md`) |
| Gói deploy | **React Shell 0.4.1** @ `05f9d29` — `wordpress/dist/gcalls-react-shell-0.4.1-05f9d29.zip`, 731 756 bytes, sha256 `74bf63182dfbd3045316cc9c3289bb0b1deabb91cc172334f275d842f12ace99`, unzip -t OK, verify-shell 38 route OK. Chỉ khác 0.4.0 + f71f55b ở chuỗi version. |
| Demo live hôm nay | Vẫn Shell 0.4.0 (`main-DrjUiHtm.js`), homepage cũ 13 khối, không có anchor nhóm mới → **cần upload 0.4.1 (cần đăng nhập)** |
| Rollback Shell | `gcalls-react-shell-0.4.0-271e305.zip` (sha `05eafb66…`) |
| Audit live, chỉ đọc, 38 route × 1440/768/390 | 114/114 HTTP 200, React mount 114/114, overflow 0, ảnh hỏng 0, section trống 0, request lỗi cùng host 0, ảnh hotlink ngoài host 0, 100 link nội bộ, link hỏng 0 |
| Console | 1 lỗi 404 trên `/` desktop trong lượt quét; chạy lại 3 lần không tái hiện (nhiễu bên ngoài) |
| Branding "Asher" / host demo trong text, alt, title | 0 |
| "Dữ liệu test" | Chỉ có số đã che `090x xxx 00n`, "Công ty Demo A", "1900 1234" bên trong mockup sản phẩm (`/`, `/gcalls-plus-webphone/`, `/tong-dai-tich-hop-crm/`, `/tich-hop/hubspot/`, `/tich-hop/salesforce/`). Đây là mockup trung thực đã che PII, cố ý giữ. Owner xác nhận khi nghiệm thu. |
| robots / canonical | `noindex, nofollow` 114/114 (đúng cho demo); canonical đã là `https://gcalls.co/…` 114/114 |
| Content Studio, 78/78 media, 7/7 composite | PASS lúc P2 (2026-10-24); chưa đọc lại được (cần admin) |
| Form `/lien-he/` | Chưa sửa: INFRA_ONESHIELD_BLOCKED (edge cache cả trang). Sau cutover form chạy trên host gcalls.co; phải kiểm tra lại cache ở đó |
| Tài khoản test, draft test, fixture asset | Chưa kiểm tra (cần admin) |

## D2 — Production data decision (DỰ THẢO, chờ owner xác nhận)

| Dữ liệu gcalls.co | Đề xuất | Ghi chú |
|---|---|---|
| 191 bài publish | 163 → **A** (đã có trên demo dạng draft, cùng slug; cần publish); 7 → đã có trên demo; 20 → **C** (đã duyệt 410); 1 bài tiếng Anh → owner quyết định | URL map: `url-map-2026-10-30.tsv` |
| 70 draft + 2 private | **C** | Chỉ giữ trong backup |
| 61 trang | 5 → **A** (tạo trang: chính sách bảo mật, điều khoản, `/privacy-policy/`, `/terms-of-service/`, trang cảm ơn); 43 URL → **B** + 301; 21 → chờ owner (MANUAL_REVIEW) | |
| 2.450 media | **B**, toàn bộ có trong backup **C**. Riêng 144 ảnh đại diện legacy (22,8 MiB) chỉ cần nếu schema/og vẫn trỏ về gcalls.co | Ảnh trong bài: 442 URL đã có trong thư viện demo (GCALLS-050) |
| Users | **B** — users demo thay toàn bộ. Owner chọn admin dùng sau import; tác giả bài cũ có cần tạo lại không? | |
| Yoast | **B** → Rank Math trên demo. Meta Yoast chỉ ở **C**, trừ khi owner muốn chuyển title/description của 163 bài sang | |
| CF7, HubSpot (leadin), ar-contactus | **B** bằng form Gcalls Core; owner xác nhận lead hiện đi đâu (HubSpot portal?) để nối form mới tới đó → **A** cấu hình | |
| FluentSMTP | **A** về cấu hình (tài khoản SMTP), nhập lại trên site mới sau import; không chép secret qua repo | |
| GTM-MCGXVX7, GA4 G-6BE69TFJJZ | **A**: thêm vào demo, chỉ bật sau cutover (để không ghi traffic demo) | UA-133186917-1 đã ngừng → bỏ |
| Redirect (HighwayPro, `_wp_old_slug`) | **B** bằng `gcalls_redirect_map` (43 rule 301 + 20 rule 410 trong URL map); đọc danh sách HighwayPro cần admin | |
| Cron | **B**; danh sách cron production đọc từ admin để biết có job nghiệp vụ nào không | |
| 4 category spam rỗng | **C**, không đưa sang | Kiểm tra bảo mật khi backup (D3) |

URL map (268 URL): KEEP_200 173 (10 đang 200 + 163 cần publish draft), REDIRECT_301 43 (23 đích, đều 200, không có rule nào về homepage dạng catch-all; riêng `/trang-chu/` → `/`), KEEP_410 20, CREATE_PAGE 5, REMOVE_FROM_PLAN 6, MANUAL_REVIEW 21.

Media map (`media-map-2026-10-30.tsv`, 776 URL): đã có trong thư viện demo 442; ảnh đại diện legacy còn sống trên gcalls.co 144; host chết 178 (cdn.cdn.gcalls.co không resolve, không khôi phục được); PII_REVIEW 9; trùng lặp 3. Nhập ảnh trong bài: 0 byte.

Rủi ro media cần đóng trước export:
1. Các bài 388–396: chưa xác nhận đã rewrite URL trong nội dung (43 tham chiếu vẫn có thể trỏ về gcalls.co → hỏng sau cutover). Cần đọc `content.raw` bằng admin.
2. Bài 287 vẫn link `gcalls.co/…/SMS1-2-1.png` (bị giữ lại vì PII) → gỡ hoặc thay.
3. 57 bài sẽ không còn ảnh trong nội dung; bài 398 không có ảnh nào.

## D3 — Production backup: chưa làm (cần đăng nhập gcalls.co + hosting). ROLLBACK_READY = NO.

## D4 — Prepare demo: chưa làm (cần admin demo). Việc cụ thể:
publish 163 draft sau khi review; tạo 5 trang; thêm 43 rule 301 vào `gcalls_redirect_map`; xử lý 21 câu hỏi MANUAL_REVIEW; thêm GTM/GA4 (tắt tới cutover); đích lead + SMTP; rà users/draft test; kiểm tra bài 287/388–396/398; chuẩn bị checklist gỡ noindex 4 lớp (Reading setting, cờ Gcalls Core, `.htaccess` X-Robots-Tag, `robots.txt` — 2 lớp sau nằm ở docroot, ai1wm không chuyển).

## D5 — Package: chưa làm. DEMO_EXPORT_READY = NO.
