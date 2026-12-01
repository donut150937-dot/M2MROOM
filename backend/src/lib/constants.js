// ป้ายสถานะ / สิทธิ์ผู้ใช้ — ใช้ร่วมกันทั้ง API
export const BK = {
  pending_payment: 'รอชำระเงิน', paid_review: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว',
  checked_in: 'เข้าพักอยู่', checked_out: 'เช็คเอาท์แล้ว', cancelled: 'ยกเลิก',
};
export const PM = { cash: 'เงินสด', transfer: 'โอนเงิน', card: 'บัตรเครดิต/เดบิต', promptpay: 'พร้อมเพย์' };
export const KD = { none: 'ยังไม่เก็บ', held: 'ถือเงินประกันไว้', refunded: 'คืนแล้ว', forfeited: 'ไม่คืน (ยึดเงินประกัน)', waived: 'ยกเว้น' };
export const ROOM_TYPES_OF_PROPERTY = ['โรงแรม', 'รีสอร์ท', 'โฮมสเตย์', 'วิลล่า', 'ห้องพักรายวัน'];

// สิทธิ์ของ Operator — [key, คำอธิบาย, กลุ่ม]
export const PERMS = [
  ['dashboard', 'ดูหน้าภาพรวม (เช็คอิน/เช็คเอาท์วันนี้)', 'ดูข้อมูล'],
  ['revenue', 'ดูรายได้และยอดเงินสรุป', 'ดูข้อมูล'],
  ['bookings_view', 'ดูรายการการจองและรายละเอียด', 'ดูข้อมูล'],
  ['calendar_view', 'ดูปฏิทินห้องว่าง', 'ดูข้อมูล'],
  ['guests', 'ดูข้อมูลแขก', 'ดูข้อมูล'],
  ['bookings_manage', 'สร้างการจอง/Walk-in, ยืนยันสลิป, จัดห้อง, เช็คอิน/เช็คเอาท์, กรอกบัตร', 'งานหน้าเคาน์เตอร์'],
  ['payments', 'บันทึกรับชำระเงิน', 'งานหน้าเคาน์เตอร์'],
  ['deposit', 'รับ / คืน / ไม่คืนเงินประกัน', 'งานหน้าเคาน์เตอร์'],
  ['docs', 'ออกและส่งใบเสร็จ / ใบกำกับภาษี', 'งานหน้าเคาน์เตอร์'],
  ['bookings_cancel', 'ยกเลิกการจอง', 'สิทธิ์พิเศษ'],
  ['calendar_block', 'เปิด/ปิดขายห้องรายวัน', 'สิทธิ์พิเศษ'],
  ['guests_export', 'ส่งออก CSV (ข้อมูลการจอง/แขก)', 'สิทธิ์พิเศษ'],
];
const allOn = () => Object.fromEntries(PERMS.map((p) => [p[0], true]));
export const ROLE_PRESETS = {
  counter: { name: 'พนักงานหน้าเคาน์เตอร์', perms: { dashboard: true, bookings_view: true, calendar_view: true, guests: true, bookings_manage: true, payments: true, deposit: true, docs: true } },
  manager: { name: 'หัวหน้ากะ / ผู้จัดการ', perms: allOn() },
  view: { name: 'แม่บ้าน / ดูอย่างเดียว', perms: { dashboard: true, bookings_view: true, calendar_view: true } },
};

// สิทธิ์: Super Admin และ Owner ทำได้ทุกอย่าง · 'admin' = เฉพาะ Owner
export function can(user, perm) {
  if (!user) return false;
  if (user.role === 'super' || user.role === 'owner') return true;
  if (perm === 'admin') return false;
  return !!(user.perms || {})[perm];
}
