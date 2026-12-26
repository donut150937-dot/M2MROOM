// เชื่อมปฏิทิน OTA (Agoda / Airbnb / Booking.com …) ด้วย iCal — 1 แถว (OtaLink) = 1 ห้อง × 1 ช่องทาง
//
//   ส่งออก: OTA มาดึง /api/public/ical/<key>.ics → วันที่ห้องไม่ว่าง (ไม่มีข้อมูลแขก) · ไม่รวมวันที่ช่องทางนั้นขายเอง กันวนกลับ
//   นำเข้า: เราดึงลิงก์ของ OTA มาเก็บใน events → ห้องไม่ว่างบนเว็บเรา
//
// events = [{uid, start, end, sum, info, echo?}]
//   echo = วันที่ที่ OTA ปิดตามลิงก์ของเราเอง แล้วส่งกลับมา (ไม่ใช่การจองใหม่) · ไม่นับว่าห้องไม่ว่าง ไม่ส่งต่อให้ช่องทางอื่น
//   รู้ได้จาก sent = วันไม่ว่างที่ช่องทางนั้นดึงไปครั้งล่าสุด
// taken = [{uid, start, end, bookingId}] รายการที่พนักงานบันทึกเป็นการจองในระบบแล้ว
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { today, addDays, nightsList, iso, isDate } from '../lib/dates.js';
import { bad } from '../lib/http.js';
import { leaseEnd } from './leases.js';

export const LIVE_STATUSES = ['pending_payment', 'paid_review', 'confirmed', 'checked_in', 'checked_out'];
export const CHANNELS = ['Agoda', 'Airbnb', 'Booking.com', 'Expedia', 'Trip.com', 'Vrbo'];
const MIN = 60000, EXPORT_DAYS = 550, ECHO_GRACE = 60 * MIN, MAX_BYTES = 2 * 1024 * 1024;

// ลิงก์สั้น มีแต่ a-z 0-9 ในรหัส: ฟอร์มของ OTA บางเจ้าตรวจรูปแบบลิงก์เข้มงวด (Agoda ไม่รับลิงก์แบบเดิม) · ลิงก์เดิม /api/public/ical/ ยังใช้ได้
export const newOtaKey = () => randomBytes(20).toString('hex');
export const exportUrl = (key) => `${config.apiUrl}/ical/${key}.ics`;

// ---------- อ่านไฟล์ iCal ----------
const unesc = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
// 20261224 · 20261224T140000 (เวลาท้องถิ่น) · 20261224T070000Z (UTC → เวลาไทย)
function icsDate(v) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(v || '').trim());
  if (!m) return '';
  const d = m[7] ? iso(new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]))) : `${m[1]}-${m[2]}-${m[3]}`;
  return isDate(d) ? d : '';
}
export function parseIcs(text, channel = '') {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('ลิงก์นี้ไม่ใช่ไฟล์ปฏิทิน (.ics)');
  // ไฟล์ขาดกลางทาง = รายการไม่ครบ ห้ามใช้ (ห้องที่ขายไปแล้วจะกลับมาว่าง)
  if (!/END:VCALENDAR/i.test(text)) throw new Error('ได้รับปฏิทินไม่ครบ');
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), min = addDays(today(), -1), out = [];
  let e = null, sub = 0;
  for (const ln of lines) {
    const m = /^([A-Za-z-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/.exec(ln);
    if (!m) continue;
    const k = m[1].toUpperCase(), v = m[3];
    if (k === 'BEGIN' && v.trim().toUpperCase() === 'VEVENT') { e = {}; sub = 0; continue; }
    if (!e) continue;
    if (k === 'BEGIN') { sub++; continue; } // VALARM ซ้อนอยู่ข้างใน
    if (k === 'END' && v.trim().toUpperCase() !== 'VEVENT') { sub--; continue; }
    if (k !== 'END') { if (!sub && e[k] === undefined) e[k] = v; continue; }
    const start = icsDate(e.DTSTART);
    let end = icsDate(e.DTEND);
    if (!end && start) { const w = /^P(\d+)([DW])/.exec(e.DURATION || ''); end = addDays(start, w ? w[1] * (w[2] === 'W' ? 7 : 1) : 1); }
    const sum = unesc(e.SUMMARY || '').slice(0, 80);
    const skip = !start || /^CANCELLED$/i.test((e.STATUS || '').trim())
      || (channel === 'Airbnb' && /^airbnb \(not available\)$/i.test(sum)); // Airbnb: วันที่ปิดเอง/แจ้งล่วงหน้า ไม่ใช่การจอง (การจองจริง = Reserved)
    if (!skip) {
      if (end <= start) end = addDays(start, 1);
      if (end > min) out.push({ uid: unesc(e.UID || '').slice(0, 200) || `${start}|${end}`, start, end, sum, info: unesc(e.DESCRIPTION || '').slice(0, 200) });
    }
    e = null;
  }
  return out.slice(0, 1000);
}

// ---------- ดึงไฟล์จาก OTA (ลิงก์มาจากผู้ใช้ → ห้ามเข้าถึงเครือข่ายภายใน) ----------
const priv = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) priv.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) priv.addSubnet(a, p, 'ipv6');
// ทดสอบในเครื่องด้วยปฏิทินจำลองบน localhost · ไม่มีผลบน production
const allowLocal = () => !config.isProd && process.env.ICAL_ALLOW_LOCAL === '1';
const safeLookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
  if (err) return cb(err);
  if (!allowLocal() && list.some((x) => priv.check(x.address, x.family === 6 ? 'ipv6' : 'ipv4'))) return cb(new Error('blocked address'));
  return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});
