// รูปห้อง: รับเป็น data URL (หน้าเว็บย่อรูปก่อนส่ง) แล้วเก็บเป็นไฟล์ในตาราง Photo
import { bad } from '../lib/http.js';

export const PHOTO_MAX = 5;              // รูปต่อหมวดห้อง
const MAX_BYTES = 2.5 * 1024 * 1024;     // ต่อรูป (หลังย่อ ปกติ 100–400 KB)
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']; // ไม่รับ SVG (อาจฝังสคริปต์ได้)

export async function savePhoto(prisma, tenantId, dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || !ALLOWED.includes(m[1])) throw bad('รองรับเฉพาะรูป JPG / PNG / WEBP');
  const data = Buffer.from(m[2], 'base64');
  if (data.length > MAX_BYTES) throw bad('รูปใหญ่เกินไป (ไม่เกิน 2.5 MB หลังย่อ)');
  const p = await prisma.photo.create({ data: { tenantId, mime: m[1], data } });
  return { id: p.id, kb: Math.round(data.length / 1024) };
}

export async function deletePhotos(prisma, tenantId, ids) {
  const real = ids.filter((id) => id && !String(id).startsWith('seed'));
  if (real.length) await prisma.photo.deleteMany({ where: { tenantId, id: { in: real } } });
}
