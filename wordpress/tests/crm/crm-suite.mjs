#!/usr/bin/env node
// Gcalls CRM 0.1.0 integration suite against a real WordPress (Playground) with
// tests/crm/gcalls-crm-harness.php mounted as a mu-plugin. Exit code = failures.
// Usage: node wordpress/tests/crm/crm-suite.mjs [baseUrl]
import { createHash, randomInt, randomUUID } from 'node:crypto';

const BASE = process.argv[2] || 'http://127.0.0.1:9851';
const HOST = new URL(BASE).host;
const results = [];
// Playground auto-login redirects until this marker is present; it keeps every request anonymous.
const COOKIE = { cookie: 'playground_auto_login_already_happened=1' };
const get = (path) => fetch(BASE + path, { headers: COOKIE, redirect: 'manual', signal: AbortSignal.timeout(30000) });

// ---- PII-safe output. Every printed line goes through say() (captured for the output control),
// and every failure detail through redact(): findings carry only source/type/count/3-char prefix/marker code.
// Per-run scanner-control markers. Email/secret shapes are mirrored by gcrmt_markers() in the harness.
const MK = (() => { const run = randomUUID().replace(/-/g, '').slice(0, 12); return { run, email: `zq${run}@ctl.invalid`, phone: `09${randomInt(10000000, 100000000)}`, secret: `ctlsecret-${run}-k` }; })();
const MARKER_NEEDLES = [{ type: 'email', value: MK.email }, { type: 'phone', value: MK.phone }, { type: 'secret', value: MK.secret }];
// Fixture identities this suite submits. Strong needles are scanned for in HTTP responses and suite output.
const FIXTURE_NEEDLES = [
  ['email', 'crm-test@example.test'], ['email', 'leak@example.test'], ['email', 'old@example.test'], ['email', 'noscope@example.test'], ['email', 'someone@example.com'],
  ['phone', '0912345678'], ['phone', '0999000111'],
  ['pii', 'GCALLS CRM TEST'], ['pii', 'Nguyễn Văn A'], ['pii', 'Trần Thị Bích Ngọc'],
  ['secret', 'SHOULD-NEVER-LEAK'],
].map(([type, value]) => ({ type, value }));
const ALL_NEEDLES = [...FIXTURE_NEEDLES, ...MARKER_NEEDLES];
// Weak fixture strings (too generic to scan for) are still masked when they appear in a detail.
const MASK_ONLY = [['pii', 'Cần tư vấn tổng đài'], ['pii', 'Xin chào'], ['pii', 'Test Co'], ['pii', 'Mới Co']].map(([type, value]) => ({ type, value }));

const mcode = (v) => 'm' + createHash('sha256').update(String(v).toLowerCase()).digest('hex').slice(0, 8);
const pre3 = (type, v) => (type === 'phone' ? String(v).replace(/\D/g, '').slice(-9, -6) : String(v).slice(0, 3));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Mirrors gcrmt_scan_blob(): phones match on their last 9 digits with separators removed.
function scanText(source, text, needles) {
  const lower = String(text ?? '').toLowerCase();
  const flat = lower.replace(/[\s.\-+()]/g, '');
  const hits = [];
  for (const { type, value } of needles) {
    const v = String(value).toLowerCase();
    if (!v) continue;
    const tail = v.replace(/\D/g, '').slice(-9);
    const n = type === 'phone' && tail.length === 9 ? flat.split(tail).length - 1 : lower.split(v).length - 1;
    if (n) hits.push({ source, type, count: n, prefix: pre3(type, v), marker: mcode(v) });
  }
  return hits;
}

const KNOWN = [...ALL_NEEDLES, ...MASK_ONLY].filter((n) => n.type !== 'phone').sort((a, b) => b.value.length - a.value.length);
function redactStr(s) {
  let t = String(s);
  for (const { type, value } of KNOWN) t = t.replace(new RegExp(reEsc(value), 'gi'), `‹${type}:${pre3(type, value)}›`);
  t = t.replace(/\b(Bearer|Basic)\s+[^\s"',;]+/gi, '$1 ‹secret›');
  t = t.replace(/((?:api[_-]?key|access[_-]?token|tenant_access_token|client_secret|app_secret|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi, '$1‹secret›');
  t = t.replace(/\b(?:pat-[\w-]+|ctlsecret-[\w-]+|[\w-]*SHOULD-NEVER-LEAK[\w-]*)/gi, '‹secret›');
  t = t.replace(/\?([^\s"'#<>]+)/g, (_, q) => '?' + q.split('&').map((p) => p.split('=')[0].slice(0, 24) + '=‹q›').join('&'));
  t = t.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => `‹email:${m.slice(0, 3)}›`);
  t = t.replace(/\+?\d[\d\s.\-()]{7,}\d/g, (m) => { const dg = m.replace(/\D/g, ''); return dg.length >= 9 && !/^\d{4}-\d{2}-\d{2}/.test(m) ? `‹phone:${dg.slice(-9, -6)}›` : m; });
  return t;
}
const BODY_KEYS = new Set(['message', 'body', 'html', 'text', 'hs_note_body', 'content']);
function redact(v, depth = 0, key = '') {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return BODY_KEYS.has(key) ? `‹body:${v.length}c›` : redactStr(v);
  if (typeof v !== 'object') return redactStr(String(v));
  if (depth > 6) return '‹deep›';
  if (v instanceof Headers) return '‹headers›';
  // j() results: keep status + error code + field codes, drop the response body.
  if ('status' in v && 'json' in v && 'headers' in v) return redact({ status: v.status, code: v.json?.code, fields: v.json?.fields }, depth + 1);
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redact(x, depth + 1, key));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redact(x, depth + 1, k)]));
}
const safeDetail = (d) => { try { return redactStr(JSON.stringify(redact(d)) ?? '').slice(0, 300); } catch { return '‹unprintable›'; } };
const OUT = [];
const say = (line) => { OUT.push(line); console.log(line); };
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); say(`${ok ? 'PASS' : 'FAIL'}  ${redactStr(name)}${ok ? '' : '  ' + safeDetail(detail)}`); };
// Public (anonymous) response bodies, for the clean HTTP control.
const PUBLIC = [];

