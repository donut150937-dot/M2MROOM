// ตรรกะของการจอง: เงินประกัน การชำระเงิน ประวัติ และรูปแบบข้อมูลที่ส่งให้หน้าเว็บ
import { today, hhmm, diffDays, money, money2 } from '../lib/dates.js';
import { uid } from '../lib/ids.js';
import { roomNo, typeName } from './inventory.js';
import { slipUrl, paysOut, histUrls, keyDepOut, otaFilesOut } from './slips.js';
import { extrasSum, extraRoom } from './extras.js';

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
// จองผ่าน OTA: ค่าบริการที่ OTA หักไว้ = ลูกค้าจ่าย − ที่พักได้รับจริง (ยังไม่รู้ยอดที่ได้รับ = 0) · รายได้หักส่วนนี้ออก แต่ใบเสร็จและยอดของลูกค้าเป็นยอดเต็ม
// ยอดที่ได้รับจาก OTA มีเศษสตางค์ได้ → ปัดผลรวมที่ 2 ตำแหน่ง
export const r2 = (n) => Math.round(n * 100) / 100;
export const feeOf = (b) => (!b.ota || b.ota.net == null || (b.status === 'cancelled' && b.ota.mode === 'hotel') ? 0 : Math.max(0, r2(b.ota.gross - b.ota.net)));
// เงินที่เข้าที่พักจริงของรายการชำระ: ลูกค้าจ่ายผ่าน OTA = ยอดที่ได้รับจาก OTA (ยังไม่รู้ = 0)
export const receivedOf = (b, p) => (p.kind === 'ota' ? b.ota?.net ?? 0 : +p.amount || 0);
export const keptPaid = (b) => (b.status === 'cancelled' && b.noRefund ? Math.max(0, r2(paidSum(b) - feeOf(b))) : 0);
export const saleOf = (b) => (SALE_ST.includes(b.status) ? r2(b.total - feeOf(b)) : keptPaid(b));
export const isSale = (b) => SALE_ST.includes(b.status) || keptPaid(b) > 0;
// เงินประกันที่ยังไม่ได้เก็บ (การจองที่ยังไม่เช็คอิน) — นับเป็นยอดค้างจ่ายรวมกับค่าห้อง
export const kdDue = (b) => (b.keyDep?.amount > 0 && b.keyDep.status === 'none' && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) ? b.keyDep.amount : 0);
export const balanceDue = (b) => (b.status === 'cancelled' ? 0 : Math.max(0, b.total - paidSum(b)));
// items = id ของรายการห้องที่จ่ายให้ (ว่าง = จ่ายรวมทั้งการจอง)
export function payRec(amount, method, kind = 'counter', slip = null, items = null) {
  return { id: uid('y'), kind, amount, method, at: today(), time: hhmm(new Date()), ...(slip ? { slip } : {}), ...(items?.length ? { items } : {}) };
}

// ข้อมูล OTA จากฟอร์ม · คืน { ota } หรือ { err }
export function otaInput(d, channels) {
  const x = d || {}, num = (v) => (v === '' || v === null || v === undefined ? null : Math.round(Number(v)));
  const ota = { channel: String(x.channel || ''), ref: String(x.ref || '').trim().slice(0, 40), mode: x.mode === 'hotel' ? 'hotel' : 'prepaid', gross: num(x.gross), net: x.net === '' || x.net == null ? null : r2(Number(x.net)) };
  if (!channels.includes(ota.channel)) return { err: 'เลือกช่องทาง OTA' };
  if (!(ota.gross > 0 && ota.gross <= 1e7)) return { err: `กรอกยอดที่ลูกค้าจ่ายใน ${ota.channel}` };
  if (ota.net !== null && !(ota.net >= 0)) return { err: 'ยอดที่ที่พักได้รับไม่ถูกต้อง' };
  if (ota.net !== null && ota.net > ota.gross) return { err: 'ยอดที่ที่พักได้รับมากกว่ายอดที่ลูกค้าจ่าย · ตรวจว่าใส่สลับช่องหรือไม่' };
  return { ota };
}
export const otaPay = (ota) => ({ ...payRec(ota.gross, 'ota', 'ota'), via: ota.channel });
export const otaTxt = (o) => `${o.channel}${o.ref ? ' ' + o.ref : ''} · ลูกค้าจ่าย ${money(o.gross)} (${o.mode === 'hotel' ? 'จ่ายที่ที่พัก' : 'จ่ายผ่าน ' + o.channel}) · ที่พักได้รับ ${o.net === null ? 'ยังไม่ระบุ' : money2(o.net)}`;

