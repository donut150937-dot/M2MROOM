// ตรรกะของการจอง: เงินประกัน การชำระเงิน ประวัติ และรูปแบบข้อมูลที่ส่งให้หน้าเว็บ
import { today, hhmm, diffDays, money } from '../lib/dates.js';
import { uid } from '../lib/ids.js';
import { roomNo, typeName } from './inventory.js';
import { slipUrl, paysOut, keyDepOut } from './slips.js';

// ---------- เงินประกัน (มีได้หลายรายการ คิดต่อห้อง หรือต่อการจอง) ----------
export function kdItems(s) { const k = s.keyDeposit; return k.enabled ? (k.items || []).filter((i) => i.enabled !== false && +i.amount > 0) : []; }
export function kdCalc(s, n) {
  const items = kdItems(s).map((i) => ({ label: i.label, per: i.per, unit: +i.amount, amount: i.per === 'booking' ? +i.amount : +i.amount * n }));
  return { items, amount: items.reduce((a, i) => a + i.amount, 0) };
}
export function kdLabel(s) { const its = kdItems(s); return its.length === 1 ? its[0].label : 'เงินประกัน'; }
export function newKeyDep(s, n, mode) {
  const c = kdCalc(s, n);
  return { amount: c.amount, items: c.items, label: kdLabel(s), status: 'none', mode: mode || s.keyDeposit.mode || 'checkin' };
}
// บัญชีโอนคืนเงินประกัน {bank,no,name} — เก็บใน keyDep.refundAcc
export function refundAccOf(v) {
  const x = v || {};
  const acc = { bank: String(x.bank || '').trim().slice(0, 60), no: String(x.no || '').replace(/[^\d]/g, '').slice(0, 20), name: String(x.name || '').trim().slice(0, 120) };
  return acc.bank || acc.no || acc.name ? acc : null;
}
export const refundAccErr = (a) => (!a || !a.bank || a.no.length < 6 || !a.name ? 'กรอกบัญชีสำหรับโอนคืนเงินประกันให้ครบ (ธนาคาร · เลขบัญชีอย่างน้อย 6 หลัก · ชื่อบัญชี)' : '');
const maskAcc = (a) => (a ? { ...a, no: a.no.length > 4 ? '•'.repeat(Math.min(6, a.no.length - 4)) + a.no.slice(-4) : a.no } : a);
export const onlineKd = (b) => (b.keyDep && b.keyDep.mode === 'online' && b.keyDep.amount ? b.keyDep.amount : 0);
// ยอดที่ลูกค้าต้องโอนตอนจอง = มัดจำค่าห้อง + เงินประกัน (ถ้าตั้งให้เก็บพร้อมค่าห้อง)
export const payNow = (b) => b.deposit + onlineKd(b);
// สรุปเงินที่ลูกค้าจ่ายแล้ว (ค่าห้อง + เงินประกันที่ที่พักรับไว้) — ใช้แจ้งลูกค้า ไม่ให้แยกยอดจนงง
export function paidSummary(b) {
  const kd = b.keyDep && b.keyDep.collect && b.keyDep.amount > 0 && b.keyDep.status !== 'waived' ? b.keyDep.amount : 0;
  const room = paidSum(b);
  return { room, kd, all: room + kd, due: balanceDue(b), label: (b.keyDep && b.keyDep.label) || 'เงินประกัน' };
}
// การจองที่ยกเลิก = ถือว่าคืนเงินทั้งหมด ไม่นับในยอดสรุปใด ๆ (เช่น พนักงานจองผิด) จึงไม่ขึ้นรายการรอคืนเงินประกัน
// ยกเลิกแบบไม่คืนเงิน: เงินประกันที่ถือไว้ต้องตัดสินใจคืน/ไม่คืนเหมือนหลังเช็คเอาท์
export const needRefund = (b) => b.keyDep && b.keyDep.status === 'held' && (b.status === 'checked_out' || (b.status === 'cancelled' && !!b.noRefund));

