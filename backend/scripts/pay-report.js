// รายการรับชำระของที่พักในวันที่ระบุ (อ่านอย่างเดียว ไม่แก้อะไร) — ใช้ตรวจยอด "รับเงินจริง"
// ใช้: npm run remote:run -- scripts/pay-report.js <slug> <YYYY-MM-DD>
import '../src/config.js';
import { PrismaClient } from '@prisma/client';

const [slug, day] = process.argv.slice(2);
if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) { console.log('ใช้: pay-report.js <slug> <YYYY-MM-DD>'); process.exit(1); }
const prisma = new PrismaClient();
const t = await prisma.tenant.findFirst({ where: { slug: { equals: slug, mode: 'insensitive' } } });
if (!t) { console.log('ไม่พบที่พัก', slug); process.exit(1); }
const all = await prisma.booking.findMany({ where: { tenantId: t.id }, select: { code: true, status: true, total: true, checkin: true, checkout: true, source: true, pays: true, keyDep: true, createdAt: true } });
let sum = 0, live = 0;
console.log(`ที่พัก ${t.slug} · การจองทั้งหมด ${all.length} · รายการรับชำระวันที่ ${day}:`);
for (const b of all) for (const p of b.pays || []) {
  if (String(p.at).slice(0, 10) !== day) continue;
  sum += +p.amount || 0; if (b.status !== 'cancelled') live += +p.amount || 0;
  console.log(`- ${b.code} | ${b.status} | ${b.source} | เข้า ${b.checkin} | ยอดจอง ${b.total} | รับ ${p.amount} ${p.method} (${p.kind})`);
}
const kd = all.filter((b) => b.keyDep?.collect && String(b.keyDep.collect.at).slice(0, 10) === day);
console.log(`\nรวมทุกรายการ ${sum} · ไม่นับการจองที่ยกเลิก ${live}`);
const kdLive = kd.filter((b) => b.status !== 'cancelled').reduce((x, b) => x + (+b.keyDep.amount || 0), 0);
console.log(`เงินประกันที่รับวันนั้น: ${kd.map((b) => `${b.code} ${b.keyDep.amount} ${b.status}`).join(', ') || '-'}`);
console.log(`รับเงินจริง (ตรงกับหน้ารายได้) = ค่าห้อง ${live} + เงินประกัน ${kdLive} = ${live + kdLive}  (ไม่นับการจองที่ยกเลิก)`);
await prisma.$disconnect();
