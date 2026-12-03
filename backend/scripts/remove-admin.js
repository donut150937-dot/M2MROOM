// ลบบัญชี Super Admin ที่ไม่ใช้แล้ว (เช่น admin@hotelhub.app จากข้อมูลตัวอย่าง)
// ลบได้เฉพาะเมื่อยังมี Super Admin คนอื่นที่ใช้งานได้อยู่ — กันล็อกตัวเองออกจากระบบ
//   npm run remote:run -- scripts/remove-admin.js admin@hotelhub.app            ลบ
//   npm run remote:run -- scripts/remove-admin.js admin@hotelhub.app --disable  ปิดใช้งานทันที (ล็อกอินไม่ได้ · ไม่ต้องมีคนอื่น · กลับมาเปิดได้)
import '../src/config.js';
import { PrismaClient } from '@prisma/client';

const email = String(process.argv[2] || '').toLowerCase();
if (!email) { console.error('ใช้: node scripts/remove-admin.js <email>'); process.exit(1); }
const prisma = new PrismaClient();
const u = await prisma.user.findUnique({ where: { email } });
if (!u || u.role !== 'super') { console.log('ไม่พบ Super Admin', email, '(อาจลบไปแล้ว)'); await prisma.$disconnect(); process.exit(0); }
if (process.argv.includes('--disable')) {
  await prisma.user.update({ where: { id: u.id }, data: { active: false } });
  console.log('ปิดใช้งาน', email, 'แล้ว (ล็อกอินไม่ได้ · เซสชันเดิมใช้ไม่ได้)');
  await prisma.$disconnect(); process.exit(0);
}
const others = await prisma.user.findMany({ where: { role: 'super', active: true, NOT: { id: u.id } }, select: { email: true } });
if (!others.length) {
  console.error('ยังไม่มี Super Admin คนอื่น — สร้างบัญชีใหม่ก่อนด้วย npm run remote:admin -- <อีเมล> <รหัสผ่าน>');
  await prisma.$disconnect(); process.exit(1);
}
await prisma.user.delete({ where: { id: u.id } });
console.log('ลบ', email, 'แล้ว · Super Admin ที่เหลือ:', others.map((o) => o.email).join(', '));
await prisma.$disconnect();
