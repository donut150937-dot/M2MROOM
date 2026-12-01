# การพัฒนาและแก้ไขก่อนขึ้นจริง

## Git workflow (แก้ไขได้ก่อนเอาขึ้นจริง)

ใช้ 2 branch หลัก:

| Branch | ใช้ทำอะไร | ขึ้นที่ไหน |
|---|---|---|
| `develop` | พัฒนา/ทดสอบ — ทุกการแก้ไขเข้าที่นี่ก่อน | Staging (เว็บทดสอบ) |
| `main` | เวอร์ชันที่ใช้งานจริง — แตะเมื่อทดสอบผ่านแล้วเท่านั้น | Production |

ขั้นตอนแก้ไขแต่ละครั้ง:

```powershell
git checkout develop
```

```powershell
git checkout -b feature/ชื่องาน
```

แก้โค้ด → ทดสอบบนเครื่องด้วย `npm run dev` → commit

```powershell
git push -u origin feature/ชื่องาน
```

เปิด Pull Request เข้า `develop` บน GitHub → ตรวจบน Staging → เมื่อพร้อมขึ้นจริง เปิด Pull Request จาก `develop` เข้า `main`

แนะนำให้ตั้ง branch protection ของ `main` บน GitHub (Settings → Branches) ให้ต้องผ่าน Pull Request เสมอ

## โครงสร้างการทำงาน

1. หน้าเว็บ (React) เรียก `ownerApi.xxx()` ใน `frontend/src/api/endpoints.js`
2. `client.js` ส่ง HTTP + JWT ไปที่ `/api/...`
3. Backend: `routes/*.routes.js` ตรวจสิทธิ์และข้อมูล → เรียก `services/*` → Prisma → ฐานข้อมูล
4. ตอบ JSON กลับ

### เพิ่มฟีเจอร์ใหม่ (ตัวอย่าง)

1. ถ้าต้องเก็บข้อมูลใหม่ → แก้ `backend/prisma/schema.prisma` แล้ว `npm --prefix backend run db:push`
2. เพิ่ม route ใน `backend/src/routes/...` (ใส่ `requirePerm(...)` ให้ถูกสิทธิ์)
3. เพิ่มฟังก์ชันใน `frontend/src/api/endpoints.js`
4. เพิ่ม/แก้หน้าใน `frontend/src/pages/...` และ route ใน `frontend/src/App.jsx`
5. เพิ่มรายการใน `docs/API.md`

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | รัน API (4000) + เว็บ (5173) พร้อมกัน |
| `npm run db:reset` | ล้างฐานข้อมูลและใส่ข้อมูลตัวอย่างใหม่ |
| `npm --prefix backend run db:studio` | เปิด Prisma Studio ดู/แก้ข้อมูลในตาราง |
| `npm run build` | build หน้าเว็บสำหรับขึ้นจริง (ได้ `frontend/dist`) |

## หมายเหตุสำหรับเครื่อง Windows นี้

- Node.js ติดตั้งไว้ที่ `%LOCALAPPDATA%\Programs\node-v26.14.0-win-x64` (เพิ่มใน PATH ของผู้ใช้แล้ว — เปิด terminal ใหม่ถ้าพิมพ์ `node` ไม่เจอ)
- Windows Application Control บล็อกไฟล์ native ของ Rollup จึงตั้ง `overrides` ใน `frontend/package.json` ให้ใช้ `@rollup/wasm-node` แทน (ผลลัพธ์เหมือนกัน)
- npm 11 ต้องอนุญาต install script รายแพ็กเกจ (`allowScripts` ใน package.json) — Prisma และ esbuild อนุญาตไว้แล้ว
