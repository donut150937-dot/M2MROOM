// การแจ้งเตือนลูกค้า (อีเมล / LINE)
//
// ทุกข้อความถูกบันทึกในตาราง OutboxMessage เสมอ แล้วส่งจริงเมื่อตั้งค่าผู้ให้บริการไว้:
//   • อีเมล — SMTP (เช่น Gmail + App Password: SMTP_HOST/PORT/USER/PASS) หรือ Resend (RESEND_API_KEY + EMAIL_FROM)
//   • LINE  — LINE Messaging API ของแต่ละที่พัก (ตั้งค่าที่ ตั้งค่าระบบจอง → การแจ้งเตือน)
//            ส่งได้เมื่อลูกค้าเข้าสู่ระบบด้วย LINE ตอนจอง (ได้ userId) และเพิ่ม OA เป็นเพื่อนแล้ว
// ถ้ายังไม่ได้ตั้งค่า ข้อความจะมีสถานะ "simulated" (บันทึกไว้ดูได้ในหลังบ้าน แต่ไม่ได้ส่งออกไป)
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { today, th, diffDays, hhmm, money } from '../lib/dates.js';
import { settingsOf } from '../lib/defaults.js';
import { payNow, onlineKd } from './bookings.js';
import { roomNo, typeName } from './inventory.js';
import { lineReady, lineLoginReady, lineAccessToken } from './lineSettings.js';

export const EV = {
  created: 'ยืนยันการรับจอง', slip: 'ได้รับสลิปแล้ว', confirmed: 'ยืนยันการจองแล้ว', cancelled: 'ยกเลิกการจอง',
  expired: 'การจองหมดเวลาชำระเงิน', reminder: 'แจ้งเตือนก่อนเข้าพัก', lookup: 'รหัสการจองของคุณ', resend: 'ข้อมูลการจองของคุณ',
  doc: 'ใบเสร็จ / ใบกำกับภาษี',
};

// เปิดให้ลูกค้าเลือก LINE ได้ไหม: ตั้งค่า LINE จริงครบ หรือโหมดจำลองของข้อมูลตัวอย่าง (lineConnected โดยไม่มีรหัส)
export const lineOffered = (n) => lineLoginReady(n) || !!(n.line && n.lineConnected && !lineReady(n));
export { lineReady, lineLoginReady };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- SMTP (เช่น Gmail) ----------
let transport = null;
export const smtpReady = () => !!(config.smtp.host && config.smtp.user && config.smtp.pass);
export const emailReady = () => smtpReady() || !!(config.resendKey && config.emailFrom);

function emailHtml(msg, linkUrl) {
  return `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#1B2B2A;max-width:560px">${msg.lines.map((l) => (l ? esc(l) : '<br>')).join('<br>')}<p style="margin-top:20px"><a href="${esc(linkUrl)}" style="background:#0F6B63;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">เปิดดูการจอง</a></p></div>`;
}

