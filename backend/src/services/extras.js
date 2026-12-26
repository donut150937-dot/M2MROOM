// รายการเสริม (เช่น ชุดที่นอนปิคนิค เตียงเสริม): เมนูอยู่ที่ settings.extras · ที่ลูกค้าเลือก/Admin เพิ่ม อยู่ที่ Booking.extras
// เมนู:      { id, name, desc, price, per: 'stay' | 'night', max, show, active }
//            active = เปิดใช้ (ปิดเมื่อของหมด) · show = ลูกค้าเห็นและเลือกเองได้ตอนจอง (ไม่ติ๊ก = ต้องแจ้งที่พัก ให้ Admin เพิ่มให้)
// ในการจอง: { id, key, name, price, per, qty, amount, room, at, by } · เก็บชื่อและราคา ณ ตอนที่เพิ่ม (แก้เมนูภายหลังไม่กระทบ)
//            room = id ของรายการห้อง (ใช้ตอนแยกบิล) · null = ทั้งการจอง (อยู่ในบิลของห้องแรก)
import { bad, int, str } from '../lib/http.js';
import { today, money } from '../lib/dates.js';
import { uid } from '../lib/ids.js';

const MAX_PRICE = 1000000, MAX_QTY = 99;
const perOf = (v) => (v === 'night' ? 'night' : 'stay');
const priceOf = (v) => Math.min(MAX_PRICE, Math.max(0, Math.round(Number(v) || 0)));

// คิดยอดของแต่ละรายการตามจำนวนคืน (ต่อคืน = ราคา × จำนวน × คืน)
export const extrasAt = (list, nights) => (list || []).map((x) => ({ ...x, amount: x.price * x.qty * (x.per === 'night' ? nights : 1) }));
export const extrasSum = (list) => (list || []).reduce((a, x) => a + x.amount, 0);
// รายการนี้อยู่ในบิลของห้องไหน
export const extraRoom = (b, x) => (x.room && b.items.some((i) => i.id === x.room) ? x.room : b.items[0]?.id);
export const extrasTxt = (list) => (list || []).map((x) => `${x.name}${x.qty > 1 ? ` × ${x.qty}` : ''} ${money(x.amount)}`).join(', ');

// ---------- เมนู (หน้าตั้งค่า) ----------
export function cleanCatalog(list) {
  if (!Array.isArray(list)) throw bad('รายการเสริมไม่ถูกต้อง');
  const seen = new Set();
  return list.slice(0, 50).map((x) => {
    const name = str(x?.name, 80);
    if (!name) throw bad('กรอกชื่อรายการเสริมให้ครบทุกรายการ');
    let id = str(x.id, 30);
    if (!id || seen.has(id)) id = uid('e');
    seen.add(id);
    return { id, name, desc: str(x.desc, 80), price: priceOf(x.price), per: perOf(x.per), max: Math.min(MAX_QTY, Math.max(1, int(x.max, 1))), show: !!x.show, active: x.active !== false };
  });
}

// ---------- ลูกค้าเลือกเองตอนจอง ----------
export const guestOffer = (s) => (s.extras || []).filter((x) => x.active && x.show);
// want = [{ id, qty }] ที่ลูกค้าติ๊ก · keep = ที่เลือกไว้แล้วในการล็อกห้องรอบนี้ (ราคาเดิม แม้ที่พักเพิ่งปิด/แก้ราคา เพราะลูกค้าอาจโอนเงินแล้ว)
// คืน { picks, gone } · gone = ชื่อรายการที่เลือกไม่ได้แล้ว
export function guestPicks(s, want, keep = []) {
  const offer = guestOffer(s), picks = [], gone = [];
  for (const w of (Array.isArray(want) ? want : []).slice(0, 50)) {
    const key = String(w?.id || ''), qty = int(w?.qty);
    if (qty <= 0 || picks.some((p) => p.key === key)) continue;
    const old = keep.find((p) => p.key === key), c = offer.find((x) => x.id === key);
    if (!c && !(old && qty <= old.qty)) {
      gone.push(old?.name || (s.extras || []).find((x) => x.id === key)?.name || 'รายการเสริม');
      if (old) picks.push(old);
      continue;
    }
    picks.push({ ...(old || { key, name: c.name, desc: c.desc, price: c.price, per: c.per }), qty: c ? Math.min(qty, c.max) : qty });
  }
  return { picks, gone };
}
// รายการที่แสดงให้ลูกค้าติ๊ก = ที่เปิดอยู่ + ที่เลือกไว้แล้ว (แม้เพิ่งถูกปิด)
export function guestMenu(s, picks) {
  const offer = guestOffer(s), row = (x, id, max) => { const p = picks.find((y) => y.key === id); return { id, name: x.name, desc: x.desc || '', price: p ? p.price : x.price, per: p ? p.per : x.per, max, qty: p?.qty || 0 }; };
  return [...offer.map((x) => row(x, x.id, x.max)), ...picks.filter((p) => !offer.some((x) => x.id === p.key)).map((p) => row(p, p.key, p.qty))];
}
const rec = (x, by) => ({ id: uid('x'), key: x.key || '', name: x.name, price: x.price, per: x.per, qty: x.qty, room: x.room || null, at: today(), by });
export const fromPicks = (picks, nights) => extrasAt((picks || []).map((p) => rec(p, 'ลูกค้า')), nights);

// ---------- Admin เพิ่มให้ (จากเมนู หรือพิมพ์เอง) ----------
export function adminExtras(s, list, { nights, items = [], by }) {
  return extrasAt((Array.isArray(list) ? list : []).slice(0, 30).map((x) => {
    const c = x?.key ? (s.extras || []).find((y) => y.id === String(x.key)) : null;
    const name = c?.name || str(x?.name, 80);
    if (!name) throw bad('กรอกชื่อรายการเสริม');
    const n = x.price === undefined || x.price === null || x.price === '' ? c?.price : Number(x.price);
    if (!Number.isFinite(n) || n < 0) throw bad('กรอกราคาของ ' + name);
    const qty = int(x.qty, 1);
    if (qty < 1 || qty > MAX_QTY) throw bad(`จำนวนของ ${name} ต้องเป็น 1–${MAX_QTY}`);
    if (x.room && !items.some((i) => i.id === x.room)) throw bad('ไม่พบห้องที่เลือกในการจองนี้');
    return rec({ key: c?.id, name, price: priceOf(n), per: perOf(x.per ?? c?.per), qty, room: x.room }, by);
  }), nights);
}
