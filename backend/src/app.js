// Express app: รวม middleware และเส้นทาง API ทั้งหมดไว้ใต้ /api
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { HttpError } from './lib/http.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import ownerRoutes from './routes/owner.routes.js';
import adminRoutes from './routes/admin.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '6mb' })); // สลิป/รูปส่งเป็น data URL

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/owner', ownerRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'ไม่พบ API นี้')));

  // error handler กลาง: ตอบเป็น { error }
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'ไฟล์ใหญ่เกินไป' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && config.isProd ? 'เกิดข้อผิดพลาดในระบบ' : err.message, ...(err.extra || {}) });
  });
  return app;
}
