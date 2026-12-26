// ห้องเช่ารายเดือน: สัญญาเช่า (Lease) + บิลรายเดือน (LeaseBill) — ฟังก์ชันคำนวณล้วน ๆ ไม่แตะฐานข้อมูล
// ห้องที่มีสัญญา = ปิดขายรายวันอัตโนมัติ (services/inventory.js leaseOn · services/ota.js busyRanges) จนถึงวันย้ายออก
// บิลเดือน M = ค่าเช่าของเดือน M (จ่ายล่วงหน้า) + ค่าน้ำ/ไฟตามมิเตอร์ที่ใช้มาจนถึงวันจด
//   บิลแรก (ผู้เช่าใหม่) = ค่าเช่าตามจำนวนวันที่เหลือของเดือน ยังไม่มีค่าน้ำ/ไฟ · บิลปิดสัญญา = มิเตอร์ครั้งสุดท้าย + ค่าเสียหาย
// ยอดทุกรายการปัดเป็นบาทเต็ม
import { addDays, diffDays, isDate, monthShift, today } from '../lib/dates.js';
import { bad } from '../lib/http.js';

export const FOREVER = '9999-12-31';
export const UTIL = { water: 'ค่าน้ำ', elec: 'ค่าไฟ' };
const r2 = (n) => Math.round(n * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

// วันแรกที่ห้องกลับมาว่าง · แจ้งย้ายออกแล้วแต่ยังไม่ปิดสัญญา = ยังกันห้องไว้ถึงคืนนี้
export function leaseEnd(l, t0 = today()) {
  if (l.status === 'ended') return l.out;
  if (!l.out) return FOREVER;
  return l.out > t0 ? l.out : addDays(t0, 1);
}

// ---------- ค่าเช่าตามจำนวนวัน ----------
// ช่วงที่เช่าในเดือน m ตั้งแต่ from ถึง to (ไม่รวม to) · เต็มเดือน = ค่าเช่าเต็ม
export function rentPart(rent, m, from, to) {
  const a = m + '-01', z = monthShift(m, 1) + '-01', of = diffDays(a, z);
  const s = from > a ? from : a, e = to < z ? to : z, days = Math.max(0, diffDays(s, e));
  return { from: s, to: days ? e : s, days, of, amount: Math.round((rent * days) / of) };
}
export const monthPart = (l, m) => rentPart(l.rent, m, l.start, l.out || FOREVER);

// ---------- บิล ----------
export const billSort = (a, b) => a.month.localeCompare(b.month) || (a.kind === 'final') - (b.kind === 'final');
export const dueOf = (b) => Math.max(0, b.total - b.paid);
export const billState = (b, t0 = today()) => (b.paid >= b.total ? 'paid' : b.due < t0 ? 'late' : b.paid > 0 ? 'part' : 'unpaid');
// เลขมิเตอร์ล่าสุดที่จดไว้ (บิลล่าสุดที่มีเลข · ไม่มี = เลขตอนทำสัญญา)
export function lastMeter(l, bills) {
  const out = {};
  for (const k of Object.keys(UTIL)) {
    const hit = [...bills].sort(billSort).reverse().map((b) => b.items.find((i) => i.k === k && i.cur != null)).find(Boolean);
    out[k] = hit ? hit.cur : l.meter?.[k] ?? 0;
  }
  return out;
}
// เดือนถัดไปที่ต้องออกบิล (ต้องออกเรียงเดือน เพื่อให้เลขมิเตอร์ต่อเนื่อง) · null = ไม่มีแล้ว
export function nextMonth(l, bills) {
  if (l.status !== 'active') return null;
  const done = bills.filter((b) => b.kind === 'month').map((b) => b.month).sort().pop();
  const m = done ? monthShift(done, 1) : l.terms.from;
  return monthPart(l, m).days > 0 ? m : null;
}

const meterNum = (v, label) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 1e9) throw bad(`กรอกเลขมิเตอร์${label}`); return r2(n); };
export function meterItem(k, price, prev, cur, room) {
  const label = UTIL[k].slice(3), p = meterNum(prev, label + 'ครั้งก่อน'), c = meterNum(cur, label);
  if (c < p) throw bad(`${room ? `ห้อง ${room}: ` : ''}เลขมิเตอร์${label} ${c} น้อยกว่าครั้งก่อน (${p}) · ถ้าเปลี่ยนมิเตอร์ใหม่ ให้แก้เลขครั้งก่อนด้วย`);
  const qty = r2(c - p);
  return { k, name: UTIL[k], prev: p, cur: c, qty, price, amount: Math.round(qty * price) };
}
// รายการเพิ่ม/ส่วนลดในบิล [{name, amount}] · amount ติดลบ = ส่วนลด
export function cleanAdds(list, max = 20) {
  return (Array.isArray(list) ? list : []).slice(0, max).map((x) => ({ k: 'add', name: String(x?.name || '').trim().slice(0, 80), amount: Math.round(Number(x?.amount)) }))
    .filter((x) => x.name || x.amount).map((x) => {
      if (!x.name) throw bad('ใส่ชื่อรายการเพิ่มเติม');
      if (!Number.isFinite(x.amount) || !x.amount || Math.abs(x.amount) > 1e7) throw bad(`ใส่จำนวนเงินของ "${x.name}"`);
      return x;
    });
}
const rentItem = (p, name = 'ค่าเช่า') => ({ k: 'rent', name, from: p.from, to: p.to, days: p.days, of: p.of, amount: p.amount });
// รายการประจำของช่วงที่ยังไม่ได้ออกบิล (from ถึง to) แยกทีละเดือน: ค่าเช่า + เหมาจ่าย + ค่าบริการ
function baseItems(l, from, to) {
  const items = [];
  for (let m = from.slice(0, 7); from < to && m + '-01' < to; m = monthShift(m, 1)) {
    const p = rentPart(l.rent, m, from, to), part = (n) => Math.round((n * p.days) / p.of);
    if (!p.days) continue;
    items.push(rentItem(p));
    for (const k of Object.keys(UTIL)) if (l.terms[k].mode === 'flat' && l.terms[k].flat > 0) items.push({ k, name: UTIL[k] + ' (เหมาจ่าย)', amount: part(l.terms[k].flat) });
    for (const f of l.terms.fees || []) items.push({ k: 'fee', name: f.name, amount: part(f.amount) });
  }
  return items;
}
// วันแรกที่ยังไม่ได้คิดค่าเช่า
function coveredTo(l, bills) {
  const last = bills.filter((b) => b.kind === 'month').sort(billSort).pop(), a = l.terms.from + '-01';
  return last ? last.to : a > l.start ? a : l.start;
}
const totalOf = (items) => { const t = sum(items, (i) => i.amount); if (t < 0) throw bad('ยอดบิลติดลบ · ตรวจส่วนลดอีกครั้ง'); return t; };

