// การแจ้งเตือนลูกค้า (อีเมล / LINE)
//
// ทุกข้อความถูกบันทึกในตาราง OutboxMessage เสมอ แล้วส่งจริงเมื่อตั้งค่าผู้ให้บริการไว้:
//   • อีเมล — อีเมลของที่พักเอง (ตั้งค่าที่หลังบ้าน) หรือของแพลตฟอร์ม (SMTP / Resend) ดู services/email.js
//   • LINE  — LINE Messaging API ของแต่ละที่พัก (ตั้งค่าที่ ตั้งค่าระบบจอง → การแจ้งเตือน)
//            ส่งได้เมื่อลูกค้าเข้าสู่ระบบด้วย LINE ตอนจอง (ได้ userId) และเพิ่ม OA เป็นเพื่อนแล้ว
// ถ้ายังไม่ได้ตั้งค่า ข้อความจะมีสถานะ "simulated" (บันทึกไว้ดูได้ในหลังบ้าน แต่ไม่ได้ส่งออกไป)
import { config } from '../config.js';
import { today, diffDays, hhmm, money } from '../lib/dates.js';
import { settingsOf, payOf } from '../lib/defaults.js';
import { payNow, onlineKd, paidSummary, paidSum } from './bookings.js';
import { termsList, mapLink } from '../lib/terms.js';
import { cleanLang, tr, fmtDate, bankTxt, siteName, labelTxt, localSettings, localCtx } from '../lib/i18n.js';
import { roomNo, typeName } from './inventory.js';
import { lineReady, lineLoginReady, lineAccessToken } from './lineSettings.js';
import { sendMail, bookingEmailHtml, tenantSmtp, platformSmtp, discTxt } from './email.js';
import { bookingFlex } from './lineFlex.js';
export { emailReady, smtpReady } from './email.js';

export const EV = {
  created: 'ยืนยันการรับจอง', slip: 'ได้รับสลิปแล้ว', confirmed: 'ยืนยันการจองแล้ว', cancelled: 'ยกเลิกการจอง',
  expired: 'การจองหมดเวลาชำระเงิน', reminder: 'แจ้งเตือนก่อนเข้าพัก', lookup: 'รหัสการจองของคุณ', resend: 'ข้อมูลการจองของคุณ',
  doc: 'ใบเสร็จ / ใบกำกับภาษี', changed: 'เปลี่ยนวันเข้าพัก / ห้อง', extras: 'อัปเดตรายการเสริม',
};

// เปิดให้ลูกค้าเลือก LINE ได้ไหม: ตั้งค่า LINE จริงครบ หรือโหมดจำลองของข้อมูลตัวอย่าง (lineConnected โดยไม่มีรหัส)
export const lineOffered = (n) => lineLoginReady(n) || !!(n.line && n.lineConnected && !lineReady(n));
export { lineReady, lineLoginReady };


