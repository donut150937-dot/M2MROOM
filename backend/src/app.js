// Express app: รวม middleware และเส้นทาง API ทั้งหมดไว้ใต้ /api
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { HttpError } from './lib/http.js';
import { langOf, trMessage } from './lib/i18n.js';
import { prisma } from './db.js';
import { sweep, sweepOnRequest } from './services/sweep.js';
import { syncOta } from './services/ota.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import ownerRoutes from './routes/owner.routes.js';
import adminRoutes from './routes/admin.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '4mb' })); // สลิป/รูปส่งเป็น data URL (Vercel จำกัดคำขอไม่เกิน 4.5 MB)

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  // Vercel Cron เรียกพร้อม header Authorization: Bearer <CRON_SECRET>
  app.get('/api/cron/sweep', async (req, res, next) => {
    try {
      if (!config.cronSecret || req.headers.authorization !== `Bearer ${config.cronSecret}`) throw new HttpError(401, 'unauthorized');
      const cancelled = await sweep(prisma);
      await syncOta(prisma, {}, { limit: 150 }); // ปฏิทิน OTA ที่เก่าสุดก่อน
      res.json({ cancelled });
    } catch (e) { next(e); }
  });
  // ลิงก์ปฏิทินแบบสั้นสำหรับ OTA = /api/public/ical/:file
  app.get('/ical/:file', (req, _res, next) => { req.url = '/api/public' + req.url; next(); });
  app.use('/api', sweepOnRequest(prisma));

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/owner', ownerRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'ไม่พบ API นี้')));

  // error handler กลาง: ตอบเป็น { error }
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const L = (m) => trMessage(langOf(req), m); // ข้อความตามภาษาที่ลูกค้าเลือก (หลังบ้าน = ไทย)
    if (err.type === 'entity.too.large') return res.status(413).json({ error: L('ไฟล์ใหญ่เกินไป') });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: L(status >= 500 && config.isProd ? 'เกิดข้อผิดพลาดในระบบ' : err.message), ...(err.extra || {}) });
  });
  return app;
}
