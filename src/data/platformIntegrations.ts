/**
 * Legacy platform integration pages — `/tich-hop/<slug>/` (restored 2026-12-09).
 *
 * The 2022 site had one page per integration. At the 2026-11-02 cutover these
 * fifteen were folded into the CRM / Helpdesk / POS hubs (or left as 404),
 * pending owner confirmation that each integration is still offered. On
 * 2026-12-09 the owner decided every one gets its own page again.
 *
 * SOURCE. The vendor intro and the capability ideas come from the legacy
 * pages (static archive `gcalls-tich-hop-<slug>/index.html`). They are NOT
 * verbatim, by owner decision ("giữ ý, viết an toàn"):
 *
 *  - Third-party marketing is dropped: "nổi tiếng nhất thế giới", customer
 *    counts, G2 rankings, the vendor's own security certifications, and
 *    "Gcalls là đơn vị cung cấp/tư vấn <vendor>" partner wording.
 *  - No figure survives ("tiết kiệm 90% thời gian" is gone).
 *  - Capabilities the current site has not re-verified per platform — SMS,
 *    customer context on incoming calls, recording links, two-way sync — are
 *    stated as "có thể … theo phạm vi xác nhận khi khảo sát", never as a
 *    guaranteed feature. The word "popup" is not used (see the Zoho/Salesforce
 *    gates in src/config/sitemap.ts).
 *
 * Editors can override every section except the FAQ through Content Studio
 * (src/content/sections/platformIntegrations.ts); the FAQ stays here because it
 * also feeds the FAQPage JSON-LD.
 */
import { ROUTES } from '@/config/navigation'
import type { LeadSource } from '@/lib/leads/types'

export type PlatformCategory = 'crm' | 'helpdesk' | 'pos' | 'sms' | 'reporting'

export type PlatformRouteKey =
  | 'bitrix24'
  | 'freshsales'
  | 'getfly'
  | 'odoo'
  | 'pipedrive'
  | 'jira'
  | 'kustomer'
  | 'servicenow'
  | 'nhanhVn'
  | 'pancakePos'
  | 'sapoPos'
  | 'taoQuan'
  | 'infobip'
  | 'vietguys'
  | 'googleDataStudio'

export interface PlatformIntegration {
  key: PlatformRouteKey
  /** Anchor/id prefix, also the last path segment. */
  slug: string
  name: string
  category: PlatformCategory
  /** The 2022 URL; it 301s here. */
  legacyPath: string
  /** What the platform calls the record Gcalls attaches calls to. */
  recordLabel: string
  /** Context fields the legacy page listed, as labels only. */
  contextFields: readonly string[]
  /** Neutral one-paragraph description of the platform itself. */
  about: string
  capabilities: readonly { title: string; detail: string }[]
}

interface CategoryContent {
  label: string
  eyebrow: string
  hubPath: string
  hubLabel: string
  leadSource: LeadSource
  solution: string
  workflow: readonly { n: string; label: string; detail: string }[]
  benefits: readonly string[]
  setup: readonly { n: string; title: string; detail: string }[]
}

const SURVEY = 'theo phạm vi được xác nhận khi khảo sát hệ thống'

