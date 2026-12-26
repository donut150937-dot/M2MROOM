// ค่าเริ่มต้นของการตั้งค่าที่พัก (โครงสร้างเดียวกับต้นแบบ index.11)
export const COLORS = [
  ['#0F6B63', 'เขียวน้ำทะเล'], ['#1D4E89', 'น้ำเงิน'], ['#7A4B2A', 'น้ำตาล'],
  ['#9B2C1F', 'แดงอิฐ'], ['#5B3A8C', 'ม่วง'], ['#2F3A3C', 'เทาเข้ม'],
];

export function defaultSettings() {
  return {
    color: '#0F6B63', welcome: 'จองตรงกับเรา ได้ราคาดีที่สุด', address: '', phone: '',
    mapUrl: '', // ลิงก์แผนที่ของที่พัก (เช่น Google Maps) ส่งให้ลูกค้ากดดูได้
    checkin: '14:00', checkout: '12:00',
    promptpay: '', bank: '', bankAcc: '', accName: '',
    // ช่องทางรับเงินที่เปิดใช้ (null = อัตโนมัติ: เปิดถ้ากรอกข้อมูลไว้) · bankQr = รูป QR ของบัญชีธนาคาร (ไม่บังคับ)
    payPromptpay: null, payBank: null, bankQr: null,
    depositPct: 100, cancelDays: 3, minNights: 1, maxAdvance: 365, terms: '', holdMinutes: 30,
    // จองข้ามคืน: หลังเที่ยงคืนยังจองคืนของเมื่อวานได้ถึงเวลานี้ ('' = ไม่รับ · ที่พักสมัครใหม่ตั้ง 03:00 ให้)
    lateUntil: '',
    // ข้อมูลบัตรผู้เข้าพักตอนเช็คอิน: required = ต้องกรอกเลขบัตร · optional = กรอกหรือไม่ก็ได้ · off = ไม่เก็บ (ไม่มีช่องเลขบัตรและรูปบัตร)
    guestId: 'required',
    keyDeposit: { enabled: true, mode: 'checkin', items: [{ id: 'kd1', label: 'ค่าประกันกุญแจ', amount: 200, per: 'room', enabled: true }] },
    extras: [], // เมนูรายการเสริม (ดู services/extras.js)
    i18n: {}, // คำแปลของข้อความที่ที่พักพิมพ์เอง { en, zh } (ดู lib/i18n.js) · ว่าง = แสดงภาษาไทย
    logo: null, // { id } รูปในตาราง Photo
    // อีเมลผู้ส่งของที่พัก: platform = ใช้ระบบของแพลตฟอร์ม · smtp = ส่งจากอีเมลของที่พักเอง (เช่น Gmail + App Password)
    mail: { mode: 'platform', host: 'smtp.gmail.com', port: 465, user: '', pass: '' },
    invoice: { vat: false, legalName: '', taxId: '', branch: 'สำนักงานใหญ่', address: '', prefixRc: 'RC', prefixInv: 'INV', seq: {}, logo: null /* ตราบนใบเสร็จ (ถ้าไม่มีใช้โลโก้ที่พัก) */ },
    notify: {
      email: true, line: false, lineOA: '', lineConnected: false, reminderDays: 1,
      events: { created: true, slip: true, confirmed: true, cancelled: true, reminder: true },
      // LINE จริง (Messaging API + LINE Login ของที่พัก) — รหัสลับไม่ถูกส่งออกไปหน้าเว็บ
      lineMsgChannelId: '', lineMsgSecret: '', lineLoginChannelId: '', lineLoginSecret: '',
      lineChannelToken: '', // แบบเดิม (long-lived token) — ยังรองรับถ้าเคยตั้งไว้
    },
  };
}

// รวมค่า (deep merge แบบง่าย) — ใช้ตอนอ่าน settings เพื่อให้ฟิลด์ใหม่มีค่าเริ่มต้นเสมอ
export function mergeDeep(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over === undefined ? base : over;
  if (typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = mergeDeep(base[k], over[k]);
  return out;
}

// ช่องทางรับเงินที่แสดงให้ลูกค้า: เฉพาะที่เปิดใช้และกรอกข้อมูลครบ
export function payOf(s) {
  const pp = (s.payPromptpay ?? !!s.promptpay) && s.promptpay ? s.promptpay : '';
  const bk = !!((s.payBank ?? !!s.bankAcc) && s.bankAcc);
  return { promptpay: pp, bank: bk ? s.bank : '', bankAcc: bk ? s.bankAcc : '', accName: s.accName, bankQr: bk && s.bankQr?.id ? { id: s.bankQr.id } : null };
}

export const GUEST_ID_MODES = ['required', 'optional', 'off'];
export const LATE_OPTIONS = ['', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00'];

export function settingsOf(tenant) { return mergeDeep(defaultSettings(), tenant.settings || {}); }