async function sendSmtp(msg, linkUrl) {
  transport ||= nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
  // Gmail บังคับให้อีเมลผู้ส่งเป็นบัญชีที่ล็อกอิน · ชื่อผู้ส่งแสดงเป็นชื่อที่พัก
  const name = String(msg.fromName || '').replace(/["\\<>\r\n]/g, '').trim();
  try {
    await transport.sendMail({
      from: { name, address: config.smtp.user }, to: msg.to, subject: msg.subject,
      html: emailHtml(msg, linkUrl), text: msg.lines.join('\n') + '\n\n' + linkUrl,
    });
    return { status: 'sent' };
  } catch (e) {
    return { status: 'failed', error: `SMTP: ${e.message}`.slice(0, 300) };
  }
}

async function sendEmail(msg, linkUrl) {
  if (smtpReady()) return sendSmtp(msg, linkUrl);
  if (!config.resendKey || !config.emailFrom) return { status: 'simulated' };
  // EMAIL_FROM ใส่ได้ทั้ง "noreply@mail.example.com" หรือ "ชื่อ <noreply@mail.example.com>"
  const fromAddr = ((config.emailFrom.match(/<([^>]+)>/) || [, config.emailFrom])[1] || '').trim().replace(/^"|"$/g, '');
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(fromAddr)) {
    return { status: 'failed', error: `EMAIL_FROM ไม่ใช่อีเมล (ตอนนี้คือ "${config.emailFrom}") — ต้องเป็นเช่น noreply@mail.m2mroom.com` };
  }
  const html = emailHtml(msg, linkUrl);
  const send = (from) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html, text: msg.lines.join('\n') + '\n\n' + linkUrl }),
  });
  // ชื่อผู้ส่ง = ชื่อที่พัก (ครอบด้วย "..." กันอักขระพิเศษ) · ถ้า Resend ไม่รับชื่อ ส่งใหม่ด้วยอีเมลอย่างเดียว
  const name = String(msg.fromName || '').replace(/["\\<>\r\n]/g, '').trim();
  let r = await send(name ? `"${name}" <${fromAddr}>` : fromAddr);
  if (r.status === 422 && name) r = await send(fromAddr);
  if (!r.ok) return { status: 'failed', error: `Resend ${r.status}: ${(await r.text()).slice(0, 200)}` };
  return { status: 'sent' };
}

async function sendLine(token, userId, msg, linkUrl) {
  if (!token || !userId) return { status: 'simulated' };
  const text = (msg.lines.join('\n') + '\n\n' + linkUrl).slice(0, 4900);
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: userId, messages: [{ type: 'text', text }] }),
  });
  if (!r.ok) return { status: 'failed', error: `LINE ${r.status}: ${(await r.text()).slice(0, 200)}` };
  return { status: 'sent' };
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
    cancelled: 'การจองของคุณถูกยกเลิกแล้ว',
    expired: 'การจองถูกยกเลิกอัตโนมัติ เนื่องจากไม่ได้ชำระเงิน/แนบสลิปภายในเวลาที่กำหนด หากยังต้องการเข้าพัก กรุณาจองใหม่',
    reminder: `อีก ${diffDays(today(), b.checkin)} วันถึงวันเข้าพัก เช็คอินได้ตั้งแต่ ${s.checkin} น.`,
    lookup: 'มีคำขอค้นหาการจองด้วยข้อมูลของคุณ นี่คือรายละเอียดการจอง',
    resend: 'รายละเอียดการจองของคุณ',
    doc: doc ? `${doc.title} เลขที่ ${doc.no} ยอด ${money(doc.total)} พร้อมแล้ว เปิดดู/พิมพ์ได้จากลิงก์ด้านล่าง` : '',
  }[ev] || '';
  const lines = [intro, '', `รหัสการจอง: ${b.code}`, `เข้าพัก: ${th(b.checkin)} – ${th(b.checkout)} (${diffDays(b.checkin, b.checkout)} คืน)`,
    ...b.items.map((i) => `• ${typeName(ctx, i.typeId)} · ห้อง ${roomNo(ctx, i.roomId)}`), `ยอดรวม: ${money(b.total)}`];
  if (b.status === 'pending_payment' && ['created', 'reminder', 'resend', 'lookup'].includes(ev)) {
    lines.push(`ชำระตอนนี้: ${money(payNow(b))}${onlineKd(b) ? ` (รวม${b.keyDep.label} ${money(onlineKd(b))} ได้คืนหลังเช็คเอาท์)` : ''}`);
    if (s.promptpay) lines.push('พร้อมเพย์: ' + s.promptpay);
    if (s.bankAcc) lines.push(`${s.bank} ${s.bankAcc}`);
  }
  lines.push('', `${tenant.name}${s.phone ? ' · โทร ' + s.phone : ''}`);
  const link = doc ? `/h/${tenant.slug}/doc/${b.token}/${doc.no}` : `/h/${tenant.slug}/my/${b.token}`;
  const linkUrl = (config.appUrl || '') + link;

  const sent = [];
  for (const chn of ch) {
    const msg = {
      channel: chn, lines, fromName: tenant.name,
      to: chn === 'email' ? b.email : (pref.lineName || b.name) + ' (LINE)',
      subject: `[${tenant.name}] ${EV[ev] || ev} · ${b.code}`,
    };
    let result;
    try {
      result = chn === 'email' ? await sendEmail(msg, linkUrl) : await sendLine(lineReady(n) ? await lineAccessToken(n) : '', pref.lineUserId, msg, linkUrl);
    } catch (e) { result = { status: 'failed', error: e.message }; }
    if (result.status === 'failed') console.error('[notify]', chn, result.error);
    const row = await prisma.outboxMessage.create({
      data: {
        tenantId: tenant.id, code: b.code, ev, channel: chn, at: today(), lines, link, to: msg.to, subject: msg.subject,
        from: chn === 'email' ? `${tenant.name} <${smtpReady() ? config.smtp.user : config.emailFrom || 'no-reply@' + config.domain}>` : 'LINE OA ' + (n.lineOA || tenant.name),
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
