// /api/owner — หลังบ้านของที่พัก (Admin เจ้าของ + Operator ตามสิทธิ์)
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma, jsonPath } from '../db.js';
import { ah, bad, notFound, forbidden, str, int, HttpError } from '../lib/http.js';
import { today, hhmm, addDays, diffDays, isDate, isMonth, monthShift, th, money, money2, lateWindow, bookDay } from '../lib/dates.js';
import { settingsOf, mergeDeep, COLORS, payOf, LATE_OPTIONS, GUEST_ID_MODES } from '../lib/defaults.js';
import { bookingCode, bookingToken } from '../lib/ids.js';
import { BK, PM, PERMS, ROLE_PRESETS, FULL_PERMS, isFull, ROOM_TYPES_OF_PROPERTY, can } from '../lib/constants.js';
import { authenticate, requireRole, requirePerm, loadTenant, publicUser } from '../middleware/auth.js';
import { tenantStatus } from '../services/subscription.js';
import { pricingOf, allPlans } from '../services/pricing.js';
import { loadCtx, roomsOf, rc, freeRooms, availOn, isBlocked, roomClosed, roomShut, otaOn, leaseOn, roomClosedNote, priceOn, priceRange, bookedOn, roomNo, typeName, isWeekend, heldRoomIds } from '../services/inventory.js';
import { serializeBooking, newKeyDep, kdCalc, kdLabel, calcDiscount, discText, refundAccOf, refundAccErr, payRec, balanceDue, onlineKd, histAdd, idCheck, needRefund, guestName, paidSum, keptPaid, saleOf, isSale, roomShares, withoutRooms, kdFor, feeOf, receivedOf, otaInput, otaPay, otaTxt, splitBy, r2 } from '../services/bookings.js';
import { cleanI18n, siteName } from '../lib/i18n.js';
import { cleanCatalog, adminExtras, extrasAt, extrasSum, extrasTxt } from '../services/extras.js';
import { notifyGuest, channelsText, emailReady, lineOffered } from '../services/notify.js';
import { canLink, linkUrl, newLinkKey } from '../services/lineLink.js';
import { maskMail, mergeMail, verifySmtp } from '../services/email.js';
import { isImageDataUrl } from './public.routes.js';
import { issueDocument, docView, docViewOf, leaseDocView, docTitle, peekDocNo, editedDoc, docItems, docRooms, docTotal, retotal, retotalDocs } from '../services/documents.js';
import { signOf, mySign, setSign, signsFor } from '../services/signs.js';
import { savePhoto, deletePhotos, PHOTO_MAX } from '../services/photos.js';
import { slipUrl, storeSlip, storeOtaFiles, dropOtaFiles, otaFilesOut, OTA_FILE_MAX } from '../services/slips.js';
import { parseIdPhoto, addIdPhotos, countIdPhotos, listIdPhotos, ID_PHOTO_MAX } from '../services/idphotos.js';
import { syncOta, syncRooms, otaBoard, newOtaKey, exportUrl, cleanIcalUrl, fetchEvents, classify, takenOf, takenBookings, CHANNELS } from '../services/ota.js';
import { mergeLineSettings, maskLine, testWith, lineCallbackUrl, isFriend } from '../services/lineSettings.js';

import leaseRoutes from './lease.routes.js';
import { leaseSum } from '../services/leases.js';
import { backable, cancelBack, overPaid, cancelOut, overOut, histOut } from '../services/refunds.js';
import { cashDay, LATE_PAY } from '../services/cashday.js';

const r = Router();
r.use(authenticate, requireRole('owner', 'operator'), loadTenant);

// ระบบถูกล็อกเมื่อหมดอายุ/ถูกระงับ (ยกเว้นหน้าแพ็กเกจ)
const requireActive = ah(async (req, _res, next) => {
  req.status = await tenantStatus(prisma, req.tenant);
  if (!req.status.canUse) throw new HttpError(402, req.status.status === 'off' ? 'บัญชีถูกระงับโดยผู้ดูแลแพลตฟอร์ม' : 'ระบบถูกล็อกชั่วคราว กรุณาชำระค่าบริการ', { locked: true });
  next();
});
const admin = requirePerm('admin');
// เวลา + ผู้รับ/คืนเงิน (ใช้ในสรุปเงินรายวัน)
const who = (req) => ({ time: hhmm(new Date()), by: req.user.name || '' });
const payBy = (req, ...a) => ({ ...payRec(...a), by: req.user.name || '' });
// ย้ายห้อง/เปลี่ยนวัน: อัปเดตปฏิทิน OTA ก่อนตรวจห้องว่าง
const freshOta = ah(async (req, _res, next) => { await syncOta(prisma, { tenantId: req.tenant.id }, { maxAge: 2 * 60000 }); next(); });
r.use('/leases', requireActive, leaseRoutes); // ห้องเช่ารายเดือน
// คอลัมน์ที่หน้ารายการ/ภาพรวมไม่ใช้ (หนัก) — ไม่ต้องดึงจากฐานข้อมูล
const LIST_OMIT = { docs: true, notify: true, taxReq: true };

// ---------- ภาพรวมบัญชี (ใช้สร้างเมนู) ----------
r.get('/overview', ah(async (req, res) => {
  const t = req.tenant;
  const [st, review, leaseLate] = await Promise.all([
    tenantStatus(prisma, t),
    prisma.booking.count({ where: { tenantId: t.id, status: 'paid_review' } }),
    can(req.user, 'leases') ? prisma.leaseBill.count({ where: { tenantId: t.id, due: { lt: today() }, paid: { lt: prisma.leaseBill.fields.total }, lease: { status: { not: 'cancelled' } } } }) : 0,
  ]);
  res.json({
    tenant: { id: t.id, slug: t.slug, name: t.name, type: t.type, plan: t.plan, expiresAt: t.expiresAt, color: settingsOf(t).color, depositPct: settingsOf(t).depositPct, lateUntil: settingsOf(t).lateUntil, guestId: settingsOf(t).guestId },
    status: st, user: publicUser(req.user), reviewCount: review, leaseLate, perms: PERMS, today: today(),
  });
}));

// สรุปการจองผ่าน OTA: n การจอง · gross ลูกค้าจ่าย · fee ค่าบริการที่หัก · wait ยังไม่ได้ใส่ยอดที่ได้รับจริง
const otaSum = (list) => { const l = list.filter((b) => b.ota); return { n: l.length, gross: l.reduce((a, b) => a + b.ota.gross, 0), fee: r2(l.reduce((a, b) => a + feeOf(b), 0)), wait: l.filter((b) => b.ota.net == null).length }; };

// บิลห้องรายเดือนที่เกี่ยวกับช่วงตั้งแต่วันที่ from: เดือนของบิล หรือวันที่รับเงิน อยู่ในช่วงนั้น (บิลเก่าที่เพิ่งจ่าย)
const leaseBills = (tenantId, from) => prisma.leaseBill.findMany({ where: { tenantId, month: { gte: monthShift(from.slice(0, 7), -12) }, lease: { status: { not: 'cancelled' } } }, include: { lease: { select: { code: true, name: true, room: { select: { number: true } } } } }, omit: { docs: true } });

// ---------- แดชบอร์ด ----------
r.get('/dashboard', requireActive, requirePerm('dashboard'), ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t), d = today();
  const m = isMonth(req.query.month) ? req.query.month : d.slice(0, 7);
  // ดึงเฉพาะที่ใช้ (ไม่ดึงการจองทั้งหมดตั้งแต่เริ่มใช้ระบบ — ข้อมูลจะโตทุกเดือน): ห้องคืนนี้ · เข้า/ออกวันนี้ · นับตามสถานะ · รอคืนเงินประกัน · ยอดขาย 6 เดือน
  const lw = lateWindow(s.lateUntil), yday = addDays(d, -1), W = { tenantId: t.id };
  const showRev = can(req.user, 'revenue'), months = [...Array(6)].map((_, k) => monthShift(m, k - 5));
  const [ctx, near, byStatus, held, sales, bills] = await Promise.all([
    loadCtx(prisma, t.id, { from: d, to: addDays(d, 1) }),
    prisma.booking.findMany({
      where: { ...W, OR: [{ checkin: { in: [yday, d] }, status: { in: ['confirmed', 'paid_review', 'pending_payment'] } }, { checkout: d, status: 'checked_in' }] },
      include: { items: { orderBy: { sort: 'asc' } } }, omit: LIST_OMIT,
    }),
    prisma.booking.groupBy({ by: ['status'], where: W, _count: { _all: true } }),
    prisma.booking.findMany({ where: { ...W, status: { in: ['checked_out', 'cancelled'] }, keyDep: { path: jsonPath('status'), equals: 'held' } }, select: { status: true, noRefund: true, keyDep: true } }),
    showRev ? prisma.booking.findMany({
      where: { ...W, checkin: { gte: months[0] + '-01', lt: monthShift(m, 1) + '-01' } },
      select: { status: true, total: true, noRefund: true, pays: true, ota: true, checkin: true, checkout: true, items: { select: { id: true } } },
    }) : [],
    showRev ? leaseBills(t.id, months[0] + '-01') : [],
  ]);
  const nOf = (st) => byStatus.find((x) => x.status === st)?._count._all || 0;
  const ser = (b) => serializeBooking(ctx, b);
  // เช็คอินวันนี้ รวมแขกคืนเมื่อวานที่ยังไม่มาถึง ถ้า (1) ยังอยู่ในช่วงจองข้ามคืน หรือ (2) จองหลังเที่ยงคืน (จองคืนของเมื่อวานไว้)
  const arrivals = near.filter((b) => (b.checkin === d || (b.checkin === yday && (lw || b.createdAt > b.checkin))) && ['confirmed', 'paid_review', 'pending_payment'].includes(b.status));
  const departures = near.filter((b) => b.checkout === d && b.status === 'checked_in');
  const act = ctx.roomTypes.filter((x) => x.active);
  const roomsTotal = act.reduce((a, x) => a + rc(ctx, x), 0), occupied = act.reduce((a, x) => a + bookedOn(ctx, x.id, d), 0);
  const refund = held.filter(needRefund);
  const out = {
    today: d, lateNight: lw,
    arrivals: arrivals.map(ser), departures: departures.map(ser),
    inHouse: nOf('checked_in'),
    occupied, roomsTotal, leased: ctx.rooms.filter((z) => z.active && leaseOn(ctx, z.id, d) && !ctx.bookings.some((b) => b.checkin <= d && d < b.checkout && b.items.some((i) => i.roomId === z.id))).length,
    review: nOf('paid_review'),
    unpaid: nOf('pending_payment'),
    refundCount: refund.length, refundAmount: refund.reduce((a, b) => a + b.keyDep.amount, 0),
    todo: [
      { done: ctx.roomTypes.length > 0 && ctx.rooms.length > 0, text: 'สร้างหมวดหมู่ห้อง เพิ่มเลขห้อง และตั้งราคา', to: '/app/rooms' },
      { done: !!(payOf(s).promptpay || payOf(s).bankAcc), text: 'ตั้งค่าบัญชีรับเงินจากแขก', to: '/app/settings?tab=payment' },
      { done: !!(s.phone && s.address), text: 'กรอกที่อยู่และเบอร์ติดต่อ', to: '/app/settings' },
      { done: byStatus.length > 0, text: 'แชร์ลิงก์เว็บจองและรับการจองแรก', to: '/h/' + t.slug },
    ],
    inbox: (t.inbox || []).slice(0, 4),
  };
  if (showRev) {
    const paidSt = ['confirmed', 'checked_in', 'checked_out'];
    const inM = sales.filter((b) => isSale(b) && b.checkin.slice(0, 7) === m); // รวมยกเลิกแบบไม่คืนเงิน (เงินที่เก็บไว้)
    out.revenue = {
      month: m,
      total: r2(inM.reduce((a, b) => a + saleOf(b), 0)), ota: otaSum(inM),
      bookings: inM.length,
      roomNights: inM.filter((b) => paidSt.includes(b.status)).reduce((a, b) => a + b.items.length * diffDays(b.checkin, b.checkout), 0),
      pending: sales.filter((b) => ['pending_payment', 'paid_review'].includes(b.status) && b.checkin.slice(0, 7) === m).reduce((a, b) => a + b.total, 0),
      lease: leaseSum(bills, (x) => x === m, (x) => x.startsWith(m)),
      series: months.map((x) => ({ month: x, lease: leaseSum(bills, (y) => y === x, () => false).billed, total: sales.filter((b) => isSale(b) && b.checkin.slice(0, 7) === x).reduce((a, b) => r2(a + saleOf(b)), 0) })),
    };
  }
  res.json(out);
}));

// ---------- ปฏิทินห้อง (14 วัน) ----------
r.get('/calendar', requireActive, requirePerm('calendar_view'), ah(async (req, res) => {
  const start = isDate(req.query.start) ? req.query.start : today();
  const days = [...Array(14)].map((_, i) => addDays(start, i));
  await syncOta(prisma, { tenantId: req.tenant.id });
  const ctx = await loadCtx(prisma, req.tenant.id, { from: start, to: addDays(start, 15) });
  res.json({
    start, days, ota: await otaBoard(prisma, req.tenant.id),
    rows: ctx.roomTypes.map((x) => ({
      id: x.id, name: x.name, active: x.active, rooms: rc(ctx, x),
      cells: days.map((d) => {
        const blocked = isBlocked(ctx, x.id, d);
        return {
          date: d, blocked, avail: availOn(ctx, x, d), price: priceOn(ctx, x, d), special: (ctx.prices[x.id] || {})[d] != null,
          free: blocked ? [] : freeRooms(ctx, x.id, d, addDays(d, 1)).map((n) => n.number),
          closed: roomsOf(ctx, x.id, true).filter((n) => roomShut(ctx, n.id, d)).map((n) => n.number),
          ota: roomsOf(ctx, x.id, true).filter((n) => otaOn(ctx, n.id, d)).map((n) => ({ number: n.number, channel: otaOn(ctx, n.id, d).channel })),
          lease: roomsOf(ctx, x.id, true).filter((n) => leaseOn(ctx, n.id, d)).map((n) => ({ number: n.number, name: leaseOn(ctx, n.id, d).name })),
        };
      }),
    })),
  });
}));

// สถานะห้องรายห้องของวันที่เลือก (คืนนั้น) — ใช้คัดลอกส่ง LINE ให้ทีมงาน
// ห้องไม่ว่าง = มีการจองที่เข้าพักคืนนั้น (เข้า <= วันนี้ < ออก) · แขกที่ออกวันนี้ไม่นับ เพราะคืนนี้ห้องว่างแล้ว
r.get('/room-status', requireActive, requirePerm('calendar_view'), ah(async (req, res) => {
  const d = isDate(req.query.d) ? req.query.d : today();
  const ctx = await loadCtx(prisma, req.tenant.id, { from: d, to: addDays(d, 1) });
  const guest = (b) => ({ code: b.code, name: b.name, phone: b.phone, checkin: b.checkin, checkout: b.checkout, status: b.status });
  const live = ctx.bookings.filter((b) => b.checkin <= d && d < b.checkout);
  const byRoom = new Map(), unassigned = new Map();
  for (const b of live) for (const it of b.items) {
    if (it.roomId) byRoom.set(it.roomId, b);
    else { const a = unassigned.get(it.typeId) || []; a.push(guest(b)); unassigned.set(it.typeId, a); }
  }
  let total = 0, free = 0, occupied = 0;
  const types = ctx.roomTypes.map((x) => {
    const blocked = isBlocked(ctx, x.id, d);
    const rooms = roomsOf(ctx, x.id, false).map((z) => {
      const b = byRoom.get(z.id), ota = b ? null : otaOn(ctx, z.id, d), ls = b || ota ? null : leaseOn(ctx, z.id, d);
      const state = b ? 'booked' : ota ? 'ota' : ls ? 'lease' : !z.active ? 'off' : roomClosed(ctx, z.id, d) ? 'closed' : blocked || !x.active ? 'blocked' : 'free';
      if (z.active) { total++; if (state === 'free') free++; if (b || ota || ls) occupied++; }
      return { number: z.number, floor: z.floor, state, ...(b ? { booking: guest(b) } : {}), ...(ota ? { ota } : {}), ...(ls ? { lease: { name: ls.name, out: ls.out } } : {}), ...(state === 'closed' ? { note: roomClosedNote(ctx, z.id, d) } : {}) };
    });
    const un = unassigned.get(x.id) || [];
    occupied += un.length;
    return { id: x.id, name: x.name, active: x.active, blocked, rooms, unassigned: un };
  }).filter((x) => x.rooms.length || x.unassigned.length);
  res.json({ date: d, total, free, occupied, types });
}));

r.post('/calendar/block', requireActive, requirePerm('calendar_block'), ah(async (req, res) => {
  const { typeId, date } = req.body || {};
  if (!isDate(date)) throw bad('วันที่ไม่ถูกต้อง');
  const x = await prisma.roomType.findFirst({ where: { id: String(typeId), tenantId: req.tenant.id } });
  if (!x) throw notFound();
  const ex = await prisma.block.findUnique({ where: { typeId_date: { typeId: x.id, date } } });
  if (ex) await prisma.block.delete({ where: { id: ex.id } });
  else await prisma.block.create({ data: { tenantId: req.tenant.id, typeId: x.id, date } });
  res.json({ blocked: !ex, message: ex ? 'เปิดขายแล้ว' : `ปิดขาย ${x.name} วันที่ ${th(date)}` });
}));

r.post('/calendar/block-day', requireActive, requirePerm('calendar_block'), ah(async (req, res) => {
  const { date } = req.body || {};
  if (!isDate(date)) throw bad('วันที่ไม่ถูกต้อง');
  const types = await prisma.roomType.findMany({ where: { tenantId: req.tenant.id } });
  const blocked = await prisma.block.count({ where: { tenantId: req.tenant.id, date } });
  const allBlocked = types.length > 0 && blocked >= types.length;
  await prisma.block.deleteMany({ where: { tenantId: req.tenant.id, date } });
  if (!allBlocked) await prisma.block.createMany({ data: types.map((x) => ({ tenantId: req.tenant.id, typeId: x.id, date })) });
  res.json({ blocked: !allBlocked, message: `${allBlocked ? 'เปิด' : 'ปิด'}ขายทุกห้อง วันที่ ${th(date)}` });
}));

// ---------- รายการการจอง ----------
const PAGE = 20;
r.get('/bookings', requireActive, requirePerm('bookings_view'), ah(async (req, res) => {
  const t = req.tenant, q = req.query, d = today();
  const f = str(q.f || 'all', 20), view = ['day', 'month'].includes(q.view) ? q.view : 'all';
  const day = isDate(q.d) ? q.d : d, mon = isMonth(q.m) ? q.m : d.slice(0, 7), search = str(q.q, 80).toLowerCase();
  // ช่วงที่เลือกกรองในฐานข้อมูล · ขั้นแรกดึงแค่คอลัมน์เล็ก ๆ (นับ/ค้นหา/เรียง) แล้วค่อยดึงข้อมูลเต็มเฉพาะ 20 รายการของหน้านั้น
  const where = { tenantId: t.id, ...(view === 'day' ? { checkin: { lte: day }, checkout: { gte: day } }
    : view === 'month' ? { checkin: { lt: monthShift(mon, 1) + '-01' }, checkout: { gt: mon + '-01' } } : {}) };
  const [ctx, rows, heldIds] = await Promise.all([
    loadCtx(prisma, t.id, { from: d, to: d }), // ใช้แค่ชื่อหมวด/เลขห้อง
    prisma.booking.findMany({ where, orderBy: [{ createdTs: 'asc' }, { id: 'asc' }], select: { id: true, code: true, name: true, phone: true, status: true, checkin: true, noRefund: true, items: { select: { roomId: true } } } }),
    prisma.booking.findMany({ where: { ...where, keyDep: { path: jsonPath('status'), equals: 'held' } }, select: { id: true } }).then((x) => new Set(x.map((y) => y.id))),
  ]);
  const nr = (b) => needRefund({ ...b, keyDep: heldIds.has(b.id) ? { status: 'held' } : null });
  const roomsTxt = (b) => b.items.map((i) => roomNo(ctx, i.roomId)).join(', ');
  const base = rows.filter((b) => !search || (b.name + b.code + b.phone + roomsTxt(b)).toLowerCase().includes(search));
  const counts = { all: base.length, refund: base.filter(nr).length };
  for (const k of Object.keys(BK)) counts[k] = base.filter((b) => b.status === k).length;
  // เรียง: เข้าพักอยู่ → ใกล้ถึงวันเข้าพัก → เลยกำหนด → ที่ผ่านไปแล้ว (ล่าสุดก่อน)
  const rank = (b) => {
    const dd = diffDays(d, b.checkin);
    if (b.status === 'checked_in') return [0, dd];
    if (['checked_out', 'cancelled'].includes(b.status)) return [3, -dd];
    return dd >= 0 ? [1, dd] : [2, -dd];
  };
  const list = base.filter((b) => f === 'all' || (f === 'refund' ? nr(b) : b.status === f))
    .sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1]; });
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), p = Math.min(Math.max(1, int(q.p, 1)), pages);
  const ids = list.slice((p - 1) * PAGE, p * PAGE).map((b) => b.id);
  const full = await prisma.booking.findMany({ where: { id: { in: ids } }, include: { items: { orderBy: { sort: 'asc' } } }, omit: LIST_OMIT });
  const byId = new Map(full.map((b) => [b.id, b]));
  res.json({
    counts, total: list.length, page: p, pages, pageSize: PAGE, view, day, month: mon, today: d,
    items: ids.map((id) => byId.get(id)).filter(Boolean).map((b) => serializeBooking(ctx, b)),
  });
}));

