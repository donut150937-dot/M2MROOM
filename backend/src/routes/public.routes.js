// /api/public — เว็บจองของแต่ละที่พัก (ลูกค้าทั่วไป ไม่ต้องเข้าสู่ระบบ)
import { Router } from 'express';
import { prisma } from '../db.js';
import { ah, bad, notFound, str, int } from '../lib/http.js';
import { today, diffDays, isDate, nightsList, addDays, th, bookDay, lateWindow } from '../lib/dates.js';
import { settingsOf, payOf } from '../lib/defaults.js';
import { bookingCode, bookingToken } from '../lib/ids.js';
import { tenantStatus } from '../services/subscription.js';
import { pricingOf, publicPricing } from '../services/pricing.js';
import { syncOta, syncRooms, busyRanges, buildIcs } from '../services/ota.js';
import { loadCtx, roomsOf, rc, guestFree, heldRoomIds, priceRange, priceOn, fullOn, fullRange, holdRooms } from '../services/inventory.js';
import { kdCalc, kdLabel, newKeyDep, serializeBooking, refundAccOf, refundAccErr, guestName } from '../services/bookings.js';
import { cancelOut } from '../services/refunds.js';
import { notifyGuest, channelsText, lineOffered, lineLoginReady } from '../services/notify.js';
import { lineLoginUrl, readState, exchangeCode, signLineToken, verifyLineToken, callbackPage, openHold } from '../services/lineLogin.js';
import { findLink, claimLink, linkPath } from '../services/lineLink.js';
import { isLeaseKey, findLeaseLink, claimLeaseLink, notifyLease, rentDocBill } from '../services/leaseLine.js';
import { config } from '../config.js';
import { docView, leaseDocView } from '../services/documents.js';
import { isSignId, signsFor } from '../services/signs.js';
import { cleanLang, labelTxt, langOf, localCtx, localSettings, localType, siteName, tr } from '../lib/i18n.js';
import { idPhotoSigOk } from '../services/idphotos.js';
import { storeSlip } from '../services/slips.js';
import { guestPicks, guestMenu, fromPicks, extrasAt, extrasSum, extrasTxt } from '../services/extras.js';

const r = Router();

export function isImageDataUrl(v, maxBytes = 5 * 1024 * 1024) {
  return typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/.test(v) && v.length <= maxBytes * 1.37;
}

// วันเช็คอินแรกสุด = วันนี้ หรือเมื่อวานถ้ายังอยู่ในช่วงจองข้ามคืน (ตั้งค่า lateUntil)
function searchErr(s, ci, co) {
  const d = bookDay(s.lateUntil);
  if (!isDate(ci) || !isDate(co)) return 'กรุณาเลือกวันเช็คอินและเช็คเอาท์';
  if (ci < d) return ci === addDays(d, -1) && s.lateUntil ? `เลยเวลารับจองคืนวันที่ ${th(ci)} แล้ว (รับถึง ${s.lateUntil} น.) · เลือกเช็คอินตั้งแต่ ${th(d)}` : 'วันเช็คอินต้องไม่ก่อนวันนี้';
  if (co <= ci) return 'วันเช็คเอาท์ต้องหลังวันเช็คอิน';
  if (diffDays(ci, co) < s.minNights) return `ต้องพักอย่างน้อย ${s.minNights} คืน`;
  if (diffDays(d, ci) > s.maxAdvance) return `จองล่วงหน้าได้ไม่เกิน ${s.maxAdvance} วัน`;
  if (diffDays(ci, co) > 60) return 'จองได้ครั้งละไม่เกิน 60 คืน';
  return '';
}

// ปฏิทินที่ OTA มาดึง: วันที่ห้องไม่ว่าง ไม่มีข้อมูลแขก · ผิดพลาด = ตอบ error (ห้ามตอบปฏิทินว่าง OTA จะเปิดขายทุกวัน)
r.get('/ical/:file', ah(async (req, res) => {
  const key = /^([\w-]{20,60})\.ics$/.exec(req.params.file)?.[1];
  const link = key && await prisma.otaLink.findUnique({ where: { key } });
  if (!link) throw notFound('ไม่พบปฏิทินนี้');
  await syncOta(prisma, { roomId: link.roomId }, { timeout: 4000 }); // OTA มาดึงทั้งวัน = จังหวะอัปเดตของเราด้วย
  const sent = await busyRanges(prisma, link);
  // เปิดดูด้วยเบราว์เซอร์ไม่นับว่า OTA รับรู้แล้ว
  if (req.headers['sec-fetch-mode'] !== 'navigate') await prisma.otaLink.updateMany({ where: { id: link.id }, data: { sent, sentAt: new Date() } });
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-cache' }).send(buildIcs(link, sent));
}));

// โหลดที่พักจาก slug ไว้ใน req.site
r.use('/sites/:slug', ah(async (req, _res, next) => {
  const t = await prisma.tenant.findUnique({ where: { slug: req.params.slug } });
  if (!t) throw notFound('ไม่พบเว็บจองนี้');
  req.site = t;
  req.siteSettings = settingsOf(t);
  // ข้อมูลที่ส่งกลับไปแสดง ใช้ชุดที่แปลแล้ว (loc) · ข้อมูลที่บันทึกลงการจองใช้ชุดเดิม (ไทย) เสมอ
  req.lang = langOf(req);
  req.loc = localSettings(req.siteSettings, req.lang);
  req.siteStatus = await tenantStatus(prisma, t);
  next();
}));
const requireOpen = (req) => { if (!req.siteStatus.canUse) throw bad('ที่พักปิดรับจองออนไลน์ชั่วคราว'); };

