// การส่งอีเมล + หน้าตาอีเมลถึงลูกค้า
//
// ลำดับช่องทางส่ง:
//   1) อีเมลของที่พักเอง (ตั้งค่าระบบจอง → การแจ้งเตือน → "ส่งจากอีเมลของที่พัก") เช่น Gmail + App Password
//   2) SMTP ของแพลตฟอร์ม (SMTP_HOST/PORT/USER/PASS)
//   3) Resend ของแพลตฟอร์ม (RESEND_API_KEY + EMAIL_FROM)
//   ไม่มีเลย → "simulated" (บันทึกไว้แต่ไม่ส่ง)
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { bad, str, int } from '../lib/http.js';
import { BK } from '../lib/constants.js';
import { money } from '../lib/dates.js';
import { tr, fmtDate, HTML_LANG } from '../lib/i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = (s) => String(s || '').replace(/["\\<>\r\n]/g, '').trim();

// ---------- การตั้งค่าอีเมลของที่พัก ----------
export const tenantSmtp = (s) => {
  const m = s.mail || {};
  return m.mode === 'smtp' && m.user && m.pass ? { host: m.host || 'smtp.gmail.com', port: Number(m.port) || 465, user: m.user, pass: m.pass } : null;
};
export const platformSmtp = () => (config.smtp.host && config.smtp.user && config.smtp.pass ? config.smtp : null);
export const platformEmailReady = () => !!(platformSmtp() || (config.resendKey && config.emailFrom));
export const smtpReady = () => !!platformSmtp();
export const emailReady = platformEmailReady;

export function maskMail(m = {}) {
  const { pass, ...rest } = m;
  return { mode: 'platform', host: 'smtp.gmail.com', port: 465, user: '', ...rest, passSet: !!pass };
}

// รวมค่าที่ส่งมา · รหัสผ่านเว้นว่าง = ใช้ค่าเดิม
export function mergeMail(cur = {}, d = {}) {
  const out = {
    mode: d.mode === 'smtp' ? 'smtp' : 'platform',
    host: str(d.host, 120) || 'smtp.gmail.com',
    port: Math.min(65535, Math.max(1, int(d.port, 465))),
    user: str(d.user, 120).toLowerCase(),
    pass: d.clearPass ? '' : (str(d.pass, 200).replace(/\s+/g, '') || cur.pass || ''),
  };
  if (out.mode === 'smtp') {
    if (!/^\S+@\S+\.\S+$/.test(out.user)) throw bad('กรอกอีเมลผู้ส่งให้ถูกต้อง');
    if (!out.pass) throw bad('กรอกรหัสผ่านอีเมล (สำหรับ Gmail ใช้ App Password 16 ตัว)');
  }
  return out;
}

// ---------- ส่ง ----------
const transports = new Map();
function transportFor(c) {
  const key = `${c.host}|${c.port}|${c.user}|${c.pass}`;
  if (!transports.has(key)) {
    transports.set(key, nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user, pass: c.pass } }));
  }
  return transports.get(key);
}

/** ทดสอบล็อกอิน SMTP ของที่พัก (ไม่ได้ส่งอีเมลจริง) */
export async function verifySmtp(c) {
  try { await transportFor(c).verify(); return { ok: true }; } catch (e) {
    const msg = /535|Username and Password not accepted|Invalid login/i.test(e.message)
      ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (Gmail ต้องใช้ App Password ไม่ใช่รหัสผ่านปกติ)' : e.message;
    return { ok: false, error: msg };
  }
}

/** ส่งอีเมล 1 ฉบับ: mail = { to, subject, html, text, fromName } → { status, error?, via } */
export async function sendMail(s, mail) {
  const name = cleanName(mail.fromName);
  const smtp = tenantSmtp(s) || platformSmtp();
  if (smtp) {
    try {
      await transportFor(smtp).sendMail({ from: { name, address: smtp.user }, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text });
      return { status: 'sent', via: smtp.user };
    } catch (e) {
      return { status: 'failed', via: smtp.user, error: `SMTP: ${e.message}`.slice(0, 300) };
    }
  }
  if (!config.resendKey || !config.emailFrom) return { status: 'simulated', via: '' };
  const fromAddr = ((config.emailFrom.match(/<([^>]+)>/) || [, config.emailFrom])[1] || '').trim().replace(/^"|"$/g, '');
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(fromAddr)) {
    return { status: 'failed', via: fromAddr, error: `EMAIL_FROM ไม่ใช่อีเมล (ตอนนี้คือ "${config.emailFrom}")` };
  }
  const send = (from) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  let r = await send(name ? `"${name}" <${fromAddr}>` : fromAddr);
  if (r.status === 422 && name) r = await send(fromAddr);
  if (!r.ok) return { status: 'failed', via: fromAddr, error: `Resend ${r.status}: ${(await r.text()).slice(0, 200)}` };
  return { status: 'sent', via: fromAddr };
}

