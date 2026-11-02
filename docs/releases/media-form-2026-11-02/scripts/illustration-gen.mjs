// Deterministic, code-native blog illustrations for gcalls.co (no text, no numbers, no third-party marks,
// no fake product UI). One topical motif per post, Gcalls violet palette. Output WebP via sharp.
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('/Users/macos/Desktop/Gcalls/App/Gcalls-website-app/package.json')
const sharp = require('sharp')
const dir = new URL('.', import.meta.url).pathname
const [PF = 'posts.json', OD = 'out/', MF = 'manifest.json'] = process.argv.slice(2)
const posts = JSON.parse(fs.readFileSync(dir + PF, 'utf8'))

const TOPICS = [
  ['review', /^checklist/],
  ['care', /da-kenh|hop-nhat-hoi-thoai/],
  ['partner', /dong-bo|helpdesk|tich-hop-tong-dai-voi-crm/],
  ['remote', /trinh-duyet/],
  ['review', /bieu-mau-cham-diem|tieu-chi-danh-gia|cham-diem-cuoc-goi/],
  ['review', /danh-gia-nhan-vien|tu-danh-gia|hop-danh-gia|mau-bang|phong-van/],
  ['funnel', /pheu/],
  ['analytics', /chi-so|bao-cao|hieu-suat|theo-doi|thong-ke|danh-gia-cuoc-goi/],
  ['global', /quoc-te|toan-cau|nuoc-ngoai/],
  ['remote', /lam-viec-tu-xa|cong-nghiep-4-0|cong-nghe-dang/],
  ['cloud', /cloud|on-premises|xu-huong|tong-dai-doanh-nghiep|voip|tich-hop-dien-thoai/],
  ['email', /email|nhan-tin/],
  ['inout', /inbound|outbound/],
  ['script', /kich-ban/],
  ['care', /cham-soc|trai-nghiem|long-tin|cskh/],
  ['partner', /doi-tac|gioi-thieu/],
  ['brand', /brandname|thuong-hieu/],
  ['doc', /thue|tncn/],
  ['target', /content-marketing|goals|muc-tieu|ke-hoach|ho-so-khach-hang|bao-gia/],
  ['manager', /quan-ly-call-center|nha-quan-ly/],
  ['voice', /./],
]
const topicOf = (slug) => TOPICS.find(([, re]) => re.test(slug))[0]

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

