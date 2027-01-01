// ห้องว่าง ราคา และการล็อกห้อง — ย้ายตรรกะมาจากต้นแบบ index.11
// โหลดข้อมูลของที่พักครั้งเดียวเป็น ctx แล้วคำนวณด้วยฟังก์ชันล้วน (ไม่ยิงฐานข้อมูลซ้ำ)
import { Prisma } from '@prisma/client';
import { addDays, nightsList, parse } from '../lib/dates.js';
import { LIVE_STATUSES, otaMap } from './ota.js';
import { leaseEnd } from './leases.js';

/**
 * โหลดข้อมูลห้องและการจองของที่พัก
 * @param {object} opts.from,to  ช่วงวันที่สนใจ (กรองการจอง/ราคา/ปิดขาย) — ไม่ใส่ = ทั้งหมด
 * @param {object} opts.skipOta  {linkId,uid} ไม่นับรายการ OTA นี้ (ตอนบันทึกรายการนี้เป็นการจอง)
 */
export async function loadCtx(prisma, tenantId, opts = {}) {
  const { from, to } = opts;
  const dateFilter = from && to ? { date: { gte: from, lt: to } } : {};
  const [roomTypes, rooms, bookings, blocks, prices, holds, roomBlocks, otaLinks, leases] = await Promise.all([
    prisma.roomType.findMany({ where: { tenantId }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] }),
    prisma.room.findMany({ where: { tenantId } }),
    prisma.booking.findMany({
      where: {
        tenantId, status: { in: LIVE_STATUSES },
        // การจองที่หมดเวลาชำระแล้ว ไม่ถือว่าจองห้อง แม้งานยกเลิกอัตโนมัติยังไม่ได้ทำงาน
        NOT: { status: 'pending_payment', holdUntil: { lte: new Date() } },
        ...(from && to ? { checkin: { lt: to }, checkout: { gt: from } } : {}),
      },
      include: { items: { orderBy: { sort: 'asc' } } },
      // ใช้แค่วันที่/สถานะ/ห้อง/ชื่อผู้จอง · ไม่ดึงสลิป ประวัติ เอกสาร (หนักมาก และถูกเรียกแทบทุกคำขอ)
      omit: { slip: true, pays: true, docs: true, hist: true, keyDep: true, taxReq: true, notify: true },
    }),
    prisma.block.findMany({ where: { tenantId, ...dateFilter } }),
    prisma.priceOverride.findMany({ where: { tenantId, ...dateFilter } }),
    prisma.hold.findMany({ where: { tenantId, until: { gt: new Date() } } }),
    prisma.roomBlock.findMany({ where: { tenantId, ...dateFilter } }),
    prisma.otaLink.findMany({ where: { tenantId, url: { not: '' } }, select: { id: true, roomId: true, channel: true, events: true, taken: true } }),
    prisma.lease.findMany({ where: { tenantId, status: { in: ['active', 'ended'] } }, select: { id: true, code: true, name: true, roomId: true, start: true, end: true, out: true, status: true } }),
  ]);
  const priceMap = {};
  for (const p of prices) (priceMap[p.typeId] ||= {})[p.date] = p.price;
  return {
    tenantId, roomTypes, rooms, bookings, holds,
    blocks: new Set(blocks.map((b) => b.typeId + '|' + b.date)),
    roomBlocks: new Map(roomBlocks.map((b) => [b.roomId + '|' + b.date, b.note || ''])), // ห้องที่ปิดรายวัน → หมายเหตุ
    ota: await otaMap(prisma, otaLinks, opts.skipOta), // ห้อง|วันที่ ที่ขายผ่าน OTA (ยังไม่ได้บันทึกเป็นการจอง)
    leases: leases.map((l) => ({ ...l, until: leaseEnd(l) })), // สัญญาเช่ารายเดือน · until = วันแรกที่ห้องกลับมาว่าง
    otaRooms: new Set(otaLinks.map((l) => l.roomId)), // ห้องที่ลงขายใน OTA
    prices: priceMap,
    typeById: new Map(roomTypes.map((x) => [x.id, x])),
    roomById: new Map(rooms.map((x) => [x.id, x])),
  };
}