// ---------- ส่วนลด (Walk-in: Admin ให้ได้เป็น % หรือ บาท/ห้อง/คืน) ----------
export const discText = (z) => (z ? (z.type === 'pct' ? `${z.value}%` : `${money(z.value)}/ห้อง/คืน`) : '');
export function calcDiscount(input, sub, nights, rooms) {
  const z = input || {}, v = Math.max(0, Number(z.value) || 0);
  if (!['pct', 'night'].includes(z.type) || !v) return null;
  const value = z.type === 'pct' ? Math.min(100, Math.round(v * 100) / 100) : Math.round(v);
  const amount = Math.min(sub, z.type === 'pct' ? Math.round((sub * value) / 100) : value * nights * rooms);
  return amount > 0 ? { type: z.type, value, amount, sub } : null;
}

// ---------- การชำระเงิน ----------
export const paidSum = (b) => (b.pays || []).reduce((a, p) => a + p.amount, 0);
// ยอดขายของการจอง: ยืนยัน/เข้าพัก/เช็คเอาท์ = ยอดรวม · ยกเลิกไม่คืนเงิน = เงินที่ชำระแล้ว (เก็บไว้) · อื่น ๆ = 0
export const SALE_ST = ['confirmed', 'checked_in', 'checked_out'];
export const keptPaid = (b) => (b.status === 'cancelled' && b.noRefund ? paidSum(b) : 0);
export const saleOf = (b) => (SALE_ST.includes(b.status) ? b.total : keptPaid(b));
export const isSale = (b) => SALE_ST.includes(b.status) || keptPaid(b) > 0;
// เงินประกันที่ยังไม่ได้เก็บ (การจองที่ยังไม่เช็คอิน) — นับเป็นยอดค้างจ่ายรวมกับค่าห้อง
export const kdDue = (b) => (b.keyDep?.amount > 0 && b.keyDep.status === 'none' && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) ? b.keyDep.amount : 0);
export const balanceDue = (b) => (b.status === 'cancelled' ? 0 : Math.max(0, b.total - paidSum(b)));
export function payRec(amount, method, kind = 'counter', slip = null) {
  return { id: uid('y'), kind, amount, method, at: today(), ...(slip ? { slip } : {}) };
}

// ---------- ประวัติการทำรายการ (ใครทำอะไร) ----------
// ชื่อผู้จอง: ฟอร์มส่งแยก fname (ชื่อ) / lname (นามสกุล) → เก็บรวมเป็น name "ชื่อ นามสกุล" · รองรับ name แบบเดิม
export function guestName(d, needLast = false) {
  const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (d.fname === undefined && d.lname === undefined) return { name: clean(d.name).slice(0, 120), err: '' };
  const f = clean(d.fname), l = clean(d.lname);
  return { name: [f, l].filter(Boolean).join(' '), err: !f ? 'กรอกชื่อ' : needLast && !l ? 'กรอกนามสกุล' : '' };
}

export function histAdd(b, user, text) {
  return [{ at: today(), time: hhmm(new Date()), by: (user && user.name) || 'ระบบ', text }, ...(b.hist || [])];
}

// ---------- ตรวจเลขบัตร ----------
export function thaiIdOk(v) {
  const d = String(v).replace(/\D/g, ''); if (d.length !== 13) return false;
  let s = 0; for (let i = 0; i < 12; i++) s += (+d[i]) * (13 - i);
  return (11 - (s % 11)) % 10 === +d[12];
}
export function makeThaiId(n) {
  const x = String(1100000000000 + ((n * 104729) % 899999999999)).slice(0, 12);
  let s = 0; for (let i = 0; i < 12; i++) s += (+x[i]) * (13 - i);
  return x + ((11 - (s % 11)) % 10);
}
export function idCheck(type, no) {
  no = String(no || '').trim();
  if (!no) return 'กรอกเลขบัตรประชาชน/พาสปอร์ตของผู้เข้าพัก';
  if (type === 'thai' && !thaiIdOk(no)) return 'เลขบัตรประชาชนไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก และผ่านการตรวจเลขหลักสุดท้าย)';
  if (type === 'passport' && !/^[A-Za-z0-9]{6,12}$/.test(no)) return 'เลขพาสปอร์ตต้องเป็นตัวอักษร/ตัวเลข 6–12 ตัว';
  return null;
}