// ---------- ยอดของแต่ละห้อง (ใช้แยกบิล) ----------
// แบ่งจำนวนเต็มตามน้ำหนัก ผลรวมตรงเป๊ะ (เศษให้รายการที่เศษมากสุดก่อน)
export function splitBy(amount, weights) {
  const w = weights.some((x) => x > 0) ? weights : weights.map(() => 1), sum = w.reduce((a, x) => a + x, 0);
  const raw = w.map((x) => (amount * x) / sum), out = raw.map(Math.floor);
  const order = raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = amount - out.reduce((a, x) => a + x, 0); k < left; k++) out[order[k][1]] += 1;
  return out;
}
// คืนรายการเรียงตาม b.items: { id, sub: ค่าห้อง, off: ส่วนลด, ext: รายการเสริมของห้องนั้น, net: สุทธิ, pays: [{ ...pay, amount }], paid, due }
// รวมทุกห้อง = ยอดของการจองเสมอ · ส่วนลด % แบ่งตามราคาห้อง · บาท/ห้อง/คืน แบ่งเท่ากันทุกห้อง
// เงินที่ชำระ: ระบุห้องไว้ = เข้าห้องนั้นก่อน (เกินจึงไปห้องอื่น) · ไม่ระบุ = แบ่งตามยอดที่ยังค้างของแต่ละห้อง
// เงินเข้าค่าห้องก่อน แล้วจึงเข้ารายการเสริม → เพิ่มรายการเสริมให้ห้องหนึ่งหลังจ่ายครบ ยอดค้างอยู่ที่ห้องนั้นห้องเดียว
export function roomShares(b) {
  const subs = b.items.map((i) => i.total), off = subs.reduce((a, v) => a + v, 0) + extrasSum(b.extras) - b.total;
  const even = b.discount?.type === 'night' && subs.every((v) => v >= Math.ceil(off / subs.length));
  const offs = splitBy(off, even ? subs.map(() => 1) : subs);
  const exts = b.items.map((i) => extrasSum((b.extras || []).filter((x) => extraRoom(b, x) === i.id))), net = subs.map((v, k) => v - offs[k] + exts[k]);
  const rem = [net.map((v, k) => v - exts[k]), [...exts]], pays = subs.map(() => []);
  for (const p of b.pays || []) {
    const got = subs.map(() => 0);
    const give = (amt, on) => { // จ่ายเข้าห้องที่เลือก ไม่เกินยอดค้าง · คืนส่วนที่เหลือ
      for (const r of rem) {
        const w = r.map((v, k) => (on(k) ? v : 0)), use = Math.min(amt, w.reduce((a, v) => a + v, 0));
        if (use > 0) splitBy(use, w).forEach((v, k) => { r[k] -= v; got[k] += v; });
        amt -= use;
      }
      return amt;
    };
    let left = p.amount;
    if (p.items?.length) left = give(left, (k) => p.items.includes(b.items[k].id));
    left = give(left, () => true);
    if (left > 0) splitBy(left, net).forEach((v, k) => { got[k] += v; }); // ชำระเกินยอด (เช่น เลื่อนวันแล้วราคาลดลง)
    got.forEach((v, k) => { if (v) pays[k].push({ id: p.id, kind: p.kind, method: p.method, ...(p.via ? { via: p.via } : {}), at: p.at, amount: v }); });
  }
  return b.items.map((i, k) => ({
    id: i.id, sub: subs[k], off: offs[k], ext: exts[k], net: net[k], pays: pays[k],
    paid: pays[k].reduce((a, p) => a + p.amount, 0), due: b.status === 'cancelled' ? 0 : rem[0][k] + rem[1][k],
  }));
}