export function cleanIcalUrl(v) {
  let u;
  try { u = new URL(String(v || '').trim().replace(/^webcals?:\/\//i, 'https://')); } catch { throw bad('ลิงก์ปฏิทินไม่ถูกต้อง · คัดลอกลิงก์จาก OTA มาวางทั้งบรรทัด'); }
  if (/^\/(api\/public\/)?ical\/[\w-]{20,60}\.ics$/.test(u.pathname) && (u.pathname.startsWith('/api/') || u.host === new URL(config.apiUrl).host)) throw bad('นี่คือลิงก์ของระบบเราเอง (ใช้วางใน OTA) · ช่องนี้ต้องใช้ลิงก์ที่คัดลอกมาจาก OTA');
  if (u.protocol === 'http:' && !allowLocal()) u.protocol = 'https:';
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.href.length > 1500 || (!allowLocal() && (u.port || net.isIP(u.hostname.replace(/^\[|\]$/g, '')) || !u.hostname.includes('.')))) throw bad('ลิงก์ปฏิทินไม่ถูกต้อง · ต้องขึ้นต้นด้วย https://');
  return u.href;
}
function getText(url, timeout, hops = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(cleanIcalUrl(url));
    const fail = (m) => { clearTimeout(timer); reject(new Error(m)); };
    const req = (u.protocol === 'http:' ? http : https).get(u, { lookup: safeLookup, headers: { 'user-agent': 'Mozilla/5.0 (compatible; iCalSync/1.0)', accept: 'text/calendar,*/*;q=0.5', 'accept-encoding': 'gzip' } }, (res) => {
      const st = res.statusCode;
      if (st >= 300 && st < 400 && res.headers.location) {
        res.resume(); clearTimeout(timer);
        if (hops >= 4) return reject(new Error('ลิงก์เปลี่ยนเส้นทางมากเกินไป'));
        return resolve(Promise.resolve().then(() => getText(new URL(res.headers.location, u).href, timeout, hops + 1)));
      }
      if (st !== 200) { res.resume(); return fail(st === 404 || st === 410 ? 'OTA แจ้งว่าไม่พบลิงก์นี้แล้ว (อาจถูกยกเลิก) · คัดลอกลิงก์ใหม่จาก OTA' : `OTA ตอบกลับผิดพลาด (${st})`); }
      const body = res.headers['content-encoding'] === 'gzip' ? res.pipe(zlib.createGunzip()) : res;
      const buf = []; let n = 0;
      body.on('data', (c) => { n += c.length; if (n > MAX_BYTES) { req.destroy(); fail('ไฟล์ปฏิทินใหญ่เกินไป'); } else buf.push(c); });
      body.on('end', () => { clearTimeout(timer); resolve(Buffer.concat(buf).toString('utf8')); });
      body.on('error', () => fail('อ่านไฟล์ปฏิทินไม่ได้'));
      res.on('aborted', () => fail('ได้รับปฏิทินไม่ครบ'));
      return undefined;
    });
    const timer = setTimeout(() => { req.destroy(); reject(new Error('OTA ไม่ตอบภายในเวลาที่กำหนด')); }, timeout);
    req.on('error', () => fail('ติดต่อ OTA ไม่ได้'));
  });
}
export const fetchEvents = async (url, channel, timeout = 8000) => parseIcs(await getText(url, timeout), channel);

