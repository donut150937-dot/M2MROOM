// LINE Login สำหรับลูกค้า — เพื่อให้ได้ LINE userId ไว้ส่งข้อความแจ้งเตือนผ่าน Messaging API ของที่พัก
// ขั้นตอน: หน้าจองบันทึกข้อมูลที่กรอกไว้ → เปิดหน้าต่าง LINE: /api/public/sites/:slug/line/login?ret=<หน้าจอง>
//          → หน้า LINE → /api/public/line/callback → เด้งไป /line-done ของเว็บจอง (โดเมนเดียวกับหน้าจอง)
//          พร้อม lineToken (JWT อายุ 1 ชม.) ใน # → /line-done ส่งผลให้หน้าจองผ่าน localStorage แล้วปิดตัวเอง
//          ปิดไม่ได้ (มือถือเปิดเป็นแท็บใหม่ / เปิดในหน้าเดิม) → กลับไปหน้าจองเดิม แล้วหน้าจองดึงข้อมูลที่กรอกไว้คืนมา
// ที่พักต้องตั้งค่า: LINE Login channel (Channel ID + Secret, ลงทะเบียน Callback URL)
//                  และ Messaging API channel (Channel access token) ที่ลิงก์กับ Login channel เดียวกัน
import jwt from 'jsonwebtoken';
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { config } from '../config.js';
import { HTML_LANG, cleanLang, tr } from '../lib/i18n.js';

const CALLBACK = () => config.apiUrl + '/api/public/line/callback';

// หน้ากลับ: ต้องเป็น path ในเว็บจองของที่พักนี้เท่านั้น (กันพาไปเว็บอื่น)
export const safeRet = (slug, ret) => {
  const r = String(ret || '');
  return r.startsWith('/h/' + slug + '/') && !/[\s\\]/.test(r) && r.length < 600 ? r : '/h/' + slug;
};

// รหัสล็อกห้อง (holdKey) ฝากไปกับ state แบบเข้ารหัส: กลับมาหน้าไหนก็ใช้ห้องที่ล็อกไว้ต่อได้ · ไม่เปิดเผยใน URL ที่ผ่าน LINE
const encKey = () => createHash('sha256').update('hold:' + config.jwtSecret).digest();
export function sealHold(hk) {
  if (!hk) return '';
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', encKey(), iv);
  const out = Buffer.concat([c.update(String(hk).slice(0, 64), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), out]).toString('base64url');
}
export function openHold(v) {
  try {
    const b = Buffer.from(String(v || ''), 'base64url');
    const d = createDecipheriv('aes-256-gcm', encKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return ''; }
}

// link = ลิงก์เชื่อม LINE ของการจองที่หลังบ้านสร้าง (services/lineLink.js)
export function lineLoginUrl(slug, channelId, ret, hk, lang = 'th', link = '') {
  const state = jwt.sign({ slug, ret: safeRet(slug, ret), n: randomBytes(6).toString('hex'), ...(hk ? { h: sealHold(hk) } : {}), ...(link ? { b: link } : {}), ...(lang !== 'th' ? { l: lang } : {}) }, config.jwtSecret, { expiresIn: '15m' });
  const q = new URLSearchParams({
    response_type: 'code', client_id: channelId, redirect_uri: CALLBACK(), state,
    scope: 'profile openid', bot_prompt: 'aggressive', // ชวนเพิ่ม OA เป็นเพื่อน (จำเป็นเพื่อรับข้อความ)
    ...(lang !== 'th' ? { ui_locales: HTML_LANG[lang] } : {}), // หน้า LINE เป็นภาษาเดียวกับหน้าจอง
  });
  return 'https://access.line.me/oauth2/v2.1/authorize?' + q;
}

export function readState(state) {
  try { return jwt.verify(String(state || ''), config.jwtSecret); } catch { return null; }
}

// แลก code เป็นข้อมูลผู้ใช้ LINE → { uid, name, pic } · wantFriend = ถามด้วยว่าเพิ่ม OA เป็นเพื่อนแล้วหรือยัง (friend: true/false/undefined ถ้าไม่ทราบ)
export async function exchangeCode(code, channelId, channelSecret, wantFriend = false) {
  const tr = await fetch('https://api.line.me/oauth2/v2.1/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK(), client_id: channelId, client_secret: channelSecret }),
  });
  if (!tr.ok) throw new Error('LINE token ' + tr.status);
  const { access_token } = await tr.json();
  const pr = await fetch('https://api.line.me/v2/profile', { headers: { Authorization: 'Bearer ' + access_token } });
  if (!pr.ok) throw new Error('LINE profile ' + pr.status);
  const p = await pr.json();
  let friend;
  if (wantFriend) {
    try {
      const fr = await fetch('https://api.line.me/friendship/v1/status', { headers: { Authorization: 'Bearer ' + access_token } });
      if (fr.ok) friend = (await fr.json()).friendFlag;
    } catch { /* ไม่ทราบ */ }
  }
  return { uid: p.userId, name: p.displayName, pic: String(p.pictureUrl || '').startsWith('https://') ? p.pictureUrl : '', friend };
}

export function signLineToken(slug, uid, name, pic = '') {
  return jwt.sign({ slug, uid, name, pic, k: 'line' }, config.jwtSecret, { expiresIn: '1h' });
}
export function verifyLineToken(token, slug) {
  try {
    const p = jwt.verify(String(token || ''), config.jwtSecret);
    return p.k === 'line' && p.slug === slug && p.uid ? p : null;
  } catch { return null; }
}

// หน้า HTML เล็ก ๆ: ส่งผลไปหน้า /line-done ของเว็บจอง (โดเมนเดียวกับหน้าจอง) ซึ่งจะพากลับไปที่การจองเดิม
export function callbackPage(payload) {
  const url = config.appUrl + '/line-done#' + encodeURIComponent(JSON.stringify(payload));
  const L = tr(cleanLang(payload.lang));
  const js = JSON.stringify(url).replace(/</g, '\\u003c');
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>LINE</title>
<body style="font-family:sans-serif;text-align:center;padding:40px">
<p>${payload.error ? L('เชื่อมต่อ LINE ไม่สำเร็จ') : L('เชื่อมต่อ LINE แล้ว')} ${L('กำลังกลับไปหน้าจอง…')}</p>
<p><a href="${url.replace(/"/g, '&quot;')}">${L('กดที่นี่ ถ้ายังไม่กลับไปหน้าจอง')}</a></p>
<script>location.replace(${js});</script></body>`;
}
