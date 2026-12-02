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
  // URL ของหน้าเว็บ (frontend) ใช้สร้างลิงก์ในอีเมล/LINE — ถ้าไม่ตั้ง ใช้ค่าแรกของ CORS_ORIGIN
  appUrl: (process.env.APP_URL || (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, ''),
  // URL ของ API เอง (ใช้เป็น redirect ของ LINE Login) — Vercel ตั้ง VERCEL_PROJECT_PRODUCTION_URL ให้อัตโนมัติ
  apiUrl: (process.env.API_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : `http://localhost:${Number(process.env.PORT) || 4000}`)).replace(/\/$/, ''),
  resendKey: process.env.RESEND_API_KEY || '',
  emailFrom: process.env.EMAIL_FROM || '',
  // ส่งอีเมลผ่าน SMTP (เช่น Gmail + App Password) — ถ้าตั้งไว้ จะใช้แทน Resend
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER || '',
    pass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''), // App Password ของ Google แสดงเป็น 4 กลุ่ม เว้นวรรคได้
  },
  platform: process.env.PLATFORM_NAME || 'HotelHub',
  domain: process.env.PLATFORM_DOMAIN || 'hotelhub.app',
};
