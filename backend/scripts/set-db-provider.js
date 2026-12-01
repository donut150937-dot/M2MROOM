// สลับ provider ใน prisma/schema.prisma ให้ตรงกับ DATABASE_URL อัตโนมัติ
//   file:...            -> sqlite      (ตอนพัฒนา)
//   postgres(ql)://...  -> postgresql  (ตอนขึ้นจริง)
// Prisma ไม่รองรับ provider แบบ env จึงใช้สคริปต์นี้ก่อน prisma generate / db push
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const url = process.env.DATABASE_URL || '';
const provider = /^postgres(ql)?:\/\//.test(url) ? 'postgresql' : 'sqlite';
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'schema.prisma');
const src = readFileSync(file, 'utf8');
const out = src.replace(/(datasource db \{[^}]*provider\s*=\s*)"[^"]+"/, `$1"${provider}"`);
if (out !== src) writeFileSync(file, out);
console.log(`[db] provider = ${provider}`);