// ---------- แยกการจองจริงออกจากวันที่ OTA ปิดตามเรา ----------
const same = (a, b) => a.uid === b.uid && a.start === b.start && a.end === b.end;
const RESERVED = /\b(reserved|reservation|booked)\b/i, CLOSED = /not available|unavailable|blocked|closed/i;
const inRanges = (ranges, d) => (ranges || []).some(([a, b]) => a <= d && d < b);
export function classify(list, link) {
  const t0 = today(), recent = link.sentAt && Date.now() - new Date(link.sentAt).getTime() < ECHO_GRACE;
  return list.map((e) => {
    const prev = (link.events || []).find((p) => same(p, e)), nights = nightsList(e.start, e.end).filter((d) => d >= t0);
    let echo = nights.length > 0 && nights.every((d) => inRanges(link.sent, d));
    if (!echo && prev?.echo && recent) echo = true; // เพิ่งแจ้งว่าว่างแล้ว OTA กำลังเปิดวันคืน
    if ((prev && !prev.echo) || (RESERVED.test(e.sum) && !CLOSED.test(e.sum))) echo = false; // การจองจริงเป็นการจองจริงตลอด
    return echo ? { ...e, echo: true } : e;
  });
}

const errText = (x) => String(x?.message || 'ดึงปฏิทินไม่ได้').slice(0, 200);
async function pull(prisma, link, timeout) {
  let cur = link;
  try {
    let list;
    // ถ้า OTA มาดึงลิงก์ของเราระหว่างที่เรากำลังดึงของเขา จะบอกไม่ได้ว่าอะไรมาก่อน → ดึงใหม่อีกครั้ง
    for (let i = 0; i < 2; i++) {
      const before = +new Date(cur.sentAt || 0);
      list = await fetchEvents(link.url, link.channel, timeout);
      cur = await prisma.otaLink.findUnique({ where: { id: link.id } });
      if (!cur || cur.url !== link.url) return;
      if (+new Date(cur.sentAt || 0) === before) break;
    }
    await prisma.otaLink.updateMany({ where: { id: link.id, url: link.url }, data: { events: classify(list, cur), okAt: new Date(), error: '' } });
  } catch (x) {
    // ดึงไม่ได้ = ใช้ข้อมูลเดิมต่อ (ไม่เปิดวันที่ OTA เคยขายไว้)
    await prisma.otaLink.updateMany({ where: { id: link.id, url: link.url }, data: { error: errText(x) } });
  }
}

/**
 * ดึงปฏิทินจาก OTA ที่ข้อมูลเก่ากว่า maxAge · เรียกพร้อมกันหลายคำขอได้ (แถวที่มีคนดึงอยู่จะข้าม)
 * ไม่โยน error — OTA ล่มต้องไม่ทำให้เว็บจองใช้ไม่ได้
 */
export async function syncOta(prisma, where, { maxAge = 10 * MIN, timeout = 5000, limit = 100 } = {}) {
  try {
    const old = { OR: [{ triedAt: null }, { triedAt: { lte: new Date(Date.now() - maxAge) } }] };
    const due = await prisma.otaLink.findMany({ where: { AND: [where, { url: { not: '' } }, old] }, orderBy: { triedAt: 'asc' }, take: limit });
    const run = async () => {
      for (let l = due.shift(); l; l = due.shift()) {
        const { count } = await prisma.otaLink.updateMany({ where: { id: l.id, ...old }, data: { triedAt: new Date() } });
        if (count) await pull(prisma, l, timeout);
      }
    };
    await Promise.all(Array.from({ length: Math.min(10, due.length) }, run));
  } catch (x) { console.error('[ota]', x.message); }
}
export const syncRooms = (prisma, tenantId, roomIds, maxAge = MIN) => (roomIds.length ? syncOta(prisma, { tenantId, roomId: { in: roomIds.map(String) } }, { maxAge }) : null);