// ข้อมูลที่ส่งให้ลูกค้า (เฉพาะส่วนสาธารณะของการตั้งค่า)
function publicSettings(s, lang) {
  const { color, welcome, address, phone, mapUrl, checkin, checkout, depositPct, cancelDays, minNights, maxAdvance, terms, holdMinutes } = s;
  return {
    color, welcome, address, phone, mapUrl, checkin, checkout, depositPct, cancelDays, minNights, maxAdvance, terms, holdMinutes,
    ...payOf(s), // เฉพาะช่องทางรับเงินที่เปิดใช้
    keyDeposit: { mode: s.keyDeposit.mode, label: tr(lang)(kdLabel(s)), items: kdCalc(s, 1).items },
    invoiceVat: s.invoice.vat,
    logo: s.logo || null,
    notify: {
      email: s.notify.email, line: lineOffered(s.notify), lineOA: s.notify.lineOA, reminderDays: s.notify.reminderDays,
      lineLogin: lineLoginReady(s.notify), // true = ใช้ LINE Login จริง (popup)
    },
  };
}

// รูปห้อง (ไฟล์ภาพ) — cache ที่เบราว์เซอร์/CDN ได้ 1 ปี เพราะ id ไม่ซ้ำและรูปไม่ถูกแก้ทับ
r.get('/photos/:id', ah(async (req, res) => {
  const p = isSignId(req.params.id) ? null : await prisma.photo.findUnique({ where: { id: String(req.params.id) } }); // ลายเซ็นไม่เปิดเป็นลิงก์
  if (!p) throw notFound('ไม่พบรูป');
  // รูปห้อง/โลโก้: ให้ CDN ของ Vercel เก็บ cache ด้วย (s-maxage) จะได้ไม่ดึงจากฐานข้อมูลซ้ำ · สลิป (s_) เก็บเฉพาะในเบราว์เซอร์
  const cc = p.id.startsWith('s_') ? 'private, max-age=31536000, immutable' : 'public, max-age=31536000, s-maxage=31536000, immutable';
  res.set({ 'Content-Type': p.mime, 'Cache-Control': cc, 'X-Content-Type-Options': 'nosniff' });
  res.send(Buffer.from(p.data));
}));

