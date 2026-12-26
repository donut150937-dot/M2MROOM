// ลายเซ็นผู้ออกบิล: ผู้ใช้แต่ละคนตั้งของตัวเอง (เซ็นบนจอ หรืออัปโหลดรูป) แล้วใส่ให้ในใบเสร็จที่คนนั้นเป็นคนออก
// รูปอยู่ในตาราง Photo id ขึ้นต้น g_ · ลายเซ็นเป็นข้อมูลสำคัญ จึงไม่เปิดที่ /api/public/photos (ฝังไปกับข้อมูลเอกสารเท่านั้น)
// ลายเซ็นปัจจุบันของแต่ละคน: settings.signs = { [userId]: { id, at } } · ในเอกสาร: doc.sign = { by: ชื่อผู้ออก, img: id รูป หรือ null }
// เอกสารอ้างรูป ณ ตอนที่ออก → เปลี่ยน/ลบลายเซ็นภายหลัง ใบที่ออกไปแล้วยังเหมือนเดิม
import crypto from 'node:crypto';
import { bad } from '../lib/http.js';
import { today } from '../lib/dates.js';
import { settingsOf } from '../lib/defaults.js';

const PREFIX = 'g_', MAX_BYTES = 300 * 1024; // PNG พื้นโปร่งใส ปกติ 5–30 KB
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const isSignId = (id) => String(id).startsWith(PREFIX);

export const signOf = (tenant, userId) => settingsOf(tenant).signs?.[userId]?.id || null;

const srcOf = (p) => `data:${p.mime};base64,${Buffer.from(p.data).toString('base64')}`;
async function load(db, tenantId, ids) {
  const want = [...new Set(ids.filter(Boolean))];
  const rows = want.length ? await db.photo.findMany({ where: { tenantId, id: { in: want } } }) : [];
  return Object.fromEntries(rows.map((p) => [p.id, srcOf(p)]));
}
export async function mySign(db, tenant, userId) {
  const id = signOf(tenant, userId);
  return { sign: id ? (await load(db, tenant.id, [id]))[id] || null : null, at: settingsOf(tenant).signs?.[userId]?.at || null };
}
// รูปลายเซ็นที่ใช้ในเอกสาร { [id]: data URL } · รวมไว้ที่เดียว เอกสารหลายใบของคนเดียวกันไม่ส่งรูปซ้ำ
export const signsFor = (db, tenantId, views) => load(db, tenantId, views.map((v) => v.doc.sign?.img));

// image = null → ลบ
export async function setSign(db, tenantId, userId, image) {
  let data = null;
  if (image !== null) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ''));
    data = m && Buffer.from(m[1], 'base64');
    if (!data || !data.subarray(0, 8).equals(PNG)) throw bad('รูปลายเซ็นไม่ถูกต้อง');
    if (data.length > MAX_BYTES) throw bad('รูปลายเซ็นใหญ่เกินไป');
  }
  const old = await db.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId } }), s = settingsOf(t), signs = { ...(s.signs || {}) }, prev = signs[userId]?.id;
    delete signs[userId];
    if (data) {
      const id = PREFIX + crypto.randomBytes(18).toString('base64url');
      await tx.photo.create({ data: { id, tenantId, mime: 'image/png', data } });
      signs[userId] = { id, at: today() };
    }
    await tx.tenant.update({ where: { id: tenantId }, data: { settings: { ...s, signs } } });
    return prev;
  });
  // รูปเดิม: ลบทิ้งถ้าไม่มีเอกสารไหนใช้
  if (old) {
    const rows = await db.booking.findMany({ where: { tenantId }, select: { docs: true } });
    const bills = await db.leaseBill.findMany({ where: { tenantId }, select: { docs: true } });
    if (![...rows, ...bills].some((b) => (b.docs || []).some((d) => d.sign?.img === old))) await db.photo.deleteMany({ where: { id: old, tenantId } });
  }
}
