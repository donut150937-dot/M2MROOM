// สถานะการใช้งานของที่พัก (ทดลองใช้ / ใกล้หมด / รอตรวจสลิป / ใช้งาน / หมดอายุ / ระงับ)
import { today, diffDays, addDays, th, money2 } from '../lib/dates.js';
import { planInfo } from './pricing.js';

export const ST_LABEL = { trial: 'ทดลองใช้', ending: 'ใกล้หมดอายุ', pending: 'รอตรวจสลิป', active: 'ใช้งาน', expired: 'หมดอายุ', off: 'ระงับโดยแอดมิน' };

export function daysLeft(t) { return diffDays(today(), t.expiresAt); }

// hasPendingPayment: มีสลิปค่าแพ็กเกจรอตรวจหรือไม่
export function subStatus(t, hasPendingPayment) {
  if (!t.enabled) return 'off';
  if (hasPendingPayment) return 'pending';
  const l = daysLeft(t);
  if (l < 0) return 'expired';
  if (l <= 7) return 'ending';
  return t.plan === 'trial' ? 'trial' : 'active';
}
export function canUse(st) { return ['trial', 'ending', 'pending', 'active'].includes(st); }
export function stLabel(t, st) { return st === 'ending' ? (t.plan === 'trial' ? 'ใกล้หมดทดลอง' : 'ใกล้หมดอายุ') : ST_LABEL[st]; }

export async function tenantStatus(prisma, t) {
  const pending = await prisma.subscriptionPayment.count({ where: { tenantId: t.id, status: 'pending' } });
  const st = subStatus(t, pending > 0);
  return { status: st, label: stLabel(t, st), daysLeft: daysLeft(t), canUse: canUse(st) };
}

export function pushLog(t, text) { return [{ at: today(), text }, ...(t.log || [])]; }
export function pushInbox(t, text, bad) { return [{ at: today(), text, ...(bad ? { bad: true } : {}) }, ...(t.inbox || [])]; }

// อนุมัติสลิปค่าแพ็กเกจ → ต่ออายุจากวันหมดอายุเดิม (หรือจากวันนี้ถ้าหมดไปแล้ว)
export async function approvePayment(prisma, payment) {
  const t = await prisma.tenant.findUnique({ where: { id: payment.tenantId } });
  const plan = planInfo(payment.planId) || (await prisma.plan.findUnique({ where: { id: payment.planId } })) || { days: 30, name: payment.planId };
  const base = daysLeft(t) < 0 ? today() : t.expiresAt;
  const expiresAt = addDays(base, plan.days);
  await prisma.$transaction([
    prisma.subscriptionPayment.update({ where: { id: payment.id }, data: { status: 'approved', decidedAt: today() } }),
    prisma.tenant.update({
      where: { id: t.id },
      data: {
        plan: payment.planId, expiresAt,
        log: pushLog(t, `อนุมัติสลิป ${money2(payment.amount + payment.vat)}${payment.vat ? ` (รวม VAT ${money2(payment.vat)})` : ''} · ต่ออายุ ${plan.name} ${plan.days} วัน ถึง ${th(expiresAt)}`),
        inbox: pushInbox(t, `ชำระเงินสำเร็จ แพ็กเกจ ${plan.name} ใช้งานได้ถึง ${th(expiresAt)}`),
      },
    }),
  ]);
}

export async function rejectPayment(prisma, payment, reason) {
  const t = await prisma.tenant.findUnique({ where: { id: payment.tenantId } });
  reason = reason || 'สลิปไม่ถูกต้อง';
  await prisma.$transaction([
    prisma.subscriptionPayment.update({ where: { id: payment.id }, data: { status: 'rejected', reason, decidedAt: today() } }),
    prisma.tenant.update({
      where: { id: t.id },
      data: {
        log: pushLog(t, 'ปฏิเสธสลิป: ' + reason),
        inbox: pushInbox(t, `สลิปการชำระเงินไม่ผ่านการตรวจสอบ (${reason}) กรุณาชำระใหม่ที่เมนูแพ็กเกจและการชำระเงิน`, true),
      },
    }),
  ]);
}
