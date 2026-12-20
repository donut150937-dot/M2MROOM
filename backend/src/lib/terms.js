// เงื่อนไขการจอง: ข้อยกเลิกฟรี (ตามตั้งค่า) + เงื่อนไขที่ที่พักพิมพ์เอง → รายการข้อ ๆ (หน้าเว็บใช้ตรรกะเดียวกันใน utils/format.js)
const MARK = /^\s*([-•*▪●]|\d{1,2}[.)])\s*/;
export function termsList(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const parts = raw.includes('\n') ? raw.split('\n') : raw.split(/\s+[-•]\s+/);
  const out = [];
  for (const p of parts) {
    const bullet = MARK.test(p);
    const t = p.replace(MARK, '').trim();
    if (!t) continue;
    if (!bullet && (/^เงื่อนไข(เพิ่มเติม|การจอง|การเข้าพัก)?\s*:?$/.test(t) || /[:：]$/.test(t))) continue; // หัวข้อ ไม่ใช่ข้อเงื่อนไข
    out.push(t);
  }
  return out;
}
export const cancelText = (s) => (s.cancelDays > 0 ? `ยกเลิกฟรีก่อนเข้าพัก ${s.cancelDays} วัน` : 'ไม่สามารถยกเลิก/คืนเงินได้');
export const bookingTerms = (s) => [cancelText(s), ...termsList(s.terms)];
// ลิงก์แผนที่ของที่พัก (Google Maps ฯลฯ) — ต้องเป็น http(s)
export const mapLink = (s) => (/^https?:\/\/\S+$/i.test(s.mapUrl || '') ? s.mapUrl : '');
