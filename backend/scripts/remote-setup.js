// ตั้งค่าฐานข้อมูลบน Supabase จากเครื่องตัวเอง (รันครั้งแรก หรือเมื่อแก้ schema.prisma)
// อ่าน DATABASE_URL / DIRECT_URL จากไฟล์ backend/.env.vercel (ห้าม commit)
//
//   npm run remote:push                         สร้าง/อัปเดตตาราง
//   npm run remote:seed                         ตาราง + ข้อมูลตัวอย่างทั้งหมด (ล้างข้อมูลเดิม! ใช้กับ staging)
//   npm run remote:admin -- email password      ตาราง + สร้าง Super Admin และแพ็กเกจเริ่มต้น (ใช้กับ production)
//   npm run remote:run -- scripts/x.js [args]   รันสคริปต์กับฐานข้อมูล Supabase (ไม่แก้ตาราง)
//
// เสร็จแล้วสลับกลับเป็น SQLite สำหรับพัฒนาบนเครื่องให้อัตโนมัติ
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env.vercel');
if (!existsSync(envFile)) { console.error('ไม่พบไฟล์ backend/.env.vercel'); process.exit(1); }

const local = { ...process.env };
process.loadEnvFile(envFile);
const remote = { ...process.env };
if (!/^postgres/.test(remote.DATABASE_URL || '') || !/^postgres/.test(remote.DIRECT_URL || '')) {
  console.error('ใส่ DATABASE_URL และ DIRECT_URL ของ Supabase ใน backend/.env.vercel ก่อน');
  process.exit(1);
}
// DIRECT_URL ไม่ควรมี connection_limit / pgbouncer · เพิ่มเวลารอเชื่อมต่อ
remote.DIRECT_URL = remote.DIRECT_URL.replace(/[?&](connection_limit|pgbouncer)=[^&]*/g, '').replace(/[?&]$/, '');
remote.DIRECT_URL += (remote.DIRECT_URL.includes('?') ? '&' : '?') + 'connect_timeout=30';

const [mode = 'push', ...args] = process.argv.slice(2);
const run = (cmd, env) => execSync(cmd, { cwd: root, stdio: 'inherit', env });
const prisma = 'node node_modules/prisma/build/index.js';
try {
  run('node scripts/set-db-provider.js', remote);
  run(`${prisma} generate`, remote);
  if (mode !== 'run') run(`${prisma} db push --skip-generate`, remote);
  if (mode === 'seed') run('node prisma/seed.js', remote);
  if (mode === 'run') run(`node ${args.map((a) => JSON.stringify(a)).join(' ')}`, remote);
  if (mode === 'admin') run(`node scripts/create-admin.js ${args.map((a) => JSON.stringify(a)).join(' ')}`, remote);
  if (mode !== 'run') console.log('\n✔ ตั้งค่าฐานข้อมูล Supabase เสร็จแล้ว');
} finally {
  // สลับกลับเป็น SQLite สำหรับพัฒนาบนเครื่อง
  delete local.DIRECT_URL;
  run('node scripts/set-db-provider.js', local);
  run(`${prisma} generate`, local);
}
