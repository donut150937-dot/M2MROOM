// /api/owner/leases — ห้องเช่ารายเดือน: สัญญา บิล รับเงิน ใบเสร็จ ย้ายออก (การคำนวณอยู่ใน services/leases.js)
// สิทธิ์: leases = ดู/จดมิเตอร์/ออกบิล · leases + payments = รับเงิน · leases + docs = ใบเสร็จ · admin = ทำ/แก้/ปิดสัญญา เงินประกัน รูปบัตร
import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { prisma } from '../db.js';
import { ah, bad, notFound, str, int } from '../lib/http.js';
import { today, hhmm, addDays, isDate, isMonth, monthShift, nightsList, th, money } from '../lib/dates.js';
import { PM, can } from '../lib/constants.js';
import { settingsOf, payOf } from '../lib/defaults.js';
import { requirePerm } from '../middleware/auth.js';
import { loadCtx, roomsOf, roomClosed, bookedOn, heldRoomIds, overlaps, roomNo, typeName } from '../services/inventory.js';
import { payRec, histAdd, idCheck } from '../services/bookings.js';
import { storeSlip, slipUrl, paysOut } from '../services/slips.js';
import { parseIdPhoto, idPhotoSig } from '../services/idphotos.js';
import { issueLeaseDoc, leaseDocView, peekDocNo } from '../services/documents.js';
import { lineOffered } from '../services/notify.js';
import { newLinkKey } from '../services/lineLink.js';
import { isFriend } from '../services/lineSettings.js';
import { canLinkLease, leaseLinkUrl, notifyLease, notifyLeases } from '../services/leaseLine.js';
import { LANGS, siteName } from '../lib/i18n.js';
import { signOf, signsFor } from '../services/signs.js';
import { syncRooms } from '../services/ota.js';
import { isImageDataUrl } from './public.routes.js';
import { config } from '../config.js';
import { UTIL, FOREVER, billSort, dueOf, billState, lastMeter, nextMonth, monthPart, monthBill, finalBill, settlePlan, editItems, termsInput, meterInput, meterChange, validDue, dateOr, leaseEnd } from '../services/leases.js';

const r = Router();
r.use(requirePerm('leases'));
const admin = requirePerm('admin'), PHOTO_MAX = 8;
const LIVE = { in: ['active', 'ended'] };
const mTxt = (m) => th(m + '-01').slice(2); // "ม.ค. 2570"

// ---------- รูปแบบข้อมูลที่ส่งออก ----------
const billOut = (b) => ({ id: b.id, leaseId: b.leaseId, kind: b.kind, month: b.month, from: b.from, to: b.to, items: b.items, total: b.total, paid: b.paid, left: dueOf(b), due: b.due, state: billState(b), pays: paysOut(b.pays), docs: b.docs.map((d) => ({ no: d.no, at: d.at, total: d.total })), createdAt: b.createdAt });
const leaseOut = (l) => ({
  id: l.id, code: l.code, status: l.status, roomId: l.roomId, roomNo: l.room.number, typeName: l.room.type.name, name: l.name, phone: l.phone, people: l.people,
  start: l.start, end: l.end, out: l.out, rent: l.rent, dueDay: l.dueDay, terms: l.terms, deposit: { amount: l.deposit.amount, status: l.deposit.status }, line: !!l.notify?.line,
});
const ROOM = { room: { select: { number: true, type: { select: { name: true } } } } };
const byRoom = (a, b) => a.room.number.localeCompare(b.room.number, undefined, { numeric: true }) || a.start.localeCompare(b.start);
const photoUrl = (id) => `${config.apiUrl}/api/public/leasephotos/${id}/${idPhotoSig('lease:' + id)}`;

async function getLease(req, id = req.params.id) {
  const l = await prisma.lease.findFirst({ where: { id: String(id), tenantId: req.tenant.id }, include: { ...ROOM, bills: true } });
  if (!l) throw notFound('ไม่พบสัญญาเช่า');
  l.bills.sort(billSort);
  return l;
}
async function getBill(req) {
  const b = await prisma.leaseBill.findFirst({ where: { id: String(req.params.bid), tenantId: req.tenant.id } });
  if (!b) throw notFound('ไม่พบบิล');
  const l = await getLease(req, b.leaseId);
  if (l.status === 'cancelled') throw bad('สัญญานี้ถูกยกเลิกแล้ว');
  return { b: l.bills.find((x) => x.id === b.id), l };
}
const active = (l) => { if (l.status !== 'active') throw bad(l.status === 'ended' ? 'ปิดสัญญานี้ไปแล้ว' : 'สัญญานี้ถูกยกเลิกแล้ว'); };
const note = (db, l, req, text, data = {}) => db.lease.update({ where: { id: l.id }, data: { ...data, hist: histAdd(l, req.user, text) } });

