// การตั้งค่า LINE ของที่พัก — ใช้ร่วมกันทั้งหลังบ้านที่พักและ Super Admin
//
//   Messaging API  : Channel ID + Channel secret → ระบบขอ access token จาก LINE เอง (อายุ 15 นาที, cache ไว้)
//                    ใช้ส่งข้อความถึงลูกค้า · ชื่อ OA (@xxxx) ดึงจาก LINE อัตโนมัติ
//   LINE Login     : Channel ID + Channel secret → ให้ลูกค้าเชื่อมบัญชี LINE ตอนจอง (ได้ userId สำหรับส่งข้อความ)
//
// รองรับ Channel access token แบบเดิม (lineChannelToken) ของที่พักที่ตั้งไว้ก่อนหน้าด้วย
import { bad, str } from '../lib/http.js';
import { config } from '../config.js';

export const lineCallbackUrl = () => config.apiUrl + '/api/public/line/callback';

const hasMessaging = (n) => !!((n.lineMsgChannelId && n.lineMsgSecret) || n.lineChannelToken);
const hasLogin = (n) => !!(n.lineLoginChannelId && n.lineLoginSecret);
export const lineReady = (n) => !!(n.line && hasMessaging(n));
export const lineLoginReady = (n) => !!(lineReady(n) && hasLogin(n));

// ---------- access token (stateless, อายุ 15 นาที) ----------
const tokenCache = new Map(); // channelId -> { token, exp }
async function issueToken(channelId, secret) {
  const hit = tokenCache.get(channelId);
  if (hit && hit.secret === secret && hit.exp > Date.now() + 60000) return hit.token;
  const r = await fetch('https://api.line.me/oauth2/v3/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: channelId, client_secret: secret }),
  });
  if (!r.ok) throw new Error(r.status === 400 ? 'Messaging API Channel ID หรือ Channel secret ไม่ถูกต้อง' : `LINE ตอบกลับ ${r.status}`);
  const b = await r.json();
  tokenCache.set(channelId, { token: b.access_token, secret, exp: Date.now() + (b.expires_in || 900) * 1000 });
  return b.access_token;
}

/** access token สำหรับส่งข้อความของที่พัก (หรือ '' ถ้ายังไม่ได้ตั้งค่า) */
export async function lineAccessToken(n) {
  if (n.lineMsgChannelId && n.lineMsgSecret) return issueToken(n.lineMsgChannelId, n.lineMsgSecret);
  return n.lineChannelToken || '';
}

/** ลูกค้าเพิ่ม OA เป็นเพื่อนอยู่ไหม → true / false / null (ไม่ทราบ) */
export async function isFriend(n, userId) {
  if (!lineReady(n) || !userId) return null;
  try {
    const r = await fetch('https://api.line.me/v2/bot/profile/' + encodeURIComponent(userId), { headers: { Authorization: 'Bearer ' + await lineAccessToken(n) } });
    return r.ok ? true : r.status === 404 ? false : null;
  } catch { return null; }
}

/** ทดสอบ Messaging API → { ok, name, basicId } หรือ { ok:false, error } */
export async function testLineMessaging(n) {
  if (!hasMessaging(n)) return { ok: false, error: 'กรอก Messaging API Channel ID และ Channel secret ก่อน' };
  try {
    const token = await lineAccessToken(n);
    const r = await fetch('https://api.line.me/v2/bot/info', { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401) return { ok: false, error: 'ข้อมูล Messaging API ไม่ถูกต้องหรือหมดอายุ' };
    if (!r.ok) return { ok: false, error: `LINE ตอบกลับ ${r.status}` };
    const b = await r.json();
    return { ok: true, name: b.displayName, basicId: b.basicId };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * รวมค่าที่ส่งมากับค่าปัจจุบัน (ช่อง secret เว้นว่าง = ใช้ค่าเดิม · lineClear = ลบรหัสทั้งหมด)
 * ถ้าตั้ง Messaging API ไว้ จะทดสอบกับ LINE และดึงชื่อ OA มาเก็บอัตโนมัติ
 */
export async function mergeLineSettings(cur, n) {
  const keep = (k, max) => (n.lineClear ? '' : str(n[k], max) || cur[k] || '');
  const out = {
    line: !!n.line,
    lineMsgChannelId: str(n.lineMsgChannelId, 20),
    lineMsgSecret: keep('lineMsgSecret', 100),
    lineLoginChannelId: str(n.lineLoginChannelId, 20),
    lineLoginSecret: keep('lineLoginSecret', 100),
    lineChannelToken: n.lineClear ? '' : cur.lineChannelToken || '',
    lineOA: cur.lineOA || '',
  };
  for (const [k, label] of [['lineMsgChannelId', 'Messaging API'], ['lineLoginChannelId', 'LINE Login']]) {
    if (out[k] && !/^\d{6,15}$/.test(out[k])) throw bad(`${label} Channel ID ต้องเป็นตัวเลข`);
  }
  if (out.lineMsgChannelId && !out.lineMsgSecret) throw bad('กรอก Messaging API Channel secret');
  if (out.lineLoginChannelId && !out.lineLoginSecret) throw bad('กรอก LINE Login Channel secret');
  if (out.line && !hasMessaging(out)) throw bad('กรอก Messaging API Channel ID และ Channel secret เพื่อส่งข้อความทาง LINE');
  if (out.line && !hasLogin(out)) throw bad('กรอก LINE Login Channel ID และ Channel secret เพื่อให้ลูกค้าเชื่อมบัญชี LINE ตอนจอง');
  if (out.line && hasMessaging(out)) {
    const t = await testLineMessaging(out);
    if (!t.ok) throw bad(t.error);
    out.lineOA = t.basicId || out.lineOA;
  } else if (n.lineClear) out.lineOA = '';
  out.lineConnected = lineReady(out);
  return out;
}

// ไม่ส่งรหัสลับออกไปหน้าเว็บ — บอกแค่ว่าตั้งไว้แล้วหรือยัง
export function maskLine(n) {
  const { lineChannelToken, lineLoginSecret, lineMsgSecret, ...rest } = n;
  return {
    ...rest,
    lineMsgSecretSet: !!lineMsgSecret, lineLoginSecretSet: !!lineLoginSecret, lineLegacyToken: !!lineChannelToken,
    lineReady: lineLoginReady(n),
  };
}

/** ทดสอบจากหน้าตั้งค่า: ใช้ค่าที่เพิ่งกรอก ถ้าไม่กรอกใช้ค่าที่บันทึกไว้ */
export function testWith(cur, body = {}) {
  const id = str(body.lineMsgChannelId, 20) || cur.lineMsgChannelId;
  const secret = str(body.lineMsgSecret, 100) || (id === cur.lineMsgChannelId ? cur.lineMsgSecret : '');
  return testLineMessaging({ lineMsgChannelId: id, lineMsgSecret: secret, lineChannelToken: id ? '' : cur.lineChannelToken });
}