// รูปบัตร/พาสปอร์ต — เปิดได้เฉพาะลิงก์ที่มีลายเซ็นจากหน้ารายละเอียดการจองของพนักงาน · cache เฉพาะในเบราว์เซอร์ (private)
// รูปบัตร/สัญญาของผู้เช่ารายเดือน (ลิงก์มีลายเซ็นเหมือนรูปบัตรผู้เข้าพัก)
r.get('/leasephotos/:id/:sig', ah(async (req, res) => {
  const id = String(req.params.id), p = idPhotoSigOk('lease:' + id, req.params.sig) && await prisma.leasePhoto.findUnique({ where: { id }, select: { mime: true, data: true } });
  if (!p) throw notFound('ไม่พบรูป');
  res.set({ 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  res.send(Buffer.from(p.data));
}));
r.get('/idphotos/:id/:sig', ah(async (req, res) => {
  const id = String(req.params.id);
  if (!idPhotoSigOk(id, req.params.sig)) throw notFound('ไม่พบรูป');
  const p = await prisma.idPhoto.findUnique({ where: { id }, select: { mime: true, data: true } });
  if (!p) throw notFound('ไม่พบรูป');
  res.set({ 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  res.send(Buffer.from(p.data));
}));

// ไปหน้า LINE จากมือถือ: ปล่อยห้องทันที (ลูกค้าปิดทิ้งที่หน้า LINE = ห้องว่างให้คนอื่นจองเลย)
// เก็บเลขห้องไว้ที่ line.park พร้อมข้อมูลที่กรอก · ล็อกคืนเมื่อหน้าจองกลับมาบนหน้าจอจริง (POST /holds ห้องเดิม = เวลาเดิม ถ้ายังว่าง)
// เชื่อม LINE สำเร็จแล้วปิดเว็บเลย = ห้องยังว่าง
async function park(tenantId, key) {
  const h = await prisma.hold.findUnique({ where: { key } });
  if (!h || h.tenantId !== tenantId || h.until <= new Date() || !h.rooms?.length) return;
  await prisma.hold.updateMany({ where: { key, tenantId }, data: { rooms: [], line: { ...(h.line || {}), park: h.rooms } } }); // ถูกปล่อยไปพร้อมกันพอดี = ไม่ต้องทำอะไร
}

// ---------- ลิงก์เชื่อม LINE ของการจองที่หลังบ้านสร้าง (ใช้ได้ครั้งเดียว · services/lineLink.js) ----------
const langQ = (lang, sep) => (lang && lang !== 'th' ? sep + 'lang=' + lang : '');
// ผูก LINE แล้วส่งรายละเอียดการจองให้ทันที → คืน path ที่จะพาลูกค้าไปต่อ
async function connectLink(t, key, getUser, lang) {
  const back = linkPath(t.slug, key);
  if (isLeaseKey(key)) { // ผู้เช่ารายเดือน: เสร็จแล้วกลับมาหน้าลิงก์ (?line=) · ไม่มีหน้าการจอง
    const { state, l } = await findLeaseLink(prisma, t.id, key), u = state === 'ready' ? await getUser(l) : null, upd = u && await claimLeaseLink(prisma, l, u, lang);
    if (!upd) return back + langQ(lang, '?');
    await notifyLease(prisma, t, upd, 'link');
    return `${back}?line=${u.friend === false ? 'add' : 'ok'}` + langQ(lang, '&');
  }
  const { state, b } = await findLink(prisma, t.id, key);
  if (state !== 'ready') return back + langQ(lang, '?'); // ถูกใช้ไปแล้ว/ปิดแล้ว ระหว่างที่อยู่หน้า LINE
  const u = await getUser(b);
  const upd = await claimLink(prisma, b, u, lang);
  if (!upd) return back + langQ(lang, '?'); // มีคนอื่นเชื่อมสำเร็จไปก่อนพอดี
  await notifyGuest(prisma, t, await loadCtx(prisma, t.id), upd, 'resend', { only: 'line' });
  return `/h/${t.slug}/my/${b.token}?line=${u.friend === false ? 'add' : 'ok'}` + langQ(lang, '&');
}

// LINE Login callback (ไม่อยู่ใต้ /sites เพราะต้องลงทะเบียน URL เดียวใน LINE Developers)
r.get('/line/callback', ah(async (req, res) => {
  const st = readState(req.query.state);
  if (st?.b) { // มาจากลิงก์เชื่อม LINE
    let to = linkPath(st.slug, st.b) + '?err=1' + langQ(st.l, '&'); // ไม่สำเร็จ/กดยกเลิก = ลิงก์ยังใช้ได้ ลองใหม่ได้
    try {
      if (!req.query.code) throw new Error(req.query.error_description || 'no code');
      const t = await prisma.tenant.findUnique({ where: { slug: st.slug } });
      const n = settingsOf(t).notify;
      to = await connectLink(t, st.b, () => exchangeCode(String(req.query.code), n.lineLoginChannelId, n.lineLoginSecret, true), st.l);
    } catch (e) { console.error('[line link]', e.message); }
    return res.redirect(config.appUrl + to);
  }
  let payload;
  try {
    if (!st || !req.query.code) throw new Error(req.query.error_description || 'invalid state');
    const t = await prisma.tenant.findUnique({ where: { slug: st.slug } });
    const n = settingsOf(t).notify;
    const u = await exchangeCode(String(req.query.code), n.lineLoginChannelId, n.lineLoginSecret);
    payload = { token: signLineToken(st.slug, u.uid, u.name, u.pic), name: u.name, pic: u.pic, slug: st.slug, ret: st.ret, ...(st.l ? { lang: st.l } : {}) };
    // เก็บผลไว้กับการล็อกห้อง: หน้าจองเดิม (ถ้ายังเปิดอยู่) ดึงผลได้ แม้มือถือกลับมาเป็นหน้าใหม่
    const hk = st.h ? openHold(st.h) : '';
    if (hk) {
      payload.hk = hk;
      const h = await prisma.hold.findUnique({ where: { key: hk } });
      if (h && h.tenantId === t.id && h.until > new Date()) {
        const park = h.line?.park; // ยังจำห้องที่ปล่อยไว้ (ล็อกคืนตอนหน้าจองกลับมา)
        await prisma.hold.update({ where: { key: hk }, data: { line: { token: payload.token, name: u.name, pic: u.pic || '', at: Date.now(), ...(park ? { park } : {}) } } });
      }
    }
  } catch (e) {
    console.error('[line login]', e.message);
    payload = { error: true, ...(st?.l ? { lang: st.l } : {}), ...(st ? { slug: st.slug, ret: st.ret, ...(st.h && openHold(st.h) ? { hk: openHold(st.h) } : {}) } : {}) };
  }
  res.set('Content-Type', 'text/html; charset=utf-8').send(callbackPage(payload));
}));

r.get('/plans', ah(async (_req, res) => {
  const cfg = await prisma.platformConfig.findUnique({ where: { id: 1 } });
  res.json({ ...publicPricing(pricingOf(cfg)), trialDays: cfg?.trialDays || 30 });
}));

r.get('/sites/:slug', ah(async (req, res) => {
  const t = req.site, s = req.siteSettings;
  const d0 = bookDay(s.lateUntil), ctx = await loadCtx(prisma, t.id, { from: d0, to: addDays(d0, 1) });
  const roomTypes = ctx.roomTypes.filter((x) => x.active && rc(ctx, x) > 0).map((x) => localType(x, s, req.lang)).map((x) => ({
    id: x.id, name: x.name, price: x.price, weekendPrice: x.weekendPrice, capacity: x.capacity, size: x.size, desc: x.desc, photos: x.photos || [], roomCount: rc(ctx, x),
    now: fullOn(ctx, x, d0) > priceOn(ctx, x, d0) ? { price: priceOn(ctx, x, d0), full: fullOn(ctx, x, d0) } : null, // คืนนี้ลดราคา (full = ราคาปกติ)
  }));
  res.json({ id: t.id, slug: t.slug, name: siteName(t, s, req.lang), type: t.type, open: req.siteStatus.canUse, settings: publicSettings(req.loc, req.lang), roomTypes, today: d0, lateNight: lateWindow(s.lateUntil) });
}));

// ลูกค้าเปิดลิงก์เชื่อม LINE: ใช้ได้ = สรุปการจองสั้น ๆ · ใช้แล้ว/ปิดแล้ว = บอกแค่สถานะ ไม่บอกข้อมูลการจอง
r.get('/sites/:slug/line/link/:key', ah(async (req, res) => {
  if (isLeaseKey(req.params.key)) {
    const { state, l } = await findLeaseLink(prisma, req.site.id, req.params.key);
    if (state !== 'ready' || !lineOffered(req.siteSettings.notify)) return res.json({ state: state === 'ready' ? 'closed' : state, rent: true });
    return res.json({ state, lease: { code: l.code, name: l.name.split(' ')[0], roomNo: l.room.number, start: l.start } });
  }
  const { state, b } = await findLink(prisma, req.site.id, req.params.key);
  if (state !== 'ready' || !lineOffered(req.siteSettings.notify)) return res.json({ state: state === 'ready' ? 'closed' : state });
  const v = serializeBooking(localCtx(await loadCtx(prisma, req.site.id, { from: b.checkin, to: b.checkout }), req.siteSettings, req.lang), b, { guest: true });
  res.json({ state, booking: { code: v.code, name: v.name.split(' ')[0], checkin: v.checkin, checkout: v.checkout, nights: v.nights, guests: v.guests, items: v.items.map((i) => ({ id: i.id, roomNo: i.roomNo, typeName: i.typeName })) } });
}));

// เริ่ม LINE Login (หน้าจองเปิดเป็น popup) · ?link= มาจากลิงก์เชื่อม LINE ของการจอง
r.get('/sites/:slug/line/login', ah(async (req, res) => {
  const n = req.siteSettings.notify;
  if (req.query.link) {
    const key = str(req.query.link, 60), lang = cleanLang(req.query.lang), { state } = await (isLeaseKey(key) ? findLeaseLink : findLink)(prisma, req.site.id, key);
    if (state === 'ready' && lineLoginReady(n)) return res.redirect(lineLoginUrl(req.site.slug, n.lineLoginChannelId, linkPath(req.site.slug, key), '', lang, key));
    // โหมดจำลอง (ข้อมูลตัวอย่างที่ไม่มีรหัส LINE): เชื่อมทันทีด้วยชื่อผู้จอง · ลิงก์ใช้ไม่ได้แล้ว: กลับไปหน้าลิงก์ให้บอกเหตุผล
    const to = state === 'ready' && lineOffered(n) ? await connectLink(req.site, key, (b) => ({ name: b.name }), lang) : linkPath(req.site.slug, encodeURIComponent(key)) + langQ(lang, '?');
    return res.redirect(config.appUrl + to);
  }
  if (!lineLoginReady(n)) throw bad('ที่พักนี้ยังไม่ได้เปิด LINE Login');
  const hk = str(req.query.hk, 64);
  if (hk && req.query.park === '1') await park(req.site.id, hk); // มือถือ (ออกจากหน้าจอง) · คอมพิวเตอร์ (หน้าต่างเล็ก) ยังล็อกไว้
  res.redirect(lineLoginUrl(req.site.slug, n.lineLoginChannelId, req.query.ret, hk, cleanLang(req.query.lang)));
}));

// ค้นหาห้องว่าง: ?ci=&co=&holdKey=
r.get('/sites/:slug/availability', ah(async (req, res) => {
  requireOpen(req);
  const { ci, co } = req.query, holdKey = str(req.query.holdKey, 64);
  const err = searchErr(req.siteSettings, ci, co);
  if (err) throw bad(err);
  await syncOta(prisma, { tenantId: req.site.id });
  const ctx = await loadCtx(prisma, req.site.id, { from: ci, to: co });
  const n = diffDays(ci, co);
  const held = new Set(heldRoomIds(ctx, ci, co, holdKey));
  const types = ctx.roomTypes.filter((x) => x.active && rc(ctx, x) > 0).map((x) => {
    const free = new Set(guestFree(ctx, x, ci, co, holdKey).map((z) => z.id));
    const total = priceRange(ctx, x, ci, co);
    return {
      id: x.id, total, avg: Math.round(total / n), full: fullRange(ctx, x, ci, co), // full = ราคาปกติ (มากกว่า total = ลดราคา)
      // ห้องที่ลงขายใน OTA อยู่ท้ายรายการ: เว็บเราขายห้องอื่นก่อน ลดโอกาสจองซ้อน
      rooms: roomsOf(ctx, x.id, true).sort((a, b) => ctx.otaRooms.has(a.id) - ctx.otaRooms.has(b.id)).map((z) => ({ id: z.id, number: z.number, floor: z.floor, state: free.has(z.id) ? 'free' : held.has(z.id) ? 'held' : 'booked' })),
    };
  });
  res.json({ ci, co, nights: n, types });
}));

// ใบเสนอราคา + ล็อกห้อง เมื่อลูกค้าเข้าหน้ากรอกข้อมูล/ชำระเงิน
// extras = [{id, qty, room}] รายการเสริมที่เลือก · room = id ห้องที่ขอ (ไม่ส่ง = ตามที่เลือกไว้เดิม) · เก็บราคาไว้กับการล็อกห้อง (hold.draft.addons) ตอนจองใช้ค่านี้
r.post('/sites/:slug/holds', ah(async (req, res) => {
  requireOpen(req);
  const t = req.site, s = req.siteSettings;
  const { ci, co } = req.body || {};
  const holdKey = str(req.body?.holdKey, 64), roomIds = [...new Set((req.body?.roomIds || []).map(String))].slice(0, 30);
  if (!holdKey) throw bad('missing holdKey');
  const err = searchErr(s, ci, co);
  if (err) throw bad(err);
  if (!roomIds.length) throw bad('กรุณาเลือกห้อง');
  await syncRooms(prisma, t.id, roomIds, 2 * 60000);
  const ctx = await loadCtx(prisma, t.id, { from: ci, to: co });
  const rooms = roomIds.map((id) => ctx.roomById.get(id)).filter(Boolean);
  if (rooms.length !== roomIds.length) throw bad('ไม่พบห้องที่เลือก');
  const gone = rooms.filter((z) => !guestFree(ctx, ctx.typeById.get(z.typeId), ci, co, holdKey).some((f) => f.id === z.id));
  if (gone.length) throw bad(`ห้อง ${gone.map((z) => z.number).join(', ')} เพิ่งถูกจองไป`, { gone: gone.map((z) => z.id) });
  const before = await prisma.hold.findUnique({ where: { key: holdKey } });
  const hold = await holdRooms(prisma, t.id, holdKey, roomIds, ci, co, s.holdMinutes);
  const had = before && before.tenantId === t.id && before.until > new Date() ? before.draft?.addons || [] : [];
  const same = before && +before.until === +hold.until; // ล็อกรอบเดิม = คงรายการและราคาที่เลือกไว้ · รอบใหม่ = ตรวจกับเมนูล่าสุด
  const { picks, gone: extrasGone } = guestPicks(s, Array.isArray(req.body?.extras) ? req.body.extras : had.map((p) => ({ id: p.key, qty: p.qty, room: p.room })), same ? had : [], rooms.map((z) => z.id));
  if (JSON.stringify(picks) !== JSON.stringify(hold.draft?.addons || [])) await prisma.hold.update({ where: { key: holdKey }, data: { draft: { ...(hold.draft || {}), addons: picks } } });

  const lines = rooms.map((z) => {
    const x = ctx.typeById.get(z.typeId);
    return { roomId: z.id, number: z.number, typeName: localType(x, s, req.lang).name, capacity: x.capacity, total: priceRange(ctx, x, ci, co), full: fullRange(ctx, x, ci, co), nightly: nightsList(ci, co).map((d) => ({ date: d, price: priceOn(ctx, x, d), full: fullOn(ctx, x, d) })) };
  });
  const lb = labelTxt(s, req.lang), extras = extrasAt(guestMenu(s, picks), diffDays(ci, co)).map((x) => ({ ...x, name: lb(x.name), desc: x.desc && lb(x.desc) }));
  const extrasTotal = extrasSum(extras), total = lines.reduce((a, l) => a + l.total, 0) + extrasTotal;
  const roomDep = Math.round((total * s.depositPct) / 100);
  const kd = kdCalc(req.loc, rooms.length);
  const kdOnline = s.keyDeposit.mode === 'online' ? kd.amount : 0;
  res.json({
    until: hold.until, lines, total, saved: lines.reduce((a, l) => a + l.full - l.total, 0), roomDep, payNow: roomDep + kdOnline, payAtHotel: total - roomDep, extras, extrasTotal, extrasGone: extrasGone.map(lb),
    capacity: lines.reduce((a, l) => a + l.capacity, 0),
    keyDeposit: { amount: kd.amount, items: kd.items, label: tr(req.lang)(kdLabel(req.loc)), online: kdOnline },
  });
}));

// ปล่อยห้องที่ล็อกไว้ทันที — เมื่อลูกค้าออกจากหน้าจอง ปิดแท็บ หรือย้อนกลับไปเลือกห้องใหม่
// ไม่มี body เพื่อให้เรียกด้วย navigator.sendBeacon ได้ตอนปิดหน้า (holdKey เป็นค่าสุ่มของผู้เข้าชมคนนั้น)
r.post('/sites/:slug/holds/:key/release', ah(async (req, res) => {
  const key = str(req.params.key, 64);
  const { count } = key ? await prisma.hold.deleteMany({ where: { key, tenantId: req.site.id } }) : { count: 0 };
  res.json({ released: count > 0 });
}));

// หน้าจองออกจากหน้าจอ (ปิดแท็บ/ปิดแอป/สลับแอป/ล็อกจอ) = ปล่อยห้องทันที แต่จำไว้ว่าเป็นห้องไหน
// มือถือปิดแท็บโดยไม่แจ้งเว็บ สัญญาณเดียวที่ส่งได้แน่นอนคือ "ออกจากหน้าจอ" · กลับมา = POST /holds ห้องเดิม → ล็อกคืน เวลาเดิม (ถ้ายังว่าง)
// ไม่มี body เพื่อให้เรียกด้วย navigator.sendBeacon ได้
r.post('/sites/:slug/holds/:key/park', ah(async (req, res) => {
  const key = str(req.params.key, 64);
  if (key) await park(req.site.id, key);
  res.json({ ok: true });
}));

// ข้อมูลที่กรอกไว้ + ผลเชื่อม LINE ของการล็อกห้องนี้ (holdKey = ค่าสุ่มของผู้เข้าชม ใช้เป็นรหัสลับ)
// ใช้ตอนไปหน้า LINE: มือถืออาจพากลับมาเป็นหน้าใหม่ที่ไม่มีข้อมูลเดิม → ดึงคืนจากเซิร์ฟเวอร์ · ลบไปพร้อมการล็อก (จองเสร็จ/หมดเวลา)
const DRAFT_KEYS = ['fname', 'lname', 'phone', 'email', 'note', 'viaEmail', 'viaLine', 'lineName', 'wantTax', 'tax', 'accept', 'refundAcc'];
r.put('/sites/:slug/holds/:key/draft', ah(async (req, res) => {
  const key = str(req.params.key, 64), f = req.body?.f || {};
  const draft = Object.fromEntries(DRAFT_KEYS.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]));
  if (JSON.stringify(draft).length > 6000) throw bad('ข้อมูลยาวเกินไป');
  const h = key ? await prisma.hold.findUnique({ where: { key }, select: { draft: true } }) : null;
  if (h?.draft?.addons) draft.addons = h.draft.addons; // รายการเสริมที่เลือกไว้ (POST /holds)
  const { count } = h ? await prisma.hold.updateMany({ where: { key, tenantId: req.site.id, until: { gt: new Date() } }, data: { draft } }) : { count: 0 };
  res.json({ saved: count > 0 });
}));
r.get('/sites/:slug/holds/:key/state', ah(async (req, res) => {
  const key = str(req.params.key, 64);
  const h = key ? await prisma.hold.findUnique({ where: { key } }) : null;
  if (!h || h.tenantId !== req.site.id || h.until <= new Date()) return res.json({ active: false });
  const ln = h.line && verifyLineToken(h.line.token, req.site.slug) ? h.line : null;
  const { addons, ...draft } = h.draft || {}; // eslint-disable-line no-unused-vars
  res.json({ active: true, until: h.until, draft: Object.keys(draft).length ? draft : null, line: ln ? { token: ln.token, name: ln.name, pic: ln.pic } : null });
}));

// สร้างการจอง
r.post('/sites/:slug/bookings', ah(async (req, res) => {
  requireOpen(req);
  const t = req.site, s = req.siteSettings, nt = s.notify, d = req.body || {};
  const { ci, co } = d, g = int(d.guests, 1), holdKey = str(d.holdKey, 64);
  const err = searchErr(s, ci, co);
  if (err) throw bad(err);
  const gn = guestName(d, true), name = gn.name, phone = str(d.phone, 30), email = str(d.email, 120);
  if (gn.err) throw bad(gn.err);
  if (!name || !phone) throw bad('กรอกชื่อและเบอร์โทรศัพท์');
  const hold = await prisma.hold.findUnique({ where: { key: holdKey } });
  if (!hold || hold.tenantId !== t.id || hold.until <= new Date()) throw bad('หมดเวลาล็อกห้องแล้ว', { holdExpired: true });
  // ห้องที่ปล่อยไว้ตอนสลับแอป: สัญญาณ "ออกจากหน้าจอ" อาจมาถึงช้ากว่าตอนกลับมา (iPhone) · กดจองได้ = ลูกค้าอยู่หน้าจอง → ใช้ห้องเดิม ถ้ายังว่าง
  const roomIds = hold.rooms.length ? hold.rooms : hold.line?.park || [];
  if (!roomIds.length) throw bad('หมดเวลาล็อกห้องแล้ว', { holdExpired: true });
  await syncRooms(prisma, t.id, roomIds); // ถาม OTA ล่าสุดก่อนรับจอง
  const ctx = await loadCtx(prisma, t.id, { from: ci, to: co });
  const rooms = roomIds.map((id) => ctx.roomById.get(id)).filter(Boolean);
  const gone = rooms.filter((z) => !guestFree(ctx, ctx.typeById.get(z.typeId), ci, co, holdKey).some((x) => x.id === z.id));
  if (gone.length || !rooms.length) throw bad(`ห้อง ${gone.map((z) => z.number).join(', ')} ไม่ว่างแล้ว`);
  const cap = rooms.reduce((a, z) => a + ctx.typeById.get(z.typeId).capacity, 0);
  if (cap < g) throw bad(`ห้องที่เลือกรองรับ ${cap} ท่าน ไม่พอสำหรับ ${g} ท่าน`);
  const viaEmail = !!d.viaEmail && nt.email;
  let viaLine = !!d.viaLine && lineOffered(nt), lineUserId = '', linePic = '', lineName = str(d.lineName, 80);
  if (viaLine && lineLoginReady(nt)) {
    // LINE จริง: ต้องมี token จากการเข้าสู่ระบบ LINE (ได้ userId สำหรับส่งข้อความ)
    const lt = verifyLineToken(d.lineToken, t.slug);
    if (!lt) throw bad('กด “เข้าสู่ระบบด้วย LINE” ก่อน เพื่อรับแจ้งเตือนทาง LINE');
    lineUserId = lt.uid; lineName = lt.name; linePic = lt.pic || '';
  }
  if (viaEmail && !/^\S+@\S+\.\S+$/.test(email)) throw bad('กรอกอีเมลเพื่อรับข้อมูลการจอง');
  if ((nt.email || lineOffered(nt)) && !viaEmail && !viaLine) throw bad('เลือกช่องทางรับข้อมูลการจองอย่างน้อย 1 ช่องทาง เพื่อไม่ให้ลืมรหัสการจอง');
  let taxReq = null;
  if (d.wantTax) {
    const tx = d.tax || {};
    if (!str(tx.name) || !str(tx.address) || (s.invoice.vat && !/^\d{13}$/.test(tx.taxId || ''))) throw bad('กรอกข้อมูลผู้ซื้อให้ครบ' + (s.invoice.vat ? ' (เลขผู้เสียภาษี 13 หลัก)' : ''));
    taxReq = { name: str(tx.name), taxId: str(tx.taxId, 13), phone: str(tx.phone || phone, 30), branch: str(tx.branch || 'สำนักงานใหญ่'), address: str(tx.address, 500) };
  }
  const slip = d.slip ? (isImageDataUrl(d.slip) ? d.slip : null) : null;
  if (d.slip && !slip) throw bad('ไฟล์สลิปต้องเป็นรูปภาพ ขนาดไม่เกิน 5 MB');

  const items = rooms.map((z, k) => ({ id: 'i' + bookingToken(), typeId: z.typeId, roomId: z.id, total: priceRange(ctx, ctx.typeById.get(z.typeId), ci, co), sort: k }));
  const extras = fromPicks(hold.draft?.addons, diffDays(ci, co), (id) => (items.find((i) => i.roomId === id) || items[0]).id); // ตามที่แสดงในใบเสนอราคา
  const total = items.reduce((a, i) => a + i.total, 0) + extrasSum(extras);
  // มีเงินประกัน → ต้องกรอกบัญชีสำหรับโอนคืน
  let keyDep = newKeyDep(s, items.length);
  if (keyDep.amount > 0) {
    const acc = refundAccOf(d.refundAcc), e = refundAccErr(acc);
    if (e) throw bad(e);
    keyDep = { ...keyDep, refundAcc: acc };
  }
  let code; do { code = bookingCode(); } while (await prisma.booking.findUnique({ where: { tenantId_code: { tenantId: t.id, code } } }));
  const file = await storeSlip(prisma, t.id, slip); // เก็บรูปให้เสร็จก่อนเปิด transaction (ดู services/slips.js)
  const b = await prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        tenantId: t.id, code, token: bookingToken(), checkin: ci, checkout: co, guests: g, name, phone, email, note: str(d.note, 1000),
        status: slip ? 'paid_review' : 'pending_payment', total, deposit: Math.round((total * s.depositPct) / 100), slip: file.ref, source: 'web',
        holdUntil: slip ? null : hold.until, notify: { email: viaEmail, line: viaLine, lineName, lang: req.lang, // ภาษาที่ใช้ตอนจอง → อีเมล/LINE ภาษาเดียวกัน
          ...(lineUserId ? { lineUserId } : {}), ...(linePic ? { linePic } : {}) },
        keyDep, extras, pays: [], docs: [], hist: [{ at: today(), time: '', by: 'ลูกค้า', text: 'จองผ่านเว็บ' + (ci < today() ? ` · จองหลังเที่ยงคืน เข้าพักคืนวันที่ ${th(ci)} ได้ทันที` : '') + (extras.length ? ` · รายการเสริม: ${extrasTxt(extras, rooms.length > 1 && ((id) => rooms[items.findIndex((i) => i.id === id)]?.number))}` : '') }], taxReq, createdAt: today(),
        items: { create: items },
      },
      include: { items: { orderBy: { sort: 'asc' } } },
    });
    const { count } = await tx.hold.deleteMany({ where: { key: holdKey } });
    if (!count) throw bad('หมดเวลาล็อกห้องแล้ว', { holdExpired: true }); // ถูกใช้จองไปแล้ว (กดซ้ำ) หรือถูกปล่อยพอดี
    return created;
  }).catch(async (e) => { await file.undo(); throw e; });
  const sent = await notifyGuest(prisma, t, ctx, b, 'created');
  res.status(201).json({ code: b.code, token: b.token, sent: channelsText(sent, req.lang) });
}));