async function detail(req, id) {
  const l = await getLease(req, id), full = can(req.user, 'admin');
  const photos = full ? await prisma.leasePhoto.findMany({ where: { leaseId: l.id }, orderBy: { createdAt: 'asc' }, select: { id: true } }) : [];
  const ts = settingsOf(req.tenant), nt = l.notify || {}, msgs = nt.line || nt.linkUsed ? await prisma.outboxMessage.findMany({ where: { tenantId: req.tenant.id, code: l.code }, orderBy: { ts: 'desc' }, take: 5, select: { id: true, subject: true, status: true, error: true, ts: true } }) : [];
  const d = l.deposit, slip = (x) => (x?.slip ? { ...x, slip: slipUrl(x.slip) } : x);
  return {
    ...leaseOut(l), pay: payOf(ts), place: req.tenant.name, // ใส่ในข้อความแจ้งบิล
    notify: { line: !!nt.line, lineName: nt.lineName || '', linePic: nt.linePic || '', lineFriend: nt.lineFriend }, messages: msgs,
    lineLink: { on: lineOffered(ts.notify), can: canLinkLease(l), url: leaseLinkUrl(req.tenant.slug, l), names: Object.fromEntries(LANGS.map((k) => [k, siteName(req.tenant, ts, k)])) },
    email: l.email, note: l.note, meter: l.meter, hist: l.hist, createdAt: l.createdAt, until: l.status === 'active' ? leaseEnd(l) : l.out,
    deposit: { ...d, collect: slip(d.collect), settle: slip(d.settle) },
    ...(full ? { idcard: l.idcard, photos: photos.map((p) => ({ id: p.id, src: photoUrl(p.id) })), photoMax: PHOTO_MAX } : {}),
    bills: l.bills.map(billOut).reverse(), last: lastMeter(l, l.bills), next: nextMonth(l, l.bills), left: l.bills.reduce((a, b) => a + dueOf(b), 0),
    // ยกเลิกได้เฉพาะสัญญาที่ยังไม่มีเงินเข้า (ทำผิดห้อง/ผิดคน)
    canCancel: l.status === 'active' && l.deposit.status !== 'held' && !l.bills.some((b) => b.pays.length || b.docs.length),
  };
}

// ---------- ห้องว่างสำหรับทำสัญญา ----------
// การจองรายวันของห้อง z ที่พักอยู่ตอนนี้ · ผู้เช่าเดิมที่เคยลงเป็นรายวันไว้ ทำสัญญาทับการจองของตัวเองได้
const staying = (ctx, z) => ctx.bookings.filter((b) => overlaps(b, today(), addDays(today(), 1)) && b.items.some((i) => i.roomId === z.id));
// สิ่งที่ชนกับการปล่อยเช่าห้อง z ตั้งแต่ start ถึง until (ไม่รวม) · ดูเฉพาะคืนนี้เป็นต้นไป · own = การจองของผู้เช่าเอง (ไม่นับว่าชน)
function clashes(ctx, z, start, until, exceptId, own = []) {
  const from = start > today() ? start : today(), out = [], span = (a, b) => `${th(a)} – ${th(b)}`;
  const type = ctx.bookings.filter((b) => overlaps(b, from, until) && b.items.some((i) => i.typeId === z.typeId || i.roomId === z.id));
  for (const b of type) if (!own.includes(b) && b.items.some((i) => i.roomId === z.id)) out.push(`${b.name} (${b.code}) ${span(b.checkin, b.checkout)}`);
  for (const l of ctx.leases) if (l.roomId === z.id && l.id !== exceptId && l.start < until && start < l.until) out.push(`สัญญารายเดือน ${l.name} (${l.code}) ตั้งแต่ ${th(l.start)}${l.until === FOREVER ? '' : ' ถึง ' + th(l.until)}`);
  const ota = [...ctx.ota].filter(([k]) => { const [id, d] = k.split('|'); return id === z.id && d >= from && d < until; }).sort((a, b) => a[0].localeCompare(b[0]));
  if (ota.length) out.push(`ขายผ่าน ${ota[0][1].channel} แล้ว คืนวันที่ ${th(ota[0][0].split('|')[1])}${ota.length > 1 ? ` และอีก ${ota.length - 1} คืน` : ''}`);
  if (heldRoomIds(ctx, from, until).includes(z.id)) out.push('มีลูกค้ากำลังจองห้องนี้อยู่ (ล็อกไว้) ลองใหม่อีกครั้งในไม่กี่นาที');
  // การจองที่ยังไม่ได้จัดห้อง ต้องมีห้องเหลือพอในหมวดนี้
  if (!out.length && z.active) {
    const nights = new Set(type.filter((b) => b.items.some((i) => i.typeId === z.typeId && !i.roomId)).flatMap((b) => nightsList(b.checkin > from ? b.checkin : from, b.checkout < until ? b.checkout : until)));
    const short = [...nights].sort().find((d) => !roomClosed(ctx, z.id, d) && roomsOf(ctx, z.typeId, true).filter((n) => n.id !== z.id && !roomClosed(ctx, n.id, d)).length < bookedOn(ctx, z.typeId, d) - own.filter((b) => b.checkin <= d && d < b.checkout).length);
    if (short) out.push(`ห้องหมวดนี้จะไม่พอสำหรับการจองที่ยังไม่ได้จัดห้อง คืนวันที่ ${th(short)}`);
  }
  return out;
}
// stay = การจองที่พักอยู่ตอนนี้ · rest = เหตุผลที่ยังไม่ว่าง เมื่อไม่นับการจองนั้น
const stayOut = (ctx, z, start) => { const own = staying(ctx, z); return own.length ? { stay: own.map((b) => ({ code: b.code, name: b.name, checkin: b.checkin, checkout: b.checkout })), rest: clashes(ctx, z, start, FOREVER, undefined, own)[0] || '' } : {}; };
r.get('/rooms', admin, ah(async (req, res) => {
  const start = isDate(req.query.start) ? req.query.start : today();
  const [ctx, last] = await Promise.all([
    loadCtx(prisma, req.tenant.id),
    prisma.lease.findFirst({ where: { tenantId: req.tenant.id }, orderBy: { createdTs: 'desc' }, select: { terms: true, dueDay: true } }),
  ]);
  res.json({
    start, photoMax: PHOTO_MAX, last: last && { dueDay: last.dueDay, terms: last.terms }, // ราคาต่อหน่วยที่ใช้ล่าสุด เติมให้ในฟอร์ม
    types: ctx.roomTypes.map((x) => ({ id: x.id, name: x.name, rooms: roomsOf(ctx, x.id, false).map((z) => ({ id: z.id, number: z.number, floor: z.floor, busy: clashes(ctx, z, start, FOREVER)[0] || '', ...stayOut(ctx, z, start) })) })).filter((x) => x.rooms.length),
  });
}));

