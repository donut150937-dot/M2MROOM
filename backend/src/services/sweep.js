// งานเบื้องหลัง: ลบการล็อกห้องที่หมดเวลา และยกเลิกการจองที่ไม่ชำระภายในเวลาที่กำหนด
//
// ทำงานได้ 3 แบบ (ใช้ร่วมกันได้):
//   1) sweepOnRequest — middleware เรียกก่อนตอบ API (ไม่เกิน 1 ครั้ง/นาที ต่อ instance) ← ใช้บน Vercel
//   2) /api/cron/sweep — Vercel Cron เรียกเป็นระยะ (สำรอง)
//   3) startSweeper   — setInterval ทุก 1 นาที ← ใช้ตอนรันเป็นเซิร์ฟเวอร์ปกติ (npm run dev / start)
//
// หมายเหตุ: การคำนวณห้องว่างไม่นับการจองที่หมดเวลาชำระอยู่แล้ว (services/inventory.js)
// งานนี้จึงมีไว้เปลี่ยนสถานะเป็น "ยกเลิก" และแจ้งลูกค้า ไม่ได้มีผลต่อความถูกต้องของห้องว่าง
import { loadCtx } from './inventory.js';
import { notifyGuest } from './notify.js';

export async function sweep(prisma) {
  const now = new Date();
  await prisma.hold.deleteMany({ where: { until: { lte: now } } });
  const expired = await prisma.booking.findMany({
    where: { status: 'pending_payment', holdUntil: { lte: now } },
    include: { items: true, tenant: true },
  });
  for (const b of expired) {
    // อัปเดตแบบมีเงื่อนไข กันกรณี 2 instance ทำงานพร้อมกันแล้วแจ้งลูกค้าซ้ำ
    const { count } = await prisma.booking.updateMany({
      where: { id: b.id, status: 'pending_payment' },
      data: { status: 'cancelled', cancelReason: 'หมดเวลาชำระเงิน' },
    });
    if (!count) continue;
    const ctx = await loadCtx(prisma, b.tenantId);
    await notifyGuest(prisma, b.tenant, ctx, { ...b, status: 'cancelled' }, 'expired');
  }
  return expired.length;
}

let lastRun = 0;
export function sweepOnRequest(prisma, everyMs = 60000) {
  return async (_req, _res, next) => {
    if (Date.now() - lastRun > everyMs) {
      lastRun = Date.now();
      try { await sweep(prisma); } catch (e) { console.error('[sweep]', e.message); }
    }
    next();
  };
}

export function startSweeper(prisma, everyMs = 60000) {
  const run = () => sweep(prisma).catch((e) => console.error('[sweep]', e.message));
  run();
  return setInterval(run, everyMs);
}