export const PLATFORM_CATEGORIES: Record<PlatformCategory, CategoryContent> = {
  crm: {
    label: 'CRM',
    eyebrow: 'Tích hợp CRM',
    hubPath: ROUTES.crmIntegration,
    hubLabel: 'Tổng đài tích hợp CRM',
    leadSource: 'crm_integration',
    solution: 'Tích hợp CRM',
    workflow: [
      { n: '01', label: 'Gọi từ bản ghi', detail: 'Nhân viên bấm số điện thoại trên bản ghi khách hàng để gọi qua Gcalls.' },
      { n: '02', label: 'Nhận biết người gọi', detail: 'Khi có cuộc gọi đến, Gcalls đối chiếu số với dữ liệu CRM theo cấu hình.' },
      { n: '03', label: 'Ghi nhận tương tác', detail: 'Thông tin cuộc gọi có thể được ghi lại vào lịch sử khách hàng theo phạm vi tích hợp.' },
      { n: '04', label: 'Theo dõi trên Gcalls', detail: 'Quản lý xem và lọc lịch sử cuộc gọi của đội ngũ trên Gcalls.' },
    ],
    benefits: [
      'Giảm thao tác chuyển qua lại giữa CRM và điện thoại.',
      'Nhân viên có thêm ngữ cảnh khách hàng trước và trong cuộc gọi.',
      'Lịch sử tương tác tập trung hơn, hỗ trợ bàn giao giữa các nhân viên.',
      'Quản lý có dữ liệu cuộc gọi để theo dõi hoạt động của đội Sales.',
    ],
    setup: [
      { n: '01', title: 'Khảo sát hệ thống', detail: 'Gcalls xem phiên bản, quyền truy cập và quy trình CRM doanh nghiệp đang dùng.' },
      { n: '02', title: 'Xác nhận phạm vi', detail: 'Hai bên chốt các điểm tích hợp: gọi từ CRM, nhận biết khách hàng, ghi nhận lịch sử.' },
      { n: '03', title: 'Cấu hình và kiểm thử', detail: 'Kết nối tài khoản, phân quyền nhân viên và kiểm thử trên dữ liệu mẫu.' },
      { n: '04', title: 'Vận hành', detail: 'Đội ngũ bắt đầu sử dụng; Gcalls hỗ trợ điều chỉnh theo phản hồi thực tế.' },
    ],
  },
  helpdesk: {
    label: 'Helpdesk',
    eyebrow: 'Tích hợp Helpdesk',
    hubPath: ROUTES.helpdeskIntegration,
    hubLabel: 'Tổng đài tích hợp Helpdesk',
    leadSource: 'helpdesk_integration',
    solution: 'Tích hợp Helpdesk',
    workflow: [
      { n: '01', label: 'Gọi từ yêu cầu', detail: 'Nhân viên hỗ trợ gọi cho khách hàng ngay từ yêu cầu hoặc ticket đang xử lý.' },
      { n: '02', label: 'Nhận biết người gọi', detail: 'Cuộc gọi đến được đối chiếu với dữ liệu khách hàng theo cấu hình.' },
      { n: '03', label: 'Gắn với ticket', detail: 'Thông tin cuộc gọi có thể được gắn với yêu cầu hỗ trợ theo phạm vi tích hợp.' },
      { n: '04', label: 'Theo dõi trên Gcalls', detail: 'Trưởng nhóm xem và lọc cuộc gọi của đội hỗ trợ trên Gcalls.' },
    ],
    benefits: [
      'Đội hỗ trợ xử lý cuộc gọi trong cùng quy trình với ticket.',
      'Giảm việc hỏi lại thông tin khách hàng đã có trong hệ thống.',
      'Lịch sử hỗ trợ qua điện thoại dễ tra cứu hơn.',
      'Trưởng nhóm có dữ liệu cuộc gọi để theo dõi chất lượng phục vụ.',
    ],
    setup: [
      { n: '01', title: 'Khảo sát quy trình hỗ trợ', detail: 'Gcalls xem cách đội ngũ đang tiếp nhận và xử lý yêu cầu trên hệ thống.' },
      { n: '02', title: 'Xác nhận phạm vi', detail: 'Chốt các điểm tích hợp: gọi từ ticket, nhận biết khách hàng, gắn lịch sử cuộc gọi.' },
      { n: '03', title: 'Cấu hình và kiểm thử', detail: 'Kết nối tài khoản, phân quyền và kiểm thử trên yêu cầu mẫu.' },
      { n: '04', title: 'Vận hành', detail: 'Đội hỗ trợ bắt đầu sử dụng; Gcalls hỗ trợ điều chỉnh theo phản hồi thực tế.' },
    ],
  },
  pos: {
    label: 'POS',
    eyebrow: 'Tích hợp POS',
    hubPath: ROUTES.posIntegration,
    hubLabel: 'Tổng đài tích hợp POS',
    leadSource: 'pos_integration',
    solution: 'Tích hợp POS',
    workflow: [
      { n: '01', label: 'Gọi từ đơn hàng', detail: 'Nhân viên gọi cho khách từ trang khách hàng, đơn hàng hoặc giao hàng.' },
      { n: '02', label: 'Nhận biết khách mua', detail: 'Cuộc gọi đến được đối chiếu với dữ liệu khách hàng và đơn hàng theo cấu hình.' },
      { n: '03', label: 'Tra cứu lịch sử mua', detail: 'Nhân viên mở thông tin mua hàng liên quan trong khi trao đổi.' },
      { n: '04', label: 'Theo dõi trên Gcalls', detail: 'Chủ cửa hàng xem và lọc cuộc gọi của nhân viên trên Gcalls.' },
    ],
    benefits: [
      'Nhân viên bán hàng gọi và trả lời khách trong cùng màn hình quản lý bán hàng.',
      'Ít phải hỏi lại khách về đơn đã mua.',
      'Hỗ trợ chăm sóc sau bán và xử lý giao hàng qua điện thoại.',
      'Chủ cửa hàng có dữ liệu cuộc gọi để theo dõi hoạt động của nhân viên.',
    ],
    setup: [
      { n: '01', title: 'Khảo sát hệ thống bán hàng', detail: 'Gcalls xem tài khoản, chi nhánh và quy trình bán hàng doanh nghiệp đang dùng.' },
      { n: '02', title: 'Xác nhận phạm vi', detail: 'Chốt các điểm tích hợp: gọi từ đơn hàng, nhận biết khách, tra cứu lịch sử mua.' },
      { n: '03', title: 'Cấu hình và kiểm thử', detail: 'Kết nối tài khoản, phân quyền nhân viên và kiểm thử trên đơn mẫu.' },
      { n: '04', title: 'Vận hành', detail: 'Cửa hàng bắt đầu sử dụng; Gcalls hỗ trợ điều chỉnh theo phản hồi thực tế.' },
    ],
  },
  sms: {
    label: 'SMS',
    eyebrow: 'Tích hợp SMS',
    hubPath: ROUTES.integrations,
    hubLabel: 'Tất cả tích hợp',
    leadSource: 'other',
    solution: 'Tích hợp SMS',
    workflow: [
      { n: '01', label: 'Chọn khách hàng', detail: 'Từ danh bạ hoặc sau một cuộc gọi trên Gcalls, chọn người nhận.' },
      { n: '02', label: 'Chọn mẫu tin', detail: 'Dùng mẫu tin nhắn đã soạn sẵn, có thể cá nhân hoá theo tên khách hàng.' },
      { n: '03', label: 'Gửi qua nhà cung cấp SMS', detail: 'Tin nhắn được gửi qua tài khoản SMS của doanh nghiệp theo cấu hình.' },
      { n: '04', label: 'Lưu lịch sử', detail: 'Thông tin tin nhắn có thể được lưu vào ghi chú liên hệ trên Gcalls.' },
    ],
    benefits: [
      'Gọi và nhắn tin cho khách hàng trên cùng một giao diện.',
      'Dùng mẫu tin nhắn soạn sẵn cho các tình huống lặp lại.',
      'Lịch sử gọi và nhắn tin của một khách hàng nằm ở cùng một nơi.',
      'Có thể gửi theo nhóm cho các chiến dịch chăm sóc khách hàng.',
    ],
    setup: [
      { n: '01', title: 'Kiểm tra tài khoản SMS', detail: 'Doanh nghiệp cần tài khoản và brandname đã đăng ký với nhà cung cấp SMS.' },
      { n: '02', title: 'Xác nhận phạm vi', detail: 'Chốt cách gửi: gửi lẻ, gửi theo nhóm, mẫu tin và nơi lưu lịch sử.' },
      { n: '03', title: 'Cấu hình và kiểm thử', detail: 'Kết nối tài khoản SMS với Gcalls và gửi thử tới số nội bộ.' },
      { n: '04', title: 'Vận hành', detail: 'Đội ngũ bắt đầu sử dụng; Gcalls hỗ trợ điều chỉnh theo phản hồi thực tế.' },
    ],
  },
  reporting: {
    label: 'Báo cáo',
    eyebrow: 'Tích hợp báo cáo',
    hubPath: ROUTES.integrations,
    hubLabel: 'Tất cả tích hợp',
    leadSource: 'other',
    solution: 'Tích hợp báo cáo',
    workflow: [
      { n: '01', label: 'Kết nối nguồn dữ liệu', detail: 'Dữ liệu cuộc gọi từ Gcalls được đưa vào công cụ báo cáo theo cấu hình.' },
      { n: '02', label: 'Chọn mẫu báo cáo', detail: 'Bắt đầu từ mẫu bảng biểu về lịch sử và trạng thái cuộc gọi.' },
      { n: '03', label: 'Tuỳ chỉnh', detail: 'Thêm chỉ số, bộ lọc, màu sắc và logo theo nhu cầu của doanh nghiệp.' },
      { n: '04', label: 'Chia sẻ', detail: 'Chia sẻ báo cáo cho người liên quan, kể cả người không dùng Gcalls.' },
    ],
    benefits: [
      'Tự thiết kế báo cáo tổng đài theo chỉ số của doanh nghiệp.',
      'Kết hợp dữ liệu cuộc gọi với các nguồn dữ liệu khác trong cùng báo cáo.',
      'Chia sẻ báo cáo mà không cần cấp tài khoản Gcalls.',
      'Báo cáo mang nhận diện thương hiệu của doanh nghiệp.',
    ],
    setup: [
      { n: '01', title: 'Xác định nhu cầu báo cáo', detail: 'Chốt các chỉ số và người xem báo cáo.' },
      { n: '02', title: 'Kết nối dữ liệu', detail: 'Gcalls hướng dẫn kết nối dữ liệu cuộc gọi với tài khoản báo cáo của doanh nghiệp.' },
      { n: '03', title: 'Dựng báo cáo', detail: 'Bắt đầu từ mẫu và điều chỉnh theo nhu cầu.' },
      { n: '04', title: 'Chia sẻ và theo dõi', detail: 'Phân quyền xem và cập nhật báo cáo theo chu kỳ.' },
    ],
  },
}

