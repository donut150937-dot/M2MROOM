// การแจ้งเตือนลูกค้า (อีเมล / LINE) — ตอนนี้ "จำลองการส่ง" โดยบันทึกลงตาราง OutboxMessage
// ต่อผู้ให้บริการจริงภายหลังได้ที่ฟังก์ชัน deliver() (เช่น Resend/SendGrid สำหรับอีเมล, LINE Messaging API)
import { config } from '../config.js';
import { today, th, diffDays, hhmm, money } from '../lib/dates.js';
import { settingsOf } from '../lib/defaults.js';
import { payNow, onlineKd } from './bookings.js';
import { roomNo, typeName } from './inventory.js';

export const EV = {
  created: 'ยืนยันการรับจอง', slip: 'ได้รับสลิปแล้ว', confirmed: 'ยืนยันการจองแล้ว', cancelled: 'ยกเลิกการจอง',
  expired: 'การจองหมดเวลาชำระเงิน', reminder: 'แจ้งเตือนก่อนเข้าพัก', lookup: 'รหัสการจองของคุณ', resend: 'ข้อมูลการจองของคุณ',
};

async function deliver(_msg) {
  // TODO(เฟส 2): ส่งอีเมล / LINE จริง
}

/** ส่งแจ้งเตือนตามช่องทางที่ลูกค้าเลือกและที่พักเปิดไว้ · คืนรายการข้อความที่ส่ง */
export async function notifyGuest(prisma, tenant, ctx, b, ev, extra = {}) {
  if (!b) return [];
  const s = settingsOf(tenant), n = s.notify, pref = b.notify || {};
  if (['created', 'slip', 'confirmed', 'cancelled', 'reminder'].includes(ev) && !n.events[ev]) return [];
  if (ev === 'expired' && !n.events.cancelled) return [];
  const ch = [];
  if (n.email && pref.email && b.email) ch.push('email');
  if (n.line && n.lineConnected && pref.line) ch.push('line');
  if (extra.forceEmail && b.email && !ch.includes('email')) ch.push('email');
  if (!ch.length) return [];

  const intro = {
    created: b.status === 'paid_review' ? 'ได้รับการจองและสลิปของคุณแล้ว ที่พักกำลังตรวจสอบการชำระเงิน'
      : `ได้รับการจองของคุณแล้ว กรุณาชำระเงินและแนบสลิปภายใน ${b.holdUntil ? hhmm(b.holdUntil) + ' น.' : 'เวลาที่กำหนด'} มิฉะนั้นห้องจะถูกปล่อยว่าง`,
    slip: 'ได้รับสลิปการชำระเงินแล้ว ที่พักกำลังตรวจสอบ',
    confirmed: 'ที่พักยืนยันการจองของคุณเรียบร้อยแล้ว แล้วพบกันนะคะ',
    cancelled: 'การจองของคุณถูกยกเลิกแล้ว',
    expired: 'การจองถูกยกเลิกอัตโนมัติ เนื่องจากไม่ได้ชำระเงิน/แนบสลิปภายในเวลาที่กำหนด หากยังต้องการเข้าพัก กรุณาจองใหม่',
    reminder: `อีก ${diffDays(today(), b.checkin)} วันถึงวันเข้าพัก เช็คอินได้ตั้งแต่ ${s.checkin} น.`,
    lookup: 'มีคำขอค้นหาการจองด้วยข้อมูลของคุณ นี่คือรายละเอียดการจอง',
    resend: 'รายละเอียดการจองของคุณ',
  }[ev] || '';
  const lines = [intro, '', `รหัสการจอง: ${b.code}`, `เข้าพัก: ${th(b.checkin)} – ${th(b.checkout)} (${diffDays(b.checkin, b.checkout)} คืน)`,
    ...b.items.map((i) => `• ${typeName(ctx, i.typeId)} · ห้อง ${roomNo(ctx, i.roomId)}`), `ยอดรวม: ${money(b.total)}`];
  if (b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup'].includes(ev)) {
    lines.push(`ชำระตอนนี้: ${money(payNow(b))}${onlineKd(b) ? ` (รวม${b.keyDep.label} ${money(onlineKd(b))} ได้คืนหลังเช็คเอาท์)` : ''}`);
    if (s.promptpay) lines.push('พร้อมเพย์: ' + s.promptpay);
    if (s.bankAcc) lines.push(`${s.bank} ${s.bankAcc}`);
  }
  lines.push('', `${tenant.name}${s.phone ? ' · โทร ' + s.phone : ''}`);

  const sent = [];
  for (const chn of ch) {
    const msg = await prisma.outboxMessage.create({
      data: {
        tenantId: tenant.id, code: b.code, ev, channel: chn, at: today(), lines,
        to: chn === 'email' ? b.email : (pref.lineName || b.name) + ' (LINE)',
        from: chn === 'email' ? `${tenant.name} <no-reply@${tenant.slug}.${config.domain}>` : 'LINE OA ' + (n.lineOA || tenant.name),
        subject: `[${tenant.name}] ${EV[ev] || ev} · ${b.code}`,
        link: `/h/${tenant.slug}/my/${b.token}`,
      },
    });
    await deliver(msg);
    sent.push(msg);
  }
  return sent;
}

export function channelsText(ms) {
  return [...new Set(ms.map((m) => m.channel))].map((x) => (x === 'email' ? 'อีเมล' : 'LINE')).join(' และ ');
}