async function bookingByToken(req) {
  const b = await prisma.booking.findUnique({ where: { token: String(req.params.token) }, include: { items: { orderBy: { sort: 'asc' } } } });
  if (!b || b.tenantId !== req.site.id) throw notFound('ลิงก์ไม่ถูกต้องหรือหมดอายุ');
  return b;
}
async function guestView(req, b) {
  const s = req.siteSettings, lb = labelTxt(s, req.lang);
  const ctx = localCtx(await loadCtx(prisma, req.site.id, { from: b.checkin, to: b.checkout }), s, req.lang);
  const out = serializeBooking(ctx, b, { full: true, guest: true });
  if (out.keyDep?.label) out.keyDep = { ...out.keyDep, label: lb(out.keyDep.label), items: (out.keyDep.items || []).map((i) => ({ ...i, label: lb(i.label) })) };
  out.extras = out.extras.map((x) => ({ ...x, name: lb(x.name) }));
  out.canCancel = ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) && s.cancelDays > 0 && diffDays(today(), b.checkin) >= s.cancelDays && req.siteStatus.canUse;
  out.sentVia = [...new Set((await prisma.outboxMessage.findMany({ where: { tenantId: req.site.id, code: b.code }, select: { channel: true } })).map((m) => m.channel))];
  out.maskedEmail = b.email ? b.email.slice(0, 2) + '***@' + (b.email.split('@')[1] || '') : '';
  return out;
}

