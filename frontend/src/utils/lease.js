// ห้องรายเดือน: ข้อความและยอดที่แสดงบนจอ (ยอดจริงคำนวณที่ backend/src/services/leases.js)
import { addDays, th, thMonth, thShort, money } from './format.js';

export const UTIL = { water: ['ค่าน้ำ', 'น้ำ'], elec: ['ค่าไฟ', 'ไฟ'] };
export const STATE = { paid: ['ชำระแล้ว', 'st-active'], late: ['เกินกำหนด', 'st-expired'], part: ['จ่ายบางส่วน', 'st-ending'], unpaid: ['รอชำระ', 'st-trial'] };
export const num = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const r2 = (n) => Math.round(n * 100) / 100;
export const billName = (b) => (b.kind === 'final' ? 'บิลปิดสัญญา' : 'บิล ' + thMonth(b.month));
export const spanTxt = (from, to) => { const e = addDays(to, -1); return from >= e ? th(from) : `${thShort(from)} – ${th(e)}`; };

// ค่าน้ำ/ไฟจากเลขที่กรอก · null = ยังกรอกไม่ครบหรือเลขน้อยกว่าครั้งก่อน
export function meterCalc(rate, prev, cur) {
  if (cur === '' || cur == null || prev === '' || prev == null) return null;
  const qty = r2(Number(cur) - Number(prev));
  return qty >= 0 && Number.isFinite(qty) ? { qty, amount: Math.round(qty * rate) } : null;
}
// ค่าเช่าเดือนแรกตามจำนวนวันที่เหลือของเดือน
export function firstRent(start, rent) {
  const [y, m, d] = start.split('-').map(Number), of = new Date(y, m, 0).getDate(), days = of - d + 1;
  return { days, of, part: (n) => Math.round((n * days) / of), amount: Math.round((rent * days) / of) };
}

// 1 รายการในบิล → ข้อความในใบเสร็จ { name, sub, qty, price }
export function itemTxt(i, { roomNo } = {}) {
  if (i.k === 'rent') {
    const full = i.days === i.of;
    return { name: `ค่าเช่าห้อง${roomNo ? ' ' + roomNo : ''}`, sub: spanTxt(i.from, i.to), qty: full ? '1 เดือน' : `${i.days} วัน`, price: full ? i.amount : i.amount / i.days };
  }
  if (i.cur != null) return { name: i.name, sub: `มิเตอร์ ${num(i.prev)} → ${num(i.cur)}`, qty: `${num(i.qty)} หน่วย`, price: i.price };
  return { name: i.name, sub: '', qty: '1', price: i.amount };
}

// ข้อความแจ้งบิล สำหรับคัดลอกส่งให้ผู้เช่า
export function billText(b, lease) {
  const { pay, place } = lease;
  const L = [`${place ? place + ' · ' : ''}ห้อง ${lease.roomNo}`, `${billName(b)} · คุณ${lease.name.replace(/^คุณ\s*/, '')}`, ''];
  for (const i of b.items) { const x = itemTxt(i); L.push(`${x.name}${i.cur != null ? ` ${num(i.prev)} → ${num(i.cur)} (${x.qty} × ${num(i.price)})` : i.k === 'rent' && i.days !== i.of ? ` (${x.qty})` : ''} = ${money(i.amount)}`); }
  L.push('', `รวม ${money(b.total)}`);
  if (b.paid > 0 && b.left > 0) L.push(`จ่ายแล้ว ${money(b.paid)} · เหลือ ${money(b.left)}`);
  if (b.left > 0) {
    L.push(`กรุณาชำระภายใน ${th(b.due)}`);
    if (pay?.promptpay) L.push(`พร้อมเพย์ ${pay.promptpay}${pay.accName ? ` (${pay.accName})` : ''}`);
    if (pay?.bankAcc) L.push(`${pay.bank} ${pay.bankAcc}${pay.accName ? ` (${pay.accName})` : ''}`);
  } else L.push('ชำระครบแล้ว ขอบคุณ');
  return L.join('\n');
}