// d = { water:{prev,cur}, elec:{prev,cur}, adds } · first = บิลแรกของผู้เช่าใหม่ (ยังไม่มีมิเตอร์)
export function monthBill(l, bills, month, d = {}, { first = false, room = '' } = {}) {
  const p = monthPart(l, month), last = lastMeter(l, bills), c = coveredTo(l, bills), from = c < p.from ? c : p.from;
  // ปกติ from = วันแรกของเดือน · เคยแจ้งย้ายออกกลางเดือนแล้วเปลี่ยนใจ = เก็บวันที่ขาดของเดือนก่อนด้วย
  const items = baseItems(l, from, p.to);
  if (!first) for (const k of Object.keys(UTIL)) if (l.terms[k].mode === 'meter') items.push(meterItem(k, l.terms[k].rate, d[k]?.prev ?? last[k], d[k]?.cur, room));
  items.push(...cleanAdds(d.adds));
  const t0 = today(), day = `${month}-${String(l.dueDay).padStart(2, '0')}`;
  const due = first ? l.start : day;
  return { kind: 'month', month, from, to: p.to, items, total: totalOf(items), due: due > t0 ? due : t0 };
}

// บิลปิดสัญญา: ค่าเช่าวันที่ยังไม่ได้ออกบิล + มิเตอร์ครั้งสุดท้าย + รายการหัก · back = คืนค่าเช่าส่วนที่จ่ายล่วงหน้าเกินวันย้ายออก
export function finalBill(l, bills, out, d = {}, room = '') {
  const last = lastMeter(l, bills), monthly = bills.filter((b) => b.kind === 'month').sort(billSort), covered = coveredTo(l, bills);
  const items = baseItems(l, covered, out);
  for (const k of Object.keys(UTIL)) if (l.terms[k].mode === 'meter') items.push(meterItem(k, l.terms[k].rate, d[k]?.prev ?? last[k], d[k]?.cur, room));
  // จ่ายค่าเช่าล่วงหน้าเลยวันย้ายออก
  const over = { days: 0, amount: 0 };
  for (const i of monthly.flatMap((b) => b.items)) {
    const n = i.k === 'rent' ? Math.min(i.days, diffDays(out, i.to)) : 0;
    if (n > 0) { over.days += n; over.amount += Math.round((i.amount * n) / i.days); }
  }
  if (d.back && over.amount) items.push({ k: 'back', name: `คืนค่าเช่าล่วงหน้า ${over.days} วัน`, amount: -over.amount });
  items.push(...cleanAdds(d.adds));
  return { bill: { kind: 'final', month: out.slice(0, 7), from: covered < out ? covered : out, to: out, items, total: sum(items, (i) => i.amount), due: today() }, over, last };
}

