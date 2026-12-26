// ข้อความ LINE แบบการ์ด (Flex Message) หน้าตาเดียวกับอีเมลถึงลูกค้า
// d = ข้อมูลชุดเดียวกับ bookingEmailHtml: { tenant, s, b, rooms, title, intro, linkUrl, linkLabel, payInfo?, paidInfo?, doc? }
// ถ้า LINE ไม่รับการ์ด (เช่นรูปแบบผิด) notify.js จะส่งเป็นข้อความธรรมดาแทน
import { config } from '../config.js';
import { BK } from '../lib/constants.js';
import { money } from '../lib/dates.js';
import { tr, fmtDate } from '../lib/i18n.js';
import { STATUS_COLOR, discTxt } from './email.js';

const INK = '#1B2B2A', GRAY = '#55625F', LINE_C = '#EFEBE0', RED = '#9B2C1F';
const https = (u) => /^https:\/\//i.test(u || '');
const t = (v) => String(v ?? '').trim() || '-'; // Flex ไม่รับข้อความว่าง
const cut = (v, n) => { const x = t(v); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

const txt = (text, o = {}) => ({ type: 'text', text: t(text), wrap: true, size: 'sm', color: INK, ...o });
const span = (text, o = {}) => ({ type: 'span', text: String(text ?? '') || '-', ...o }); // ไม่ตัดช่องว่าง (ใช้คั่นคำ)
const sep = (margin = 'md') => ({ type: 'separator', margin, color: LINE_C });
// แถว ซ้าย = หัวข้อ (เทา) · ขวา = ค่า (ชิดขวา)
const row = (k, v, o = {}) => ({
  type: 'box', layout: 'horizontal', margin: 'md', spacing: 'md',
  contents: [
    txt(k, { color: GRAY, flex: 4 }),
    typeof v === 'string' ? txt(v, { flex: 6, align: 'end', ...(o.big ? { size: 'lg', weight: 'bold' } : o.bold ? { weight: 'bold' } : {}), ...(o.color ? { color: o.color } : {}) })
      : { ...v, flex: 6 },
  ],
});
// ค่า 2 บรรทัด: วันที่ + เวลา (ตัวหนา)
const twoLine = (a, b) => ({ type: 'box', layout: 'vertical', contents: [txt(a, { align: 'end' }), txt(b, { align: 'end', weight: 'bold' })] });

// ---------- ส่วนที่ใช้ร่วมกัน: หัวการ์ด ช่องทางชำระเงิน ข้อมูลติดต่อที่พัก ----------
const colorOf = (s) => (/^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#0F6B63');
function headerOf(d, color) {
  const { tenant, s } = d, logo = s.logo?.id ? `${config.apiUrl}/api/public/photos/${s.logo.id}` : '';
  return {
    type: 'box', layout: 'horizontal', backgroundColor: color, paddingAll: '16px', spacing: 'md', alignItems: 'center',
    contents: [
      ...(https(logo) ? [{ type: 'box', layout: 'vertical', width: '48px', height: '48px', cornerRadius: '10px', backgroundColor: '#FFFFFF', flex: 0,
        contents: [{ type: 'image', url: logo, size: 'full', aspectMode: 'fit', aspectRatio: '1:1' }] }] : []),
      { type: 'box', layout: 'vertical', flex: 1, contents: [
        txt(cut(tenant.name, 60), { size: 'lg', weight: 'bold', color: '#FFFFFF' }),
        txt(d.title, { size: 'sm', color: '#FFFFFF' }),
      ] },
    ],
  };
}
const payLines = (p, L) => [
  ...(p.promptpay ? [{ type: 'text', wrap: true, size: 'sm', color: INK, contents: [span(L('พร้อมเพย์:')), span(' ' + p.promptpay, { weight: 'bold' })] }] : []),
  ...(p.bank ? [txt(p.bank)] : []),
  ...(/^https:\/\//.test(p.bankQr || '') ? [{ type: 'image', url: p.bankQr, size: 'lg', aspectMode: 'fit', aspectRatio: '1:1', margin: 'sm' }] : []),
];
const contactOf = ({ tenant, s }, L, color) => [
  ...(s.phone && /^[0-9+\-\s()]{6,}$/.test(s.phone) ? [{ type: 'button', style: 'link', color, height: 'sm', action: { type: 'uri', label: L('โทรหาที่พัก'), uri: 'tel:' + s.phone.replace(/[^\d+]/g, '') } }] : []),
  sep('md'),
  txt(cut(tenant.name, 80), { size: 'sm', weight: 'bold', margin: 'md' }),
  ...(s.address ? [txt(cut(s.address, 200), { size: 'xs', color: GRAY })] : []),
  ...(s.phone ? [txt(L('โทร {0}', [s.phone]), { size: 'xs', color: GRAY })] : []),
];

/**
 * การ์ดของห้องรายเดือน (บิล · รับเงิน · ใบเสร็จ · เชื่อม LINE) — ข้อมูลจาก services/leaseLine.js
 * d = { tenant, s, lang, title, intro, roomNo, code, info: [[k,v]], items: [{name, sub, amount}], sums: [[k,v,opts]], payInfo?, linkUrl? }
 */
export function leaseFlex(d) {
  const L = tr(d.lang), color = colorOf(d.s);
  const card = [
    txt(L('ห้อง {0}', [d.roomNo]), { size: 'xxl', weight: 'bold' }), txt(d.code, { size: 'xs', color: GRAY }), sep(),
    ...d.info.map(([k, v]) => row(k, cut(v, 120))),
    ...(d.items.length ? [sep(), ...d.items.slice(0, 25).map((i) => ({ type: 'box', layout: 'horizontal', margin: 'md', spacing: 'md', contents: [
      { type: 'box', layout: 'vertical', flex: 7, contents: [txt(cut(i.name, 80)), ...(i.sub ? [txt(i.sub, { size: 'xs', color: GRAY })] : [])] },
      txt(i.amount, { flex: 3, align: 'end' }),
    ] }))] : []),
    ...(d.sums.length ? [sep(), ...d.sums.map(([k, v, o]) => row(k, v, o))] : []),
    ...(d.payInfo ? [{
      type: 'box', layout: 'vertical', margin: 'lg', backgroundColor: '#FBF3E4', borderColor: '#EBD3A6', borderWidth: '1px', cornerRadius: '10px', paddingAll: '12px', spacing: 'xs',
      contents: [txt(L('ยอดที่ต้องชำระ {0}', [money(d.payInfo.amount)]), { size: 'md', weight: 'bold' }), ...payLines(d.payInfo, L), txt(L('โอนแล้วกรุณาส่งสลิปให้ที่พัก'), { size: 'xs', color: GRAY })],
    }] : []),
  ];
  return {
    type: 'flex', altText: cut(`${d.tenant.name} · ${d.title} — ${d.intro}`, 390),
    contents: {
      type: 'bubble', size: 'mega', header: headerOf(d, color),
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: [txt(d.intro, { size: 'md' }), { type: 'box', layout: 'vertical', margin: 'lg', borderWidth: '2px', borderColor: color, cornerRadius: '12px', paddingAll: '14px', contents: card }] },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', paddingTop: '4px', contents: [
        ...(https(d.linkUrl) ? [{ type: 'button', style: 'primary', color, height: 'sm', action: { type: 'uri', label: L('เปิดดูเอกสาร'), uri: d.linkUrl } }] : []),
        ...contactOf(d, L, color),
      ] },
      styles: { footer: { separator: false } },
    },
  };
}

