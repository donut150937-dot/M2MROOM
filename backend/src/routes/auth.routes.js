// /api/auth — สมัคร เข้าสู่ระบบ และข้อมูลผู้ใช้ปัจจุบัน
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { ah, bad, str, HttpError } from '../lib/http.js';
import { today, addDays, th } from '../lib/dates.js';
import { defaultSettings } from '../lib/defaults.js';
import { ROOM_TYPES_OF_PROPERTY } from '../lib/constants.js';
import { authenticate, signToken, publicUser } from '../middleware/auth.js';
import { tenantStatus } from '../services/subscription.js';

const r = Router();

r.post('/signup', ah(async (req, res) => {
  const d = req.body || {};
  const slug = str(d.slug, 30).toLowerCase();
  const email = str(d.email, 120).toLowerCase();
  const name = str(d.name, 120), contact = str(d.contact, 120), phone = str(d.phone, 30);
  if (!name || !contact || !phone || !email) throw bad('กรอกข้อมูลให้ครบ');
  if (!/^[a-z0-9-]{3,30}$/.test(slug)) throw bad('ลิงก์เว็บจองใช้ได้เฉพาะ a-z, 0-9 และ - (3–30 ตัว)');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw bad('รูปแบบอีเมลไม่ถูกต้อง');
  if (String(d.password || '').length < 8) throw bad('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
  if (!d.accept) throw bad('กรุณายอมรับเงื่อนไขการใช้งาน');
  if (await prisma.tenant.findUnique({ where: { slug } })) throw bad('ลิงก์นี้ถูกใช้แล้ว');
  if (await prisma.user.findUnique({ where: { email } })) throw bad('อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบ');

  const cfg = await prisma.platformConfig.findUnique({ where: { id: 1 } });
  const trialDays = cfg?.trialDays || 30;
  const expiresAt = addDays(today(), trialDays);
  const tenant = await prisma.tenant.create({
    data: {
      slug, name, contact, phone, email,
      type: ROOM_TYPES_OF_PROPERTY.includes(d.type) ? d.type : 'โรงแรม',
      createdAt: today(), expiresAt,
      settings: { ...defaultSettings(), phone, lateUntil: '03:00' }, // ที่พักใหม่: รับจองข้ามคืนถึงตี 3
      log: [{ at: today(), text: `สมัครใช้งาน · เริ่มทดลองฟรี ${trialDays} วัน` }],
      inbox: [{ at: today(), text: `ยินดีต้อนรับสู่ ${config.platform}! ทดลองใช้ฟรีถึง ${th(expiresAt)}` }],
    },
  });
  const user = await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(String(d.password), 10), role: 'owner', tenantId: tenant.id, name: contact },
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user), trialDays });
}));

r.post('/login', ah(async (req, res) => {
  const email = str(req.body?.email, 120).toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = user && (await bcrypt.compare(String(req.body?.password || ''), user.passwordHash));
  if (!ok) throw new HttpError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  if (user.active === false) throw new HttpError(403, 'บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อ Admin ของที่พัก');
  res.json({ token: signToken(user), user: publicUser(user) });
}));

r.get('/me', authenticate, ah(async (req, res) => {
  const out = { user: publicUser(req.user) };
  if (req.user.tenantId) {
    const t = await prisma.tenant.findUnique({ where: { id: req.user.tenantId } });
    out.tenant = { id: t.id, slug: t.slug, name: t.name, plan: t.plan, expiresAt: t.expiresAt, ...(await tenantStatus(prisma, t)) };
  }
  res.json(out);
}));

// เปลี่ยนรหัสผ่านของตัวเอง (ทุกบทบาท) — ต้องยืนยันรหัสเดิม
r.post('/password', authenticate, ah(async (req, res) => {
  const cur = String(req.body?.current || ''), next = String(req.body?.next || '');
  if (!(await bcrypt.compare(cur, req.user.passwordHash))) throw bad('รหัสผ่านเดิมไม่ถูกต้อง');
  if (next.length < 8) throw bad('รหัสผ่านใหม่อย่างน้อย 8 ตัว');
  if (next === cur) throw bad('รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม');
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  res.json({ message: 'เปลี่ยนรหัสผ่านแล้ว' });
}));

// บัญชีทดลองสำหรับหน้าเข้าสู่ระบบ (เปิดเฉพาะเมื่อ SHOW_DEMO_ACCOUNTS=true)
r.get('/demo-accounts', ah(async (_req, res) => {
  if (!config.showDemoAccounts) return res.json([]);
  // แสดงเฉพาะบัญชีที่ยังใช้รหัสผ่านตัวอย่างอยู่จริง — ผู้ใช้จริงที่ตั้งรหัสเองจะไม่ถูกแสดงเด็ดขาด
  const users = await prisma.user.findMany({ include: { tenant: true }, orderBy: { createdAt: 'asc' }, take: 20 });
  const out = [];
  for (const u of users) {
    if (u.active === false) continue;
    const password = u.role === 'super' ? 'admin1234' : 'demo1234';
    if (!(await bcrypt.compare(password, u.passwordHash))) continue;
    out.push({ email: u.email, password, label: u.role === 'super' ? 'Super Admin (ผู้ดูแลแพลตฟอร์ม)' : `${u.tenant?.name} · ${u.role === 'owner' ? 'Admin' : 'Operator: ' + u.name}` });
  }
  res.json(out);
}));

export default r;
