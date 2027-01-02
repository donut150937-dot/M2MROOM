// สรุปเงินรายวัน: เงินที่รับ/คืนจริงในวันนั้น ทั้งการจองรายวันและห้องรายเดือน แยกตามวิธีรับเงิน
// นับตามวันที่บันทึกรับเงิน (pays[].at) ไม่ใช่วันเข้าพัก · เงินประกันนับเป็นเงินเข้าแต่แยกยอดไว้ (ต้องคืน)
// จ่ายผ่าน OTA = เงินยังไม่เข้าที่พัก → แยกรายการ ไม่รวมยอด
import { today, th } from '../lib/dates.js';
import { r2 } from './bookings.js';
import { cancelBack } from './refunds.js';
import { slipUrl } from './slips.js';

// หาเฉพาะแถวที่มีวันนั้นอยู่ใน JSON (ไม่ดึงการจองทั้งหมดออกจากฐานข้อมูล) แล้วค่อยคัดจริงในโค้ด
const idsOf = (rows) => rows.map((x) => x.id);
async function load(db, tenantId, day, waits) {
  const like = `%"${day}"%`, wait = waits ? '%"wait"%' : like;
  const bIds = idsOf(await db.$queryRaw`SELECT "id" FROM "Booking" WHERE "tenantId" = ${tenantId} AND (CAST("pays" AS TEXT) LIKE ${like} OR CAST("keyDep" AS TEXT) LIKE ${like} OR CAST("hist" AS TEXT) LIKE ${like} OR ("status" = 'cancelled' AND CAST("hist" AS TEXT) LIKE ${wait}))`);
  const lIds = idsOf(await db.$queryRaw`SELECT "id" FROM "Lease" WHERE "tenantId" = ${tenantId} AND CAST("deposit" AS TEXT) LIKE ${like}`);
  const pIds = idsOf(await db.$queryRaw`SELECT "id" FROM "LeaseBill" WHERE "tenantId" = ${tenantId} AND CAST("pays" AS TEXT) LIKE ${like}`);
  const L = { id: true, code: true, name: true, status: true, room: { select: { number: true } } };
  return Promise.all([
    bIds.length ? db.booking.findMany({
      where: { id: { in: bIds }, tenantId },
      select: { id: true, code: true, name: true, status: true, noRefund: true, source: true, slip: true, deposit: true, createdAt: true, checkin: true, total: true, extras: true, pays: true, keyDep: true, hist: true, ota: true, items: { orderBy: { sort: 'asc' }, select: { room: { select: { number: true } } } } },
    }) : [],
    lIds.length ? db.lease.findMany({ where: { id: { in: lIds }, tenantId }, select: { ...L, deposit: true } }) : [],
    pIds.length ? db.leaseBill.findMany({ where: { id: { in: pIds }, tenantId }, select: { id: true, month: true, kind: true, pays: true, lease: { select: L } } }) : [],
  ]);
}