// ---------- ข้อมูลแขก (รายการเข้าพักรายวัน/รายเดือน/ทั้งหมด + รายชื่อลูกค้า) ----------
// ส่งรายการทั้งหมดของช่วงที่เลือก (หน้าเว็บแบ่งหน้า และใช้ส่งออก CSV ได้ครบ)
const lineOf = (b) => ({ lineName: b.notify?.line ? (b.notify.lineName || '') : '', linePic: b.notify?.linePic || '' });
r.get('/guests', requireActive, requirePerm('guests'), ah(async (req, res) => {
  const t = req.tenant, q = req.query, d = today();
  const tab = q.tab === 'dir' ? 'dir' : 'stays', view = ['day', 'month', 'all'].includes(q.view) ? q.view : 'day';
  const day = isDate(q.d) ? q.d : d, mon = isMonth(q.m) ? q.m : d.slice(0, 7), search = str(q.q, 80).toLowerCase();
  const ctx = await loadCtx(prisma, t.id);
  const all = await prisma.booking.findMany({ where: { tenantId: t.id }, include: { items: { orderBy: { sort: 'asc' } } } });
  const roomsTxt = (b) => b.items.map((i) => roomNo(ctx, i.roomId)).join(', ');
  const canExport = can(req.user, 'guests_export');
  if (tab === 'stays') {
    const inPeriod = (b) => (view === 'day' ? b.checkin <= day && day <= b.checkout
      : view === 'month' ? b.checkin.slice(0, 7) <= mon && mon <= addDays(b.checkout, -1).slice(0, 7) : true);
    const list = all.filter((b) => b.status !== 'cancelled').filter(inPeriod)
      .filter((b) => !search || (b.name + b.phone + b.code + roomsTxt(b) + b.idcard + (b.notify?.lineName || '')).toLowerCase().includes(search))
      .sort((a, b) => a.checkin.localeCompare(b.checkin) || a.name.localeCompare(b.name));
    const items = list.map((b) => ({ ...serializeBooking(ctx, b), idType: b.idType, idcard: b.idcard, idname: b.idname, nation: b.nation, ...lineOf(b) }));
    return res.json({
      tab, view, day, month: mon, today: d, canExport, items, guestId: settingsOf(t).guestId,
      summary: {
        stays: list.length, guests: list.reduce((a, b) => a + (+b.guests || 0), 0),
        roomNights: list.reduce((a, b) => a + b.items.length * diffDays(b.checkin, b.checkout), 0),
        total: list.reduce((a, b) => a + b.total, 0),
      },
    });
  }
  // รายชื่อลูกค้า: รวมตามเบอร์โทร
  const m = {};
  for (const b of [...all].sort((a, c) => a.checkin.localeCompare(c.checkin))) {
    const k = b.phone.replace(/\D/g, '') || b.name;
    const g = m[k] ||= { key: k, name: b.name, phone: b.phone, email: '', idcard: '', lineName: '', linePic: '', stays: 0, nights: 0, spent: 0, first: b.checkin, last: '', lastBookingId: '' };
    if (b.status !== 'cancelled') { g.stays++; g.spent += b.total; g.nights += diffDays(b.checkin, b.checkout); } else if (b.noRefund) g.spent += paidSum(b); // ยกเลิกไม่คืนเงิน = นับเงินที่จ่ายแล้ว
    if (b.checkin >= g.last) { g.last = b.checkin; g.name = b.name; g.lastBookingId = b.id; }
    if (b.email) g.email = b.email;
    if (b.idcard) g.idcard = b.idcard;
    const l = lineOf(b);
    if (l.lineName) g.lineName = l.lineName;
    if (l.linePic) g.linePic = l.linePic;
  }
  const items = Object.values(m).filter((g) => !search || (g.name + g.phone + g.email + g.lineName).toLowerCase().includes(search)).sort((a, b) => b.last.localeCompare(a.last));
  res.json({ tab, today: d, canExport, items });
}));

// ---------- รายได้ รายวัน (ในเดือน) / รายเดือน (ในปี) ----------
// ยอดจอง = การจองที่ยืนยันแล้ว นับตามวันเข้าพัก
// รับเงินจริง = เงินที่รับในวันนั้น (ค่าห้อง + เงินประกัน) · ไม่นับการจองที่ยกเลิก · kd = ส่วนที่เป็นเงินประกัน
// จองผ่าน OTA: ยอดจองและรับเงินจริงนับตามยอดที่ที่พักได้รับ · fee = ค่าบริการที่ OTA หัก
r.get('/revenue', requireActive, requirePerm('revenue'), ah(async (req, res) => {
  const t = req.tenant, q = req.query, d = today();
  const view = q.view === 'month' ? 'month' : 'day';
  const m = isMonth(q.m) ? q.m : d.slice(0, 7), y = /^\d{4}$/.test(q.y || '') ? q.y : d.slice(0, 4);
  const keys = [];
  if (view === 'day') for (let k = m + '-01'; k < monthShift(m, 1) + '-01'; k = addDays(k, 1)) keys.push(k);
  else for (let i = 1; i <= 12; i++) keys.push(y + '-' + String(i).padStart(2, '0'));
  const keyOf = (s) => (view === 'day' ? String(s).slice(0, 10) : String(s).slice(0, 7));
  const rows = Object.fromEntries(keys.map((k) => [k, { key: k, bookings: 0, roomNights: 0, revenue: 0, pending: 0, received: 0, kd: 0, fee: 0 }]));
  const ctx = await loadCtx(prisma, t.id);
  const all = await prisma.booking.findMany({ where: { tenantId: t.id }, include: { items: { orderBy: { sort: 'asc' } } } });
  // ห้องรายเดือน แยกจากรายวัน: billed = ยอดบิลของเดือน/ปีนั้น · received = เงินที่รับในช่วง · dep = หักจากเงินประกันตอนย้ายออก
  const span = view === 'day' ? m : y, bills = await leaseBills(t.id, view === 'day' ? m + '-01' : y + '-01-01'), hitS = (x) => x.startsWith(span);
  const lease = {
    ...leaseSum(bills, hitS, hitS),
    rows: keys.map((k) => { const x = leaseSum(bills, (z) => z === k, (z) => keyOf(z) === k); return { key: k, billed: x.billed, received: x.received, dep: x.dep }; }),
    list: bills.filter((b) => hitS(b.month)).sort((a, b) => a.month.localeCompare(b.month) || a.lease.room.number.localeCompare(b.lease.room.number, undefined, { numeric: true })).map((b) => ({ id: b.id, month: b.month, kind: b.kind, room: b.lease.room.number, name: b.lease.name, total: b.total, paid: b.paid })),
  };
  const paidSt = ['confirmed', 'checked_in', 'checked_out'], pendSt = ['pending_payment', 'paid_review'];
  const details = [], sold = [];
  // รายการรับเงินจริง (เฉพาะมุมมองรายวัน): 1 แถว = 1 การจองต่อ 1 วันที่รับเงิน · ค่าห้องแยกตามวิธีชำระ + เงินประกัน
  const rec = new Map();
  const addRec = (b, at, kind, amt, method) => {
    const day = String(at).slice(0, 10);
    if (view !== 'day' || !rows[day] || !amt) return;
    const k = day + '|' + b.id;
    let x = rec.get(k);
    if (!x) rec.set(k, x = { day, code: b.code, name: b.name, phone: b.phone, status: b.status, noRefund: !!b.noRefund, checkin: b.checkin, checkout: b.checkout, source: b.source, via: b.ota?.channel || '', rooms: b.items.map((i) => roomNo(ctx, i.roomId)).join(', '), room: 0, roomBy: {}, kd: 0, kdBy: '' });
    if (kind === 'room') { x.room = r2(x.room + amt); x.roomBy[method] = r2((x.roomBy[method] || 0) + amt); } else { x.kd += amt; x.kdBy = method; }
  };
  for (const b of all) {
    const row = rows[keyOf(b.checkin)];
    if (row && isSale(b)) { // ยกเลิกแบบไม่คืนเงิน: นับเงินที่เก็บไว้เป็นรายได้ (ไม่นับคืนเข้าพัก)
      row.bookings++; row.revenue = r2(row.revenue + saleOf(b)); row.fee = r2(row.fee + feeOf(b)); sold.push(b);
      if (paidSt.includes(b.status)) row.roomNights += b.items.length * diffDays(b.checkin, b.checkout);
      details.push({ ...serializeBooking(ctx, b), ...(keptPaid(b) ? { total: paidSum(b), due: 0 } : {}), sale: saleOf(b), rooms: b.items.map((i) => roomNo(ctx, i.roomId)).join(', ') });
    }
    if (row && pendSt.includes(b.status)) row.pending += b.total;
    if (b.status === 'cancelled' && !b.noRefund) continue; // ยกเลิกแล้ว ไม่นับเป็นเงินที่รับ (ยกเว้นยกเลิกแบบไม่คืนเงิน)
    for (const p of b.pays || []) { const pr = rows[keyOf(p.at)]; const amt = receivedOf(b, p); if (pr) pr.received = r2(pr.received + amt); addRec(b, p.at, 'room', amt, p.via ? 'ผ่าน ' + p.via : p.method); }
    const c = b.keyDep?.collect, kr = c && b.keyDep.amount > 0 && rows[keyOf(c.at)];
    if (kr) { kr.received = r2(kr.received + (+b.keyDep.amount || 0)); kr.kd += +b.keyDep.amount || 0; addRec(b, c.at, 'kd', +b.keyDep.amount || 0, c.method); }
  }
  const list = keys.map((k) => rows[k]);
  const sum = (f) => r2(list.reduce((a, x) => a + x[f], 0));
  res.json({
    view, month: m, year: y, today: d, rows: list, lease,
    totals: { bookings: sum('bookings'), roomNights: sum('roomNights'), revenue: sum('revenue'), pending: sum('pending'), received: sum('received'), kd: sum('kd'), fee: sum('fee'), ota: otaSum(sold) },
    details: details.sort((a, b) => a.checkin.localeCompare(b.checkin)),
    receipts: [...rec.values()].sort((a, b) => a.day.localeCompare(b.day) || a.code.localeCompare(b.code)),
  });
}));

// ---------- สรุปเงินรายวัน (รับ/คืนจริงในวันนั้น) ----------
// ดูย้อนหลังได้เฉพาะผู้มีสิทธิ์ดูรายได้ · ผู้รับชำระเงินดูได้เฉพาะวันนี้ (ส่งยอด) และไม่เห็นยอดที่ OTA จ่ายให้ที่พัก
r.get('/cash', requireActive, ah(async (req, res) => {
  const full = can(req.user, 'revenue'), d = today();
  if (!full && !can(req.user, 'payments')) throw forbidden();
  // พนักงานดูได้เฉพาะวันนี้ · หลังเที่ยงคืนถึงเช้า ดูของเมื่อวานได้ด้วย (เงินที่เพิ่งรับนับเป็นของเมื่อวาน)
  const min = full ? '' : hhmm(new Date()) < LATE_PAY ? addDays(d, -1) : d, q = req.query.d;
  const day = isDate(q) && q <= d && q >= min ? q : d, out = await cashDay(prisma, req.tenant.id, day);
  if (!full) { out.ota = out.ota.map(({ net, ...x }) => x); delete out.totals.otaNet; delete out.totals.otaWait; } // eslint-disable-line no-unused-vars
  res.json({ ...out, today: d, min, full });
}));

async function getBooking(req) {
  const b = await prisma.booking.findFirst({ where: { id: String(req.params.id), tenantId: req.tenant.id }, include: { items: { orderBy: { sort: 'asc' } } } });
  if (!b) throw notFound('ไม่พบการจอง');
  return b;
}
async function detail(req, b) {
  const ctx = await loadCtx(prisma, req.tenant.id);
  const out = serializeBooking(ctx, b, { full: true });
  // ห้องที่เลือกเปลี่ยนได้ของแต่ละรายการ
  out.items = out.items.map((it) => ({
    ...it,
    options: freeRooms(ctx, it.typeId, b.checkin, b.checkout, b.id).map((n) => ({ id: n.id, number: n.number, floor: n.floor })),
  }));
  out.messages = await prisma.outboxMessage.findMany({ where: { tenantId: req.tenant.id, code: b.code }, orderBy: { ts: 'desc' } });
  out.docs = (b.docs || []).map((d) => ({ ...d, title: docTitle(d.type, d.vat), rooms: docRooms(ctx, b, d) }));
  out.invoiceVat = settingsOf(req.tenant).invoice.vat;
  out.idPhotos = await listIdPhotos(prisma, b.id); // รูปบัตร/พาสปอร์ต (เฉพาะหน้ารายละเอียด)
  out.idPhotoMax = ID_PHOTO_MAX;
  const ts = settingsOf(req.tenant);
  out.lineLink = { on: lineOffered(ts.notify), can: canLink(b), url: linkUrl(req.tenant.slug, b), names: Object.fromEntries(['th', 'en', 'zh'].map((l) => [l, siteName(req.tenant, ts, l)])) }; // ลิงก์ให้ลูกค้าเชื่อม LINE
  out.guestId = settingsOf(req.tenant).guestId; // บัตรผู้เข้าพักตอนเช็คอิน: required / optional / off
  // เงินที่ต้องคืนถ้ายกเลิก · ผลการคืนเงินของรายการที่ยกเลิกแล้ว · ยอดที่ชำระเกิน
  out.backable = b.status === 'cancelled' ? null : backable(b);
  const cb = cancelBack(b);
  out.cancelBack = cb && { ...cb, ...(cb.slip ? { slip: slipUrl(cb.slip) } : {}) };
  out.overPaid = overPaid(b);
  out.otaChannels = CHANNELS;
  out.otaFileMax = OTA_FILE_MAX;
  out.extraMenu = ts.extras; // เมนูรายการเสริม (Admin เลือกเพิ่มให้ลูกค้า)
  // เปลี่ยนห้อง/หมวด (Admin): ห้องว่างของแต่ละหมวด + ราคาช่วงที่เหลือ (ใช้คิดส่วนต่าง)
  const from = moveFrom(b);
  out.moveFrom = from;
  out.today = today();
  out.typeOpts = ctx.roomTypes.filter((x) => x.active || b.items.some((i) => i.typeId === x.id)).map((x) => ({
    id: x.id, name: x.name, price: priceRange(ctx, x, from, b.checkout),
    rooms: freeRooms(ctx, x.id, from, b.checkout, b.id).map((n) => ({ id: n.id, number: n.number, floor: n.floor })),
  }));
  return out;
}
// คืนแรกที่ใช้ตรวจห้องว่าง/คิดส่วนต่างตอนเปลี่ยนห้อง: ยังไม่เข้าพัก = ทั้งช่วง · เข้าพักอยู่ = ตั้งแต่คืนนี้ถึงวันออก
function moveFrom(b) {
  if (b.status !== 'checked_in') return b.checkin;
  const d = today();
  return d <= b.checkin ? b.checkin : d < b.checkout ? d : addDays(b.checkout, -1);
}
const save = (b, data) => prisma.booking.update({ where: { id: b.id }, data, include: { items: { orderBy: { sort: 'asc' } } } });

r.get('/bookings/:id', requireActive, requirePerm('bookings_view'), ah(async (req, res) => res.json(await detail(req, await getBooking(req)))));

// ยืนยัน / สลิปไม่ถูกต้อง / ยกเลิก
r.post('/bookings/:id/op', requireActive, ah(async (req, res) => {
  const op = str(req.body?.op, 20);
  if (!can(req.user, ['cancel', 'cancel_keep'].includes(op) ? 'bookings_cancel' : 'bookings_manage')) throw forbidden();
  const t = req.tenant, s = settingsOf(t), b = await getBooking(req);
  // ยกเลิกรายการที่เช็คเอาท์แล้วได้เฉพาะ Admin (เช่น พนักงานจองผิด) และต้องระบุเหตุผล
  const late = op === 'cancel' && b.status === 'checked_out';
  const allowed = { confirm: ['pending_payment', 'paid_review'], badslip: ['paid_review'], cancel: ['pending_payment', 'paid_review', 'confirmed', 'checked_out'], cancel_keep: ['pending_payment', 'paid_review', 'confirmed'] }[op];
  if (!allowed) throw bad('คำสั่งไม่ถูกต้อง');
  if (!allowed.includes(b.status)) throw bad(`ทำรายการนี้ไม่ได้ในสถานะ "${BK[b.status]}"`);
  const reason = str(req.body?.reason, 300);
  if (late && !can(req.user, 'admin')) throw forbidden('ยกเลิกรายการที่เช็คเอาท์แล้วได้เฉพาะ Admin');
  if (late && !reason) throw bad('ระบุเหตุผลที่ยกเลิก');
  const data = {};
  let ev = null, msg = '', out = null, undo = null;
  if (op === 'confirm') {
    data.status = 'confirmed'; data.holdUntil = null;
    const pays = [...(b.pays || [])];
    if (!pays.some((p) => p.kind === 'online') && b.source === 'web') pays.push(payBy(req, b.deposit, 'transfer', 'online', b.slip));
    data.pays = pays;
    if (onlineKd(b) && b.keyDep.status === 'none') data.keyDep = { ...b.keyDep, status: 'held', collect: { method: 'transfer', at: today(), ...who(req), online: true } };
    ev = 'confirmed'; msg = 'ยืนยันการจองแล้ว';
  } else if (op === 'badslip') {
    Object.assign(data, { status: 'pending_payment', slip: null, holdUntil: new Date(Date.now() + (s.holdMinutes || 30) * 60000) });
    msg = 'แจ้งแขกว่าสลิปไม่ถูกต้อง';
  } else if (op === 'cancel_keep') {
    // ยกเลิกแบบไม่คืนเงิน (เช่น ลูกค้ายกเลิกวันเช็คอิน): เงินที่ชำระแล้วนับเป็นรายได้ · สลิปที่รอตรวจถือว่าได้รับเงินแล้ว
    const pays = [...(b.pays || [])];
    let keyDep = b.keyDep;
    if (b.status === 'paid_review') {
      if (!pays.some((p) => p.kind === 'online') && b.source === 'web') pays.push(payBy(req, b.deposit, 'transfer', 'online', b.slip));
      if (onlineKd(b) && b.keyDep.status === 'none') keyDep = { ...b.keyDep, status: 'held', collect: { method: 'transfer', at: today(), ...who(req), online: true } };
    }
    const kept = pays.reduce((a, p) => a + p.amount, 0);
    const keptNet = Math.max(0, r2(kept - feeOf({ ...b, status: 'cancelled' })));
    if (kept <= 0) throw bad('การจองนี้ยังไม่มีเงินที่ชำระแล้ว · ใช้ "ยกเลิกการจอง" ตามปกติ');
    Object.assign(data, { status: 'cancelled', noRefund: true, cancelReason: reason || 'ลูกค้ายกเลิก · ไม่คืนเงินตามเงื่อนไข', holdUntil: null, pays, keyDep });
    const kdHeld = keyDep?.status === 'held' && keyDep.amount > 0;
    ev = 'cancelled';
    msg = `ยกเลิกแบบไม่คืนเงิน · เก็บเงินที่ชำระแล้ว ${money2(keptNet)} เป็นรายได้` + (kdHeld ? ` · ${keyDep.label} ${money(keyDep.amount)} รอบันทึกคืน/ไม่คืน` : '') + (reason ? ` · เหตุผล: ${reason}` : '');
  } else {
    // คืนเงินลูกค้าอย่างไร: refund = { how: 'cash'|'transfer'|…|'wait'|'void', slip }
    const rf = req.body?.refund || {}, slip = await storeSlip(prisma, t.id, slipOf(rf.slip));
    undo = slip.undo;
    let x; try { x = cancelOut(b, req.user, { how: rf.how, slip: slip.ref }); } catch (e) { await undo(); throw e; }
    out = x.out;
    Object.assign(data, { status: 'cancelled', cancelReason: reason || 'ยกเลิกโดยที่พัก', holdUntil: null, ...(x.pays ? { pays: x.pays } : {}), ...(x.keyDep ? { keyDep: x.keyDep } : {}) });
    // เช็คเอาท์ไปแล้ว ไม่ต้องแจ้งลูกค้า · ยอดที่ชำระถือว่าคืนทั้งหมด (แสดงเป็น 0 ไม่นับในยอดสรุป)
    ev = late ? null : 'cancelled'; msg = (late ? 'ยกเลิกรายการที่เช็คเอาท์แล้ว' : 'ยกเลิกการจองแล้ว') + (x.text || '') + (reason ? ` · เหตุผล: ${reason}` : '');
  }
  data.hist = histOut(b, req.user, msg, out);
  const upd = await save(b, data).catch(async (e) => { await undo?.(); throw e; });
  let sent = [];
  if (ev) sent = await notifyGuest(prisma, t, await loadCtx(prisma, t.id), upd, ev);
  res.json({ message: msg + (sent.length ? ' · แจ้งลูกค้าทาง ' + channelsText(sent) : ''), booking: await detail(req, upd) });
}));

// บันทึกเงินที่คืนลูกค้า: ยกเลิกแล้วยังไม่ได้ระบุ/ยังไม่ได้คืน (ทั้งหมด) · การจองที่ชำระเกิน (ไม่เกินส่วนที่เกิน) · { how, amount?, at?, slip }
r.post('/bookings/:id/refund', requireActive, requirePerm('payments'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {}, cb = cancelBack(b);
  if (b.status === 'cancelled' && !['wait', 'old'].includes(cb?.state)) throw bad(cb?.state === 'done' ? 'บันทึกการคืนเงินไปแล้ว' : 'การจองนี้ไม่มีเงินที่ต้องคืน');
  const slip = await storeSlip(prisma, req.tenant.id, slipOf(d.slip)), f = { how: str(d.how, 20), at: str(d.at, 10), amount: d.amount, slip: slip.ref };
  try {
    let x, text;
    if (cb) { if (!f.how || f.how === 'wait') throw bad('เลือกว่าคืนเงินลูกค้าอย่างไร'); x = cancelOut(b, req.user, f); text = 'บันทึกหลังยกเลิก' + x.text; } else { x = overOut(b, f); text = x.text; }
    const upd = await save(b, { ...(x.pays ? { pays: x.pays } : {}), ...(x.keyDep ? { keyDep: x.keyDep } : {}), hist: histOut(b, req.user, text, x.out) });
    res.json({ message: cb ? 'บันทึกแล้ว' + x.text : text, booking: await detail(req, upd) });
  } catch (e) { await slip.undo(); throw e; }
}));

