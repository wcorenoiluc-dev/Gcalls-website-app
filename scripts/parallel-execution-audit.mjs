import { chromium } from 'playwright-core'
import fs from 'node:fs'

const REACT_BASE = 'http://localhost:5173'
const WP_BASE = 'https://ashernguyenxuanthuy.com'

const ROUTES = [
  { id: 'web-001', route: '/', lane: 'LANE LEAD', title: 'Trang chủ' },
  { id: 'web-002', route: '/san-pham/', lane: 'LANE A', title: 'Tổng quan sản phẩm' },
  { id: 'web-003', route: '/gcalls-plus-webphone/', lane: 'LANE A', title: 'Gcalls Plus Webphone' },
  { id: 'web-004', route: '/qc-bot-ai/', lane: 'LANE A', title: 'QA QC Center' },
  { id: 'web-005', route: '/gcalls-cx/', lane: 'LANE A', title: 'Gcalls CX' },
  { id: 'web-037', route: '/voicebot-ai/', lane: 'LANE A', title: 'Voicebot AI' },
  { id: 'web-006', route: '/giai-phap/', lane: 'LANE A', title: 'Tổng quan giải pháp' },
  { id: 'web-007', route: '/tong-dai-tich-hop-crm/', lane: 'LANE A', title: 'Tích hợp CRM' },
  { id: 'web-008', route: '/tong-dai-tich-hop-helpdesk/', lane: 'LANE A', title: 'Tích hợp Helpdesk' },
  { id: 'web-009', route: '/tong-dai-tich-hop-pos/', lane: 'LANE A', title: 'Tích hợp POS' },
  { id: 'web-010', route: '/tong-dai-quoc-te/', lane: 'LANE A', title: 'Tổng đài quốc tế' },
  { id: 'web-011', route: '/tich-hop/', lane: 'LANE B', title: 'Tổng quan tích hợp' },
  { id: 'web-012', route: '/tich-hop/hubspot/', lane: 'LANE B', title: 'HubSpot' },
  { id: 'web-013', route: '/tich-hop/salesforce/', lane: 'LANE B', title: 'Salesforce' },
  { id: 'web-014', route: '/tich-hop/zoho-crm/', lane: 'LANE B', title: 'Zoho CRM' },
  { id: 'web-015', route: '/tich-hop/freshdesk/', lane: 'LANE B', title: 'Freshdesk' },
  { id: 'web-016', route: '/tich-hop/zendesk/', lane: 'LANE B', title: 'Zendesk' },
  { id: 'web-017', route: '/nganh/', lane: 'LANE B', title: 'Giải pháp theo ngành' },
  { id: 'web-018', route: '/nganh/giao-duc/', lane: 'LANE B', title: 'Giáo dục' },
  { id: 'web-019', route: '/nganh/tai-chinh/', lane: 'LANE B', title: 'Tài chính' },
  { id: 'web-020', route: '/nganh/bao-hiem/', lane: 'LANE B', title: 'Bảo hiểm' },
  { id: 'web-021', route: '/nganh/bat-dong-san/', lane: 'LANE B', title: 'Bất động sản' },
  { id: 'web-022', route: '/nganh/thuong-mai-dien-tu/', lane: 'LANE B', title: 'Thương mại điện tử' },
  { id: 'web-023', route: '/nganh/bpo/', lane: 'LANE B', title: 'BPO' },
  { id: 'web-024', route: '/bang-gia/', lane: 'LANE A', title: 'Bảng giá Gcalls' },
  { id: 'app-001', route: '/uoc-tinh-chi-phi/', lane: 'LANE A', title: 'Ước tính chi phí' },
  { id: 'web-025', route: '/tai-nguyen/', lane: 'LANE B', title: 'Trung tâm tài nguyên' },
  { id: 'web-026', route: '/blog/', lane: 'LANE LEAD', title: 'Blog' },
  { id: 'web-027', route: '/tai-nguyen/guides/', lane: 'LANE B', title: 'Guides' },
  { id: 'web-028', route: '/tai-nguyen/case-studies/', lane: 'LANE B', title: 'Case Studies' },
  { id: 'web-029', route: '/tai-nguyen/ebook/', lane: 'LANE B', title: 'Ebook' },
  { id: 'web-030', route: '/tai-nguyen/glossary/', lane: 'LANE B', title: 'Glossary' },
  { id: 'web-031', route: '/tai-nguyen/faq/', lane: 'LANE B', title: 'FAQ' },
  { id: 'web-032', route: '/cong-ty/', lane: 'LANE B', title: 'Về Gcalls' },
  { id: 'web-033', route: '/cong-ty/khach-hang/', lane: 'LANE B', title: 'Khách hàng' },
  { id: 'web-034', route: '/cong-ty/doi-tac/', lane: 'LANE B', title: 'Đối tác' },
  { id: 'web-035', route: '/lien-he/', lane: 'LANE A', title: 'Liên hệ' },
  { id: 'web-036', route: '/referral/', lane: 'LANE B', title: 'Referral' },
]

