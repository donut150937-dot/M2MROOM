// สร้าง/รีเซ็ตรหัสผ่าน Super Admin (ใช้บน production แทนการรัน seed)
// ใช้: node scripts/create-admin.js <email> [password]  (ไม่ใส่ password = ระบบถามให้พิมพ์ ไม่ค้างในประวัติคำสั่ง)
import '../src/config.js';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const [email, argPw] = process.argv.slice(2);
let password = argPw;
if (email && !password) {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  password = (await rl.question('ตั้งรหัสผ่าน Super Admin (อย่างน้อย 8 ตัว): ')).trim();
  rl.close();
}
if (!email || !password || password.length < 8) {
  console.error('ใช้: node scripts/create-admin.js <email> [password อย่างน้อย 8 ตัว]');
  process.exit(1);
}
const prisma = new PrismaClient();
const passwordHash = await bcrypt.hash(password, 10);
const u = await prisma.user.upsert({
  where: { email: email.toLowerCase() },
  create: { email: email.toLowerCase(), passwordHash, role: 'super', name: 'ผู้ดูแลแพลตฟอร์ม' },
  update: { passwordHash, role: 'super', active: true },
});
// แพ็กเกจเริ่มต้น (ถ้ายังไม่มี)
if (!(await prisma.plan.count())) {
  await prisma.plan.createMany({ data: [{ id: 'm1', name: 'รายเดือน', days: 30, price: 590, sort: 0 }, { id: 'm6', name: 'ราย 6 เดือน', days: 180, price: 2990, sort: 1 }, { id: 'y1', name: 'รายปี', days: 365, price: 4990, sort: 2 }] });
}
await prisma.platformConfig.upsert({ where: { id: 1 }, create: { id: 1, trialDays: 30, platformPay: {} }, update: {} });
console.log('Super Admin พร้อมใช้งาน:', u.email);
await prisma.$disconnect();
