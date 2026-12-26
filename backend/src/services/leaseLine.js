// LINE ของผู้เช่ารายเดือน: ลิงก์เชื่อม (ใช้ได้ครั้งเดียว แบบเดียวกับการจอง ดู services/lineLink.js) + ส่งบิล/แจ้งรับเงิน/ใบเสร็จ
// เก็บใน Lease.notify: linkKey = ลิงก์ที่ยังใช้ได้ · linkUsed = ใช้ไปแล้ว · lineFriend = false ถ้ายังไม่ได้เพิ่ม OA เป็นเพื่อน
import { config } from '../config.js';
import { jsonPath } from '../db.js';
import { addDays, money, today } from '../lib/dates.js';
import { payOf, settingsOf } from '../lib/defaults.js';
import { bankTxt, cleanLang, fmtDate, fmtMonth, labelTxt, localSettings, siteName, tr } from '../lib/i18n.js';
import { histAdd } from './bookings.js';
import { idPhotoSig, idPhotoSigOk } from './idphotos.js';
import { billSort, dueOf } from './leases.js';
import { leaseFlex } from './lineFlex.js';
import { linkPath } from './lineLink.js';
import { lineAccessToken, lineReady } from './lineSettings.js';
import { lineOffered, sendLine } from './notify.js';

export const isLeaseKey = (key) => String(key || '').startsWith('RM'); // รหัสสัญญา RM… · รหัสการจอง BK…
export const canLinkLease = (l) => l.status === 'active';
export const leaseLinkUrl = (slug, l) => (l.notify?.linkKey && canLinkLease(l) ? config.appUrl + linkPath(slug, l.notify.linkKey) : '');
const WITH = { room: { select: { number: true } }, bills: true };

/** หาสัญญาจากลิงก์ → { state: 'ready' | 'used' | 'closed' | 'invalid', l } */
export async function findLeaseLink(prisma, tenantId, key) {
  const k = String(key || '');
  if (k.length < 20 || k.length > 60) return { state: 'invalid' };
  const l = await prisma.lease.findUnique({ where: { tenantId_code: { tenantId, code: k.split('-')[0] } }, include: WITH }), n = l?.notify || {};
  if (n.linkUsed === k) return { state: 'used' };
  if (!l || n.linkKey !== k) return { state: 'invalid' };
  return canLinkLease(l) ? { state: 'ready', l } : { state: 'closed' };
}
/** ผูก LINE กับสัญญา — สำเร็จได้คนเดียว (เงื่อนไข linkKey อยู่ในคำสั่ง UPDATE เดียวกัน) · ไม่ทันคนอื่น = null */
export async function claimLeaseLink(prisma, l, u, lang) {
  const { linkKey } = l.notify;
  const notify = { line: true, lineName: u.name, linkUsed: linkKey, lang: cleanLang(lang), ...(u.uid ? { lineUserId: u.uid } : {}), ...(u.pic ? { linePic: u.pic } : {}), ...(u.friend === false ? { lineFriend: false } : {}) };
  const r = await prisma.lease.updateMany({
    where: { id: l.id, status: 'active', notify: { path: jsonPath('linkKey'), equals: linkKey } },
    data: { notify, hist: histAdd(l, { name: 'ผู้เช่า' }, `เชื่อมต่อ LINE ผ่านลิงก์: ${u.name}`) },
  });
  return r.count ? { ...l, notify } : null;
}

// ใบเสร็จที่ผู้เช่าเปิดจาก LINE: /h/:slug/doc/rent-<billId>-<ลายเซ็น>/<เลขที่>
export const rentDocToken = (billId) => `rent-${billId}-${idPhotoSig('leasedoc:' + billId)}`;
export function rentDocBill(token) {
  const m = /^rent-([a-z0-9]+)-(.+)$/i.exec(String(token || ''));
  return m && idPhotoSigOk('leasedoc:' + m[1], m[2]) ? m[1] : null;
}

const EV = { link: 'เชื่อมต่อ LINE แล้ว', bill: 'บิลค่าเช่า', paid: 'ได้รับเงินแล้ว', doc: 'ใบเสร็จรับเงิน' };
const num = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

/**
 * ส่งข้อความถึงผู้เช่าทาง LINE · ev = link | bill | paid | doc · x = { bill, amount, doc }
 * คืนแถว OutboxMessage หรือ null ถ้าผู้เช่ายังไม่ได้เชื่อม/ที่พักไม่ได้เปิด LINE · ส่งไม่สำเร็จไม่ทำให้งานหลักล้ม
 */