// ---------- หน้าบิลประจำเดือน ----------
r.get('/', ah(async (req, res) => {
  const t0 = today(), m = isMonth(req.query.m) ? req.query.m : t0.slice(0, 7), W = { tenantId: req.tenant.id };
  const [act, ended] = await Promise.all([
    prisma.lease.findMany({ where: { ...W, status: 'active' }, include: { ...ROOM, bills: true } }),
    prisma.lease.findMany({ where: { ...W, status: 'ended', bills: { some: { OR: [{ month: m }, { paid: { lt: prisma.leaseBill.fields.total } }] } } }, include: { ...ROOM, bills: true } }),
  ]);
  const rows = [], add = (a, f) => a.reduce((s, x) => s + f(x), 0);
  for (const l of [...act, ...ended].sort(byRoom)) {
    l.bills.sort(billSort);
    const bills = l.bills.filter((b) => b.month === m), older = l.bills.filter((b) => b.month !== m && dueOf(b) > 0), next = nextMonth(l, l.bills);
    const wait = l.status === 'active' && next && next <= m && monthPart(l, m).days > 0 && !bills.some((b) => b.kind === 'month');
    if (!bills.length && !wait && !older.length) continue;
    rows.push({ lease: leaseOut(l), bills: bills.map(billOut), last: lastMeter(l, l.bills), next, wait: !!wait, base: wait && next === m ? monthBill(l, l.bills, m, {}, { first: true }).items : null, older: older.map((b) => ({ id: b.id, month: b.month, left: dueOf(b), late: billState(b) === 'late' })) });
  }
  const all = rows.flatMap((x) => x.bills);
  res.json({
    month: m, today: t0, maxMonth: monthShift(t0.slice(0, 7), 1), rows, active: act.length,
    sum: { rooms: act.filter((l) => monthPart(l, m).days > 0).length, billed: add(all, (b) => b.total), paid: add(all, (b) => b.paid), left: add(all, (b) => b.left), late: all.filter((b) => b.state === 'late').length, wait: rows.filter((x) => x.wait).length, older: add(rows, (x) => add(x.older, (b) => b.left)) },
  });
}));

r.get('/contracts', ah(async (req, res) => {
  const list = await prisma.lease.findMany({ where: { tenantId: req.tenant.id }, include: { ...ROOM, bills: { select: { total: true, paid: true } } } }), rank = { active: 0, ended: 1, cancelled: 2 };
  res.json({ today: today(), list: list.sort((a, b) => rank[a.status] - rank[b.status] || byRoom(a, b)).map((l) => ({ ...leaseOut(l), left: l.status === 'cancelled' ? 0 : l.bills.reduce((a, b) => a + dueOf(b), 0) })) });
}));

// ---------- สัญญา ----------
function personInput(d) {
  const v = { name: str(d.name, 120), phone: str(d.phone, 30), email: str(d.email, 120), people: Math.min(20, Math.max(1, int(d.people, 1))), idcard: str(d.idcard, 20), note: str(d.note, 1000) };
  if (!v.name || !v.phone) throw bad('กรอกชื่อและเบอร์โทรผู้เช่า');
  if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) throw bad('อีเมลไม่ถูกต้อง');
  if (/^\d{13}$/.test(v.idcard) && idCheck('thai', v.idcard)) throw bad(idCheck('thai', v.idcard));
  return v;
}
const rentInput = (v) => { const n = Math.round(Number(v)); if (!(n > 0 && n <= 1e7)) throw bad('กรอกค่าเช่าต่อเดือน'); return n; };
const depInput = (v) => { const n = Math.round(Number(v || 0)); if (!(n >= 0 && n <= 1e7)) throw bad('เงินประกันไม่ถูกต้อง'); return n; };
const methodOf = (v) => { if (!PM[v]) throw bad('เลือกวิธีชำระเงิน'); return v; };
async function slipOf(req, v) { if (!v) return { ref: null, undo: async () => {} }; if (!isImageDataUrl(v)) throw bad('รูปสลิปไม่ถูกต้อง'); return storeSlip(prisma, req.tenant.id, v); }