// ---------- คืนที่ห้องไม่ว่างเพราะ OTA ----------
export const takenOf = (link, e) => (link.taken || []).find((t) => t.uid === e.uid || (t.start === e.start && t.end === e.end));
export async function takenBookings(prisma, links) {
  const ids = [...new Set(links.flatMap((l) => (l.taken || []).map((t) => t.bookingId)))];
  if (!ids.length) return new Map();
  const list = await prisma.booking.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, name: true, status: true, checkin: true, checkout: true } });
  return new Map(list.map((b) => [b.id, b]));
}
// คืนของรายการ OTA ที่ยังต้องกันห้องไว้ · บันทึกเป็นการจองแล้ว = การจองนั้นกันห้องแทน (ย้ายห้อง/ออกก่อนได้) เหลือเฉพาะคืนที่เกินจากการจอง
export function eventNights(link, e, bks) {
  if (e.echo) return [];
  const all = nightsList(e.start, e.end), b = bks.get(takenOf(link, e)?.bookingId);
  if (!b || b.status === 'cancelled') return all;
  return b.status === 'checked_out' ? [] : all.filter((d) => d < b.checkin || d >= b.checkout);
}
// Map "roomId|วันที่" → {channel, end} สำหรับคำนวณห้องว่าง (services/inventory.js)
export async function otaMap(prisma, links, skip) {
  const bks = await takenBookings(prisma, links), m = new Map();
  for (const l of links) for (const e of l.events || []) {
    if (skip && skip.linkId === l.id && skip.uid === e.uid) continue;
    for (const d of eventNights(l, e, bks)) m.set(l.roomId + '|' + d, { channel: l.channel, end: e.end });
  }
  return m;
}

// ---------- ส่งออกให้ OTA ----------
// ช่วงวันที่ห้องนี้ไม่ว่าง (ไม่รวมที่ช่องทางนี้ขายเอง) · ดึงเฉพาะของห้องนี้ เพราะ OTA มาดึงทั้งวัน
export async function busyRanges(prisma, link) {
  const from = addDays(today(), -1), to = addDays(from, EXPORT_DAYS);
  const room = await prisma.room.findUnique({ where: { id: link.roomId }, include: { type: { select: { active: true } } } });
  if (!room.active || !room.type.active) return [[from, to]]; // ห้อง/หมวดปิดใช้งาน = ปิดขายทั้งหมด
  const date = { gte: from, lt: to };
  const [items, roomBlocks, blocks, others, leases] = await Promise.all([
    prisma.bookingItem.findMany({
      where: { roomId: room.id, booking: { status: { in: LIVE_STATUSES }, checkout: { gt: from }, NOT: { status: 'pending_payment', holdUntil: { lte: new Date() } } } },
      select: { booking: { select: { checkin: true, checkout: true } } },
    }),
    prisma.roomBlock.findMany({ where: { roomId: room.id, date }, select: { date: true } }),
    prisma.block.findMany({ where: { typeId: room.typeId, date }, select: { date: true } }),
    prisma.otaLink.findMany({ where: { roomId: room.id, id: { not: link.id } } }),
    prisma.lease.findMany({ where: { roomId: room.id, status: { in: ['active', 'ended'] } } }),
  ]);
  const days = new Set([...roomBlocks, ...blocks].map((x) => x.date));
  for (const { booking: b } of items) for (const d of nightsList(b.checkin, b.checkout)) days.add(d);
  for (const l of leases) { const e = leaseEnd(l); for (const d of nightsList(l.start > from ? l.start : from, e < to ? e : to)) days.add(d); } // ผู้เช่ารายเดือน
  for (const k of (await otaMap(prisma, others)).keys()) days.add(k.split('|')[1]);
  const out = [];
  for (const d of [...days].filter((x) => x >= from && x < to).sort()) {
    const last = out[out.length - 1];
    if (last && last[1] === d) last[1] = addDays(d, 1); else out.push([d, addDays(d, 1)]);
  }
  return out;
}
export function buildIcs(link, ranges) {
  const c = (d) => d.replace(/-/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HotelHub//Availability//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...ranges.flatMap(([a, b]) => ['BEGIN:VEVENT', `UID:${link.id}-${c(a)}@hotelhub`, `DTSTAMP:${c(a)}T000000Z`, `DTSTART;VALUE=DATE:${c(a)}`, `DTEND;VALUE=DATE:${c(b)}`, 'SUMMARY:Not available', 'END:VEVENT']),
    'END:VCALENDAR', ''].join('\r\n');
}

