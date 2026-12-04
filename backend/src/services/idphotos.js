// รูปบัตรประชาชน / พาสปอร์ตของผู้เข้าพัก (เก็บตอนเช็คอิน หรือเพิ่มภายหลัง)
// ข้อมูลส่วนบุคคล: เก็บแยกตาราง IdPhoto · ส่งให้เฉพาะหน้ารายละเอียดการจองของพนักงาน — ไม่ส่งให้ลูกค้า/หน้าเว็บ/รายการ
import { bad } from '../lib/http.js';

export const ID_PHOTO_MAX = 4;           // ต่อการจอง (เช่น หน้า-หลังบัตร หรือหลายผู้เข้าพัก)
const MAX_BYTES = 2.5 * 1024 * 1024;     // ต่อรูป (หลังย่อ ปกติ 150–400 KB)
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

// ตรวจ data URL → { mime, data } (ไม่บันทึก)
export function parseIdPhoto(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || !ALLOWED.includes(m[1])) throw bad('รูปบัตรรองรับเฉพาะ JPG / PNG / WEBP');
  const data = Buffer.from(m[2], 'base64');
  if (data.length > MAX_BYTES) throw bad('รูปบัตรใหญ่เกินไป (ไม่เกิน 2.5 MB หลังย่อ)');
  return { mime: m[1], data };
}

export async function addIdPhotos(prisma, tenantId, bookingId, parsed, by) {
  for (const p of parsed) await prisma.idPhoto.create({ data: { tenantId, bookingId, mime: p.mime, data: p.data, by: String(by || '').slice(0, 120) } });
}

export const countIdPhotos = (prisma, bookingId) => prisma.idPhoto.count({ where: { bookingId } });

export async function listIdPhotos(prisma, bookingId) {
  const rows = await prisma.idPhoto.findMany({ where: { bookingId }, orderBy: { createdAt: 'asc' } });
  return rows.map((p) => ({ id: p.id, src: `data:${p.mime};base64,${Buffer.from(p.data).toString('base64')}`, by: p.by, at: p.createdAt }));
}
