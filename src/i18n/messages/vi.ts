/**
 * Vietnamese UI strings — the source catalogue. Every key here is the contract
 * the other five catalogues translate; a key missing from a translation falls
 * back to this text (never to a machine translation).
 *
 * Product names, legal text, claims and figures are deliberately NOT keys
 * here: they live in owner-approved content, not in UI chrome.
 */
export const vi = {
  // Floating contact (Shell 0.4.3)
  'contact.call.label': 'Gọi Gcalls',
  'contact.call.short': 'Gọi ngay',
  'contact.call.aria': 'Gọi hotline Gcalls 028 7302 5469',
  'contact.messenger.label': 'Nhắn Messenger',
  'contact.messenger.short': 'Messenger',
  'contact.messenger.aria': 'Nhắn tin cho Gcalls qua Messenger (mở tab mới)',
  'contact.group.aria': 'Liên hệ nhanh với Gcalls',
  'contact.collapse': 'Thu gọn nút liên hệ',
  'contact.expand': 'Mở nút liên hệ',

  // Language switcher (Shell i18n foundation)
  'lang.switcher.aria': 'Chọn ngôn ngữ',
  'lang.current': 'Ngôn ngữ hiện tại',
  'lang.pending': 'Đang cập nhật',
  'lang.menu.fallback': 'Mở menu',

  // Chrome
  'a11y.skipToContent': 'Bỏ qua để tới nội dung chính',

  // Lead form (next lane — keys reserved so translation can start in parallel)
  'form.name': 'Họ và tên',
  'form.company': 'Tên công ty',
  'form.phone': 'Số điện thoại',
  'form.interest': 'Sản phẩm quan tâm',
  'form.consent': 'Tôi đồng ý với Chính sách bảo mật',
  'form.privacyLink': 'Chính sách bảo mật',
  'form.submit': 'Gửi yêu cầu tư vấn',
  'form.sending': 'Đang gửi…',
  'form.success': 'Cảm ơn bạn. Gcalls sẽ liên hệ lại sớm.',
  'form.error.required': 'Vui lòng điền trường này.',
  'form.error.phone': 'Số điện thoại chưa đúng định dạng.',
  'form.error.consent': 'Vui lòng đồng ý với Chính sách bảo mật.',
  'form.error.generic': 'Chưa gửi được. Vui lòng thử lại hoặc gọi hotline.',
  'form.error.rateLimited': 'Bạn đã gửi quá nhiều lần. Vui lòng thử lại sau ít phút.',
} as const

export type MessageKey = keyof typeof vi