export function bookingFlex(d) {
  const { tenant, s, b } = d, L = tr(d.lang), D = fmtDate(d.lang);
  const color = colorOf(s), header = headerOf(d, color);
  const [sbg, sfg] = STATUS_COLOR[b.status] || ['#EFEBE0', '#3d4644'];
  const nights = Math.round((new Date(b.checkout) - new Date(b.checkin)) / 86400000);

  const card = [
    { type: 'box', layout: 'horizontal', alignItems: 'center', contents: [
      { type: 'box', layout: 'vertical', flex: 1, contents: [txt(L('รหัสการจอง'), { size: 'xs', color: GRAY }), txt(b.code, { size: 'xxl', weight: 'bold', wrap: false })] },
      { type: 'box', layout: 'vertical', flex: 0, backgroundColor: sbg, cornerRadius: '99px', paddingTop: '4px', paddingBottom: '4px', paddingStart: '12px', paddingEnd: '12px',
        contents: [txt(L(BK[b.status] || b.status), { size: 'xs', weight: 'bold', color: sfg, wrap: false })] },
    ] },
    sep(),
    row(L('ผู้จอง'), cut(b.name, 80)),
    row(L('เช็คอิน'), twoLine(D(b.checkin), b.createdAt > b.checkin ? L('เข้าพักได้ทันที') : L('ตั้งแต่ {0} น.', [s.checkin]))),
    row(L('เช็คเอาท์'), twoLine(D(b.checkout), L('ก่อน {0} น.', [s.checkout]))),
    row(L('จำนวน'), L('{0} คืน · {1} ห้อง · {2} ท่าน', [nights, d.rooms.length, b.guests])),
    sep(),
    ...d.rooms.slice(0, 12).map((r) => ({
      type: 'box', layout: 'horizontal', margin: 'md', spacing: 'md', contents: [
        { type: 'text', wrap: true, size: 'sm', color: INK, flex: 7, contents: [span(L('ห้อง {0}', [r.roomNo]), { weight: 'bold' }), span(' ' + r.typeName, { color: GRAY })] },
        txt(money(r.total), { flex: 3, align: 'end' }),
      ],
    })),
    ...(d.extras || []).slice(0, 12).map((x) => ({
      type: 'box', layout: 'horizontal', margin: 'md', spacing: 'md', contents: [
        txt('+ ' + cut(x.name, 80) + (x.room ? ' · ' + x.room : ''), { flex: 7 }), txt(money(x.amount), { flex: 3, align: 'end' }),
      ],
    })),
    ...(d.rooms.length > 12 ? [txt(L('และอีก {0} ห้อง', [d.rooms.length - 12]), { size: 'xs', color: GRAY, margin: 'sm' })] : []),
    sep(),
    ...(b.discount ? [row(L('ส่วนลด ({0})', [discTxt(L, b.discount)]), '-' + money(b.discount.amount), { color: RED })] : []),
    row(L('ยอดรวม'), money(b.total), { big: true }),
    ...(d.paidInfo ? [row(L('ชำระแล้ว'), money(d.paidInfo.all), { bold: true })] : []),
    ...(d.paidInfo?.note ? [txt(d.paidInfo.note, { size: 'xs', color: GRAY, align: 'end', margin: 'xs' })] : []),
    ...(d.paidInfo?.due ? [row(['checked_in', 'checked_out'].includes(b.status) ? L('คงเหลือชำระ') : L('คงเหลือชำระตอนเช็คอิน'), money(d.paidInfo.due), { bold: true, color: '#A35A00' })] : []),
    ...(d.doc ? [row(L('เอกสาร'), twoLine(d.doc.title, d.doc.no))] : []),
  ];

  const pay = d.payInfo ? [{
    type: 'box', layout: 'vertical', margin: 'lg', backgroundColor: '#FBF3E4', borderColor: '#EBD3A6', borderWidth: '1px', cornerRadius: '10px', paddingAll: '12px', spacing: 'xs',
    contents: [
      txt(L('ชำระตอนนี้ {0}', [money(d.payInfo.amount)]), { size: 'md', weight: 'bold' }),
      ...(d.payInfo.note ? [txt(d.payInfo.note, { size: 'xs', color: GRAY })] : []),
      ...payLines(d.payInfo, L),
      ...(d.payInfo.deadline ? [txt(L('แนบสลิปภายใน {0} มิฉะนั้นการจองจะถูกยกเลิกอัตโนมัติ', [d.payInfo.deadline]), { size: 'xs', color: RED })] : []),
    ],
  }] : [];

  const body = {
    type: 'box', layout: 'vertical', paddingAll: '16px',
    contents: [
      txt(d.intro, { size: 'md' }),
      { type: 'box', layout: 'vertical', margin: 'lg', borderWidth: '2px', borderColor: color, cornerRadius: '12px', paddingAll: '14px', contents: [...card, ...pay] },
      ...((d.terms || []).length ? [{
        type: 'box', layout: 'vertical', margin: 'lg', backgroundColor: '#F6F4EE', cornerRadius: '10px', paddingAll: '12px', spacing: 'xs',
        contents: [txt(L('เงื่อนไขการจอง'), { weight: 'bold' }), ...d.terms.slice(0, 15).map((x, i) => ({
          type: 'box', layout: 'horizontal', spacing: 'sm', contents: [txt(`${i + 1}.`, { size: 'xs', color: GRAY, flex: 0 }), txt(cut(x, 300), { size: 'xs', color: GRAY, flex: 1 })],
        }))],
      }] : []),
    ],
  };

  const footer = {
    type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', paddingTop: '4px',
    contents: [
      ...(https(d.linkUrl) ? [
        { type: 'button', style: 'primary', color, height: 'sm', action: { type: 'uri', label: d.doc ? L('เปิดดูเอกสาร') : L('เปิดดูการจอง'), uri: d.linkUrl } },
        txt(L('กดปุ่มเพื่อดูการจอง แนบสลิป หรือดาวน์โหลดเอกสาร — ไม่ต้องจำรหัส'), { size: 'xxs', color: GRAY, align: 'center' }),
      ] : []),
      ...(/^https?:\/\//i.test(d.map || '') ? [{ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: L('เปิดแผนที่ที่พัก'), uri: d.map } }] : []),
      ...contactOf(d, L, color),
    ],
  };

  return {
    type: 'flex',
    altText: cut(`${tenant.name} · ${d.title} · ${b.code} — ${d.intro}`, 390),
    contents: { type: 'bubble', size: 'mega', header, body, footer, styles: { footer: { separator: false } } },
  };
}