const W = 'rgba(255,255,255,0.95)', W2 = 'rgba(255,255,255,0.55)', W3 = 'rgba(255,255,255,0.18)', AC = '#C4B5FD', AC2 = '#A78BFA', MINT = '#6EE7B7'
const card = (x, y, w, h, r = 28, o = 0.14) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="rgba(255,255,255,${o})" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>`
const lines = (x, y, n, w, gap = 26, o = 0.5) => Array.from({ length: n }, (_, i) => `<rect x="${x}" y="${y + i * gap}" width="${w * (i % 3 === 2 ? 0.6 : i % 2 ? 0.82 : 1)}" height="10" rx="5" fill="rgba(255,255,255,${o})"/>`).join('')
const headset = (cx, cy, s = 1) => `<g transform="translate(${cx},${cy}) scale(${s})" fill="none" stroke="${W}" stroke-width="16" stroke-linecap="round"><path d="M-95 20 v-30 a95 95 0 0 1 190 0 v30"/><rect x="-118" y="0" width="46" height="88" rx="20" fill="${W}" stroke="none"/><rect x="72" y="0" width="46" height="88" rx="20" fill="${W}" stroke="none"/><path d="M95 88 q0 52 -70 58" /><circle cx="18" cy="146" r="12" fill="${AC}" stroke="none"/></g>`
const wave = (x, y, w, r, h = 90) => { let s = ''; const n = 34; for (let i = 0; i < n; i++) { const hh = 14 + Math.abs(Math.sin(i * 0.55 + r * 6)) * h * (0.5 + 0.5 * Math.sin(i / n * Math.PI)); s += `<rect x="${x + i * (w / n)}" y="${y - hh / 2}" width="${w / n * 0.5}" height="${hh}" rx="4" fill="${i % 5 === 0 ? MINT : W2}"/>` } return s }
const bubble = (x, y, w, h, fill, tail = 'l') => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="30" fill="${fill}"/><path d="${tail === 'l' ? `M${x + 40} ${y + h} l-10 34 l44 -34z` : `M${x + w - 40} ${y + h} l10 34 l-44 -34z`}" fill="${fill}"/></g>`
const phone = (cx, cy, s = 1, c = W) => `<g transform="translate(${cx},${cy}) scale(${s}) rotate(-20)"><path d="M-30 -70 q-30 0 -30 30 v26 q0 118 118 118 h26 q30 0 30 -30 v-24 q0 -14 -14 -18 l-40 -12 q-12 -3 -20 7 l-14 18 q-50 -22 -72 -72 l18 -14 q10 -8 7 -20 l-12 -40 q-4 -14 -18 -14z" fill="${c}"/></g>`
const globe = (cx, cy, r) => `<g fill="none" stroke="${W}" stroke-width="7"><circle cx="${cx}" cy="${cy}" r="${r}"/><ellipse cx="${cx}" cy="${cy}" rx="${r * 0.45}" ry="${r}"/><path d="M${cx - r} ${cy} h${2 * r} M${cx - r * 0.87} ${cy - r * 0.5} h${1.74 * r} M${cx - r * 0.87} ${cy + r * 0.5} h${1.74 * r}"/></g>`
const cloud = (cx, cy, s = 1) => `<path transform="translate(${cx},${cy}) scale(${s})" d="M-150 60 a70 70 0 0 1 10 -138 a100 100 0 0 1 190 -20 a80 80 0 0 1 100 78 a70 70 0 0 1 -20 80z" fill="${W}"/>`
const check = (x, y, s = 1, c = MINT) => `<path transform="translate(${x},${y}) scale(${s})" d="M-18 0 l12 12 l24 -26" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`
const star = (x, y, r, c = '#FDE68A') => { let p = ''; for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; p += `${x + Math.cos(a) * rr},${y + Math.sin(a) * rr} ` } return `<polygon points="${p}" fill="${c}"/>` }
const nodes = (pts, link = true) => (link ? pts.slice(1).map((p, i) => `<path d="M${pts[i][0]} ${pts[i][1]} L${p[0]} ${p[1]}" stroke="${W2}" stroke-width="5" stroke-dasharray="2 14" stroke-linecap="round"/>`).join('') : '') + pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i ? 22 : 30}" fill="${i ? AC : W}"/>`).join('')

