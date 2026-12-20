// การแจ้งเตือนลูกค้า (อีเมล / LINE)
//
// ทุกข้อความถูกบันทึกในตาราง OutboxMessage เสมอ แล้วส่งจริงเมื่อตั้งค่าผู้ให้บริการไว้:
//   • อีเมล — อีเมลของที่พักเอง (ตั้งค่าที่หลังบ้าน) หรือของแพลตฟอร์ม (SMTP / Resend) ดู services/email.js
//   • LINE  — LINE Messaging API ของแต่ละที่พัก (ตั้งค่าที่ ตั้งค่าระบบจอง → การแจ้งเตือน)
//            ส่งได้เมื่อลูกค้าเข้าสู่ระบบด้วย LINE ตอนจอง (ได้ userId) และเพิ่ม OA เป็นเพื่อนแล้ว
// ถ้ายังไม่ได้ตั้งค่า ข้อความจะมีสถานะ "simulated" (บันทึกไว้ดูได้ในหลังบ้าน แต่ไม่ได้ส่งออกไป)
import { config } from '../config.js';
import { today, th, diffDays, hhmm, money } from '../lib/dates.js';
import { settingsOf, payOf } from '../lib/defaults.js';
import { payNow, onlineKd, paidSummary, discText, paidSum } from './bookings.js';
import { bookingTerms, mapLink } from '../lib/terms.js';
import { roomNo, typeName } from './inventory.js';
import { lineReady, lineLoginReady, lineAccessToken } from './lineSettings.js';
import { sendMail, bookingEmailHtml, tenantSmtp, platformSmtp } from './email.js';
import { bookingFlex } from './lineFlex.js';
export { emailReady, smtpReady } from './email.js';

export const EV = {
  created: 'ยืนยันการรับจอง', slip: 'ได้รับสลิปแล้ว', confirmed: 'ยืนยันการจองแล้ว', cancelled: 'ยกเลิกการจอง',
  expired: 'การจองหมดเวลาชำระเงิน', reminder: 'แจ้งเตือนก่อนเข้าพัก', lookup: 'รหัสการจองของคุณ', resend: 'ข้อมูลการจองของคุณ',
  doc: 'ใบเสร็จ / ใบกำกับภาษี', changed: 'เปลี่ยนวันเข้าพัก / ห้อง',
};

// เปิดให้ลูกค้าเลือก LINE ได้ไหม: ตั้งค่า LINE จริงครบ หรือโหมดจำลองของข้อมูลตัวอย่าง (lineConnected โดยไม่มีรหัส)
export const lineOffered = (n) => lineLoginReady(n) || !!(n.line && n.lineConnected && !lineReady(n));
export { lineReady, lineLoginReady };


// ส่ง LINE เป็นการ์ด (Flex) หน้าตาเหมือนอีเมล · ถ้า LINE ไม่รับการ์ด (400) ส่งเป็นข้อความธรรมดาแทน
async function sendLine(token, userId, msg, linkUrl, flex) {
  if (!token || !userId) return { status: 'simulated' };
  const push = (message) => fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: userId, messages: [message] }),
  });
  const text = { type: 'text', text: (msg.lines.join('\n') + '\n\n' + linkUrl).slice(0, 4900) };
  let note = '';
  if (flex) {
    const r = await push(flex);
    if (r.ok) return { status: 'sent' };
    const err = `LINE ${r.status}: ${(await r.text()).slice(0, 200)}`;
    if (r.status !== 400) return { status: 'failed', error: err };
    note = 'การ์ดไม่ผ่าน ส่งเป็นข้อความแทน · ' + err;
    console.error('[notify] line flex', err);
  }
  const r = await push(text);
  if (!r.ok) return { status: 'failed', error: `LINE ${r.status}: ${(await r.text()).slice(0, 200)}` };
  return { status: 'sent', ...(note ? { error: note.slice(0, 300) } : {}) };
}