r.get('/sites/:slug/bookings/:token', ah(async (req, res) => res.json(await guestView(req, await bookingByToken(req)))));

// เอกสาร (ใบเสร็จ/ใบกำกับภาษี) สำหรับลูกค้าเปิด/พิมพ์จากลิงก์ส่วนตัว
r.get('/sites/:slug/bookings/:token/docs/:no', ah(async (req, res) => {
  if (String(req.params.token).startsWith('rent-')) { // ใบเสร็จห้องรายเดือน (ลิงก์มีลายเซ็นจาก LINE)
    const id = rentDocBill(req.params.token), b = id && await prisma.leaseBill.findFirst({ where: { id, tenantId: req.site.id }, include: { lease: { include: { room: { select: { number: true, type: { select: { name: true } } } } } } } });
    const doc = b && b.docs.find((x) => x.no === req.params.no);
    if (!doc) throw notFound('ไม่พบเอกสาร');
    const view = leaseDocView(req.site, b.lease, b, doc);
    return res.json({ ...view, signs: await signsFor(prisma, req.site.id, [view]) });
  }
  const b = await bookingByToken(req);
  const view = docView(req.site, await loadCtx(prisma, req.site.id), b, String(req.params.no));
  if (!view) throw notFound('ไม่พบเอกสาร');
  res.json({ ...view, signs: await signsFor(prisma, req.site.id, [view]) });
}));

