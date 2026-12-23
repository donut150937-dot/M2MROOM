// ลิงก์ให้ลูกค้าเชื่อม LINE กับการจองที่พนักงานสร้างให้ (หลังบ้าน) — ใช้ได้ครั้งเดียว
//
//   หลังบ้านส่งลิงก์ /h/:slug/line/:key ให้ลูกค้า → ลูกค้ากด "เชื่อมต่อ LINE" → LINE Login → callback ผูก LINE กับการจอง
//   คนแรกที่เชื่อมสำเร็จเป็นเจ้าของ · หลังจากนั้นลิงก์ใช้ไม่ได้อีก (ใครเปิดก็เห็นแค่ว่าถูกใช้แล้ว)
//   เปิดลิงก์ดูเฉย ๆ หรือกดแล้วไม่ได้เข้าสู่ระบบให้เสร็จ = ยังไม่นับว่าใช้
//
// เก็บใน Booking.notify (JSON ไม่มีคอลัมน์เพิ่ม):
//   linkKey  = ลิงก์ที่ยังใช้ได้ · linkUsed = ลิงก์ที่ใช้ไปแล้ว · lineFriend = false ถ้ายังไม่ได้เพิ่ม OA เป็นเพื่อน
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { jsonPath } from '../db.js';
import { histAdd } from './bookings.js';

const OPEN = ['pending_payment', 'paid_review', 'confirmed', 'checked_in'];
export const canLink = (b) => OPEN.includes(b.status);

// รหัสลิงก์ = รหัสการจอง + ค่าสุ่ม 128 บิต (เดาไม่ได้)
export const newLinkKey = (code) => code + '-' + randomBytes(16).toString('base64url');
export const linkPath = (slug, key) => `/h/${slug}/line/${key}`;
export const linkUrl = (slug, b) => (b.notify?.linkKey && canLink(b) ? config.appUrl + linkPath(slug, b.notify.linkKey) : '');

/** หาการจองจากลิงก์ → { state: 'ready' | 'used' | 'closed' | 'invalid', b } */
export async function findLink(prisma, tenantId, key) {
  const k = String(key || ''), code = k.split('-')[0];
  if (k.length < 20 || k.length > 60) return { state: 'invalid' };
  const b = await prisma.booking.findUnique({ where: { tenantId_code: { tenantId, code } }, include: { items: { orderBy: { sort: 'asc' } } } });
  const n = b?.notify || {};
  if (n.linkUsed === k) return { state: 'used' };
  if (!b || n.linkKey !== k) return { state: 'invalid' };
  return canLink(b) ? { state: 'ready', b } : { state: 'closed' };
}

/**
 * ผูก LINE กับการจอง — สำเร็จได้คนเดียว: เงื่อนไข linkKey อยู่ในคำสั่ง UPDATE เดียวกัน
 * สองคนกดพร้อมกัน คนที่สองจะไม่ตรงเงื่อนไขแล้ว (คืน null)
 */
export async function claimLink(prisma, b, u, lang) {
  const { linkKey, lineUserId, linePic, lineFriend, ...rest } = b.notify; // eslint-disable-line no-unused-vars
  const notify = {
    ...rest, line: true, lineName: u.name, linkUsed: linkKey, lang: rest.lang || lang || 'th',
    ...(u.uid ? { lineUserId: u.uid } : {}), ...(u.pic ? { linePic: u.pic } : {}), ...(u.friend === false ? { lineFriend: false } : {}),
  };
  const r = await prisma.booking.updateMany({
    where: { id: b.id, status: { in: OPEN }, notify: { path: jsonPath('linkKey'), equals: linkKey } },
    data: { notify, hist: histAdd(b, { name: 'ลูกค้า' }, `เชื่อมต่อ LINE ผ่านลิงก์: ${u.name}`) },
  });
  return r.count ? { ...b, notify } : null;
}
