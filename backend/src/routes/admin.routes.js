// /api/admin — Super Admin (ผู้ดูแลแพลตฟอร์ม)
import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { PERMS, isFull } from '../lib/constants.js';
import { ah, bad, notFound, str, int } from '../lib/http.js';
import { today, addDays, diffDays, th } from '../lib/dates.js';
import { authenticate, requireRole, signToken, publicUser } from '../middleware/auth.js';
import { subStatus, stLabel, daysLeft, approvePayment, rejectPayment, pushLog, pushInbox } from '../services/subscription.js';
import { pricingOf, parsePricing, planInfo } from '../services/pricing.js';
import { settingsOf } from '../lib/defaults.js';
import { mergeLineSettings, maskLine, testWith, lineCallbackUrl } from '../services/lineSettings.js';

const r = Router();
r.use(authenticate, requireRole('super'));

async function tenantRows() {
  const [tenants, pending, counts] = await Promise.all([
    prisma.tenant.findMany({ orderBy: { createdAt: 'desc' }, include: { users: { where: { role: 'owner' }, select: { email: true } } } }),
    prisma.subscriptionPayment.findMany({ where: { status: 'pending' }, select: { tenantId: true } }),
    prisma.booking.groupBy({ by: ['tenantId'], _count: { _all: true } }),
  ]);
  const pend = new Set(pending.map((p) => p.tenantId));
  const cnt = Object.fromEntries(counts.map((c) => [c.tenantId, c._count._all]));
  return tenants.map((t) => {
    const st = subStatus(t, pend.has(t.id));
    return {
      id: t.id, slug: t.slug, name: t.name, type: t.type, contact: t.contact, phone: t.phone, email: t.users[0]?.email || t.email,
      plan: t.plan, enabled: t.enabled, createdAt: t.createdAt, expiresAt: t.expiresAt, daysLeft: daysLeft(t),
      status: st, statusLabel: stLabel(t, st), bookings: cnt[t.id] || 0,
    };
  });
}

r.get('/dashboard', ah(async (_req, res) => {
  const rows = await tenantRows(), m = today().slice(0, 7);
  const approved = await prisma.subscriptionPayment.findMany({ where: { status: 'approved' } });
  const by = (k) => rows.filter((t) => t.status === k).length;
  res.json({
    total: rows.length, byStatus: { trial: by('trial'), ending: by('ending'), pending: by('pending'), active: by('active'), expired: by('expired'), off: by('off') },
    revenueMonth: approved.filter((p) => (p.decidedAt || p.createdAt).slice(0, 7) === m).reduce((a, p) => a + p.amount, 0),
    revenueAll: approved.reduce((a, p) => a + p.amount, 0),
    newThisWeek: rows.filter((t) => diffDays(t.createdAt, today()) <= 7).length,
    expiringSoon: rows.filter((t) => t.enabled && t.daysLeft >= 0 && t.daysLeft <= 7 && t.status !== 'pending').sort((a, b) => a.daysLeft - b.daysLeft),
    pendingSlips: await prisma.subscriptionPayment.count({ where: { status: 'pending' } }),
  });
}));

r.get('/tenants', ah(async (req, res) => {
  const q = str(req.query.q, 80).toLowerCase(), f = str(req.query.status, 20);
  let rows = await tenantRows();
  if (q) rows = rows.filter((t) => (t.name + t.slug + t.email + t.contact + t.phone).toLowerCase().includes(q));
  if (f && f !== 'all') rows = rows.filter((t) => t.status === f);
  res.json(rows);
}));

