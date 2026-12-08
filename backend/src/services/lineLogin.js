// LINE Login สำหรับลูกค้า — เพื่อให้ได้ LINE userId ไว้ส่งข้อความแจ้งเตือนผ่าน Messaging API ของที่พัก
// ขั้นตอน: หน้าจองบันทึกข้อมูลที่กรอกไว้ → เปิดหน้าต่าง LINE: /api/public/sites/:slug/line/login?ret=<หน้าจอง>
//          → หน้า LINE → /api/public/line/callback → เด้งไป /line-done ของเว็บจอง (โดเมนเดียวกับหน้าจอง)
//          พร้อม lineToken (JWT อายุ 1 ชม.) ใน # → /line-done ส่งผลให้หน้าจองผ่าน localStorage แล้วปิดตัวเอง
//          ปิดไม่ได้ (มือถือเปิดเป็นแท็บใหม่ / เปิดในหน้าเดิม) → กลับไปหน้าจองเดิม แล้วหน้าจองดึงข้อมูลที่กรอกไว้คืนมา
// ที่พักต้องตั้งค่า: LINE Login channel (Channel ID + Secret, ลงทะเบียน Callback URL)
//                  และ Messaging API channel (Channel access token) ที่ลิงก์กับ Login channel เดียวกัน
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';

const CALLBACK = () => config.apiUrl + '/api/public/line/callback';

// หน้ากลับ: ต้องเป็น path ในเว็บจองของที่พักนี้เท่านั้น (กันพาไปเว็บอื่น)
export const safeRet = (slug, ret) => {
  const r = String(ret || '');
  return r.startsWith('/h/' + slug + '/') && !/[\s\\]/.test(r) && r.length < 600 ? r : '/h/' + slug;
};

export function lineLoginUrl(slug, channelId, ret) {
  const state = jwt.sign({ slug, ret: safeRet(slug, ret), n: randomBytes(6).toString('hex') }, config.jwtSecret, { expiresIn: '15m' });
  const q = new URLSearchParams({
    response_type: 'code', client_id: channelId, redirect_uri: CALLBACK(), state,
    scope: 'profile openid', bot_prompt: 'aggressive', // ชวนเพิ่ม OA เป็นเพื่อน (จำเป็นเพื่อรับข้อความ)
  });
  return 'https://access.line.me/oauth2/v2.1/authorize?' + q;
}

export function readState(state) {
  try { return jwt.verify(String(state || ''), config.jwtSecret); } catch { return null; }
}

// แลก code เป็นข้อมูลผู้ใช้ LINE → { uid, name, pic }
export async function exchangeCode(code, channelId, channelSecret) {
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
  return { uid: p.userId, name: p.displayName, pic: String(p.pictureUrl || '').startsWith('https://') ? p.pictureUrl : '' };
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
  const js = JSON.stringify(url).replace(/</g, '\\u003c');
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>LINE</title>
<body style="font-family:sans-serif;text-align:center;padding:40px">
<p>${payload.error ? 'เชื่อมต่อ LINE ไม่สำเร็จ' : 'เชื่อมต่อ LINE แล้ว'} กำลังกลับไปหน้าจอง…</p>
<p><a href="${url.replace(/"/g, '&quot;')}">กดที่นี่ ถ้ายังไม่กลับไปหน้าจอง</a></p>
<script>location.replace(${js});</script></body>`;
}