// แก้บิล: เลขมิเตอร์ ค่าเช่า รายการเพิ่ม (ราคาต่อหน่วยคงตามตอนออกบิล)
export function editItems(b, d, room) {
  const items = b.items.filter((i) => i.k !== 'add').map((i) => {
    if (i.cur != null && d[i.k]) return meterItem(i.k, i.price, d[i.k].prev ?? i.prev, d[i.k].cur ?? i.cur, room);
    if (i.k === 'rent' && d.rent != null && d.rent !== '') { const n = Math.round(Number(d.rent)); if (!(n >= 0 && n <= 1e7)) throw bad('ค่าเช่าไม่ถูกต้อง'); return { ...i, amount: n }; }
    return i;
  });
  items.push(...cleanAdds(d.adds === undefined ? b.items.filter((i) => i.k === 'add') : d.adds));
  return { items, total: totalOf(items) };
}

// ปิดบัญชีตอนย้ายออก: เงินประกัน + เงินที่ต้องคืน (บิลปิดสัญญาติดลบ) ไปจ่ายบิลที่ค้าง เก่าก่อน เหลือ = คืนผู้เช่า
// final.id = 'final' · คืน { credit, use: [[billId, จำนวน]], used, refund, owe }
export function settlePlan(bills, final, held) {
  const credit = Math.max(0, -final.total), all = [...bills, { ...final, paid: -credit }];
  let left = held + credit; const use = [];
  for (const b of all.sort(billSort)) { const n = Math.min(left, dueOf(b)); if (n > 0) { use.push([b.id, n]); left -= n; } }
  const used = held + credit - left;
  return { held, credit, use, used, refund: left, owe: sum(all, dueOf) - used };
}

// ---------- ข้อมูลจากฟอร์มสัญญา ----------
const rate = (v, name) => { const n = r2(Number(v || 0)); if (!(n >= 0 && n <= 1e6)) throw bad(`${name}ไม่ถูกต้อง`); return n; };
export function termsInput(d) {
  const t = {};
  for (const [k, name] of Object.entries(UTIL)) {
    const x = d?.[k] || {}, mode = ['meter', 'flat', 'none'].includes(x.mode) ? x.mode : 'none';
    t[k] = { mode, rate: mode === 'meter' ? rate(x.rate, name + 'ต่อหน่วย') : 0, flat: mode === 'flat' ? Math.round(rate(x.flat, name)) : 0 };
    if (mode === 'meter' && !t[k].rate) throw bad(`ใส่${name}ต่อหน่วย`);
    if (mode === 'flat' && !t[k].flat) throw bad(`ใส่${name}เหมาจ่ายต่อเดือน`);
  }
  t.fees = cleanAdds(d?.fees, 10).map(({ name, amount }) => ({ name, amount }));
  if (t.fees.some((f) => f.amount < 0)) throw bad('ค่าบริการประจำเดือนต้องมากกว่า 0');
  return t;
}
// แก้สัญญาแล้วเปลี่ยนมาคิดตามมิเตอร์: ต้องใส่เลขเริ่มนับ (ไม่งั้นบิลถัดไปคิดจากเลข 0)
export function meterChange(d, l, terms) {
  const m = { ...l.meter };
  for (const k of Object.keys(UTIL)) if (terms[k].mode === 'meter' && l.terms[k].mode !== 'meter') m[k] = meterNum(d?.[k], UTIL[k].slice(3) + 'เริ่มต้น');
  return m;
}
export const meterInput = (d, terms) => Object.fromEntries(Object.keys(UTIL).map((k) => [k, terms[k].mode === 'meter' ? meterNum(d?.[k], UTIL[k].slice(3) + 'เริ่มต้น') : 0]));

// ---------- รายได้ ----------
// billed = ยอดบิลของช่วง (ตามเดือนของบิล) · received = เงินที่รับเข้าจริง · dep = หักจากเงินประกัน (เงินที่ถือไว้อยู่แล้ว) · due = ค้างของบิลช่วงนั้น
export function leaseSum(bills, inMonth, inDay) {
  const of = bills.filter((b) => inMonth(b.month)), pays = bills.flatMap((b) => b.pays).filter((p) => inDay(p.at));
  return {
    n: of.length, billed: sum(of, (b) => b.total), due: sum(of, dueOf),
    received: sum(pays.filter((p) => p.kind !== 'deposit'), (p) => p.amount), dep: sum(pays.filter((p) => p.kind === 'deposit'), (p) => p.amount),
  };
}
export const validDue = (v) => { const n = Math.round(Number(v)); if (!(n >= 1 && n <= 28)) throw bad('วันครบกำหนดจ่ายต้องเป็นวันที่ 1–28'); return n; };
export const dateOr = (v, msg) => { if (!isDate(v)) throw bad(msg); return v; };
