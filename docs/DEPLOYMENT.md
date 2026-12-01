# นำขึ้นออนไลน์

แนะนำชุดที่มีแพ็กเกจฟรีสำหรับเริ่มต้น (เปลี่ยนผู้ให้บริการได้ เพราะ FN/BN แยกกัน):

| ส่วน | ผู้ให้บริการ (ตัวอย่าง) |
|---|---|
| ฐานข้อมูล PostgreSQL | [Neon](https://neon.tech) หรือ [Supabase](https://supabase.com) |
| Backend API | [Render](https://render.com) Web Service |
| Frontend | [Vercel](https://vercel.com) หรือ Render Static Site |

ทำ 2 ชุด: **Staging** (จาก branch `develop`) และ **Production** (จาก branch `main`) แต่ละชุดใช้ฐานข้อมูลแยกกัน

## 1) ฐานข้อมูล

สร้างฐานข้อมูล PostgreSQL แล้วคัดลอก connection string (`postgresql://...?sslmode=require`)

## 2) Backend (Render → New → Web Service → เลือก repo จาก GitHub)

| ช่อง | ค่า |
|---|---|
| Root Directory | `backend` |
| Build Command | `npm install && npm run db:push` |
| Start Command | `npm start` |
| Branch | `main` (production) / `develop` (staging) |

Environment variables:

| ตัวแปร | ค่า |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | connection string จากข้อ 1 (ระบบสลับ provider เป็น postgresql ให้อัตโนมัติ) |
| `JWT_SECRET` | ค่าสุ่มยาว ๆ (ห้ามใช้ค่าตัวอย่าง — เซิร์ฟเวอร์จะไม่ยอมเริ่ม) |
| `CORS_ORIGIN` | URL ของ frontend เช่น `https://hotelhub.vercel.app` |
| `SHOW_DEMO_ACCOUNTS` | `false` |

ครั้งแรกถ้าต้องการข้อมูลตัวอย่างบน **staging**: รัน `npm run db:seed` จาก Render Shell (ห้ามรันบน production — จะล้างข้อมูลทั้งหมด)

สร้าง Super Admin บน production (รันครั้งเดียวจาก Render Shell — สร้างแพ็กเกจเริ่มต้นให้ด้วย):

```
node scripts/create-admin.js you@yourdomain.com รหัสผ่านที่ปลอดภัย
```

## 3) Frontend (Vercel → Add New Project → เลือก repo)

| ช่อง | ค่า |
|---|---|
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Environment variable | `VITE_API_URL` = URL ของ backend เช่น `https://hotelhub-api.onrender.com` |

เพราะเป็น SPA ต้องให้ทุก path ส่งกลับ `index.html` — ไฟล์ [`frontend/vercel.json`](../frontend/vercel.json) ตั้งไว้แล้ว

## 4) โดเมนของตัวเอง

ตั้ง DNS ของโดเมนให้ชี้ไปที่ Vercel (เว็บ) และ Render (API เช่น `api.โดเมน`) แล้วอัปเดต `CORS_ORIGIN` และ `VITE_API_URL`

## ก่อนเปิดใช้งานจริง (checklist)

- [ ] `JWT_SECRET` เป็นค่าสุ่มใหม่ และ `SHOW_DEMO_ACCOUNTS=false`
- [ ] ย้ายรูปสลิป/รูปห้องจากฐานข้อมูลไปเก็บที่ object storage (ดู ROADMAP)
- [ ] ต่อระบบส่งอีเมล/LINE จริง (`backend/src/services/notify.js`)
- [ ] ตั้ง backup ฐานข้อมูลอัตโนมัติ
- [ ] ทดสอบบน staging ครบทุก flow ก่อน merge เข้า `main`