// ---------- หน้าจอหลังบ้าน: รายการจาก OTA + สิ่งที่ต้องจัดการ ----------
export async function otaBoard(prisma, tenantId) {
  const t0 = today();
  const links = await prisma.otaLink.findMany({ where: { tenantId }, include: { room: { select: { number: true, type: { select: { name: true } } } } } });
  if (!links.length) return { linked: false, stays: [], alerts: [], syncedAt: null };
  const bks = await takenBookings(prisma, links);
  const items = await prisma.bookingItem.findMany({
    where: { roomId: { in: links.map((l) => l.roomId) }, booking: { tenantId, status: { in: LIVE_STATUSES }, checkout: { gt: t0 }, NOT: { status: 'pending_payment', holdUntil: { lte: new Date() } } } },
    select: { roomId: true, booking: { select: { id: true, code: true, name: true, checkin: true, checkout: true } } },
  });
  // ห้องที่ปล่อยเช่ารายเดือน แต่ OTA ขายไปแล้ว = ซ้อนกันเหมือนการจอง
  const leases = (await prisma.lease.findMany({ where: { tenantId, status: 'active', roomId: { in: links.map((l) => l.roomId) } } })).map((l) => ({ roomId: l.roomId, booking: { id: l.id, code: l.code, name: l.name, checkin: l.start, checkout: leaseEnd(l), lease: true } }));
  const brief = (b) => ({ id: b.id, code: b.code, name: b.name, checkin: b.checkin, checkout: b.checkout, ...(b.lease ? { lease: true } : {}) });
  const stays = [], alerts = [];
  for (const l of links) {
    const base = { linkId: l.id, channel: l.channel, roomId: l.roomId, roomNo: l.room.number, typeName: l.room.type.name };
    for (const e of l.events || []) {
      if (e.echo || e.end <= t0) continue;
      const nights = eventNights(l, e, bks).filter((d) => d >= t0), b = bks.get(takenOf(l, e)?.bookingId);
      const s = { ...base, uid: e.uid, start: e.start, end: e.end, sum: e.sum, info: e.info, booking: b && b.status !== 'cancelled' ? brief(b) : null, clash: [], also: [] };
      if (nights.length) {
        const hit = (x, y) => nights.some((d) => x <= d && d < y);
        s.clash = [...items, ...leases].filter((i) => i.roomId === l.roomId && i.booking.id !== b?.id && hit(i.booking.checkin, i.booking.checkout)).map((i) => brief(i.booking));
        s.also = links.filter((o) => o.id !== l.id && o.roomId === l.roomId && (o.events || []).some((x) => eventNights(o, x, bks).some((d) => nights.includes(d)))).map((o) => o.channel);
      }
      stays.push(s);
      if (s.clash.length || s.also.length) alerts.push({ kind: 'clash', ...s });
    }
    // บันทึกเป็นการจองแล้ว แต่ OTA ไม่มีรายการนี้แล้ว (แขกยกเลิกใน OTA) · เฉพาะที่ยังไม่ถึงวันเข้าพัก
    for (const t of l.taken || []) {
      const b = bks.get(t.bookingId);
      if (l.url && !l.error && b && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) && t.start > t0 && !(l.events || []).some((e) => e.uid === t.uid || (e.start === t.start && e.end === t.end))) alerts.push({ kind: 'gone', ...base, uid: t.uid, start: t.start, end: t.end, booking: brief(b) });
    }
    if (l.url && l.error && (!l.okAt || Date.now() - l.okAt.getTime() > 6 * 60 * MIN)) alerts.push({ kind: 'error', ...base, error: l.error, okAt: l.okAt });
  }
  stays.sort((a, b) => a.start.localeCompare(b.start) || a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true }));
  const ok = links.filter((l) => l.url).map((l) => l.okAt).filter(Boolean).sort((a, b) => a - b);
  return { linked: true, stays, alerts, syncedAt: ok[0] || null };
}
