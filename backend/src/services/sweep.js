// งานเบื้องหลัง: ลบการล็อกห้องที่หมดเวลา และยกเลิกการจองที่ไม่ชำระภายในเวลาที่กำหนด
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
    const upd = await prisma.booking.update({
      where: { id: b.id }, data: { status: 'cancelled', cancelReason: 'หมดเวลาชำระเงิน' }, include: { items: true },
    });
    const ctx = await loadCtx(prisma, b.tenantId);
    await notifyGuest(prisma, b.tenant, ctx, { ...upd, token: b.token }, 'expired');
  }
  return expired.length;
}

export function startSweeper(prisma, everyMs = 60000) {
  const run = () => sweep(prisma).catch((e) => console.error('[sweep]', e.message));
  run();
  return setInterval(run, everyMs);
}
