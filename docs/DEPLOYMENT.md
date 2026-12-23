# นำขึ้นออนไลน์ (Supabase + Vercel)

| ส่วน | ใช้อะไร | หมายเหตุ |
|---|---|---|
| ฐานข้อมูล PostgreSQL | [Supabase](https://supabase.com) | ภายหลังใช้ Supabase Storage เก็บรูปสลิป/รูปห้องได้ |
| Backend (API) | [Vercel](https://vercel.com) โปรเจค `backend` | รันแบบ serverless ผ่าน [`backend/api/index.js`](../backend/api/index.js) |
| Frontend (เว็บ) | Vercel โปรเจค `frontend` | React build เป็นไฟล์ static |

ทั้ง 2 โปรเจคบน Vercel ผูกกับ GitHub repo เดียวกัน (แยกด้วย Root Directory) จึง deploy อัตโนมัติทุกครั้งที่ push

## แยก Staging กับ Production (แก้ไขได้ก่อนขึ้นจริง)

| | Branch | Vercel | Supabase |
|---|---|---|---|
| **Production** (ลูกค้าใช้จริง) | `main` | Production deployment | โปรเจค `m2mroom-prod` |
| **Staging / Preview** (ทดสอบ) | `develop` และ branch อื่น | Preview deployment | โปรเจค `m2mroom-staging` |

Vercel ตั้ง Environment Variables แยกเป็น **Production** กับ **Preview** ได้ ให้ Preview ชี้ไปที่ฐานข้อมูล staging เสมอ จะได้ทดสอบโดยไม่กระทบข้อมูลจริง

---

## 1) Supabase — สร้างฐานข้อมูล

1. สร้างโปรเจคที่ https://supabase.com/dashboard (เลือก Region: **Southeast Asia (Singapore)**) จดรหัสผ่านฐานข้อมูลไว้
2. ไปที่ปุ่ม **Connect** → แท็บ **ORMs** → **Prisma** จะได้ 2 ค่า:
   - `DATABASE_URL` — Transaction pooler **พอร์ต 6543** (ต่อท้ายด้วย `?pgbouncer=true&connection_limit=1`)
   - `DIRECT_URL` — **พอร์ต 5432** (ใช้ตอนสร้างตาราง)
3. ทำซ้ำอีกโปรเจคสำหรับ staging

> ทำไมต้อง 2 URL: serverless เปิดการเชื่อมต่อใหม่บ่อย จึงต้องผ่าน pooler (6543) ส่วนการสร้าง/แก้ตารางต้องใช้การเชื่อมต่อตรง (5432)

## 2) Vercel — Backend (API)

Vercel → **Add New → Project** → Import `M2MROOM` จาก GitHub

| ช่อง | ค่า |
|---|---|
| Project Name | `m2mroom-api` |
| Root Directory | `backend` |
| Framework Preset | Other |
| Build Command | ปล่อยว่าง (ระบบใช้ `npm run vercel-build` อัตโนมัติ = สร้าง Prisma Client) |

API ทำงานที่ region Singapore (`sin1`) ใกล้ฐานข้อมูล — ตั้งไว้ใน `backend/vercel.json` แล้ว · การสร้าง/อัปเดตตารางทำจากเครื่องตัวเอง (ข้อ 4) เพราะเครื่อง build ของ Vercel อยู่สหรัฐฯ และเชื่อมฐานข้อมูลที่สิงคโปร์ไม่ทันเวลา

Environment Variables (ตั้งทั้ง Production และ Preview โดยใช้ฐานข้อมูลคนละตัว):

| ตัวแปร | ค่า |
|---|---|
| `DATABASE_URL` | จาก Supabase (พอร์ต 6543 + `?pgbouncer=true&connection_limit=1`) |
| `DIRECT_URL` | จาก Supabase (พอร์ต 5432) |
| `JWT_SECRET` | ค่าสุ่มยาว ๆ — สร้างด้วยคำสั่งด้านล่าง |
| `CRON_SECRET` | ค่าสุ่มอีกตัว (Vercel Cron ใช้เรียก `/api/cron/sweep`) |
| `CORS_ORIGIN` | URL ของ frontend เช่น `https://m2mroom.vercel.app` (ใส่หลายค่าคั่นด้วย `,` ได้) |
| `SHOW_DEMO_ACCOUNTS` | `false` (Production) · `true` ได้บน Preview |
| `APP_URL` | URL ของ frontend (ใช้สร้างลิงก์ในอีเมล/LINE) เช่น `https://m2mroom.vercel.app` |


**ส่งอีเมลถึงลูกค้า** — เลือกอย่างใดอย่างหนึ่ง (ไม่ตั้ง = บันทึกข้อความไว้แต่ไม่ส่ง):

| แบบ | ตัวแปร | ค่า |
|---|---|---|
| A: Gmail (ยังไม่มีโดเมน · ~500 ฉบับ/วัน) | `SMTP_HOST` | `smtp.gmail.com` |
| | `SMTP_PORT` | `465` |
| | `SMTP_USER` | อีเมล Gmail ที่ใช้ส่ง |
| | `SMTP_PASS` | App Password 16 ตัว จาก https://myaccount.google.com/apppasswords (ต้องเปิด 2-Step Verification ก่อน · ไม่ใช่รหัสผ่าน Gmail ปกติ) |
| B: Resend (มีโดเมนที่ยืนยันแล้ว) | `RESEND_API_KEY` | `re_...` |
| | `EMAIL_FROM` | เช่น `noreply@mail.yourdomain.com` (ต้องมี @ และโดเมนต้อง Verified ใน Resend) |

ถ้าตั้งทั้งสองแบบ ระบบใช้ SMTP ก่อน

สร้างค่าสุ่ม:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Deploy แล้วทดสอบ: เปิด `https://m2mroom-api.vercel.app/api/health` ต้องเห็น `{"ok":true,...}`

## 3) Vercel — Frontend (เว็บ)

Add New → Project → Import repo เดิมอีกครั้ง

| ช่อง | ค่า |
|---|---|
| Project Name | `m2mroom` |
| Root Directory | `frontend` |
| Framework Preset | Vite (ตรวจให้อัตโนมัติ) |
| Environment Variable | `VITE_API_URL` = URL ของ backend เช่น `https://m2mroom-api.vercel.app` |

Preview ของ frontend ให้ชี้ `VITE_API_URL` ไปที่ backend Preview (staging) และเพิ่ม URL preview ของ frontend ใน `CORS_ORIGIN` ของ backend Preview

ไฟล์ [`frontend/vercel.json`](../frontend/vercel.json) ตั้งให้ทุก path ส่งกลับ `index.html` แล้ว (จำเป็นสำหรับ React Router)

## 4) สร้างตารางและข้อมูลเริ่มต้น (จากเครื่องตัวเอง)

ใส่ `DATABASE_URL` และ `DIRECT_URL` ของ Supabase ในไฟล์ `backend/.env.vercel` (ไฟล์นี้ถูก .gitignore ไว้ ห้าม commit) แล้วรันอย่างใดอย่างหนึ่ง:

| คำสั่ง (ในโฟลเดอร์ `backend`) | ทำอะไร |
|---|---|
| `npm run remote:push` | สร้าง/อัปเดตตารางอย่างเดียว (รันใหม่ทุกครั้งที่แก้ `schema.prisma`) |
| `npm run remote:seed` | ตาราง + ข้อมูลตัวอย่างทั้งหมด — **ล้างข้อมูลเดิม** ใช้กับ staging เท่านั้น |
| `npm run remote:admin -- you@domain.com รหัสผ่าน` | ตาราง + Super Admin + แพ็กเกจเริ่มต้น — ใช้กับ production |

สคริปต์ ([`backend/scripts/remote-setup.js`](../backend/scripts/remote-setup.js)) สลับกลับเป็น SQLite สำหรับพัฒนาบนเครื่องให้อัตโนมัติเมื่อเสร็จ

## 5) โดเมนของตัวเอง (ไม่บังคับ)

Vercel → Project → Settings → Domains: เพิ่ม `m2mroom.com` ให้ frontend และ `api.m2mroom.com` ให้ backend แล้วอัปเดต `CORS_ORIGIN` และ `VITE_API_URL`

---

## ข้อจำกัดของ Vercel ที่ควรรู้

- **ขนาดคำขอไม่เกิน 4.5 MB** — หน้าเว็บย่อรูปสลิปก่อนส่ง (ประมาณ 100–400 KB) จึงไม่มีปัญหา
- **Cold start** — คำขอแรกหลังไม่มีคนใช้สักพักอาจช้า 1–2 วินาที
- **ปฏิทิน OTA (iCal) ไม่ต้องตั้ง cron เพิ่ม** — ดึงใหม่เมื่อมีคนค้นหาห้อง/เปิดปฏิทิน/OTA มาดึงลิงก์ของเรา (ถ้าข้อมูลเก่ากว่า 10 นาที) · ตรวจซ้ำก่อนล็อกห้องและก่อนรับจอง · cron รายวันเป็นตัวสำรอง · ทดสอบในเครื่องกับปฏิทินบน localhost ตั้ง `ICAL_ALLOW_LOCAL=1` (ไม่มีผลบน production)
- **Cron แพ็กเกจฟรีรันได้วันละครั้ง** — ไม่เป็นไร เพราะระบบยกเลิกการจองที่หมดเวลาชำระทุกครั้งที่มีคนใช้งาน API (ไม่เกิน 1 ครั้ง/นาที) และการคำนวณห้องว่างไม่นับการจองที่หมดเวลาอยู่แล้ว
- **ไม่มีดิสก์ถาวร** — ห้ามใช้ SQLite บน Vercel ต้องใช้ Supabase เท่านั้น

## ก่อนเปิดใช้งานจริง (checklist)

- [ ] `JWT_SECRET`, `CRON_SECRET` เป็นค่าสุ่มใหม่ และ `SHOW_DEMO_ACCOUNTS=false` บน Production
- [ ] Production กับ Preview ใช้ฐานข้อมูล Supabase คนละโปรเจค
- [ ] ย้ายรูปสลิป/รูปห้องไปเก็บที่ Supabase Storage (ดู [ROADMAP](ROADMAP.md))
- [ ] ต่อระบบส่งอีเมล/LINE จริง (`backend/src/services/notify.js`)
- [ ] เปิด backup อัตโนมัติของ Supabase (แพ็กเกจ Pro) หรือ export ข้อมูลเป็นระยะ
- [ ] ทดสอบบน Preview ครบทุก flow ก่อน merge `develop` → `main`
