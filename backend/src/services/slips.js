// สลิป (รูปโอนเงิน) เก็บเป็นไฟล์ในตาราง Photo ไม่ฝังในแถวการจอง
// เหตุผล: การจองถูกโหลดทั้งแถวบ่อยมาก (ภาพรวม รายการ รายได้) · สลิปฝังเป็น data URL ทำให้แต่ละคำขอดึงข้อมูลหลายสิบ MB
// ในแถวการจองเก็บแค่ "photo:<id>" · ตอนส่งออกแปลงเป็น URL ของรูป
import crypto from 'crypto';
import { config } from '../config.js';
import { bad } from '../lib/http.js';

export const REF = 'photo:';
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const isData = (v) => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v);

// id สุ่มยาว (เดาไม่ได้) · ขึ้นต้น s_ = สลิป → ไม่ให้ CDN เก็บ cache สาธารณะ
async function store(db, tenantId, dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || !ALLOWED.includes(m[1])) return dataUrl; // ชนิดอื่น (เช่น SVG สลิปตัวอย่าง) ไม่เปิดเป็นไฟล์ — เก็บไว้แบบเดิม
  const data = Buffer.from(m[2], 'base64');
  if (data.length > MAX_BYTES) throw bad('รูปสลิปใหญ่เกินไป (ไม่เกิน 5 MB)');
  const id = 's_' + crypto.randomBytes(18).toString('base64url');
  await db.photo.create({ data: { id, tenantId, mime: m[1], data } });
  return REF + id;
}

// ช่องที่มีสลิปได้: slip · pays[].slip · keyDep.collect.slip · keyDep.refund.slip
const hasData = (d) => isData(d?.slip)
  || (Array.isArray(d?.pays) && d.pays.some((p) => isData(p?.slip)))
  || isData(d?.keyDep?.collect?.slip) || isData(d?.keyDep?.refund?.slip);

// แปลงสลิปที่เป็น data URL ในข้อมูลที่จะบันทึก → เก็บเป็นไฟล์ แล้วแทนด้วย photo:<id>
export async function externalizeSlips(db, data, tenantIdOf) {
  if (!data || !hasData(data)) return data;
  const tenantId = await tenantIdOf();
  if (!tenantId) return data;
  const out = { ...data };
  const one = (v) => (isData(v) ? store(db, tenantId, v) : v);
  if (isData(out.slip)) out.slip = await one(out.slip);
  if (Array.isArray(out.pays)) out.pays = await Promise.all(out.pays.map(async (p) => (isData(p?.slip) ? { ...p, slip: await one(p.slip) } : p)));
  if (out.keyDep && typeof out.keyDep === 'object') {
    const k = { ...out.keyDep };
    if (isData(k.collect?.slip)) k.collect = { ...k.collect, slip: await one(k.collect.slip) };
    if (isData(k.refund?.slip)) k.refund = { ...k.refund, slip: await one(k.refund.slip) };
    out.keyDep = k;
  }
  return out;
}

// เก็บสลิปเป็นไฟล์ก่อนเปิด $transaction → { ref: ค่าที่ใส่ในช่อง slip, undo: ลบรูปทิ้งถ้าบันทึกการจองไม่สำเร็จ }
// ห้ามปล่อยให้เก็บรูประหว่างอยู่ใน $transaction: บนเว็บจริงมีการเชื่อมต่อฐานข้อมูลเส้นเดียว (connection_limit=1)
// การเก็บรูปต้องใช้อีกเส้น จึงรอกันเองจนครบ 5 วินาที แล้วการจองล้มเหลวทุกครั้ง
export async function storeSlip(db, tenantId, slip) {
  const ref = isData(slip) ? await store(db, tenantId, slip) : slip;
  const undo = async () => { if (ref !== slip) await db.photo.deleteMany({ where: { id: ref.slice(REF.length), tenantId } }).catch(() => {}); };
  return { ref, undo };
}

// หลักฐานราคาจาก OTA (ภาพหน้ารายละเอียดราคา) แยกจากสลิป: Booking.ota.files = [{ id, ref, at, by }] · เห็นเฉพาะหลังบ้าน (มียอดที่ที่พักได้รับจริง)
export const OTA_FILE_MAX = 4;
export async function storeOtaFiles(db, tenantId, list, by, at) {
  const out = [];
  const undo = () => dropOtaFiles(db, tenantId, out);
  try {
    for (const v of list) {
      if (!isData(v)) throw bad('หลักฐานราคาต้องเป็นรูปภาพ JPG / PNG');
      const ref = await store(db, tenantId, v);
      if (!ref.startsWith(REF)) throw bad('หลักฐานราคาต้องเป็นรูปภาพ JPG / PNG');
      out.push({ id: ref.slice(REF.length + 2, REF.length + 14), ref, at, by: String(by || '').slice(0, 120) });
    }
  } catch (e) { await undo(); throw e; }
  return { files: out, undo };
}
export const dropOtaFiles = (db, tenantId, files) => (files?.length ? db.photo.deleteMany({ where: { tenantId, id: { in: files.map((f) => f.ref.slice(REF.length)) } } }).catch(() => {}) : null);
export const otaFilesOut = (ota) => (ota?.files || []).map((f) => ({ id: f.id, src: slipUrl(f.ref), at: f.at, by: f.by }));

// ตอนส่งออก: photo:<id> → URL รูป (data URL เดิมที่ยังไม่ย้ายใช้ได้ตามปกติ)
export const slipUrl = (v) => (typeof v === 'string' && v.startsWith(REF) ? `${config.apiUrl}/api/public/photos/${v.slice(REF.length)}` : v);
export const paysOut = (pays) => (pays || []).map((p) => (p?.slip ? { ...p, slip: slipUrl(p.slip) } : p));
export const histUrls = (hist) => (hist || []).map((h) => (h.out?.slip ? { ...h, out: { ...h.out, slip: slipUrl(h.out.slip) } } : h)); // สลิปคืนเงิน (ดู refunds.js)
export function keyDepOut(kd) {
  if (!kd || typeof kd !== 'object') return kd;
  const k = { ...kd };
  if (k.collect?.slip) k.collect = { ...k.collect, slip: slipUrl(k.collect.slip) };
  if (k.refund?.slip) k.refund = { ...k.refund, slip: slipUrl(k.refund.slip) };
  return k;
}