const live = (b) => b.status !== 'cancelled';
export const overlaps = (b, ci, co) => live(b) && b.checkin < co && ci < b.checkout;

export function roomsOf(ctx, typeId, activeOnly) {
  return ctx.rooms.filter((r) => r.typeId === typeId && (!activeOnly || r.active))
    .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
}
export const rc = (ctx, x) => roomsOf(ctx, x.id, true).length;
export const isWeekend = (date) => { const w = parse(date).getDay(); return w === 5 || w === 6; }; // คืนวันศุกร์-เสาร์
export const basePriceOn = (x, date) => (x.weekendPrice && isWeekend(date) ? x.weekendPrice : x.price);
export function priceOn(ctx, x, date) { const o = (ctx.prices[x.id] || {})[date]; return o != null ? o : basePriceOn(x, date); }
export function priceRange(ctx, x, ci, co) { return nightsList(ci, co).reduce((a, d) => a + priceOn(ctx, x, d), 0); }
// ราคาก่อนลด: คืนที่ตั้งราคาพิเศษต่ำกว่าราคาปกติ = ราคาปกติของคืนนั้น · ราคาพิเศษที่สูงกว่า (เทศกาล) ไม่ใช่ส่วนลด
export const fullOn = (ctx, x, date) => Math.max(basePriceOn(x, date), priceOn(ctx, x, date));
export const fullRange = (ctx, x, ci, co) => nightsList(ci, co).reduce((a, d) => a + fullOn(ctx, x, d), 0);
export const isBlocked = (ctx, typeId, date) => ctx.blocks.has(typeId + '|' + date);
// ห้องนี้ถูกปิดรายห้องในคืนนั้นหรือไม่ · หมายเหตุการปิด
// leaseOn = มีผู้เช่ารายเดือน
export const leaseOn = (ctx, roomId, date) => ctx.leases.find((l) => l.roomId === roomId && l.start <= date && date < l.until) || null;
// roomShut = พนักงานปิดเอง · otaOn = ขายผ่าน OTA แล้ว · roomClosed = อย่างใดอย่างหนึ่ง (ห้องนี้ขายไม่ได้)
export const roomShut = (ctx, roomId, date) => ctx.roomBlocks.has(roomId + '|' + date);
export const otaOn = (ctx, roomId, date) => ctx.ota.get(roomId + '|' + date) || null;
export const roomClosed = (ctx, roomId, date) => roomShut(ctx, roomId, date) || ctx.ota.has(roomId + '|' + date) || !!leaseOn(ctx, roomId, date);
export const roomClosedNote = (ctx, roomId, date) => ctx.roomBlocks.get(roomId + '|' + date) || '';
const closedAny = (ctx, roomId, ci, co) => nightsList(ci, co).some((d) => roomClosed(ctx, roomId, d));

// ห้องที่ลูกค้าคนอื่นกำลังล็อกอยู่ (ไม่นับ holdKey ของตัวเอง)
export function heldRoomIds(ctx, ci, co, holdKey) {
  const now = Date.now();
  return ctx.holds.filter((h) => h.key !== holdKey && h.until.getTime() > now && h.ci < co && ci < h.co).flatMap((h) => h.rooms);
}

// ห้องที่ว่างตลอดช่วง (ไม่ถูกจอง ไม่ถูกล็อกโดยคนอื่น และไม่ถูกปิดรายห้องคืนใดคืนหนึ่ง)
export function freeRooms(ctx, typeId, ci, co, exceptBookingId, holdKey) {
  const held = new Set(heldRoomIds(ctx, ci, co, holdKey));
  return roomsOf(ctx, typeId, true).filter((r) => !held.has(r.id) && !closedAny(ctx, r.id, ci, co)
    && !ctx.bookings.some((b) => b.id !== exceptBookingId && overlaps(b, ci, co) && b.items.some((i) => i.roomId === r.id)));
}

