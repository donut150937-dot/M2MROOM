import { PrismaClient } from '@prisma/client';
import { externalizeSlips } from './services/slips.js';

// ใช้ PrismaClient ตัวเดียวทั้งแอป
const base = new PrismaClient();

// กรองตามค่าในคอลัมน์ JSON (เช่น keyDep.status) — PostgreSQL ใช้ path แบบ array · SQLite ใช้ '$.key'
const isPg = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL || '');
export const jsonPath = (key) => (isPg ? [key] : '$.' + key);

// ทุกครั้งที่สร้าง/แก้การจอง: สลิปที่เป็นรูป (data URL) ย้ายไปเก็บในตาราง Photo อัตโนมัติ
// ยกเว้นใน $transaction(async (tx) => …): ต้องเรียก storeSlip ก่อนเปิด transaction ไม่งั้นค้างจนหมดเวลา · ดู services/slips.js
export const prisma = base.$extends({
  query: {
    booking: {
      async create({ args, query }) {
        args.data = await externalizeSlips(base, args.data, async () => args.data.tenantId || args.data.tenant?.connect?.id);
        return query(args);
      },
      async update({ args, query }) {
        args.data = await externalizeSlips(base, args.data, async () => (await base.booking.findUnique({ where: args.where, select: { tenantId: true } }))?.tenantId);
        return query(args);
      },
    },
  },
});