r.get('/tenants/:id', ah(async (req, res) => {
  const t = await prisma.tenant.findUnique({ where: { id: req.params.id }, include: { users: true, payments: { orderBy: { createdAt: 'desc' }, select: { id: true, planId: true, amount: true, vat: true, status: true, reason: true, createdAt: true, decidedAt: true } } } });
  if (!t) throw notFound();
  const [rooms, bookings] = await Promise.all([prisma.room.count({ where: { tenantId: t.id } }), prisma.booking.count({ where: { tenantId: t.id } })]);
  const st = subStatus(t, t.payments.some((p) => p.status === 'pending'));
  res.json({
    id: t.id, slug: t.slug, name: t.name, type: t.type, contact: t.contact, phone: t.phone, email: t.email, notes: t.notes,
    plan: t.plan, enabled: t.enabled, createdAt: t.createdAt, expiresAt: t.expiresAt, daysLeft: daysLeft(t), status: st, statusLabel: stLabel(t, st),
    log: t.log, payments: t.payments, users: t.users.map(publicUser), rooms, bookings,
  });
}));

r.patch('/tenants/:id', ah(async (req, res) => {
  const t = await prisma.tenant.findUnique({ where: { id: req.params.id } });
  if (!t) throw notFound();
  const data = {};
  if (typeof req.body?.enabled === 'boolean' && req.body.enabled !== t.enabled) {
    data.enabled = req.body.enabled;
    data.log = pushLog(t, req.body.enabled ? 'แอดมินเปิดใช้งานบัญชี' : 'แอดมินระงับบัญชี');
  }
  if (req.body?.notes !== undefined) data.notes = str(req.body.notes, 2000);
  await prisma.tenant.update({ where: { id: t.id }, data });
  res.json({ message: data.enabled === undefined ? 'บันทึกแล้ว' : data.enabled ? 'เปิดใช้งานบัญชีแล้ว' : 'ระงับบัญชีแล้ว' });
}));

// เพิ่ม/ลดวันใช้งาน
r.post('/tenants/:id/days', ah(async (req, res) => {
  const t = await prisma.tenant.findUnique({ where: { id: req.params.id } });
  if (!t) throw notFound();
  const n = int(req.body?.days);
  if (!n || Math.abs(n) > 3650) throw bad('จำนวนวันไม่ถูกต้อง');
  const base = n > 0 && daysLeft(t) < 0 ? today() : t.expiresAt;
  const expiresAt = addDays(base, n), reason = str(req.body?.reason, 200) || 'ปรับโดยแอดมิน';
  await prisma.tenant.update({
    where: { id: t.id },
    data: {
      expiresAt,
      log: pushLog(t, `${n > 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(n)} วัน (${reason}) · หมดอายุ ${th(expiresAt)}`),
      inbox: n > 0 ? pushInbox(t, `ทีมงานเพิ่มวันใช้งาน ${n} วัน ใช้งานได้ถึง ${th(expiresAt)}`) : t.inbox,
    },
  });
  res.json({ message: `ปรับวันใช้งานแล้ว · หมดอายุ ${th(expiresAt)}` });
}));

// ---------- ตั้งค่า LINE แทนที่พัก (Messaging API + LINE Login) ----------
async function getTenant(id) {
  const t = await prisma.tenant.findUnique({ where: { id } });
  if (!t) throw notFound();
  return t;
}
r.get('/tenants/:id/line', ah(async (req, res) => {
  const t = await getTenant(req.params.id);
  res.json({ notify: maskLine(settingsOf(t).notify), callbackUrl: lineCallbackUrl(), slug: t.slug });
}));

r.put('/tenants/:id/line', ah(async (req, res) => {
  const t = await getTenant(req.params.id), s = settingsOf(t);
  const line = await mergeLineSettings(s.notify, req.body || {});
  await prisma.tenant.update({
    where: { id: t.id },
    data: {
      settings: { ...s, notify: { ...s.notify, ...line } },
      log: pushLog(t, `Super Admin ตั้งค่า LINE (${line.line ? 'เปิด' : 'ปิด'}${line.lineOA ? ' · ' + line.lineOA : ''})`),
    },
  });
  res.json({ message: 'บันทึกการตั้งค่า LINE ของ ' + t.name + ' แล้ว', notify: maskLine({ ...s.notify, ...line }) });
}));

r.post('/tenants/:id/line/test', ah(async (req, res) => {
  const t = await getTenant(req.params.id);
  res.json(await testWith(settingsOf(t).notify, req.body));
}));