/** ส่งแจ้งเตือนตามช่องทางที่ลูกค้าเลือกและที่พักเปิดไว้ · คืนรายการข้อความที่ส่ง */
export async function notifyGuest(prisma, tenant, ctx, b, ev, extra = {}) {
  if (!b) return [];
  const s = settingsOf(tenant), n = s.notify, pref = b.notify || {};
  if (['created', 'slip', 'confirmed', 'cancelled', 'reminder'].includes(ev) && !n.events[ev]) return [];
  if (ev === 'expired' && !n.events.cancelled) return [];
  const ch = [];
  if (n.email && pref.email && b.email) ch.push('email');
  if (lineOffered(n) && pref.line) ch.push('line');
  if (extra.forceEmail && b.email && !ch.includes('email')) ch.push('email');
  if (!ch.length) return [];

  const doc = extra.doc;
  const intro = {
    created: b.status === 'paid_review' ? 'ได้รับการจองและสลิปของคุณแล้ว ที่พักกำลังตรวจสอบการชำระเงิน'
      : `ได้รับการจองของคุณแล้ว กรุณาชำระเงินและแนบสลิปภายใน ${b.holdUntil ? hhmm(b.holdUntil) + ' น.' : 'เวลาที่กำหนด'} มิฉะนั้นห้องจะถูกปล่อยว่าง`,
    slip: 'ได้รับสลิปการชำระเงินแล้ว ที่พักกำลังตรวจสอบ',
    confirmed: 'ที่พักยืนยันการจองของคุณเรียบร้อยแล้ว แล้วพบกันนะคะ',
    cancelled: b.noRefund ? `การจองของคุณถูกยกเลิกแล้ว · ตามเงื่อนไขการยกเลิก ที่พักไม่คืนเงินที่ชำระแล้ว ${money(paidSum(b))}` : 'การจองของคุณถูกยกเลิกแล้ว',
    expired: 'การจองถูกยกเลิกอัตโนมัติ เนื่องจากไม่ได้ชำระเงิน/แนบสลิปภายในเวลาที่กำหนด หากยังต้องการเข้าพัก กรุณาจองใหม่',
    reminder: `อีก ${diffDays(today(), b.checkin)} วันถึงวันเข้าพัก เช็คอินได้ตั้งแต่ ${s.checkin} น.`,
    lookup: 'มีคำขอค้นหาการจองด้วยข้อมูลของคุณ นี่คือรายละเอียดการจอง',
    resend: 'รายละเอียดการจองของคุณ',
    changed: 'ที่พักได้เปลี่ยนรายละเอียดการจองของคุณแล้ว (วันเข้าพัก / ห้อง) กรุณาตรวจสอบรายละเอียดใหม่ด้านล่าง',
    doc: doc ? `${doc.title} เลขที่ ${doc.no} ยอด ${money(doc.total)} พร้อมแล้ว เปิดดู/พิมพ์ได้จากลิงก์ด้านล่าง` : '',
  }[ev] || '';
  const lines = [intro, '', `รหัสการจอง: ${b.code}`, `เช็คอิน: ${th(b.checkin)} ${b.createdAt > b.checkin ? '· เข้าพักได้ทันที (จองหลังเที่ยงคืน)' : 'ตั้งแต่ ' + s.checkin + ' น.'}`, `เช็คเอาท์: ${th(b.checkout)} ก่อน ${s.checkout} น.`, `จำนวน: ${diffDays(b.checkin, b.checkout)} คืน · ${b.items.length} ห้อง · ${b.guests} ท่าน`,
    ...b.items.map((i) => `• ${typeName(ctx, i.typeId)} · ห้อง ${roomNo(ctx, i.roomId)}`),
    ...(b.discount ? [`ค่าห้อง: ${money(b.discount.sub)}`, `ส่วนลด (${discText(b.discount)}): -${money(b.discount.amount)}`] : []), `ยอดรวม: ${money(b.total)}`];
  if (b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup'].includes(ev)) {
    lines.push(`ชำระตอนนี้: ${money(payNow(b))}${onlineKd(b) ? ` (รวม${b.keyDep.label} ${money(onlineKd(b))} ได้คืนหลังเช็คเอาท์)` : ''}`);
    const pm = payOf(s);
    if (pm.promptpay) lines.push('พร้อมเพย์: ' + pm.promptpay);
    if (pm.bankAcc) lines.push(`${pm.bank} ${pm.bankAcc}${pm.accName ? ' · ' + pm.accName : ''}`);
  }
  // ยอดที่จ่ายแล้ว (รวมเงินประกัน) และคงเหลือ — สำหรับการจองที่ไม่ได้รอชำระ
  const ps = paidSummary(b);
  const paidInfo = !['pending_payment', 'cancelled'].includes(b.status) && ps.all > 0 ? {
    all: ps.all, note: ps.kd ? `ค่าห้อง ${money(ps.room)} + ${ps.label} ${money(ps.kd)} · ${ps.label}ได้คืนหลังเช็คเอาท์` : '',
    due: ['confirmed', 'paid_review', 'checked_in'].includes(b.status) ? ps.due : 0,
  } : null;
  if (paidInfo) {
    lines.push(`ชำระแล้ว: ${money(paidInfo.all)}${paidInfo.note ? ` (${paidInfo.note})` : ''}`);
    if (paidInfo.due) lines.push(`คงเหลือชำระ${b.status === 'checked_in' ? '' : 'ตอนเช็คอิน'}: ${money(paidInfo.due)}`);
  }
  // เงื่อนไขการจอง (ข้อความรายละเอียดการจอง) + ลิงก์แผนที่ (ทุกข้อความที่ยังไม่ยกเลิก)
  const terms = ['created', 'slip', 'confirmed', 'reminder', 'lookup', 'resend', 'changed'].includes(ev) ? bookingTerms(s) : [];
  const map = ['cancelled', 'expired'].includes(ev) ? '' : mapLink(s);
  if (terms.length) lines.push('', 'เงื่อนไขการจอง', ...terms.map((x, i) => `${i + 1}. ${x}`));
  lines.push('', `${tenant.name}${s.phone ? ' · โทร ' + s.phone : ''}`);
  if (s.address) lines.push(s.address);
  if (map) lines.push('แผนที่: ' + map);
  const link = doc ? `/h/${tenant.slug}/doc/${b.token}/${doc.no}` : `/h/${tenant.slug}/my/${b.token}`;
  const linkUrl = (config.appUrl || '') + link;

  const rooms = b.items.map((i) => ({ typeName: typeName(ctx, i.typeId), roomNo: roomNo(ctx, i.roomId), total: i.total }));
  const payInfo = b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup'].includes(ev) ? {
    amount: payNow(b), note: onlineKd(b) ? `รวม${b.keyDep.label} ${money(onlineKd(b))} (ได้คืนหลังเช็คเอาท์)` : '',
    ...(() => { const pm = payOf(s); return { promptpay: pm.promptpay, bank: pm.bankAcc ? `${pm.bank} ${pm.bankAcc}${pm.accName ? ' · ' + pm.accName : ''}` : '', bankQr: pm.bankQr ? `${config.apiUrl}/api/public/photos/${pm.bankQr.id}` : '' }; })(),
    deadline: b.holdUntil ? hhmm(b.holdUntil) + ' น.' : '',
  } : null;
  const emailFrom = (tenantSmtp(s) || platformSmtp() || {}).user || config.emailFrom || 'no-reply@' + config.domain;

  const sent = [];
  for (const chn of ch) {
    const msg = {
      channel: chn, lines, fromName: tenant.name,
      to: chn === 'email' ? b.email : (pref.lineName || b.name) + ' (LINE)',
      subject: `[${tenant.name}] ${EV[ev] || ev} · ${b.code}`,
    };
    const card = { tenant, s, b, rooms, title: EV[ev] || ev, intro, linkUrl, linkLabel: doc ? 'เปิด / ดาวน์โหลดเอกสาร' : 'เปิดดูการจอง', payInfo, paidInfo, doc, terms, map };
    let result;
    try {
      result = chn === 'email'
        ? await sendMail(s, { to: msg.to, subject: msg.subject, fromName: tenant.name, text: lines.join('\n') + '\n\n' + linkUrl, html: bookingEmailHtml(card) })
        : await sendLine(lineReady(n) ? await lineAccessToken(n) : '', pref.lineUserId, msg, linkUrl, bookingFlex(card));
    } catch (e) { result = { status: 'failed', error: e.message }; }
    if (result.status === 'failed') console.error('[notify]', chn, result.error);
    const row = await prisma.outboxMessage.create({
      data: {
        tenantId: tenant.id, code: b.code, ev, channel: chn, at: today(), lines, link, to: msg.to, subject: msg.subject,
        from: chn === 'email' ? `${tenant.name} <${result.via || emailFrom}>` : 'LINE OA ' + (n.lineOA || tenant.name),
        status: result.status, error: result.error || '',
      },
    });
    sent.push(row);
  }
  return sent;
}

export function channelsText(ms) {
  return [...new Set(ms.map((m) => m.channel))].map((x) => (x === 'email' ? 'อีเมล' : 'LINE')).join(' และ ');
}
