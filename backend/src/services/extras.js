// รายการเสริม (เช่น ชุดที่นอนปิคนิค เตียงเสริม): เมนูอยู่ที่ settings.extras · ที่ลูกค้าเลือก/Admin เพิ่ม อยู่ที่ Booking.extras
// เมนู:      { id, name, desc, price, per: 'stay' | 'night', max, show, active }
//            active = เปิดใช้ (ปิดเมื่อของหมด) · show = ลูกค้าเห็นและเลือกเองได้ตอนจอง (ไม่ติ๊ก = ต้องแจ้งที่พัก ให้ Admin เพิ่มให้)
// ในการจอง: { id, key, name, price, per, qty, amount, room, at, by } · เก็บชื่อและราคา ณ ตอนที่เพิ่ม (แก้เมนูภายหลังไม่กระทบ)
//            room = id ของรายการห้องที่ขอ (ใช้ตอนแยกบิล) · null = รายการเก่าที่ยังไม่ได้ระบุห้อง (อยู่ในบิลของห้องแรก)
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
// no = ฟังก์ชันหาเลขห้องจาก x.room (ส่งเมื่อการจองมีหลายห้อง)
export const extrasTxt = (list, no) => (list || []).map((x) => `${x.name}${x.qty > 1 ? ` × ${x.qty}` : ''}${no && no(x.room) ? ` (ห้อง ${no(x.room)})` : ''} ${money(x.amount)}`).join(', ');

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
// want = [{ id, qty, room }] ที่ลูกค้าเลือก · room = ห้องที่ขอ (id ห้องใน rooms) ไม่ส่ง = ห้องแรก · ห้องที่เอาออกจากการจองแล้ว = เอารายการออกด้วย
// max = จำนวนสูงสุดรวมทุกห้อง · keep = ที่เลือกไว้แล้วในการล็อกห้องรอบนี้ (ราคาเดิม แม้ที่พักเพิ่งปิด/แก้ราคา เพราะลูกค้าอาจโอนเงินแล้ว)
// คืน { picks, gone } · gone = ชื่อรายการที่เลือกไม่ได้แล้ว
export function guestPicks(s, want, keep = [], rooms = []) {
  const offer = guestOffer(s), picks = [], gone = [], sum = (l) => l.reduce((a, x) => a + x.qty, 0);
  const inRooms = (l) => l.map((x) => ({ ...x, room: x.room || rooms[0] })).filter((x) => rooms.includes(x.room));
  const asked = inRooms((Array.isArray(want) ? want : []).slice(0, 200).map((w) => ({ key: String(w?.id || ''), qty: int(w?.qty), room: w?.room ? String(w.room) : '' })).filter((w) => w.qty > 0));
  for (const key of [...new Set(asked.map((w) => w.key))].slice(0, 50)) {
    const mine = rooms.map((room) => ({ room, qty: sum(asked.filter((w) => w.key === key && w.room === room)) })).filter((w) => w.qty > 0);
    const had = keep.filter((p) => p.key === key), c = offer.find((x) => x.id === key);
    if (!c && sum(mine) > sum(had)) {
      gone.push(had[0]?.name || (s.extras || []).find((x) => x.id === key)?.name || 'รายการเสริม');
      picks.push(...inRooms(had));
      continue;
    }
    let left = c ? c.max : sum(had);
    for (const w of mine) {
      const qty = Math.min(w.qty, left);
      if (qty > 0) picks.push({ ...(had[0] || { key, name: c.name, desc: c.desc, price: c.price, per: c.per }), room: w.room, qty });
      left -= qty;
    }
  }
  return { picks, gone };
}
// รายการที่แสดงให้ลูกค้าติ๊ก = ที่เปิดอยู่ + ที่เลือกไว้แล้ว (แม้เพิ่งถูกปิด)
export function guestMenu(s, picks) {
  // rooms = { [id ห้อง]: จำนวน } · qty = รวมทุกห้อง
  const offer = guestOffer(s), of = (id) => picks.filter((y) => y.key === id), sum = (id) => of(id).reduce((a, p) => a + p.qty, 0);
  const row = (x, id, max) => { const p = of(id)[0]; return { id, name: x.name, desc: x.desc || '', price: p ? p.price : x.price, per: p ? p.per : x.per, max, qty: sum(id), rooms: Object.fromEntries(of(id).map((y) => [y.room, y.qty])) }; };
  return [...offer.map((x) => row(x, x.id, x.max)), ...picks.filter((p, k) => !offer.some((x) => x.id === p.key) && picks.findIndex((y) => y.key === p.key) === k).map((p) => row(p, p.key, sum(p.key)))];
}
const rec = (x, by) => ({ id: uid('x'), key: x.key || '', name: x.name, price: x.price, per: x.per, qty: x.qty, room: x.room || null, at: today(), by });
// itemOf = id ห้อง → id ของรายการห้องในการจอง
export const fromPicks = (picks, nights, itemOf) => extrasAt((picks || []).map((p) => rec({ ...p, room: itemOf(p.room) }, 'ลูกค้า')), nights);

// ---------- Admin เพิ่มให้ (จากเมนู หรือพิมพ์เอง) ----------
// การจองหลายห้องต้องระบุ room ว่าห้องไหนขอ (แยกบิลได้ถูกห้อง) · ห้องเดียว = ห้องนั้น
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
    if (!x.room && items.length > 1) throw bad(`เลือกห้องที่ขอ ${name}`);
    return rec({ key: c?.id, name, price: priceOf(n), per: perOf(x.per ?? c?.per), qty, room: x.room || items[0]?.id }, by);
  }), nights);
}