const j = async (method, path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...COOKIE, ...headers }, redirect: 'manual', signal: AbortSignal.timeout(30000), body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text().catch(() => '');
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
};
const pubText = (r) => (r.json ? JSON.stringify(r.json) : r.text);
const state = (s) => j('POST', '/wp-json/gcalls-crm-test/v1/state', s);
const call = (fn, extra = {}) => j('POST', '/wp-json/gcalls-crm-test/v1/call', { fn, ...extra }).then((r) => r.json);
const dump = () => j('GET', '/wp-json/gcalls-crm-test/v1/dump').then((r) => r.json);
const ORIGIN = { origin: BASE };

const FLAGS_ON = { flag_email: true, flag_thankyou: true, flag_lark: true, flag_public_form: true, flag_hubspot: true, flag_pii_delete: true, flag_lark_notify: false,
  smtp_host: 'smtp.example.test', smtp_username: 'info@gcalls.co', privacy_url: '/chinh-sach-bao-mat/', allowed_origins: '' };

const lead = (over = {}) => ({
  submission_uuid: randomUUID(),
  full_name: 'GCALLS CRM TEST', phone: '0912 345 678', email: 'crm-test@example.test',
  company: 'Test Co', job_title: 'QA', interested_products: ['gcalls_plus_webphone'], message: 'Cần tư vấn tổng đài.',
  consent: true, website: '', form_opened_at: Date.now() - 20000,
  attribution: {
    first_landing_page: `${BASE}/gcalls-plus/?utm_source=facebook&utm_medium=cpc&email=leak@example.test`,
    first_referrer: 'https://www.facebook.com/', first_touch_at: new Date(Date.now() - 3600e3).toISOString(),
    first_utm: { utm_source: 'facebook', utm_medium: 'cpc', utm_campaign: 'first_c' },
    form_page_url: `${BASE}/lien-he/?utm_campaign=test_c&phone=0912345678`, form_page_title: 'Liên hệ',
    cta_id: 'contact.form.submit', cta_location: 'contact_page', referrer_url: `${BASE}/gcalls-plus/`,
    utm_source: 'facebook', utm_medium: 'cpc', utm_campaign: 'test_c', utm_content: 'ad1', utm_term: 'tong dai',
    gclid: '', fbclid: 'fb.1.abc', device_type: 'desktop',
  },
  ...over,
});
const submit = (body, headers = ORIGIN) => j('POST', '/wp-json/gcalls-crm/v1/leads', body, headers).then((r) => { PUBLIC.push(pubText(r)); return r; });

