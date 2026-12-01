// ข้อมูลตัวอย่าง (ย้ายมาจาก seed() ในต้นแบบ index.11)
// รัน: npm run db:seed   (ล้างข้อมูลเดิมทั้งหมดก่อนใส่ใหม่)
// บัญชีทดลอง: admin@hotelhub.app / admin1234 · เจ้าของที่พัก/พนักงาน: owner@<slug>.com / demo1234
import '../src/config.js';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { today, addDays, nightsList, parse } from '../src/lib/dates.js';
import { defaultSettings, mergeDeep } from '../src/lib/defaults.js';
import { bookingToken } from '../src/lib/ids.js';
import { ROLE_PRESETS } from '../src/lib/constants.js';
import { makeThaiId } from '../src/services/bookings.js';

const prisma = new PrismaClient();
const T = today();
const DOMAIN = process.env.PLATFORM_DOMAIN || 'hotelhub.app';
const PLATFORM = process.env.PLATFORM_NAME || 'HotelHub';

// รูปห้องตัวอย่าง (SVG) — เจ้าของที่พักเปลี่ยนเป็นรูปจริงได้ภายหลัง
function demoPhoto(hue, kind, label) {
  const sky = kind === 'view' ? `<rect x="144" y="64" width="672" height="320" fill="#fff"/><rect x="163" y="83" width="634" height="282" fill="#bfe3f5"/><path d="M163 365 L384 211 L576 320 L720 243 L797 288 L797 365Z" fill="#6aa86a"/>`
    : kind === 'bath' ? `<ellipse cx="336" cy="448" rx="211" ry="64" fill="#fff"/><rect x="125" y="358" width="422" height="90" fill="#fff"/><rect x="672" y="160" width="134" height="128" fill="#ddd"/>`
      : `<rect x="595" y="90" width="250" height="192" fill="#fff"/><rect x="610" y="102" width="221" height="166" fill="#bfe3f5"/><rect x="115" y="243" width="403" height="77" fill="hsl(${hue},35%,35%)"/><rect x="96" y="320" width="442" height="141" fill="#fafafa"/><rect x="96" y="384" width="442" height="77" fill="hsl(${hue},40%,60%)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},30%,88%)"/><stop offset="1" stop-color="hsl(${hue},25%,72%)"/></linearGradient></defs><rect width="960" height="640" fill="url(#g)"/><rect y="435" width="960" height="205" fill="hsl(${hue},20%,58%)"/>${sky}<rect y="596" width="960" height="44" fill="rgba(0,0,0,.45)"/><text x="20" y="625" font-size="22" fill="#fff" font-family="sans-serif">${label} · ภาพตัวอย่าง</text></svg>`;
  return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), w: 960, h: 640 };
}
function fakeSlip(amount, from, to) {
  const ref = Math.random().toString(36).slice(2, 12).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="430"><rect x="1" y="1" width="298" height="428" rx="16" fill="#fff" stroke="#ddd"/><rect x="1" y="1" width="298" height="70" rx="16" fill="#0F6B63"/><text x="150" y="45" font-size="20" fill="#fff" text-anchor="middle" font-family="sans-serif">โอนเงินสำเร็จ</text><text x="150" y="140" font-size="34" font-weight="700" text-anchor="middle" font-family="sans-serif" fill="#1B2B2A">${Number(amount).toLocaleString()} บาท</text><text x="28" y="205" font-size="15" font-family="sans-serif" fill="#555">จาก: ${from}</text><text x="28" y="240" font-size="15" font-family="sans-serif" fill="#555">ถึง: ${to}</text><text x="28" y="275" font-size="15" font-family="sans-serif" fill="#555">เลขอ้างอิง: ${ref}</text><text x="150" y="395" font-size="13" text-anchor="middle" font-family="sans-serif" fill="#999">สลิปตัวอย่าง (ข้อมูลจำลอง)</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

let codeN = 100000;
const nextCode = () => 'BK' + (++codeN + Math.floor(Math.random() * 9) * 100000);

async function main() {
  console.log('[seed] clearing data...');
  // ลบตามลำดับความสัมพันธ์
  for (const m of ['outboxMessage', 'hold', 'subscriptionPayment', 'bookingItem', 'booking', 'block', 'priceOverride', 'room', 'roomType', 'user', 'tenant', 'plan', 'platformConfig']) await prisma[m].deleteMany();

  await prisma.platformConfig.create({ data: { id: 1, trialDays: 30, platformPay: { bank: 'กสิกรไทย', accNo: '123-4-56789-0', accName: 'บริษัท โฮเทลฮับ จำกัด', promptpay: '0105568001234', note: 'โอนตามยอดแพ็กเกจที่เลือก แล้วแนบสลิปในระบบ' } } });
  await prisma.plan.createMany({ data: [{ id: 'm1', name: 'รายเดือน', days: 30, price: 590, sort: 0 }, { id: 'm6', name: 'ราย 6 เดือน', days: 180, price: 2990, sort: 1 }, { id: 'y1', name: 'รายปี', days: 365, price: 4990, sort: 2 }] });

  const adminHash = await bcrypt.hash('admin1234', 10), demoHash = await bcrypt.hash('demo1234', 10);
  await prisma.user.create({ data: { email: 'admin@' + DOMAIN, passwordHash: adminHash, role: 'super', name: 'ผู้ดูแลแพลตฟอร์ม' } });

  async function addTenant(o, owner) {
    const t = await prisma.tenant.create({
      data: {
        slug: o.slug, name: o.name, type: o.type, phone: o.phone || '', contact: owner, email: `owner@${o.slug}.com`,
        plan: o.plan || 'trial', enabled: o.enabled !== false, createdAt: o.createdAt, expiresAt: o.expiresAt,
        settings: mergeDeep(defaultSettings(), o.settings || {}),
        log: [...(o.log || []), { at: o.createdAt, text: 'สมัครใช้งาน · เริ่มทดลองฟรี 30 วัน' }],
        inbox: [{ at: o.createdAt, text: `ยินดีต้อนรับสู่ ${PLATFORM}! คุณมีเวลาทดลองใช้ฟรี 30 วัน` }],
      },
    });
    await prisma.user.create({ data: { email: `owner@${o.slug}.com`, passwordHash: demoHash, role: 'owner', tenantId: t.id, name: owner } });
    return t;
  }
  async function addTypes(t, defs, photoCount = 1) {
    const out = [];
    for (const [i, [name, price, capacity, size, desc, weekendPrice]] of defs.entries()) {
      const hue = [150, 35, 200, 15, 270][i % 5];
      const photos = [demoPhoto(hue, 'bed', name), demoPhoto(hue, 'view', 'วิวจากห้อง'), demoPhoto(hue, 'bath', 'ห้องน้ำ')].slice(0, photoCount);
      out.push(await prisma.roomType.create({ data: { tenantId: t.id, name, price, capacity, size, desc, weekendPrice: weekendPrice || null, photos, sort: i } }));
    }
    return out;
  }
  async function addRooms(t, type, numbers, floor) {
    const rooms = [];
    for (const n of numbers) rooms.push(await prisma.room.create({ data: { tenantId: t.id, typeId: type.id, number: n, floor: floor ?? (n.replace(/\D/g, '').slice(0, -2) || '') } }));
    return rooms;
  }
  async function sampleSetup(t) {
    const [a, b] = await addTypes(t, [['ห้องมาตรฐาน', 900, 2, 20, 'เตียงคู่ · Wi-Fi', 1100], ['ห้องดีลักซ์', 1500, 3, 28, 'วิวภูเขา · อาหารเช้า', 1800]]);
    await addRooms(t, a, ['101', '102', '103', '104', '105', '106']);
    await addRooms(t, b, ['201', '202', '203']);
  }

  // ---------- บ้านริมน้ำ รีสอร์ท (ข้อมูลครบ) ----------
  const a = await addTenant({
    name: 'บ้านริมน้ำ รีสอร์ท', slug: 'baanrimnam', type: 'รีสอร์ท', phone: '081-234-5678', createdAt: addDays(T, -12), expiresAt: addDays(T, 18),
    settings: {
      keyDeposit: { enabled: true, mode: 'online', items: [{ id: 'kd1', label: 'ค่าประกันกุญแจ', amount: 200, per: 'room', enabled: true }, { id: 'kd2', label: 'ค่าประกันความเสียหายทั่วไป', amount: 500, per: 'booking', enabled: false }] },
      invoice: { vat: true, legalName: 'บริษัท บ้านริมน้ำ รีสอร์ท จำกัด', taxId: '0505561001234', branch: 'สำนักงานใหญ่', address: '99 หมู่ 3 ต.ป่าแดด อ.เมือง จ.เชียงใหม่ 50100', prefixRc: 'RC', prefixInv: 'INV', seq: {} },
      address: 'ริมแม่น้ำปิง จ.เชียงใหม่', phone: '081-234-5678', promptpay: '0812345678', bank: 'กสิกรไทย', bankAcc: '123-4-56789-0', accName: 'บ้านริมน้ำ รีสอร์ท', depositPct: 50,
      notify: { email: true, line: true, lineOA: '@baanrimnam', lineConnected: true, reminderDays: 1, events: { created: true, slip: true, confirmed: true, cancelled: true, reminder: true } },
    },
  }, 'คุณมานพ');
  const s = mergeDeep(defaultSettings(), (await prisma.tenant.findUnique({ where: { id: a.id } })).settings);
  const [r0, r1, r2, r3] = await addTypes(a, [
    ['ห้องเตียงเดี่ยว', 900, 1, 18, 'เตียงเดี่ยว · วิวสวน · Wi-Fi', 1100],
    ['ห้องสแตนดาร์ด', 1200, 2, 24, 'เตียงคิงไซส์ · วิวสวน · อาหารเช้า', 1400],
    ['ดีลักซ์ วิวแม่น้ำ', 1800, 2, 32, 'ระเบียงส่วนตัว · อ่างอาบน้ำ · อาหารเช้า', 2100],
    ['บ้านครอบครัว', 2800, 4, 48, '2 ห้องนอน · ห้องนั่งเล่น · ครัวเล็ก', 3200],
  ], 3);
  const roomsBy = {
    [r0.id]: await addRooms(a, r0, ['101', '102', '103']),
    [r1.id]: await addRooms(a, r1, ['104', '105', '106', '107', '108']),
    [r2.id]: await addRooms(a, r2, ['201', '202', '203', '204']),
    [r3.id]: await addRooms(a, r3, ['V1', 'V2'], 'บ้านเดี่ยว'),
  };
  // ราคาพิเศษช่วงเทศกาล
  const special = {};
  for (const i of [10, 11, 12]) {
    const d = addDays(T, i);
    for (const [x, p] of [[r1, 1800], [r2, 2600], [r3, 3900]]) { (special[x.id] ||= {})[d] = p; await prisma.priceOverride.create({ data: { tenantId: a.id, typeId: x.id, date: d, price: p } }); }
  }
  const isWk = (d) => [5, 6].includes(parse(d).getDay());
  const priceRange = (x, ci, co) => nightsList(ci, co).reduce((acc, d) => acc + ((special[x.id] || {})[d] ?? (x.weekendPrice && isWk(d) ? x.weekendPrice : x.price)), 0);
  const occ = {}; // roomId -> [[ci,co]]
  const free = (x, ci, co, used) => roomsBy[x.id].find((z) => !used.includes(z.id) && !(occ[z.id] || []).some(([c1, c2]) => c1 < co && ci < c2));
  const kdOf = (n) => {
    const items = s.keyDeposit.items.filter((i) => i.enabled !== false && i.amount > 0).map((i) => ({ label: i.label, per: i.per, unit: i.amount, amount: i.per === 'booking' ? i.amount : i.amount * n }));
    return { amount: items.reduce((acc, i) => acc + i.amount, 0), items, label: items.length === 1 ? items[0].label : 'เงินประกัน', status: 'none', mode: s.keyDeposit.mode };
  };
  let nb = 0;
  async function bk(types, ci, n, g, name, phone, status, withSlip, o = {}) {
    const co = addDays(ci, n), used = [];
    const items = types.map((x, k) => { const f = free(x, ci, co, used); if (f) used.push(f.id); return { typeId: x.id, roomId: f ? f.id : null, total: priceRange(x, ci, co), sort: k }; });
    if (items.some((i) => !i.roomId)) return null;
    items.forEach((i) => (occ[i.roomId] ||= []).push([ci, co]));
    const total = items.reduce((acc, i) => acc + i.total, 0), deposit = Math.round((total * s.depositPct) / 100);
    const keyDep = kdOf(items.length), createdAt = o.createdAt || addDays(ci, -5);
    const slip = withSlip ? fakeSlip(deposit + (keyDep.mode === 'online' ? keyDep.amount : 0), name, a.name) : null;
    const pays = [];
    if (['confirmed', 'checked_in', 'checked_out'].includes(status)) pays.push({ id: 'y' + ++nb, kind: 'online', amount: deposit, method: 'transfer', at: createdAt });
    if (keyDep.mode === 'online' && status === 'confirmed') Object.assign(keyDep, { status: 'held', collect: { method: 'transfer', at: createdAt, online: true } });
    const extra = {};
    if (['checked_in', 'checked_out'].includes(status)) {
      Object.assign(extra, { idType: 'thai', idcard: makeThaiId(nb * 7919 + name.length), idname: name, nation: 'ไทย' });
      if (total > deposit) pays.push({ id: 'y' + ++nb, kind: 'counter', amount: total - deposit, method: 'cash', at: ci });
      Object.assign(keyDep, { status: 'held', collect: { method: 'cash', at: ci } });
    }
    if (status === 'checked_out' && !o.keepDeposit) Object.assign(keyDep, { status: 'refunded', refund: { amount: keyDep.amount, deduct: 0, reason: '', method: 'cash', at: co, by: 'พนักงาน' } });
    return prisma.booking.create({
      data: {
        tenantId: a.id, code: nextCode(), token: bookingToken(), checkin: ci, checkout: co, guests: g, name, phone, email: o.email || '', status, total, deposit, slip,
        source: 'web', holdUntil: o.holdUntil || null, notify: { email: false, line: true, lineName: name }, keyDep, pays, docs: [], hist: [], taxReq: o.taxReq || null,
        createdAt, ...extra, items: { create: items },
      },
    });
  }
  await bk([r2], T, 2, 2, 'สมชาย ใจดี', '089-111-2222', 'confirmed', true);
  await bk([r1], T, 1, 2, 'Anna Müller', '090-333-4444', 'paid_review', true);
  await bk([r3], addDays(T, 3), 2, 4, 'วิภา ศรีสุข', '086-555-6666', 'pending_payment', false, { createdAt: T, holdUntil: new Date(Date.now() + 18 * 60000) });
  await bk([r1], addDays(T, -3), 3, 2, 'ธนพล แก้วมณี', '081-777-8888', 'checked_in', true);
  await bk([r2], addDays(T, -8), 2, 2, 'สมชาย ใจดี', '089-111-2222', 'checked_out', true);
  await bk([r1], addDays(T, 6), 2, 1, 'Kenji Sato', '092-999-0000', 'confirmed', true);
  await bk([r0], addDays(T, 1), 2, 1, 'ปิยะ วงศ์ไทย', '083-222-1111', 'confirmed', true);
  await bk([r1, r1, r0], addDays(T, 2), 2, 5, 'บริษัท สยามทัวร์ (คุณเอ)', '02-123-4567', 'paid_review', true);
  await bk([r0, r2], addDays(T, -2), 2, 3, 'ครอบครัวมีสุข', '087-456-1234', 'checked_out', true, { keepDeposit: true, taxReq: { name: 'นายสมศักดิ์ มีสุข', taxId: '3100500123456', branch: '', address: '12/3 ถ.นิมมานเหมินท์ ต.สุเทพ อ.เมือง จ.เชียงใหม่ 50200' } });
  await bk([r2], addDays(T, -12), 2, 2, 'ลูกค้าเดือนก่อน', '081-000-1111', 'checked_out', true);
  // ประวัติย้อนหลัง ~3 เดือน (ดูการแบ่งหน้า/รายได้)
  const FN = ['สมชาย', 'สุดา', 'วิชัย', 'นภา', 'ธีรพงษ์', 'พิมพ์ชนก', 'อนุชา', 'กมลวรรณ', 'ประเสริฐ', 'จิราพร', 'Tom', 'Lisa', 'Hiroshi', 'Mei', 'ศักดิ์ชัย', 'วรรณา'];
  const LN = ['ใจดี', 'รักไทย', 'ทองคำ', 'ศรีสวัสดิ์', 'บุญมา', 'แสงทอง', 'Smith', 'Tanaka', 'Chen', 'มั่นคง'];
  let sd = 7; const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const types = [r0, r1, r2, r3];
  for (let dd = -95; dd <= -4; dd++) {
    if (rnd() < 0.45) continue;
    const x = types[Math.floor(rnd() * types.length)], n = 1 + Math.floor(rnd() * 3), ci = addDays(T, dd);
    if (addDays(ci, n) > addDays(T, -1)) continue;
    const nm = FN[Math.floor(rnd() * FN.length)] + ' ' + LN[Math.floor(rnd() * LN.length)];
    await bk([x], ci, n, 1 + Math.floor(rnd() * x.capacity), nm, '08' + String(Math.floor(10000000 + rnd() * 89999999)), 'checked_out', true, rnd() < 0.3 ? { email: 'guest' + Math.floor(rnd() * 900 + 100) + '@mail.com' } : {});
  }
  await prisma.user.create({ data: { email: 'staff@baanrimnam.com', passwordHash: demoHash, role: 'operator', tenantId: a.id, name: 'เมย์ (หน้าเคาน์เตอร์)', perms: ROLE_PRESETS.counter.perms } });
  await prisma.user.create({ data: { email: 'house@baanrimnam.com', passwordHash: demoHash, role: 'operator', tenantId: a.id, name: 'ป้าแดง (แม่บ้าน)', perms: ROLE_PRESETS.view.perms } });
  await prisma.block.createMany({ data: [8, 9].map((i) => ({ tenantId: a.id, typeId: r3.id, date: addDays(T, i) })) });

  // ---------- ที่พักอื่น ๆ (สถานะต่าง ๆ สำหรับทดสอบ Super Admin) ----------
  const p = await addTenant({ name: 'ภูผาวิว โฮมสเตย์', slug: 'phuphaview', type: 'โฮมสเตย์', createdAt: addDays(T, -27), expiresAt: addDays(T, 3) }, 'คุณปราณี'); await sampleSetup(p);
  await addTenant({ name: 'นาข้าว รีสอร์ท', slug: 'naakhao', type: 'รีสอร์ท', createdAt: addDays(T, -2), expiresAt: addDays(T, 28) }, 'คุณสุดา');
  const sm = await addTenant({ name: 'สมุยซันเซ็ต วิลล่า', slug: 'samuisunset', type: 'วิลล่า', createdAt: addDays(T, -40), expiresAt: addDays(T, -10) }, 'คุณอรุณ'); await sampleSetup(sm);
  await prisma.subscriptionPayment.create({ data: { tenantId: sm.id, planId: 'm6', amount: 2990, slip: fakeSlip(2990, 'อรุณ ทองดี', PLATFORM), status: 'pending', createdAt: T } });
  const k = await addTenant({ name: 'กระบี่ บีชเฮาส์', slug: 'krabibeach', type: 'โรงแรม', createdAt: addDays(T, -31), expiresAt: addDays(T, -1) }, 'คุณกมล'); await sampleSetup(k);
  await prisma.subscriptionPayment.create({ data: { tenantId: k.id, planId: 'm1', amount: 590, slip: fakeSlip(590, 'กมล รักษ์ดี', PLATFORM), status: 'pending', createdAt: T } });
  const c = await addTenant({ name: 'ซิตี้ลอฟท์ โฮเทล', slug: 'cityloft', type: 'โรงแรม', plan: 'm1', createdAt: addDays(T, -78), expiresAt: addDays(T, 12) }, 'คุณวิทย์'); await sampleSetup(c);
  await prisma.subscriptionPayment.createMany({ data: [-48, -18].map((d) => ({ tenantId: c.id, planId: 'm1', amount: 590, slip: fakeSlip(590, 'วิทย์ มั่นคง', PLATFORM), status: 'approved', createdAt: addDays(T, d), decidedAt: addDays(T, d) })) });
  const ck = await addTenant({ name: 'เชียงคาน ริเวอร์ไซด์', slug: 'chiangkhan', type: 'โรงแรม', plan: 'y1', createdAt: addDays(T, -154), expiresAt: addDays(T, 241) }, 'คุณเพ็ญ'); await sampleSetup(ck);
  await prisma.subscriptionPayment.create({ data: { tenantId: ck.id, planId: 'y1', amount: 4990, slip: fakeSlip(4990, 'เพ็ญ ศรีเมือง', PLATFORM), status: 'approved', createdAt: addDays(T, -124), decidedAt: addDays(T, -124) } });
  const dl = await addTenant({ name: 'ดอยหลวง แคมป์', slug: 'doiluang', type: 'ห้องพักรายวัน', createdAt: addDays(T, -35), expiresAt: addDays(T, -5) }, 'คุณชาตรี'); await sampleSetup(dl);
  const tl = await addTenant({ name: 'ทองหล่อ เรสซิเดนซ์', slug: 'thonglor', type: 'ห้องพักรายวัน', plan: 'm1', enabled: false, createdAt: addDays(T, -120), expiresAt: addDays(T, 20), log: [{ at: addDays(T, -2), text: 'แอดมินระงับบัญชี' }] }, 'คุณนที'); await sampleSetup(tl);

  const counts = { tenants: await prisma.tenant.count(), users: await prisma.user.count(), bookings: await prisma.booking.count() };
  console.log('[seed] done', counts);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