r.post('/', admin, ah(async (req, res) => {
  const d = req.body || {}, t = req.tenant, t0 = today();
  const z = await prisma.room.findFirst({ where: { id: String(d.roomId || ''), tenantId: t.id } });
  if (!z) throw bad('เลือกห้อง');
  const person = personInput(d), start = dateOr(d.start, 'เลือกวันเข้าอยู่'), end = d.end ? dateOr(d.end, 'วันสิ้นสุดสัญญาไม่ถูกต้อง') : '';
  if (start < '2000-01-01' || start > addDays(t0, 366)) throw bad('วันเข้าอยู่ไม่ถูกต้อง');
  if (end && end <= start) throw bad('วันสิ้นสุดสัญญาต้องหลังวันเข้าอยู่');
  const rent = rentInput(d.rent), dueDay = validDue(d.dueDay ?? 5), terms = termsInput(d), sm = start.slice(0, 7);
  // ผู้เช่าที่อยู่มาก่อนใช้ระบบ: เริ่มออกบิลในระบบตั้งแต่เดือนที่เลือก (เลขมิเตอร์เริ่มต้น = เลขที่จดครั้งล่าสุด)
  terms.from = d.old ? String(d.from || '') : sm;
  if (d.old && start > t0) throw bad('ผู้เช่าอยู่มาก่อนแล้ว: วันเข้าอยู่ต้องไม่เกินวันนี้');
  if (d.old && !(isMonth(terms.from) && terms.from >= sm && terms.from <= monthShift(t0.slice(0, 7), 1))) throw bad('เลือกเดือนแรกที่จะออกบิลในระบบ (ไม่ก่อนเดือนที่เข้าอยู่ และไม่เกินเดือนหน้า)');
  if (!d.old && start < addDays(t0, -62)) throw bad('เข้าอยู่มานานแล้ว · เลือก "ผู้เช่าอยู่มาก่อนแล้ว" แล้วใส่เดือนแรกที่จะออกบิล');
  const meter = meterInput(d.meter, terms), amount = depInput(d.deposit), paid = amount > 0 && !!d.depositPaid, method = paid ? methodOf(d.depositMethod) : '';
  const photos = (Array.isArray(d.photos) ? d.photos : []).slice(0, PHOTO_MAX).map(parseIdPhoto);
  await syncRooms(prisma, t.id, [z.id]);
  const slip = await slipOf(req, paid && d.depositSlip);
  const base = { ...person, roomId: z.id, start, end, rent, dueDay, terms, meter };
  const first = d.old ? null : monthBill({ ...base, out: '' }, [], sm, {}, { first: true });
  let l;
  try {
    l = await prisma.$transaction(async (tx) => {
      const ctx = await loadCtx(tx, t.id), own = d.old && Array.isArray(d.own) ? staying(ctx, z).filter((b) => d.own.includes(b.code)) : [], hit = clashes(ctx, z, start, FOREVER, undefined, own);
      if (hit.length) throw bad(`ห้อง ${z.number} ปล่อยเช่าตั้งแต่ ${th(start)} ไม่ได้: ${hit.slice(0, 3).join(' · ')}${hit.length > 3 ? ` และอีก ${hit.length - 3} รายการ` : ''} · ย้ายหรือยกเลิกรายการเหล่านี้ก่อน`);
      return tx.lease.create({ data: {
        ...base, tenantId: t.id, code: 'RM' + randomInt(100000, 1000000), createdAt: t0,
        deposit: { amount, status: paid ? 'held' : 'none', ...(paid ? { collect: { at: d.old ? start : t0, ...(d.old ? {} : { time: hhmm(new Date()) }), method, by: req.user.name || '', ...(slip.ref ? { slip: slip.ref } : {}) } } : {}) },
        hist: histAdd({}, req.user, `${own.length ? `ผู้เช่าเดิม ลงรายวันไว้ที่ ${own.map((b) => b.code).join(', ')} · ` : ''}ทำสัญญาเช่าห้อง ${z.number} เริ่ม ${th(start)} ค่าเช่า ${money(rent)}/เดือน${amount ? ` · เงินประกัน ${money(amount)}${paid ? ` รับแล้ว (${PM[method]})` : ' ยังไม่ได้รับ'}` : ''}`),
        ...(first ? { bills: { create: [{ ...first, tenantId: t.id, pays: [], docs: [], createdAt: t0 }] } } : {}),
        ...(photos.length ? { photos: { create: photos.map((p) => ({ ...p, by: req.user.name || '' })) } } : {}),
      } });
    }, { timeout: 20000 });
  } catch (x) { await slip.undo(); throw x; }
  res.status(201).json({ message: `ทำสัญญาห้อง ${z.number} แล้ว · ปิดขายรายวันให้อัตโนมัติ`, lease: await detail(req, l.id) });
}));

r.get('/:id', ah(async (req, res) => res.json(await detail(req, req.params.id))));

// แก้ข้อมูลสัญญา · ส่งเฉพาะช่องที่แก้ · ราคาใหม่มีผลกับบิลที่ออกหลังจากนี้
const LABEL = { name: 'ชื่อ', phone: 'โทร', email: 'อีเมล', people: 'ผู้พัก', idcard: 'เลขบัตร', note: 'หมายเหตุ', end: 'สิ้นสุดสัญญา', rent: 'ค่าเช่า', dueDay: 'จ่ายทุกวันที่' };
r.put('/:id', admin, ah(async (req, res) => {
  const l = await getLease(req), d = req.body || {}, data = {}, ch = [];
  active(l);
  Object.assign(data, personInput({ ...l, ...d }));
  data.end = d.end === undefined ? l.end : d.end ? dateOr(d.end, 'วันสิ้นสุดสัญญาไม่ถูกต้อง') : '';
  if (data.end && data.end <= l.start) throw bad('วันสิ้นสุดสัญญาต้องหลังวันเข้าอยู่');
  data.rent = d.rent === undefined ? l.rent : rentInput(d.rent);
  data.dueDay = d.dueDay === undefined ? l.dueDay : validDue(d.dueDay);
  const show = (k, v) => (k === 'rent' ? money(v) : k === 'end' ? (v ? th(v) : 'ไม่กำหนด') : v || '-');
  for (const k of Object.keys(LABEL)) if (data[k] !== l[k]) ch.push(k === 'idcard' || k === 'note' ? `แก้${LABEL[k]}` : `${LABEL[k]} ${show(k, l[k])} → ${show(k, data[k])}`);
  if (d.water || d.elec || d.fees) {
    data.terms = { ...termsInput({ ...l.terms, ...d }), from: l.terms.from };
    data.meter = meterChange(d.meter, l, data.terms);
    const one = (x) => (x.mode === 'meter' ? `${x.rate} บาท/หน่วย` : x.mode === 'flat' ? `เหมา ${money(x.flat)}` : 'ไม่คิด');
    for (const [k, n] of Object.entries(UTIL)) if (one(l.terms[k]) !== one(data.terms[k])) ch.push(`${n} ${one(l.terms[k])} → ${one(data.terms[k])}`);
    if (JSON.stringify(l.terms.fees) !== JSON.stringify(data.terms.fees)) ch.push('แก้ค่าบริการประจำเดือน');
  }
  if (d.deposit !== undefined && depInput(d.deposit) !== l.deposit.amount) {
    if (l.deposit.status !== 'none') throw bad('รับเงินประกันแล้ว แก้จำนวนไม่ได้');
    data.deposit = { ...l.deposit, amount: depInput(d.deposit) };
    ch.push(`เงินประกัน ${money(l.deposit.amount)} → ${money(data.deposit.amount)}`);
  }
  if (!ch.length) throw bad('ข้อมูลเหมือนเดิม ไม่มีอะไรเปลี่ยน');
  await note(prisma, l, req, 'แก้สัญญา: ' + ch.join(' · '), data);
  res.json({ message: 'บันทึกสัญญาแล้ว', lease: await detail(req, l.id) });
}));

