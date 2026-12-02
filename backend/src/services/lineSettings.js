// การตั้งค่า LINE ของที่พัก (Messaging API + LINE Login) — ใช้ร่วมกันทั้งหลังบ้านที่พักและ Super Admin
import { bad, str } from '../lib/http.js';
import { config } from '../config.js';

export const lineCallbackUrl = () => config.apiUrl + '/api/public/line/callback';

/**
 * รวมค่าที่ส่งมากับค่าปัจจุบัน
 * ช่องรหัสลับ (token/secret) เว้นว่าง = ใช้ค่าเดิม · lineClear = ลบทิ้ง
 */
export function mergeLineSettings(cur, n) {
  const out = {
    line: !!n.line,
    lineOA: str(n.lineOA, 60),
    lineLoginChannelId: str(n.lineLoginChannelId, 20),
    lineChannelToken: n.lineClear ? '' : str(n.lineChannelToken, 300) || cur.lineChannelToken || '',
    lineLoginSecret: n.lineClear ? '' : str(n.lineLoginSecret, 100) || cur.lineLoginSecret || '',
  };
  out.lineConnected = !!out.lineOA && !!(n.lineConnected ?? cur.lineConnected);
  if (out.lineLoginChannelId && !/^\d{6,15}$/.test(out.lineLoginChannelId)) throw bad('LINE Login Channel ID ต้องเป็นตัวเลข');
  if (out.line && out.lineChannelToken && !out.lineLoginChannelId) throw bad('ใส่ LINE Login Channel ID ด้วย เพื่อให้ลูกค้าเข้าสู่ระบบ LINE ตอนจองได้');
  if (out.line && out.lineLoginChannelId && !out.lineLoginSecret) throw bad('ใส่ LINE Login Channel secret ด้วย');
  return out;
}

// ไม่ส่งรหัสลับออกไปหน้าเว็บ — บอกแค่ว่าตั้งไว้แล้วหรือยัง
export function maskLine(n) {
  const { lineChannelToken, lineLoginSecret, ...rest } = n;
  return {
    ...rest, lineChannelTokenSet: !!lineChannelToken, lineLoginSecretSet: !!lineLoginSecret,
    lineReady: !!(n.line && lineChannelToken && n.lineLoginChannelId && lineLoginSecret),
  };
}

// ทดสอบ Channel access token กับ LINE (ดึงข้อมูลบอท) → { ok, name, basicId } หรือ { ok:false, error }
export async function testLineToken(token) {
  if (!token) return { ok: false, error: 'ยังไม่ได้ใส่ Channel access token' };
  try {
    const r = await fetch('https://api.line.me/v2/bot/info', { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401) return { ok: false, error: 'Channel access token ไม่ถูกต้องหรือหมดอายุ' };
    if (!r.ok) return { ok: false, error: `LINE ตอบกลับ ${r.status}` };
    const b = await r.json();
    return { ok: true, name: b.displayName, basicId: b.basicId };
  } catch (e) {
    return { ok: false, error: 'เชื่อมต่อ LINE ไม่ได้: ' + e.message };
  }
}