const MOTIF = {
  voice: (r) => [
    () => card(470, 200, 660, 500, 44) + headset(800, 360, 1.25) + wave(540, 640, 520, r, 70),
    () => card(430, 230, 340, 440, 40) + phone(600, 450, 1.1) + wave(820, 450, 380, r, 160) + `<circle cx="1230" cy="450" r="26" fill="${MINT}"/>`,
    () => headset(640, 380, 1.0) + bubble(820, 250, 380, 150, W) + [0, 1].map((i) => `<rect x="870" y="${300 + i * 36}" width="${[280, 200][i]}" height="12" rx="6" fill="rgba(91,33,182,0.35)"/>`).join('') + bubble(880, 470, 320, 130, AC, 'r') + wave(520, 650, 300, r, 50),
    () => [0, 1, 2].map((i) => card(440 + i * 250, 260, 220, 300, 30) + headset(550 + i * 250, 360, 0.55)).join('') + wave(480, 650, 640, r, 60),
  ][Math.floor(r * 4)](),
  script: (r) => card(420, 170, 420, 560, 36, 0.18) + lines(470, 240, 12, 300, 36) + card(880, 260, 320, 380, 36) + headset(1040, 380, 0.85) + wave(910, 590, 260, r, 40),
  analytics: (r) => card(400, 180, 800, 540, 40) + [0.35, 0.55, 0.45, 0.75, 0.62, 0.9].map((h, i) => `<rect x="${480 + i * 110}" y="${640 - h * 380}" width="64" height="${h * 380}" rx="14" fill="${i === 5 ? MINT : i % 2 ? AC : W2}"/>`).join('') + `<path d="M500 ${560 - r * 40} C640 470 760 520 860 400 S1040 300 1120 250" fill="none" stroke="${W}" stroke-width="9" stroke-linecap="round"/><circle cx="1120" cy="250" r="16" fill="${W}"/>`,
  funnel: () => card(460, 160, 680, 580, 44) + [[520, 560], [580, 440], [640, 320], [700, 200]].map(([x, w], i) => `<path d="M${x} ${230 + i * 115} h${w} l-50 95 h${-w + 100}z" fill="${['rgba(255,255,255,0.9)', AC, AC2, MINT][i]}"/>`).join('') + `<circle cx="800" cy="${710}" r="14" fill="${W}"/>`,
  review: () => card(560, 150, 480, 610, 36, 0.2) + `<rect x="720" y="125" width="160" height="56" rx="20" fill="${W}"/>` + [0, 1, 2, 3].map((i) => check(640, 270 + i * 110) + lines(690, 260 + i * 110, 1, 280, 0, 0.7)).join('') + star(1090, 250, 56) + star(1180, 360, 34, AC),
  care: () => bubble(430, 220, 440, 190, W) + [0, 1, 2].map((i) => `<rect x="480" y="${270 + i * 34}" width="${[330, 270, 190][i]}" height="12" rx="6" fill="rgba(91,33,182,0.35)"/>`).join('') + bubble(730, 470, 440, 170, AC, 'r') + `<path transform="translate(1180,250) scale(2.2)" d="M0 12 C-22 -8 -14 -30 0 -20 C14 -30 22 -8 0 12z" fill="#FCA5A5"/>`,
  global: (r) => globe(800, 450, 230) + nodes([[560, 300], [800, 230], [1060, 330], [1010, 620], [600, 610]]),
  remote: () => card(480, 220, 640, 400, 30, 0.2) + `<rect x="420" y="620" width="760" height="40" rx="18" fill="${W}"/>` + globe(800, 420, 120) + cloud(1210, 230, 0.55) + `<circle cx="420" cy="260" r="40" fill="${MINT}"/>`,
  cloud: () => cloud(800, 380, 1.15) + `<g>${[620, 800, 980].map((x) => `<rect x="${x - 70}" y="580" width="140" height="110" rx="20" fill="${W3}" stroke="${W2}" stroke-width="3"/><circle cx="${x - 30}" cy="635" r="9" fill="${MINT}"/><rect x="${x - 10}" y="630" width="60" height="10" rx="5" fill="${W2}"/><path d="M${x} 470 V580" stroke="${W2}" stroke-width="6" stroke-dasharray="2 12" stroke-linecap="round"/>`).join('')}</g>` + phone(800, 330, 0.7, AC2),
  email: () => card(470, 230, 520, 360, 34, 0.2) + `<path d="M470 260 L730 450 L990 260" fill="none" stroke="${W}" stroke-width="12" stroke-linejoin="round"/>` + bubble(930, 470, 300, 140, AC, 'r') + `<path d="M1040 300 l120 -40 l-40 120 l-20 -50z" fill="${W}"/>`,
  inout: () => phone(800, 450, 1.3) + `<g stroke="${W}" stroke-width="14" stroke-linecap="round" fill="none"><path d="M440 360 h220 m-50 -50 l50 50 l-50 50"/></g><g stroke="${MINT}" stroke-width="14" stroke-linecap="round" fill="none"><path d="M940 540 h220 m-50 -50 l50 50 l-50 50"/></g>` + card(380, 280, 120, 160, 24) + card(1130, 460, 120, 160, 24),
  partner: () => nodes([[800, 450], [560, 300], [1040, 300], [560, 600], [1040, 600]], false) + [[560, 300], [1040, 300], [560, 600], [1040, 600]].map(([x, y]) => `<path d="M800 450 L${x} ${y}" stroke="${W2}" stroke-width="6"/>`).join('') + `<circle cx="800" cy="450" r="90" fill="${W}"/><circle cx="800" cy="425" r="28" fill="${AC2}"/><path d="M745 500 a55 45 0 0 1 110 0z" fill="${AC2}"/>`,
  brand: (r) => `<path d="M800 190 L1010 270 V460 Q1010 620 800 710 Q590 620 590 460 V270z" fill="${W3}" stroke="${W}" stroke-width="8"/>` + wave(650, 450, 300, r, 120),
  doc: () => card(580, 160, 440, 580, 30, 0.2) + lines(640, 240, 10, 320, 40) + `<circle cx="1050" cy="620" r="90" fill="${MINT}"/>` + check(1050, 625, 2.6, '#064E3B'),
  target: () => [230, 170, 110, 50].map((r, i) => `<circle cx="800" cy="450" r="${r}" fill="${i % 2 ? AC : 'rgba(255,255,255,0.9)'}"/>`).join('') + `<path d="M1180 170 L820 440" stroke="${W}" stroke-width="12" stroke-linecap="round"/><path d="M1180 170 l-10 60 l-50 -50z" fill="${MINT}"/>`,
  manager: (r) => card(420, 200, 360, 460, 32) + headset(600, 330, 0.75) + lines(480, 560, 3, 240, 28) + card(820, 200, 360, 460, 32) + [0.4, 0.7, 0.55, 0.9].map((h, i) => `<rect x="${870 + i * 75}" y="${600 - h * 300}" width="44" height="${h * 300}" rx="10" fill="${i === 3 ? MINT : AC}"/>`).join(''),
}

