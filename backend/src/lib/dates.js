// วันที่ทั้งหมดในระบบใช้รูปแบบ "YYYY-MM-DD" (ตามเวลาท้องถิ่นของเซิร์ฟเวอร์ = Asia/Bangkok)
export const DAY = 86400000;
const z = (n) => String(n).padStart(2, '0');

export function iso(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
export function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function today() { return iso(new Date()); }
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
export function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / DAY); }
export function nightsList(ci, co) { const a = []; for (let d = ci; d < co; d = addDays(d, 1)) a.push(d); return a; }
export function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime()); }
export function isMonth(s) { return typeof s === 'string' && /^\d{4}-\d{2}$/.test(s); }
export function monthShift(m, n) { const [y, mm] = m.split('-').map(Number); return iso(new Date(y, mm - 1 + n, 1)).slice(0, 7); }
export function hhmm(date) { const d = new Date(date); return z(d.getHours()) + ':' + z(d.getMinutes()); }

// เวลาปัจจุบันสำหรับกติกาจองข้ามคืน · ทดสอบในเครื่องตั้ง FAKE_NOW=2026-12-13T01:30 ได้ (ไม่มีผลบน production)
export function now() {
  const f = process.env.NODE_ENV !== 'production' && process.env.FAKE_NOW;
  return f ? new Date(f) : new Date();
}
// จองข้ามคืน: หลังเที่ยงคืนถึงเวลาปิดรับ (lateUntil เช่น "03:00", '' = ไม่รับ) ยังจองคืนของเมื่อวานได้
// คืน { date: วันเช็คอินที่ยังจองได้, until } ถ้าอยู่ในช่วงนั้น · ไม่อยู่ = null
export function lateWindow(lateUntil, at = now()) {
  if (!/^0\d:\d\d$/.test(lateUntil || '') || hhmm(at) >= lateUntil) return null;
  return { date: addDays(iso(at), -1), until: lateUntil };
}
// วันเช็คอินแรกสุดที่ลูกค้าจองได้ตอนนี้
export function bookDay(lateUntil, at = now()) { return lateWindow(lateUntil, at)?.date || iso(at); }

const TM = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export function th(s) { if (!s) return '-'; const d = parse(s); return d.getDate() + ' ' + TM[d.getMonth()] + ' ' + (d.getFullYear() + 543); }
export function money(n) { const v = Math.round(Number(n) || 0); return (v < 0 ? '-฿' : '฿') + Math.abs(v).toLocaleString('th-TH'); }
// ยอดที่อาจมีเศษสตางค์ (เช่น รวม VAT) · เต็มบาทไม่แสดงทศนิยม
export function money2(n) { const v = Math.round((Number(n) || 0) * 100) / 100; return (v < 0 ? '-฿' : '฿') + Math.abs(v).toLocaleString('th-TH', Number.isInteger(v) ? {} : { minimumFractionDigits: 2 }); }
