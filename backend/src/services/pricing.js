// แพ็กเกจของแพลตฟอร์ม: ไซซ์ S / M / L × ระยะเวลา (รายเดือน / 6 เดือน / 1 ปี)
// เก็บใน PlatformConfig.pricing · ยังไม่เคยตั้ง (null) = ใช้ค่าเริ่มต้นด้านล่าง
// รหัสแพ็กเกจ = "ไซซ์-ระยะเวลา" เช่น s-m1, m-m6, l-y1 · รหัสเดิม (m1, m6, y1) อยู่ในตาราง Plan ใช้แสดงประวัติเท่านั้น
import { bad, str } from '../lib/http.js';

export const PERIODS = [
  { id: 'm1', name: 'รายเดือน', months: 1, days: 30 },
  { id: 'm6', name: '6 เดือน', months: 6, days: 180 },
  { id: 'y1', name: '1 ปี', months: 12, days: 365 },
];

export const DEFAULT_PRICING = {
  // price = บาทต่อเดือน · null = ยังไม่ประกาศราคา (แสดงบนเว็บ แต่ยังชำระไม่ได้)
  sizes: [
    { id: 's', name: 'S', price: 2490, bookings: 300, rooms: '10–15' },
    { id: 'm', name: 'M', price: null, bookings: 600, rooms: '15–30' },
    { id: 'l', name: 'L', price: null, bookings: 900, rooms: '30–60' },
  ],
  discounts: { m6: 10, y1: 15 }, // ส่วนลด %
  vat: 7, // VAT % บวกเพิ่มจากราคาแพ็กเกจตอนชำระ · 0 = ไม่คิด
  phone: '063 187 9000', // เบอร์ติดต่อบนหน้าแรก · ว่าง = ไม่แสดงปุ่มโทร
  showPeriods: false, // แสดงราคา 6 เดือน / 1 ปี บนหน้าแรกหรือไม่
  features: [
    'เว็บจองห้องพักของที่พักเอง พร้อมลิงก์เฉพาะ ไม่เสียค่าคอมมิชชั่น',
    'ปฏิทินห้องว่าง ตั้งราคาและเปิด/ปิดขายรายวัน',
    'รับชำระผ่านพร้อมเพย์ / โอน ลูกค้าแนบสลิปได้เอง',
    'แจ้งเตือนการจองถึงลูกค้าทาง LINE และอีเมล',
    'เช็คอิน / เช็คเอาท์ จัดห้อง เลื่อนวัน เพิ่มคืน',
    'บันทึกการจองหน้าเคาน์เตอร์ (Walk-in)',
    'รับและคืนเงินประกัน',
    'ออกใบเสร็จ / ใบกำกับภาษี',
    'เก็บข้อมูลแขกและส่งออก CSV',
    'สรุปรายได้รายวัน รายเดือน รายปี',
    'เพิ่มผู้ใช้พนักงานและกำหนดสิทธิ์',
  ],
};

export function pricingOf(cfg) {
  const p = cfg?.pricing || {};
  return {
    ...DEFAULT_PRICING, ...p,
    sizes: DEFAULT_PRICING.sizes.map((d) => ({ ...d, ...(p.sizes || []).find((s) => s.id === d.id), id: d.id, name: d.name })),
    discounts: { ...DEFAULT_PRICING.discounts, ...p.discounts },
  };
}

// price = ก่อน VAT (บาทเต็ม) · vat, total = ปัดเป็นสตางค์
const withVat = (price, pct) => { const vat = Math.round(price * pct) / 100; return { price, vat, total: Math.round((price + vat) * 100) / 100 }; };

// ราคารวมของแต่ละระยะเวลา (หลังหักส่วนลด ปัดเป็นบาท)
export function periodPrices(pricing, size) {
  if (!size.price) return [];
  return PERIODS.map((p) => {
    const disc = pricing.discounts[p.id] || 0, full = size.price * p.months;
    return { id: `${size.id}-${p.id}`, size: size.id, period: p.id, name: `${size.name} ${p.name}`, periodName: p.name, months: p.months, days: p.days, disc, full, ...withVat(Math.round((full * (100 - disc)) / 100), pricing.vat) };
  });
}
export const allPlans = (pricing) => pricing.sizes.flatMap((s) => periodPrices(pricing, s));

// ชื่อ + จำนวนวันของรหัสแพ็กเกจ (ไม่ขึ้นกับราคาปัจจุบัน) · ไม่ใช่รหัสแบบใหม่ → null
export function planInfo(id) {
  const [sid, pid] = String(id).split('-');
  const s = DEFAULT_PRICING.sizes.find((x) => x.id === sid), p = PERIODS.find((x) => x.id === pid);
  return s && p ? { id, name: `${s.name} ${p.name}`, days: p.days } : null;
}

// หน้าแรก: ส่งราคารายระยะเวลาเฉพาะเมื่อเปิดให้แสดง
export function publicPricing(pricing) {
  return {
    sizes: pricing.sizes.map((s) => ({ ...s, periods: pricing.showPeriods ? periodPrices(pricing, s).filter((p) => p.months > 1) : [] })),
    features: pricing.features,
    vat: pricing.vat,
    phone: pricing.phone,
  };
}

function parsePhone(v) {
  const s = str(v, 20);
  if (s && (!/^\+?[\d\s-]+$/.test(s) || s.replace(/\D/g, '').length < 9)) throw bad('เบอร์โทรหน้าแรกไม่ถูกต้อง');
  return s;
}

// ตรวจค่าที่ Super Admin ส่งมา
export function parsePricing(b) {
  const num = (v, label, min, max) => { const n = Number(v); if (v === '' || v == null || !Number.isInteger(n) || n < min || n > max) throw bad(`${label} ต้องเป็นตัวเลข ${min.toLocaleString()}–${max.toLocaleString()}`); return n; };
  return {
    sizes: DEFAULT_PRICING.sizes.map((d) => {
      const s = (Array.isArray(b?.sizes) ? b.sizes : []).find((x) => x?.id === d.id);
      if (!s) throw bad('ข้อมูลแพ็กเกจไม่ครบ');
      const rooms = str(s.rooms, 30);
      if (!rooms) throw bad(`ไซซ์ ${d.name}: กรุณาใส่จำนวนห้องที่เหมาะสม`);
      return {
        id: d.id, name: d.name, rooms,
        price: s.price === '' || s.price == null ? null : num(s.price, `ไซซ์ ${d.name}: ราคาต่อเดือน`, 1, 1000000),
        bookings: num(s.bookings, `ไซซ์ ${d.name}: จำนวนการจองต่อเดือน`, 1, 1000000),
      };
    }),
    discounts: { m6: num(b?.discounts?.m6, 'ส่วนลด 6 เดือน', 0, 90), y1: num(b?.discounts?.y1, 'ส่วนลด 1 ปี', 0, 90) },
    vat: num(b?.vat, 'VAT', 0, 30),
    phone: parsePhone(b?.phone),
    showPeriods: !!b?.showPeriods,
    features: (Array.isArray(b?.features) ? b.features : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 40),
  };
}
