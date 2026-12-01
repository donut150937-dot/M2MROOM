// สลับการตั้งค่า datasource ใน prisma/schema.prisma ให้ตรงกับ DATABASE_URL อัตโนมัติ
//   file:...            -> provider "sqlite"      (ตอนพัฒนาบนเครื่อง)
//   postgres(ql)://...  -> provider "postgresql"  (Supabase ตอนขึ้นจริง)
//                          + directUrl = env("DIRECT_URL") เมื่อตั้ง DIRECT_URL ไว้
//                            (แอปเชื่อมผ่าน pooler พอร์ต 6543 · สร้างตารางผ่าน direct พอร์ต 5432)
// Prisma ไม่รองรับ provider แบบ env จึงใช้สคริปต์นี้ก่อน prisma generate / db push
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const url = process.env.DATABASE_URL || '';
const pg = /^postgres(ql)?:\/\//.test(url);
const provider = pg ? 'postgresql' : 'sqlite';
const useDirect = pg && !!process.env.DIRECT_URL;

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'schema.prisma');
const src = readFileSync(file, 'utf8');
const block = [
  'datasource db {',
  `  provider = "${provider}"`,
  '  url      = env("DATABASE_URL")',
  ...(useDirect ? ['  directUrl = env("DIRECT_URL")'] : []),
  '}',
].join('\n');
const out = src.replace(/datasource db \{[^}]*\}/, block);
if (out !== src) writeFileSync(file, out);
console.log(`[db] provider = ${provider}${useDirect ? ' (+ directUrl)' : ''}`);
