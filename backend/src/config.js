import 'dotenv/config';

// ใช้เวลาไทยในการคำนวณ "วันนี้" (วันเช็คอิน/หมดอายุ)
// บังคับตั้งเสมอ เพราะ Vercel ตั้ง TZ=UTC ไว้และห้ามแก้ (ชื่อสงวน) · เปลี่ยนเขตเวลาได้ด้วย APP_TZ
process.env.TZ = process.env.APP_TZ || 'Asia/Bangkok';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('JWT_SECRET must be set to a strong random value in production');
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  showDemoAccounts: process.env.SHOW_DEMO_ACCOUNTS === 'true',
  cronSecret: process.env.CRON_SECRET || '',
  platform: process.env.PLATFORM_NAME || 'HotelHub',
  domain: process.env.PLATFORM_DOMAIN || 'hotelhub.app',
};