export async function notifyLease(prisma, tenant0, l, ev, x = {}) {
  const s0 = settingsOf(tenant0), pref = l.notify || {}, n = s0.notify;
  if (!pref.line || !lineOffered(n)) return null;
  const lang = cleanLang(pref.lang), s = localSettings(s0, lang), tenant = { ...tenant0, name: siteName(tenant0, s0, lang) };
  const L = tr(lang), D = fmtDate(lang), M = fmtMonth(lang), lb = labelTxt(s0, lang), t0 = today();
  const unpaid = l.bills.filter((b) => dueOf(b) > 0).sort(billSort), b = x.bill || (ev === 'link' ? unpaid[0] : null), left = b ? dueOf(b) : 0;
  const older = b ? unpaid.filter((y) => y.id !== b.id).reduce((a, y) => a + dueOf(y), 0) : 0;
  const billName = b && (b.kind === 'final' ? L('บิลปิดสัญญา') : L('บิล {0}', [M(b.month)]));
  const title = ev === 'bill' ? billName : L(EV[ev]);
  const intro = {
    link: L('เชื่อมต่อเรียบร้อย ที่พักจะส่งบิลค่าเช่าและใบเสร็จให้ทาง LINE นี้'),
    bill: b && (b.due < t0 && left ? L('บิลนี้เกินกำหนดชำระแล้ว กรุณาชำระโดยเร็ว') : left ? L('{0} ของคุณออกแล้ว กรุณาชำระภายใน {1}', [billName, D(b.due)]) : L('{0} ชำระครบแล้ว ขอบคุณค่ะ', [billName])),
    paid: L('ที่พักได้รับเงิน {0} แล้ว ขอบคุณค่ะ', [money(x.amount)]),
    doc: x.doc && L('ใบเสร็จเลขที่ {0} ยอด {1} พร้อมแล้ว กดปุ่มด้านล่างเพื่อเปิดดูหรือพิมพ์', [x.doc.no, money(x.doc.total)]),
  }[ev];
  const itemOf = (i) => {
    if (i.k === 'rent') return { name: L('ค่าเช่า'), sub: `${D(i.from)} – ${D(addDays(i.to, -1))}${i.days !== i.of ? ' · ' + L('{0} วัน', [i.days]) : ''}` };
    if (i.cur != null) return { name: L(i.name), sub: L('มิเตอร์ {0} → {1} · {2} หน่วย × {3}', [num(i.prev), num(i.cur), num(i.qty), num(i.price)]) };
    return { name: lb(i.name), sub: '' };
  };
  const items = b && ev !== 'doc' ? b.items.map((i) => ({ ...itemOf(i), amount: money(i.amount) })) : [];
  const info = [[L('ผู้เช่า'), l.name], ...(b ? [[L('บิล'), b.kind === 'final' ? billName : M(b.month)]] : [[L('ค่าเช่าต่อเดือน'), money(l.rent)], [L('กำหนดชำระ'), L('ทุกวันที่ {0}', [l.dueDay])]])];
  const sums = !b ? [] : [
    [L('ยอดรวม'), money(b.total), { big: true }],
    ...(b.paid > 0 ? [[L('ชำระแล้ว'), money(b.paid), { bold: true }]] : []),
    ...(b.paid > 0 && left ? [[L('คงเหลือชำระ'), money(left), { bold: true, color: '#A35A00' }]] : []),
    ...(left ? [[L('ครบกำหนดชำระ'), D(b.due), b.due < t0 ? { bold: true, color: '#9B2C1F' } : { bold: true }]] : []),
    ...(older ? [[L('ค้างชำระบิลอื่น'), money(older), { bold: true, color: '#9B2C1F' }]] : []),
  ];
  const pm = payOf(s), bank = pm.bankAcc ? `${bankTxt(lang, pm.bank)} ${pm.bankAcc}${pm.accName ? ' · ' + pm.accName : ''}` : '';
  const payInfo = left && ev !== 'doc' ? { amount: left, promptpay: pm.promptpay, bank, bankQr: pm.bankQr ? `${config.apiUrl}/api/public/photos/${pm.bankQr.id}` : '' } : null;
  const link = ev === 'doc' ? `/h/${tenant.slug}/doc/${rentDocToken(b.id)}/${encodeURIComponent(x.doc.no)}` : '', linkUrl = link && config.appUrl + link;
  const lines = [intro, '', `${L('ห้อง {0}', [l.room.number])} · ${l.code}`, ...info.map(([k, v]) => `${k}: ${v}`),
    ...items.map((i) => `• ${i.name}${i.sub ? ` (${i.sub})` : ''} ${i.amount}`), ...sums.map(([k, v]) => `${k}: ${v}`),
    ...(payInfo ? ['', L('ยอดที่ต้องชำระ {0}', [money(left)]), ...(pm.promptpay ? [L('พร้อมเพย์: {0}', [pm.promptpay])] : []), ...(bank ? [bank] : []), L('โอนแล้วกรุณาส่งสลิปให้ที่พัก')] : []),
    '', tenant.name + (s.phone ? L(' · โทร {0}', [s.phone]) : '')];
  try {
    let r;
    try {
      r = await sendLine(lineReady(n) ? await lineAccessToken(n) : '', pref.lineUserId, { lines }, linkUrl, leaseFlex({ tenant, s, lang, title, intro, roomNo: l.room.number, code: l.code, info, items, sums, payInfo, linkUrl }));
    } catch (e) { r = { status: 'failed', error: e.message }; }
    if (r.status === 'failed') console.error('[lease line]', r.error);
    return await prisma.outboxMessage.create({ data: {
      tenantId: tenant.id, code: l.code, ev: 'rent_' + ev, channel: 'line', at: t0, lines, link, to: (pref.lineName || l.name) + ' (LINE)', subject: `[${tenant.name}] ${title} · ${l.code}`,
      from: 'LINE OA ' + (n.lineOA || tenant.name), status: r.status, error: r.error || '',
    } });
  } catch (e) { console.error('[lease line]', e.message); return { status: 'failed', error: e.message }; }
}
/** ส่งหลายห้อง (ทีละ 5) · jobs = [[l, ev, x], …] → [{ l, m }] เฉพาะห้องที่เชื่อม LINE แล้ว */
export async function notifyLeases(prisma, tenant, jobs) {
  const out = [];
  for (let i = 0; i < jobs.length; i += 5) out.push(...await Promise.all(jobs.slice(i, i + 5).map(async ([l, ev, x]) => ({ l, m: await notifyLease(prisma, tenant, l, ev, x) }))));
  return out.filter((x) => x.m);
}
