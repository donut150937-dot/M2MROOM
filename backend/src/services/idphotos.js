// รูปบัตรประชาชน / พาสปอร์ตของผู้เข้าพัก (เก็บตอนเช็คอิน หรือเพิ่มภายหลัง)
// ข้อมูลส่วนบุคคล: เก็บแยกตาราง IdPhoto · ส่งให้เฉพาะหน้ารายละเอียดการจองของพนักงาน — ไม่ส่งให้ลูกค้า/หน้าเว็บ/รายการ
import crypto from 'node:crypto';
import { bad } from '../lib/http.js';
import { config } from '../config.js';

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

// ส่งเป็นลิงก์ (ไม่ฝังรูปในข้อมูลการจอง) — เบราว์เซอร์โหลดเฉพาะตอนแสดงรูปและเก็บไว้ใช้ซ้ำ
// จะได้ไม่ดึงรูปจากฐานข้อมูลทุกครั้งที่เปิด/บันทึกการจอง · ลิงก์มีลายเซ็น (HMAC) ที่เซิร์ฟเวอร์สร้างเอง คนอื่นเดาไม่ได้
export const idPhotoSig = (id) => crypto.createHmac('sha256', config.jwtSecret).update('idphoto:' + id).digest('base64url').slice(0, 32);
export const idPhotoUrl = (id) => `${config.apiUrl}/api/public/idphotos/${id}/${idPhotoSig(id)}`;
export function idPhotoSigOk(id, sig) {
  const a = Buffer.from(idPhotoSig(id)), b = Buffer.from(String(sig || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function listIdPhotos(prisma, bookingId) {
  const rows = await prisma.idPhoto.findMany({ where: { bookingId }, orderBy: { createdAt: 'asc' }, select: { id: true, by: true, createdAt: true } });
  return rows.map((p) => ({ id: p.id, src: idPhotoUrl(p.id), by: p.by, at: p.createdAt }));
}