r.post('/:id/cancel', admin, ah(async (req, res) => {
  const l = await getLease(req);
  active(l);
  if (l.deposit.status === 'held' || l.bills.some((b) => b.pays.length || b.docs.length)) throw bad('สัญญานี้มีเงินเข้าหรือออกใบเสร็จแล้ว ยกเลิกไม่ได้ · ใช้ "ย้ายออก" แทน');
  await note(prisma, l, req, 'ยกเลิกสัญญา (ทำผิด)', { status: 'cancelled' });
  res.json({ message: `ยกเลิกสัญญาห้อง ${l.room.number} แล้ว · ห้องกลับมาขายรายวันได้`, lease: await detail(req, l.id) });
}));

r.post('/:id/photos', admin, ah(async (req, res) => {
  const l = await getLease(req), p = parseIdPhoto(req.body?.photo);
  if (await prisma.leasePhoto.count({ where: { leaseId: l.id } }) >= PHOTO_MAX) throw bad(`แนบรูปได้ไม่เกิน ${PHOTO_MAX} รูป`);
  await prisma.leasePhoto.create({ data: { leaseId: l.id, ...p, by: req.user.name || '' } });
  await note(prisma, l, req, 'แนบรูปบัตร/สัญญา');
  res.status(201).json({ message: 'บันทึกรูปแล้ว', lease: await detail(req, l.id) });
}));
r.delete('/:id/photos/:pid', admin, ah(async (req, res) => {
  const l = await getLease(req);
  if (!(await prisma.leasePhoto.deleteMany({ where: { id: String(req.params.pid), leaseId: l.id } })).count) throw notFound('ไม่พบรูป');
  await note(prisma, l, req, 'ลบรูปบัตร/สัญญา');
  res.json({ message: 'ลบรูปแล้ว', lease: await detail(req, l.id) });
}));

r.post('/:id/deposit', admin, ah(async (req, res) => {
  const l = await getLease(req), d = req.body || {};
  active(l);
  if (l.deposit.status !== 'none' || !l.deposit.amount) throw bad(l.deposit.amount ? 'รับเงินประกันไปแล้ว' : 'สัญญานี้ไม่มีเงินประกัน');
  const method = methodOf(d.method), slip = await slipOf(req, d.slip);
  await note(prisma, l, req, `รับเงินประกัน ${money(l.deposit.amount)} (${PM[method]})`, { deposit: { ...l.deposit, status: 'held', collect: { at: today(), time: hhmm(new Date()), method, by: req.user.name || '', ...(slip.ref ? { slip: slip.ref } : {}) } } });
  res.json({ message: 'บันทึกรับเงินประกันแล้ว', lease: await detail(req, l.id) });
}));

// ---------- LINE ของผู้เช่า ----------
const lineTxt = (m) => (!m ? '' : m.status === 'failed' ? ' · ส่ง LINE ไม่สำเร็จ' : ' · แจ้งผู้เช่าทาง LINE แล้ว');
// ลิงก์ให้ผู้เช่าเชื่อม LINE (ใช้ได้ครั้งเดียว) · reset = ออกลิงก์ใหม่ และยกเลิกการเชื่อมเดิม
r.post('/:id/line-link', ah(async (req, res) => {
  const l = await getLease(req), n = l.notify || {}, reset = !!req.body?.reset;
  active(l);
  if (!lineOffered(settingsOf(req.tenant).notify)) throw bad('ที่พักยังไม่ได้ตั้งค่า LINE (ตั้งค่าระบบจอง → การแจ้งเตือน)');
  if (n.line && !reset) throw bad('ผู้เช่าเชื่อมต่อ LINE แล้ว');
  if (n.linkKey && !reset) return res.json({ message: 'ลิงก์เดิมยังใช้ได้', lease: await detail(req, l.id) });
  await note(prisma, l, req, n.line ? `ยกเลิกการเชื่อมต่อ LINE (${n.lineName || '-'}) และออกลิงก์ใหม่` : n.linkKey ? 'ออกลิงก์เชื่อม LINE ใหม่ (ลิงก์เดิมใช้ไม่ได้แล้ว)' : 'สร้างลิงก์เชื่อม LINE', { notify: { line: false, linkKey: newLinkKey(l.code) } });
  res.json({ message: reset ? 'ออกลิงก์ใหม่แล้ว ลิงก์เดิมใช้ไม่ได้อีก' : 'สร้างลิงก์แล้ว ส่งให้ผู้เช่าได้เลย', lease: await detail(req, l.id) });
}));
// พนักงานกดส่งเอง: ตรวจก่อนว่าผู้เช่าเพิ่ม OA เป็นเพื่อนแล้ว · ส่งไม่ถึง = แจ้งเหตุผล
async function sendNow(req, l, ev, x) {
  if (!l.notify?.line) throw bad('ผู้เช่ายังไม่ได้เชื่อมต่อ LINE');
  const fr = await isFriend(settingsOf(req.tenant).notify, l.notify.lineUserId);
  if (fr === false) throw bad('ผู้เช่ายังไม่ได้เพิ่ม LINE OA ของที่พักเป็นเพื่อน จึงส่งข้อความไม่ถึง');
  if (fr && l.notify.lineFriend === false) { const { lineFriend, ...n } = l.notify; await prisma.lease.update({ where: { id: l.id }, data: { notify: n } }); } // eslint-disable-line no-unused-vars
  const m = await notifyLease(prisma, req.tenant, l, ev, x);
  if (!m) throw bad('ที่พักยังไม่ได้ตั้งค่า LINE (ตั้งค่าระบบจอง → การแจ้งเตือน)');
  if (m.status === 'failed') throw bad('ส่ง LINE ไม่สำเร็จ: ' + m.error);
}
r.post('/:id/line-send', ah(async (req, res) => {
  const l = await getLease(req);
  active(l);
  await sendNow(req, l, 'link');
  res.json({ message: 'ส่งข้อความทาง LINE แล้ว', lease: await detail(req, l.id) });
}));
r.post('/bills/:bid/line', ah(async (req, res) => {
  const { b, l } = await getBill(req);
  if (b.total <= 0) throw bad('บิลนี้ไม่มียอดที่ต้องชำระ');
  await sendNow(req, l, 'bill', { bill: b });
  await note(prisma, l, req, `ส่งบิล ${mTxt(b.month)} ทาง LINE`);
  res.json({ message: 'ส่งบิลทาง LINE แล้ว', lease: await detail(req, l.id) });
}));

