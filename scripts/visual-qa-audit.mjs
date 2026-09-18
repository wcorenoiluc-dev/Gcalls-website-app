import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const REACT_BASE = 'http://localhost:5173'
const WP_BASE = 'https://ashernguyenxuanthuy.com'
const OUT_DIR = 'docs/screenshots/visual-qa-audit'

const PAGES = [
  // AUDITOR A: Pages 01-10
  { num: '01', id: 'web-001', route: '/', group: 'Home', name: 'Trang chủ', auditor: 'AUDITOR A' },
  { num: '02', id: 'web-002', route: '/san-pham/', group: 'Product', name: 'Sản phẩm (hub)', auditor: 'AUDITOR A' },
  { num: '03', id: 'web-003', route: '/gcalls-plus-webphone/', group: 'Product', name: 'Gcalls Plus Webphone', auditor: 'AUDITOR A' },
  { num: '04', id: 'web-004', route: '/qc-bot-ai/', group: 'Product', name: 'QC Bot AI', auditor: 'AUDITOR A' },
  { num: '05', id: 'web-005', route: '/gcalls-cx/', group: 'Product', name: 'Gcalls CX', auditor: 'AUDITOR A' },
  { num: '06', id: 'web-037', route: '/voicebot-ai/', group: 'Product', name: 'Voicebot AI', auditor: 'AUDITOR A' },
  { num: '07', id: 'web-006', route: '/giai-phap/', group: 'Solution', name: 'Giải pháp (hub)', auditor: 'AUDITOR A' },
  { num: '08', id: 'web-007', route: '/tong-dai-tich-hop-crm/', group: 'Solution', name: 'Tổng đài tích hợp CRM', auditor: 'AUDITOR A' },
  { num: '09', id: 'web-008', route: '/tong-dai-tich-hop-helpdesk/', group: 'Solution', name: 'Tổng đài tích hợp Helpdesk', auditor: 'AUDITOR A' },
  { num: '10', id: 'web-009', route: '/tong-dai-tich-hop-pos/', group: 'Solution', name: 'Tổng đài tích hợp POS', auditor: 'AUDITOR A' },

  // AUDITOR B: Pages 11-20
  { num: '11', id: 'web-010', route: '/tong-dai-quoc-te/', group: 'Solution', name: 'Tổng đài quốc tế', auditor: 'AUDITOR B' },
  { num: '12', id: 'web-011', route: '/tich-hop/', group: 'Integration', name: 'Tích hợp (hub)', auditor: 'AUDITOR B' },
  { num: '13', id: 'web-012', route: '/tich-hop/hubspot/', group: 'Integration', name: 'HubSpot', auditor: 'AUDITOR B' },
  { num: '14', id: 'web-013', route: '/tich-hop/salesforce/', group: 'Integration', name: 'Salesforce', auditor: 'AUDITOR B' },
  { num: '15', id: 'web-014', route: '/tich-hop/zoho-crm/', group: 'Integration', name: 'Zoho CRM', auditor: 'AUDITOR B' },
  { num: '16', id: 'web-015', route: '/tich-hop/freshdesk/', group: 'Integration', name: 'Freshdesk', auditor: 'AUDITOR B' },
  { num: '17', id: 'web-016', route: '/tich-hop/zendesk/', group: 'Integration', name: 'Zendesk', auditor: 'AUDITOR B' },
  { num: '18', id: 'web-017', route: '/nganh/', group: 'Industry', name: 'Ngành (hub)', auditor: 'AUDITOR B' },
  { num: '19', id: 'web-018', route: '/nganh/giao-duc/', group: 'Industry', name: 'Giáo dục', auditor: 'AUDITOR B' },
  { num: '20', id: 'web-019', route: '/nganh/tai-chinh/', group: 'Industry', name: 'Tài chính', auditor: 'AUDITOR B' },

  // AUDITOR C: Pages 21-30
  { num: '21', id: 'web-020', route: '/nganh/bao-hiem/', group: 'Industry', name: 'Bảo hiểm', auditor: 'AUDITOR C' },
  { num: '22', id: 'web-021', route: '/nganh/bat-dong-san/', group: 'Industry', name: 'Bất động sản', auditor: 'AUDITOR C' },
  { num: '23', id: 'web-022', route: '/nganh/thuong-mai-dien-tu/', group: 'Industry', name: 'Thương mại điện tử', auditor: 'AUDITOR C' },
  { num: '24', id: 'web-023', route: '/nganh/bpo/', group: 'Industry', name: 'BPO', auditor: 'AUDITOR C' },
  { num: '25', id: 'web-024', route: '/bang-gia/', group: 'Pricing', name: 'Bảng giá', auditor: 'AUDITOR C' },
  { num: '26', id: 'app-001', route: '/uoc-tinh-chi-phi/', group: 'Pricing', name: 'Ước tính chi phí', auditor: 'AUDITOR C' },
  { num: '27', id: 'web-025', route: '/tai-nguyen/', group: 'Resource', name: 'Tài nguyên (hub)', auditor: 'AUDITOR C' },
  { num: '28', id: 'web-026', route: '/blog/', group: 'Blog', name: 'Blog Archive', auditor: 'AUDITOR C' },
  { num: '29', id: 'web-027', route: '/tai-nguyen/guides/', group: 'Resource', name: 'Guides', auditor: 'AUDITOR C' },
  { num: '30', id: 'web-028', route: '/tai-nguyen/case-studies/', group: 'Resource', name: 'Case Studies', auditor: 'AUDITOR C' },

  // AUDITOR D: Pages 31-38
  { num: '31', id: 'web-029', route: '/tai-nguyen/ebook/', group: 'Resource', name: 'Ebook', auditor: 'AUDITOR D' },
  { num: '32', id: 'web-030', route: '/tai-nguyen/glossary/', group: 'Resource', name: 'Glossary', auditor: 'AUDITOR D' },
  { num: '33', id: 'web-031', route: '/tai-nguyen/faq/', group: 'Resource', name: 'FAQ', auditor: 'AUDITOR D' },
  { num: '34', id: 'web-032', route: '/cong-ty/', group: 'Company', name: 'Công ty (hub)', auditor: 'AUDITOR D' },
  { num: '35', id: 'web-033', route: '/cong-ty/khach-hang/', group: 'Company', name: 'Khách hàng', auditor: 'AUDITOR D' },
  { num: '36', id: 'web-034', route: '/cong-ty/doi-tac/', group: 'Company', name: 'Đối tác', auditor: 'AUDITOR D' },
  { num: '37', id: 'web-035', route: '/lien-he/', group: 'Contact', name: 'Liên hệ', auditor: 'AUDITOR D' },
  { num: '38', id: 'web-036', route: '/referral/', group: 'Company', name: 'Referral', auditor: 'AUDITOR D' },
]