// ค้นหาด้วยรหัส + เบอร์โทร → คืน token
r.post('/sites/:slug/lookup', ah(async (req, res) => {
  const code = str(req.body?.code, 20).toUpperCase(), phone = str(req.body?.phone, 30).replace(/\D/g, '');
  const b = await prisma.booking.findUnique({ where: { tenantId_code: { tenantId: req.site.id, code } } });
  if (!b || !phone || b.phone.replace(/\D/g, '') !== phone) throw notFound('ไม่พบการจอง ตรวจสอบรหัสและเบอร์โทรอีกครั้ง');
  res.json({ token: b.token });
}));

// ลืมรหัสการจอง → ส่งข้อมูลไปยังช่องทางที่ลงทะเบียนไว้ (ไม่แสดงบนหน้าเว็บ)
r.post('/sites/:slug/forgot', ah(async (req, res) => {
  const ph = str(req.body?.phone, 30).replace(/\D/g, ''), email = str(req.body?.email, 120).toLowerCase();
  if (!ph) throw bad('กรอกเบอร์โทร');
  const list = (await prisma.booking.findMany({ where: { tenantId: req.site.id, status: { not: 'cancelled' }, checkout: { gte: today() } }, include: { items: true } }))
    .filter((b) => b.phone.replace(/\D/g, '') === ph);
  const ctx = await loadCtx(prisma, req.site.id);
  let sent = [];
  for (const b of list) sent = sent.concat(await notifyGuest(prisma, req.site, ctx, b, 'lookup', { forceEmail: email && b.email.toLowerCase() === email }));
  res.json({ count: sent.length ? list.length : 0, via: channelsText(sent, req.lang) });
}));