export async function cashDay(db, tenantId, day) {
  const now = day === today(), [bookings, leases, bills] = await load(db, tenantId, day, now);
  const ins = [], outs = [], ota = [], old = [], waits = [];
  // รับค่าห้อง + เงินประกันพร้อมกัน = แถวเดียว · คนละสลิป = โอนคนละครั้ง แยกแถว
  const push = (list, who, x) => {
    const slip = slipUrl(x.slip) || null;
    const same = list.find((y) => y.id === who.id && y.method === x.method && y.time === (x.time || '') && y.by === (x.by || '') && y.what === (x.what || '') && !(slip && y.slip && y.slip !== slip));
    const row = same || { ...who, method: x.method, time: x.time || '', by: x.by || '', what: x.what || '', amount: 0, room: 0, dep: 0, slip: null };
    row.amount += x.room + x.dep; row.room += x.room; row.dep += x.dep; row.slip ||= slip;
    if (!same) list.push(row);
  };
  for (const b of bookings) {
    const kd = b.keyDep, who = { kind: 'booking', id: b.id, code: b.code, name: b.name, stay: b.checkin, rooms: b.items.map((i) => i.room?.number || '').filter(Boolean).join(', '), cancelled: b.status === 'cancelled', extras: (b.extras || []).length > 0, depName: kd?.label || 'เงินประกัน' };
    const back = cancelBack(b);
    if (back?.state === 'wait' && (now || back.at === day)) waits.push({ ...who, amount: back.amount, at: back.at, claim: back.claim });
    if (back?.state === 'void') continue;
    const legacy = b.status === 'cancelled' && !b.noRefund && (!back || back.state === 'old');
    const got = [];
    for (const p of b.pays || []) {
      if (p.at !== day) continue;
      if (p.kind === 'ota') { if (b.status !== 'cancelled' || b.noRefund) ota.push({ ...who, time: p.time || '', by: p.by || '', via: p.via, gross: p.amount, net: b.ota?.net ?? null }); continue; }
      got.push({ room: p.amount + (p.back || 0), dep: 0, method: p.method, time: p.time, by: p.by, slip: p.slip, what: p.kind === 'online' ? 'web' : '' });
    }
    if (kd?.collect?.at === day && kd.status !== 'waived') { const n = kd.amount + (kd.back || 0); if (n > 0) got.push({ room: 0, dep: n, method: kd.collect.method, time: kd.collect.time, by: kd.collect.by, slip: kd.collect.slip, what: kd.collect.online ? 'web' : '' }); }
    if (legacy) { const n = got.reduce((a, x) => a + x.room + x.dep, 0); if (n) old.push({ ...who, amount: n }); continue; }
    got.forEach((x) => push(ins, who, x));
    const f = kd?.refund;
    if (f && !f.forfeit && f.at === day && f.amount > 0) push(outs, who, { room: 0, dep: f.amount, method: f.method, time: f.time, by: f.by, slip: f.slip, what: 'dep' });
    for (const h of b.hist || []) if (h.out?.amount > 0 && h.out.at === day) push(outs, who, { room: h.out.room, dep: h.out.kd, method: h.out.method, time: h.at === day ? h.time : '', by: h.by, slip: h.out.slip, what: h.out.cancel ? 'cancel' : h.out.room ? 'over' : 'dep' });
  }
  const lease = (l) => ({ kind: 'lease', id: l.id, code: l.code, name: l.name, rooms: l.room.number, cancelled: false, extras: false, depName: 'เงินประกันผู้เช่า' });
  for (const l of leases) {
    const c = l.deposit.collect, s = l.deposit.settle;
    if (l.status === 'cancelled') continue;
    if (c?.at === day) push(ins, lease(l), { room: 0, dep: l.deposit.amount, ...c, what: '' });
    if (s?.at === day && s.refund > 0) push(outs, lease(l), { room: 0, dep: s.refund, ...s, what: 'settle' });
  }
  for (const b of bills) for (const p of b.pays) if (p.at === day && p.kind !== 'deposit') push(ins, lease(b.lease), { room: p.amount, dep: 0, ...p, what: b.kind === 'final' ? 'บิลปิดสัญญา' : 'บิล ' + th(b.month + '-01').slice(2) });

  const byTime = (a, b) => (a.time || '~').localeCompare(b.time || '~') || a.code.localeCompare(b.code);
  ins.sort(byTime); outs.sort(byTime); ota.sort(byTime);
  const sum = (l, f = (x) => x.amount) => l.reduce((a, x) => a + f(x), 0), way = (l, ms) => l.filter((x) => ms.includes(x.method));
  // พร้อมเพย์ = เงินโอน
  const ways = [['cash', ['cash']], ['transfer', ['transfer', 'promptpay']], ['card', ['card']]].map(([k, ms]) => ({ key: k, methods: ms, in: sum(way(ins, ms)), out: sum(way(outs, ms)), roomIn: sum(way(ins, ms), (x) => x.room), depIn: sum(way(ins, ms), (x) => x.dep), nIn: way(ins, ms).length, nOut: way(outs, ms).length }));
  return {
    day, ins, outs, ota, waits, old, ways,
    totals: { in: sum(ins), out: sum(outs), net: sum(ins) - sum(outs), roomIn: sum(ins, (x) => x.room), roomOut: sum(outs, (x) => x.room), depIn: sum(ins, (x) => x.dep), depOut: sum(outs, (x) => x.dep), lease: sum(ins.filter((x) => x.kind === 'lease')), otaNet: r2(sum(ota, (x) => x.net || 0)), otaWait: ota.filter((x) => x.net == null).length },
  };
}