// แจ้งย้ายออก { out } · ห้องเปิดขายรายวันตั้งแต่วันนั้น · out ว่าง = ยกเลิกการแจ้ง
r.post('/:id/notice', admin, ah(async (req, res) => {
  const l = await getLease(req), out = req.body?.out ? dateOr(req.body.out, 'เลือกวันย้ายออก') : '';
  active(l);
  if (out === l.out) throw bad(out ? 'แจ้งย้ายออกวันนี้ไว้แล้ว' : 'ยังไม่ได้แจ้งย้ายออก');
  if (out && (out < today() || out <= l.start)) throw bad('วันย้ายออกต้องเป็นวันนี้หรือหลังจากนี้ และหลังวันเข้าอยู่');
  if (l.out && (!out || out > l.out)) { // อยู่ต่อ: วันที่เปิดขายไปแล้วอาจมีคนจอง
    await syncRooms(prisma, req.tenant.id, [l.roomId]);
    const ctx = await loadCtx(prisma, req.tenant.id), hit = clashes(ctx, ctx.roomById.get(l.roomId), l.out, out || FOREVER, l.id);
    if (hit.length) throw bad(`ห้อง ${l.room.number} มีคนจองต่อแล้ว: ${hit.slice(0, 3).join(' · ')} · ย้ายห้องให้แขกก่อน`);
  }
  await note(prisma, l, req, out ? `แจ้งย้ายออก ${th(out)}` : `ยกเลิกการแจ้งย้ายออก (เดิม ${th(l.out)})`, { out });
  res.json({ message: out ? `บันทึกวันย้ายออก ${th(out)} แล้ว · เปิดขายรายวันตั้งแต่วันนั้น` : 'ยกเลิกการแจ้งย้ายออกแล้ว', lease: await detail(req, l.id) });
}));

// ปิดสัญญา: { out, water, elec, adds, back, method, slip } · preview = ดูสรุปก่อน ยังไม่บันทึก
r.post('/:id/settle', admin, ah(async (req, res) => {
  const l = await getLease(req), d = req.body || {}, t0 = today(), out = dateOr(d.out, 'เลือกวันย้ายออก');
  active(l);
  if (out > t0) throw bad('ปิดสัญญาได้ในวันที่ย้ายออก · ถ้ายังไม่ถึงวัน ใช้ "แจ้งย้ายออก" ไว้ก่อน');
  if (out <= l.start) throw bad('วันย้ายออกต้องหลังวันเข้าอยู่');
  const { bill, over } = finalBill({ ...l, out }, l.bills, out, d, l.room.number), held = l.deposit.status === 'held' ? l.deposit.amount : 0;
  const plan = settlePlan(l.bills, { ...bill, id: 'final' }, held);
  if (d.preview) return res.json({ bill, over, plan: { ...plan, use: undefined }, arrears: l.bills.filter((b) => dueOf(b)).map((b) => ({ month: b.month, kind: b.kind, left: dueOf(b) })) });
  const method = plan.refund > 0 ? methodOf(d.method) : '', slip = await slipOf(req, plan.refund > 0 && d.slip);
  const pay = (n) => ({ ...payRec(n, 'deposit', 'deposit') });
  const text = [`ปิดสัญญา ย้ายออก ${th(out)}`, bill.items.length && `บิลปิดสัญญา ${money(bill.total)}`, held && `เงินประกัน ${money(held)}`, plan.used && `หักค้างจ่าย ${money(plan.used)}`, plan.refund && `คืนผู้เช่า ${money(plan.refund)} (${PM[method]})`, plan.owe && `ยังค้าง ${money(plan.owe)}`].filter(Boolean).join(' · ');
  try {
    await prisma.$transaction(async (tx) => {
      const done = await tx.lease.updateMany({ where: { id: l.id, status: 'active' }, data: {
        status: 'ended', out, hist: histAdd(l, req.user, text),
        deposit: { ...l.deposit, status: held ? 'settled' : l.deposit.status, settle: { at: t0, time: hhmm(new Date()), by: req.user.name || '', held, credit: plan.credit, used: plan.used, refund: plan.refund, owe: plan.owe, method, ...(slip.ref ? { slip: slip.ref } : {}) } },
      } });
      if (!done.count) throw bad('สัญญานี้ถูกปิดไปแล้ว');
      const useOf = (id) => plan.use.find((u) => u[0] === id)?.[1] || 0;
      for (const b of l.bills) {
        const n = useOf(b.id);
        if (n && !(await tx.leaseBill.updateMany({ where: { id: b.id, paid: b.paid, total: b.total }, data: { paid: b.paid + n, pays: [...b.pays, pay(n)] } })).count) throw bad('มีการแก้บิลพร้อมกัน ลองใหม่อีกครั้ง');
      }
      if (bill.items.length) {
        const n = plan.credit ? -plan.credit : useOf('final');
        await tx.leaseBill.create({ data: { ...bill, tenantId: req.tenant.id, leaseId: l.id, paid: n, pays: n ? [pay(n)] : [], docs: [], createdAt: t0 } });
      }
    });
  } catch (x) { await slip.undo(); throw x; }
  res.json({ message: `ปิดสัญญาห้อง ${l.room.number} แล้ว · ห้องกลับมาขายรายวันได้`, lease: await detail(req, l.id) });
}));