const callFromRecord = (name: string, where: string) => ({
  title: `Gọi ngay trên giao diện ${name}`,
  detail: `Nhân viên có thể bấm vào số điện thoại trên ${where} để gọi qua Gcalls, không cần chuyển sang thiết bị khác. Cuộc gọi đến có thể được trả lời ngay trên máy tính.`,
})
const recognize = (name: string, fields: string) => ({
  title: 'Nhận biết khách hàng khi có cuộc gọi đến',
  detail: `Khi khách hàng gọi đến, Gcalls có thể hiển thị thông tin liên quan từ ${name} — ví dụ ${fields} — và mở nhanh bản ghi chi tiết, ${SURVEY}.`,
})
const smsFrom = (name: string) => ({
  title: `SMS brandname từ ${name} (theo cấu hình)`,
  detail: `Khi doanh nghiệp có tài khoản SMS brandname với đối tác SMS của Gcalls, nhân viên có thể gửi tin chăm sóc khách hàng bằng mẫu soạn sẵn ngay cạnh số điện thoại, ${SURVEY}.`,
})
const manage = (name: string) => ({
  title: 'Quản lý cuộc gọi trên Gcalls',
  detail: `Cuộc gọi thực hiện qua ${name} được ghi nhận trên Gcalls. Quản lý có thể lọc theo nhân viên, khách hàng, thời gian, trạng thái và thời lượng để theo dõi hoạt động của đội ngũ.`,
})
const logBack = (name: string, where: string) => ({
  title: `Lưu lịch sử cuộc gọi lên ${name}`,
  detail: `Sau mỗi cuộc gọi, thông tin như thời gian, trạng thái và nhân viên phụ trách có thể được lưu vào ${where}, ${SURVEY}.`,
})