// ส่ง LINE เป็นการ์ด (Flex) หน้าตาเหมือนอีเมล · ถ้า LINE ไม่รับการ์ด (400) ส่งเป็นข้อความธรรมดาแทน
export async function sendLine(token, userId, msg, linkUrl, flex) {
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
export async function notifyGuest(prisma, tenant0, ctx0, b, ev, extra = {}) {
  if (!b) return [];
  // ภาษาที่ลูกค้าใช้ตอนจอง (notify.lang) · ข้อความของที่พักใช้คำแปลที่ที่พักกรอกไว้ ถ้ามี
  const s0 = settingsOf(tenant0), pref = b.notify || {}, lang = cleanLang(pref.lang);
  const s = localSettings(s0, lang), ctx = localCtx(ctx0, s0, lang), tenant = { ...tenant0, name: siteName(tenant0, s0, lang) };
  const n = s.notify, L = tr(lang), D = fmtDate(lang), lb = labelTxt(s0, lang), title = L(EV[ev] || ev);
  if (['created', 'slip', 'confirmed', 'cancelled', 'reminder'].includes(ev) && !n.events[ev]) return [];
  if (ev === 'expired' && !n.events.cancelled) return [];
  const ch = [];
  if (n.email && pref.email && b.email) ch.push('email');
  if (lineOffered(n) && pref.line) ch.push('line');
  if (extra.forceEmail && b.email && !ch.includes('email')) ch.push('email');
  if (extra.only) ch.splice(0, ch.length, ...ch.filter((x) => x === extra.only)); // ส่งช่องทางเดียว
  if (!ch.length) return [];

  const doc = extra.doc;
  const intro = {
    created: b.status === 'paid_review' ? L('ได้รับการจองและสลิปของคุณแล้ว ที่พักกำลังตรวจสอบการชำระเงิน')
      : L('ได้รับการจองของคุณแล้ว กรุณาชำระเงินและแนบสลิปภายใน {0} มิฉะนั้นห้องจะถูกปล่อยว่าง', [b.holdUntil ? L('{0} น.', [hhmm(b.holdUntil)]) : L('เวลาที่กำหนด')]),
    slip: L('ได้รับสลิปการชำระเงินแล้ว ที่พักกำลังตรวจสอบ'),
    confirmed: L('ที่พักยืนยันการจองของคุณเรียบร้อยแล้ว แล้วพบกันนะคะ'),
    cancelled: b.noRefund ? L('การจองของคุณถูกยกเลิกแล้ว · ตามเงื่อนไขการยกเลิก ที่พักไม่คืนเงินที่ชำระแล้ว {0}', [money(paidSum(b))]) : L('การจองของคุณถูกยกเลิกแล้ว'),
    expired: L('การจองถูกยกเลิกอัตโนมัติ เนื่องจากไม่ได้ชำระเงิน/แนบสลิปภายในเวลาที่กำหนด หากยังต้องการเข้าพัก กรุณาจองใหม่'),
    reminder: L('อีก {0} วันถึงวันเข้าพัก เช็คอินได้ตั้งแต่ {1} น.', [diffDays(today(), b.checkin), s.checkin]),
    lookup: L('มีคำขอค้นหาการจองด้วยข้อมูลของคุณ นี่คือรายละเอียดการจอง'),
    resend: L('รายละเอียดการจองของคุณ'),
    changed: L('ที่พักได้เปลี่ยนรายละเอียดการจองของคุณแล้ว (วันเข้าพัก / ห้อง) กรุณาตรวจสอบรายละเอียดใหม่ด้านล่าง'),
    extras: L('ที่พักได้ปรับรายการเสริมในการจองของคุณแล้ว กรุณาตรวจสอบยอดใหม่ด้านล่าง'),
    doc: doc ? L('{0} เลขที่ {1} ยอด {2} พร้อมแล้ว เปิดดู/พิมพ์ได้จากลิงก์ด้านล่าง', [L(doc.title), doc.no, money(doc.total)]) : '',
  }[ev] || '';
  const exRoom = (x) => { const i = b.items.length > 1 && x.room && b.items.find((y) => y.id === x.room); return i && i.roomId ? L('ห้อง {0}', [roomNo(ctx, i.roomId)]) : ''; };
  const extras = (b.extras || []).map((x) => ({ name: lb(x.name) + (x.qty > 1 ? ' × ' + x.qty : ''), room: exRoom(x), amount: x.amount })); // รายการเสริม · room = ห้องที่ขอ (จองหลายห้อง)
  const lines = [intro, '', L('รหัสการจอง: {0}', [b.code]), b.createdAt > b.checkin ? L('เช็คอิน: {0} · เข้าพักได้ทันที (จองหลังเที่ยงคืน)', [D(b.checkin)]) : L('เช็คอิน: {0} ตั้งแต่ {1} น.', [D(b.checkin), s.checkin]), L('เช็คเอาท์: {0} ก่อน {1} น.', [D(b.checkout), s.checkout]), L('จำนวน: {0} คืน · {1} ห้อง · {2} ท่าน', [diffDays(b.checkin, b.checkout), b.items.length, b.guests]),
    ...b.items.map((i) => L('• {0} · ห้อง {1}', [typeName(ctx, i.typeId), roomNo(ctx, i.roomId)])),
    ...extras.map((x) => `• ${x.name}${x.room ? ' · ' + x.room : ''} · ${money(x.amount)}`),
    ...(b.discount ? [L('ค่าห้อง: {0}', [money(b.discount.sub)]), L('ส่วนลด ({0}): -{1}', [discTxt(L, b.discount), money(b.discount.amount)])] : []), L('ยอดรวม: {0}', [money(b.total)])];
  if (b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup', 'extras'].includes(ev)) {
    lines.push(onlineKd(b) ? L('ชำระตอนนี้: {0} (รวม{1} {2} ได้คืนหลังเช็คเอาท์)', [money(payNow(b)), lb(b.keyDep.label), money(onlineKd(b))]) : L('ชำระตอนนี้: {0}', [money(payNow(b))]));
    const pm = payOf(s);
    if (pm.promptpay) lines.push(L('พร้อมเพย์: {0}', [pm.promptpay]));
    if (pm.bankAcc) lines.push(`${bankTxt(lang, pm.bank)} ${pm.bankAcc}${pm.accName ? ' · ' + pm.accName : ''}`);
  }
  // ยอดที่จ่ายแล้ว (รวมเงินประกัน) และคงเหลือ — สำหรับการจองที่ไม่ได้รอชำระ
  const ps = paidSummary(b);
  const paidInfo = !['pending_payment', 'cancelled'].includes(b.status) && ps.all > 0 ? {
    all: ps.all, note: ps.kd ? L(extras.length ? 'ค่าห้องและรายการเสริม {0} + {1} {2} · {3}ได้คืนหลังเช็คเอาท์' : 'ค่าห้อง {0} + {1} {2} · {3}ได้คืนหลังเช็คเอาท์', [money(ps.room), lb(ps.label), money(ps.kd), lb(ps.label)]) : '',
    due: ['confirmed', 'paid_review', 'checked_in'].includes(b.status) || (b.status === 'checked_out' && extras.length) ? ps.due : 0, // เช็คเอาท์แล้ว: แจ้งเฉพาะที่มีรายการเสริมเพิ่ม
  } : null;
  if (paidInfo) {
    lines.push(L('ชำระแล้ว: {0}', [money(paidInfo.all)]) + (paidInfo.note ? ` (${paidInfo.note})` : ''));
    if (paidInfo.due) lines.push(['checked_in', 'checked_out'].includes(b.status) ? L('คงเหลือชำระ: {0}', [money(paidInfo.due)]) : L('คงเหลือชำระตอนเช็คอิน: {0}', [money(paidInfo.due)]));
  }
  // เงื่อนไขการจอง (ข้อความรายละเอียดการจอง) + ลิงก์แผนที่ (ทุกข้อความที่ยังไม่ยกเลิก)
  const terms = ['created', 'slip', 'confirmed', 'reminder', 'lookup', 'resend', 'changed'].includes(ev) ? [s.cancelDays > 0 ? L('ยกเลิกฟรีก่อนเข้าพัก {0} วัน', [s.cancelDays]) : L('ไม่สามารถยกเลิก/คืนเงินได้'), ...termsList(s.terms)] : [];
  const map = ['cancelled', 'expired'].includes(ev) ? '' : mapLink(s);
  if (terms.length) lines.push('', L('เงื่อนไขการจอง'), ...terms.map((x, i) => `${i + 1}. ${x}`));
  lines.push('', tenant.name + (s.phone ? L(' · โทร {0}', [s.phone]) : ''));
  if (s.address) lines.push(s.address);
  if (map) lines.push(L('แผนที่: {0}', [map]));
  const link = doc ? `/h/${tenant.slug}/doc/${b.token}/${doc.no}` : `/h/${tenant.slug}/my/${b.token}`;
  const linkUrl = (config.appUrl || '') + link + (lang === 'th' ? '' : '?lang=' + lang); // เปิดแล้วหน้าเว็บเป็นภาษาเดียวกับข้อความ

  const rooms = b.items.map((i) => ({ typeName: typeName(ctx, i.typeId), roomNo: roomNo(ctx, i.roomId), total: i.total }));
  const payInfo = b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup', 'extras'].includes(ev) ? {
    amount: payNow(b), note: onlineKd(b) ? L('รวม{0} {1} (ได้คืนหลังเช็คเอาท์)', [lb(b.keyDep.label), money(onlineKd(b))]) : '',
    ...(() => { const pm = payOf(s); return { promptpay: pm.promptpay, bank: pm.bankAcc ? `${bankTxt(lang, pm.bank)} ${pm.bankAcc}${pm.accName ? ' · ' + pm.accName : ''}` : '', bankQr: pm.bankQr ? `${config.apiUrl}/api/public/photos/${pm.bankQr.id}` : '' }; })(),
    deadline: b.holdUntil ? L('{0} น.', [hhmm(b.holdUntil)]) : '',
  } : null;
  const emailFrom = (tenantSmtp(s) || platformSmtp() || {}).user || config.emailFrom || 'no-reply@' + config.domain;

  const sent = [];
  for (const chn of ch) {
    const msg = {
      channel: chn, lines, fromName: tenant.name,
      to: chn === 'email' ? b.email : (pref.lineName || b.name) + ' (LINE)',
      subject: `[${tenant.name}] ${title} · ${b.code}`,
    };
    const card = { tenant, s, b, rooms, extras, lang, title, intro, linkUrl, linkLabel: doc ? L('เปิด / ดาวน์โหลดเอกสาร') : L('เปิดดูการจอง'), payInfo, paidInfo, doc: doc && { ...doc, title: L(doc.title) }, terms, map };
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

export function channelsText(ms, lang = 'th') {
  const L = tr(lang);
  return [...new Set(ms.map((m) => m.channel))].map((x) => (x === 'email' ? L('อีเมล') : 'LINE')).join(L(' และ '));
}
