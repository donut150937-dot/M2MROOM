// ใบเสร็จรับเงิน / ใบกำกับภาษี
//   type 'receipt' = ใบเสร็จ (ถ้า VAT = ใบเสร็จ/ใบกำกับภาษีอย่างย่อ)
//   type 'tax'     = เอกสารเต็มรูป ระบุผู้ซื้อ (ถ้า VAT = ใบกำกับภาษี/ใบเสร็จรับเงิน)
// doc.items = id ของรายการห้องในบิล (แยกบิล) · ไม่มี = ทั้งการจอง
// doc.sign  = { by: ชื่อผู้ออกบิล, img: id ลายเซ็น (services/signs.js) หรือ null = เว้นไว้เซ็นเอง } · ไม่มี = ใบเก่าก่อนมีลายเซ็น
// เลขที่เอกสาร: <prefix><ปี พ.ศ. 2 หลัก><เดือน>-<ลำดับ 4 หลัก> เช่น RC6912-0001 (รันใหม่ทุกเดือน)
import { today, diffDays } from '../lib/dates.js';
import { settingsOf } from '../lib/defaults.js';
import { roomNo, typeName } from './inventory.js';
import { paidSum, balanceDue, roomShares } from './bookings.js';
import { extrasSum, extraRoom } from './extras.js';

export function docTitle(type, vat) {
  return type === 'tax'
    ? (vat ? 'ใบกำกับภาษี / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน (เต็มรูป)')
    : (vat ? 'ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ' : 'ใบเสร็จรับเงิน');
}

// ---------- แยกบิลตามห้อง ----------
// ห้องที่เลือก → doc.items · เลือกครบทุกห้อง = null (บิลเดียวทั้งการจอง)
export function docItems(booking, ids) {
  if (!Array.isArray(ids)) return null;
  const pick = booking.items.filter((i) => ids.includes(i.id)).map((i) => i.id);
  return pick.length === booking.items.length ? null : pick;
}
const inDoc = (doc) => (i) => !doc.items || doc.items.includes(i.id);
export const docRooms = (ctx, b, doc) => b.items.filter(inDoc(doc)).map((i) => (i.roomId ? roomNo(ctx, i.roomId) : typeName(ctx, i.typeId))).join(', ');
export const docTotal = (b, doc) => (doc.items ? roomShares(b).filter(inDoc(doc)).reduce((a, r) => a + r.net, 0) : b.total);
// การจองเปลี่ยน (ห้อง / วัน / ราคา) → ยอดของแต่ละบิลที่ออกแล้ว · nb = การจองหลังเปลี่ยน { items, total, discount, extras }
export const retotal = (b, nb) => (b.docs || []).map((x) => ({ no: x.no, title: docTitle(x.type, x.vat), old: x.total, total: docTotal({ ...b, ...nb }, x) }));
// onlyChanged = แก้เฉพาะบิลที่ยอดเปลี่ยน (เปลี่ยนห้อง) · ปกติทุกบิล (วันเข้าพักเปลี่ยน)
export function retotalDocs(b, nb, by, onlyChanged = false) {
  const t = retotal(b, nb);
  return (b.docs || []).map((x, k) => (onlyChanged && t[k].total === x.total ? x : { ...x, total: t[k].total, edited: { at: today(), by: by?.name || by?.email || '', n: (x.edited?.n || 0) + 1 } }));
}

// ออกเลขที่ถัดไป · คืน { no, invoice } (invoice ที่อัปเดต seq แล้ว ให้นำไปบันทึก)
export function nextDocNo(invoice, type) {
  const d = new Date();
  const ym = String(d.getFullYear() + 543).slice(2) + String(d.getMonth() + 1).padStart(2, '0');
  const key = (type === 'tax' ? invoice.prefixInv || 'INV' : invoice.prefixRc || 'RC') + ym;
  const seq = { ...(invoice.seq || {}) };
  seq[key] = (seq[key] || 0) + 1;
  return { no: key + '-' + String(seq[key]).padStart(4, '0'), invoice: { ...invoice, seq } };
}