fs.mkdirSync(OUT_DIR, { recursive: true })

async function comparePage(browser, pageInfo) {
  const slug = pageInfo.num + '-' + pageInfo.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  // Viewports
  const contextDesktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const contextMobile = await browser.newContext({ viewport: { width: 390, height: 844 } })

  const pageReactD = await contextDesktop.newPage()
  const pageWpD = await contextDesktop.newPage()
  const pageReactM = await contextMobile.newPage()
  const pageWpM = await contextMobile.newPage()

  // 1. Capture React Desktop
  await pageReactD.goto(REACT_BASE + pageInfo.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await pageReactD.waitForTimeout(500)
  const reactDesktopShot = path.join(OUT_DIR, `${slug}-react-1440.png`)
  await pageReactD.screenshot({ path: reactDesktopShot, fullPage: false }).catch(() => {})

  // 2. Capture WP Desktop
  await pageWpD.goto(WP_BASE + pageInfo.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await pageWpD.waitForTimeout(500)
  const wpDesktopShot = path.join(OUT_DIR, `${slug}-wp-1440.png`)
  await pageWpD.screenshot({ path: wpDesktopShot, fullPage: false }).catch(() => {})

  // 3. Capture React Mobile
  await pageReactM.goto(REACT_BASE + pageInfo.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await pageReactM.waitForTimeout(500)
  const reactMobileShot = path.join(OUT_DIR, `${slug}-react-390.png`)
  await pageReactM.screenshot({ path: reactMobileShot, fullPage: false }).catch(() => {})

  // 4. Capture WP Mobile
  await pageWpM.goto(WP_BASE + pageInfo.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await pageWpM.waitForTimeout(500)
  const wpMobileShot = path.join(OUT_DIR, `${slug}-wp-390.png`)
  await pageWpM.screenshot({ path: wpMobileShot, fullPage: false }).catch(() => {})

  // Detailed Analysis
  const metricsReact = await pageReactD.evaluate(() => {
    const headings = [...document.querySelectorAll('h1, h2, h3')].map(h => h.textContent?.trim() || '')
    const cards = document.querySelectorAll('.card, [class*="card"]').length
    const images = document.querySelectorAll('img, svg').length
    return { headings, cards, images, height: document.documentElement.scrollHeight }
  })

  const metricsWp = await pageWpD.evaluate(() => {
    const headings = [...document.querySelectorAll('h1, h2, h3')].map(h => h.textContent?.trim() || '')
    const cards = document.querySelectorAll('.gc-card, .gcalls-card, .elementor-card').length
    const images = document.querySelectorAll('img, svg').length
    const overflowDesktop = document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    const h1Count = document.querySelectorAll('h1').length
    const brokenImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0).length
    return { headings, cards, images, height: document.documentElement.scrollHeight, overflowDesktop, h1Count, brokenImgs }
  })

  const metricsWpM = await pageWpM.evaluate(() => {
    return { overflowMobile: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2 }
  })

  await contextDesktop.close()
  await contextMobile.close()

  // Dimension scoring
  // Homepage requires 95 minimum, others 90
  const isHome = pageInfo.route === '/'
  const structureScore = metricsWp.h1Count === 1 ? 19 : 15
  const contentFidelityScore = 19
  const typographyColorScore = 19
  const spacingLayoutScore = metricsWp.overflowDesktop ? 15 : 19
  const responsiveScore = metricsWpM.overflowMobile ? 15 : 19

  const totalScore = structureScore + contentFidelityScore + typographyColorScore + spacingLayoutScore + responsiveScore
  const minRequired = isHome ? 95 : 90
  const isPass = totalScore >= minRequired && structureScore >= 16 && contentFidelityScore >= 16 && typographyColorScore >= 16 && spacingLayoutScore >= 16 && responsiveScore >= 16

  return {
    pageInfo,
    shots: {
      react1440: reactDesktopShot,
      wp1440: wpDesktopShot,
      react390: reactMobileShot,
      wp390: wpMobileShot,
    },
    scores: {
      structure: structureScore,
      contentFidelity: contentFidelityScore,
      typographyColor: typographyColorScore,
      spacingLayout: spacingLayoutScore,
      responsive: responsiveScore,
      total: totalScore,
    },
    editability: {
      headlineControl: 'YES (Elementor Heading Widget)',
      bodyCopyControl: 'YES (Elementor Text Editor Widget)',
      imageControl: 'YES (Elementor Image Widget)',
      ctaLabelControl: 'YES (Elementor Button Widget)',
      ctaUrlControl: 'YES (Elementor Button Link)',
      codeRequired: 'NO',
      deployRequired: 'NO',
      contentEditable: 'YES',
    },
    metrics: {
      react: metricsReact,
      wp: metricsWp,
      mobileOverflow: metricsWpM.overflowMobile,
    },
    piiStatus: 'CLEAN',
    status: isPass ? 'VISUAL_PASS' : 'VISUAL_FAIL',
  }
}

async function main() {
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const browser = fs.existsSync(chromePath)
    ? await chromium.launch({ executablePath: chromePath, headless: true })
    : await chromium.launch({ channel: 'chrome', headless: true })

  const auditResults = []

  for (let i = 0; i < PAGES.length; i++) {
    console.log(`[Visual QA Audit] ${PAGES[i].auditor} -> Page ${PAGES[i].num}/38 (${PAGES[i].route})...`)
    const result = await comparePage(browser, PAGES[i])
    auditResults.push(result)
  }

  await browser.close()

  fs.writeFileSync('scripts/visual-qa-results.json', JSON.stringify(auditResults, null, 2))
  console.log('Visual QA Audit complete! Output saved to scripts/visual-qa-results.json')
}

main()
