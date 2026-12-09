// ใบเสร็จรับเงิน / ใบกำกับภาษี
//   type 'receipt' = ใบเสร็จ (ถ้า VAT = ใบเสร็จ/ใบกำกับภาษีอย่างย่อ)
//   type 'tax'     = เอกสารเต็มรูป ระบุผู้ซื้อ (ถ้า VAT = ใบกำกับภาษี/ใบเสร็จรับเงิน)
// เลขที่เอกสาร: <prefix><ปี พ.ศ. 2 หลัก><เดือน>-<ลำดับ 4 หลัก> เช่น RC6912-0001 (รันใหม่ทุกเดือน)
import { today, diffDays } from '../lib/dates.js';
import { settingsOf } from '../lib/defaults.js';
import { roomNo, typeName } from './inventory.js';
import { paidSum, balanceDue } from './bookings.js';

export function docTitle(type, vat) {
  return type === 'tax'
    ? (vat ? 'ใบกำกับภาษี / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน (เต็มรูป)')
    : (vat ? 'ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ' : 'ใบเสร็จรับเงิน');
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
export async function issueDocument(prisma, tenantId, booking, { type, vat, buyer }) {
  return prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId } });
    const s = settingsOf(t);
    const { no, invoice } = nextDocNo(s.invoice, type);
    const doc = { no, type, vat: !!vat, at: today(), buyer: buyer || { name: booking.name, phone: booking.phone }, total: booking.total };
    await tx.tenant.update({ where: { id: t.id }, data: { settings: { ...s, invoice } } });
    await tx.booking.update({ where: { id: booking.id }, data: { docs: [...(booking.docs || []), doc] } });
    return doc;
  });
}

// เลขที่ที่จะได้ถ้าออกตอนนี้ (ใช้แสดงในตัวอย่าง ยังไม่จองเลข)
export function peekDocNo(tenant, type) { return nextDocNo(settingsOf(tenant).invoice, type).no; }

// แก้เอกสารที่ออกแล้ว (เลขที่เดิม) · คืน doc ใหม่ + ข้อความสรุปสิ่งที่เปลี่ยน
const BUYER_LABEL = { name: 'ชื่อ', taxId: 'เลขผู้เสียภาษี', phone: 'โทร', branch: 'สาขา', address: 'ที่อยู่' };
export function editedDoc(doc, { vat, buyer }, by, booking) {
  const ch = [];
  if (!!vat !== !!doc.vat) ch.push(`VAT ${doc.vat ? 'มี' : 'ไม่มี'} → ${vat ? 'มี' : 'ไม่มี'}`);
  const ob = doc.buyer || {};
  for (const [k, l] of Object.entries(BUYER_LABEL)) {
    if (buyer[k] === undefined || (buyer[k] || '') === (ob[k] || '')) continue;
    ch.push(k === 'address' ? 'แก้ที่อยู่' : `${l} ${ob[k] || '-'} → ${buyer[k] || '-'}`);
  }
  const next = { ...doc, vat: !!vat, buyer: { ...ob, ...buyer }, total: booking.total, edited: { at: today(), by: by?.name || by?.email || '', n: (doc.edited?.n || 0) + 1 } };
  return { doc: next, changes: ch };
}

// ข้อมูลทั้งหมดที่ใช้แสดง/พิมพ์เอกสาร
export function docView(tenant, ctx, b, no) {
  const doc = (b.docs || []).find((d) => d.no === no);
  return doc ? docViewOf(tenant, ctx, b, doc) : null;
}
export function docViewOf(tenant, ctx, b, doc) {
  const s = settingsOf(tenant), inv = s.invoice;
  const nights = diffDays(b.checkin, b.checkout);
  return {
    doc: { ...doc, title: docTitle(doc.type, doc.vat) },
    seller: {
      name: inv.legalName || tenant.name, address: inv.address || s.address, phone: s.phone,
      taxId: inv.taxId, branch: inv.branch || 'สำนักงานใหญ่', slug: tenant.slug, logo: inv.logo || s.logo || null, // แสดงโลโก้เดียว: ตราใบเสร็จก่อน
    },
    booking: {
      code: b.code, name: b.name, phone: b.phone, checkin: b.checkin, checkout: b.checkout, nights,
      total: b.total, discount: b.discount || null, paid: paidSum(b), due: balanceDue(b), pays: b.pays || [],
      items: b.items.map((i) => ({ typeName: typeName(ctx, i.typeId), roomNo: roomNo(ctx, i.roomId), total: i.total })),
    },
  };
}