// ---------- รูปแบบข้อมูลที่ส่งออก ----------
// full=false ใช้กับรายการ (ไม่ส่งรูปสลิปเพื่อให้เบา) · guest=true ตัดข้อมูลภายในออก
export function serializeBooking(ctx, b, { full = false, guest = false } = {}) {
  const items = b.items.map((i) => ({ id: i.id, typeId: i.typeId, typeName: typeName(ctx, i.typeId), roomId: i.roomId, roomNo: roomNo(ctx, i.roomId), total: i.total }));
  const out = {
    id: b.id, code: b.code, status: b.status, checkin: b.checkin, checkout: b.checkout,
    nights: diffDays(b.checkin, b.checkout), guests: b.guests, name: b.name, phone: b.phone, email: b.email,
    total: b.total, discount: b.discount || null, deposit: b.deposit, payNow: payNow(b), paid: b.status === 'cancelled' && !b.noRefund ? 0 : paidSum(b), due: balanceDue(b),
    ...(b.status === 'cancelled' && !b.noRefund && paidSum(b) ? { paidBefore: paidSum(b) } : {}), // ยกเลิก = ถือว่าคืนเงินทั้งหมด
    noRefund: !!b.noRefund, // ยกเลิกแบบไม่คืนเงิน
    holdUntil: b.holdUntil, cancelReason: b.cancelReason, source: b.source, createdAt: b.createdAt,
    keyDep: full || !b.keyDep ? keyDepOut(b.keyDep) : { // รายการ: ไม่ส่งรูปสลิป (รับ/คืนเงินประกัน) ให้เบา
      ...b.keyDep,
      ...(b.keyDep.collect?.slip ? { collect: { ...b.keyDep.collect, slip: undefined, hasSlip: true } } : {}),
      ...(b.keyDep.refund?.slip ? { refund: { ...b.keyDep.refund, slip: undefined, hasSlip: true } } : {}),
    },
    kdDue: kdDue(b), dueAll: balanceDue(b) + kdDue(b), // ค้างจ่ายทั้งหมด = ค่าห้อง + เงินประกันที่ยังไม่เก็บ
    needRefund: needRefund(b), items, hasSlip: !!b.slip,
    earlyOut: (b.hist || []).find((h) => h.early)?.early || null, // เช็คเอาท์ก่อนเวลา: วันออกเดิม
    lateIn: !!b.createdAt && b.createdAt > b.checkin, // จองหลังเที่ยงคืน (จองคืนของเมื่อวาน) → เข้าพักได้ทันที
  };
  if (guest) {
    out.token = b.token;
    if (out.keyDep?.refundAcc) out.keyDep = { ...out.keyDep, refundAcc: maskAcc(out.keyDep.refundAcc) }; // ลูกค้าเห็นเลขบัญชีแค่ 4 ตัวท้าย
    delete out.source;
    if (full) {
      out.taxReq = !!b.taxReq;
      out.docs = (b.docs || []).map((d) => ({ no: d.no, type: d.type, vat: d.vat, at: d.at }));
    }
    return out;
  }
  if (full) {
    Object.assign(out, {
      note: b.note, slip: slipUrl(b.slip), pays: paysOut(b.pays), hist: b.hist, notify: b.notify, taxReq: b.taxReq, docs: b.docs,
      idType: b.idType, idcard: b.idcard, idname: b.idname, nation: b.nation,
    });
  }
  return out;
}
