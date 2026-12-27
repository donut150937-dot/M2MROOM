// ป้ายสถานะ / สิทธิ์ผู้ใช้ — ใช้ร่วมกันทั้ง API
export const BK = {
  pending_payment: 'รอชำระเงิน', paid_review: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว',
  checked_in: 'เข้าพักอยู่', checked_out: 'เช็คเอาท์แล้ว', cancelled: 'ยกเลิก',
};
export const PM = { cash: 'เงินสด', transfer: 'โอนเงิน', card: 'บัตรเครดิต/เดบิต', promptpay: 'พร้อมเพย์' };
export const KD = { none: 'ยังไม่เก็บ', held: 'ถือเงินประกันไว้', refunded: 'คืนแล้ว', forfeited: 'ไม่คืน (ยึดเงินประกัน)', waived: 'ยกเว้น' };
export const ROOM_TYPES_OF_PROPERTY = ['โรงแรม', 'รีสอร์ท', 'โฮมสเตย์', 'วิลล่า', 'ห้องพักรายวัน'];

// สิทธิ์ของ Operator — [key, คำอธิบาย, กลุ่ม]
// นอกจากนี้มี perms.admin = สิทธิ์เต็ม ทำได้ทุกอย่างเท่าเจ้าของ (เจ้าของเท่านั้นที่ให้/ถอนได้)
export const PERMS = [
  ['dashboard', 'ดูหน้าภาพรวม (เช็คอิน/เช็คเอาท์วันนี้)', 'ดูข้อมูล'],
  ['revenue', 'ดูรายได้และสรุปเงินรายวัน (ย้อนหลังได้)', 'ดูข้อมูล'],
  ['bookings_view', 'ดูรายการการจองและรายละเอียด', 'ดูข้อมูล'],
  ['calendar_view', 'ดูปฏิทินห้องว่าง', 'ดูข้อมูล'],
  ['guests', 'ดูข้อมูลแขก', 'ดูข้อมูล'],
  ['bookings_manage', 'สร้างการจอง/Walk-in, ยืนยันสลิป, จัดห้อง, เช็คอิน/เช็คเอาท์, กรอกบัตร', 'งานหน้าเคาน์เตอร์'],
  ['payments', 'บันทึกรับชำระเงิน · ดูสรุปเงินของวันนี้', 'งานหน้าเคาน์เตอร์'],
  ['deposit', 'รับ / คืน / ไม่คืนเงินประกัน', 'งานหน้าเคาน์เตอร์'],
  ['docs', 'ออกและส่งใบเสร็จ / ใบกำกับภาษี', 'งานหน้าเคาน์เตอร์'],
  ['leases', 'ห้องรายเดือน: ดูสัญญา จดมิเตอร์ ออกบิล', 'งานหน้าเคาน์เตอร์'],
  ['bookings_cancel', 'ยกเลิกการจอง', 'สิทธิ์พิเศษ'],
  ['calendar_block', 'เปิด/ปิดขายห้องรายวัน', 'สิทธิ์พิเศษ'],
  ['guests_export', 'ส่งออก CSV (ข้อมูลการจอง/แขก)', 'สิทธิ์พิเศษ'],
];
const allOn = () => Object.fromEntries(PERMS.map((p) => [p[0], true]));
export const FULL_PERMS = { ...allOn(), admin: true };
export const isFull = (u) => u?.role === 'operator' && !!u.perms?.admin;
export const ROLE_PRESETS = {
  counter: { name: 'พนักงานหน้าเคาน์เตอร์', perms: { dashboard: true, bookings_view: true, calendar_view: true, guests: true, bookings_manage: true, payments: true, deposit: true, docs: true } },
  manager: { name: 'หัวหน้ากะ', perms: allOn() },
  view: { name: 'แม่บ้าน / ดูอย่างเดียว', perms: { dashboard: true, bookings_view: true, calendar_view: true } },
};

// สิทธิ์: Super Admin, Owner และผู้ใช้สิทธิ์เต็ม (perms.admin) ทำได้ทุกอย่าง · 'admin' = งานที่สิทธิ์รายข้อให้ไม่ได้ (ห้องและราคา ตั้งค่า ผู้ใช้ ฯลฯ)
export function can(user, perm) {
  if (!user) return false;
  if (user.role === 'super' || user.role === 'owner') return true;
  return !!user.perms?.admin || !!user.perms?.[perm];
}
