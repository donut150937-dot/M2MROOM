# HotelHub

ระบบจองห้องพักหลายโรงแรม (multi-tenant): แต่ละที่พักมีเว็บจองและหลังบ้านของตัวเอง พัฒนาต่อจากต้นแบบ `index.11.html`

| ส่วน | เทคโนโลยี | โฟลเดอร์ |
|---|---|---|
| Frontend (FN) | React 18 + Vite + React Router | [`frontend/`](frontend) |
| Backend (BN) | Node.js + Express (REST API) | [`backend/`](backend) |
| ฐานข้อมูล | Prisma ORM · SQLite ตอนพัฒนา / PostgreSQL ตอนขึ้นจริง | [`backend/prisma/`](backend/prisma) |

Frontend กับ Backend คุยกัน**ผ่าน REST API (JSON) เท่านั้น** ([รายการ API](docs/API.md)) จึงแยกพัฒนาและแยก deploy ได้

```
HotelHub/
├── backend/                 ← BN: REST API
│   ├── prisma/
│   │   ├── schema.prisma    ← โครงสร้างตารางฐานข้อมูล
│   │   └── seed.js          ← ข้อมูลตัวอย่าง
│   └── src/
│       ├── server.js        ← จุดเริ่มต้น
│       ├── app.js           ← รวม route ทั้งหมดใต้ /api
│       ├── routes/          ← auth / public (เว็บจอง) / owner (หลังบ้าน) / admin (Super Admin)
│       ├── services/        ← ตรรกะธุรกิจ: ห้องว่าง ราคา การจอง แพ็กเกจ แจ้งเตือน
│       ├── middleware/      ← JWT + ตรวจสิทธิ์
│       └── lib/             ← วันที่ ค่าคงที่ ค่าเริ่มต้น
├── frontend/                ← FN: React
│   └── src/
│       ├── api/             ← ตัวเรียก API (client.js) + endpoint ทั้งหมด (endpoints.js)
│       ├── pages/
│       │   ├── platform/    ← หน้าแรก / สมัคร / เข้าสู่ระบบ
│       │   ├── site/        ← เว็บจองของลูกค้า /h/:slug
│       │   ├── owner/       ← หลังบ้านที่พัก /app
│       │   └── admin/       ← Super Admin /admin
│       ├── components/      ← UI ใช้ซ้ำ
│       ├── context/         ← ล็อกอิน / แจ้งเตือน
│       └── styles/          ← CSS (ย้ายจากต้นแบบ)
├── docs/                    ← API, การพัฒนา, การขึ้นระบบจริง
└── index.11.html            ← ต้นแบบเดิม (อ้างอิง)
```

## เริ่มใช้งานบนเครื่อง (ครั้งแรก)

ต้องมี [Node.js](https://nodejs.org) 20 ขึ้นไป

```powershell
npm run install:all
```

```powershell
Copy-Item backend\.env.example backend\.env
```

```powershell
npm run setup
```

```powershell
npm run dev
```

- เว็บ: http://localhost:5173
- API: http://localhost:4000/api/health

บัญชีทดลอง (จาก seed):

| บทบาท | อีเมล | รหัสผ่าน |
|---|---|---|
| Super Admin | `admin@hotelhub.app` | `admin1234` |
| เจ้าของที่พัก (Admin) | `owner@baanrimnam.com` | `demo1234` |
| พนักงานหน้าเคาน์เตอร์ (Operator) | `staff@baanrimnam.com` | `demo1234` |
| แม่บ้าน (ดูอย่างเดียว) | `house@baanrimnam.com` | `demo1234` |

เว็บจองตัวอย่าง: http://localhost:5173/h/baanrimnam

ล้างข้อมูลและใส่ข้อมูลตัวอย่างใหม่: `npm run db:reset`

## สิ่งที่ทำแล้ว (เฟส 1)

- **แพลตฟอร์ม:** หน้าแรก, สมัครทดลองใช้ฟรี, เข้าสู่ระบบ (JWT)
- **เว็บจองลูกค้า:** ค้นหาวันที่ → เห็นเลขห้องว่างจริง → เลือกหลายห้อง → ล็อกห้องระหว่างชำระ (นับถอยหลัง) → แนบสลิป → หน้า "การจองของฉัน" (ลิงก์ส่วนตัว), ค้นหาด้วยรหัส+เบอร์, ลืมรหัส, ยกเลิกเอง, ขอใบกำกับภาษี
- **หลังบ้านที่พัก:** ภาพรวม/รายได้, ปฏิทิน 14 วัน (เปิด/ปิดขาย), รายการการจอง (กรอง/ค้นหา/แบ่งหน้า), ยืนยันสลิป, จัดห้อง, เช็คอิน (ตรวจเลขบัตร), เช็คเอาท์, รับชำระ, เงินประกัน, Walk-in, ห้องพัก/หมวดหมู่, ตั้งค่า 5 แท็บ, ผู้ใช้ Operator + สิทธิ์, แพ็กเกจ/แนบสลิป, ล็อกระบบเมื่อหมดอายุ
- **Super Admin:** ภาพรวม, รายชื่อที่พัก, เพิ่ม/ลดวัน, ระงับบัญชี, เข้าใช้ในนามที่พัก, ตรวจสลิป (อนุมัติ → ต่ออายุอัตโนมัติ), แพ็กเกจและบัญชีรับเงิน

## ยังไม่ได้ทำ (เฟส 2)

ดูรายการและจุดที่ต้องแก้ใน [docs/ROADMAP.md](docs/ROADMAP.md)

## เอกสาร

- [docs/API.md](docs/API.md) — รายการ REST API ทั้งหมด
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — ขั้นตอนพัฒนา, Git workflow, แก้ไขก่อนขึ้นจริง
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — นำขึ้นออนไลน์ (GitHub → Render/Neon/Vercel)