export const PLATFORM_INTEGRATIONS: readonly PlatformIntegration[] = [
  {
    key: 'bitrix24', slug: 'bitrix24', name: 'Bitrix24', category: 'crm',
    legacyPath: '/gcalls-tich-hop-bitrix24/', recordLabel: 'CRM',
    contextFields: ['Họ tên', 'Địa chỉ', 'Yêu cầu đã tạo', 'Ghi chú gần nhất', 'Nhân viên phụ trách'],
    about: 'Bitrix24 là nền tảng quản lý doanh nghiệp gồm truyền thông nội bộ, quản lý công việc và CRM, có thể tuỳ biến theo quy trình của từng doanh nghiệp.',
    capabilities: [
      callFromRecord('Bitrix24', 'bản ghi CRM'),
      smsFrom('Bitrix24'),
      recognize('Bitrix24', 'họ tên, địa chỉ, yêu cầu đã tạo, ghi chú gần nhất, nhân viên phụ trách'),
      { title: 'Quản lý cuộc gọi, đồng bộ dữ liệu', detail: `Cuộc gọi trên Bitrix24 được ghi nhận trên Gcalls; quản lý có thể lọc theo nhân viên, thời gian, trạng thái, thời lượng và nhãn cuộc gọi. Phạm vi đồng bộ dữ liệu giữa hai hệ thống được xác nhận khi khảo sát.` },
    ],
  },
  {
    key: 'freshsales', slug: 'freshsales', name: 'Freshsales', category: 'crm',
    legacyPath: '/gcalls-tich-hop-freshsales/', recordLabel: 'Contact',
    contextFields: ['Contact', 'Account', 'Lịch sử tương tác'],
    about: 'Freshsales là phần mềm CRM trên nền tảng đám mây, giúp doanh nghiệp quản lý tương tác với khách hàng hiện tại và khách hàng tiềm năng.',
    capabilities: [
      callFromRecord('Freshsales', 'trang Contact'),
      recognize('Freshsales', 'thông tin từ trang Contact và Account'),
      smsFrom('Freshsales'),
      logBack('Freshsales', 'trang chi tiết khách hàng'),
      manage('Freshsales'),
    ],
  },
  {
    key: 'getfly', slug: 'getfly', name: 'Getfly', category: 'crm',
    legacyPath: '/gcalls-tich-hop-getfly/', recordLabel: 'Khách hàng',
    contextFields: ['Thông tin khách hàng', 'Lịch sử tương tác', 'Nhân viên phụ trách'],
    about: 'Getfly là phần mềm CRM của Việt Nam dành cho doanh nghiệp vừa và nhỏ, hỗ trợ quản lý và chăm sóc khách hàng, chuẩn hoá quy trình bán hàng.',
    capabilities: [
      callFromRecord('Getfly', 'trang khách hàng'),
      smsFrom('Getfly'),
      recognize('Getfly', 'thông tin và lịch sử tương tác của khách hàng'),
      logBack('Getfly', 'trang chi tiết khách hàng'),
      manage('Getfly'),
    ],
  },
  {
    key: 'odoo', slug: 'odoo', name: 'Odoo', category: 'crm',
    legacyPath: '/gcalls-tich-hop-odoo/', recordLabel: 'Liên hệ',
    contextFields: ['Họ tên', 'Công ty', 'Cơ hội bán hàng', 'Ghi chú gần nhất'],
    about: 'Odoo là phần mềm quản trị doanh nghiệp (ERP) mã nguồn mở, trước đây có tên OpenERP, gồm nhiều ứng dụng như CRM, bán hàng, kho và kế toán.',
    capabilities: [
      callFromRecord('Odoo', 'bản ghi liên hệ hoặc yêu cầu'),
      smsFrom('Odoo'),
      recognize('Odoo', 'họ tên, công ty, cơ hội bán hàng, ghi chú gần nhất'),
      { title: 'Tự động lưu nhật ký cuộc gọi', detail: `Sau mỗi cuộc gọi, thông tin như thời gian, người phụ trách, trạng thái, loại cuộc gọi và thời lượng có thể được lưu thành một hoạt động trên Odoo, ${SURVEY}.` },
      { title: 'Nút gọi trên website', detail: `Doanh nghiệp có thể đặt nút gọi trên website để khách liên hệ trực tiếp; thông tin cuộc gọi được ghi nhận trên Gcalls và có thể lưu sang Odoo, ${SURVEY}.` },
    ],
  },
  {
    key: 'pipedrive', slug: 'pipedrive', name: 'Pipedrive', category: 'crm',
    legacyPath: '/gcalls-tich-hop-pipedrive/', recordLabel: 'Deal',
    contextFields: ['Họ tên', 'Organization', 'Activity gần nhất', 'Note gần nhất'],
    about: 'Pipedrive là ứng dụng CRM tập trung vào pipeline bán hàng, giúp đội Sales theo dõi tiến độ giao dịch, đặt mục tiêu và quản lý hoạt động với khách hàng.',
    capabilities: [
      callFromRecord('Pipedrive', 'Person hoặc Deal'),
      smsFrom('Pipedrive'),
      recognize('Pipedrive', 'họ tên, Organization, Activity và Note gần nhất'),
      manage('Pipedrive'),
    ],
  },
  {
    key: 'jira', slug: 'jira', name: 'Jira Service Management', category: 'helpdesk',
    legacyPath: '/gcalls-tich-hop-jira/', recordLabel: 'Request',
    contextFields: ['Người yêu cầu', 'Request đang mở', 'Ghi chú gần nhất'],
    about: 'Jira Service Management (trước đây là Jira Service Desk) là nền tảng quản lý dịch vụ của Atlassian, hỗ trợ hàng đợi yêu cầu, SLA và quy trình hỗ trợ theo ITSM.',
    capabilities: [
      callFromRecord('Jira', 'yêu cầu đang xử lý'),
      smsFrom('Jira'),
      recognize('Jira', 'người yêu cầu và các request đang mở'),
      { title: 'Quản lý cuộc gọi hiệu quả', detail: 'Cuộc gọi trên Jira được ghi nhận trên Gcalls; quản lý có thể lọc theo nhân viên, thời gian, trạng thái, thời lượng và nhãn cuộc gọi. Nhân viên có thể xem lại các cuộc gọi nhỡ để gọi lại.' },
    ],
  },
  {
    key: 'kustomer', slug: 'kustomer', name: 'Kustomer', category: 'helpdesk',
    legacyPath: '/gcalls-tich-hop-kustomer/', recordLabel: 'Customer',
    contextFields: ['Customer', 'Conversation gần nhất', 'Ghi chú'],
    about: 'Kustomer là nền tảng dịch vụ khách hàng đa kênh, gom dữ liệu từ nhiều nguồn để đội hỗ trợ làm việc trên một giao diện.',
    capabilities: [
      callFromRecord('Kustomer', 'hồ sơ khách hàng'),
      smsFrom('Kustomer'),
      recognize('Kustomer', 'hồ sơ khách hàng và các cuộc hội thoại gần nhất'),
      { title: 'Quản lý cuộc gọi, đồng bộ dữ liệu', detail: 'Cuộc gọi trên Kustomer được ghi nhận trên Gcalls; quản lý có thể lọc theo nhân viên, thời gian, trạng thái, thời lượng và nhãn cuộc gọi.' },
    ],
  },
  {
    key: 'servicenow', slug: 'servicenow', name: 'ServiceNow', category: 'helpdesk',
    legacyPath: '/gcalls-tich-hop-servicenow/', recordLabel: 'Incident',
    contextFields: ['Người liên hệ', 'Incident đang mở', 'Lịch sử tương tác'],
    about: 'ServiceNow là nền tảng quản lý dịch vụ CNTT (ITSM), số hoá quy trình tiếp nhận và xử lý sự cố cho đội kỹ thuật và hỗ trợ.',
    capabilities: [
      callFromRecord('ServiceNow', 'incident hoặc hồ sơ liên hệ'),
      smsFrom('ServiceNow'),
      { title: 'Nhận biết khách hàng, tạo ticket nhanh', detail: `Khi có cuộc gọi đến, Gcalls có thể hiển thị thông tin liên quan từ ServiceNow và cho phép tạo ticket mới với số điện thoại gọi đến, ${SURVEY}.` },
      { title: 'Quản lý cuộc gọi, đồng bộ danh bạ', detail: `Cuộc gọi được ghi nhận trên Gcalls để lọc theo nhân viên, thời gian, trạng thái, thời lượng. Danh bạ và thông tin khách hàng có thể được cập nhật giữa hai hệ thống, ${SURVEY}.` },
    ],
  },
  {
    key: 'nhanhVn', slug: 'nhanh-vn', name: 'Nhanh.vn', category: 'pos',
    legacyPath: '/gcalls-tich-hop-nhanhvn/', recordLabel: 'Khách hàng',
    contextFields: ['Tổng giá trị đã mua', 'Đơn hàng gần nhất', 'Sản phẩm', 'Ngày tạo'],
    about: 'Nhanh.vn là bộ giải pháp quản lý bán hàng đa kênh, giúp chủ cửa hàng quản lý xuyên suốt đơn hàng, kho và khách hàng.',
    capabilities: [
      callFromRecord('Nhanh.vn', 'trang khách hàng hoặc đơn hàng'),
      recognize('Nhanh.vn', 'tổng giá trị đã mua, đơn hàng gần nhất, sản phẩm'),
      manage('Nhanh.vn'),
    ],
  },
  {
    key: 'pancakePos', slug: 'pancake-pos', name: 'Pancake POS', category: 'pos',
    legacyPath: '/gcalls-tich-hop-pancake-pos/', recordLabel: 'Đơn hàng',
    contextFields: ['Tổng đơn đã mua', 'Tổng giá trị', 'Đơn hàng gần nhất', 'Ghi chú gần nhất'],
    about: 'Pancake POS là công cụ quản lý bán hàng tại quầy và online, có quản lý vận đơn, phù hợp với cửa hàng bán trên mạng xã hội và sàn thương mại điện tử.',
    capabilities: [
      callFromRecord('Pancake', 'trang Khách hàng, Đơn hàng hoặc Giao hàng'),
      smsFrom('Pancake'),
      recognize('Pancake', 'tổng đơn đã mua, tổng giá trị, đơn hàng và ghi chú gần nhất'),
      manage('Pancake'),
    ],
  },
  {
    key: 'sapoPos', slug: 'sapo-pos', name: 'Sapo POS', category: 'pos',
    legacyPath: '/gcalls-tich-hop-sapo-pos/', recordLabel: 'Đơn hàng',
    contextFields: ['Tổng đơn thành công', 'Thời gian gắn bó', 'Tổng giá trị', 'Ghi chú gần nhất'],
    about: 'Sapo là nền tảng quản lý và bán hàng đa kênh cho cửa hàng bán lẻ, gồm Sapo POS tại quầy, Sapo Web và Sapo Omnichannel.',
    capabilities: [
      callFromRecord('Sapo', 'trang Khách hàng, Đơn hàng hoặc Giao hàng'),
      smsFrom('Sapo'),
      recognize('Sapo', 'tổng đơn thành công, thời gian gắn bó, tổng giá trị, ghi chú gần nhất'),
      manage('Sapo'),
    ],
  },
  {
    key: 'taoQuan', slug: 'tao-quan', name: 'Táo Quân', category: 'pos',
    legacyPath: '/gcalls-tich-hop-tao-quan/', recordLabel: 'Khách hàng',
    contextFields: ['Tên khách hàng', 'Tổng giá trị giao dịch', 'Sản phẩm mua gần nhất', 'Ngày mua'],
    about: 'Táo Quân cung cấp các phần mềm quản lý doanh nghiệp như quản lý chuỗi bán lẻ, quản lý doanh nghiệp và kế toán.',
    capabilities: [
      recognize('Táo Quân', 'tên khách hàng, tổng giá trị giao dịch, sản phẩm mua gần nhất, ngày mua'),
      { title: 'Tra cứu lịch sử mua hàng trên Gcalls', detail: `Nhân viên có thể xem lịch sử mua hàng của khách — tên sản phẩm, mã phiếu, ngày mua — và tìm kiếm trong dữ liệu Táo Quân ngay trên giao diện Gcalls, ${SURVEY}.` },
      manage('Táo Quân'),
    ],
  },
  {
    key: 'infobip', slug: 'infobip', name: 'Infobip', category: 'sms',
    legacyPath: '/gcalls-tich-hop-infobip/', recordLabel: 'SMS',
    contextFields: ['Mẫu tin nhắn', 'Người nhận', 'Trạng thái gửi'],
    about: 'Infobip là nền tảng giao tiếp đa kênh, cung cấp nhắn tin SMS và các công cụ tương tác, xác thực và hỗ trợ khách hàng.',
    capabilities: [
      { title: 'Gọi và nhắn tin trên một giao diện', detail: 'Đội ngũ có thể gọi điện và gửi SMS chăm sóc khách hàng qua tài khoản Infobip ngay trên Gcalls, kể cả ngay sau khi kết thúc cuộc gọi.' },
      { title: 'Gửi theo nhóm, cá nhân hoá', detail: `Có thể gửi SMS cho nhiều khách hàng theo chiến dịch chăm sóc khách hàng, với nội dung cá nhân hoá theo tên, ${SURVEY}.` },
      { title: 'Lưu lịch sử SMS trên Gcalls', detail: 'Bên cạnh báo cáo trên trang quản trị Infobip, thông tin tin nhắn — thời gian, người gửi, người nhận, nội dung, trạng thái — có thể được lưu vào ghi chú của từng liên hệ trên Gcalls.' },
    ],
  },
  {
    key: 'vietguys', slug: 'sms-vietguys', name: 'VietGuys', category: 'sms',
    legacyPath: '/gcalls-tich-hop-sms-vietguys/', recordLabel: 'SMS',
    contextFields: ['Mẫu tin nhắn', 'Người nhận', 'Trạng thái gửi'],
    about: 'VietGuys là đơn vị cung cấp giải pháp Mobile Marketing tại Việt Nam, trong đó có SMS brandname và SMS Marketing cho doanh nghiệp.',
    capabilities: [
      { title: 'Gọi và nhắn tin trên một giao diện', detail: 'Đội ngũ có thể gọi điện và gửi SMS brandname qua tài khoản VietGuys ngay trên Gcalls, kể cả ngay sau khi kết thúc cuộc gọi.' },
      { title: 'Gửi theo nhóm, cá nhân hoá', detail: `Có thể gửi SMS cho nhiều khách hàng theo chiến dịch chăm sóc khách hàng, với nội dung cá nhân hoá theo tên, ${SURVEY}.` },
      { title: 'Lưu lịch sử SMS trên Gcalls', detail: 'Bên cạnh báo cáo trên trang quản trị VietGuys, thông tin tin nhắn — thời gian, người gửi, người nhận, nội dung, trạng thái — có thể được lưu vào ghi chú của từng liên hệ trên Gcalls.' },
    ],
  },
  {
    key: 'googleDataStudio', slug: 'google-data-studio', name: 'Looker Studio (Google Data Studio)', category: 'reporting',
    legacyPath: '/gcalls-tich-hop-google-data-studio/', recordLabel: 'Báo cáo',
    contextFields: ['Lịch sử cuộc gọi chi tiết', 'Theo trạng thái và ngày', 'Theo số điện thoại và giờ', 'Theo nhân viên'],
    about: 'Looker Studio (trước đây là Google Data Studio) là công cụ của Google để biến dữ liệu từ nhiều nguồn thành báo cáo và biểu đồ trực quan, có thể chia sẻ.',
    capabilities: [
      { title: 'Báo cáo tổng đài theo chỉ số của riêng doanh nghiệp', detail: 'Với dữ liệu cuộc gọi từ Gcalls, doanh nghiệp có thể tự thiết kế báo cáo tổng đài bằng biểu đồ Looker Studio và theo dõi chỉ số theo nhu cầu.' },
      { title: 'Dữ liệu được cập nhật', detail: `Báo cáo đọc dữ liệu cuộc gọi của tổng đài; tần suất cập nhật ${SURVEY}.` },
      { title: 'Mang nhận diện thương hiệu', detail: 'Báo cáo có thể tuỳ chỉnh màu sắc, hình ảnh và logo của doanh nghiệp khi chia sẻ với đối tác hoặc nhà đầu tư.' },
      { title: 'Chia sẻ cho người không dùng Gcalls', detail: 'Báo cáo có thể chia sẻ cho thành viên, đối tác hoặc người cần nắm thông tin tổng đài mà không cần tài khoản Gcalls.' },
      { title: 'Mẫu bảng biểu có sẵn', detail: 'Mẫu Gcalls History Dashboard gồm: lịch sử cuộc gọi chi tiết, thống kê theo trạng thái và ngày, theo số điện thoại và giờ, so sánh theo ngày và theo nhân viên.' },
    ],
  },
]