// ออกเอกสารใหม่ (อัปเดตเลขรันของที่พักใน transaction เดียวกับการบันทึกเอกสาร)
export async function issueDocument(prisma, tenantId, booking, { type, vat, buyer, items, sign }) {
  return prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId } });
    const s = settingsOf(t);
    const { no, invoice } = nextDocNo(s.invoice, type);
    const doc = { no, type, vat: !!vat, at: today(), buyer: buyer || { name: booking.name, phone: booking.phone }, ...(items ? { items } : {}), ...(sign ? { sign } : {}) };
    doc.total = docTotal(booking, doc);
    await tx.tenant.update({ where: { id: t.id }, data: { settings: { ...s, invoice } } });
    await tx.booking.update({ where: { id: booking.id }, data: { docs: [...(booking.docs || []), doc] } });
    return doc;
  });
}

// ใบเสร็จของบิลห้องรายเดือน (เลขรันชุดเดียวกัน · ไม่มี VAT) · doc.total = ยอดบิล ณ ตอนออก (บิลที่ออกใบเสร็จแล้วแก้ไม่ได้)
export async function issueLeaseDoc(prisma, tenantId, bill, { buyer, sign }) {
  return prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId } }), s = settingsOf(t);
    const { no, invoice } = nextDocNo(s.invoice, 'receipt');
    const doc = { no, type: 'receipt', vat: false, at: today(), buyer, sign, total: bill.total };
    await tx.tenant.update({ where: { id: t.id }, data: { settings: { ...s, invoice } } });
    await tx.leaseBill.update({ where: { id: bill.id }, data: { docs: [...bill.docs, doc] } });
    return doc;
  });
}

// เลขที่ที่จะได้ถ้าออกตอนนี้ (ใช้แสดงในตัวอย่าง ยังไม่จองเลข)
export function peekDocNo(tenant, type) { return nextDocNo(settingsOf(tenant).invoice, type).no; }

// แก้เอกสารที่ออกแล้ว (เลขที่เดิม) · คืน doc ใหม่ + ข้อความสรุปสิ่งที่เปลี่ยน
const BUYER_LABEL = { name: 'ชื่อ', taxId: 'เลขผู้เสียภาษี', phone: 'โทร', branch: 'สาขา', address: 'ที่อยู่' };
// sign: undefined = คงเดิม
export function editedDoc(doc, { vat, buyer, items, sign }, by, booking, ctx) {
  const ch = [];
  const { items: oldItems, ...rest } = doc, scoped = items ? { ...rest, items } : rest;
  if (String(items || '') !== String(oldItems || '')) ch.push(`ห้องในบิล ${docRooms(ctx, booking, doc)} → ${docRooms(ctx, booking, scoped)}`);
  if (!!vat !== !!doc.vat) ch.push(`VAT ${doc.vat ? 'มี' : 'ไม่มี'} → ${vat ? 'มี' : 'ไม่มี'}`);
  const ob = doc.buyer || {};
  for (const [k, l] of Object.entries(BUYER_LABEL)) {
    if (buyer[k] === undefined || (buyer[k] || '') === (ob[k] || '')) continue;
    ch.push(k === 'address' ? 'แก้ที่อยู่' : `${l} ${ob[k] || '-'} → ${buyer[k] || '-'}`);
  }
  if (sign && ((sign.img || null) !== (doc.sign?.img || null) || (sign.img && sign.by !== doc.sign?.by))) ch.push(sign.img ? `ใส่ลายเซ็น ${sign.by}` : 'เอาลายเซ็นออก');
  else sign = undefined;
  const next = { ...scoped, ...(sign ? { sign } : {}), vat: !!vat, buyer: { ...ob, ...buyer }, total: docTotal(booking, scoped), edited: { at: today(), by: by?.name || by?.email || '', n: (doc.edited?.n || 0) + 1 } };
  return { doc: next, changes: ch };
}