// เข้าใช้งานในนามเจ้าของที่พัก (ช่วยตั้งค่า/แก้ปัญหา)
r.post('/tenants/:id/impersonate', ah(async (req, res) => {
  const owner = await prisma.user.findFirst({ where: { tenantId: req.params.id, role: 'owner' } });
  if (!owner) throw notFound('ไม่พบเจ้าของที่พัก');
  res.json({ token: signToken(owner), user: publicUser(owner) });
}));

// ---------- ผู้ใช้ทั้งหมด (Admin + Operator ของทุกที่พัก) ----------
r.get('/users', ah(async (req, res) => {
  const q = str(req.query.q, 80).toLowerCase(), role = ['owner', 'operator'].includes(req.query.role) ? req.query.role : 'all';
  const [users, rows] = await Promise.all([
    prisma.user.findMany({ where: { role: role === 'all' ? { in: ['owner', 'operator'] } : role }, orderBy: { createdAt: 'asc' } }),
    tenantRows(),
  ]);
  const tById = Object.fromEntries(rows.map((t) => [t.id, t]));
  const list = users.map((u) => {
    const t = tById[u.tenantId];
    return { ...publicUser(u), active: u.active, createdAt: u.createdAt, permCount: Object.values(u.perms || {}).filter(Boolean).length, full: isFull(u), tenant: t ? { id: t.id, name: t.name, slug: t.slug, status: t.status, statusLabel: t.statusLabel } : null };
  }).filter((u) => !q || (u.name + u.email + (u.tenant?.name || '')).toLowerCase().includes(q))
    .sort((a, b) => (a.tenant?.name || '').localeCompare(b.tenant?.name || '') || (a.role === 'owner' ? -1 : 1));
  const counts = await prisma.user.groupBy({ by: ['role'], _count: { _all: true }, where: { role: { in: ['owner', 'operator'] } } });
  res.json({ items: list, counts: Object.fromEntries(counts.map((c) => [c.role, c._count._all])), perms: PERMS.length });
}));

async function getUser(id) {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || u.role === 'super') throw notFound('ไม่พบผู้ใช้');
  return u;
}
r.post('/users/:id/impersonate', ah(async (req, res) => {
  const u = await getUser(req.params.id);
  if (u.active === false) throw bad('ผู้ใช้นี้ถูกปิดใช้งาน');
  res.json({ token: signToken(u), user: publicUser(u) });
}));
r.patch('/users/:id', ah(async (req, res) => {
  const u = await getUser(req.params.id);
  if (typeof req.body?.active !== 'boolean') throw bad('ข้อมูลไม่ถูกต้อง');
  if (u.role === 'owner' && !req.body.active) throw bad('ปิดใช้งาน Admin ของที่พักไม่ได้ — ใช้ "ระงับบัญชี" ที่หน้าที่พักแทน');
  await prisma.user.update({ where: { id: u.id }, data: { active: req.body.active } });
  res.json({ message: `${req.body.active ? 'เปิด' : 'ปิด'}ใช้งาน ${u.name || u.email} แล้ว` });
}));
// รหัสผ่านสุ่ม 10 ตัว (ไม่มีตัวที่สับสน เช่น 0/O, 1/l)
function randomPassword() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(10), (x) => abc[x % abc.length]).join('');
}
// รีเซ็ตรหัสผ่าน: สร้างรหัสใหม่แบบสุ่ม แสดงให้ Super Admin ครั้งเดียว เพื่อแจ้งผู้ใช้
r.post('/users/:id/reset-password', ah(async (req, res) => {
  const u = await getUser(req.params.id);
  const pw = randomPassword();
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(pw, 10) } });
  res.json({ message: 'รีเซ็ตรหัสผ่านแล้ว', password: pw, email: u.email });
}));