// แก้ไขข้อมูลลูกค้า: ชื่อ-นามสกุล เบอร์ อีเมล จำนวนผู้เข้าพัก คำขอพิเศษ (+ บัตรผู้เข้าพัก ถ้ากรอกตอนเช็คอินแล้ว)
r.put('/bookings/:id/guest', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (b.status === 'cancelled') throw bad('แก้ไขการจองที่ยกเลิกแล้วไม่ได้');
  const gn = guestName(d);
  if (gn.err) throw bad(gn.err);
  const phone = str(d.phone, 30), email = str(d.email, 120);
  if (!gn.name || !phone) throw bad('กรอกชื่อและเบอร์โทรของแขก');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw bad('อีเมลไม่ถูกต้อง');
  const data = { name: gn.name, phone, email, guests: Math.max(1, int(d.guests, b.guests)), note: str(d.note, 1000) };
  if (b.idcard && d.idcard !== undefined) {
    const idType = d.idType === 'passport' ? 'passport' : 'thai';
    const e = idCheck(idType, d.idcard);
    if (e) throw bad(e);
    Object.assign(data, { idType, idcard: idType === 'thai' ? String(d.idcard).replace(/\D/g, '') : str(d.idcard, 20).toUpperCase(), idname: str(d.idname, 120) || gn.name, nation: str(d.nation, 60) || 'ไทย' });
  }
  const L = { name: 'ชื่อ', phone: 'เบอร์', email: 'อีเมล', guests: 'ผู้เข้าพัก', note: 'คำขอพิเศษ', idType: 'ประเภทบัตร', idcard: 'เลขบัตร', idname: 'ชื่อตามบัตร', nation: 'สัญชาติ' };
  const diff = Object.keys(data).filter((k) => String(data[k]) !== String(b[k] ?? ''));
  if (!diff.length) throw bad('ข้อมูลไม่มีการเปลี่ยนแปลง');
  // ประวัติ: บอกค่าเดิม → ค่าใหม่ (ยกเว้นคำขอพิเศษ/เลขบัตร บอกแค่ว่าแก้)
  const txt = diff.map((k) => (['note', 'idcard', 'idType'].includes(k) ? 'แก้' + L[k] : `${L[k]} ${b[k] || '-'} → ${data[k] || '-'}`)).join(' · ');
  if (diff.includes('email')) data.notify = { ...(b.notify || {}), email: !!email };
  const upd = await save(b, { ...data, hist: histAdd(b, req.user, 'แก้ไขข้อมูลลูกค้า: ' + txt) });
  res.json({ message: 'บันทึกข้อมูลลูกค้าแล้ว', booking: await detail(req, upd) });
}));

// ลิงก์ให้ลูกค้าเชื่อม LINE (ใช้ได้ครั้งเดียว) · reset = ออกลิงก์ใหม่: ลิงก์เดิมใช้ไม่ได้ และถ้าเชื่อมไว้แล้ว ยกเลิกการเชื่อมเดิม
r.post('/bookings/:id/line-link', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req), n = b.notify || {}, reset = !!req.body?.reset;
  if (!lineOffered(settingsOf(req.tenant).notify)) throw bad('ที่พักยังไม่ได้ตั้งค่า LINE (ตั้งค่าระบบจอง → การแจ้งเตือน)');
  if (!canLink(b)) throw bad('สร้างลิงก์เชื่อม LINE ไม่ได้ในสถานะนี้');
  if (n.line && !reset) throw bad('การจองนี้เชื่อมต่อ LINE แล้ว');
  if (n.linkKey && !reset) return res.json({ message: 'ลิงก์เดิมยังใช้ได้', booking: await detail(req, b) });
  const { lineUserId, linePic, lineFriend, linkUsed, ...rest } = n; // eslint-disable-line no-unused-vars
  const text = n.line ? `ยกเลิกการเชื่อมต่อ LINE (${n.lineName || '-'}) และออกลิงก์ใหม่` : n.linkKey ? 'ออกลิงก์เชื่อม LINE ใหม่ (ลิงก์เดิมใช้ไม่ได้แล้ว)' : 'สร้างลิงก์เชื่อม LINE';
  const upd = await save(b, { notify: { ...rest, line: false, lineName: '', linkKey: newLinkKey(b.code) }, hist: histAdd(b, req.user, text) });
  res.json({ message: reset ? 'ออกลิงก์ใหม่แล้ว ลิงก์เดิมใช้ไม่ได้อีก' : 'สร้างลิงก์แล้ว ส่งให้ลูกค้าได้เลย', booking: await detail(req, upd) });
}));
// ส่งรายละเอียดการจองทาง LINE อีกครั้ง (เช่น ลูกค้าเพิ่งเพิ่ม OA เป็นเพื่อน)
r.post('/bookings/:id/line-send', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  let b = await getBooking(req);
  if (!b.notify?.line) throw bad('ลูกค้ายังไม่ได้เชื่อมต่อ LINE');
  const fr = await isFriend(settingsOf(req.tenant).notify, b.notify.lineUserId);
  if (fr === false) throw bad('ลูกค้ายังไม่ได้เพิ่ม LINE OA ของที่พักเป็นเพื่อน จึงส่งข้อความไม่ถึง');
  if (fr && b.notify.lineFriend === false) { const { lineFriend, ...n } = b.notify; b = await save(b, { notify: n }); } // eslint-disable-line no-unused-vars
  const [m] = await notifyGuest(prisma, req.tenant, await loadCtx(prisma, req.tenant.id), b, 'resend', { only: 'line' });
  if (!m) throw bad('ที่พักยังไม่ได้ตั้งค่า LINE (ตั้งค่าระบบจอง → การแจ้งเตือน)');
  if (m.status === 'failed') throw bad('ส่ง LINE ไม่สำเร็จ: ' + m.error);
  res.json({ message: 'ส่งรายละเอียดการจองทาง LINE แล้ว', booking: await detail(req, b) });
}));

// จัด/เปลี่ยนห้อง: { items: [{ typeId, roomId }], reason, reprice } ตามลำดับรายการ (รองรับ { roomIds } แบบเดิม)
// จัดห้องให้รายการที่ยังไม่มีห้อง (หมวดเดิม) = พนักงานทำได้
// เปลี่ยนห้องที่จัดแล้ว / เปลี่ยนหมวดห้อง = เฉพาะ Admin และต้องระบุเหตุผล · ตรวจห้องว่างทุกครั้ง
// reprice = คิดส่วนต่างราคาตามหมวดใหม่ (เข้าพักอยู่ = เฉพาะคืนที่เหลือ) · false = คงราคาเดิม
r.put('/bookings/:id/rooms', requireActive, requirePerm('bookings_manage'), freshOta, ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (!['pending_payment', 'paid_review', 'confirmed', 'checked_in'].includes(b.status)) throw bad('เปลี่ยนห้องไม่ได้ในสถานะนี้');
  const ctx = await loadCtx(prisma, req.tenant.id);
  const want = b.items.map((it, k) => {
    const x = (Array.isArray(d.items) ? d.items[k] : { roomId: (d.roomIds || [])[k] }) || {};
    const typeId = x.typeId ? String(x.typeId) : it.typeId;
    const roomId = x.roomId ? String(x.roomId) : typeId === it.typeId ? it.roomId : null;
    return { it, typeId, roomId };
  });
  for (const w of want) {
    if (!ctx.typeById.get(w.typeId)) throw bad('ไม่พบหมวดห้องที่เลือก');
    if (w.typeId !== w.it.typeId && !w.roomId) throw bad('เลือกเลขห้องในหมวด ' + ctx.typeById.get(w.typeId).name);
    if (w.roomId && (ctx.roomById.get(w.roomId) || {}).typeId !== w.typeId) throw bad('ห้องที่เลือกไม่อยู่ในหมวดนี้');
  }
  const ids = want.map((w) => w.roomId).filter(Boolean);
  if (ids.some((x, i) => ids.indexOf(x) !== i)) throw bad('เลือกห้องซ้ำกัน');
  const changed = want.filter((w) => w.roomId !== w.it.roomId || w.typeId !== w.it.typeId);
  if (!changed.length) throw bad('ห้องไม่มีการเปลี่ยนแปลง');
  const moved = changed.filter((w) => w.it.roomId || w.typeId !== w.it.typeId);
  const reason = str(d.reason, 300);
  if (moved.length && !can(req.user, 'admin')) throw forbidden('เปลี่ยนห้อง / เปลี่ยนหมวดห้อง ได้เฉพาะ Admin');
  if (moved.length && !reason) throw bad('ระบุเหตุผลที่เปลี่ยนห้อง');
  const from = moveFrom(b);
  for (const w of changed) {
    if (!freeRooms(ctx, w.typeId, from, b.checkout, b.id).some((n) => n.id === w.roomId)) throw bad(`ห้อง ${roomNo(ctx, w.roomId)} ไม่ว่างช่วง ${th(from)} – ${th(b.checkout)}`);
  }
  // ราคา: เปลี่ยนหมวด = ราคาเดิม − ราคาหมวดเดิม + ราคาหมวดใหม่ (ช่วงคืนที่ย้าย)
  const reprice = d.reprice !== false;
  const totals = want.map((w) => (w.typeId === w.it.typeId || !reprice ? w.it.total
    : Math.max(0, w.it.total - priceRange(ctx, ctx.typeById.get(w.it.typeId), from, b.checkout) + priceRange(ctx, ctx.typeById.get(w.typeId), from, b.checkout))));
  const oldSub = b.items.reduce((a, i) => a + i.total, 0), sub = totals.reduce((a, v) => a + v, 0);
  const data = {};
  if (sub !== oldSub) {
    const nd = b.discount ? calcDiscount(b.discount, sub, diffDays(b.checkin, b.checkout), b.items.length) : null;
    data.total = Math.max(0, b.total + (sub - oldSub) - ((nd?.amount || 0) - (b.discount?.amount || 0)));
    if (nd) data.discount = nd;
  }
  await prisma.$transaction(want.map((w, k) => prisma.bookingItem.update({ where: { id: w.it.id }, data: { typeId: w.typeId, roomId: w.roomId, total: totals[k] } })));
  const tn = (id) => typeName(ctx, id);
  const desc = changed.map((w) => (w.typeId !== w.it.typeId
    ? `${roomNo(ctx, w.it.roomId)} (${tn(w.it.typeId)}) → ${roomNo(ctx, w.roomId)} (${tn(w.typeId)})`
    : `${w.it.roomId ? roomNo(ctx, w.it.roomId) : 'ยังไม่จัด'} → ${roomNo(ctx, w.roomId)}`)).join(', ');
  const dt = data.total != null ? data.total - b.total : 0;
  const msg = (moved.length ? 'เปลี่ยนห้อง: ' : 'จัดห้อง: ') + desc
    + (dt ? ` · ยอดรวม ${money(b.total)} → ${money(data.total)} (${dt > 0 ? '+' : '-'}${money(Math.abs(dt))})` : moved.some((w) => w.typeId !== w.it.typeId) ? ' · คงราคาเดิม' : '')
    + (reason ? ` · เหตุผล: ${reason}` : '');
  // ใบเสร็จที่ออกแล้ว: ปรับยอดตามราคาห้องใหม่ (เลขเดิม) · เหมือนอยู่ต่อ / เลื่อนวัน
  let hist = histAdd(b, req.user, msg);
  const nb = { items: b.items.map((i, k) => ({ ...i, total: totals[k] })), total: data.total ?? b.total, discount: data.discount || b.discount };
  const fixed = retotal(b, nb).filter((x) => x.total !== x.old).length;
  if (fixed) {
    data.docs = retotalDocs(b, nb, req.user, true);
    hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามการเปลี่ยนห้อง · ${docsTxt(b, data.docs)}` }, ...hist];
  }
  const upd = await save(b, { ...data, hist });
  res.json({ message: msg + (fixed ? ` · ปรับใบเสร็จ ${fixed} ฉบับ` : ''), booking: await detail(req, upd) });
}));

// เอาบางห้องออกจากการจอง (Admin): { itemIds, reason, notify, kdBack, preview }
// หักยอดเท่าราคาสุทธิของห้องที่เอาออก · ต้องเหลืออย่างน้อย 1 ห้อง (เอาออกหมด = ยกเลิกการจอง) · ห้องที่เอาออกกลับมาขายได้ทันที
// เงินประกัน: ยังไม่เก็บ = ลดตามจำนวนห้อง · รับไว้แล้ว = ถือไว้เท่าเดิมคืนตอนเช็คเอาท์ หรือ kdBack = คืนส่วนของห้องที่เอาออกให้ลูกค้าแล้ว
r.post('/bookings/:id/rooms/remove', requireActive, requirePerm('bookings_manage'), admin, ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t), b = await getBooking(req), d = req.body || {};
  if (b.status === 'paid_review') throw bad('ตรวจสลิปและยืนยันการจองก่อน แล้วค่อยเอาห้องออก (เพื่อให้บันทึกเงินที่ลูกค้าโอนมาครบ)');
  if (!['pending_payment', 'confirmed', 'checked_in'].includes(b.status)) throw bad(`เอาห้องออกไม่ได้ในสถานะ "${BK[b.status]}"`);
  const ids = [...new Set((Array.isArray(d.itemIds) ? d.itemIds : []).map(String))], gone = b.items.filter((i) => ids.includes(i.id));
  if (!gone.length || gone.length !== ids.length) throw bad('เลือกห้องที่จะเอาออก');
  if (gone.length === b.items.length) throw bad('ต้องเหลืออย่างน้อย 1 ห้อง · ถ้าไม่พักเลย ใช้ "ยกเลิกการจอง"');
  const ctx = await loadCtx(prisma, t.id), nb = withoutRooms(b, ids), n = nb.items.length;
  const names = (list) => list.map((i) => (i.roomId ? roomNo(ctx, i.roomId) : typeName(ctx, i.typeId))).join(', ');
  // บิลแยกห้อง: ตัดห้องที่เอาออก · บิลที่ไม่เหลือห้องเลยต้องแก้ก่อน (เลขที่ออกแล้วลบทิ้งไม่ได้)
  const empty = (b.docs || []).filter((x) => x.items && x.items.every((i) => ids.includes(i)));
  if (empty.length) throw bad(`ใบเสร็จ ${empty.map((x) => x.no).join(', ')} เป็นของห้องที่จะเอาออกทั้งใบ · แก้ใบเสร็จนั้นให้เป็นห้องอื่นก่อน (แท็บใบเสร็จ)`);
  const b2 = { ...b, docs: (b.docs || []).map((x) => {
    if (!x.items) return x;
    const { items, ...rest } = x, left = docItems(nb, items);
    return !left ? rest : left.length === items.length ? x : { ...rest, items: left };
  }) };
  const docs = retotal(b2, nb).filter((x) => x.total !== x.old);
  const paid = paidSum(b), due = Math.max(0, nb.total - paid), over = Math.max(0, paid - nb.total);
  const deposit = b.status === 'pending_payment' && b.source === 'web' ? Math.round((nb.total * s.depositPct) / 100) : b.deposit;
  const kd = b.keyDep, kdNew = kdFor(kd, n), kdCut = kd?.amount > 0 && ['none', 'held'].includes(kd.status) ? kd.amount - kdNew.amount : 0;
  const held = kd?.status === 'held', kdBack = held && kdCut > 0 && !!d.kdBack, kdLess = kdCut > 0 && (!held || kdBack);
  const cap = nb.items.reduce((a, i) => a + (ctx.typeById.get(i.typeId)?.capacity || 0), 0);
  if (d.preview) return res.json({
    n, rooms: names(gone), left: names(nb.items), extras: extrasTxt(nb.goneExtras), cut: nb.cut, oldTotal: b.total, total: nb.total, paid, due, over, deposit, oldDeposit: b.deposit, docs,
    kd: kdCut > 0 ? { label: kd.label, old: kd.amount, now: kdNew.amount, cut: kdCut, held } : null,
    guests: b.guests, cap, stayed: b.status === 'checked_in' ? Math.max(0, Math.min(diffDays(b.checkin, today()), diffDays(b.checkin, b.checkout))) : 0,
  });
  const reason = str(d.reason, 300);
  if (!reason) throw bad('ระบุเหตุผลที่เอาห้องออก');

  const msg = `เอาห้องออก: ${gone.map((i) => (i.roomId ? `${roomNo(ctx, i.roomId)} (${typeName(ctx, i.typeId)})` : typeName(ctx, i.typeId))).join(', ')} · เหลือ ${n} ห้อง`
    + ` · ยอดรวม ${money(b.total)} → ${money(nb.total)}` + (over ? ` · ชำระเกิน ${money(over)} (คืนลูกค้า)` : '')
    + (nb.goneExtras.length ? ` · รายการเสริมที่ออกไปด้วย: ${extrasTxt(nb.goneExtras)}` : '')
    + (kdLess ? ` · ${kd.label} ${money(kd.amount)} → ${money(kdNew.amount)}${kdBack ? ` (คืนลูกค้าแล้ว ${money(kdCut)} · ${PM[PM[d.kdMethod] ? d.kdMethod : 'cash']})` : ''}` : '');
  const kdWay = PM[d.kdMethod] ? d.kdMethod : 'cash';
  let hist = histOut(b, req.user, msg + ` · เหตุผล: ${reason}`, kdBack ? { over: true, amount: kdCut, room: 0, kd: kdCut, method: kdWay, at: today() } : null);
  const newDocs = retotalDocs(b2, nb, req.user, true);
  if (docs.length) hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามการเอาห้องออก · ${docsTxt(b2, newDocs)}` }, ...hist];
  // ห้องที่บันทึกจาก OTA: เอาออกแล้วกลับไปกันห้องตามปฏิทิน OTA (จนกว่า OTA จะยกเลิก)
  const roomIds = gone.map((i) => i.roomId).filter(Boolean);
  const links = (await prisma.otaLink.findMany({ where: { tenantId: t.id, roomId: { in: roomIds } } })).filter((l) => l.taken.some((x) => x.bookingId === b.id));
  const done = await prisma.$transaction([
    prisma.bookingItem.deleteMany({ where: { bookingId: b.id, id: { in: ids } } }),
    ...links.map((l) => prisma.otaLink.update({ where: { id: l.id }, data: { taken: l.taken.filter((x) => x.bookingId !== b.id) } })),
    prisma.booking.update({
      where: { id: b.id }, include: { items: { orderBy: { sort: 'asc' } } },
      data: { total: nb.total, extras: nb.extras, deposit, pays: nb.pays, docs: newDocs, hist, ...(kdLess ? { keyDep: kdBack ? { ...kdNew, back: (kd.back || 0) + kdCut } : kdNew } : {}), ...(b.discount ? { discount: nb.discount || Prisma.DbNull } : {}) },
    }),
  ]);
  const upd = done[done.length - 1];
  const sent = d.notify ? await notifyGuest(prisma, t, await loadCtx(prisma, t.id), upd, 'changed') : [];
  res.json({
    message: msg + (due ? ` · ค้างชำระ ${money(due)}` : '') + (b.ota ? ` · แก้ยอด ${b.ota.channel} ให้ตรงกับที่ได้รับด้วย` : '') + (docs.length ? ` · ปรับใบเสร็จ ${docs.length} ฉบับ` : '') + (sent.length ? ' · แจ้งลูกค้าทาง ' + channelsText(sent) : ''),
    booking: await detail(req, upd),
  });
}));