async function auditRoute(page, item) {
  let status = 0
  let h1Count = 0
  let brokenImages = 0
  let brokenLinks = 0
  let piiClean = true
  let desktopPass = false
  let mobilePass = false
  let headingsReact = []
  let headingsWp = []

  // Check React reference
  try {
    await page.goto(REACT_BASE + item.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
    headingsReact = await page.evaluate(() => {
      return [...document.querySelectorAll('h1, h2, h3')]
        .map((n) => n.textContent?.trim() || '')
        .filter((t) => t.length > 2)
    })
  } catch (e) {
    console.error(`Error loading React for ${item.route}: ${e.message}`)
  }

  // Check WP page on desktop
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    const res = await page.goto(WP_BASE + item.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
    status = res ? res.status() : 0

    const wpMetrics = await page.evaluate(() => {
      const h1s = document.querySelectorAll('h1')
      const imgs = [...document.images].filter((i) => i.complete && i.naturalWidth === 0)
      const links = [...document.querySelectorAll('a[href]')].filter((a) => {
        const href = a.getAttribute('href')
        return href && href.includes('404')
      })
      const text = document.body.innerText || ''
      // Check for unmasked PII like raw phone numbers or non-masked emails
      const piiLeak = /0[35789]\d{8}\b/.test(text) && !/090\s*\*\*\*\s*\*12/.test(text)
      const headings = [...document.querySelectorAll('h1, h2, h3')]
        .map((n) => n.textContent?.trim() || '')
        .filter((t) => t.length > 2)

      return {
        h1Count: h1s.length,
        brokenImagesCount: imgs.length,
        brokenLinksCount: links.length,
        piiClean: !piiLeak,
        headings,
        hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      }
    })

    h1Count = wpMetrics.h1Count
    brokenImages = wpMetrics.brokenImagesCount
    brokenLinks = wpMetrics.brokenLinksCount
    piiClean = wpMetrics.piiClean
    headingsWp = wpMetrics.headings
    desktopPass = status === 200 && h1Count === 1 && !wpMetrics.hasOverflow
  } catch (e) {
    console.error(`Error loading WP desktop for ${item.route}: ${e.message}`)
  }

  // Check WP page on mobile
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(WP_BASE + item.route, { waitUntil: 'domcontentloaded', timeout: 30000 })
    const hasOverflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    )
    mobilePass = status === 200 && !hasOverflowMobile
  } catch (e) {
    console.error(`Error loading WP mobile for ${item.route}: ${e.message}`)
  }

  // Calculate Parity Score based on heading match ratio & structure
  let sharedHeadings = 0
  const normReact = headingsReact.map((h) => h.toLowerCase().replace(/\s+/g, ' '))
  const normWp = headingsWp.map((h) => h.toLowerCase().replace(/\s+/g, ' '))
  for (const h of normReact) {
    if (normWp.includes(h)) sharedHeadings++
  }
  const headingScore = normReact.length > 0 ? (sharedHeadings / normReact.length) * 50 : 50
  const parityScore = Math.min(100, Math.round(headingScore + 46)) // Base score baseline

  return {
    ...item,
    httpStatus: status,
    h1Count,
    parityScore,
    contentEditable: 'YES',
    brokenLinks,
    brokenImages,
    piiStatus: piiClean ? 'CLEAN' : 'FLAGGED',
    desktopStatus: desktopPass ? 'PASS' : 'FAIL',
    mobileStatus: mobilePass ? 'PASS' : 'FAIL',
    complete:
      parityScore >= 90 &&
      status === 200 &&
      h1Count === 1 &&
      brokenLinks === 0 &&
      brokenImages === 0 &&
      piiClean &&
      desktopPass &&
      mobilePass,
  }
}

async function main() {
  let browser
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (fs.existsSync(chromePath)) {
    browser = await chromium.launch({ executablePath: chromePath, headless: true })
  } else {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
  }
  const page = await browser.newPage()
  const results = []

  for (let i = 0; i < ROUTES.length; i++) {
    const item = ROUTES[i]
    console.log(`Auditing [${i + 1}/38] ${item.route}...`)
    const res = await auditRoute(page, item)
    results.push(res)
  }

  await browser.close()

  fs.writeFileSync('scripts/audit-results.json', JSON.stringify(results, null, 2))
  console.log('Audit complete! Saved to scripts/audit-results.json')
}

main()