// สำหรับหน้าเว็บลูกค้า: ถ้ามีวันใดปิดขาย = ไม่ว่างทั้งหมวด
export function guestFree(ctx, x, ci, co, holdKey) {
  if (nightsList(ci, co).some((d) => isBlocked(ctx, x.id, d))) return [];
  return freeRooms(ctx, x.id, ci, co, null, holdKey);
}

export function bookedOn(ctx, typeId, date, except) {
  return ctx.bookings.filter((b) => b.id !== except && live(b) && b.checkin <= date && date < b.checkout)
    .reduce((a, b) => a + b.items.filter((i) => i.typeId === typeId).length, 0);
}
export function heldOn(ctx, typeId, date) {
  const ids = new Set(heldRoomIds(ctx, date, addDays(date, 1)));
  return roomsOf(ctx, typeId, true).filter((r) => ids.has(r.id)).length;
}
// ห้องที่ปิดรายห้องคืนนั้น (นับเฉพาะห้องที่ยังไม่ถูกจอง/ล็อก เพื่อไม่ให้หักซ้ำ)
export function closedOn(ctx, typeId, date, except) {
  const held = new Set(heldRoomIds(ctx, date, addDays(date, 1)));
  return roomsOf(ctx, typeId, true).filter((r) => roomClosed(ctx, r.id, date) && !held.has(r.id)
    && !ctx.bookings.some((b) => b.id !== except && live(b) && b.checkin <= date && date < b.checkout && b.items.some((i) => i.roomId === r.id))).length;
}
export function availOn(ctx, x, date, except) {
  return isBlocked(ctx, x.id, date) ? 0 : Math.max(0, rc(ctx, x) - bookedOn(ctx, x.id, date, except) - heldOn(ctx, x.id, date) - closedOn(ctx, x.id, date, except));
}

export const roomNo = (ctx, id) => (ctx.roomById.get(id) || {}).number || '-';
export const typeName = (ctx, id) => (ctx.typeById.get(id) || {}).name || '(ลบแล้ว)';

export const lineWithoutPark = (ln) => { if (!ln) return Prisma.DbNull; const { park, ...x } = ln; return Object.keys(x).length ? x : Prisma.DbNull; }; // eslint-disable-line no-unused-vars

// ล็อกห้องให้ผู้เข้าชม (holdKey) เป็นเวลา N นาที — คืนค่า hold ล่าสุด
export async function holdRooms(...a) {
  // การล็อกถูกลบ/สร้างพร้อมกันพอดี (เช่น สัญญาณปิดหน้ามาถึงพร้อมตอนกลับมา) → ลองใหม่ 1 ครั้ง แทนที่ลูกค้าจะเจอข้อผิดพลาด
  try { return await lockRooms(...a); } catch (e) { if (!['P2025', 'P2002'].includes(e.code)) throw e; return lockRooms(...a); }
}
async function lockRooms(prisma, tenantId, key, roomIds, ci, co, minutes) {
  const existing = await prisma.hold.findUnique({ where: { key } });
  if (existing && existing.tenantId === tenantId && existing.until > new Date()
    && existing.rooms.join() === roomIds.join() && existing.ci === ci && existing.co === co) return existing;
  // ห้องที่ปล่อยไว้ตอนไปหน้า LINE (line.park): ล็อกคืนห้องเดิม = เวลาเดิม ไม่ต่อเวลาให้
  const parked = existing && existing.tenantId === tenantId && existing.until > new Date() && existing.ci === ci && existing.co === co
    && (existing.line?.park || []).join() === roomIds.join();
  if (parked) return prisma.hold.update({ where: { key }, data: { rooms: roomIds, line: lineWithoutPark(existing.line) } });
  const until = new Date(Date.now() + (minutes || 30) * 60000);
  return prisma.hold.upsert({
    where: { key },
    create: { key, tenantId, rooms: roomIds, ci, co, until },
    update: { tenantId, rooms: roomIds, ci, co, until },
  });
}