// ผู้ออกเอกสาร (ที่พัก)
export function sellerOf(tenant) {
  const s = settingsOf(tenant), inv = s.invoice;
  return {
    name: inv.legalName || tenant.name, address: inv.address || s.address, phone: s.phone,
    taxId: inv.taxId, branch: inv.branch || 'สำนักงานใหญ่', slug: tenant.slug, logo: inv.logo || s.logo || null, // แสดงโลโก้เดียว: ตราใบเสร็จก่อน
  };
}
// รายการชำระในใบเสร็จ: ไม่ส่งสลิปและชื่อพนักงาน · คืนเงินทั้งรายการแล้ว (0 บาท) ไม่แสดง
const docPays = (pays) => pays.filter((p) => p.amount).map(({ slip, by, time, back, ...p }) => p); // eslint-disable-line no-unused-vars
// l = สัญญาเช่า { code, name, phone, room: { number, type } } · booking.lease = ใบเสร็จของห้องรายเดือน (DocSheet แสดงรายการตาม lease.items)
export function leaseDocView(tenant, l, b, doc) {
  return {
    doc: { ...doc, title: docTitle(doc.type, doc.vat) }, seller: sellerOf(tenant),
    booking: {
      code: l.code, name: l.name, phone: l.phone, rooms: l.room.number, cancelled: false, items: [], extras: [], discount: null,
      total: b.total, paid: b.paid, due: Math.max(0, b.total - b.paid), pays: docPays(b.pays),
      lease: { month: b.month, kind: b.kind, roomNo: l.room.number, items: b.items },
    },
  };
}
// ข้อมูลทั้งหมดที่ใช้แสดง/พิมพ์เอกสาร
export function docView(tenant, ctx, b, no) {
  const doc = (b.docs || []).find((d) => d.no === no);
  return doc ? docViewOf(tenant, ctx, b, doc) : null;
}
export function docViewOf(tenant, ctx, b, doc) {
  const nights = Math.max(1, diffDays(b.checkin, b.checkout)); // เช็คเอาท์วันเดียวกับที่เข้าพัก = คิดเป็น 1 คืน
  // ยอดในบิล: ทั้งการจอง หรือเฉพาะห้องที่แยกบิล (ส่วนลดและเงินที่ชำระแบ่งตามห้อง)
  let sum = {
    total: b.total, discount: b.discount ? { ...b.discount, sub: b.total - extrasSum(b.extras) + b.discount.amount } : null,
    paid: paidSum(b), due: balanceDue(b), pays: b.pays || [],
  };
  if (doc.items) {
    const sh = roomShares(b).filter(inDoc(doc)), add = (k) => sh.reduce((a, r) => a + r[k], 0), pays = new Map();
    for (const p of sh.flatMap((r) => r.pays)) pays.set(p.id, { ...p, amount: p.amount + (pays.get(p.id)?.amount || 0) });
    sum = {
      total: add('net'), discount: b.discount && add('off') > 0 ? { ...b.discount, sub: add('sub'), amount: add('off') } : null,
      paid: add('paid'), due: add('due'), pays: (b.pays || []).map((p) => pays.get(p.id)).filter(Boolean),
    };
  }
  return {
    doc: { ...doc, title: docTitle(doc.type, doc.vat) },
    seller: sellerOf(tenant),
    booking: {
      code: b.code, name: b.name, phone: b.phone, checkin: b.checkin, checkout: b.checkout, nights, cancelled: b.status === 'cancelled',
      ...sum, pays: docPays(sum.pays), split: !!doc.items, rooms: docRooms(ctx, b, doc),
      items: b.items.filter(inDoc(doc)).map((i) => ({ typeName: typeName(ctx, i.typeId), roomNo: roomNo(ctx, i.roomId), total: i.total })),
      extras: (b.extras || []).filter((x) => !doc.items || doc.items.includes(extraRoom(b, x))).map((x) => ({ name: x.name, roomNo: b.items.length > 1 && x.room ? roomNo(ctx, b.items.find((i) => i.id === x.room)?.roomId) : '', price: x.price, per: x.per, qty: x.qty, amount: x.amount })),
    },
  };
}
