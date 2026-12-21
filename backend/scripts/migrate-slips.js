// ย้ายสลิปเดิมที่ฝังในแถวการจอง (data URL) ไปเก็บเป็นไฟล์ในตาราง Photo
//   node scripts/migrate-slips.js            ดูอย่างเดียว (ไม่แก้ข้อมูล)
//   node scripts/migrate-slips.js --apply    ย้ายจริง (ทีละการจอง · รันซ้ำได้ ไม่ย้ายซ้ำ)
// ฐานข้อมูลจริง: npm run remote:run -- scripts/migrate-slips.js [--apply]
import { prisma } from '../src/db.js';

const apply = process.argv.includes('--apply');
const isData = (v) => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v); // รูปแบบอื่น (SVG) เก็บไว้แบบเดิม
const count = (b) => (isData(b.slip) ? 1 : 0) + (b.pays || []).filter((p) => isData(p?.slip)).length
  + (isData(b.keyDep?.collect?.slip) ? 1 : 0) + (isData(b.keyDep?.refund?.slip) ? 1 : 0);

const ids = await prisma.booking.findMany({ select: { id: true } });
let books = 0, slips = 0, bytes = 0;
for (const { id } of ids) {
  const b = await prisma.booking.findUnique({ where: { id }, select: { id: true, code: true, slip: true, pays: true, keyDep: true } });
  const n = count(b);
  if (!n) continue;
  books++; slips += n; bytes += JSON.stringify([b.slip, b.pays, b.keyDep]).length;
  // การบันทึกผ่าน prisma (db.js) แปลง data URL → photo:<id> ให้เอง · ส่งเฉพาะ 3 ช่องนี้ ช่องอื่นไม่ถูกแตะ
  if (apply) await prisma.booking.update({ where: { id }, data: { slip: b.slip, pays: b.pays, keyDep: b.keyDep } });
}
console.log(`${apply ? 'ย้ายแล้ว' : 'จะย้าย'}: ${slips} สลิป จาก ${books} การจอง · ขนาดเดิมในแถวการจอง ${(bytes / 1048576).toFixed(1)} MB`);
if (apply) {
  const left = (await prisma.booking.findMany({ select: { slip: true, pays: true, keyDep: true } })).reduce((a, b) => a + count(b), 0);
  console.log('สลิปที่ยังฝังอยู่หลังย้าย:', left);
}
await prisma.$disconnect();