// ---------- เอาบางห้องออกจากการจอง ----------
// เงินประกันเมื่อเหลือ n ห้อง (ตามรายการที่บันทึกไว้ในการจอง: ต่อห้อง × n · ต่อการจองเท่าเดิม)
export function kdFor(kd, n) {
  if (!kd?.items?.length || kd.items.some((i) => !(i.unit >= 0))) return kd;
  const items = kd.items.map((i) => ({ ...i, amount: i.per === 'booking' ? i.unit : i.unit * n }));
  return { ...kd, items, amount: Math.min(kd.amount, items.reduce((a, i) => a + i.amount, 0)) };
}
// การจองหลังเอาห้อง ids ออก: หักเท่าราคาสุทธิของห้องนั้น (หลังส่วนลด) → ยอดของห้องที่เหลือไม่เปลี่ยน
// รายการเสริมที่ระบุว่าเป็นของห้องนั้นออกไปด้วย · ของทั้งการจองยังอยู่
export function withoutRooms(b, ids) {
  const out = (id) => ids.includes(id), gone = roomShares(b).filter((r) => out(r.id));
  const items = b.items.filter((i) => !out(i.id)), add = (k) => gone.reduce((a, r) => a + r[k], 0);
  const amount = b.discount ? b.discount.amount - add('off') : 0;
  const goneExtras = (b.extras || []).filter((x) => out(x.room)), cut = add('sub') - add('off') + extrasSum(goneExtras);
  return {
    items, total: b.total - cut, cut, extras: (b.extras || []).filter((x) => !out(x.room)), goneExtras,
    discount: amount > 0 ? { ...b.discount, amount, sub: items.reduce((a, i) => a + i.total, 0) } : null,
    // เงินที่รับไว้แบบระบุห้อง: ตัดห้องที่เอาออก (ไม่เหลือห้อง = นับรวมทั้งการจอง)
    pays: (b.pays || []).map((p) => {
      if (!p.items?.some(out)) return p;
      const { items: old, ...rest } = p, left = old.filter((x) => !out(x));
      return left.length ? { ...rest, items: left } : rest;
    }),
  };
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
    extras: (b.extras || []).map(({ by, ...x }) => ({ ...x, ...(guest ? {} : { by }), roomNo: x.room ? roomNo(ctx, b.items.find((i) => i.id === x.room)?.roomId) : '' })), extrasTotal: extrasSum(b.extras), // รายการเสริม (รวมอยู่ใน total แล้ว)
    noRefund: !!b.noRefund, // ยกเลิกแบบไม่คืนเงิน
    holdUntil: b.holdUntil, cancelReason: b.cancelReason, source: b.source, createdAt: b.createdAt,
    keyDep: full || !b.keyDep ? keyDepOut(b.keyDep) : { // รายการ: ไม่ส่งรูปสลิป (รับ/คืนเงินประกัน) ให้เบา
      ...b.keyDep,
      ...(b.keyDep.collect?.slip ? { collect: { ...b.keyDep.collect, slip: undefined, hasSlip: true } } : {}),
      ...(b.keyDep.refund?.slip ? { refund: { ...b.keyDep.refund, slip: undefined, hasSlip: true } } : {}),
    },
    kdDue: kdDue(b), dueAll: balanceDue(b) + kdDue(b), // ค้างจ่ายทั้งหมด = ค่าห้อง + เงินประกันที่ยังไม่เก็บ
    ota: b.ota && !guest ? { ...b.ota, fee: feeOf(b), files: full ? otaFilesOut(b.ota) : undefined, nFiles: b.ota.files?.length || 0 } : null, // ลูกค้าไม่เห็นยอดที่ที่พักได้รับ
    needRefund: needRefund(b), items, hasSlip: !!b.slip,
    earlyOut: (b.hist || []).find((h) => h.early)?.early || null, // เช็คเอาท์ก่อนเวลา: วันออกเดิม
    lateIn: !!b.createdAt && b.createdAt > b.checkin, // จองหลังเที่ยงคืน (จองคืนของเมื่อวาน) → เข้าพักได้ทันที
  };
  if (guest) {
    out.token = b.token;
    // ลูกค้าไม่ต้องรู้ชื่อพนักงานที่รับ/คืนเงิน
    for (const k of ['collect', 'refund']) if (out.keyDep?.[k]) { const { by, time, ...rest } = out.keyDep[k]; out.keyDep = { ...out.keyDep, [k]: rest }; } // eslint-disable-line no-unused-vars
    if (out.keyDep?.refundAcc) out.keyDep = { ...out.keyDep, refundAcc: maskAcc(out.keyDep.refundAcc) }; // ลูกค้าเห็นเลขบัญชีแค่ 4 ตัวท้าย
    delete out.source;
    if (full) {
      out.taxReq = !!b.taxReq;
      out.docs = (b.docs || []).map((d) => ({ no: d.no, type: d.type, vat: d.vat, at: d.at, rooms: d.items ? items.filter((i) => d.items.includes(i.id)).map((i) => i.roomNo) : null })); // rooms = บิลแยกเฉพาะห้อง
    }
    return out;
  }
  if (full) {
    const sh = roomShares(b);
    out.items = items.map((it, k) => ({ ...it, net: sh[k].net, ext: sh[k].ext, due: sh[k].due })); // ยอดสุทธิ (รวมรายการเสริม) / ค้างของแต่ละห้อง (แยกบิล · รับชำระรายห้อง)
    Object.assign(out, {
      note: b.note, slip: slipUrl(b.slip), pays: paysOut(b.pays), hist: histUrls(b.hist), notify: b.notify, taxReq: b.taxReq, docs: b.docs,
      idType: b.idType, idcard: b.idcard, idname: b.idname, nation: b.nation,
    });
  }
  return out;
}