r.post('/sites/:slug/bookings/:token/slip', ah(async (req, res) => {
  const b = await bookingByToken(req);
  if (b.status !== 'pending_payment') throw bad('การจองนี้ไม่อยู่ในสถานะรอชำระแล้ว');
  if (!isImageDataUrl(req.body?.slip)) throw bad('กรุณาแนบสลิป (รูปภาพไม่เกิน 5 MB)');
  const upd = await prisma.booking.update({
    where: { id: b.id }, include: { items: true },
    data: { slip: req.body.slip, status: 'paid_review', holdUntil: null, hist: [{ at: today(), time: '', by: 'ลูกค้า', text: 'แนบสลิป' }, ...(b.hist || [])] },
  });
  const ctx = await loadCtx(prisma, req.site.id);
  const sent = await notifyGuest(prisma, req.site, ctx, upd, 'slip');
  res.json({ ok: true, sent: channelsText(sent, req.lang) });
}));

r.post('/sites/:slug/bookings/:token/cancel', ah(async (req, res) => {
  const b = await bookingByToken(req);
  const view = await guestView(req, b);
  if (!view.canCancel) throw bad(`ยกเลิกออนไลน์ได้ก่อนวันเข้าพัก ${req.siteSettings.cancelDays} วันเท่านั้น กรุณาติดต่อที่พัก`);
  const upd = await prisma.booking.update({
    where: { id: b.id }, include: { items: true },
    data: { status: 'cancelled', cancelReason: 'ลูกค้ายกเลิกเอง', holdUntil: null, hist: [{ at: today(), time: '', by: 'ลูกค้า', text: 'ลูกค้ายกเลิกการจอง', ...(cancelOut(b, null).out ? { out: cancelOut(b, null).out } : {}) }, ...(b.hist || [])] },
  });
  const ctx = await loadCtx(prisma, req.site.id);
  const sent = await notifyGuest(prisma, req.site, ctx, upd, 'cancelled');
  res.json({ ok: true, sent: channelsText(sent, req.lang) });
}));

r.post('/sites/:slug/bookings/:token/tax-request', ah(async (req, res) => {
  const b = await bookingByToken(req), d = req.body || {};
  if (!/^\d{13}$/.test(d.taxId || '')) throw bad('เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก');
  if (!str(d.name) || !str(d.address)) throw bad('กรอกชื่อและที่อยู่ผู้ซื้อ');
  await prisma.booking.update({ where: { id: b.id }, data: { taxReq: { name: str(d.name), taxId: d.taxId, phone: str(d.phone, 30), branch: str(d.branch || 'สำนักงานใหญ่'), address: str(d.address, 500) } } });
  res.json({ ok: true });
}));

export { searchErr };
export default r;