export const PLATFORM_BY_KEY: Record<PlatformRouteKey, PlatformIntegration> = Object.fromEntries(
  PLATFORM_INTEGRATIONS.map((p) => [p.key, p]),
) as Record<PlatformRouteKey, PlatformIntegration>

export function platformPath(p: PlatformIntegration): string {
  return ROUTES[p.key]
}

/* ── Section defaults (Content Studio merges overrides on top) ─────────── */

export function platformLead(p: PlatformIntegration, intent: 'demo' | 'consultation') {
  const c = PLATFORM_CATEGORIES[p.category]
  return { intent, source: c.leadSource, product: p.name, solution: c.solution } as const
}

export function platformSections(p: PlatformIntegration) {
  const c = PLATFORM_CATEGORIES[p.category]
  const isCalling = p.category === 'crm' || p.category === 'helpdesk' || p.category === 'pos'
  return {
    hero: {
      eyebrow: c.eyebrow,
      h1: `Tổng đài Gcalls tích hợp ${p.name}`,
      description: isCalling
        ? `Kết nối Gcalls với ${p.name} để đội ngũ nghe gọi ngay trên hệ thống đang dùng, có thêm ngữ cảnh khách hàng và lịch sử tương tác. Phạm vi tích hợp được xác nhận theo hệ thống thực tế.`
        : `Kết nối Gcalls với ${p.name} để ${p.category === 'sms' ? 'gọi điện và nhắn tin cho khách hàng trên cùng một giao diện' : 'dựng báo cáo tổng đài từ dữ liệu cuộc gọi'}. Phạm vi tích hợp được xác nhận theo hệ thống thực tế.`,
      keyPoints: p.capabilities.slice(0, 3).map((cap) => cap.title),
      primaryCta: { label: 'Đăng ký demo' },
      secondaryCta: { label: 'Xem cách hoạt động', href: '#quy-trinh-tich-hop' },
    },
    directAnswer: {
      question: `${p.name} là gì và Gcalls kết nối thế nào?`,
      answer: `${p.about} Khi kết nối với Gcalls, ${isCalling ? `hoạt động nghe gọi được đưa vào ${p.name}` : p.category === 'sms' ? `tin nhắn SMS qua ${p.name} được gửi và lưu ngay trên Gcalls` : `dữ liệu cuộc gọi của Gcalls trở thành nguồn cho báo cáo ${p.name}`}; chi tiết điểm tích hợp phụ thuộc vào cấu hình và quyền truy cập của doanh nghiệp.`,
    },
    capabilities: {
      eyebrow: 'Tính năng',
      h2: `Gcalls và ${p.name} làm được gì`,
      items: p.capabilities.map((cap, i) => ({ n: String(i + 1).padStart(2, '0'), ...cap })),
    },
    workflow: { eyebrow: 'Cách hoạt động', h2: `Luồng làm việc với ${p.name}`, steps: c.workflow },
    uiPreview: {
      eyebrow: 'Giao diện',
      h2: 'Minh hoạ trên Gcalls',
      description: `Hình minh hoạ dựng lại bằng dữ liệu mẫu, không phải ảnh chụp ${p.name}. Trường thông tin thực tế phụ thuộc vào cấu hình.`,
    },
    benefits: { eyebrow: 'Giá trị', h2: `Lợi ích khi kết nối ${p.name}`, items: c.benefits },
    setup: {
      eyebrow: 'Triển khai',
      h2: `Các bước triển khai tích hợp ${p.name}`,
      steps: c.setup,
      note: `Tên ${p.name} chỉ dùng để mô tả hệ thống doanh nghiệp có thể đang sử dụng, không thể hiện quan hệ đối tác hay chứng nhận. Khả năng kết nối và trường dữ liệu cụ thể được Gcalls xác nhận theo hệ thống thực tế trước khi triển khai.`,
    },
    related: {
      h2: `Tích hợp ${c.label} khác`,
      description: `Các nền tảng ${c.label} khác có trang tích hợp riêng, và trang tổng quan ${c.hubLabel.toLowerCase()}.`,
    },
    finalCta: {
      eyebrow: 'Bắt đầu',
      h2: `Tư vấn tích hợp Gcalls với ${p.name}`,
      description: `Gcalls khảo sát hệ thống ${p.name} doanh nghiệp đang dùng và xác nhận phạm vi tích hợp trước khi triển khai.`,
      primaryCta: { label: 'Đăng ký demo' },
      secondaryCta: { label: 'Nhận tư vấn' },
    },
  }
}