function svg(p, w, h) {
  const seed = [...p.slug].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  const r = rng(seed)(); const hue = Math.round(r * 24 - 12)
  const t = topicOf(p.slug)
  const flip = seed % 2 ? `translate(1600,0) scale(-1,1)` : ''
  const dots = Array.from({ length: 12 }, (_, i) => Array.from({ length: 22 }, (_, j) => `<circle cx="${40 + j * 72}" cy="${40 + i * 72}" r="2" fill="rgba(255,255,255,0.10)"/>`).join('')).join('')
  return { t, s: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2E1065"/><stop offset="0.55" stop-color="#5B21B6"/><stop offset="1" stop-color="#7C3AED"/></linearGradient>
<radialGradient id="o1"><stop offset="0" stop-color="#A78BFA" stop-opacity="0.55"/><stop offset="1" stop-color="#A78BFA" stop-opacity="0"/></radialGradient>
<radialGradient id="o2"><stop offset="0" stop-color="#6EE7B7" stop-opacity="0.28"/><stop offset="1" stop-color="#6EE7B7" stop-opacity="0"/></radialGradient></defs>
<g><rect width="1600" height="900" fill="url(#g)"/>${dots}
<circle cx="${200 + r * 200}" cy="160" r="420" fill="url(#o1)"/><circle cx="${1400 - r * 150}" cy="780" r="380" fill="url(#o2)"/>
<g transform="${flip}">${card(90, 640, 230, 150, 26, 0.08)}${lines(120, 680, 3, 160, 26, 0.25)}${card(1280, 110, 230, 150, 26, 0.08)}${lines(1310, 150, 3, 160, 26, 0.25)}</g>
<g>${MOTIF[t](r)}</g></g></svg>` }
}

const manifest = []
for (const p of posts) {
  const featured = p.slot === 'featured' || p.id === 398
  const [w, h] = featured ? [1200, 630] : [1600, 900]
  const { t, s } = svg(p, w, h)
  const name = `gcalls-blog-${p.slug.slice(0, 90).replace(/-+$/, '')}-minh-hoa.webp`
  await sharp(Buffer.from(s)).webp({ quality: 82 }).toFile(dir + OD + name)
  manifest.push({ id: p.id, slug: p.slug, topic: t, slot: featured ? 'featured' : 'inline', file: name, w, h, bytes: fs.statSync(dir + OD + name).size })
}
fs.writeFileSync(dir + MF, JSON.stringify(manifest, null, 1))
console.log(manifest.length, 'images', Object.entries(manifest.reduce((a, m) => (a[m.topic] = (a[m.topic] || 0) + 1, a), {})).map((e) => e.join(':')).join(' '), 'max', Math.max(...manifest.map((m) => m.bytes)))