// ---------- Super Admin (ผู้ดูแลแพลตฟอร์ม) ----------
// เพิ่ม/ปิด/ลบได้ แต่ห้ามปิดหรือลบตัวเอง และต้องเหลือ Super Admin ที่ใช้งานได้อย่างน้อย 1 คนเสมอ
const superOut = (u, me) => ({ id: u.id, email: u.email, name: u.name, active: u.active !== false, createdAt: u.createdAt, me: u.id === me });
async function getSuper(req) {
  const u = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!u || u.role !== 'super') throw notFound('ไม่พบ Super Admin');
  if (u.id === req.user.id) throw bad('จัดการบัญชีของตัวเองที่นี่ไม่ได้ — ใช้ "เปลี่ยนรหัสผ่านของฉัน"');
  return u;
}
r.get('/supers', ah(async (req, res) => {
  const list = await prisma.user.findMany({ where: { role: 'super' }, orderBy: { createdAt: 'asc' } });
  res.json({ items: list.map((u) => superOut(u, req.user.id)) });
}));
r.post('/supers', ah(async (req, res) => {
  const email = str(req.body?.email, 120).toLowerCase(), name = str(req.body?.name, 80) || 'ผู้ดูแลแพลตฟอร์ม';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('อีเมลไม่ถูกต้อง');
  if (await prisma.user.findUnique({ where: { email } })) throw bad('อีเมลนี้มีผู้ใช้แล้ว');
  const given = String(req.body?.password || '');
  if (given && given.length < 8) throw bad('รหัสผ่านอย่างน้อย 8 ตัว');
  const pw = given || randomPassword();
  const u = await prisma.user.create({ data: { email, name, role: 'super', passwordHash: await bcrypt.hash(pw, 10) } });
  res.status(201).json({ message: 'เพิ่ม Super Admin แล้ว', item: superOut(u, req.user.id), ...(given ? {} : { password: pw, email }) });
}));
r.patch('/supers/:id', ah(async (req, res) => {
  const u = await getSuper(req);
  if (typeof req.body?.active !== 'boolean') throw bad('ข้อมูลไม่ถูกต้อง');
  await prisma.user.update({ where: { id: u.id }, data: { active: req.body.active } });
  res.json({ message: `${req.body.active ? 'เปิด' : 'ปิด'}ใช้งาน ${u.email} แล้ว` });
}));
r.post('/supers/:id/reset-password', ah(async (req, res) => {
  const u = await getSuper(req);
  const pw = randomPassword();
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(pw, 10) } });
  res.json({ message: 'รีเซ็ตรหัสผ่านแล้ว', password: pw, email: u.email });
}));
r.delete('/supers/:id', ah(async (req, res) => {
  const u = await getSuper(req);
  await prisma.user.delete({ where: { id: u.id } }); // ตัวเองยังอยู่เสมอ จึงเหลืออย่างน้อย 1 คน
  res.json({ message: `ลบ ${u.email} แล้ว` });
}));