// ---------- บิล ----------
// ออกบิลหลายห้องพร้อมกัน { month, rows: [{ leaseId, water: {prev,cur}, elec: {prev,cur}, adds }] } · ผิดห้องเดียว = ไม่ออกทั้งหมด
r.post('/bills', ah(async (req, res) => {
  const { month, rows } = req.body || {}, t0 = today();
  if (!isMonth(month) || month > monthShift(t0.slice(0, 7), 1)) throw bad('ออกบิลล่วงหน้าได้ไม่เกินเดือนหน้า');
  if (!Array.isArray(rows) || !rows.length) throw bad('เลือกห้องที่จะออกบิล');
  if (rows.length > 300 || new Set(rows.map((x) => x?.leaseId)).size !== rows.length) throw bad('รายการห้องไม่ถูกต้อง');
  const list = await prisma.lease.findMany({ where: { tenantId: req.tenant.id, id: { in: rows.map((x) => String(x.leaseId)) } }, include: { ...ROOM, bills: true } });
  if (list.length !== rows.length) throw notFound('ไม่พบสัญญาเช่า');
  const made = [], err = [];
  for (const x of rows) {
    const l = list.find((y) => y.id === x.leaseId), no = l.room.number;
    try {
      active(l);
      const next = nextMonth(l, l.bills);
      if (l.bills.some((b) => b.kind === 'month' && b.month === month)) throw bad(`ห้อง ${no}: ออกบิล ${mTxt(month)} แล้ว`);
      if (next !== month) throw bad(next && next < month ? `ห้อง ${no}: ออกบิล ${mTxt(next)} ก่อน` : `ห้อง ${no}: ไม่มีค่าเช่าใน ${mTxt(month)}`);
      made.push([l, monthBill(l, l.bills, month, x, { room: no })]);
    } catch (e) { if (!e.status) throw e; err.push(e.message.includes('ห้อง ' + no) ? e.message : `ห้อง ${no}: ${e.message}`); }
  }
  if (err.length) throw bad(err.slice(0, 5).join('\n') + (err.length > 5 ? `\nและอีก ${err.length - 5} ห้อง` : ''));
  const done = await prisma.$transaction(made.flatMap(([l, b]) => [
    prisma.leaseBill.create({ data: { ...b, tenantId: req.tenant.id, leaseId: l.id, pays: [], docs: [], createdAt: t0 } }),
    note(prisma, l, req, `ออกบิล ${mTxt(month)} ${money(b.total)}`),
  ])).catch((e) => { throw e.code === 'P2002' ? bad('มีคนออกบิลเดือนนี้ไปพร้อมกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง') : e; });
  const sent = await notifyLeases(prisma, req.tenant, made.map(([l], i) => [l, 'bill', { bill: done[i * 2] }])), fail = sent.filter((x) => x.m.status === 'failed'), ok = sent.length - fail.length;
  res.status(201).json({ message: `ออกบิล ${mTxt(month)} แล้ว ${made.length} ห้อง รวม ${money(made.reduce((a, x) => a + x[1].total, 0))}${ok ? ` · ส่งทาง LINE ${ok} ห้อง` : ''}${fail.length ? ` · ส่ง LINE ไม่สำเร็จ: ห้อง ${fail.map((x) => x.l.room.number).join(', ')}` : ''}` });
}));

const changed = async (q) => { if (!(await q).count) throw bad('มีการแก้บิลนี้พร้อมกัน · โหลดหน้าใหม่แล้วลองอีกครั้ง'); };
r.put('/bills/:bid', ah(async (req, res) => {
  const { b, l } = await getBill(req), d = req.body || {};
  if (b.docs.length) throw bad('ออกใบเสร็จของบิลนี้แล้ว แก้ไม่ได้');
  if (b.kind === 'final') throw bad('บิลปิดสัญญาแก้ไม่ได้ เพราะคิดเงินประกันไปแล้ว');
  if (l.bills.some((x) => billSort(b, x) < 0 && x.items.some((i) => i.cur != null)) && b.items.some((i) => i.cur != null && d[i.k]?.cur !== undefined && Number(d[i.k].cur) !== i.cur)) throw bad('มีบิลเดือนถัดไปใช้เลขมิเตอร์ต่อจากบิลนี้แล้ว · แก้เลขล่าสุดไม่ได้');
  const { items, total } = editItems(b, d, l.room.number), due = d.due ? dateOr(d.due, 'วันครบกำหนดไม่ถูกต้อง') : b.due;
  if (total < b.paid) throw bad(`รับเงินแล้ว ${money(b.paid)} ยอดใหม่ ${money(total)} น้อยกว่าเงินที่รับ`);
  await changed(prisma.leaseBill.updateMany({ where: { id: b.id, paid: b.paid }, data: { items, total, due } }));
  await note(prisma, l, req, `แก้บิล ${mTxt(b.month)}: ${money(b.total)} → ${money(total)}${due !== b.due ? ` · ครบกำหนด ${th(due)}` : ''}`);
  res.json({ message: 'แก้บิลแล้ว', lease: await detail(req, l.id) });
}));
r.delete('/bills/:bid', ah(async (req, res) => {
  const { b, l } = await getBill(req);
  active(l);
  if (b.pays.length || b.docs.length) throw bad('บิลนี้รับเงินหรือออกใบเสร็จแล้ว ลบไม่ได้');
  if (l.bills[l.bills.length - 1].id !== b.id) throw bad('ลบได้เฉพาะบิลล่าสุด');
  await changed(prisma.leaseBill.deleteMany({ where: { id: b.id, paid: 0 } }));
  await note(prisma, l, req, `ลบบิล ${mTxt(b.month)} ${money(b.total)}`);
  res.json({ message: 'ลบบิลแล้ว · ออกใหม่ได้', lease: await detail(req, l.id) });
}));

