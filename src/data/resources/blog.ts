/**
 * Approved content for /blog/ — Checkpoint WEB-RES-001.
 *
 * This is an editorial FOUNDATION, not a blog index. This repository holds no
 * approved article, so the page publishes what genuinely exists — the editorial
 * scope, the six categories, and routing into the pages that are finished — and
 * states plainly that no article has been published yet.
 *
 * NOT PERMITTED HERE, EVER, UNTIL A REAL ARTICLE EXISTS:
 * article titles, authors, publication dates, reading times, view counts,
 * thumbnails, "coming soon" cards that look like articles, and `Article` or
 * `BlogPosting` structured data. `category.topics` are SUBJECTS the category
 * covers, deliberately phrased so none of them can be mistaken for a headline.
 *
 * See the fabrication and claim guards in `./types.ts`.
 */

import { ROUTES } from '@/config/navigation'
import type { ResourcePageBase } from './types'

export const BLOG: ResourcePageBase = {
  id: 'blog',
  route: ROUTES.blog,
  breadcrumbLabel: 'Blog',
  lead: {
    intent: 'consultation',
    source: 'consultation',
    solution: 'Tư vấn vận hành',
  },

  /*
   * `/blog/` renders `BlogHero`, not `ResourceHeroSection`, so these strings are
   * no longer on screen. They are kept in sync with what IS on screen rather
   * than left stale, because they still feed the page's metadata and because a
   * data file that contradicts the page it describes is a trap for the next
   * person reading it.
   *
   * The previous copy described the editorial process — four subject groups,
   * "written for operators, not for people searching keywords" — and a note
   * explaining that articles are read from the content system. Both read as an
   * internal brief on a page meant for customers, and neither survives here or
   * in the bundle. There is deliberately no `microcopy`.
   */
  hero: {
    eyebrow: 'BLOG GCALLS',
    h1: 'Góc nhìn giúp doanh nghiệp nâng tầm trải nghiệm khách hàng',
    description:
      'Cập nhật xu hướng, kinh nghiệm và hướng dẫn thực tiễn về tổng đài, chăm sóc khách hàng, CRM, AI và tự động hóa.',
    primaryCta: { label: 'Đăng ký tư vấn' },
  },

  /*
   * No `purpose` and no `categories`.
   *
   * They rendered "MỤC ĐÍCH VÀ ĐỐI TƯỢNG" — the blog's intended readers, as
   * personas — and "Phạm vi biên tập", the editorial category list. Both
   * describe how the publication is commissioned, on a page whose visitors came
   * to read articles. Deleting the DATA, not just the render, is deliberate:
   * fields kept "just in case" still ship in the bundle and leave this file
   * describing a page that no longer exists.
   *
   * Nothing replaces them. The hub filter in the archive toolbar already lets a
   * reader browse by topic, so a "Chủ đề nổi bật" section would be the same
   * control twice, added only to fill the gap they left.
   */

  routing: {
    eyebrow: 'BẮT ĐẦU TỪ BÀI TOÁN',
    h2: 'Bắt đầu từ vấn đề vận hành đang gặp',
    description:
      'Nếu bạn tới đây để tìm câu trả lời cho một tình huống cụ thể, đây là trang đã hoàn thiện đang trình bày đúng vấn đề đó.',
    items: [
      {
        title: 'Đội ngũ gọi ra bằng máy cá nhân, quản lý không nắm được hoạt động',
        detail:
          'Cuộc gọi, danh bạ và ghi chú nằm rải rác trên thiết bị của từng người, nên không có bức tranh chung về hoạt động liên hệ khách hàng.',
        path: ROUTES.gcallsPlus,
        cta: 'Xem Gcalls Plus Webphone',
      },
      {
        title: 'Cuộc gọi và dữ liệu khách hàng nằm ở hai hệ thống khác nhau',
        detail:
          'Nhân viên phải tra cứu thủ công trước mỗi cuộc gọi và nhập lại thông tin sau đó, khiến lịch sử liên hệ không đầy đủ.',
        path: ROUTES.crmIntegration,
        cta: 'Xem tổng đài tích hợp CRM',
      },
      {
        title: 'Yêu cầu khách hàng đến từ nhiều kênh và dễ bị bỏ sót',
        detail:
          'Hotline, Zalo, Facebook và email được xử lý bằng các công cụ riêng, nên không ai nắm được toàn bộ lịch sử của một khách hàng.',
        path: ROUTES.gcallsCx,
        cta: 'Xem Gcalls CX',
      },
      {
        title: 'Cần liên hệ khách hàng ở thị trường nước ngoài',
        detail:
          'Doanh nghiệp cần đầu số và cách tổ chức liên lạc phù hợp với từng quốc gia, kèm yêu cầu hồ sơ khác nhau theo quy định sở tại.',
        path: ROUTES.internationalCalling,
        cta: 'Xem tổng đài quốc tế',
      },
      {
        title: 'Không đủ nhân lực nghe lại và đánh giá chất lượng cuộc gọi',
        detail:
          'Việc chấm điểm hội thoại phụ thuộc vào số giờ nghe thủ công, nên chỉ một phần nhỏ cuộc gọi được kiểm tra.',
        path: ROUTES.qcCenter,
        cta: 'Xem QA QC Center',
      },
      {
        title: 'Bài toán mang đặc thù của một ngành cụ thể',
        detail:
          'Cách vận hành khác nhau đáng kể giữa giáo dục, tài chính, bảo hiểm, bất động sản, thương mại điện tử và dịch vụ thuê ngoài.',
        path: ROUTES.industries,
        cta: 'Xem giải pháp theo ngành',
      },
    ],
  },

  faq: [
    {
      q: 'Bài viết trên trang này lấy từ đâu?',
      a: 'Danh sách luôn hiển thị bài mới nhất, kèm ngày đăng và chủ đề. Bài vừa được đăng sẽ xuất hiện ngay trên trang này.',
    },
    {
      q: 'Có thể lọc bài viết theo chủ đề không?',
      a: 'Có. Phần đầu trang liệt kê các chủ đề đang có bài, kèm số lượng bài của từng chủ đề. Chọn một chủ đề để chỉ xem bài thuộc nhóm đó, hoặc chọn "Tất cả" để quay lại danh sách đầy đủ.',
      link: { label: 'Xem Guides', path: ROUTES.guides },
    },
    {
      q: 'Blog có nhận bài viết hoặc chủ đề đề xuất không?',
      a: 'Có. Bạn có thể gửi chủ đề hoặc câu hỏi vận hành qua trang liên hệ. Câu hỏi được nhiều doanh nghiệp cùng quan tâm sẽ được ưu tiên trong kế hoạch biên tập.',
      link: { label: 'Gửi câu hỏi cho Gcalls', path: ROUTES.contact },
    },
    {
      q: 'Nội dung blog có thay thế được bước tư vấn triển khai không?',
      a: 'Không. Blog giúp người đọc hiểu vấn đề và biết cần đánh giá những gì, nhưng phạm vi triển khai thực tế phụ thuộc vào hệ thống hiện có, quy mô đội ngũ và quy định áp dụng cho từng doanh nghiệp, nên vẫn cần một bước khảo sát riêng.',
    },
  ],

  finalCta: {
    eyebrow: 'BLOG',
    h2: 'Biến mỗi cuộc trò chuyện thành một trải nghiệm tốt hơn',
    description:
      'Khám phá cách Gcalls hỗ trợ doanh nghiệp kết nối, chăm sóc khách hàng và theo dõi hiệu quả tương tác trên một hệ thống.',
    primaryCta: { label: 'Đăng ký tư vấn', path: ROUTES.contact },
  },
}
