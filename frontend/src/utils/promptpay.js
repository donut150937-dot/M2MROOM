// สร้างข้อความ QR พร้อมเพย์ตามมาตรฐาน EMVCo (Thai QR Payment) — สแกนจ่ายได้จริงทุกแอปธนาคาร
// รองรับ: เบอร์มือถือ 10 หลัก, เลขบัตรประชาชน/เลขผู้เสียภาษี 13 หลัก, e-Wallet 15 หลัก
const f = (id, value) => id + String(value.length).padStart(2, '0') + value;

function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function promptpayTarget(id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) return f('01', ('66' + d.slice(1)).padStart(13, '0')); // เบอร์มือถือ
  if (d.length === 13) return f('02', d); // บัตรประชาชน / นิติบุคคล
  if (d.length === 15) return f('03', d); // e-Wallet
  return null;
}

/** คืนข้อความสำหรับสร้าง QR หรือ null ถ้ารูปแบบพร้อมเพย์ไม่ถูกต้อง */
export function promptpayPayload(id, amount) {
  const target = promptpayTarget(id);
  if (!target) return null;
  const amt = Number(amount) > 0 ? Number(amount).toFixed(2) : '';
  const body = f('00', '01') + f('01', amt ? '12' : '11') + f('29', f('00', 'A000000677010111') + target)
    + f('53', '764') + (amt ? f('54', amt) : '') + f('58', 'TH') + '6304';
  return body + crc16(body);
}
