// ทางเข้าสำหรับ Vercel (serverless function)
// Vercel ส่งทุกคำขอมาที่ไฟล์นี้ (ดู backend/vercel.json) แล้วให้ Express จัดการตาม path เดิม /api/...
// ตอนพัฒนาบนเครื่องยังใช้ src/server.js ตามปกติ
import { createApp } from '../src/app.js';

const app = createApp();
export default app;
