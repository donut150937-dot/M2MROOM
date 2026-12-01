# Roadmap

## เฟส 2 — ยังไม่ได้ย้ายจากต้นแบบ index.11

- [ ] **ใบเสร็จ / ใบกำกับภาษี**: ออกเอกสารจากหน้าการจอง, เลขที่เอกสารรันอัตโนมัติ (`invoice.seq`), หน้าพิมพ์/PDF, ส่งให้ลูกค้า (ฝั่งตั้งค่ามีแล้ว)
- [ ] **ราคาพิเศษรายวัน**: หน้าปฏิทินราคา เลือกหลายวันแล้วตั้งราคา (ตาราง `PriceOverride` และการคำนวณราคามีแล้ว)
- [ ] **อัปโหลดรูปห้อง** (สูงสุด 5 รูป/หมวด, ตั้งรูปปก)
- [ ] **หน้าข้อมูลแขก** + ส่งออก CSV (สิทธิ์ `guests`, `guests_export`)
- [ ] **แจ้งเตือนก่อนเข้าพัก** อัตโนมัติ (`runReminders` ในต้นแบบ) — ทำเป็น cron job
- [ ] ส่งข้อมูลการจองซ้ำ (resend) และดูกล่องข้อความที่ส่ง (outbox) แบบรวม
- [ ] บันทึกใบยืนยันการจองเป็นรูปภาพ
- [ ] Super Admin: หน้าผู้ใช้ทั้งหมด, หน้ารายได้

## ก่อนใช้งานจริง

- [ ] เก็บรูป (สลิป, บัตร, รูปห้อง) ใน object storage เช่น Cloudflare R2 / S3 / Supabase Storage แทน data URL ในฐานข้อมูล
- [ ] ส่งอีเมลจริง (Resend / SendGrid) และ LINE Messaging API ใน `backend/src/services/notify.js` → `deliver()`
- [ ] QR พร้อมเพย์จริง (PromptPay payload + CRC) แทน QR จำลองใน `frontend/src/utils/images.js`
- [ ] จำกัดจำนวนครั้งการเรียก API (rate limit) สำหรับ login / lookup / forgot
- [ ] รีเซ็ตรหัสผ่านทางอีเมล
- [ ] ใช้ Prisma migrations (`prisma migrate`) แทน `db push` เมื่อมีข้อมูลจริงแล้ว
- [ ] เพิ่มชุดทดสอบอัตโนมัติ (API + หน้าเว็บ) และ GitHub Actions
