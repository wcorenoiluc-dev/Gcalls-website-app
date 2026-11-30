# BẢN NHÁP — Chính sách bảo mật `/chinh-sach-bao-mat/` (form tư vấn, bản chỉ lưu)

> **TRẠNG THÁI: NHÁP, CHƯA DUYỆT, KHÔNG CÔNG BỐ.** Soạn ngày 2026-11-30 theo đúng những gì
> Gcalls CRM 0.1.1 (storage-only) + React Shell 0.4.10 thực sự làm. Thay thế bản nháp 2026-11-04
> (bản đó mô tả HubSpot/Gmail, sai với bản này).
> Chưa nhận được nội dung "gửi kèm" của chủ site; nếu có văn bản chính thức thì văn bản đó thay
> bản này, nhưng phải khớp các sự kiện kỹ thuật ở mục 2–5.
> Mọi `[CHỦ SITE …]` / `[PHÁP LÝ …]` còn trống ⇒ trang giữ ở **Bản nháp** và form **TẮT**.

---

## Chính sách bảo mật

**Cập nhật lần cuối:** [CHỦ SITE ĐIỀN — ngày công bố]

### 1. Đơn vị chịu trách nhiệm

- Tên pháp nhân: **[CHỦ SITE ĐIỀN]**
- Mã số doanh nghiệp: **[CHỦ SITE ĐIỀN]**
- Địa chỉ trụ sở: **[CHỦ SITE ĐIỀN]**
- Email tiếp nhận yêu cầu về dữ liệu cá nhân: **[CHỦ SITE XÁC NHẬN]**
- Hotline: 028 7302 5469

### 2. Dữ liệu thu thập qua form «Đăng ký tư vấn» tại /lien-he/

| Dữ liệu | Bắt buộc |
|---|---|
| Họ và tên | Có |
| Email | Có |
| Số điện thoại | Có |
| Sản phẩm/giải pháp quan tâm | Có |
| Tên doanh nghiệp, Chức vụ, Nhu cầu cần tư vấn | Không |
| Xác nhận đồng ý với chính sách này | Có |

Hệ thống tự ghi thêm: thời điểm gửi và thời điểm đồng ý; địa chỉ và tiêu đề trang gửi form;
trang giới thiệu bên ngoài (nếu có, không kèm tham số); tham số chiến dịch `utm_*`, `gclid`,
`fbclid` **chỉ khi chúng có sẵn trên đường link bạn mở**; loại thiết bị (máy tính/di động/máy
tính bảng). Hệ thống **không lưu địa chỉ IP**; để chống gửi tự động, chỉ giữ một mã băm một
chiều của IP trong khoảng 20 phút rồi xóa. Form không đặt cookie theo dõi.

### 3. Mục đích

Duy nhất để liên hệ tư vấn về sản phẩm/giải pháp bạn chọn. Mỗi lần bạn gửi form được lưu thành
một yêu cầu riêng; các yêu cầu lặp lại được đánh dấu để tránh liên hệ trùng, không bị gộp hay xóa.

### 4. Nơi lưu trữ và ai được xem

- Dữ liệu được lưu trong cơ sở dữ liệu WordPress của website gcalls.co, trên máy chủ do
  **iNET Media (Hà Nội, Việt Nam)** cung cấp. [CHỦ SITE XÁC NHẬN tên nhà cung cấp/hợp đồng hosting]
- Chỉ tài khoản quản trị được cấp quyền CRM mới xem được. Người xử lý: **[CHỦ SITE XÁC NHẬN —
  bộ phận/người liên hệ tư vấn, xử lý thủ công]**.
- Trong giai đoạn này dữ liệu **không** được gửi sang HubSpot, Lark, email hay bên thứ ba nào.
  Nếu sau này thay đổi, chính sách này sẽ được cập nhật trước.

### 5. Thời hạn lưu

**[CHỦ SITE XÁC NHẬN — ví dụ: N tháng kể từ ngày gửi]**. Hiện việc xóa được thực hiện thủ công
theo yêu cầu hoặc khi hết thời hạn này.

### 6. Quyền của bạn

Bạn có thể yêu cầu xem, sửa, xóa dữ liệu hoặc rút lại đồng ý bằng cách gửi email tới địa chỉ ở
mục 1 hoặc gọi hotline, kèm họ tên và email/số điện thoại đã dùng (và mã `GC-…` nếu có). Chúng
tôi phản hồi trong **[CHỦ SITE/PHÁP LÝ ĐIỀN — số ngày]**.

### 7. Căn cứ pháp lý

[PHÁP LÝ ĐIỀN — văn bản pháp luật về bảo vệ dữ liệu cá nhân áp dụng.]

---

## Sự kiện kỹ thuật đã kiểm chứng (cho người duyệt, không đăng)

- Hosting: `gcalls.co` → 202.92.5.49 = `turboweb-102303.000nethost.com`; dải IP thuộc iNET Media
  Company Limited, 247 Cầu Giấy, Hà Nội (whois, 2026-11-30). `www` qua Cloudflare chỉ để 301.
- Trường/ghi tự động: `class-leads.php` `Leads::parse()` + `attribution()`; Shell
  `buildAttribution()` (không còn lưu first-touch vào localStorage vì dialog không mount).
- Rate-limit: HMAC IP, bucket 10 phút, hết hạn 20 phút, xóa inline.
- Không gửi ra ngoài: `GCALLS_CRM_STORAGE_ONLY`; nghiệm thu 54/54 (0 HTTP, 0 mail từ CRM).