// ---------- รายได้ของแพลตฟอร์ม (ค่าแพ็กเกจที่อนุมัติแล้ว) ----------
r.get('/revenue', ah(async (req, res) => {
  const d = today(), view = ['day', 'month', 'all'].includes(req.query.view) ? req.query.view : 'month';
  const m = /^\d{4}-\d{2}$/.test(req.query.m || '') ? req.query.m : d.slice(0, 7);
  const y = /^\d{4}$/.test(req.query.y || '') ? req.query.y : d.slice(0, 4);
  const [pays, plans] = await Promise.all([
    prisma.subscriptionPayment.findMany({ where: { status: 'approved' }, include: { tenant: { select: { id: true, name: true, slug: true } } } }),
    prisma.plan.findMany({ orderBy: { sort: 'asc' } }),
  ]);
  // แพ็กเกจแบบเดิม + แบบไซซ์ที่เคยมีการชำระ
  const names = [...plans.map((p) => ({ id: p.id, name: p.name + ' (แบบเดิม)' })), ...[...new Set(pays.map((p) => p.planId))].sort().map(planInfo).filter(Boolean)];
  const at = (p) => p.decidedAt || p.createdAt;
  const inView = (p) => (view === 'day' ? at(p).slice(0, 7) === m : view === 'month' ? at(p).slice(0, 4) === y : true);
  const list = pays.filter(inView).sort((a, b) => at(b).localeCompare(at(a)))
    .map((p) => ({ id: p.id, at: at(p), createdAt: p.createdAt, planId: p.planId, amount: p.amount, vat: p.vat, tenant: p.tenant }));
  // ตารางสรุป: รายวันในเดือน / รายเดือนในปี / รายปี (ทั้งหมด)
  const keys = [];
  if (view === 'day') { for (let k = m + '-01'; k.slice(0, 7) === m; k = addDays(k, 1)) keys.push(k); }
  else if (view === 'month') { for (let i = 1; i <= 12; i++) keys.push(y + '-' + String(i).padStart(2, '0')); }
  else { const ys = [...new Set(pays.map((p) => at(p).slice(0, 4)))].sort(); keys.push(...(ys.length ? ys : [y])); }
  const len = view === 'day' ? 10 : view === 'month' ? 7 : 4;
  const rows = keys.map((k) => { const ps = list.filter((p) => p.at.slice(0, len) === k); return { key: k, count: ps.length, amount: ps.reduce((a, p) => a + p.amount, 0) }; });
  res.json({
    view, month: m, year: y, today: d, rows, items: list,
    // ยอดรายได้ทุกช่องเป็นยอดก่อน VAT · vat = VAT ที่เก็บได้ในช่วงที่เลือก
    vat: Math.round(list.reduce((a, p) => a + p.vat, 0) * 100) / 100,
    total: list.reduce((a, p) => a + p.amount, 0), totalAll: pays.reduce((a, p) => a + p.amount, 0),
    thisMonth: pays.filter((p) => at(p).slice(0, 7) === d.slice(0, 7)).reduce((a, p) => a + p.amount, 0),
    byPlan: names.map((pl) => { const ps = list.filter((p) => p.planId === pl.id); return { id: pl.id, name: pl.name, count: ps.length, amount: ps.reduce((a, p) => a + p.amount, 0) }; }).filter((x) => x.count),
    plans: names.map((p) => ({ id: p.id, name: p.name })),
  });
}));

// ---------- ตรวจสลิปค่าแพ็กเกจ ----------
r.get('/payments', ah(async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const list = await prisma.subscriptionPayment.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, take: 200, include: { tenant: { select: { name: true, slug: true, plan: true, expiresAt: true } } } });
  res.json(list);
}));

async function getPayment(id) {
  const p = await prisma.subscriptionPayment.findUnique({ where: { id } });
  if (!p) throw notFound();
  if (p.status !== 'pending') throw bad('สลิปนี้ถูกตรวจไปแล้ว');
  return p;
}
r.post('/payments/:id/approve', ah(async (req, res) => { await approvePayment(prisma, await getPayment(req.params.id)); res.json({ message: 'อนุมัติแล้ว · ต่ออายุให้ที่พักแล้ว' }); }));
r.post('/payments/:id/reject', ah(async (req, res) => { await rejectPayment(prisma, await getPayment(req.params.id), str(req.body?.reason, 200)); res.json({ message: 'ปฏิเสธสลิปแล้ว · แจ้งที่พักแล้ว' }); }));

// ---------- แพ็กเกจ / ตั้งค่าแพลตฟอร์ม ----------
r.get('/plans', ah(async (_req, res) => {
  const cfg = await prisma.platformConfig.findUnique({ where: { id: 1 } });
  res.json({ pricing: pricingOf(cfg), trialDays: cfg?.trialDays || 30, platformPay: cfg?.platformPay || {} });
}));

r.put('/plans', ah(async (req, res) => {
  const pricing = parsePricing(req.body?.pricing);
  const trialDays = Math.min(365, Math.max(1, int(req.body?.trialDays, 30)));
  const pay = req.body?.platformPay || {};
  const data = { pricing, trialDays, platformPay: { bank: str(pay.bank, 60), accNo: str(pay.accNo, 40), accName: str(pay.accName, 120), promptpay: str(pay.promptpay, 20), note: str(pay.note, 300) } };
  await prisma.platformConfig.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  res.json({ message: 'บันทึกแพ็กเกจและบัญชีรับเงินแล้ว' });
}));

export default r;
