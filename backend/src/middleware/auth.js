// ยืนยันตัวตนด้วย JWT (Authorization: Bearer <token>) และตรวจสิทธิ์
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { can } from '../lib/constants.js';
import { HttpError, forbidden } from '../lib/http.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export async function authenticate(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบ');
    let payload;
    try { payload = jwt.verify(token, config.jwtSecret); } catch { throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'); }
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.active === false) throw new HttpError(401, 'บัญชีนี้ใช้งานไม่ได้');
    req.user = user;
    next();
  } catch (e) { next(e); }
}

export const requireRole = (...roles) => (req, _res, next) => (roles.includes(req.user.role) ? next() : next(forbidden()));

export const requirePerm = (perm) => (req, _res, next) => (can(req.user, perm) ? next() : next(forbidden()));

// สำหรับ owner/operator: โหลดที่พักของผู้ใช้ไว้ใน req.tenant
export async function loadTenant(req, _res, next) {
  try {
    if (!req.user.tenantId) throw forbidden();
    req.tenant = await prisma.tenant.findUnique({ where: { id: req.user.tenantId } });
    if (!req.tenant) throw forbidden();
    next();
  } catch (e) { next(e); }
}

export function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, tenantId: u.tenantId, perms: u.perms || {}, active: u.active };
}