// ---------- หน้าตาอีเมล ----------
export const STATUS_COLOR = {
  pending_payment: ['#FBE7C2', '#5b3a00'], paid_review: ['#E6DDF5', '#3B2270'], confirmed: ['#D6EBE6', '#0B4A44'],
  checked_in: ['#DCE9F7', '#173F6E'], checked_out: ['#EFEBE0', '#3d4644'], cancelled: ['#F6D9D4', '#7A1F14'],
};

/**
 * สร้างอีเมล HTML แบบกรอบ แสดงข้อมูลสำคัญของการจอง
 * d = { tenant, s, b, rooms:[{typeName,roomNo,total}], title, intro, linkUrl, linkLabel, payInfo?, doc? }
 */
export const discTxt = (L, z) => (z.type === 'pct' ? `${z.value}%` : L('{0}/ห้อง/คืน', [money(z.value)]));
export function bookingEmailHtml(d) {
  const { tenant, s, b } = d, L = tr(d.lang), D = fmtDate(d.lang);
  const color = /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#0F6B63';
  const logo = s.logo?.id ? `${config.apiUrl}/api/public/photos/${s.logo.id}` : '';
  const [sbg, sfg] = STATUS_COLOR[b.status] || ['#EFEBE0', '#3d4644'];
  const nights = Math.round((new Date(b.checkout) - new Date(b.checkin)) / 86400000);
  const row = (k, v, strong) => `<tr><td style="padding:8px 0;color:#55625F;font-size:14px;border-top:1px solid #EFEBE0;width:38%">${k}</td><td style="padding:8px 0;font-size:14px;border-top:1px solid #EFEBE0;text-align:right;${strong ? 'font-weight:700;font-size:16px' : ''}">${v}</td></tr>`;
  const rooms = d.rooms.map((r) => `<tr><td style="padding:6px 0;font-size:14px"><b>${esc(L('ห้อง {0}', [r.roomNo]))}</b> <span style="color:#55625F">${esc(r.typeName)}</span></td><td style="padding:6px 0;font-size:14px;text-align:right">${money(r.total)}</td></tr>`).join('')
    + (d.extras || []).map((x) => `<tr><td style="padding:6px 0;font-size:14px">+ ${esc(x.name)}${x.room ? ` <span style="color:#55625F">${esc(x.room)}</span>` : ''}</td><td style="padding:6px 0;font-size:14px;text-align:right">${money(x.amount)}</td></tr>`).join('');
  const pay = d.payInfo ? `
    <div style="margin-top:14px;background:#FBF3E4;border:1px solid #EBD3A6;border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.6">
      <b style="font-size:16px">${L('ชำระตอนนี้ {0}', [money(d.payInfo.amount)])}</b>${d.payInfo.note ? `<br><span style="color:#55625F">${esc(d.payInfo.note)}</span>` : ''}
      ${d.payInfo.promptpay ? `<br>${L('พร้อมเพย์:')} <b>${esc(d.payInfo.promptpay)}</b>` : ''}${d.payInfo.bank ? `<br>${esc(d.payInfo.bank)}` : ''}${d.payInfo.bankQr ? `<br><img src="${esc(d.payInfo.bankQr)}" alt="${L('QR บัญชีธนาคาร')}" width="180" style="margin-top:8px;border:1px solid #EBD3A6;border-radius:8px;background:#fff">` : ''}
      ${d.payInfo.deadline ? `<br><span style="color:#9B2C1F">${esc(L('แนบสลิปภายใน {0} มิฉะนั้นการจองจะถูกยกเลิกอัตโนมัติ', [d.payInfo.deadline]))}</span>` : ''}
    </div>` : '';
  const doc = d.doc ? row(L('เอกสาร'), `${esc(d.doc.title)}<br><b>${esc(d.doc.no)}</b>`) : '';
  return `<!doctype html><html lang="${HTML_LANG[d.lang] || 'th'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#F4F2EC;font-family:'Noto Sans Thai',Tahoma,Arial,'PingFang SC','Microsoft YaHei',sans-serif;color:#1B2B2A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F2EC;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #DDD8CC">
  <tr><td style="background:${color};padding:18px 24px;color:#fff">
    <table role="presentation" width="100%"><tr>
      ${logo ? `<td width="56" style="padding-right:12px"><img src="${esc(logo)}" alt="" width="48" height="48" style="display:block;border-radius:10px;background:#fff;object-fit:contain"></td>` : ''}
      <td><div style="font-size:20px;font-weight:700">${esc(tenant.name)}</div><div style="font-size:14px;opacity:.9">${esc(d.title)}</div></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:22px 24px 8px">
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6">${esc(d.intro)}</p>
    <div style="border:2px solid ${color};border-radius:12px;padding:16px 18px">
      <table role="presentation" width="100%"><tr>
        <td><div style="color:#55625F;font-size:13px">${L('รหัสการจอง')}</div><div style="font-size:28px;font-weight:700;letter-spacing:1px">${esc(b.code)}</div></td>
        <td align="right"><span style="display:inline-block;background:${sbg};color:${sfg};font-weight:700;font-size:13px;padding:4px 12px;border-radius:99px">${esc(L(BK[b.status] || b.status))}</span></td>
      </tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">
        ${row(L('ผู้จอง'), esc(b.name))}
        ${row(L('เช็คอิน'), `${D(b.checkin)}<br><b>${b.createdAt > b.checkin ? L('เข้าพักได้ทันที') : L('ตั้งแต่ {0} น.', [esc(s.checkin)])}</b>`)}
        ${row(L('เช็คเอาท์'), `${D(b.checkout)}<br><b>${L('ก่อน {0} น.', [esc(s.checkout)])}</b>`)}
        ${row(L('จำนวน'), L('{0} คืน · {1} ห้อง · {2} ท่าน', [nights, d.rooms.length, b.guests]))}
      </table>
      <div style="margin-top:8px;border-top:1px solid #EFEBE0;padding-top:6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rooms}</table></div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${b.discount ? row(L('ส่วนลด ({0})', [esc(discTxt(L, b.discount))]), '-' + money(b.discount.amount)) : ''}${row(L('ยอดรวม'), money(b.total), true)}${d.paidInfo ? row(L('ชำระแล้ว'), `<b>${money(d.paidInfo.all)}</b>${d.paidInfo.note ? `<br><span style="color:#55625F;font-size:12px">${esc(d.paidInfo.note)}</span>` : ''}`) + (d.paidInfo.due ? row(['checked_in', 'checked_out'].includes(b.status) ? L('คงเหลือชำระ') : L('คงเหลือชำระตอนเช็คอิน'), money(d.paidInfo.due)) : '') : ''}${doc}</table>
      ${pay}
    </div>
    ${(d.terms || []).length ? `<div style="margin-top:16px;background:#F6F4EE;border-radius:10px;padding:12px 16px;font-size:13px;color:#55625F;line-height:1.6"><b style="color:#1B2B2A;font-size:14px">${L('เงื่อนไขการจอง')}</b><ol style="margin:6px 0 0;padding-left:20px">${d.terms.map((x) => `<li style="margin:2px 0">${esc(x)}</li>`).join('')}</ol></div>` : ''}
    <p style="text-align:center;margin:22px 0 8px"><a href="${esc(d.linkUrl)}" style="display:inline-block;background:${color};color:#fff;font-weight:700;padding:12px 26px;border-radius:10px;text-decoration:none">${esc(d.linkLabel)}</a></p>
    <p style="text-align:center;margin:0 0 16px;color:#55625F;font-size:12px">${L('กดปุ่มเพื่อดูการจอง แนบสลิป หรือดาวน์โหลดเอกสาร — ไม่ต้องจำรหัส')}</p>
  </td></tr>
  <tr><td style="background:#FBFAF6;border-top:1px solid #EFEBE0;padding:14px 24px;font-size:13px;color:#55625F;line-height:1.6">
    <b style="color:#1B2B2A">${esc(tenant.name)}</b>${s.address ? `<br>${esc(s.address)}` : ''}${s.phone ? `<br>${L('โทร {0}', [esc(s.phone)])}` : ''}${d.map ? `<br><a href="${esc(d.map)}" style="display:inline-block;margin-top:8px;background:#fff;border:1px solid #DDD8CC;color:${color};font-weight:700;padding:7px 14px;border-radius:8px;text-decoration:none">📍 ${L('เปิดแผนที่ที่พัก')}</a>` : ''}
  </td></tr>
</table>
<div style="font-size:11px;color:#9a958a;margin-top:10px">${L('ส่งผ่านระบบจอง {0}', [esc(config.platform)])}</div>
</td></tr></table></body></html>`;
}
