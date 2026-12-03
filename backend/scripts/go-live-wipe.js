// เตรียมขึ้นใช้งานจริง: สำรองข้อมูลทั้งหมดเป็นไฟล์ แล้วลบที่พักทุกแห่ง (รวมห้อง การจอง รูป ผู้ใช้ของที่พัก การชำระค่าแพ็กเกจ)
// คงไว้: Super Admin, แพ็กเกจราคา (Plan), การตั้งค่าแพลตฟอร์ม (PlatformConfig)
//
//   npm run remote:run -- scripts/go-live-wipe.js              สำรองอย่างเดียว (ไม่ลบ)
//   npm run remote:run -- scripts/go-live-wipe.js --delete     สำรอง แล้วลบ (กู้คืนไม่ได้ ยกเว้นจากไฟล์สำรอง)
//
// ไฟล์สำรองอยู่ที่ backend/backups/ (ห้าม commit · มีข้อมูลลูกค้า)
import '../src/config.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const doDelete = process.argv.includes('--delete');
const models = ['platformConfig', 'plan', 'user', 'tenant', 'roomType', 'room', 'priceOverride', 'block', 'booking', 'bookingItem', 'photo', 'hold', 'subscriptionPayment', 'outboxMessage'];

// 1) สำรอง
const dump = { at: new Date().toISOString(), tables: {} };
for (const m of models) dump.tables[m] = await prisma[m].findMany();
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'backups');
mkdirSync(dir, { recursive: true });
const file = join(dir, `prod-backup-${dump.at.replace(/[:.]/g, '-')}.json`);
const json = JSON.stringify(dump, (_k, v) => (v && v.type === 'Buffer' && Array.isArray(v.data) ? { $base64: Buffer.from(v.data).toString('base64') } : v instanceof Uint8Array ? { $base64: Buffer.from(v).toString('base64') } : v));
writeFileSync(file, json);
const back = JSON.parse(json);
for (const m of models) if (back.tables[m].length !== dump.tables[m].length) throw new Error('สำรองไม่ครบ: ' + m);
console.log('สำรองแล้ว:', file, `(${Math.round(json.length / 1024)} KB)`);
console.log('จำนวนแถว:', Object.fromEntries(models.map((m) => [m, dump.tables[m].length])));

// 2) ลบ (เฉพาะเมื่อสั่ง --delete)
if (!doDelete) { console.log('\nยังไม่ได้ลบอะไร (ไม่ได้ใส่ --delete)'); await prisma.$disconnect(); process.exit(0); }
const r = await prisma.$transaction([
  prisma.user.deleteMany({ where: { role: { not: 'super' } } }),
  prisma.tenant.deleteMany({}), // ลบต่อเนื่อง: ห้อง ราคา ปิดขาย การจอง รูป ล็อกห้อง ค่าแพ็กเกจ ข้อความรอส่ง
]);
console.log(`\nลบแล้ว: ผู้ใช้ของที่พัก ${r[0].count} คน · ที่พัก ${r[1].count} แห่ง (และข้อมูลที่ผูกกับที่พักทั้งหมด)`);
const left = Object.fromEntries(await Promise.all(models.map(async (m) => [m, await prisma[m].count()])));
console.log('คงเหลือ:', left);
await prisma.$disconnect();