async function main() {
  await call('activate');
  await call('seed_privacy');
  await state({ reset: true, settings: { ...FLAGS_ON, flag_public_form: false }, lark_mode: 'ok', hs_mode: 'ok', mail_mode: 'ok', ip: '203.0.113.10' });

  // ---- feature flag OFF by default path
  let r = await submit(lead());
  check('public form OFF → 503 form_disabled, nothing stored', r.status === 503 && r.json?.code === 'form_disabled' && (await dump()).leads.length === 0, r);

  await state({ settings: { ...FLAGS_ON, privacy_url: '/khong-ton-tai/' } });
  r = await submit(lead());
  check('privacy page 404 → form stays closed', r.status === 503 && r.json?.code === 'privacy_policy_missing', r);

  // ---- privacy_url resolution (Task 1D). Config = the window.gcallsCrmForm the page prints.
  r = await call('defaults');
  check('defaults: every feature flag OFF (public form OFF by default)', r?.flags?.flag_public_form === false && Object.values(r?.flags || {}).length >= 7 && Object.values(r.flags).every((v) => v === false), r?.flags);
  const formCfg = async () => {
    const h = await get('/').then((x) => x.text()).catch(() => '');
    const m = h.match(/window\.gcallsCrmForm=(\{.*?\});<\/script>/s);
    try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
  };
  await state({ settings: { ...FLAGS_ON, flag_public_form: false } });
  let cfg = await formCfg();
  check('privacy_url: flag OFF → page config enabled=false', cfg?.enabled === false, { enabled: cfg?.enabled });
  const POLICY = `${BASE}/chinh-sach-bao-mat/`;
  const HTTPS_SAME = `https://${HOST}/chinh-sach-bao-mat/`;
  for (const [label, url, href] of [
    ['relative /path/', '/chinh-sach-bao-mat/', POLICY],
    ['relative without leading slash', 'chinh-sach-bao-mat/', POLICY],
    ['absolute same site (site scheme) kept as-is', POLICY, POLICY],
    ['absolute HTTPS same host kept as-is, no domain prepended', HTTPS_SAME, HTTPS_SAME],
    ['absolute HTTPS external host', 'https://privacy.example/chinh-sach-bao-mat/', null],
    ['protocol-relative external host', '//privacy.example/chinh-sach-bao-mat/', null],
    ['same host, other port', `http://${new URL(BASE).hostname}:1/chinh-sach-bao-mat/`, null],
    ['javascript: scheme', 'javascript:alert(1)', null],
    ['credentials in URL', `https://u:p@${HOST}/chinh-sach-bao-mat/`, null],
    ['dot-segment path', '/../chinh-sach-bao-mat/', null],
    ['unpublished (draft) policy page', '/chinh-sach-nhap/', null],
    ['empty', '', null],
  ]) {
    await state({ settings: { ...FLAGS_ON, privacy_url: url } });
    cfg = await formCfg();
    r = await submit(lead());
    const ok = href
      ? cfg?.enabled === true && cfg.privacyUrl === href && r.status === 201
      : cfg?.enabled === false && cfg?.privacyUrl === null && r.status === 503 && r.json?.code === 'privacy_policy_missing';
    check(`privacy_url ${label} → ${href ? 'form open, link exact' : 'form stays closed, no link'}`, ok, { enabled: cfg?.enabled, link_ok: href ? cfg?.privacyUrl === href : cfg?.privacyUrl === null, status: r.status, code: r.json?.code });
  }
  await state({ reset: true, settings: FLAGS_ON });

  // ---- validation
  for (const [k, v, code] of [['email', '', 'required'], ['phone', '', 'required'], ['consent', false, 'required'], ['email', 'a@b\r\nBcc: x@y.z', 'invalid'], ['phone', '12345', 'invalid'], ['submission_uuid', 'nope', 'invalid']]) {
    r = await submit(lead({ [k]: v }));
    check(`validation ${k}=${JSON.stringify(v)} → 400 ${code}`, r.status === 400 && r.json?.fields?.[k] === code, r.json);
  }
  r = await submit({ ...lead(), is_admin: true });
  check('unknown field → 400', r.status === 400 && r.json?.fields?._ === 'unknown_field', r.json);
  r = await submit(lead(), { origin: 'https://evil.example' });
  check('foreign Origin → 403', r.status === 403, r.json);
  r = await submit(lead(), {});
  check('no Origin/Referer → 403', r.status === 403, r.json);
  r = await submit(lead({ message: 'x'.repeat(13000) }));
  check('oversized body → 413', r.status === 413, r.status);
  check('validation stored nothing', (await dump()).leads.length === 0);

  // ---- happy path + sanitization + attribution
  const L1 = lead({ full_name: '<b>Nguyễn Văn</b> A\r\nBcc: x@y.z', company: '<script>alert(1)</script>Công ty', message: 'Xin chào <img src=x onerror=alert(1)>\nDòng 2' });
  r = await submit(L1);
  check('submit → 201 + redirect /cam-on-dang-ky/ without PII', r.status === 201 && r.json.redirect.endsWith('/cam-on-dang-ky/') && !/[?&]/.test(r.json.redirect), r.json);
  check('response carries no PII', !JSON.stringify(r.json).includes('example.test') && !JSON.stringify(r.json).includes('0912'), r.json);
  await call('run_jobs');
  let d = await dump();
  let row = d.leads[0];
  check('lead stored in custom table', d.leads.length === 1 && /^GC-\d{6}-[A-Z2-9]{5}$/.test(row.lead_code), row);
  check('name: no tags/CRLF', row.full_name === 'Nguyễn Văn A Bcc: x@y.z' && !/[\r\n<>]/.test(row.full_name), row.full_name);
  check('company: script stripped', !/<|script/i.test(row.company), row.company);
  check('message: html stripped, newline kept', !/</.test(row.message) && row.message.includes('\n'), row.message);
  check('phone normalized E.164 + display', row.phone === '+84912345678' && row.phone_display === '0912 345 678', row);
  check('PII query params stripped from URLs', !/email=|phone=/.test(row.first_landing_page + row.form_page_url) && row.form_page_url.includes('utm_campaign=test_c'), [row.first_landing_page, row.form_page_url]);
  check('lead_source = Facebook (UTM first)', row.lead_source === 'Facebook', row.lead_source);
  check('first-touch kept separately', row.first_source === 'Facebook' && JSON.parse(row.first_utm).utm_campaign === 'first_c' && row.first_touch_at, row);
  check('cta_id/cta_location stored', row.cta_id === 'contact.form.submit' && row.cta_location === 'contact_page', row);
  check('no raw IP anywhere', !JSON.stringify(d).includes('203.0.113.10'));
  check('email sent to customer', row.customer_email_status === 'sent' && d.mail.length === 1, row.customer_email_status);
  const m = d.mail[0] || {};
  check('email subject fixed, no PII', m.subject === 'Gcalls đã nhận đăng ký tư vấn của bạn');
  check('email body has code + product, no phone/message', m.message?.includes(row.lead_code) && m.message.includes('Gcalls Plus Webphone') && !m.message.includes('0912') && !m.message.includes('Xin chào'), m.message);
  check('email Reply-To socialgcalls@gmail.com', JSON.stringify(m.headers).includes('Reply-To: socialgcalls@gmail.com'), m.headers);
  check('Lark record created with lead fields', row.lark_sync_status === 'synced' && d.lark_records[row.lark_record_id]?.fields['Mã lead'] === row.lead_code && d.lark_records[row.lark_record_id].fields['UTM Campaign'] === 'test_c', d.lark_records);
  check('Lark URL fields use {link,text}', d.lark_records[row.lark_record_id]?.fields['Form Page URL']?.link?.includes('/lien-he/'));
  check('HubSpot NOT called automatically', !d.http.some((h) => h.host === 'api.hubapi.com'));

  // ---- replay of the same submission
  r = await submit(L1);
  check('same submission_uuid replay → 200 replay, same code', r.status === 200 && r.json.replay === true && r.json.lead_code === row.lead_code, r.json);
  // concurrent replays
  const L2 = lead();
  const conc = await Promise.all(Array.from({ length: 8 }, () => submit(L2)));
  await call('run_jobs');
  d = await dump();
  const codes = new Set(conc.map((x) => x.json?.lead_code));
  check('8 concurrent same-uuid → exactly 1 lead', d.leads.filter((l) => l.submission_uuid === L2.submission_uuid).length === 1 && codes.size === 1 && conc.filter((x) => x.status === 201).length === 1, conc.map((x) => x.status));
  const l2 = d.leads.find((l) => l.submission_uuid === L2.submission_uuid);
  check('…and exactly 1 Lark record', Object.values(d.lark_records).filter((x) => x.fields['Mã lead'] === l2.lead_code).length === 1);
  check('…and exactly 1 email', d.mail.length === 2, d.mail.length);
  check('repeat_count counts earlier registrations', Number(l2.repeat_count) === 1, l2.repeat_count);

  // ---- three separate registrations with the same identity
  await state({ reset: true, settings: FLAGS_ON, ip: '' });
  const three = [];
  for (let i = 0; i < 3; i++) three.push(await submit(lead({ interested_products: [['gcalls_cx'], ['voicebot_ai'], ['qa_qc_center']][i] })));
  await call('run_jobs');
  d = await dump();
  check('3 separate submits same email/phone → 3 leads, 3 codes', d.leads.length === 3 && new Set(d.leads.map((l) => l.lead_code)).size === 3, three.map((x) => x.status));
  check('…3 Lark records', Object.keys(d.lark_records).length === 3);
  check('…repeat_count 0,1,2; none blocked', d.leads.map((l) => +l.repeat_count).join() === '0,1,2' && three.every((x) => x.status === 201));
  check('…repeat is not spam by default', d.leads.every((l) => l.suspected_spam === '0'));
  check('…"Khách đã từng đăng ký" noted', d.events.some((e) => e.event === 'repeat' && e.detail.includes('Khách đã từng đăng ký')) && Object.values(d.lark_records).some((x) => x.fields['Lý do nghi ngờ']?.includes('Khách đã từng đăng ký')));

  // ---- spam is stored, flagged, never dropped
  await state({ reset: true, settings: FLAGS_ON, ip: '198.51.100.7' });
  r = await submit(lead({ website: 'http://spam.example' }));
  check('honeypot → still 201 (stored)', r.status === 201, r.json);
  r = await submit(lead({ form_opened_at: Date.now() + 2000 }));
  check('filled in <3s → stored', r.status === 201);
  r = await submit(lead({ full_name: 'Buy http://x.example now', message: 'http://a http://b http://c' }));
  check('invalid pattern → stored', r.status === 201);
  for (let i = 0; i < 4; i++) await submit(lead());
  await call('run_jobs');
  d = await dump();
  check('7 spammy submits → 7 leads kept', d.leads.length === 7, d.leads.length);
  check('honeypot flagged', d.leads[0].honeypot_triggered === '1' && d.leads[0].suspected_spam === '1' && d.leads[0].spam_reasons.includes('honeypot'), d.leads[0]);
  check('rapid flagged', d.leads[1].rapid_submission === '1');
  check('invalid pattern flagged', d.leads[2].invalid_pattern === '1' && d.leads[2].spam_reasons.includes('name_has_link_or_markup'));
  check('burst from one requester flagged rapid', d.leads[6].rapid_submission === '1' && d.leads[6].spam_reasons.includes('many_submissions_10min'), d.leads[6].spam_reasons);
  check('spam visible in Lark as "Nghi ngờ spam"', Object.values(d.lark_records).some((x) => x.fields['Trạng thái xử lý'] === 'Nghi ngờ spam' && x.fields['Nghi ngờ spam'] === true));
  check('rate table holds only hashes', !JSON.stringify(d).includes('198.51.100.7'));

  // ---- failure isolation
  await state({ reset: true, settings: { ...FLAGS_ON, smtp_host: '' }, ip: '' });
  r = await submit(lead());
  await call('run_jobs');
  d = await dump();
  check('SMTP not configured → lead+Lark+thank-you OK, email failed(smtp_not_configured), no PHP mail()', r.status === 201 && d.leads[0].customer_email_status === 'failed' && d.leads[0].customer_email_error_code === 'smtp_not_configured' && d.mail.length === 0 && d.leads[0].lark_sync_status === 'synced', d.leads[0]);
  await state({ settings: FLAGS_ON, mail_mode: 'fail' });
  r = await submit(lead());
  d = await dump();
  check('SMTP send fails → 201 still, status failed', r.status === 201 && d.leads[1].customer_email_status === 'failed', d.leads[1]?.customer_email_status);
  await state({ mail_mode: 'ok' });
  r = await call('resend', { id: +d.leads[1].id });
  d = await dump();
  check('admin resend email → sent', r.ok && d.leads[1].customer_email_status === 'sent');

  for (const mode of ['500', 'timeout', 'auth']) {
    await state({ reset: true, settings: FLAGS_ON, lark_mode: mode });
    r = await submit(lead());
    await call('run_jobs');
    d = await dump();
    check(`Lark ${mode} → lead 201, email sent, lark failed + job retry`, r.status === 201 && d.leads[0].customer_email_status === 'sent' && d.leads[0].lark_sync_status === 'failed' && d.jobs[0].status === 'retry', { s: d.leads[0].lark_sync_status, e: d.leads[0].lark_error_code, j: d.jobs[0] });
  }
  for (let i = 0; i < 8; i++) await call('run_jobs');
  d = await dump();
  check('Lark retries are bounded (job → failed after 6)', d.jobs[0].status === 'failed' && +d.jobs[0].attempts === 6, d.jobs[0]);
  await state({ lark_mode: 'ok' });
  await j('POST', '/wp-json/gcalls-crm-test/v1/call', { fn: 'run_jobs' });

  // Lost response: Lark created a record but we never got the id → search by Mã lead, no duplicate
  await state({ reset: true, settings: FLAGS_ON, lark_mode: 'lost_response' });
  await submit(lead());
  await call('run_jobs');
  await call('run_jobs');
  d = await dump();
  check('Lark lost response → found by Mã lead, still 1 record', Object.keys(d.lark_records).length === 1 && d.leads[0].lark_sync_status === 'synced' && d.leads[0].lark_record_id === Object.keys(d.lark_records)[0], { recs: Object.keys(d.lark_records), l: d.leads[0].lark_record_id });

  // Notification
  await state({ reset: true, settings: { ...FLAGS_ON, flag_lark_notify: true } });
  await submit(lead());
  await call('run_jobs'); await call('run_jobs');
  d = await dump();
  check('notification sent without full email/phone', d.notify.length === 1 && !d.notify[0].includes('example.test') && !d.notify[0].includes('0912') && d.notify[0].includes(d.leads[0].lead_code), d.notify);
  await state({ reset: true, settings: { ...FLAGS_ON, flag_lark_notify: true }, notify_mode: 'fail' });
  await submit(lead());
  await call('run_jobs'); await call('run_jobs');
  d = await dump();
  check('notification failure → Lark record still synced', d.leads[0].lark_sync_status === 'synced' && d.notify.length === 0);
  await state({ notify_mode: 'ok' });

  // ---- HubSpot
  await state({ reset: true, settings: FLAGS_ON, hs_mode: 'ok' });
  await submit(lead()); await submit(lead());
  await call('run_jobs');
  d = await dump();
  const [h1, h2] = d.leads;
  check('PII delete locked before HubSpot', (await call('trash', { id: +h1.id })).err === 'hubspot_not_complete');
  r = await call('hubspot', { id: +h1.id });
  check('HubSpot sync → complete', r.ok && r.status === 'complete', r);
  r = await call('hubspot', { id: +h1.id });
  await call('hubspot', { id: +h2.id });
  await call('run_jobs');
  d = await dump();
  check('same email → 1 HubSpot contact', Object.keys(d.hs_contacts).length === 1);
  check('2 registrations → 2 notes; retry did not duplicate', Object.keys(d.hs_notes).length === 2, d.hs_notes);
  check('contact+note ids stored', d.leads.every((l) => l.hubspot_contact_id && l.hubspot_note_id));
  check('Lark mirrored HubSpot status', Object.values(d.lark_records).every((x) => x.fields['HubSpot Status'] === 'complete'));
  {
    const c = Object.values(d.hs_contacts)[0].properties;
    check('new contact: gcalls_full_name = full name, split firstname/lastname', c.gcalls_full_name === 'GCALLS CRM TEST' && c.firstname === 'TEST' && c.lastname === 'GCALLS CRM', c);
  }
  // existing contact (created outside the website) keeps its names/phone
  await state({ hs_contacts: { 'old@example.test': { id: '7001', properties: { email: 'old@example.test', firstname: 'Anh', lastname: 'Nguyễn', phone: '0999000111', company: '' } } } });
  await submit(lead({ email: 'old@example.test', full_name: 'Trần Thị Bích Ngọc', company: 'Mới Co' })); await call('run_jobs');
  d = await dump();
  r = await call('hubspot', { id: +d.leads.at(-1).id });
  d = await dump();
  {
    const c = d.hs_contacts['old@example.test'].properties;
    check('existing contact: firstname/lastname/phone NOT overwritten', r.status === 'complete' && c.firstname === 'Anh' && c.lastname === 'Nguyễn' && c.phone === '0999000111', { r, c });
    check('existing contact: gcalls_full_name always written, empty company filled', c.gcalls_full_name === 'Trần Thị Bích Ngọc' && c.company === 'Mới Co', c);
    check('existing contact: id reused, no new contact', d.leads.at(-1).hubspot_contact_id === '7001' && Object.keys(d.hs_contacts).length === 1, { id: d.leads.at(-1).hubspot_contact_id, n: Object.keys(d.hs_contacts) });
  }
  await state({ settings: { flag_hubspot_overwrite_names: true } });
  await submit(lead({ email: 'old@example.test', full_name: 'Trần Thị Bích Ngọc' })); await call('run_jobs');
  d = await dump();
  r = await call('hubspot', { id: +d.leads.at(-1).id });
  d = await dump();
  {
    const c = d.hs_contacts['old@example.test'].properties;
    check('owner-approved overwrite → firstname/lastname replaced (phone still kept)', c.firstname === 'Ngọc' && c.lastname === 'Trần Thị Bích' && c.phone === '0999000111', c);
  }
  await state({ settings: { flag_hubspot_overwrite_names: false } });
  // custom property missing → created once; missing scope → failed before touching the contact
  await call('hs_reset_prop'); await state({ hs_prop: 'missing' });
  r = await call('hs_test');
  check('Kiểm tra HubSpot creates gcalls_full_name when missing', r.ok, r);
  await call('hs_reset_prop'); await state({ hs_prop: 'denied' });
  await submit(lead({ email: 'noscope@example.test' })); await call('run_jobs');
  d = await dump();
  r = await call('hubspot', { id: +d.leads.at(-1).id });
  d = await dump();
  check('property cannot be created → failed, no contact written, delete locked', !r.ok && r.status === 'failed' && /property_missing/.test(r.error) && !d.hs_contacts['noscope@example.test'], r);
  await call('hs_reset_prop'); await state({ hs_prop: 'exists' });
  // lost note id: clear it, retry must find the note by code, not create a third
  await state({});
  for (const mode of ['400', '500', 'timeout']) {
    await state({ hs_mode: 'ok' }); await submit(lead()); await call('run_jobs');
    d = await dump(); const x = d.leads.at(-1);
    await state({ hs_mode: mode });
    r = await call('hubspot', { id: +x.id });
    d = await dump();
    const y = d.leads.find((l) => l.id === x.id);
    check(`HubSpot ${mode} → failed, lead+Lark intact, delete locked`, !r.ok && y.hubspot_sync_status === 'failed' && y.full_name && y.lark_sync_status === 'synced' && (await call('trash', { id: +x.id })).err === 'hubspot_not_complete', { r, s: y.hubspot_sync_status });
    check(`HubSpot ${mode} error code holds no PII`, !/@|example/.test(y.hubspot_error_code || ''), y.hubspot_error_code);
  }
  await state({ hs_mode: 'note_fail' });
  await submit(lead()); await call('run_jobs');
  d = await dump(); const pn = d.leads.at(-1);
  r = await call('hubspot', { id: +pn.id });
  check('contact OK + note fails → partial, delete locked', r.status === 'partial' && (await call('trash', { id: +pn.id })).err === 'hubspot_not_complete', r);
  await state({ hs_mode: 'ok' });
  r = await call('hubspot', { id: +pn.id });
  check('retry after partial → complete', r.status === 'complete', r);
  // spam needs manual confirmation
  await submit(lead({ website: 'x' })); await call('run_jobs');
  d = await dump(); const sp = d.leads.at(-1);
  r = await call('hubspot', { id: +sp.id });
  check('suspected spam → HubSpot needs confirmation', !r.ok && r.error === 'spam_confirmation_required', r);
  r = await call('hubspot', { id: +sp.id, spam_confirmed: true });
  check('…with confirmation → complete', r.status === 'complete', r);

  // ---- PII deletion
  d = await dump();
  const del = d.leads.find((l) => l.hubspot_sync_status === 'complete');
  r = await call('trash', { id: +del.id });
  check('trash allowed after full sync', r.err === '', r);
  r = await call('purge', { id: +del.id });
  check('purge before 30 days blocked', r.err === 'retention_window', r);
  r = await call('purge', { id: +del.id, force: true });
  await call('run_jobs');
  d = await dump();
  const pg = d.leads.find((l) => l.id === del.id);
  check('manual purge clears PII columns', r.err === '' && ['full_name', 'email', 'phone', 'company', 'job_title', 'message', 'utm_campaign', 'form_page_url', 'referrer_url', 'email_hash'].every((k) => pg[k] === null) && pg.local_pii_status === 'purged', pg);
  check('purge keeps ids + audit hash', pg.lead_uuid && pg.submission_uuid && pg.lead_code && pg.lark_record_id && pg.hubspot_contact_id && pg.hubspot_note_id && pg.audit_hash && pg.pii_deleted_at);
  check('Lark keeps its data, marked "Đã xóa PII WordPress"', d.lark_records[pg.lark_record_id].fields['Đã xóa PII WordPress'] === true && d.lark_records[pg.lark_record_id].fields['Email'] === 'crm-test@example.test');
  check('HubSpot untouched by purge', Object.keys(d.hs_notes).includes(pg.hubspot_note_id));
  check('audit log PII-free', !/example\.test|0912|\+849|Nguyễn|GCALLS CRM TEST/.test(JSON.stringify(d.audit)), d.audit.map((a) => a.detail));
  check('events PII-free', !/example\.test|0912|\+849|GCALLS CRM TEST/.test(JSON.stringify(d.events)));

  // ---- privacy / REST surface / secrets / caps
  r = await j('GET', '/wp-json/gcalls-crm/v1/leads');
  PUBLIC.push(pubText(r));
  check('no public lead listing (GET → 404)', r.status === 404, r.status);
  r = await j('GET', '/wp-json/gcalls-crm/v1/health');
  PUBLIC.push(pubText(r));
  check('health requires auth', r.status === 401 || r.status === 403, r.status);
  const idx = await j('GET', '/wp-json/');
  check('REST index has only POST /leads publicly', !JSON.stringify(idx.json?.routes?.['/gcalls-crm/v1/leads']?.methods || []).includes('GET'));
  const caps = await call('caps');
  check('administrator has all 6 caps', Object.values(caps.administrator).every(Boolean), caps.administrator);
  check('editor/author/subscriber have none', ['editor', 'author', 'subscriber'].every((ro) => Object.values(caps[ro]).every((v) => !v)), caps);
  d = await dump();
  // Effective logs (ini error_log / WP_DEBUG_LOG / wp-content/debug.log), discovered by the harness, labels only.
  check('effective log sources discovered inside the sandbox, none rejected', d.log_sandbox === true && (d.log_sources || []).includes('php_error_log') && d.log_rejected === 0, { sandbox: d.log_sandbox, sources: d.log_sources, rejected: d.log_rejected });
  const logs = Object.entries(d.logs || {});
  const blob = JSON.stringify({ ...d, logs: undefined }) + logs.map(([, t]) => t).join('\n');
  const secretHits = scanText('dump', blob, [{ type: 'secret', value: 'SHOULD-NEVER-LEAK' }]);
  check('secret scan: no secret in DB/log/http capture', secretHits.length === 0, secretHits);
  const logHits = logs.flatMap(([label, t]) => scanText(`log:${label}`, t, FIXTURE_NEEDLES));
  check('effective PHP/WP logs have no PII or secret', logHits.length === 0, logHits);
  r = await call('pii_scan');
  check(`whole-DB + log scan (${r.tables} tables, ${r.tokens} PII tokens, logs: ${(r.log_sources || []).join('+') || 'none'}): PII only in gcalls_crm_leads, no raw IP, no secret`, r.sandbox === true && r.tokens > 5 && (r.log_sources || []).length >= 1 && r.hits.length === 0, r.hits.slice(0, 10));
  check('no unexpected outbound hosts (loopback cron excluded)', (d.foreign || []).filter((h) => h !== '127.0.0.1' && h !== 'localhost').length === 0, d.foreign);

  // ---- PII scanner controls (Task 1C). Each proves a scanner can SEE what it claims to scan.
  // Harness side: inject → scan → cleanup (finally) → rescan; markers are unique per run and never printed.
  const ctl = (c) => call('pii_control', { case: c, markers: { run: MK.run, phone: MK.phone } });
  const ctlView = (c) => ({ case: c?.case, sandbox: c?.sandbox, logs: c?.log_sources, injected: c?.injected, err: c?.inject_error || c?.code, during: c?.during, cleanup_ok: c?.cleanup_ok });
  const has = (hits, source, type) => (hits || []).some((h) => h.source === source && h.type === type && h.count > 0);
  let c = await ctl('clean');
  check('control CLEAN: never-written markers → 0 hits across DB + effective logs (no false positive on WP data)', c?.sandbox === true && c.log_sources?.length >= 1 && c.during?.hits.length === 0 && c.during?.exempt.length === 0 && c.cleanup_ok === true, ctlView(c));
  c = await ctl('allowed_lead');
  check('control A allowed lead: marker PII in gcalls_crm_leads is exempt (0 forbidden, seen as exempt), cleaned', !c?.inject_error && c?.injected?.rows === 1 && c.during.hits.length === 0 && has(c.during.exempt, 'db:gcalls_crm_leads', 'email') && has(c.during.exempt, 'db:gcalls_crm_leads', 'phone') && c.cleanup_ok === true, ctlView(c));
  c = await ctl('forbidden_db');
  check('control B forbidden DB: marker email in events + marker phone in audit → caught, cleaned', !c?.inject_error && c?.injected?.rows === 2 && has(c.during.hits, 'db:gcalls_crm_events', 'email') && has(c.during.hits, 'db:gcalls_crm_audit', 'phone') && c.cleanup_ok === true, ctlView(c));
  c = await ctl('forbidden_jobs');
  check('control B2 forbidden DB (jobs): marker email + phone in gcalls_crm_jobs → caught in that table only, cleaned', !c?.inject_error && c?.injected?.rows === 2 && has(c.during.hits, 'db:gcalls_crm_jobs', 'email') && has(c.during.hits, 'db:gcalls_crm_jobs', 'phone') && c.during.hits.every((h) => h.source === 'db:gcalls_crm_jobs') && c.cleanup_ok === true, ctlView(c));
  c = await ctl('error_log');
  check('control C effective log: marker written to every discovered log → caught in each, cleaned', (c?.injected?.logs || []).includes('php_error_log') && c.injected.logs.every((l) => has(c.during.hits, `log:${l}`, 'email') && has(c.during.hits, `log:${l}`, 'phone')) && c.cleanup_ok === true, ctlView(c));
  c = await ctl('secret_log');
  const fakeTestLog = `[suite] retry Authorization: Bearer ${MK.secret} api_key=${MK.secret}`;
  check('control F secret log: secret marker in effective log + synthetic test log → caught; masking removes it', (c?.injected?.logs || []).includes('php_error_log') && has(c.during.hits, 'log:php_error_log', 'secret') && c.cleanup_ok === true && has(scanText('testlog:synthetic', fakeTestLog, MARKER_NEEDLES), 'testlog:synthetic', 'secret') && scanText('testlog:masked', redactStr(fakeTestLog), MARKER_NEEDLES).length === 0, ctlView(c));
  const he = await j('POST', '/wp-json/gcalls-crm-test/v1/call', { fn: 'ctl_http_error', markers: { run: MK.run, phone: MK.phone } });
  const heHits = scanText('http:ctl_error', pubText(he), MARKER_NEEDLES);
  check('control D HTTP error response: marker in error body → caught; masked detail is clean', he.status === 502 && has(heHits, 'http:ctl_error', 'email') && has(heHits, 'http:ctl_error', 'phone') && scanText('http:masked', safeDetail({ body: he.json, msg: he.json?.message }), MARKER_NEEDLES).length === 0, { status: he.status, hits: heHits });
  const fakeOut = `FAIL  synthetic  ${JSON.stringify({ email: MK.email, phone: MK.phone })}`;
  check('control E test output: marker in a synthetic (unprinted) output line → caught; masked line is clean', scanText('output:synthetic', fakeOut, MARKER_NEEDLES).length >= 2 && scanText('output:masked', redactStr(fakeOut), MARKER_NEEDLES).length === 0);
  r = await call('pii_scan');
  check('after controls: whole-DB + log scan still clean (controls left nothing behind)', r.sandbox === true && r.hits.length === 0, r.hits.slice(0, 10));

  // ---- thank-you page
  const ty = await get('/cam-on-dang-ky/?email=a@b.c');
  const html = await ty.text();
  PUBLIC.push(html);
  check('thank-you 200 + copy', ty.status === 200 && html.includes('Thông tin đã được tiếp nhận') && html.includes('028 7302 5469'), ty.status);
  check('thank-you noindex', (ty.headers.get('x-robots-tag') || '').includes('noindex') && /noindex/.test(html));
  check('thank-you echoes no query PII', !html.includes('a@b.c'));
  await state({ settings: { flag_thankyou: false } });
  check('thank-you flag OFF → 404', (await get('/cam-on-dang-ky/')).status === 404);
  await state({ settings: FLAGS_ON });
  const sm = await get('/wp-sitemap.xml').then((x) => x.text()).catch(() => '');
  check('thank-you not in sitemap', !sm.includes('cam-on-dang-ky'));

  // ---- Lark provisioning (mock table: only "Text")
  r = await call('provision');
  d = await dump();
  check('provision renames Text → Mã lead and adds all fields', r.ok && d.lark_fields[0].field_name === 'Mã lead' && d.lark_fields.length === 47 && r.before[0].name === 'Text', { ok: r.ok, n: d.lark_fields.length, log: r.log?.filter((x) => !x.endsWith(':ok')) });
  r = await call('provision');
  check('provision is idempotent', r.ok && (await dump()).lark_fields.length === 47);

  // ---- clean positive controls over what this suite itself observed and printed
  const pubHits = scanText('http:public', PUBLIC.join('\n'), ALL_NEEDLES);
  check(`control CLEAN HTTP: ${PUBLIC.length} public responses carry no fixture PII, marker or secret`, PUBLIC.length > 10 && pubHits.length === 0, pubHits);
  const outHits = scanText('output:suite', OUT.join('\n'), ALL_NEEDLES);
  check(`control CLEAN output: ${OUT.length} printed lines carry no fixture PII, marker or secret`, outHits.length === 0, outHits);

  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  process.exit(failed.length);
}
main().catch((e) => { console.error('suite crashed:', redactStr(`${e?.name || 'Error'}: ${e?.message || e}`)); process.exit(99); });