// รายการเสริม (Admin): { add: [{ key?, name, price, per, qty, room? }], remove: [id], notify }
// key = จากเมนู (settings.extras แก้ราคาได้) · ไม่มี key = พิมพ์ชื่อ/ราคาเอง · room = ห้องที่ขอ (คิดในบิลของห้องนั้น · หลายห้องต้องระบุ)
// set: [{ id, room }] = ระบุ/ย้ายห้องของรายการที่มีอยู่แล้ว (ยอดรวมเท่าเดิม)
r.post('/bookings/:id/extras', requireActive, requirePerm('bookings_manage'), admin, ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t), b = await getBooking(req), d = req.body || {};
  // เช็คเอาท์แล้วก็เพิ่มได้ (เช่น ลืมคิดเงิน) · ยอดที่เพิ่มเป็นยอดค้างชำระ รับเงินที่ POST /payments
  if (b.status === 'cancelled') throw bad(`แก้รายการเสริมไม่ได้ในสถานะ "${BK[b.status]}"`);
  const old = b.extras || [], rm = (Array.isArray(d.remove) ? d.remove : []).map(String), gone = old.filter((x) => rm.includes(x.id));
  if (gone.length !== rm.length) throw bad('ไม่พบรายการเสริมนี้ในการจอง (อาจถูกเอาออกไปแล้ว)');
  if (gone.length && b.status === 'paid_review') throw bad('ตรวจสลิปและยืนยันการจองก่อน แล้วค่อยเอารายการเสริมออก (เพื่อให้บันทึกเงินที่ลูกค้าโอนมาครบ)');
  const add = adminExtras(s, d.add, { nights: Math.max(1, diffDays(b.checkin, b.checkout)), items: b.items, by: req.user.name });
  const moved = (Array.isArray(d.set) ? d.set : []).map((m) => {
    const x = old.find((y) => y.id === String(m?.id) && !gone.includes(y));
    if (!x) throw bad('ไม่พบรายการเสริมนี้ในการจอง (อาจถูกเอาออกไปแล้ว)');
    if (!b.items.some((i) => i.id === m.room)) throw bad('ไม่พบห้องที่เลือกในการจองนี้');
    return { ...x, room: m.room, was: x.room };
  }).filter((x) => x.room !== x.was);
  if (!add.length && !gone.length && !moved.length) throw bad('เลือกรายการเสริมที่จะเพิ่ม');
  const ctx = await loadCtx(prisma, t.id), noOf = b.items.length > 1 && ((id) => { const i = b.items.find((y) => y.id === id); return i?.roomId ? roomNo(ctx, i.roomId) : ''; });
  const extras = [...old.filter((x) => !gone.includes(x)).map((x) => { const m = moved.find((y) => y.id === x.id); return m ? { ...x, room: m.room } : x; }), ...add];
  if (extras.length > 50) throw bad('รายการเสริมได้ไม่เกิน 50 รายการต่อการจอง');
  const total = b.total + extrasSum(add) - extrasSum(gone), paid = paidSum(b), due = Math.max(0, total - paid), over = Math.max(0, paid - total);
  const deposit = b.status === 'pending_payment' && b.source === 'web' ? Math.round((total * s.depositPct) / 100) : b.deposit;
  const nb = { items: b.items, total, discount: b.discount, extras };
  const msg = [add.length && `เพิ่มรายการเสริม: ${extrasTxt(add, noOf)}`, gone.length && `เอารายการเสริมออก: ${extrasTxt(gone, noOf)}`, moved.length && `ระบุห้องของรายการเสริม: ${extrasTxt(moved, noOf)}`].filter(Boolean).join(' · ')
    + (total !== b.total ? ` · ยอดรวม ${money(b.total)} → ${money(total)}` : '') + (over ? ` · ชำระเกิน ${money(over)} (คืนลูกค้า)` : '');
  let hist = histAdd(b, req.user, msg);
  const docs = retotalDocs(b, nb, req.user, true), fixed = docs.filter((x, k) => x !== b.docs[k]).length;
  if (fixed) hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามรายการเสริม · ${docsTxt(b, docs)}` }, ...hist];
  const upd = await save(b, { extras, total, deposit, docs, hist });
  const sent = d.notify ? await notifyGuest(prisma, t, ctx, upd, 'extras') : [];
  res.json({
    message: msg + (due ? ` · ค้างชำระ ${money(due)}` : '') + (fixed ? ` · ปรับใบเสร็จ ${fixed} ฉบับ` : '') + (sent.length ? ' · แจ้งลูกค้าทาง ' + channelsText(sent) : ''),
    booking: await detail(req, upd),
  });
}));

// ยอดของการจองที่มาจาก OTA (Admin): { channel, ref, mode, gross, net, replace } · channel ว่าง = ไม่ใช่การจองจาก OTA แล้ว
// ค่าห้องปรับเป็นยอดที่ลูกค้าจ่าย (gross) ใบเสร็จที่ออกแล้วปรับตาม · net = ที่พักได้รับจริง ใส่/แก้ทีหลังได้ แม้เช็คเอาท์แล้ว
// replace = เงินที่เคยบันทึกรับไว้ซ้ำกับที่จ่ายผ่าน OTA ให้ตัดออก (ไม่นับซ้ำ)
r.post('/bookings/:id/ota-pay', requireActive, requirePerm('bookings_manage'), admin, ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {}, old = b.ota || null, off = !d.channel;
  const kept = b.status === 'cancelled' && b.noRefund;
  if (!['confirmed', 'checked_in', 'checked_out'].includes(b.status) && !kept) throw bad(`แก้ยอด OTA ไม่ได้ในสถานะ "${BK[b.status]}"`);
  const { ota = null, err } = off ? {} : otaInput(d, CHANNELS);
  if (err) throw bad(err);
  if (ota && old?.files?.length) ota.files = old.files; // หลักฐานราคาที่แนบไว้
  if (off && !old) throw bad('การจองนี้ไม่ได้มาจาก OTA');
  if (kept && (off || !old || ota.gross !== old.gross || ota.mode !== old.mode || ota.channel !== old.channel)) throw bad('การจองที่ยกเลิกแล้ว แก้ได้เฉพาะยอดที่ที่พักได้รับและเลขที่จอง');
  if (ota && old && ['channel', 'ref', 'mode', 'gross', 'net'].every((k) => ota[k] === old[k])) throw bad('ไม่มีการเปลี่ยนแปลง');
  const ext = extrasSum(b.extras), rooms = b.total - ext;
  // แก้ยอด = ยอดใหม่ + คืนที่อยู่ต่อซึ่งจ่ายกับที่พักเอง · ยอด OTA เท่าเดิม = ค่าห้องเท่าเดิม · ใส่ครั้งแรก = ใช้ยอดใน OTA ทั้งหมด
  const next = off || ota.gross === old?.gross ? rooms : ota.gross + (old ? Math.max(0, rooms - old.gross) : 0);
  const total = next + ext, reprice = next !== rooms || (!!b.discount && !old && !off);
  const items = reprice ? splitBy(next, b.items.map((i) => i.total)).map((v, k) => ({ ...b.items[k], total: v })) : b.items, discount = reprice ? null : b.discount;
  const mine = (b.pays || []).find((p) => p.kind === 'ota');
  let pays = (b.pays || []).filter((p) => p.kind !== 'ota'), cut = 0;
  if (ota?.mode === 'prepaid' && !kept) {
    // เงินที่บันทึกรับเอง + จ่ายผ่าน OTA ต้องไม่เกินยอดรวม
    const mineSum = pays.reduce((a, p) => a + p.amount, 0);
    let over = Math.min(mineSum, mineSum + ota.gross - total);
    if (over > 0 && !d.replace) throw bad(`บันทึกรับชำระไว้แล้ว ${money(mineSum)} ซ้ำกับที่จ่ายผ่าน ${ota.channel} · ยืนยันให้ตัดรายการเดิมออกก่อน`);
    cut = Math.max(0, over);
    let slip = mine?.slip || null;
    pays = pays.map((p) => { const x = Math.min(p.amount, Math.max(0, over)); over -= x; if (x === p.amount && p.slip) slip ||= p.slip; return { ...p, amount: p.amount - x }; }).filter((p) => p.amount > 0 || p.back);
    pays = [{ ...(mine || otaPay(ota)), amount: ota.gross, via: ota.channel, ...(slip ? { slip } : {}) }, ...pays];
  } else if (kept) pays = b.pays;
  const paid = paidSum({ pays }), over = kept ? 0 : Math.max(0, paid - total);
  const nb = { items, total, discount, extras: b.extras };
  const msg = (off ? `เอาข้อมูล ${old.channel} ออกจากการจอง` : (old ? 'แก้ยอด ' : 'จองผ่าน ') + otaTxt(ota))
    + (total !== b.total ? ` · ยอดรวม ${money(b.total)} → ${money(total)}` : '') + (cut ? ` · ตัดรายการรับชำระที่ซ้ำ ${money(cut)}` : '') + (over ? ` · ชำระเกิน ${money(over)}` : '');
  let hist = histAdd(b, req.user, msg);
  const docs = retotalDocs(b, nb, req.user, true), fixed = docs.filter((x, k) => x !== b.docs[k]).length;
  if (fixed) hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามยอด OTA · ${docsTxt(b, docs)}` }, ...hist];
  await prisma.$transaction([
    ...(reprice ? items.map((i) => prisma.bookingItem.update({ where: { id: i.id }, data: { total: i.total } })) : []),
    prisma.booking.update({ where: { id: b.id }, data: { ota: ota || Prisma.DbNull, total, pays, docs, hist, ...(reprice && b.discount ? { discount: Prisma.DbNull } : {}) } }),
  ]);
  if (off) await dropOtaFiles(prisma, req.tenant.id, old.files);
  const upd = await getBooking(req);
  res.json({ message: msg + (balanceDue(upd) ? ` · ค้างชำระ ${money(balanceDue(upd))}` : '') + (fixed ? ` · ปรับใบเสร็จ ${fixed} ฉบับ` : ''), booking: await detail(req, upd) });
}));

// หลักฐานราคาจาก OTA (ภาพหน้ารายละเอียดราคา) · เพิ่ม = พนักงานที่จัดการการจอง · ลบ = Admin
r.post('/bookings/:id/ota-files', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req);
  if (!b.ota) throw bad('การจองนี้ไม่ได้มาจาก OTA');
  if ((b.ota.files?.length || 0) >= OTA_FILE_MAX) throw bad(`แนบหลักฐานราคาได้ไม่เกิน ${OTA_FILE_MAX} รูป`);
  const { files, undo } = await storeOtaFiles(prisma, req.tenant.id, [req.body?.photo], req.user.name, today());
  let upd;
  try { upd = await save(b, { ota: { ...b.ota, files: [...(b.ota.files || []), ...files] }, hist: histAdd(b, req.user, `แนบหลักฐานราคา ${b.ota.channel}`) }); } catch (e) { await undo(); throw e; }
  res.json({ message: 'แนบหลักฐานราคาแล้ว', booking: await detail(req, upd) });
}));
r.delete('/bookings/:id/ota-files/:fid', requireActive, requirePerm('bookings_manage'), admin, ah(async (req, res) => {
  const b = await getBooking(req), hit = (b.ota?.files || []).filter((f) => f.id === req.params.fid);
  if (!hit.length) throw notFound('ไม่พบหลักฐานราคา');
  const upd = await save(b, { ota: { ...b.ota, files: b.ota.files.filter((f) => !hit.includes(f)) }, hist: histAdd(b, req.user, `ลบหลักฐานราคา ${b.ota.channel}`) });
  await dropOtaFiles(prisma, req.tenant.id, hit);
  res.json({ message: 'ลบหลักฐานราคาแล้ว', booking: await detail(req, upd) });
}));

// ประวัติ: ยอดของแต่ละบิลที่ปรับ เช่น "RC6912-0001 ฿3,000 → ฿4,500"
const docsTxt = (b, docs) => docs.map((x, k) => [x, b.docs[k]]).filter(([x, o]) => x !== o).map(([x, o]) => `${x.no} ${money(o.total)} → ${money(x.total)}`).join(', ');

async function autoAssign(ctx, b) {
  const used = b.items.map((i) => i.roomId).filter(Boolean);
  const updates = [];
  for (const it of b.items) {
    if (it.roomId) continue;
    const f = freeRooms(ctx, it.typeId, b.checkin, b.checkout, b.id).find((n) => !used.includes(n.id));
    if (!f) throw bad('ไม่มีห้องว่างให้จัดใน ' + (ctx.typeById.get(it.typeId) || {}).name);
    used.push(f.id); it.roomId = f.id;
    updates.push(prisma.bookingItem.update({ where: { id: it.id }, data: { roomId: f.id } }));
  }
  if (updates.length) await prisma.$transaction(updates);
}

