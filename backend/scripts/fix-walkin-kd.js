// แก้การจอง Walk-in เดิมที่ "รับเงินประกันพร้อมกัน" ตอนสร้างการจอง ให้นับเงินประกันรวมในยอดชำระตอนจอง (keyDep.mode = 'online')
// เพื่อให้หน้าการจองของลูกค้า/ข้อความแจ้งลูกค้าแสดง "ชำระตอนจอง" รวมเงินประกัน
// ใช้: npm run remote:run -- scripts/fix-walkin-kd.js            (ดูอย่างเดียว ไม่แก้)
//      npm run remote:run -- scripts/fix-walkin-kd.js --apply    (แก้จริง)
import '../src/config.js';
import { PrismaClient } from '@prisma/client';

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();
const list = await prisma.booking.findMany({ where: { source: 'staff' }, select: { id: true, code: true, status: true, keyDep: true, hist: true, tenant: { select: { slug: true } } } });
const hits = list.filter((b) => {
  const kd = b.keyDep;
  if (!kd || !kd.collect || kd.mode === 'online' || !(kd.amount > 0)) return false;
  const first = (b.hist || [])[(b.hist || []).length - 1]; // ประวัติแรกสุด = ตอนสร้างการจอง
  return first && String(first.text).startsWith('สร้างการจองหน้าเคาน์เตอร์') && String(first.text).includes(kd.label);
});
console.log(`${apply ? 'แก้' : 'จะแก้ (ยังไม่แก้ — ใส่ --apply เพื่อแก้จริง)'} ${hits.length} การจอง:`);
for (const b of hits) {
  console.log(`- ${b.tenant.slug} ${b.code} | ${b.status} | ${b.keyDep.label} ${b.keyDep.amount}`);
  if (apply) await prisma.booking.update({ where: { id: b.id }, data: { keyDep: { ...b.keyDep, mode: 'online' } } });
}
await prisma.$disconnect();
