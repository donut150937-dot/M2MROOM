// รูปแบบวันที่/เงิน และป้ายสถานะ (ใช้แสดงผลอย่างเดียว — การคำนวณจริงอยู่ที่ backend)
const z = (n) => String(n).padStart(2, '0');
export const TM = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

export function iso(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
export function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function todayIso() { return iso(new Date()); }
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
export function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
export function monthShift(m, n) { const [y, mm] = m.split('-').map(Number); return iso(new Date(y, mm - 1 + n, 1)).slice(0, 7); }
export function th(s) { if (!s) return '-'; const d = parse(s); return d.getDate() + ' ' + TM[d.getMonth()] + ' ' + (d.getFullYear() + 543); }
export function thShort(s) { const d = parse(s); return d.getDate() + ' ' + TM[d.getMonth()]; }
export function thMonth(m) { const [y, mm] = m.split('-').map(Number); return TM[mm - 1] + ' ' + (y + 543); }
export function hhmm(v) { const d = new Date(v); return z(d.getHours()) + ':' + z(d.getMinutes()); }
export function money(n) { const v = Math.round(Number(n) || 0); return (v < 0 ? '-฿' : '฿') + Math.abs(v).toLocaleString('th-TH'); }
// ยอดที่อาจมีเศษสตางค์ (เช่น รวม VAT) · เต็มบาทไม่แสดงทศนิยม
export function money2(n) { const v = Math.round((Number(n) || 0) * 100) / 100; return (v < 0 ? '-฿' : '฿') + Math.abs(v).toLocaleString('th-TH', Number.isInteger(v) ? {} : { minimumFractionDigits: 2 }); }

export const BK = { pending_payment: 'รอชำระเงิน', paid_review: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว', checked_in: 'เข้าพักอยู่', checked_out: 'เช็คเอาท์แล้ว', cancelled: 'ยกเลิก' };
export const PY = { pending: 'รอตรวจ', approved: 'อนุมัติแล้ว', rejected: 'ปฏิเสธ' };
export const PM = { cash: 'เงินสด', transfer: 'โอนเงิน', card: 'บัตรเครดิต/เดบิต', promptpay: 'พร้อมเพย์' };
// วิธีชำระของรายการรับเงิน · จ่ายผ่าน OTA (Agoda ฯลฯ) = เงินไม่ได้ผ่านเคาน์เตอร์
export const payWay = (p) => (p.kind === 'deposit' ? (p.amount < 0 ? 'ยอดคืน รวมคืนกับเงินประกัน' : 'หักจากเงินประกัน') : p.via ? `ชำระผ่าน ${p.via}` : `${p.kind === 'online' ? 'ชำระออนไลน์' : 'ชำระที่เคาน์เตอร์'} (${PM[p.method] || p.method})`);
export const srcTxt = (b) => b.ota?.channel || b.via || (b.source === 'staff' ? 'เคาน์เตอร์' : 'เว็บ');
export const KD = { none: 'ยังไม่เก็บ', held: 'ถือเงินประกันไว้', refunded: 'คืนแล้ว', forfeited: 'ไม่คืน (ยึดเงินประกัน)', waived: 'ยกเว้น' };
export const PROPERTY_TYPES = ['โรงแรม', 'รีสอร์ท', 'โฮมสเตย์', 'วิลล่า', 'ห้องพักรายวัน'];
// แพ็กเกจ: ไซซ์-ระยะเวลา เช่น s-m6 → "S 6 เดือน" · แบบเดิม m1/m6/y1 ใช้ชื่อจาก plans (ถ้ามี)
const PERIOD = { m1: 'รายเดือน', m6: '6 เดือน', y1: '1 ปี' };
export const planName = (id, plans = []) => {
  if (id === 'trial') return 'ทดลองใช้ฟรี';
  const [s, p] = String(id).split('-');
  return plans.find((x) => x.id === id)?.name || (PERIOD[p] ? `${s.toUpperCase()} ${PERIOD[p]}` : PERIOD[id] || id);
};
// ยอดค้างจ่าย: ค่าห้อง + เงินประกันที่ยังไม่เก็บ (b.dueAll / b.kdDue จาก API)
export const dueBreak = (b) => (b.kdDue > 0 ? `ค่าห้อง ${money(b.due)} + ${b.keyDep?.label || 'เงินประกัน'} ${money(b.kdDue)}` : '');
export const discText = (z) => (z ? (z.type === 'pct' ? `${z.value}%` : `${money(z.value)}/ห้อง/คืน`) : '');
export const floorTxt = (f) => (/^\d+$/.test(f) ? 'ชั้น ' + f : f);
export const kdBreak = (items, n) => (items || []).map((i) => `${i.label} ${money(i.unit)}${i.per === 'booking' ? '/การจอง' : n > 1 ? ` × ${n} ห้อง` : '/ห้อง'}`).join(' + ');
// จำนวนห้องที่ใช้คิดเงินประกันของการจองนี้ (เอาห้องออกหลังรับเงินประกันแล้ว = ยังถือไว้ตามจำนวนเดิม)
export const kdRooms = (kd, n) => { const i = (kd?.items || []).find((x) => x.per !== 'booking' && x.unit > 0 && x.amount > 0); return i ? Math.round(i.amount / i.unit) : n; };
export const maskEmail = (e) => { if (!e) return ''; const [u, d] = e.split('@'); return u.slice(0, 2) + '***@' + (d || ''); };

// ---------- เอกสาร ----------
export const fmt2 = (n) => Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// แยกภาษีมูลค่าเพิ่ม 7% จากยอดที่รวมภาษีแล้ว
export function vatSplit(total) { const base = Math.round((total * 10000) / 107) / 100; return { base, vat: Math.round((total - base) * 100) / 100 }; }
// จำนวนเงินเป็นตัวอักษรไทย เช่น 1,250.50 → หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์
export function bahtText(num) {
  const D = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'], P = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  const rd = (x) => {
    if (!x) return '';
    if (x >= 1e6) return rd(Math.floor(x / 1e6)) + 'ล้าน' + rd(x % 1e6);
    const str = String(x), L = str.length; let s = '';
    for (let i = 0; i < L; i++) {
      const d = +str[i], pos = L - i - 1;
      if (!d) continue;
      if (pos === 0 && d === 1 && L > 1) s += 'เอ็ด';
      else if (pos === 1 && d === 2) s += 'ยี่';
      else if (!(pos === 1 && d === 1)) s += D[d];
      s += P[pos];
    }
    return s;
  };
  const n = Math.round(num * 100), baht = Math.floor(n / 100), sat = n % 100;
  return (baht ? rd(baht) + 'บาท' : 'ศูนย์บาท') + (sat ? rd(sat) + 'สตางค์' : 'ถ้วน');
}

// ตรวจเลขบัตรประชาชนไทย (ใช้เตือนก่อนส่ง — backend ตรวจซ้ำอีกครั้ง)
export function thaiIdOk(v) {
  const d = String(v).replace(/\D/g, ''); if (d.length !== 13) return false;
  let s = 0; for (let i = 0; i < 12; i++) s += (+d[i]) * (13 - i);
  return (11 - (s % 11)) % 10 === +d[12];
}

// เงื่อนไขการจองที่ที่พักพิมพ์เอง → รายการข้อ ๆ
// แยกตามบรรทัด (หรือ " - " ถ้าพิมพ์ต่อกันบรรทัดเดียว) · ตัดเครื่องหมายนำหน้า (- • * 1. 1)) · ตัดหัวข้อลอย ๆ เช่น "เงื่อนไขเพิ่มเติม"
export function termsList(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const parts = raw.includes('\n') ? raw.split('\n') : raw.split(/\s+[-•]\s+/);
  const out = [];
  for (const p of parts) {
    const bullet = /^\s*([-•*▪●]|\d{1,2}[.)])\s*/.test(p);
    const t = p.replace(/^\s*([-•*▪●]|\d{1,2}[.)])\s*/, '').trim();
    if (!t) continue;
    if (!bullet && (/^เงื่อนไข(เพิ่มเติม|การจอง|การเข้าพัก)?\s*:?$/.test(t) || /[:：]$/.test(t))) continue; // หัวข้อ ไม่ใช่ข้อเงื่อนไข
    out.push(t);
  }
  return out;
}