r.post('/bills/:bid/pay', requirePerm('payments'), ah(async (req, res) => {
  const { b, l } = await getBill(req), d = req.body || {}, left = dueOf(b), n = Math.round(Number(d.amount)), method = methodOf(d.method);
  if (!left) throw bad('บิลนี้ชำระครบแล้ว');
  if (!(n > 0 && n <= left)) throw bad(`ใส่จำนวนเงิน 1 – ${money(left)}`);
  const slip = await slipOf(req, d.slip);
  try {
    await changed(prisma.leaseBill.updateMany({ where: { id: b.id, paid: b.paid, total: b.total }, data: { paid: b.paid + n, pays: [...b.pays, { ...payRec(n, method, 'counter', slip.ref), by: req.user.name || '' }] } }));
  } catch (x) { await slip.undo(); throw x; }
  await note(prisma, l, req, `รับเงินบิล ${mTxt(b.month)} ${money(n)} (${PM[method]})${n < left ? ` · เหลือ ${money(left - n)}` : ' · ครบแล้ว'}`);
  const nb = { ...b, paid: b.paid + n }, m = await notifyLease(prisma, req.tenant, { ...l, bills: l.bills.map((x) => (x.id === b.id ? nb : x)) }, 'paid', { bill: nb, amount: n });
  res.json({ message: `รับเงิน ${money(n)} แล้ว${lineTxt(m)}`, lease: await detail(req, l.id) });
}));
// บันทึกรับเงินผิด: ลบรายการ (Admin · ก่อนออกใบเสร็จ)
r.delete('/bills/:bid/pays/:pid', admin, ah(async (req, res) => {
  const { b, l } = await getBill(req), p = b.pays.find((x) => x.id === req.params.pid);
  if (!p) throw notFound('ไม่พบรายการรับเงิน');
  if (p.kind === 'deposit') throw bad('รายการนี้หักจากเงินประกันตอนปิดสัญญา ลบไม่ได้');
  if (b.docs.length) throw bad('ออกใบเสร็จของบิลนี้แล้ว ลบรายการรับเงินไม่ได้');
  await changed(prisma.leaseBill.updateMany({ where: { id: b.id, paid: b.paid }, data: { paid: b.paid - p.amount, pays: b.pays.filter((x) => x.id !== p.id) } }));
  await note(prisma, l, req, `ลบรายการรับเงินบิล ${mTxt(b.month)} ${money(p.amount)} (${PM[p.method] || p.method})`);
  res.json({ message: 'ลบรายการรับเงินแล้ว', lease: await detail(req, l.id) });
}));

// ---------- ใบเสร็จ (เลขที่ชุดเดียวกับใบเสร็จของการจอง) ----------
const signed = async (req, view) => ({ ...view, signs: await signsFor(prisma, req.tenant.id, [view]) });
r.post('/bills/:bid/docs', requirePerm('docs'), ah(async (req, res) => {
  const { b, l } = await getBill(req), d = req.body || {};
  if (b.total <= 0 || !(b.paid > 0)) throw bad('ยังไม่ได้รับเงินบิลนี้ · รับเงินก่อน แล้วค่อยออกใบเสร็จ');
  if (b.docs.length) throw bad(`บิลนี้ออกใบเสร็จแล้ว (${b.docs[0].no})`);
  const input = { buyer: { name: str(d.name, 200) || l.name, phone: l.phone }, sign: { by: req.user.name || '', img: d.sign === false ? null : signOf(req.tenant, req.user.id) } };
  if (d.preview) return res.json({ preview: await signed(req, leaseDocView(req.tenant, l, b, { no: peekDocNo(req.tenant, 'receipt'), type: 'receipt', vat: false, at: today(), total: b.total, ...input })) });
  const doc = await issueLeaseDoc(prisma, req.tenant.id, b, input);
  await note(prisma, l, req, `ออกใบเสร็จ ${doc.no} บิล ${mTxt(b.month)} ${money(doc.total)}`);
  const m = await notifyLease(prisma, req.tenant, l, 'doc', { bill: b, doc });
  res.status(201).json({ message: `ออกใบเสร็จ เลขที่ ${doc.no}${lineTxt(m)}`, no: doc.no, lease: await detail(req, l.id) });
}));
r.get('/bills/:bid/docs/:no', ah(async (req, res) => {
  const { b, l } = await getBill(req), doc = b.docs.find((x) => x.no === req.params.no);
  if (!doc) throw notFound('ไม่พบเอกสาร');
  res.json(await signed(req, leaseDocView(req.tenant, l, b, doc)));
}));

export default r;