export function platformFaq(p: PlatformIntegration) {
  const c = PLATFORM_CATEGORIES[p.category]
  return [
    {
      q: `Gcalls có tích hợp được với ${p.name} không?`,
      a: `Có. Gcalls có kinh nghiệm kết nối với ${p.name}. Các điểm tích hợp cụ thể — ${p.capabilities.map((cap) => cap.title).slice(0, 3).join('; ')} — được xác nhận theo phiên bản, quyền truy cập và cấu hình thực tế của doanh nghiệp.`,
    },
    {
      q: `Cần chuẩn bị gì để tích hợp ${p.name}?`,
      a: p.category === 'sms'
        ? `Doanh nghiệp cần tài khoản ${p.name} và brandname đã đăng ký, cùng tài khoản Gcalls. Gcalls hướng dẫn kết nối và gửi thử trước khi sử dụng.`
        : `Doanh nghiệp cần tài khoản ${p.name} có quyền quản trị và tài khoản Gcalls. Gcalls khảo sát hệ thống, cấu hình và kiểm thử cùng đội ngũ trước khi vận hành.`,
    },
    {
      q: 'Tích hợp có thay đổi dữ liệu hiện có không?',
      a: `Tích hợp chỉ bổ sung hoạt động gọi${p.category === 'sms' ? ' và nhắn tin' : ''} và thông tin cuộc gọi theo phạm vi đã thống nhất. Trường dữ liệu được đọc hoặc ghi được chốt trong bước xác nhận phạm vi.`,
    },
    {
      q: 'Nếu doanh nghiệp dùng hệ thống khác thì sao?',
      a: `Gcalls có thể kết nối với nhiều hệ thống ${c.label} khác. Xem trang ${c.hubLabel.toLowerCase()} hoặc liên hệ để được tư vấn theo hệ thống cụ thể.`,
    },
  ] satisfies { q: string; a: string }[]
}

export function buildPlatformJsonLd(p: PlatformIntegration, origin: string) {
  const url = `${origin}${platformPath(p)}`
  const faq = platformFaq(p)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Tích hợp', item: `${origin}${ROUTES.integrations}` },
          { '@type': 'ListItem', position: 3, name: p.name, item: url },
        ],
      },
      {
        '@type': 'Service',
        name: `Tổng đài tích hợp ${p.name}`,
        description: p.about,
        provider: { '@type': 'Organization', name: 'Gcalls' },
        url,
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  }
}