// เช็คอิน: กรอกบัตร + รับชำระส่วนที่เหลือ + รับเงินประกัน
// ---------- อยู่ต่อ / เพิ่มคืน (หลังวันออก และ/หรือ ก่อนวันเข้า) ----------
// { checkout?, checkin?, items: [{ typeId, roomId, extra? }], pay: { amount, method, slip }, preview }
// checkin (ก่อนวันเข้าเดิม) = ลูกค้าขอเข้าพักเร็วขึ้น · ใช้ได้เฉพาะการจองที่ยังไม่เช็คอิน
// ห้องเดิมว่างคืนที่เพิ่ม → พักห้องเดิม · ไม่ว่าง → เลือกห้องใหม่ (หมวดใดก็ได้) ที่ว่างตั้งแต่วันย้าย (วันนี้ / วันเช็คอินใหม่) ถึงวันออกใหม่
// คืนที่เพิ่มคิดราคาของหมวดที่พัก (แก้ได้ทีละห้อง) · คืนเดิมราคาเดิม · ใบเสร็จที่ออกแล้วปรับยอดตาม (เลขเดิม บันทึกการแก้ไข)
r.post('/bookings/:id/extend', requireActive, requirePerm('bookings_manage'), freshOta, ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (!['confirmed', 'checked_in'].includes(b.status)) throw bad('เพิ่มคืนได้เฉพาะการจองที่ยืนยันแล้ว หรือแขกที่เข้าพักอยู่');
  const oldCi = b.checkin, oldCo = b.checkout;
  const ci = d.checkin ? String(d.checkin) : oldCi, co = d.checkout ? String(d.checkout) : oldCo;
  if (!isDate(co) || co < oldCo) throw bad('เลือกวันเช็คเอาท์ใหม่ให้หลัง ' + th(oldCo));
  if (!isDate(ci) || ci > oldCi) throw bad('วันเข้าพักใหม่ต้องไม่หลัง ' + th(oldCi));
  if (ci < oldCi) {
    if (b.status === 'checked_in') throw bad('แขกเข้าพักแล้ว เพิ่มคืนก่อนวันเข้าพักไม่ได้');
    const minDay = bookDay(settingsOf(req.tenant).lateUntil);
    if (ci < minDay) throw bad('วันเข้าพักต้องไม่ก่อน ' + th(minDay));
  }
  const before = diffDays(ci, oldCi), after = diffDays(oldCo, co), add = before + after;
  if (!add) throw bad('เลือกวันเช็คอินที่เร็วขึ้น หรือวันเช็คเอาท์ที่หลังวันออกเดิม');
  if (add > 60) throw bad('เพิ่มได้ครั้งละไม่เกิน 60 คืน');
  const ctx = await loadCtx(prisma, req.tenant.id, { from: ci, to: co });
  const d0 = today();
  const from = b.status === 'checked_in' ? (d0 > oldCi ? (d0 < oldCo ? d0 : oldCo) : oldCi) : ci; // วันที่ย้ายเข้าห้องใหม่ (ถ้าต้องย้าย)
  // ราคา / ห้องว่าง เฉพาะคืนที่เพิ่ม (ก่อนวันเข้าเดิม + หลังวันออกเดิม)
  const addRanges = [...(before ? [[ci, oldCi]] : []), ...(after ? [[oldCo, co]] : [])];
  const addPrice = (x) => addRanges.reduce((a, [f, t]) => a + priceRange(ctx, x, f, t), 0);
  const freeAdded = (typeId, roomId) => addRanges.every(([f, t]) => freeRooms(ctx, typeId, f, t, b.id).some((n) => n.id === roomId));
  const inp = Array.isArray(d.items) ? d.items : [];
  const roomOpt = (n) => ({ id: n.id, number: n.number, floor: n.floor });
  const typeOpts = ctx.roomTypes.filter((x) => x.active || b.items.some((i) => i.typeId === x.id)).map((x) => ({
    id: x.id, name: x.name, extra: addPrice(x),
    rooms: freeRooms(ctx, x.id, from, co, b.id).map(roomOpt),
  }));
  const plan = b.items.map((it, k) => {
    const x = inp[k] || {};
    const sameFree = !!it.roomId && freeAdded(it.typeId, it.roomId);
    const typeId = x.typeId ? String(x.typeId) : it.typeId;
    const roomId = x.roomId ? String(x.roomId) : typeId === it.typeId && sameFree ? it.roomId : null;
    const t = ctx.typeById.get(typeId);
    const calc = t ? addPrice(t) : 0;
    const extra = x.extra !== undefined && x.extra !== '' && Number.isFinite(+x.extra) ? Math.max(0, Math.round(+x.extra)) : calc;
    return { it, k, sameFree, typeId, roomId, calc, extra, moved: roomId !== it.roomId || typeId !== it.typeId };
  });
  const addSum = plan.reduce((a, p) => a + p.extra, 0);
  const extras = extrasAt(b.extras, diffDays(ci, co)), extAdd = extrasSum(extras) - extrasSum(b.extras); // รายการเสริมที่คิดต่อคืน
  const total = b.total + addSum + extAdd;
  const paid = paidSum(b), dueNew = Math.max(0, total - paid);
  const nb = { items: b.items.map((i, k) => ({ ...i, total: i.total + plan[k].extra })), total, extras }, docs = retotal(b, nb);
  const view = {
    checkin: ci, oldCheckin: oldCi, checkout: co, oldCheckout: oldCo, add, before, after, nights: diffDays(ci, co), from, typeOpts,
    items: plan.map((p) => ({
      id: p.it.id, typeId: p.it.typeId, typeName: typeName(ctx, p.it.typeId), roomId: p.it.roomId, roomNo: roomNo(ctx, p.it.roomId), sameFree: p.sameFree,
      pick: { typeId: p.typeId, roomId: p.roomId, typeName: typeName(ctx, p.typeId), roomNo: p.roomId ? roomNo(ctx, p.roomId) : '' }, calc: p.calc, extra: p.extra,
    })),
    addSum, extAdd, oldTotal: b.total, total, paid, due: dueNew, docs,
  };
  if (d.preview) return res.json(view);

  // ตรวจจริงก่อนบันทึก
  for (const p of plan) {
    const t = ctx.typeById.get(p.typeId);
    if (!t) throw bad('ไม่พบหมวดห้องที่เลือก');
    if (!p.roomId) throw bad(p.it.roomId ? `ห้อง ${roomNo(ctx, p.it.roomId)} ไม่ว่างคืนที่เพิ่ม · เลือกห้องใหม่` : 'เลือกเลขห้องสำหรับคืนที่เพิ่ม');
    if (ctx.roomById.get(p.roomId)?.typeId !== p.typeId) throw bad('ห้องที่เลือกไม่อยู่ในหมวดนี้');
    if (p.moved && !freeRooms(ctx, p.typeId, from, co, b.id).some((n) => n.id === p.roomId)) throw bad(`ห้อง ${roomNo(ctx, p.roomId)} ไม่ว่างช่วง ${th(from)} – ${th(co)}`);
  }
  const ids = plan.map((p) => p.roomId);
  if (ids.some((x, i) => ids.indexOf(x) !== i)) throw bad('เลือกห้องซ้ำกัน');
  if (d.pay?.amount && !can(req.user, 'payments')) throw forbidden('ไม่มีสิทธิ์รับชำระเงิน');
  const payAmt = Math.min(int(d.pay?.amount), dueNew);
  if (d.pay?.amount && payAmt <= 0) throw bad('ไม่มียอดค้างชำระให้รับ');

  const movedTxt = plan.filter((p) => p.moved).map((p) => `${p.it.roomId ? roomNo(ctx, p.it.roomId) : 'ยังไม่จัด'} → ${roomNo(ctx, p.roomId)}${p.typeId !== p.it.typeId ? ` (${typeName(ctx, p.typeId)})` : ''}`);
  const custom = plan.some((p) => p.extra !== p.calc);
  const whatTxt = [before && `เข้าพักเร็วขึ้น +${before} คืน: เช็คอิน ${th(oldCi)} → ${th(ci)}`, after && `อยู่ต่อ +${after} คืน: เช็คเอาท์ ${th(oldCo)} → ${th(co)}`].filter(Boolean).join(' · ');
  let hist = histAdd(b, req.user, whatTxt
    + (movedTxt.length ? ` · ย้ายห้อง ${movedTxt.join(', ')}${b.status === 'checked_in' ? ` ตั้งแต่ ${th(from)}` : ''} (ห้องเดิมไม่ว่าง/ขอเปลี่ยน)` : '')
    + ` · ค่าห้องเพิ่ม ${money(addSum)}${custom ? ' (กำหนดราคาเอง)' : ''}${extAdd ? ` · รายการเสริมต่อคืน +${money(extAdd)}` : ''} · ยอดรวม ${money(b.total)} → ${money(total)}`);
  const pays = [...(b.pays || [])];
  if (payAmt > 0) {
    const method = PM[d.pay.method] ? d.pay.method : 'cash';
    pays.push(payBy(req, payAmt, method, 'counter', slipOf(d.pay.slip)));
    hist = [{ ...hist[0], out: undefined, at: today(), by: req.user.name, text: `รับชำระส่วนที่เพิ่มคืน ${money(payAmt)} (${PM[method]})` }, ...hist];
  }
  // ใบเสร็จที่ออกแล้ว: ปรับยอดตามการอยู่ต่อ (เลขเดิม)
  const newDocs = retotalDocs(b, nb, req.user);
  if (newDocs.length) hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามการเพิ่มคืน · ${docsTxt(b, newDocs)}` }, ...hist];

  await prisma.$transaction(plan.map((p) => prisma.bookingItem.update({ where: { id: p.it.id }, data: { typeId: p.typeId, roomId: p.roomId, total: p.it.total + p.extra } })));
  // เข้าพักเร็วขึ้น: เตือนก่อนเข้าพักใหม่ตามวันใหม่ · แจ้งลูกค้าได้ (วันเข้าพักเปลี่ยน)
  const upd = await save(b, { checkin: ci, checkout: co, total, extras, pays, docs: newDocs, hist, ...(before ? { reminded: false } : {}) });
  const sent = before && d.notify ? await notifyGuest(prisma, req.tenant, await loadCtx(prisma, req.tenant.id, { from: ci, to: co }), upd, 'changed') : [];
  res.json({
    message: `เพิ่ม ${add} คืน · เข้าพัก ${th(ci)} – ${th(co)}` + (movedTxt.length ? ` · ย้ายห้อง ${movedTxt.join(', ')}` : '') + ` · ค่าห้องเพิ่ม ${money(addSum)}` + (extAdd ? ` · รายการเสริม +${money(extAdd)}` : '')
      + (payAmt ? ` · รับชำระ ${money(payAmt)}` : balanceDue(upd) ? ` · ค้างชำระ ${money(balanceDue(upd))}` : '') + (newDocs.length ? ` · ปรับใบเสร็จ ${newDocs.length} ฉบับ` : '')
      + (sent.length ? ' · แจ้งลูกค้าทาง ' + channelsText(sent) : ''),
    booking: await detail(req, upd),
  });
}));

// ---------- เลื่อนวันเข้าพัก (ก่อนเช็คอิน) ----------
// { checkin, checkout, items: [{ typeId, roomId, total? }], reason, notify, preview }
// ใช้ได้ทั้งการจองหน้าเคาน์เตอร์และที่ลูกค้าจองเองทางเว็บ · ห้องเดิมว่างช่วงใหม่ → ใช้ห้องเดิม · ไม่ว่าง → เลือกห้อง/หมวดใหม่ที่ว่างตลอดช่วง
// ค่าห้องคิดใหม่ตามราคารายวันของช่วงใหม่ (แก้ได้ทีละห้อง) · ส่วนลดคิดใหม่ · ใบเสร็จที่ออกแล้วปรับตาม (เลขเดิม บันทึกการแก้ไข)
r.post('/bookings/:id/dates', requireActive, requirePerm('bookings_manage'), freshOta, ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t), b = await getBooking(req), d = req.body || {};
  if (b.status === 'checked_in') throw bad('แขกเข้าพักอยู่แล้ว เลื่อนวันเข้าพักไม่ได้ · ใช้ "อยู่ต่อ / เพิ่มคืน" หรือเปลี่ยนห้องแทน');
  if (!['pending_payment', 'paid_review', 'confirmed'].includes(b.status)) throw bad(`เลื่อนวันไม่ได้ในสถานะ "${BK[b.status]}"`);
  const ci = String(d.checkin || ''), co = String(d.checkout || ''), minDay = bookDay(s.lateUntil);
  if (!isDate(ci) || !isDate(co) || co <= ci) throw bad('เลือกวันเข้าพัก / วันออกให้ถูกต้อง');
  if (ci < minDay) throw bad('วันเข้าพักต้องไม่ก่อน ' + th(minDay));
  const nights = diffDays(ci, co);
  if (nights > 90) throw bad('พักได้ไม่เกิน 90 คืนต่อการจอง');
  const ctx = await loadCtx(prisma, t.id);
  const inp = Array.isArray(d.items) ? d.items : [];
  const roomOpt = (n) => ({ id: n.id, number: n.number, floor: n.floor });
  const free = new Map(); // ห้องว่างช่วงใหม่ของแต่ละหมวด (ไม่นับการจองนี้)
  const freeOf = (typeId) => { if (!free.has(typeId)) free.set(typeId, freeRooms(ctx, typeId, ci, co, b.id)); return free.get(typeId); };
  const typeOpts = ctx.roomTypes.filter((x) => x.active || b.items.some((i) => i.typeId === x.id)).map((x) => ({
    id: x.id, name: x.name, price: priceRange(ctx, x, ci, co), rooms: freeOf(x.id).map(roomOpt),
  }));
  const plan = b.items.map((it, k) => {
    const x = inp[k] || {};
    const sameFree = !!it.roomId && freeOf(it.typeId).some((n) => n.id === it.roomId);
    const typeId = x.typeId ? String(x.typeId) : it.typeId;
    const roomId = x.roomId ? String(x.roomId) : typeId === it.typeId && sameFree ? it.roomId : null;
    const tp = ctx.typeById.get(typeId);
    const calc = b.ota ? it.total : tp ? priceRange(ctx, tp, ci, co) : 0; // จองผ่าน OTA = คงราคาที่ขายใน OTA (แก้ยอดที่ /ota-pay)
    const total = x.total !== undefined && x.total !== null && x.total !== '' && Number.isFinite(+x.total) ? Math.max(0, Math.round(+x.total)) : calc;
    return { it, typeId, roomId, sameFree, calc, total, moved: roomId !== it.roomId || typeId !== it.typeId };
  });
  const sub = plan.reduce((a, p) => a + p.total, 0);
  const discount = b.discount ? calcDiscount(b.discount, sub, nights, plan.length) : null;
  const extras = extrasAt(b.extras, nights), extOld = extrasSum(b.extras), extNew = extrasSum(extras); // ต่อคืน = คิดตามจำนวนคืนใหม่
  const total = Math.max(0, sub - (discount?.amount || 0)) + extNew;
  const paid = paidSum(b), due = Math.max(0, total - paid), over = Math.max(0, paid - total);
  // รอลูกค้าโอนมัดจำทางเว็บ: มัดจำคิดใหม่ตามยอดใหม่ · อื่น ๆ คงยอดมัดจำเดิม (ชำระไปแล้ว)
  const deposit = b.status === 'pending_payment' && b.source === 'web' ? Math.round((total * s.depositPct) / 100) : b.deposit;
  const nb = { items: b.items.map((i, k) => ({ ...i, total: plan[k].total })), total, discount, extras }, docs = retotal(b, nb);
  const view = {
    checkin: ci, checkout: co, oldCheckin: b.checkin, oldCheckout: b.checkout, nights, oldNights: diffDays(b.checkin, b.checkout), minDay, typeOpts,
    items: plan.map((p) => ({
      id: p.it.id, typeId: p.it.typeId, typeName: typeName(ctx, p.it.typeId), roomId: p.it.roomId, roomNo: roomNo(ctx, p.it.roomId), oldTotal: p.it.total, sameFree: p.sameFree,
      pick: { typeId: p.typeId, roomId: p.roomId, typeName: typeName(ctx, p.typeId), roomNo: p.roomId ? roomNo(ctx, p.roomId) : '' }, calc: p.calc, total: p.total,
    })),
    sub, discount, extOld, extNew, oldTotal: b.total, total, paid, due, over, deposit, oldDeposit: b.deposit, docs,
  };
  if (d.preview) return res.json(view);

  // ตรวจจริงก่อนบันทึก
  for (const p of plan) {
    if (!ctx.typeById.get(p.typeId)) throw bad('ไม่พบหมวดห้องที่เลือก');
    if (!p.roomId) {
      if (p.it.roomId) throw bad(`ห้อง ${roomNo(ctx, p.it.roomId)} ไม่ว่างช่วง ${th(ci)} – ${th(co)} · เลือกห้องใหม่`);
      if (p.typeId !== p.it.typeId) throw bad('เลือกเลขห้องในหมวด ' + typeName(ctx, p.typeId));
      continue;
    }
    if (ctx.roomById.get(p.roomId)?.typeId !== p.typeId) throw bad('ห้องที่เลือกไม่อยู่ในหมวดนี้');
    if (!freeOf(p.typeId).some((n) => n.id === p.roomId)) throw bad(`ห้อง ${roomNo(ctx, p.roomId)} ไม่ว่างช่วง ${th(ci)} – ${th(co)}`);
  }
  const ids = plan.map((p) => p.roomId).filter(Boolean);
  if (ids.some((x, i) => ids.indexOf(x) !== i)) throw bad('เลือกห้องซ้ำกัน');
  // รายการที่ยังไม่จัดห้อง: หมวดนั้นต้องยังมีห้องว่างพอในช่วงใหม่
  for (const typeId of new Set(plan.filter((p) => !p.roomId).map((p) => p.typeId))) {
    const need = plan.filter((p) => !p.roomId && p.typeId === typeId).length;
    if (freeOf(typeId).filter((n) => !ids.includes(n.id)).length < need) throw bad(`${typeName(ctx, typeId)} ว่างไม่พอช่วง ${th(ci)} – ${th(co)}`);
  }
  const dateCh = ci !== b.checkin || co !== b.checkout;
  if (!dateCh && !plan.some((p) => p.moved || p.total !== p.it.total)) throw bad('ไม่มีการเปลี่ยนแปลง');
  const reason = str(d.reason, 300);

  const movedTxt = plan.filter((p) => p.moved).map((p) => `${p.it.roomId ? roomNo(ctx, p.it.roomId) : 'ยังไม่จัด'} → ${p.roomId ? roomNo(ctx, p.roomId) : 'ยังไม่จัด'}${p.typeId !== p.it.typeId ? ` (${typeName(ctx, p.typeId)})` : ''}`);
  const custom = plan.some((p) => p.total !== p.calc);
  const range = (a, z) => `${th(a)} – ${th(z)} (${diffDays(a, z)} คืน)`;
  const msg = (dateCh ? `เลื่อนวันเข้าพัก: ${range(b.checkin, b.checkout)} → ${range(ci, co)}` : 'เปลี่ยนห้อง/ราคาของการจอง')
    + (movedTxt.length ? ` · ห้อง ${movedTxt.join(', ')}` : '')
    + (total !== b.total ? ` · ยอดรวม ${money(b.total)} → ${money(total)}${custom ? ' (กำหนดราคาเอง)' : ''}` : ' · ยอดรวมเท่าเดิม')
    + (over ? ` · ชำระเกิน ${money(over)} (คืนลูกค้า)` : '')
    + (reason ? ` · เหตุผล: ${reason}` : '');
  let hist = histAdd(b, req.user, msg);
  const newDocs = retotalDocs(b, nb, req.user);
  if (newDocs.length) hist = [{ ...hist[0], out: undefined, text: `ปรับเอกสารตามการเลื่อนวัน · ${th(ci)} – ${th(co)} · ${docsTxt(b, newDocs)}` }, ...hist];

  await prisma.$transaction(plan.map((p) => prisma.bookingItem.update({ where: { id: p.it.id }, data: { typeId: p.typeId, roomId: p.roomId, total: p.total } })));
  const upd = await save(b, {
    checkin: ci, checkout: co, total, extras, deposit, docs: newDocs, hist,
    discount: discount || (b.discount ? Prisma.DbNull : undefined),
    ...(ci !== b.checkin ? { reminded: false } : {}),
  });
  const sent = d.notify === false ? [] : await notifyGuest(prisma, t, await loadCtx(prisma, t.id), upd, 'changed');
  res.json({
    message: (dateCh ? `เลื่อนวันเข้าพักเป็น ${th(ci)} – ${th(co)}` : 'บันทึกการเปลี่ยนแปลงแล้ว') + (movedTxt.length ? ` · ห้อง ${movedTxt.join(', ')}` : '')
      + (total !== b.total ? ` · ยอดรวม ${money(total)}` : '') + (balanceDue(upd) ? ` · ค้างชำระ ${money(balanceDue(upd))}` : '') + (over ? ` · ชำระเกิน ${money(over)}` : '')
      + (newDocs.length ? ` · ปรับใบเสร็จ ${newDocs.length} ฉบับ` : '') + (sent.length ? ' · แจ้งลูกค้าทาง ' + channelsText(sent) : ''),
    booking: await detail(req, upd),
  });
}));

r.post('/bookings/:id/checkin', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (b.status !== 'confirmed') throw bad('เช็คอินได้เฉพาะการจองที่ยืนยันแล้ว');
  if (b.checkin > today()) throw bad('ยังไม่ถึงวันเช็คอิน (' + th(b.checkin) + ')');
  // บัตรผู้เข้าพักตามที่ที่พักตั้งไว้: required = ต้องกรอก · optional = ไม่กรอกก็ได้ (กรอกต้องถูกต้อง) · off = ไม่เก็บเลย
  const idMode = settingsOf(req.tenant).guestId;
  const idType = d.idType === 'passport' ? 'passport' : 'thai';
  const hasId = idMode !== 'off' && String(d.idcard || '').trim() !== '';
  if (idMode === 'required' || hasId) { const idErr = idCheck(idType, d.idcard); if (idErr) throw bad(idErr); }
  // รูปบัตร/พาสปอร์ต (ไม่บังคับ · ไม่เก็บเมื่อปิดไว้) — ตรวจก่อนบันทึกการเช็คอิน
  const photos = idMode === 'off' ? [] : (Array.isArray(d.idPhotos) ? d.idPhotos : []).filter(Boolean);
  if (photos.length > ID_PHOTO_MAX) throw bad(`แนบรูปบัตรได้ไม่เกิน ${ID_PHOTO_MAX} รูป`);
  const parsed = photos.map(parseIdPhoto);
  const pays = [...(b.pays || [])];
  const due = balanceDue(b), payRoom = due > 0 && !!d.payNow && can(req.user, 'payments'), pm = PM[d.pm] ? d.pm : 'cash';
  if (payRoom) pays.push(payBy(req, due, pm, 'counter', slipOf(d.slip)));
  let keyDep = b.keyDep;
  if (keyDep?.amount && keyDep.status === 'none') {
    // เงินประกันแบบโอนต้องมีสลิป · kdSame = โอนมาพร้อมค่าห้องในสลิปเดียว (เก็บกับรายการค่าห้อง)
    const kdm = PM[d.kdm] ? d.kdm : 'cash', same = kdm === 'transfer' && !!d.kdSame && payRoom && pm === 'transfer', kdSlip = kdm === 'transfer' && !same ? slipOf(d.kdSlip) : null;
    if (d.kdm !== 'waived' && kdm === 'transfer' && !(same ? slipOf(d.slip) : kdSlip)) throw bad(`แนบสลิปการโอน${same ? 'ค่าห้องและ' : ''}${keyDep.label}ก่อนยืนยันเช็คอิน`);
    keyDep = d.kdm === 'waived' ? { ...keyDep, status: 'waived' } : { ...keyDep, status: 'held', collect: { method: kdm, at: today(), ...who(req), ...(kdSlip ? { slip: kdSlip } : {}) } };
  }
  const ctx = await loadCtx(prisma, req.tenant.id);
  await autoAssign(ctx, b);
  const upd = await save(b, {
    status: 'checked_in', pays, keyDep,
    ...(hasId ? {
      idType,
      idcard: idType === 'thai' ? String(d.idcard).replace(/\D/g, '') : str(d.idcard, 20).toUpperCase(),
      idname: str(d.idname || b.name, 120), nation: str(d.nation || 'ไทย', 60),
    } : {}),
    hist: histAdd(b, req.user, 'เช็คอิน' + (parsed.length ? ` · แนบรูปบัตร ${parsed.length} รูป` : '')),
  });
  if (parsed.length) await addIdPhotos(prisma, req.tenant.id, b.id, parsed, req.user.name);
  const rooms = upd.items.map((i) => roomNo(ctx, i.roomId)).join(', ');
  res.json({ message: `เช็คอินแล้ว · ห้อง ${rooms}` + (keyDep?.status === 'held' ? ` · รับ${keyDep.label} ${money(keyDep.amount)}` : ''), booking: await detail(req, upd) });
}));

// เช็คเอาท์: รับยอดค้าง + คืนเงินประกัน (ไม่บังคับ)
r.post('/bookings/:id/checkout', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (b.status !== 'checked_in') throw bad('เช็คเอาท์ได้เฉพาะแขกที่เข้าพักอยู่');
  const pays = [...(b.pays || [])];
  const due = balanceDue(b);
  if (due && d.payDue && can(req.user, 'payments')) pays.push(payBy(req, due, PM[d.pm] ? d.pm : 'cash', 'counter', slipOf(d.slip)));
  let keyDep = b.keyDep, extra = '';
  if (keyDep?.status === 'held' && d.refund && can(req.user, 'deposit')) {
    const deduct = Math.min(keyDep.amount, Math.max(0, int(d.deduct)));
    if (deduct && !str(d.reason)) throw bad('ระบุเหตุผลที่หักเงินประกัน');
    const method = PM[d.refundMethod] ? d.refundMethod : 'cash', slip = refundSlip(method, keyDep.amount - deduct, d.refundSlip);
    keyDep = { ...keyDep, status: 'refunded', refund: { amount: keyDep.amount - deduct, deduct, reason: str(d.reason), method, ...(slip ? { slip } : {}), at: today(), ...who(req) } };
    extra = ` · คืน${keyDep.label} ${money(keyDep.refund.amount)}`;
  }
  // เช็คเอาท์ก่อนวันออก: ย้ายวันออกเป็นวันนี้ → ห้องว่างทันที (ขายคืนนี้ได้) · ค่าห้องไม่เปลี่ยน · เก็บวันออกเดิมไว้ในประวัติ
  const d0 = today(), early = d0 < b.checkout;
  const hist = histAdd(b, req.user, (early ? `เช็คเอาท์ก่อนเวลา (กำหนดออกเดิม ${th(b.checkout)}) · ห้องว่างตั้งแต่วันนี้` : 'เช็คเอาท์') + extra);
  if (early) hist[0] = { ...hist[0], early: b.checkout };
  const upd = await save(b, { status: 'checked_out', pays, keyDep, hist, ...(early ? { checkout: d0 > b.checkin ? d0 : b.checkin } : {}) });
  res.json({ message: (early ? 'เช็คเอาท์ก่อนเวลาแล้ว · ห้องว่างทันที' : 'เช็คเอาท์แล้ว') + extra + (needRefund(upd) ? ` · ยังถือ${keyDep.label}ไว้` : '') + (balanceDue(upd) ? ' · ยังค้างชำระ ' + money(balanceDue(upd)) : ''), booking: await detail(req, upd) });
}));

// รูปบัตร/พาสปอร์ต: เพิ่ม / ลบ ภายหลัง
r.post('/bookings/:id/id-photos', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req);
  if (settingsOf(req.tenant).guestId === 'off') throw bad('ที่พักนี้ตั้งค่าไม่เก็บข้อมูลบัตรผู้เข้าพัก');
  const p = parseIdPhoto(req.body?.photo);
  if ((await countIdPhotos(prisma, b.id)) >= ID_PHOTO_MAX) throw bad(`แนบรูปบัตรได้ไม่เกิน ${ID_PHOTO_MAX} รูป`);
  await addIdPhotos(prisma, req.tenant.id, b.id, [p], req.user.name);
  const upd = await save(b, { hist: histAdd(b, req.user, 'แนบรูปบัตร/พาสปอร์ต') });
  res.json({ message: 'บันทึกรูปบัตรแล้ว', booking: await detail(req, upd) });
}));
r.delete('/bookings/:id/id-photos/:pid', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req);
  const n = await prisma.idPhoto.deleteMany({ where: { id: String(req.params.pid), bookingId: b.id, tenantId: req.tenant.id } });
  if (!n.count) throw notFound('ไม่พบรูปบัตร');
  const upd = await save(b, { hist: histAdd(b, req.user, 'ลบรูปบัตร/พาสปอร์ต') });
  res.json({ message: 'ลบรูปบัตรแล้ว', booking: await detail(req, upd) });
}));

// คืนเงินประกันภายหลังเช็คเอาท์ / ยกเลิก
// แก้ไข/เพิ่มบัญชีโอนคืนเงินประกัน (ว่างทั้งหมด = ลบ)
r.put('/bookings/:id/refund-acc', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req);
  if (!(b.keyDep?.amount > 0)) throw bad('การจองนี้ไม่มีเงินประกัน');
  const acc = refundAccOf(req.body);
  if (acc) { const e = refundAccErr(acc); if (e) throw bad(e); }
  const { refundAcc, ...rest } = b.keyDep;
  const upd = await save(b, { keyDep: acc ? { ...rest, refundAcc: acc } : rest, hist: histAdd(b, req.user, acc ? 'บันทึกบัญชีโอนคืนเงินประกัน' : 'ลบบัญชีโอนคืนเงินประกัน') });
  res.json({ message: acc ? 'บันทึกบัญชีโอนคืนแล้ว' : 'ลบบัญชีโอนคืนแล้ว', booking: await detail(req, upd) });
}));

// แนบ / เปลี่ยนสลิปที่ลูกค้าโอนเงินประกันมา ภายหลัง (เช่น เช็คอินไปก่อนมีช่องแนบสลิป)
r.post('/bookings/:id/deposit/slip', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const b = await getBooking(req), kd = b.keyDep, slip = slipOf(req.body?.slip);
  if (!kd?.collect || kd.status === 'waived' || kd.collect.method !== 'transfer') throw bad('แนบสลิปได้เฉพาะเงินประกันที่รับแบบโอน');
  if (!slip) throw bad('กรุณาแนบรูปสลิป');
  const upd = await save(b, { keyDep: { ...kd, collect: { ...kd.collect, slip } }, hist: histAdd(b, req.user, (kd.collect.slip ? 'เปลี่ยน' : 'แนบ') + 'สลิปการโอน' + kd.label) });
  res.json({ message: `บันทึกสลิป${kd.label}แล้ว`, booking: await detail(req, upd) });
}));

// แนบ / เปลี่ยนสลิปโอนคืนเงินประกัน ภายหลัง (เช่น รายการที่คืนไปก่อนมีระบบแนบสลิป)
r.post('/bookings/:id/deposit/refund-slip', requireActive, requirePerm('deposit'), ah(async (req, res) => {
  const b = await getBooking(req), kd = b.keyDep, slip = slipOf(req.body?.slip);
  if (!kd || kd.status !== 'refunded' || kd.refund?.method !== 'transfer') throw bad('แนบสลิปได้เฉพาะเงินประกันที่โอนคืนแล้ว');
  if (!slip) throw bad('กรุณาแนบรูปสลิป');
  const had = !!kd.refund.slip;
  const upd = await save(b, { keyDep: { ...kd, refund: { ...kd.refund, slip } }, hist: histAdd(b, req.user, (had ? 'เปลี่ยน' : 'แนบ') + 'สลิปโอนคืน' + kd.label) });
  res.json({ message: 'บันทึกสลิปโอนคืนแล้ว', booking: await detail(req, upd) });
}));

r.post('/bookings/:id/deposit/refund', requireActive, requirePerm('deposit'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (!needRefund(b)) throw bad('ไม่มีเงินประกันที่ต้องคืน');
  const kd = b.keyDep;
  let keyDep;
  if (d.forfeit) {
    if (!str(d.reason)) throw bad('ระบุเหตุผลที่ไม่คืนเงินประกัน');
    keyDep = { ...kd, status: 'forfeited', refund: { forfeit: true, amount: 0, deduct: kd.amount, reason: str(d.reason), note: str(d.note), at: today(), ...who(req) } };
  } else {
    const deduct = Math.min(kd.amount, Math.max(0, int(d.deduct)));
    if (deduct && !str(d.reason)) throw bad('ระบุเหตุผลที่หักเงินประกัน');
    const method = PM[d.method] ? d.method : 'cash', slip = refundSlip(method, kd.amount - deduct, d.slip);
    keyDep = { ...kd, status: 'refunded', refund: { amount: kd.amount - deduct, deduct, reason: str(d.reason), method, ...(slip ? { slip } : {}), at: today(), ...who(req) } };
  }
  const upd = await save(b, { keyDep, hist: histAdd(b, req.user, keyDep.status === 'forfeited' ? `ไม่คืน${kd.label}: ${keyDep.refund.reason}` : `คืน${kd.label} ${money(keyDep.refund.amount)}`) });
  res.json({ message: 'บันทึกผลเงินประกันแล้ว', booking: await detail(req, upd) });
}));

// สลิปที่ Admin/พนักงานแนบแทนลูกค้า (รูปเท่านั้น)
const slipOf = (v) => (isImageDataUrl(v) ? v : null);
// คืนเงินประกันแบบโอน: ต้องแนบสลิปการโอนคืนทุกครั้ง (เงินสด / คืน 0 บาท ไม่ต้อง)
function refundSlip(method, amount, v) {
  const slip = slipOf(v);
  if (method === 'transfer' && amount > 0 && !slip) throw bad('แนบสลิปการโอนคืนเงินประกันก่อนบันทึก');
  return method === 'transfer' ? slip : null;
}

// แนบสลิปแทนลูกค้า (เช่น ลูกค้าส่งสลิปมาทาง LINE/โทร) → การจองที่รอชำระจะไปรอตรวจสลิป แล้วกด "ยืนยัน" ตามปกติ
r.post('/bookings/:id/slip', requireActive, requirePerm('payments'), ah(async (req, res) => {
  const b = await getBooking(req), slip = slipOf(req.body?.slip);
  if (!slip) throw bad('กรุณาแนบรูปสลิป');
  if (!['pending_payment', 'paid_review'].includes(b.status)) throw bad('แนบสลิปแบบนี้ได้เฉพาะการจองที่รอชำระ/รอตรวจสลิป · การจองอื่นให้แนบตอน "บันทึกรับชำระ"');
  const upd = await save(b, { slip, status: 'paid_review', holdUntil: null, hist: histAdd(b, req.user, b.slip ? 'เปลี่ยนสลิปแทนลูกค้า' : 'แนบสลิปแทนลูกค้า') });
  res.json({ message: 'แนบสลิปแล้ว · ตรวจแล้วกด "สลิปถูกต้อง · ยืนยันการจอง"', booking: await detail(req, upd) });
}));

// บันทึกรับชำระที่เคาน์เตอร์ · amount = ค่าห้อง · kd = รับเงินประกันพร้อมกัน (ค่าห้องครบแล้ว/ยังไม่จ่าย ส่ง amount 0 ได้) · items = id ของห้องที่จ่าย (แยกจ่ายรายห้อง) · ไม่ส่ง / ครบทุกห้อง = จ่ายรวมทั้งการจอง
r.post('/bookings/:id/payments', requireActive, requirePerm('payments'), ah(async (req, res) => {
  const b = await getBooking(req), amt = int(req.body?.amount), method = PM[req.body?.method] ? req.body.method : 'cash';
  if (b.status === 'cancelled') throw bad('การจองถูกยกเลิกแล้ว');
  const kd = req.body?.kd ? b.keyDep : null; // รับเงินประกันเต็มจำนวนก่อนเช็คอิน (หลังเช็คอินเก็บไปแล้วตอนเช็คอิน)
  if (kd && kd.status !== 'none') throw bad(`${kd.label}บันทึกไปแล้ว`);
  if (kd && (b.status !== 'confirmed' || !(kd.amount > 0))) throw bad('รับเงินประกันไม่ได้ในสถานะนี้');
  if (amt < 0 || (!amt && !kd)) throw bad('กรอกจำนวนเงิน');
  if (amt > balanceDue(b)) throw bad('จำนวนเงินมากกว่ายอดคงค้าง');
  const items = docItems(b, req.body?.items);
  if (items && !items.length) throw bad('เลือกห้องที่ชำระอย่างน้อย 1 ห้อง');
  const due = items ? roomShares(b).filter((x) => items.includes(x.id)).reduce((a, x) => a + x.due, 0) : balanceDue(b);
  if (amt > due) throw bad(`จำนวนเงินมากกว่ายอดค้างของห้องที่เลือก (${money(due)})`);
  const slip = slipOf(req.body?.slip);
  const text = `รับชำระ ${money(amt + (kd?.amount || 0))} (${PM[method]})`
    + (kd ? ` = ${amt ? `ค่าห้อง ${money(amt)} + ` : ''}${kd.label} ${money(kd.amount)}` : '')
    + (items && amt ? ' · ห้อง ' + docRooms(await loadCtx(prisma, req.tenant.id), b, { items }) : '');
  const upd = await save(b, {
    ...(amt ? { pays: [...(b.pays || []), payBy(req, amt, method, 'counter', slip, items)] } : {}),
    ...(kd ? { keyDep: { ...kd, status: 'held', collect: { method, at: today(), ...who(req), ...(slip && !amt ? { slip } : {}) } } } : {}), // สลิปเดียวกันเก็บกับค่าห้อง
    hist: histAdd(b, req.user, text),
  });
  res.json({ message: 'บันทึก' + text, booking: await detail(req, upd) });
}));

// ---------- ใบเสร็จ / ใบกำกับภาษี ----------
// ข้อมูลผู้ซื้อจากฟอร์ม · ใบเสร็จ: ชื่อ/โทร (ค่าเริ่มต้น = ผู้จอง) · เต็มรูป: ต้องมีชื่อ+ที่อยู่ (+เลขผู้เสียภาษีถ้ามี VAT)
// items = id ของห้องในบิล (แยกบิล) · ไม่ส่ง / ครบทุกห้อง = ทั้งการจอง
function docInput(req, b, type, d) {
  const vat = !!d.vat, by = d.buyer || {}, items = docItems(b, d.items);
  if (items && !items.length) throw bad('เลือกห้องในบิลอย่างน้อย 1 ห้อง');
  if (type !== 'tax') return { type, vat, items, buyer: { name: str(by.name, 200) || b.name, phone: str(by.phone, 30) || b.phone } };
  const buyer = { name: str(by.name, 200), taxId: str(by.taxId, 13), phone: str(by.phone, 30), branch: str(by.branch, 60), address: str(by.address, 500) };
  if (!buyer.name || !buyer.address) throw bad('กรอกชื่อและที่อยู่ผู้ซื้อ');
  if ((vat || buyer.taxId) && !/^\d{13}$/.test(buyer.taxId)) throw bad('เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก' + (vat ? ' (จำเป็นสำหรับใบกำกับภาษี)' : ''));
  if (vat && !/^\d{13}$/.test(settingsOf(req.tenant).invoice.taxId || '')) throw bad('ตั้งค่าเลขประจำตัวผู้เสียภาษีของที่พักก่อน (ตั้งค่าระบบจอง → ใบเสร็จ / ใบกำกับภาษี)');
  return { type, vat, items, buyer };
}

// ลายเซ็นของผู้ใช้ที่เข้าสู่ระบบอยู่ (ตั้ง/ลบได้เฉพาะของตัวเอง) · image = PNG พื้นโปร่งใส
r.get('/me/sign', requireActive, requirePerm('docs'), ah(async (req, res) => res.json({ ...(await mySign(prisma, req.tenant, req.user.id)), name: req.user.name })));
r.put('/me/sign', requireActive, requirePerm('docs'), ah(async (req, res) => { await setSign(prisma, req.tenant.id, req.user.id, req.body?.image || ''); res.json({ message: 'บันทึกลายเซ็นแล้ว' }); }));
r.delete('/me/sign', requireActive, requirePerm('docs'), ah(async (req, res) => { await setSign(prisma, req.tenant.id, req.user.id, null); res.json({ message: 'ลบลายเซ็นแล้ว · ใบที่ออกไปแล้วยังมีลายเซ็นเดิม' }); }));
// ผู้ออกบิล = คนที่กดออก · on = false → เว้นช่องลายเซ็นไว้ (ยังพิมพ์ชื่อ)
const signFor = (req, on) => ({ by: req.user.name || '', img: on ? signOf(req.tenant, req.user.id) : null });
const withSigns = async (req, view) => ({ ...view, signs: await signsFor(prisma, req.tenant.id, [view]) });

// ออกเอกสาร · sign:false = ไม่ใส่ลายเซ็น (ปกติใส่ของคนที่ออก ถ้าตั้งไว้) · preview:true = ส่งตัวอย่างกลับไปให้ตรวจ ยังไม่บันทึกและยังไม่ใช้เลขที่
r.post('/bookings/:id/docs', requireActive, requirePerm('docs'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  if (b.status === 'cancelled') throw bad('การจองถูกยกเลิก ไม่สามารถออกเอกสารได้');
  const { type, vat, buyer, items } = docInput(req, b, d.type === 'tax' ? 'tax' : 'receipt', d);
  const ctx = await loadCtx(prisma, req.tenant.id), sign = signFor(req, d.sign !== false);
  if (d.preview) {
    const doc = { no: peekDocNo(req.tenant, type), type, vat, at: today(), buyer, sign, ...(items ? { items } : {}) };
    return res.json({ preview: await withSigns(req, docViewOf(req.tenant, ctx, b, { ...doc, total: docTotal(b, doc) })) });
  }
  const doc = await issueDocument(prisma, req.tenant.id, b, { type, vat, buyer, items, sign });
  const upd = await save(await getBooking(req), { hist: histAdd(b, req.user, `ออก${docTitle(type, vat)} ${doc.no}${items ? ` · แยกบิลห้อง ${docRooms(ctx, b, doc)} ${money(doc.total)}` : ''}`), ...(type === 'tax' ? { taxReq: buyer } : {}) });
  res.status(201).json({ message: `ออก${docTitle(type, vat)} เลขที่ ${doc.no}`, booking: await detail(req, upd) });
}));

// sign: 'mine' = ใส่ลายเซ็นของฉัน · 'none' = เอาลายเซ็นออก · ไม่ส่ง = คงเดิม
// แก้เอกสารที่ออกแล้ว (เลขที่และวันที่เดิม · ประเภทเดิม) · preview:true = ดูตัวอย่างก่อนบันทึก
r.put('/bookings/:id/docs/:no', requireActive, requirePerm('docs'), ah(async (req, res) => {
  const b = await getBooking(req), d = req.body || {};
  const old = (b.docs || []).find((x) => x.no === req.params.no);
  if (!old) throw notFound('ไม่พบเอกสาร');
  const ctx = await loadCtx(prisma, req.tenant.id);
  const input = docInput(req, b, old.type, { ...d, items: d.items === undefined ? old.items : d.items }); // ไม่ส่ง items = ห้องเดิม
  if (d.sign === 'mine') { input.sign = signFor(req, true); if (!input.sign.img) throw bad('ยังไม่ได้ตั้งลายเซ็นของคุณ'); }
  if (d.sign === 'none') input.sign = { by: old.sign?.by || '', img: null };
  const { doc, changes } = editedDoc(old, input, req.user, b, ctx);
  if (d.preview) return res.json({ preview: await withSigns(req, docViewOf(req.tenant, ctx, b, doc)), changes });
  if (!changes.length && old.total === doc.total) throw bad('ข้อมูลเหมือนเดิม ไม่มีอะไรเปลี่ยน');
  const upd = await save(b, {
    docs: (b.docs || []).map((x) => (x.no === old.no ? doc : x)),
    hist: histAdd(b, req.user, `แก้ไขเอกสาร ${old.no}: ${changes.join(' · ') || 'อัปเดตยอดตามการจองล่าสุด'}`),
    ...(old.type === 'tax' ? { taxReq: doc.buyer } : {}),
  });
  res.json({ message: `แก้ไขเอกสาร ${old.no} แล้ว`, booking: await detail(req, upd) });
}));

// หลักฐานราคาของ OTA ที่พิมพ์ต่อท้ายใบเสร็จได้ (หลังบ้านเท่านั้น)
const otaProof = (b) => (b.ota ? { channel: b.ota.channel, ref: b.ota.ref, mode: b.ota.mode, gross: b.ota.gross, net: b.ota.net, fee: feeOf(b), files: otaFilesOut(b.ota) } : null);
// เอกสารทั้งหมดของที่พัก ตามวันที่ออก · view=day&d= · view=month&m= · view=all (สำหรับดาวน์โหลดรวมเป็น PDF)
r.get('/docs', requireActive, ah(async (req, res) => {
  if (!can(req.user, 'docs') && !can(req.user, 'bookings_view')) throw forbidden();
  const { view = 'month' } = req.query, d = String(req.query.d || ''), m = String(req.query.m || '');
  if (view === 'day' && !isDate(d)) throw bad('เลือกวันที่');
  if (view === 'month' && !isMonth(m)) throw bad('เลือกเดือน');
  const hit = (x) => (view === 'day' ? x.at === d : view === 'month' ? String(x.at).startsWith(m) : true);
  const heads = await prisma.booking.findMany({ where: { tenantId: req.tenant.id }, select: { id: true, docs: true } });
  const ids = heads.filter((h) => Array.isArray(h.docs) && h.docs.some(hit)).map((h) => h.id);
  const seeRent = can(req.user, 'leases');
  const [rows, ctx, bills] = await Promise.all([
    prisma.booking.findMany({ where: { id: { in: ids } }, include: { items: { orderBy: { sort: 'asc' } } } }),
    loadCtx(prisma, req.tenant.id),
    seeRent ? prisma.leaseBill.findMany({ where: { tenantId: req.tenant.id, paid: { gt: 0 } }, include: { lease: { select: { code: true, name: true, phone: true, room: { select: { number: true } } } } } }) : [],
  ]);
  const list = [...bills.flatMap((b) => b.docs.filter(hit).map((x) => ({ bookingId: 'rent-' + b.id, noRefund: false, ...leaseDocView(req.tenant, b.lease, b, x) }))), ...rows.flatMap((b) => b.docs.filter(hit).map((x) => ({ bookingId: b.id, noRefund: !!b.noRefund, ...docViewOf(req.tenant, ctx, b, x), ota: otaProof(b) })))]
    .sort((a, b) => (a.doc.at === b.doc.at ? a.doc.no.localeCompare(b.doc.no) : a.doc.at.localeCompare(b.doc.at)));
  res.json({ view, d, m, today: today(), list, signs: await signsFor(prisma, req.tenant.id, list) });
}));

r.get('/bookings/:id/docs/:no', requireActive, ah(async (req, res) => {
  if (!can(req.user, 'docs') && !can(req.user, 'bookings_view')) throw forbidden();
  const b = await getBooking(req);
  const view = docView(req.tenant, await loadCtx(prisma, req.tenant.id), b, req.params.no);
  if (!view) throw notFound('ไม่พบเอกสาร');
  res.json({ ...(await withSigns(req, view)), ota: otaProof(b) });
}));

r.post('/bookings/:id/docs/:no/send', requireActive, requirePerm('docs'), ah(async (req, res) => {
  const b = await getBooking(req), doc = (b.docs || []).find((x) => x.no === req.params.no);
  if (!doc) throw notFound('ไม่พบเอกสาร');
  const sent = await notifyGuest(prisma, req.tenant, await loadCtx(prisma, req.tenant.id), b, 'doc', { doc: { ...doc, title: docTitle(doc.type, doc.vat) }, forceEmail: true });
  if (!sent.length) throw bad('ลูกค้าไม่มีอีเมล/LINE ที่ส่งได้ — เปิดเอกสารแล้วพิมพ์ให้ลูกค้าแทน');
  res.json({ message: `ส่ง ${doc.no} ให้ลูกค้าทาง ${channelsText(sent)} แล้ว` });
}));

// ?ota= / body.ota = "linkId:uid" — กำลังบันทึกรายการจาก OTA เป็นการจอง
const otaRef = (v) => { const m = /^([^:]+):(.+)$/s.exec(String(v || '')); return m ? { linkId: m[1], uid: m[2] } : null; };

// ห้องว่างสำหรับจองหน้าเคาน์เตอร์
r.get('/availability', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const { ci, co } = req.query;
  if (!isDate(ci) || !isDate(co) || co <= ci) throw bad('เลือกวันเข้าพัก/ออกให้ถูกต้อง');
  await syncOta(prisma, { tenantId: req.tenant.id });
  const ctx = await loadCtx(prisma, req.tenant.id, { from: ci, to: co, skipOta: otaRef(req.query.ota) }), s = settingsOf(req.tenant);
  res.json({
    // เงินประกันต่อ 1 ห้อง (per=room คูณจำนวนห้อง · per=booking คิดครั้งเดียว)
    keyDeposit: { label: kdLabel(s), items: kdCalc(s, 1).items },
    extras: s.extras, otaChannels: CHANNELS,
    types: ctx.roomTypes.filter((x) => x.active).map((x) => ({
      id: x.id, name: x.name, capacity: x.capacity, total: priceRange(ctx, x, ci, co),
      free: freeRooms(ctx, x.id, ci, co).map((n) => ({ id: n.id, number: n.number, floor: n.floor })),
    })),
  });
}));

// จองหน้าเคาน์เตอร์ (Walk-in / โทรจอง)
r.post('/bookings', requireActive, requirePerm('bookings_manage'), ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t), d = req.body || {};
  const { ci, co } = d;
  if (!isDate(ci) || !isDate(co) || co <= ci) throw bad('เลือกวันเข้าพัก/ออกให้ถูกต้อง');
  const gn = guestName(d), name = gn.name, phone = str(d.phone, 30);
  if (gn.err) throw bad(gn.err);
  if (!name || !phone) throw bad('กรอกชื่อและเบอร์โทรของแขก');
  const ids = [...new Set((d.roomIds || []).map(String))];
  if (!ids.length) throw bad('เลือกห้องอย่างน้อย 1 ห้อง');
  await syncRooms(prisma, t.id, ids);
  // บันทึกรายการจาก OTA เป็นการจอง: ห้องนั้นไม่ว่างเพราะรายการนี้เอง จึงไม่นับ
  const ref = otaRef(d.ota), ol = ref && await prisma.otaLink.findFirst({ where: { id: ref.linkId, tenantId: t.id } }), oe = ol && ol.events.find((e) => e.uid === ref.uid);
  if (ref && !oe) throw bad('ไม่พบรายการนี้ใน OTA แล้ว (อาจถูกยกเลิก) · กดซิงค์แล้วลองใหม่');
  if (oe) {
    const old = (await takenBookings(prisma, [ol])).get(takenOf(ol, oe)?.bookingId);
    if (old && old.status !== 'cancelled') throw bad(`รายการนี้บันทึกเป็นการจอง ${old.code} แล้ว`);
  }
  const ctx = await loadCtx(prisma, t.id, { from: ci, to: co, skipOta: ref });
  const rooms = ids.map((id) => ctx.roomById.get(id)).filter(Boolean);
  if (rooms.length !== ids.length) throw bad('ไม่พบห้องที่เลือก');
  const busy = rooms.filter((z) => !freeRooms(ctx, z.typeId, ci, co).some((f) => f.id === z.id));
  if (busy.length) throw bad(`ห้อง ${busy.map((z) => z.number).join(', ')} ไม่ว่าง`);
  const items = rooms.map((z, k) => ({ id: 'i' + bookingToken(), typeId: z.typeId, roomId: z.id, total: priceRange(ctx, ctx.typeById.get(z.typeId), ci, co), sort: k }));
  // จองมาจาก OTA { channel, ref, mode, gross, net }: ค่าห้องรวม = ยอดที่ลูกค้าจ่ายใน OTA (แบ่งตามราคาห้อง) ไม่ใช้ราคาในระบบ
  const oi = d.otaPay ? otaInput(d.otaPay, CHANNELS) : {}, ob = oi.ota || null;
  if (oi.err) throw bad(oi.err);
  const proofs = ob && Array.isArray(d.otaFiles) ? d.otaFiles.filter(Boolean) : [];
  if (proofs.length > OTA_FILE_MAX) throw bad(`แนบหลักฐานราคาได้ไม่เกิน ${OTA_FILE_MAX} รูป`);
  if (ob && !can(req.user, 'admin')) throw forbidden('ใส่ยอดจาก OTA ได้เฉพาะ Admin');
  if (ob && d.discount?.type) throw bad('การจองจาก OTA ใส่ส่วนลดไม่ได้ · ใส่ยอดที่ลูกค้าจ่ายจริงแทน');
  if (ob) splitBy(ob.gross, items.map((i) => i.total)).forEach((v, k) => { items[k].total = v; });
  const sub = items.reduce((a, i) => a + i.total, 0);
  // ส่วนลด: เฉพาะ Admin · % ของค่าห้อง หรือ บาทต่อห้องต่อคืน
  if (d.discount && d.discount.type && !can(req.user, 'admin')) throw forbidden('ให้ส่วนลดได้เฉพาะ Admin');
  const discount = calcDiscount(d.discount, sub, diffDays(ci, co), items.length);
  if (d.extras?.length && !can(req.user, 'admin')) throw forbidden('เพิ่มรายการเสริมได้เฉพาะ Admin');
  const extras = adminExtras(s, (d.extras || []).map((x) => ({ ...x, room: x?.room ? items.find((i) => i.roomId === String(x.room))?.id || 'x' : null })), { nights: diffDays(ci, co), items, by: req.user.name }); // room = id ห้อง
  const total = sub - (discount ? discount.amount : 0) + extrasSum(extras);
  const viaOta = ob?.mode === 'prepaid' ? ob.gross : 0; // จ่ายผ่าน OTA แล้ว = เหลือเก็บเฉพาะรายการเสริม
  const paid = Math.min(total - viaOta, Math.max(0, int(d.paid)));
  // รับเงินประกันพร้อมกันได้ (เลือกเอง) · สลิปโอนเก็บไว้กับรายการรับชำระ หรือกับเงินประกันถ้าไม่ได้รับค่าห้อง
  const pm = PM[d.pm] ? d.pm : 'cash', slip = pm === 'transfer' ? slipOf(d.slip) : null;
  let keyDep = newKeyDep(s, items.length, 'checkin');
  const kdTake = !!d.kdPay && keyDep.amount > 0;
  // บัญชีโอนคืน (ไม่บังคับ) — ถ้ากรอกต้องกรอกให้ครบ
  const acc = keyDep.amount > 0 ? refundAccOf(d.refundAcc) : null;
  if (acc) { const e = refundAccErr(acc); if (e) throw bad(e); keyDep = { ...keyDep, refundAcc: acc }; }
  if (kdTake) keyDep = { ...keyDep, mode: 'online', status: 'held', collect: { method: pm, at: today(), ...who(req), ...(slip && !paid ? { slip } : {}) } }; // mode online = รวมในยอดชำระตอนจอง
  const base = total + (kdTake ? keyDep.amount : 0), recv = paid + (kdTake ? keyDep.amount : 0);
  const histText = (oe ? `บันทึกการจองจาก ${ol.channel} (${th(oe.start)} – ${th(oe.end)})` : 'สร้างการจองหน้าเคาน์เตอร์') + (ob ? ` · ${otaTxt(ob)}` : '') + (proofs.length ? ` · แนบหลักฐานราคา ${proofs.length} รูป` : '') + (discount ? ` · ส่วนลด ${money(discount.amount)} (${discText(discount)})` : '') + (extras.length ? ` · รายการเสริม: ${extrasTxt(extras, rooms.length > 1 && ((id) => rooms[items.findIndex((i) => i.id === id)]?.number))}` : '') + (recv ? ` · รับ ${money(recv)} (${Math.round((recv / base) * 100)}%${kdTake ? ` ของค่าห้อง+${keyDep.label}` : ''})` : ' · ยังไม่รับชำระ') + (kdTake ? ` = ${keyDep.label} ${money(keyDep.amount)} + ค่าห้อง ${money(paid)}` : '');
  let code; do { code = bookingCode(); } while (await prisma.booking.findUnique({ where: { tenantId_code: { tenantId: t.id, code } } }));
  const proof = await storeOtaFiles(prisma, t.id, proofs, req.user.name, today());
  if (proof.files.length) ob.files = proof.files;
  const b = await prisma.booking.create({
    data: {
      tenantId: t.id, code, token: bookingToken(), checkin: ci, checkout: co, guests: Math.max(1, int(d.guests, 1)), name, phone,
      email: str(d.email, 120), note: str(d.note, 1000), status: 'confirmed', total, discount, extras, deposit: paid + viaOta, source: 'staff', ...(ob ? { ota: ob } : {}),
      notify: { email: !!str(d.email), line: false, lineName: '', ...(lineOffered(s.notify) ? { linkKey: newLinkKey(code) } : {}) }, keyDep, // linkKey = ลิงก์ให้ลูกค้าเชื่อม LINE พร้อมส่งทันที
      pays: [...(viaOta ? [otaPay(ob)] : []), ...(paid ? [payBy(req, paid, pm, 'counter', slip)] : [])], docs: [], hist: histAdd({ hist: [] }, req.user, histText),
      createdAt: today(), items: { create: items },
    },
    include: { items: true },
  }).catch(async (e) => { await proof.undo(); throw e; });
  if (oe) await prisma.otaLink.update({ where: { id: ol.id }, data: { taken: [...ol.taken.filter((x) => x !== takenOf(ol, oe) && x.end >= addDays(today(), -60)), { uid: oe.uid, start: oe.start, end: oe.end, bookingId: b.id }] } });
  res.status(201).json({ message: `สร้างการจอง ${b.code} แล้ว` + (recv ? ` · รับ ${money(recv)}` : '') + (kdTake ? ` (รวม${keyDep.label} ${money(keyDep.amount)})` : ''), id: b.id });
}));

// ---------- ห้องพักและราคา (Admin เท่านั้น) ----------
const leaseBrief = (ctx, roomId, d) => { const l = ctx.leases.find((x) => x.roomId === roomId && x.until > d); return l ? { id: l.id, name: l.name, start: l.start, out: l.out } : null; };
const noLease = async (where) => { if (await prisma.lease.count({ where })) throw bad('มีประวัติสัญญาเช่ารายเดือน ลบไม่ได้ — ใช้ปิดใช้งานแทน'); };
r.get('/room-types', requireActive, admin, ah(async (req, res) => {
  const ctx = await loadCtx(prisma, req.tenant.id), d = today();
  // แขกในห้องวันนี้ (เข้าพักอยู่ หรือมีการจองคืนนี้)
  const guestIn = (roomId) => {
    const b = ctx.bookings.find((x) => x.status !== 'checked_out' && x.items.some((i) => i.roomId === roomId)
      && (x.status === 'checked_in' || (x.checkin <= d && d < x.checkout)));
    return b ? { id: b.id, name: b.name, status: b.status } : null;
  };
  // วันที่ปิดรายห้องตั้งแต่วันนี้เป็นต้นไป
  const closed = {};
  for (const [k, note] of ctx.roomBlocks) { const [id, date] = k.split('|'); if (date >= d) (closed[id] ||= []).push({ date, note }); }
  for (const a of Object.values(closed)) a.sort((p, q) => p.date.localeCompare(q.date));
  res.json(ctx.roomTypes.map((x) => ({ ...x, rooms: roomsOf(ctx, x.id, false).map((z) => ({ ...z, guest: guestIn(z.id), lease: leaseBrief(ctx, z.id, d), closed: closed[z.id] || [] })) })));
}));

// ---------- ปิดห้องรายห้องเป็นรายวัน (ซ่อม / ทำความสะอาดใหญ่ / เจ้าของใช้เอง) ----------
async function getRoom(req) {
  const z = await prisma.room.findFirst({ where: { id: String(req.params.id), tenantId: req.tenant.id }, include: { type: true } });
  if (!z) throw notFound('ไม่พบห้อง');
  return z;
}
// ปฏิทินรายเดือนของห้องเดียว: วันไหนปิด / มีแขก
r.get('/rooms/:id/blocks', requireActive, requirePerm('calendar_block'), ah(async (req, res) => {
  const z = await getRoom(req), d = today();
  const m = isMonth(req.query.month) ? req.query.month : d.slice(0, 7), from = m + '-01', to = monthShift(m, 1) + '-01';
  const ctx = await loadCtx(prisma, req.tenant.id, { from, to });
  const days = [];
  for (let x = from; x < to; x = addDays(x, 1)) {
    const b = ctx.bookings.find((y) => y.checkin <= x && x < y.checkout && y.items.some((i) => i.roomId === z.id));
    days.push({ date: x, closed: roomShut(ctx, z.id, x), ota: otaOn(ctx, z.id, x)?.channel || '', lease: leaseOn(ctx, z.id, x)?.name || '', note: roomClosedNote(ctx, z.id, x), booking: b ? { code: b.code, name: b.name } : null });
  }
  res.json({ room: { id: z.id, number: z.number, floor: z.floor, active: z.active, typeName: z.type.name }, month: m, today: d, days });
}));
// ปิด/เปิดห้องในวันที่เลือก · วันที่ผ่านแล้วเปิดได้อย่างเดียว (บันทึกแขกย้อนหลัง) · ปิดไม่ได้ถ้าห้องนี้มีแขกจองคืนนั้น หรือถ้าปิดแล้วห้องในหมวดไม่พอสำหรับการจองที่ยังไม่จัดห้อง
r.put('/rooms/:id/blocks', requireActive, requirePerm('calendar_block'), ah(async (req, res) => {
  const z = await getRoom(req), d = today(), body = req.body || {};
  const closed = !!body.closed, note = str(body.note, 120);
  const dates = [...new Set((Array.isArray(body.dates) ? body.dates : []).filter(isDate))].sort();
  if (!dates.length) throw bad('กรุณาเลือกวันที่');
  if (closed && dates[0] < d) throw bad('ปิดห้องย้อนหลังไม่ได้ · เลือกวันนี้หรือหลังจากนี้');
  if (dates.length > 400) throw bad('เลือกได้ไม่เกิน 400 วันต่อครั้ง');
  if (!closed) {
    const { count } = await prisma.roomBlock.deleteMany({ where: { roomId: z.id, date: { in: dates } } });
    return res.json({ message: count ? `เปิดห้อง ${z.number} แล้ว ${count} วัน` : 'วันที่เลือกเปิดอยู่แล้ว' });
  }
  const ctx = await loadCtx(prisma, req.tenant.id, { from: dates[0], to: addDays(dates[dates.length - 1], 1) });
  const x = ctx.typeById.get(z.typeId);
  const clash = [];
  for (const dt of dates) {
    const b = ctx.bookings.find((y) => y.checkin <= dt && dt < y.checkout && y.items.some((i) => i.roomId === z.id));
    if (b) { clash.push(`${th(dt)} (${b.name} · ${b.code})`); continue; }
    if (!z.active || !x) continue;
    // ห้องที่ยังใช้ได้หลังปิด ต้องพอสำหรับจำนวนห้องที่จองไว้ในหมวดนี้
    const open = roomsOf(ctx, x.id, true).filter((n) => n.id !== z.id && !roomClosed(ctx, n.id, dt)).length;
    if (open < bookedOn(ctx, x.id, dt)) clash.push(`${th(dt)} (ห้อง${x.name}ไม่พอสำหรับการจองที่มีอยู่)`);
  }
  if (clash.length) throw bad(`ปิดห้อง ${z.number} ไม่ได้ในวันที่มีแขกจอง: ${clash.slice(0, 5).join(', ')}${clash.length > 5 ? ` และอีก ${clash.length - 5} วัน` : ''} · ย้ายห้องให้แขกก่อน แล้วค่อยปิด`);
  await prisma.$transaction([
    prisma.roomBlock.deleteMany({ where: { roomId: z.id, date: { in: dates } } }),
    prisma.roomBlock.createMany({ data: dates.map((dt) => ({ tenantId: req.tenant.id, roomId: z.id, date: dt, note })) }),
  ]);
  res.json({ message: `ปิดห้อง ${z.number} แล้ว ${dates.length} วัน${note ? ' · ' + note : ''}` });
}));

// ---------- เชื่อมปฏิทิน OTA (iCal) ----------
const otaOut = (l) => ({ id: l.id, channel: l.channel, url: l.url, exportUrl: exportUrl(l.key), sentAt: l.sentAt, okAt: l.okAt, error: l.error, count: l.events.filter((e) => !e.echo && e.end > today()).length });
r.get('/ota', requireActive, admin, ah(async (req, res) => {
  const W = { tenantId: req.tenant.id };
  const [rooms, links] = await Promise.all([
    prisma.room.findMany({ where: W, include: { type: { select: { name: true, sort: true } } } }),
    prisma.otaLink.findMany({ where: W, orderBy: { channel: 'asc' } }),
  ]);
  rooms.sort((a, b) => a.type.sort - b.type.sort || a.type.name.localeCompare(b.type.name) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  res.json({ channels: CHANNELS, rooms: rooms.map((z) => ({ id: z.id, number: z.number, active: z.active, typeName: z.type.name, links: links.filter((l) => l.roomId === z.id).map(otaOut) })) });
}));
r.post('/ota', requireActive, admin, ah(async (req, res) => {
  const z = await prisma.room.findFirst({ where: { id: String(req.body?.roomId), tenantId: req.tenant.id } }), channel = str(req.body?.channel, 40);
  if (!z) throw notFound('ไม่พบห้อง');
  if (!CHANNELS.includes(channel)) throw bad('เลือกช่องทาง OTA');
  if (await prisma.otaLink.findUnique({ where: { roomId_channel: { roomId: z.id, channel } } })) throw bad(`ห้อง ${z.number} เชื่อม ${channel} อยู่แล้ว`);
  const l = await prisma.otaLink.create({ data: { tenantId: req.tenant.id, roomId: z.id, channel, key: newOtaKey(), events: [], taken: [], sent: [] } });
  res.status(201).json({ link: otaOut(l), message: `สร้างลิงก์ ${channel} ของห้อง ${z.number} แล้ว` });
}));
async function getOta(req) {
  const l = await prisma.otaLink.findFirst({ where: { id: String(req.params.id), tenantId: req.tenant.id } });
  if (!l) throw notFound('ไม่พบการเชื่อมต่อนี้');
  return l;
}
// วางลิงก์ของ OTA: ดึงทดสอบก่อนบันทึก · url ว่าง = หยุดนำเข้า
r.put('/ota/:id', requireActive, admin, ah(async (req, res) => {
  const l = await getOta(req);
  if (!str(req.body?.url)) {
    const upd = await prisma.otaLink.update({ where: { id: l.id }, data: { url: '', events: [], okAt: null, triedAt: null, error: '' } });
    return res.json({ link: otaOut(upd), message: `หยุดรับปฏิทินจาก ${l.channel} แล้ว` });
  }
  const url = cleanIcalUrl(req.body.url);
  const dup = await prisma.otaLink.findFirst({ where: { tenantId: req.tenant.id, url, id: { not: l.id } }, include: { room: { select: { number: true } } } });
  if (dup) throw bad(`ลิงก์นี้ใช้กับห้อง ${dup.room.number} (${dup.channel}) อยู่แล้ว · ลิงก์ของ OTA ต้องเป็นของห้องนี้เท่านั้น`);
  let list;
  try { list = await fetchEvents(url, l.channel); } catch (x) { throw bad(`ดึงปฏิทินจาก ${l.channel} ไม่ได้: ${x.message}`); }
  const now = new Date();
  const upd = await prisma.otaLink.update({ where: { id: l.id }, data: { url, events: classify(list, url === l.url ? l : { ...l, events: [] }), okAt: now, triedAt: now, error: '' } });
  const o = otaOut(upd);
  res.json({ link: o, message: `เชื่อม ${l.channel} แล้ว · ${o.count ? `พบ ${o.count} รายการที่ขายไปแล้ว` : 'ยังไม่มีรายการจอง'}` });
}));
r.delete('/ota/:id', requireActive, admin, ah(async (req, res) => {
  const l = await getOta(req);
  await prisma.otaLink.delete({ where: { id: l.id } });
  res.json({ message: `ยกเลิกการเชื่อม ${l.channel} แล้ว · อย่าลืมลบลิงก์ของเราใน ${l.channel} ด้วย` });
}));
// รายการที่ขายผ่าน OTA + เรื่องที่ต้องจัดการ (จองซ้อน / ยกเลิกใน OTA / ดึงปฏิทินไม่ได้) · sync=1 ดึงใหม่ทันที
r.get('/ota/board', requireActive, requirePerm('calendar_view'), ah(async (req, res) => {
  await syncOta(prisma, { tenantId: req.tenant.id }, req.query.sync === '1' ? { maxAge: 20000, timeout: 8000 } : {});
  res.json(await otaBoard(prisma, req.tenant.id));
}));

// ---------- ราคารายวัน ----------
r.get('/prices', requireActive, admin, ah(async (req, res) => {
  const d = today(), m = isMonth(req.query.month) ? req.query.month : d.slice(0, 7);
  const from = m + '-01', to = monthShift(m, 1) + '-01';
  const ctx = await loadCtx(prisma, req.tenant.id, { from, to });
  if (!ctx.roomTypes.length) return res.json({ month: m, today: d, types: [], type: null, days: [] });
  const x = ctx.roomTypes.find((y) => y.id === req.query.typeId) || ctx.roomTypes[0];
  const days = [];
  for (let k = from; k < to; k = addDays(k, 1)) days.push({ date: k, price: priceOn(ctx, x, k), special: (ctx.prices[x.id] || {})[k] != null, weekend: isWeekend(k) });
  res.json({
    month: m, today: d, days,
    types: ctx.roomTypes.map((y) => ({ id: y.id, name: y.name })),
    type: { id: x.id, name: x.name, price: x.price, weekendPrice: x.weekendPrice },
  });
}));

// { typeId, dates: [...], price } · price ว่าง/null = กลับเป็นราคาปกติ
r.put('/prices', requireActive, admin, ah(async (req, res) => {
  const d = req.body || {};
  const x = await prisma.roomType.findFirst({ where: { id: String(d.typeId || ''), tenantId: req.tenant.id } });
  if (!x) throw notFound('ไม่พบหมวดหมู่ห้อง');
  const dates = [...new Set((Array.isArray(d.dates) ? d.dates : []).filter(isDate))];
  if (!dates.length) throw bad('เลือกวันที่อย่างน้อย 1 วัน');
  if (dates.length > 400) throw bad('เลือกได้ไม่เกิน 400 วันต่อครั้ง');
  const reset = d.price === null || d.price === '' || d.price === undefined;
  const price = reset ? 0 : int(d.price);
  if (!reset && (price <= 0 || price > 10000000)) throw bad('ราคาต้องมากกว่า 0');
  await prisma.$transaction([
    prisma.priceOverride.deleteMany({ where: { typeId: x.id, date: { in: dates } } }),
    ...(reset ? [] : [prisma.priceOverride.createMany({ data: dates.map((date) => ({ tenantId: req.tenant.id, typeId: x.id, date, price })) })]),
  ]);
  res.json({ message: reset ? `กลับเป็นราคาปกติ ${dates.length} วัน` : `ตั้งราคา ${money(price)} ให้ ${x.name} ${dates.length} วันแล้ว` });
}));

function parseType(d) {
  const v = { name: str(d.name, 120), price: int(d.price), weekendPrice: d.weekendPrice ? int(d.weekendPrice) : null, capacity: Math.max(1, int(d.capacity, 2)), size: Math.max(0, int(d.size)), desc: str(d.desc, 500) };
  if (!v.name) throw bad('กรอกชื่อหมวดหมู่ห้อง');
  if (v.price <= 0) throw bad('ราคาต้องมากกว่า 0');
  return v;
}
// "101-105, 201" → ['101','102',...]
function parseNumbers(str0, existing) {
  const out = [];
  for (const part of String(str0 || '').split(/[,\s]+/).filter(Boolean)) {
    const m = /^([A-Za-z]*)(\d+)-([A-Za-z]*)(\d+)$/.exec(part);
    if (m) {
      const a = +m[2], b = +m[4];
      if (b < a || b - a > 200) return { err: `ช่วงเลขห้อง ${part} ไม่ถูกต้อง` };
      for (let i = a; i <= b; i++) out.push(m[1] + String(i).padStart(m[2].length, '0'));
    } else out.push(part.slice(0, 20));
  }
  const dup = out.find((n, i) => out.indexOf(n) !== i || existing.includes(n));
  if (dup) return { err: `เลขห้อง ${dup} ซ้ำ` };
  return { list: out };
}
async function addRoomNumbers(tenantId, typeId, numbers) {
  if (!numbers) return 0;
  const existing = (await prisma.room.findMany({ where: { tenantId }, select: { number: true } })).map((x) => x.number);
  const r0 = parseNumbers(numbers, existing);
  if (r0.err) throw bad(r0.err);
  await prisma.room.createMany({ data: r0.list.map((n) => ({ tenantId, typeId, number: n, floor: n.replace(/\D/g, '').slice(0, -2) || '' })) });
  return r0.list.length;
}

r.post('/room-types', requireActive, admin, ah(async (req, res) => {
  const v = parseType(req.body || {});
  const count = await prisma.roomType.count({ where: { tenantId: req.tenant.id } });
  const x = await prisma.roomType.create({ data: { ...v, tenantId: req.tenant.id, photos: [], sort: count } });
  const added = await addRoomNumbers(req.tenant.id, x.id, req.body?.numbers);
  res.status(201).json({ message: `บันทึกหมวดหมู่ ${x.name}` + (added ? ` · เพิ่ม ${added} ห้อง` : ''), id: x.id });
}));

r.put('/room-types/:id', requireActive, admin, ah(async (req, res) => {
  const x = await prisma.roomType.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!x) throw notFound();
  const v = parseType(req.body || {});
  if (typeof req.body?.active === 'boolean') v.active = req.body.active;
  await prisma.roomType.update({ where: { id: x.id }, data: v });
  const added = await addRoomNumbers(req.tenant.id, x.id, req.body?.numbers);
  res.json({ message: `บันทึกหมวดหมู่ ${v.name}` + (added ? ` · เพิ่ม ${added} ห้อง` : '') });
}));

r.patch('/room-types/:id/active', requireActive, admin, ah(async (req, res) => {
  const x = await prisma.roomType.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!x) throw notFound();
  await prisma.roomType.update({ where: { id: x.id }, data: { active: !x.active } });
  res.json({ message: `${x.active ? 'ปิด' : 'เปิด'}ขายหมวด ${x.name}` });
}));

r.delete('/room-types/:id', requireActive, admin, ah(async (req, res) => {
  const x = await prisma.roomType.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!x) throw notFound();
  if (await prisma.bookingItem.count({ where: { typeId: x.id } })) throw bad('หมวดนี้มีประวัติการจอง ลบไม่ได้ — ใช้ "ปิดขาย" แทน');
  await noLease({ room: { typeId: x.id } });
  await prisma.roomType.delete({ where: { id: x.id } });
  await deletePhotos(prisma, req.tenant.id, (x.photos || []).map((p) => p.id));
  res.json({ message: `ลบหมวด ${x.name} แล้ว` });
}));

// ---------- รูปห้อง (สูงสุด 5 รูป/หมวด · รูปแรก = รูปปก) ----------
async function getType(req) {
  const x = await prisma.roomType.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!x) throw notFound();
  return { ...x, photos: (x.photos || []).map((p, i) => ({ ...p, id: p.id || 'seed' + i })) };
}
r.post('/room-types/:id/photos', requireActive, admin, ah(async (req, res) => {
  const x = await getType(req);
  if (x.photos.length >= PHOTO_MAX) throw bad(`ใส่รูปได้สูงสุด ${PHOTO_MAX} รูปต่อหมวด`);
  const p = await savePhoto(prisma, req.tenant.id, req.body?.image);
  const entry = { id: p.id, kb: p.kb, w: int(req.body?.w) || null, h: int(req.body?.h) || null };
  await prisma.roomType.update({ where: { id: x.id }, data: { photos: [...x.photos, entry] } });
  res.status(201).json({ message: 'เพิ่มรูปแล้ว', photo: entry });
}));
// จัดลำดับ / ลบ: ส่งรายการ id ที่ต้องการเก็บไว้ตามลำดับ { ids: [...] }
r.put('/room-types/:id/photos', requireActive, admin, ah(async (req, res) => {
  const x = await getType(req), ids = (req.body?.ids || []).map(String);
  const keep = ids.map((id) => x.photos.find((p) => p.id === id)).filter(Boolean);
  const removed = x.photos.filter((p) => !ids.includes(p.id)).map((p) => p.id);
  await prisma.roomType.update({ where: { id: x.id }, data: { photos: keep } });
  await deletePhotos(prisma, req.tenant.id, removed);
  res.json({ message: removed.length ? `ลบ ${removed.length} รูปแล้ว` : 'บันทึกลำดับรูปแล้ว' });
}));

// เพิ่มเลขห้องเข้าหมวดหมู่ { numbers: "101-105, 201" }
r.post('/room-types/:id/rooms', requireActive, admin, ah(async (req, res) => {
  const x = await prisma.roomType.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!x) throw notFound();
  const added = await addRoomNumbers(req.tenant.id, x.id, str(req.body?.numbers, 500));
  if (!added) throw bad('กรอกเลขห้อง');
  res.status(201).json({ message: `เพิ่ม ${added} ห้องใน ${x.name} แล้ว` });
}));

r.patch('/rooms/:id', requireActive, admin, ah(async (req, res) => {
  const z = await prisma.room.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!z) throw notFound();
  const data = {};
  if (req.body?.number !== undefined) {
    const n = str(req.body.number, 20);
    if (!n) throw bad('กรอกเลขห้อง');
    if (n !== z.number && await prisma.room.count({ where: { tenantId: req.tenant.id, number: n } })) throw bad(`เลขห้อง ${n} ซ้ำ`);
    data.number = n;
  }
  if (req.body?.typeId !== undefined && req.body.typeId !== z.typeId) throw bad('ย้ายหมวดใช้ปุ่ม "ย้ายหมวด" ของห้องนี้');
  if (typeof req.body?.active === 'boolean') data.active = req.body.active;
  if (req.body?.note !== undefined) data.note = str(req.body.note, 200);
  if (req.body?.floor !== undefined) data.floor = str(req.body.floor, 30);
  await prisma.room.update({ where: { id: z.id }, data });
  res.json({ message: `บันทึกห้อง ${z.number} แล้ว` });
}));

// ย้ายห้องไปหมวดอื่น { typeId, mode: 'shift' | 'keep', preview }
// การจองที่ยังไม่จบของห้องนี้:
//   shift (ค่าเริ่มต้น) = ย้ายแขกไปห้องว่างในหมวดเดิม (แขกได้หมวดที่จองไว้) · ไม่มีห้องว่าง → พักห้องเดิม
//   keep = แขกพักห้องเดิม การจองเปลี่ยนเป็นหมวดใหม่ ราคาเดิม
//   แขกที่เช็คอินอยู่ = พักห้องเดิมเสมอ
const OPEN_ST = ['pending_payment', 'paid_review', 'confirmed', 'checked_in'];
r.post('/rooms/:id/move', requireActive, admin, ah(async (req, res) => {
  const d = req.body || {}, mode = d.mode === 'keep' ? 'keep' : 'shift';
  const ctx = await loadCtx(prisma, req.tenant.id);
  const z = ctx.roomById.get(req.params.id);
  if (!z) throw notFound();
  const from = ctx.typeById.get(z.typeId), to = ctx.typeById.get(String(d.typeId || ''));
  if (!to) throw bad('เลือกหมวดที่จะย้ายไป');
  if (to.id === z.typeId) throw bad(`ห้อง ${z.number} อยู่ในหมวด ${to.name} อยู่แล้ว`);
  if (heldRoomIds(ctx, '0000-01-01', '9999-12-31').includes(z.id)) throw bad(`ห้อง ${z.number} มีลูกค้ากำลังจองอยู่ (ล็อกไว้) ลองใหม่อีกครั้งในไม่กี่นาที`);

  const taken = []; // ห้องที่จัดให้แขกในรอบนี้แล้ว { roomId, ci, co }
  const plans = [];
  const affected = ctx.bookings.filter((b) => OPEN_ST.includes(b.status) && b.items.some((i) => i.roomId === z.id))
    .sort((a, b) => a.checkin.localeCompare(b.checkin));
  for (const b of affected) {
    const it = b.items.find((i) => i.roomId === z.id);
    let toRoom = null;
    if (mode === 'shift' && b.status !== 'checked_in' && it.typeId === z.typeId) {
      const mine = new Set(b.items.map((i) => i.roomId));
      toRoom = freeRooms(ctx, z.typeId, b.checkin, b.checkout, b.id).find((n) => n.id !== z.id && !mine.has(n.id)
        && !taken.some((t) => t.roomId === n.id && t.ci < b.checkout && b.checkin < t.co)) || null;
      if (toRoom) taken.push({ roomId: toRoom.id, ci: b.checkin, co: b.checkout });
    }
    plans.push({
      b, it, toRoom,
      view: {
        id: b.id, code: b.code, name: b.name, checkin: b.checkin, checkout: b.checkout, status: b.status, guests: b.guests,
        action: toRoom ? 'shift' : 'keep', toRoom: toRoom?.number || null,
        why: toRoom ? '' : b.status === 'checked_in' ? 'แขกเช็คอินอยู่' : mode === 'shift' ? `ไม่มีห้องว่างใน${typeName(ctx, it.typeId)}ช่วงนี้` : '',
        overCap: !toRoom && to.capacity < b.guests,
      },
    });
  }
  const out = { room: z.number, from: from?.name || '', to: to.name, bookings: plans.map((p) => p.view) };
  if (d.preview) return res.json(out);

  const note = `ห้อง ${z.number} ย้ายจากหมวด ${from?.name || '-'} ไป ${to.name}`;
  await prisma.$transaction([
    prisma.room.update({ where: { id: z.id }, data: { typeId: to.id } }),
    ...plans.flatMap(({ b, it, toRoom }) => [
      prisma.bookingItem.update({ where: { id: it.id }, data: toRoom ? { roomId: toRoom.id } : { typeId: to.id } }),
      prisma.booking.update({ where: { id: b.id }, data: { hist: histAdd(b, req.user, toRoom
        ? `เปลี่ยนห้อง: ${z.number} → ${toRoom.number} (${typeName(ctx, it.typeId)} เหมือนเดิม) · ${note}`
        : `${note} · แขกพักห้อง ${z.number} เหมือนเดิม การจองเปลี่ยนเป็นหมวด ${to.name} คงราคาเดิม`) } }),
    ]),
  ]);
  const sh = plans.filter((p) => p.toRoom).length, kp = plans.length - sh;
  res.json({ ...out, message: `ย้ายห้อง ${z.number} ไปหมวด ${to.name} แล้ว` + (sh ? ` · ย้ายแขก ${sh} การจองไปห้องอื่นในหมวดเดิม` : '') + (kp ? ` · ${kp} การจองพักห้องเดิม (เปลี่ยนเป็นหมวดใหม่)` : '') });
}));

r.delete('/rooms/:id', requireActive, admin, ah(async (req, res) => {
  const z = await prisma.room.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id } });
  if (!z) throw notFound();
  if (await prisma.bookingItem.count({ where: { roomId: z.id, booking: { status: { in: ['pending_payment', 'paid_review', 'confirmed', 'checked_in'] } } } })) throw bad('ห้องนี้มีการจองที่ยังไม่จบ ลบไม่ได้ — ใช้ "ปิดใช้งาน" แทน');
  await noLease({ roomId: z.id });
  await prisma.room.delete({ where: { id: z.id } });
  res.json({ message: `ลบห้อง ${z.number} แล้ว` });
}));

// ---------- ตั้งค่าระบบจอง (Admin เท่านั้น) ----------
r.get('/settings', requireActive, admin, ah(async (req, res) => {
  const t = req.tenant, s = settingsOf(t);
  res.json({
    name: t.name, type: t.type, slug: t.slug, colors: COLORS, propertyTypes: ROOM_TYPES_OF_PROPERTY,
    settings: { ...s, signs: undefined, notify: maskLine(s.notify), mail: maskMail(s.mail) }, // ไม่ส่งรหัสลับ (LINE / รหัสอีเมล) กลับไปที่หน้าเว็บ
    lineCallbackUrl: lineCallbackUrl(),
    emailReady: emailReady(),
  });
}));

// ทดสอบล็อกอินอีเมลของที่พัก (ไม่ได้ส่งอีเมลจริง) — รหัสผ่านเว้นว่าง = ใช้ค่าที่บันทึกไว้
r.post('/settings/mail/test', requireActive, admin, ah(async (req, res) => {
  const cur = settingsOf(req.tenant).mail || {}, d = req.body || {};
  const user = str(d.user, 120).toLowerCase() || cur.user;
  const pass = str(d.pass, 200).replace(/\s+/g, '') || (user === cur.user ? cur.pass : '');
  if (!user || !pass) return res.json({ ok: false, error: 'กรอกอีเมลและรหัสผ่านก่อน' });
  res.json(await verifySmtp({ host: str(d.host, 120) || 'smtp.gmail.com', port: int(d.port, 465), user, pass }));
}));

// โลโก้: /settings/logo = โลโก้ที่พัก (เว็บจอง อีเมล และใบเสร็จถ้าไม่มีตราใบเสร็จ)
//        /settings/doc-logo = ตรา/โลโก้สำหรับใบเสร็จและใบกำกับภาษีโดยเฉพาะ (เก็บที่ invoice.logo)
// ใบเสร็จแสดงโลโก้เดียว: ตราใบเสร็จก่อน ถ้าไม่มีใช้โลโก้ที่พัก
const LOGO_KINDS = {
  logo: { get: (s) => s.logo, set: (s, v) => ({ ...s, logo: v }), name: 'โลโก้' },
  'doc-logo': { get: (s) => s.invoice?.logo, set: (s, v) => ({ ...s, invoice: { ...s.invoice, logo: v } }), name: 'ตราบนใบเสร็จ' },
  'bank-qr': { get: (s) => s.bankQr, set: (s, v) => ({ ...s, bankQr: v }), name: 'รูป QR บัญชีธนาคาร' }, // แสดงให้ลูกค้าเมื่อเปิดใช้เลขบัญชี
};
for (const [path, k] of Object.entries(LOGO_KINDS)) {
  r.post('/settings/' + path, requireActive, admin, ah(async (req, res) => {
    const s = settingsOf(req.tenant), old = k.get(s);
    const p = await savePhoto(prisma, req.tenant.id, req.body?.image);
    if (old?.id) await deletePhotos(prisma, req.tenant.id, [old.id]);
    await prisma.tenant.update({ where: { id: req.tenant.id }, data: { settings: k.set(s, { id: p.id }) } });
    res.status(201).json({ message: 'บันทึก' + k.name + 'แล้ว', logo: { id: p.id } });
  }));
  r.delete('/settings/' + path, requireActive, admin, ah(async (req, res) => {
    const s = settingsOf(req.tenant), old = k.get(s);
    if (old?.id) await deletePhotos(prisma, req.tenant.id, [old.id]);
    await prisma.tenant.update({ where: { id: req.tenant.id }, data: { settings: k.set(s, null) } });
    res.json({ message: 'ลบ' + k.name + 'แล้ว' });
  }));
}

// ทดสอบ Channel access token ที่บันทึกไว้ (หรือที่เพิ่งกรอก)
r.post('/settings/line/test', requireActive, admin, ah(async (req, res) => {
  res.json(await testWith(settingsOf(req.tenant).notify, req.body));
}));

// อัปเดตเฉพาะฟิลด์ที่ส่งมา (ตามแท็บ)
const NUM_FIELDS = { depositPct: [0, 100], cancelDays: [0, 365], minNights: [1, 60], maxAdvance: [1, 730], holdMinutes: [5, 1440] };
const TEXT_FIELDS = ['color', 'welcome', 'address', 'phone', 'checkin', 'checkout', 'promptpay', 'bank', 'bankAcc', 'accName', 'terms'];
r.put('/settings', requireActive, admin, ah(async (req, res) => {
  const t = req.tenant, d = req.body || {}, cur = settingsOf(t), patch = {};
  for (const k of TEXT_FIELDS) if (d[k] !== undefined) patch[k] = str(d[k], 1000);
  for (const [k, [lo, hi]] of Object.entries(NUM_FIELDS)) if (d[k] !== undefined) patch[k] = Math.min(hi, Math.max(lo, int(d[k])));
  if (patch.color && !/^#[0-9A-Fa-f]{6}$/.test(patch.color)) throw bad('รหัสสีไม่ถูกต้อง');
  if (d.mapUrl !== undefined) {
    const u = str(d.mapUrl, 500).trim();
    if (u && !/^https?:\/\/\S+$/i.test(u)) throw bad('ลิงก์แผนที่ต้องขึ้นต้นด้วย https:// (คัดลอกจากปุ่ม "แชร์" ใน Google Maps)');
    patch.mapUrl = u;
  }
  if (d.guestId !== undefined) { if (!GUEST_ID_MODES.includes(d.guestId)) throw bad('ตัวเลือกข้อมูลบัตรผู้เข้าพักไม่ถูกต้อง'); patch.guestId = d.guestId; }
  if (d.lateUntil !== undefined) { if (!LATE_OPTIONS.includes(d.lateUntil)) throw bad('เวลาปิดรับจองข้ามคืนไม่ถูกต้อง'); patch.lateUntil = d.lateUntil; }
  // ช่องทางรับเงิน: เลือกพร้อมเพย์ / เลขบัญชี / ทั้งสองอย่าง (อย่างน้อย 1) · ช่องที่เปิดต้องกรอกครบ
  if (d.payPromptpay !== undefined || d.payBank !== undefined) {
    const pp = !!d.payPromptpay, bk = !!d.payBank, v = { ...cur, ...patch };
    if (!pp && !bk) throw bad('เลือกช่องทางรับเงินอย่างน้อย 1 ช่องทาง (พร้อมเพย์ หรือ เลขบัญชี)');
    if (pp) { const n = String(v.promptpay || '').replace(/\D/g, ''); if (!/^(0\d{9}|\d{13})$/.test(n)) throw bad('เลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลข 13 หลัก'); }
    if (bk && !(v.bank && v.bankAcc && v.accName)) throw bad('กรอกธนาคาร เลขบัญชี และชื่อบัญชีให้ครบ');
    patch.payPromptpay = pp; patch.payBank = bk;
  }
  if (d.keyDeposit) {
    const k = d.keyDeposit;
    patch.keyDeposit = {
      enabled: !!k.enabled, mode: k.mode === 'online' ? 'online' : 'checkin',
      items: (k.items || []).slice(0, 10).map((i, n) => ({ id: str(i.id, 20) || 'kd' + (n + 1), label: str(i.label, 80) || 'เงินประกัน', amount: Math.max(0, int(i.amount)), per: i.per === 'booking' ? 'booking' : 'room', enabled: i.enabled !== false })),
    };
  }
  if (d.extras !== undefined) patch.extras = cleanCatalog(d.extras);
  if (d.notify) {
    const n = d.notify;
    patch.notify = {
      email: !!n.email,
      reminderDays: Math.min(14, Math.max(0, int(n.reminderDays, 1))),
      events: Object.fromEntries(Object.keys(cur.notify.events).map((e) => [e, !!(n.events || {})[e]])),
      ...(await mergeLineSettings(cur.notify, n)),
    };
  }
  if (d.mail) patch.mail = mergeMail(cur.mail, d.mail);
  if (d.invoice) {
    const inv = d.invoice;
    patch.invoice = { ...cur.invoice, vat: !!inv.vat, ...Object.fromEntries(['legalName', 'taxId', 'branch', 'address', 'prefixRc', 'prefixInv'].filter((k) => inv[k] !== undefined).map((k) => [k, str(inv[k], 300)])) };
    if (patch.invoice.vat && !/^\d{13}$/.test(patch.invoice.taxId)) throw bad('เลขประจำตัวผู้เสียภาษีของที่พักต้องเป็นตัวเลข 13 หลัก');
  }
  const data = { settings: mergeDeep(cur, patch) };
  if (d.i18n !== undefined) data.settings.i18n = cleanI18n(d.i18n); // คำแปล EN/ZH: แทนที่ทั้งชุด (ลบช่องไหน = กลับไปใช้ภาษาไทย)
  if (d.name !== undefined) { if (!str(d.name)) throw bad('กรอกชื่อที่พัก'); data.name = str(d.name, 120); }
  if (d.type !== undefined && ROOM_TYPES_OF_PROPERTY.includes(d.type)) data.type = d.type;
  await prisma.tenant.update({ where: { id: t.id }, data });
  res.json({ message: 'บันทึกการตั้งค่าแล้ว' });
}));

// ---------- แพ็กเกจและการชำระค่าบริการ (Admin เท่านั้น · ใช้ได้แม้ถูกล็อก) ----------
r.get('/billing', admin, ah(async (req, res) => {
  const t = req.tenant;
  const [legacy, cfg, payments, st] = await Promise.all([
    prisma.plan.findMany({ orderBy: { sort: 'asc' }, select: { id: true, name: true } }),
    prisma.platformConfig.findUnique({ where: { id: 1 } }),
    prisma.subscriptionPayment.findMany({ where: { tenantId: t.id }, orderBy: { createdAt: 'desc' }, select: { id: true, planId: true, amount: true, vat: true, status: true, reason: true, createdAt: true, decidedAt: true } }),
    tenantStatus(prisma, t),
  ]);
  const pricing = pricingOf(cfg);
  res.json({ plan: t.plan, expiresAt: t.expiresAt, status: st, sizes: pricing.sizes, plans: allPlans(pricing), vat: pricing.vat, legacy, payTo: cfg?.platformPay || {}, payments });
}));

r.post('/billing/payments', admin, ah(async (req, res) => {
  const t = req.tenant, pricing = pricingOf(await prisma.platformConfig.findUnique({ where: { id: 1 } }));
  const plan = allPlans(pricing).find((p) => p.id === String(req.body?.planId));
  if (!plan) throw bad('แพ็กเกจนี้ไม่เปิดให้ชำระแล้ว กรุณารีเฟรชหน้าแล้วเลือกแพ็กเกจใหม่');
  if (!t.enabled) throw bad('บัญชีถูกระงับ กรุณาติดต่อทีมงาน');
  if (!isImageDataUrl(req.body?.slip)) throw bad('กรุณาแนบสลิปการโอน');
  if (await prisma.subscriptionPayment.count({ where: { tenantId: t.id, status: 'pending' } })) throw bad('มีสลิปรอตรวจอยู่แล้ว');
  await prisma.subscriptionPayment.create({ data: { tenantId: t.id, planId: plan.id, amount: plan.price, vat: plan.vat, slip: req.body.slip, createdAt: today() } });
  res.status(201).json({ message: 'ส่งสลิปแล้ว ทีมงานจะตรวจสอบภายใน 24 ชั่วโมง' });
}));

// ---------- ผู้ใช้งาน / Operator (Admin เท่านั้น) ----------
r.get('/users', requireActive, admin, ah(async (req, res) => {
  const users = await prisma.user.findMany({ where: { tenantId: req.tenant.id }, orderBy: { createdAt: 'asc' } });
  res.json({ users: users.map(publicUser), perms: PERMS, presets: ROLE_PRESETS, canFull: req.user.role === 'owner' });
}));

// สิทธิ์เต็ม (perms.admin): เจ้าของเท่านั้นที่ให้/ถอน และแก้ไขหรือปิดบัญชีสิทธิ์เต็ม (กันผู้จัดการตั้งผู้จัดการเพิ่ม หรือยึดบัญชีกันเอง)
const ownerOnly = (req) => { if (req.user.role !== 'owner') throw forbidden('ผู้ใช้สิทธิ์เต็ม จัดการได้เฉพาะเจ้าของที่พัก'); };
function permsFrom(req, d) {
  if (d.perms?.admin) { ownerOnly(req); return FULL_PERMS; }
  const perms = Object.fromEntries(PERMS.map((p) => [p[0], !!(d.perms || {})[p[0]]]));
  if (!Object.values(perms).some(Boolean)) throw bad('เลือกสิทธิ์อย่างน้อย 1 รายการ');
  return perms;
}
r.post('/users', requireActive, admin, ah(async (req, res) => {
  const d = req.body || {}, email = str(d.email, 120).toLowerCase(), name = str(d.name, 120);
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) throw bad('กรอกชื่อและอีเมลให้ถูกต้อง');
  if (String(d.password || '').length < 8) throw bad('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
  if (await prisma.user.findUnique({ where: { email } })) throw bad('อีเมลนี้มีผู้ใช้แล้ว');
  await prisma.user.create({ data: { email, name, role: 'operator', tenantId: req.tenant.id, perms: permsFrom(req, d), passwordHash: await bcrypt.hash(String(d.password), 10) } });
  res.status(201).json({ message: 'สร้าง Operator แล้ว · เข้าสู่ระบบด้วย ' + email });
}));

r.patch('/users/:id', requireActive, admin, ah(async (req, res) => {
  const u = await prisma.user.findFirst({ where: { id: req.params.id, tenantId: req.tenant.id, role: 'operator' } });
  if (!u) throw notFound();
  if (isFull(u)) ownerOnly(req);
  const d = req.body || {}, data = {};
  if (d.name !== undefined) data.name = str(d.name, 120);
  if (d.email !== undefined) {
    const em = str(d.email, 120).toLowerCase();
    const other = await prisma.user.findUnique({ where: { email: em } });
    if (other && other.id !== u.id) throw bad('อีเมลนี้มีผู้ใช้แล้ว');
    data.email = em;
  }
  if (d.perms) data.perms = permsFrom(req, d);
  if (typeof d.active === 'boolean') data.active = d.active;
  if (d.password) { if (String(d.password).length < 8) throw bad('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร'); data.passwordHash = await bcrypt.hash(String(d.password), 10); }
  await prisma.user.update({ where: { id: u.id }, data });
  res.json({ message: 'บันทึกผู้ใช้แล้ว' });
}));

export default r;
