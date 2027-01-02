# REST API

ทุก endpoint อยู่ใต้ `/api` · รับ/ส่ง JSON · error ตอบเป็น `{ "error": "ข้อความ" }` พร้อม HTTP status

การยืนยันตัวตน: ส่ง header `Authorization: Bearer <token>` (token ได้จาก `/api/auth/login` หรือ `/api/auth/signup`)

`POST /api/auth/password` `{current,next}` เปลี่ยนรหัสผ่านของตัวเอง (ทุกบทบาท)

ฝั่ง frontend เรียกผ่าน [`frontend/src/api/endpoints.js`](../frontend/src/api/endpoints.js) ทั้งหมด

## Auth — `/api/auth`

| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/signup` | สมัครที่พักใหม่ `{name,type,slug,contact,phone,email,password,accept}` → `{token,user}` |
| POST | `/login` | `{email,password}` → `{token,user}` |
| GET | `/me` | ผู้ใช้ปัจจุบัน + สถานะที่พัก (ต้องล็อกอิน) |
| GET | `/demo-accounts` | บัญชีทดลอง (เฉพาะเมื่อ `SHOW_DEMO_ACCOUNTS=true`) |

## เว็บจองลูกค้า — `/api/public` (ไม่ต้องล็อกอิน)

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/plans` | ไซซ์ S/M/L `{sizes,features,trialDays}` (หน้าแรก) |
| GET | `/sites/:slug` | ข้อมูลที่พัก, การตั้งค่าสาธารณะ, หมวดห้อง · `today` = วันเช็คอินแรกสุดที่จองได้ · `lateNight {date,until}` เมื่ออยู่ในช่วงจองข้ามคืน (ไม่อยู่ = null) |
| GET | `/sites/:slug/availability?ci&co&holdKey` | ห้องว่างรายเลขห้อง (`free`/`held`/`booked`) + ราคา |
| POST | `/sites/:slug/holds` | ล็อกห้อง `{holdKey,roomIds,ci,co, extras?:[{id,qty,room}]}` → ใบเสนอราคา + เวลาหมดล็อก · `extras` = รายการเสริมที่เลือก · `room` = id ห้องที่ขอ (ไม่ส่ง = ห้องแรก) · ไม่ส่ง `extras` = ตามที่เลือกไว้เดิม · ตอบ `extras` (เมนูที่ลูกค้าเห็น + `qty` รวม + `rooms {idห้อง: จำนวน}`), `extrasTotal`, `extrasGone` (ชื่อที่ปิดไปแล้ว) |
| POST | `/sites/:slug/holds/:holdKey/release` | ปล่อยห้องที่ล็อกไว้ทันที (ไม่มี body · เรียกด้วย sendBeacon ตอนปิดหน้า/ย้อนกลับได้) |
| POST | `/sites/:slug/holds/:holdKey/park` | หน้าจองออกจากหน้าจอ (มือถือปิดแท็บ/ปิดแอป/สลับแอป/ล็อกจอ): ปล่อยห้องทันที จำเลขห้องไว้ (ไม่มี body · sendBeacon) · กลับมาเรียก `POST /holds` ห้องเดิม = ล็อกคืน เวลาเดิม ถ้ายังว่าง |
| PUT | `/sites/:slug/holds/:holdKey/draft` | `{f}` เก็บข้อมูลที่กรอกไว้กับการล็อกห้อง (ก่อนไปหน้า LINE) · ลบไปพร้อมการล็อก (จองเสร็จ / ปล่อยห้อง / หมดเวลา) |
| GET | `/sites/:slug/holds/:holdKey/state` | `{active, until, draft, line:{token,name,pic}}` · หน้าจองดึงคืนเมื่อมือถือกลับจาก LINE มาเป็นหน้าใหม่ หรือกลับมาที่หน้าเดิม |
| GET | `/sites/:slug/line/login?ret=&hk=&park=1` | `park=1` (มือถือ ออกจากหน้าจอง): ปล่อยห้องทันทีระหว่างไป LINE (เก็บเลขห้องไว้ที่ `line.park`) · ล็อกคืนเมื่อหน้าจองกลับมาบนหน้าจอ (ไม่ใช่ตอนเชื่อมสำเร็จ) · กดย้อนกลับ/`POST /holds` ห้องเดิม = ล็อกคืนเวลาเดิม · เริ่ม LINE Login · `hk` (holdKey) ฝากไปใน state แบบเข้ารหัส → callback บันทึกผล LINE ไว้กับการล็อกห้อง และส่ง `hk` ให้ `/line-done` ใช้ห้องที่ล็อกเดิมต่อ |
| GET | `/ical/:key.ics` | (หน้าจอแสดงลิงก์แบบสั้น `<API>/ical/:key.ics`) ปฏิทินห้องไม่ว่างที่ให้ OTA มาดึง (1 ลิงก์ = 1 ห้อง × 1 ช่องทาง) · ไม่มีข้อมูลแขก · ไม่รวมวันที่ช่องทางนั้นขายเอง · จำวันที่ส่งไว้ (`sent`) เพื่อแยกวันที่ OTA ปิดตามเรา ออกจากการจองจริง · ผิดพลาด = ตอบ error ไม่ตอบปฏิทินว่าง |
| GET | `/sites/:slug/line/link/:key` | ลูกค้าเปิดลิงก์เชื่อม LINE → `{state, booking?}` · ลิงก์ของผู้เช่าห้องรายเดือนได้ `{state, lease?, rent}` · `state` = `ready` (มีสรุปการจองสั้น ๆ) / `used` / `closed` / `invalid` (ไม่บอกข้อมูลการจอง) |
| GET | `/sites/:slug/line/login?link=&lang=` | เริ่ม LINE Login จากลิงก์เชื่อม LINE → callback ผูก LINE กับการจอง ส่งรายละเอียดทาง LINE แล้วพาไป `/h/:slug/my/:token?line=ok` (`add` = ยังไม่ได้เพิ่ม OA เป็นเพื่อน) |
| POST | `/sites/:slug/bookings` | สร้างการจอง (ต้องล็อกห้องก่อน) → `{code,token}` · มีเงินประกัน = ต้องส่ง `refundAcc {bank,no,name}` (บัญชีโอนคืน) |
| GET | `/sites/:slug/bookings/:token` | ดูการจองด้วยลิงก์ส่วนตัว |
| POST | `/sites/:slug/lookup` | `{code,phone}` → `{token}` |
| POST | `/sites/:slug/forgot` | `{phone,email?}` ส่งรหัสการจองไปช่องทางที่ลงทะเบียนไว้ |
| POST | `/sites/:slug/bookings/:token/slip` | แนบสลิป `{slip: dataURL}` |
| POST | `/sites/:slug/bookings/:token/cancel` | ลูกค้ายกเลิกเอง (ตามนโยบายยกเลิก) |
| POST | `/sites/:slug/bookings/:token/tax-request` | ขอใบกำกับภาษี |

## หลังบ้านที่พัก — `/api/owner` (role: owner / operator)

สิทธิ์ของ Operator ตรวจที่ backend ทุก endpoint (ดู `PERMS` ใน [`backend/src/lib/constants.js`](../backend/src/lib/constants.js)) · `admin` = เจ้าของ และผู้ใช้สิทธิ์เต็ม (`perms.admin:true` ทำได้ทุกอย่าง) · ถ้าแพ็กเกจหมดอายุจะได้ HTTP 402 `{locked:true}` (ยกเว้น billing)

| Method | Path | สิทธิ์ | คำอธิบาย |
|---|---|---|---|
| GET | `/overview` | — | ข้อมูลที่พัก, สถานะแพ็กเกจ, จำนวนรอตรวจ |
| GET | `/dashboard?month=YYYY-MM` | dashboard | ภาพรวมวันนี้ + รายได้ (ถ้ามีสิทธิ์ revenue) |
| GET | `/calendar?start=` | calendar_view | ปฏิทิน 14 วัน |
| GET | `/room-status?d=` | calendar_view | สถานะรายห้องของคืนนั้น (ว่าง/มีแขก ชื่อ เบอร์ วันเข้า-ออก/ปิดห้อง/ปิดขาย) สำหรับคัดลอกส่ง LINE |
| POST | `/calendar/block` | calendar_block | เปิด/ปิดขาย `{typeId,date}` |
| POST | `/calendar/block-day` | calendar_block | เปิด/ปิดทุกห้อง `{date}` |
| GET | `/ota` | admin | ห้องทั้งหมด + การเชื่อม OTA ของแต่ละห้อง `links[] {id, channel, url, exportUrl, sentAt, okAt, error, count}` |
| POST | `/ota` | admin | สร้างลิงก์ `{roomId, channel}` (Agoda / Airbnb / Booking.com / Expedia / Trip.com / Vrbo) |
| PUT | `/ota/:id` | admin | วางลิงก์ของ OTA `{url}` · ดึงทดสอบก่อนบันทึก · ห้ามใช้ลิงก์เดียวกันกับ 2 ห้อง · url ว่าง = หยุดนำเข้า |
| DELETE | `/ota/:id` | admin | ยกเลิกการเชื่อม |
| GET | `/ota/board?sync=1` | calendar_view | รายการที่ขายผ่าน OTA `stays[]` + `alerts[]` (`clash` จองซ้อน · `gone` ยกเลิกใน OTA หลังบันทึกแล้ว · `error` ดึงไม่ได้เกิน 6 ชม.) · `sync=1` ดึงใหม่ทันที · `POST /bookings` ส่ง `ota: "linkId:uid"` = บันทึกรายการนี้เป็นการจอง |
| GET | `/rooms/:id/blocks?month=YYYY-MM` | calendar_block | ปฏิทินรายเดือนของห้องเดียว: วันที่ปิด (หมายเหตุ) / วันที่มีแขก |
| PUT | `/rooms/:id/blocks` | calendar_block | ปิด/เปิดห้องเดียวเฉพาะวันที่ `{dates[], closed, note}` · วันที่ผ่านแล้วเปิดได้อย่างเดียว (บันทึกแขกย้อนหลัง) ปิดไม่ได้ · ปิดไม่ได้ถ้าห้องนี้มีแขกจอง หรือห้องในหมวดไม่พอสำหรับการจองที่ยังไม่จัดห้อง · ห้องที่ปิดไม่ขายบนเว็บ/ไม่ถูกจัดให้แขก |
| GET | `/bookings?f&view&d&m&q&p` | bookings_view | รายการ + ตัวนับสถานะ + แบ่งหน้า (20/หน้า) |
| GET | `/bookings/:id` | bookings_view | รายละเอียด + ห้องที่เปลี่ยนได้ (`items[].options`) + `typeOpts` (ห้องว่าง+ราคาช่วงที่เหลือของทุกหมวด) + `moveFrom` + ข้อความที่ส่ง |
| POST | `/bookings` | bookings_manage | จองหน้าเคาน์เตอร์ (Walk-in) · `kdPay:true` = รับเงินประกันพร้อมกัน (สลิปโอนเก็บกับรายการรับชำระ หรือกับเงินประกันถ้าไม่ได้รับค่าห้อง) |
| POST | `/bookings/:id/op` | bookings_manage / bookings_cancel | `{op: confirm | badslip | cancel, reason?}` · cancel ได้ถึงสถานะยืนยันแล้ว · รายการที่เช็คเอาท์แล้วยกเลิกได้เฉพาะ Admin และต้องมี reason (ไม่แจ้งลูกค้า) · การจองที่ยกเลิก `paid` = 0 (ยอดเดิมอยู่ใน `paidBefore`) · **`cancel_keep` = ยกเลิกไม่คืนเงิน** (bookings_cancel · รอชำระ/รอตรวจสลิป/ยืนยันแล้ว · ต้องมีเงินที่ชำระแล้ว) → `noRefund: true`, `paid` = เงินที่เก็บไว้ · รอตรวจสลิป = บันทึกมัดจำตามสลิปเป็นรับชำระ · เงินที่เก็บไว้นับเป็นรายได้ (ยอดจองตามเดือนเข้าพัก · รับเงินจริงตามวันรับเงิน · ภาพรวม · ยอดใช้จ่ายของลูกค้า) ไม่นับห้อง-คืน · เงินประกันที่ถือไว้ `needRefund` = บันทึกคืน/ไม่คืนต่อที่ `/deposit/refund` · แจ้งลูกค้าว่าไม่คืนเงิน |\| badslip \| cancel}` |
| PUT | `/bookings/:id/rooms` | bookings_manage | จัด/เปลี่ยนห้อง `{items:[{typeId,roomId}], reason, reprice}` (รองรับ `{roomIds:[]}` แบบเดิม) · จัดห้องให้รายการที่ยังไม่มีห้อง = พนักงานได้ · เปลี่ยนห้องที่จัดแล้ว/เปลี่ยนหมวด = **admin** + ต้องมี `reason` · ตรวจห้องว่างช่วง `moveFrom`–วันออก · `reprice` (ค่าเริ่ม true) = ราคาเดิม − ราคาหมวดเดิม + ราคาหมวดใหม่ แล้วคิดส่วนลดใหม่ · false = คงราคาเดิม |
| PUT | `/bookings/:id/guest` | bookings_manage | แก้ไขข้อมูลลูกค้า `{fname,lname,phone,email,guests,note}` (+ `idType,idcard,idname,nation` ถ้าเช็คอินแล้ว) · บันทึกค่าเดิม→ใหม่ในประวัติ · การจองที่ยกเลิกแก้ไม่ได้ |
| POST | `/bookings/:id/line-link` | bookings_manage | สร้างลิงก์ให้ลูกค้าเชื่อม LINE `{reset?}` · ใช้ได้ครั้งเดียว · `reset:true` = ออกลิงก์ใหม่ (ลิงก์เดิมใช้ไม่ได้ และยกเลิก LINE ที่เชื่อมไว้) · การจองหน้าเคาน์เตอร์ได้ลิงก์อัตโนมัติถ้าที่พักตั้งค่า LINE แล้ว · รายละเอียดการจองมี `lineLink {on, can, url, names}` · เก็บใน `Booking.notify.linkKey / linkUsed` |
| POST | `/bookings/:id/line-send` | bookings_manage | ส่งรายละเอียดการจองทาง LINE อีกครั้ง (ลูกค้าต้องเชื่อม LINE และเพิ่ม OA เป็นเพื่อนแล้ว) |
| POST | `/bookings/:id/checkin` | bookings_manage | `{idType,idcard,idname,nation,payNow,pm,slip?,kdm,kdSlip?,kdSame?,idPhotos?:[dataUrl]}` (รูปบัตร ไม่บังคับ สูงสุด 4) · `kdm:'transfer'` ต้องมี `kdSlip` หรือ `kdSame:true` + `slip` (โอนพร้อมค่าห้องในสลิปเดียว เก็บกับรายการค่าห้อง) · ตาม `settings.guestId`: `required` ต้องมีเลขบัตร · `optional` ไม่กรอกก็ได้ (กรอกต้องถูกต้อง) · `off` ไม่บันทึกเลขบัตร/รูปบัตร และ `POST /bookings/:id/id-photos` ถูกปฏิเสธ |
| POST | `/bookings/:id/checkout` | bookings_manage | `{payDue,pm,refund,deduct,reason,refundMethod}` · ถ้าวันนี้ก่อนวันออก = **เช็คเอาท์ก่อนเวลา**: ย้าย `checkout` เป็นวันนี้ (ห้องว่างทันที) ค่าห้องไม่เปลี่ยน · วันออกเดิมเก็บในประวัติ (`hist[].early`) และส่งเป็น `earlyOut` |
| POST | `/bookings/:id/extras` | **admin** | **เพิ่ม/เอารายการเสริมออก** `{add:[{key?,name,price,per:'stay'\|'night',qty,room}], remove:[id], set:[{id,room}], notify}` · `room` = id ของรายการห้องที่ขอ (จองหลายห้องต้องระบุ) · `set` = ระบุ/ย้ายห้องของรายการที่มีอยู่ (ยอดรวมเท่าเดิม บิลแยกห้องปรับตาม) · ทำได้ทุกสถานะยกเว้นยกเลิก (เช็คเอาท์แล้วก็เพิ่มได้) · ปรับยอดรวมและใบเสร็จที่ออกแล้ว (ดูหัวข้อรายการเสริม) |
| POST | `/bookings/:id/rooms/remove` | **admin** | **เอาบางห้องออกจากการจอง** (รอชำระ / ยืนยันแล้ว / เข้าพักอยู่) `{itemIds[], reason, notify, kdBack, preview}` · ต้องเหลืออย่างน้อย 1 ห้อง · หักยอดเท่าราคาสุทธิของห้อง (หลังส่วนลด) · ชำระเกิน = แจ้ง `over` (คืนลูกค้าเอง) · เงินประกัน: ยังไม่เก็บ = ลดตามห้อง · รับแล้ว = ถือไว้เท่าเดิม หรือ `kdBack:true` = คืนส่วนของห้องที่เอาออกแล้ว · บิลที่ออกแล้วปรับยอด (เลขเดิม) · บิลแยกที่ไม่เหลือห้อง = ต้องแก้บิลก่อน · ห้องจาก OTA กลับไปกันห้องตามปฏิทิน OTA · `preview:true` ดูผลก่อน |
| POST | `/bookings/:id/ota-pay` | bookings_manage + **admin** | **ยอดของการจองที่มาจาก OTA** `{channel, ref, mode:'prepaid'\|'hotel', gross, net, replace}` · `channel` ว่าง = เอาออก · ใส่/แก้ได้หลังเช็คเอาท์ (ยกเลิกไม่คืนเงิน = แก้ได้เฉพาะ `net`, `ref`) · `replace:true` = ตัดรายการรับชำระที่ซ้ำกับที่จ่ายผ่าน OTA (ดูหัวข้อยอดจาก OTA) |
| POST/DELETE | `/bookings/:id/ota-files` · `/bookings/:id/ota-files/:fid` | bookings_manage (ลบ = admin) | หลักฐานราคาจาก OTA `{photo}` ไม่เกิน 4 รูป แยกจากสลิป · ตอนสร้างการจองส่ง `otaFiles[]` · เก็บใน `Booking.ota.files` (รูปอยู่ในตาราง `Photo`) ไม่ส่งให้ลูกค้า · `GET /docs` และ `GET /bookings/:id/docs/:no` ส่ง `ota` มาด้วยเพื่อพิมพ์ต่อท้ายใบเสร็จ · ยอดที่ที่พักได้รับ (`net`) มีเศษสตางค์ได้ |
| POST | `/bookings/:id/refund` | payments | บันทึกเงินที่คืนลูกค้า `{how:'cash'\|'transfer'\|'card'\|'void', at?, amount?, slip}` · ยกเลิกแล้วยังไม่ได้ระบุ/ยังไม่ได้คืน = ทั้งหมด · ชำระเกิน = ไม่เกินส่วนที่เกิน · โอนต้องแนบสลิป |
| GET | `/cash?d=` | revenue (ย้อนหลังได้) หรือ payments (เฉพาะวันนี้ · ก่อน 06:00 ดูเมื่อวานได้) | สรุปเงินรายวัน: `ins` / `outs` / `ota` / `waits` (ยกเลิกแล้วยังไม่ได้คืน) / `old` (ยกเลิกก่อนมีระบบนี้ ไม่นับ) / `ways` (เงินสด · โอน+พร้อมเพย์ · บัตร · แยก `roomIn`/`depIn`) / `totals` (`roomIn`/`roomOut` ค่าห้อง · `depIn`/`depOut` เงินประกัน) · `stay` = วันเช็คอิน · จ่ายหลังเที่ยงคืน (ก่อน 06:00) ของลูกค้าที่เช็คอินคืนก่อน นับเป็นวันเช็คอิน: `paidOn` = วันที่เงินเข้าจริง · `moved` = รายการของวันนั้นที่ย้ายไปแล้ว ไม่รวมยอด |
| POST | `/bookings/:id/extend` | bookings_manage (+payments ถ้ารับเงิน) | **อยู่ต่อ / เพิ่มคืน** (ยืนยันแล้ว หรือเข้าพักอยู่) `{checkout?, checkin?, items:[{typeId,roomId,extra}], pay:{amount,method,slip}, notify, preview}` · `checkin` ก่อนวันเข้าเดิม = **เข้าพักเร็วขึ้น** (เฉพาะยังไม่เช็คอิน · ไม่ก่อน `bookDay`) · คืนที่เพิ่ม = ก่อนวันเข้าเดิม + หลังวันออกเดิม · `reminded` รีเซ็ต · แจ้งลูกค้า (`ev: changed`) เมื่อ `notify:true` และวันเข้าพักเปลี่ยน · ห้องเดิมว่างคืนที่เพิ่ม = พักห้องเดิม · ไม่ว่าง = ต้องเลือกห้องใหม่ (หมวดใดก็ได้) ที่ว่างตั้งแต่วันย้าย (`from` = วันนี้ / วันเช็คอิน) ถึงวันออกใหม่ · คืนที่เพิ่มคิดราคารายวันของหมวดที่พัก (`extra` กำหนดเองได้) · คืนเดิมราคาเดิม · เอกสารที่ออกแล้วปรับยอดตาม (เลขเดิม `edited.n+1`) · บันทึกประวัติทุกครั้ง · `preview:true` ดูผลก่อน |
| POST | `/bookings/:id/dates` | bookings_manage | **เลื่อนวันเข้าพัก** (ก่อนเช็คอิน: รอชำระ / รอตรวจสลิป / ยืนยันแล้ว · ทั้งจองหน้าเคาน์เตอร์และลูกค้าจองเองทางเว็บ) `{checkin, checkout, items:[{typeId,roomId,total}], reason, notify, preview}` · วันเข้าพักต้องไม่ก่อน `bookDay` (รวมช่วงจองข้ามคืน) · ห้องเดิมว่างตลอดช่วงใหม่ = ใช้ห้องเดิม · ไม่ว่าง = ต้องเลือกห้องใหม่ (หมวดใดก็ได้) ที่ว่างตลอดช่วงใหม่ · ค่าห้องคิดใหม่ตามราคารายวันของช่วงใหม่ (`total` กำหนดเองได้ทีละห้อง) · ส่วนลดคิดใหม่ · รอโอนมัดจำทางเว็บ = มัดจำคิดใหม่ตาม `depositPct` · ชำระเกินยอดใหม่ = แจ้ง `over` (คืนลูกค้าเอง) · เอกสารที่ออกแล้วปรับยอด/วันตาม (เลขเดิม `edited.n+1`) · `reminded` รีเซ็ตเมื่อวันเข้าพักเปลี่ยน · แจ้งลูกค้า (`ev: changed`) ถ้า `notify` ไม่ใช่ false · เข้าพักอยู่แล้วใช้ `/extend` แทน |
| POST | `/bookings/:id/payments` | payments | รับชำระ `{amount,method,kd?,items?,slip?}` (`amount` = ค่าห้อง · `kd:true` = รับเงินประกันเต็มจำนวนพร้อมกันก่อนเช็คอิน ส่ง `amount:0` ได้ · `items` = id ของห้องที่จ่าย · แยกจ่ายรายห้อง) (slip = รูปสลิป data URL ไม่บังคับ · ใช้ได้กับเช็คอิน/เช็คเอาท์/Walk-in ด้วย) |
| POST | `/bookings/:id/docs` | docs | ออกใบเสร็จ/ใบกำกับภาษี `{type, vat, buyer, items?, sign?, preview?}` (type = receipt หรือ tax) · ผู้ออกบิล = คนที่กดออก: เก็บชื่อและลายเซ็นใน `doc.sign {by, img}` (`sign:false` = เว้นช่องไว้เซ็นเอง) · ข้อมูลเอกสารที่ส่งออกมี `signs` = รูปลายเซ็นเป็น data URL · `items` = id ของห้องในบิล (แยกบิล) ไม่ส่ง/ครบทุกห้อง = ทั้งการจอง · ส่วนลดและเงินที่ชำระแบ่งตามห้อง (`roomShares`) ทุกบิลรวมกัน = ยอดจอง · `preview:true` = ส่งตัวอย่างกลับ `{preview}` (เลขที่ถัดไป) ยังไม่บันทึก/ไม่ใช้เลข |
| PUT | `/bookings/:id/docs/:no` | docs | แก้เอกสารที่ออกแล้ว `{vat, buyer, items?, sign?, preview?}` (ไม่ส่ง `items` = ห้องเดิม · `sign`: `mine` = ใส่ลายเซ็นของฉัน, `none` = เอาออก, ไม่ส่ง = คงเดิม) · เลขที่/วันที่/ประเภทคงเดิม · บันทึกประวัติสิ่งที่แก้ · `preview:true` คืน `{preview, changes}` |
| GET / PUT / DELETE | `/me/sign` | docs | **ลายเซ็นของฉัน** (เฉพาะของผู้ใช้ที่เข้าสู่ระบบอยู่) · PUT `{image}` = PNG พื้นโปร่งใส ไม่เกิน 300 KB · เก็บใน `settings.signs[userId]` + ตาราง Photo (id ขึ้นต้น `g_` เปิดผ่าน `/public/photos` ไม่ได้) · เปลี่ยน/ลบแล้วใบที่ออกไปแล้วยังใช้ลายเซ็นเดิม |
| GET | `/docs?view=day&d=` · `view=month&m=` · `view=all` | docs | เอกสารทั้งหมดตามวันที่ออก (ข้อมูลครบสำหรับรวมเป็น PDF) · `booking.cancelled` + `noRefund` ใช้แยกใบที่ยกเลิกออกจากยอดรวม |
| POST | `/bookings/:id/slip` | payments | แนบสลิปแทนลูกค้า `{slip}` เฉพาะการจองที่รอชำระ/รอตรวจ → สถานะรอตรวจสลิป |
| POST | `/bookings/:id/deposit/refund` | deposit | คืน/ไม่คืนเงินประกัน · `{method, deduct, reason, slip}` · โอนคืน (ยอดคืน > 0) ต้องมี `slip` → เก็บใน `keyDep.refund.slip` · เช็คเอาท์ส่ง `refundSlip` แทน |
| POST | `/bookings/:id/deposit/slip` | bookings_manage | `{slip}` แนบ/เปลี่ยนสลิปที่ลูกค้าโอนเงินประกันมา → `keyDep.collect.slip` (เฉพาะที่รับแบบโอน) |
| POST | `/bookings/:id/deposit/refund-slip` | deposit | `{slip}` แนบ/เปลี่ยนสลิปโอนคืนภายหลัง (เฉพาะที่โอนคืนแล้ว) · รายการ/ภาพรวมไม่ส่งรูปสลิป (`hasSlip: true`) |
| PUT | `/bookings/:id/refund-acc` | bookings_manage | เพิ่ม/แก้บัญชีโอนคืนเงินประกัน `{bank,no,name}` (ว่างทั้งหมด = ลบ) · Walk-in ส่ง `refundAcc` ได้ (ไม่บังคับ) |
| POST | `/bookings/:id/id-photos` | bookings_manage | เพิ่มรูปบัตร/พาสปอร์ต `{photo: dataUrl}` (JPG/PNG/WEBP · สูงสุด 4 รูปต่อการจอง) · รายละเอียดการจองส่ง `idPhotos:[{id,src,by,at}]` เฉพาะพนักงาน |
| DELETE | `/bookings/:id/id-photos/:pid` | bookings_manage | ลบรูปบัตร |
| GET | `/availability?ci&co` | bookings_manage | ห้องว่างสำหรับ Walk-in |
| GET/POST | `/room-types` | admin | รายการ / เพิ่มหมวดห้อง (+ `numbers: "101-105"`) |
| PUT/DELETE | `/room-types/:id` | admin | แก้ไข / ลบ |
| PATCH | `/room-types/:id/active` | admin | เปิด/ปิดขายหมวด |
| POST | `/room-types/:id/rooms` | admin | เพิ่มเลขห้อง `{numbers:"101-105"}` |
| PATCH/DELETE | `/rooms/:id` | admin | แก้ไข (`number,floor,note,active`) / ลบเลขห้อง · ย้ายหมวดใช้ `/rooms/:id/move` |
| POST | `/rooms/:id/move` | admin | ย้ายห้องไปหมวดอื่น `{typeId, mode, preview}` · การจองที่ยังไม่จบของห้องนี้: `shift` (ค่าเริ่มต้น) ย้ายแขกไปห้องว่างในหมวดเดิม ไม่มีห้องว่าง = พักห้องเดิม · `keep` แขกพักห้องเดิม การจองเปลี่ยนเป็นหมวดใหม่ ราคาเดิม · แขกเช็คอินอยู่พักห้องเดิมเสมอ · `preview:true` ดูผลก่อน (ไม่บันทึก) · ห้องที่ลูกค้ากำลังล็อกอยู่ย้ายไม่ได้ |
| GET | `/prices?typeId&month` | admin | ราคารายวันของเดือน |
| PUT | `/prices` | admin | ตั้งราคาพิเศษ `{typeId,dates:[],price}` · `price:null` = กลับเป็นราคาปกติ |
| GET | `/guests?tab=stays&view&d&m&q` | guests | รายการเข้าพัก รายวัน/รายเดือน/ทั้งหมด + สรุป (รวมชื่อ/รูป LINE) |
| GET | `/guests?tab=dir&q` | guests | รายชื่อลูกค้า รวมตามเบอร์โทร |
| GET | `/revenue?view=day&m=` · `?view=month&y=` | revenue | รายได้รายวันในเดือน / รายเดือนในปี + รายการจอง · view=day มี `receipts:[{day,code,name,phone,rooms,status,checkin,checkout,source,room,roomBy:{method:amount},kd,kdBy}]` = รายการรับเงินจริง (ไม่นับการจองที่ยกเลิก) ใช้ทำ CSV รายวัน/ทั้งเดือน |
| GET/PUT | `/settings` | admin | ตั้งค่าระบบจอง (ส่งเฉพาะฟิลด์ที่แก้) · ช่องทางรับเงิน `payPromptpay`/`payBank` (true/false, ต้องเปิดอย่างน้อย 1 · ช่องที่เปิดต้องกรอกครบ) · null = อัตโนมัติตามที่กรอกไว้ · เว็บจอง/อีเมล/LINE แสดงเฉพาะช่องที่เปิด |
| POST/DELETE | `/settings/logo` | admin | โลโก้ที่พัก `{image}` (data URL) · เว็บจอง อีเมล และใบเสร็จถ้าไม่มีตราใบเสร็จ |
| POST/DELETE | `/settings/doc-logo` | admin | ตรา/โลโก้บนใบเสร็จโดยเฉพาะ (`invoice.logo`) · ใบเสร็จแสดงโลโก้เดียว: ตรานี้ก่อน ไม่มีจึงใช้โลโก้ที่พัก |
| POST/DELETE | `/settings/bank-qr` | admin | รูป QR ของบัญชีธนาคาร (`bankQr`, ไม่บังคับ) · แสดงให้ลูกค้าเฉพาะเมื่อเปิดใช้เลขบัญชี (เว็บจอง อีเมล และการ์ด LINE) |
| GET | `/billing` | admin | ไซซ์ + ราคาต่อระยะเวลา + ประวัติชำระ |
| POST | `/billing/payments` | admin | แนบสลิปค่าแพ็กเกจ `{planId,slip}` |
| GET/POST | `/users` | admin | รายการ / สร้าง Operator · `perms.admin:true` = สิทธิ์เต็ม ให้/ถอนได้เฉพาะเจ้าของ (`canFull`) |
| PATCH | `/users/:id` | admin | แก้ไข / เปิด-ปิดใช้งาน · ผู้ใช้สิทธิ์เต็มแก้ได้เฉพาะเจ้าของ |

## Super Admin — `/api/admin` (role: super)

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/dashboard` | ภาพรวมแพลตฟอร์ม |
| GET | `/tenants?status&q` | รายชื่อที่พัก |
| GET/PATCH | `/tenants/:id` | รายละเอียด / ระงับ-เปิดใช้งาน `{enabled}` |
| POST | `/tenants/:id/days` | เพิ่ม/ลดวัน `{days,reason}` |
| POST | `/tenants/:id/impersonate` | ขอ token เข้าใช้ในนามเจ้าของที่พัก |
| GET | `/payments?status` | สลิปค่าแพ็กเกจ |
| POST | `/payments/:id/approve` | อนุมัติ → ต่ออายุอัตโนมัติ |
| POST | `/payments/:id/reject` | ปฏิเสธ `{reason}` |
| GET/PUT | `/plans` | `{pricing:{sizes,discounts,showPeriods,features},trialDays,platformPay}` |
| GET | `/users?role&q` | ผู้ใช้ทั้งหมด (Admin + Operator ทุกที่พัก) |
| POST | `/users/:id/impersonate` | เข้าใช้งานในนามผู้ใช้ |
| PATCH | `/users/:id` | เปิด/ปิดใช้งาน Operator `{active}` |
| POST | `/users/:id/reset-password` | สร้างรหัสผ่านใหม่แบบสุ่ม (แสดงครั้งเดียว) |
| GET/POST | `/supers` | รายชื่อ / เพิ่ม Super Admin `{email,name,password?}` (ไม่ใส่รหัส = สุ่มให้ แสดงครั้งเดียว) |
| PATCH/DELETE | `/supers/:id` | ปิด-เปิด `{active}` / ลบ (ทำกับบัญชีตัวเองไม่ได้) |
| POST | `/supers/:id/reset-password` | สุ่มรหัสใหม่ให้ Super Admin คนอื่น |
| GET | `/revenue?view=day&m` · `month&y` · `all` | รายได้ค่าแพ็กเกจ รายวัน / รายเดือน / รายปี |

## แพ็กเกจ S / M / L (`PlatformConfig.pricing`)

- ค่าเริ่มต้นและการคำนวณอยู่ที่ `backend/src/services/pricing.js` · ยังไม่เคยบันทึก (null) = ใช้ค่าเริ่มต้น · แก้ที่ Super Admin → แพ็กเกจและบัญชีรับเงิน
- `price` = บาทต่อเดือน · `null` = ยังไม่ประกาศราคา (หน้าแรกขึ้น "แจ้งราคาเร็ว ๆ นี้" และชำระไม่ได้)
- รหัสแพ็กเกจ `ไซซ์-ระยะเวลา` เช่น `s-m1`, `m-m6`, `l-y1` · ยอด = ราคาต่อเดือน × เดือน − ส่วนลด (ปัดเป็นบาท) · รหัสเดิม `m1/m6/y1` ใช้แสดงประวัติและอนุมัติสลิปเก่าเท่านั้น
- `vat` = VAT % (ค่าเริ่มต้น 7, 0 = ไม่คิด) บวกเพิ่มจากราคาหลังหักส่วนลด ปัดเป็นสตางค์ · `SubscriptionPayment.amount` = ก่อน VAT, `vat` = VAT, ยอดโอน = amount + vat · รายงานรายได้เป็นยอดก่อน VAT และแยก VAT ให้
- `phone` = เบอร์บนปุ่มโทรท้ายหน้าแรก (ว่าง = ไม่แสดงปุ่ม)
- จำนวนการจองต่อเดือนเป็นข้อมูลแสดงผล ระบบยังไม่นับหรือจำกัด

## ภาษา ไทย / English / 中文 (หน้าที่ลูกค้าเห็น)

- หน้าเว็บ: `frontend/src/i18n/` · คีย์ = ข้อความไทยในโค้ด (`t('จอง {0} ห้อง', [n])`) คำแปลใน `dict.js` · ไม่มีคำแปล = แสดงไทย · หลังบ้าน (`/app`, `/admin`) เป็นไทยเสมอ
- เลือกภาษาที่มุมบน (จำใน localStorage) หรือเปิดลิงก์ที่มี `?lang=en` / `?lang=zh`
- หน้าเว็บส่ง `Accept-Language: th|en|zh` ตรงตัว → ข้อความแจ้งข้อผิดพลาด ชื่อห้อง เงื่อนไข ฯลฯ กลับมาเป็นภาษานั้น (ค่าอื่น = ไทย) · คำแปลฝั่ง API อยู่ที่ `backend/src/lib/i18nDict.js`
- ภาษาตอนจองเก็บใน `Booking.notify.lang` → อีเมล/LINE ของการจองนั้นใช้ภาษาเดียวกัน (การจองเดิมและ Walk-in = ไทย)
- ข้อความที่ที่พักพิมพ์เอง: `settings.i18n = { en: { name, welcome, address, terms, labels: {ชื่อเงินประกัน: คำแปล}, rooms: {typeId: {name, desc}} }, zh: {…} }` (PUT `/api/owner/settings` แทนที่ทั้งชุด · ช่องว่าง = ไทย · จีนที่ว่างใช้อังกฤษก่อนถ้ามี)
- ใบเสร็จ / ใบกำกับภาษี และข้อมูลที่บันทึกในการจองเป็นไทยเสมอ

## เงื่อนไขการจอง และลิงก์แผนที่ (`settings.terms`, `settings.mapUrl`)

- **เงื่อนไขการจอง** = ข้อยกเลิกฟรี (`cancelDays`) + `terms` ที่ที่พักพิมพ์เอง แยกเป็นข้อ ๆ ด้วย `termsList` (`backend/src/lib/terms.js` · หน้าเว็บใช้ตรรกะเดียวกันใน `utils/format.js`): แยกตามบรรทัด (บรรทัดเดียว = แยกที่ " - ") · ตัดเครื่องหมายนำหน้า `- • * 1. 1)` · ตัดบรรทัดหัวข้อ เช่น "เงื่อนไขเพิ่มเติม" หรือที่ลงท้ายด้วย ":"
- แสดงที่: หน้าจอง (ก่อนยอมรับเงื่อนไข) · หน้า "การจองของฉัน" (ยกเว้นยกเลิกแล้ว) · ข้อความแจ้งลูกค้าทางอีเมล/LINE เหตุการณ์ created, slip, confirmed, reminder, lookup, resend, changed (ไม่แสดงใน cancelled, expired, doc)
- **`mapUrl`** (PUT `/api/owner/settings`, ต้องขึ้นต้น http(s)://, สูงสุด 500 ตัวอักษร, ว่าง = ไม่มี) · ส่งออกใน `publicSettings` · ลูกค้าเห็นปุ่ม "เปิดแผนที่" ในหน้า "การจองของฉัน" และท้ายเว็บจอง · อีเมล = ปุ่ม "เปิดแผนที่ที่พัก" ท้ายอีเมล · LINE = ปุ่มในการ์ด · ข้อความธรรมดา = บรรทัด "แผนที่: …" · ไฟล์ปฏิทิน (.ics) ใส่ลิงก์ในรายละเอียด · ไม่ส่งในข้อความยกเลิก/หมดเวลา

## ยอดจาก OTA (`Booking.ota`)

- `{channel, ref, mode, gross, net}` · `gross` = ลูกค้าจ่ายใน OTA · `net` = ที่พักได้รับจริง (null = ยังไม่รู้) · ค่าบริการ `fee` = gross − net
- สร้างพร้อมการจองได้ที่ POST `/bookings {otaPay:{…}}` (admin) · ค่าห้องรวม = `gross` แบ่งตามราคาห้อง · ใส่ส่วนลดคู่กันไม่ได้
- `prepaid` = มีรายการชำระ `{kind:'ota', via: channel, amount: gross}` ไม่ต้องเก็บค่าห้องอีก (เหลือเงินประกันและรายการเสริม) · `hotel` = เก็บเงินที่ที่พักตามปกติ
- รายได้ (ยอดจอง) = ยอดรวม − `fee` · รับเงินจริงของรายการ `kind:'ota'` = `net` (ยังไม่รู้ = 0) · `/revenue` และ `/dashboard` มี `fee` และ `ota {n, gross, fee, wait}`
- ลูกค้าไม่เห็น `ota` · ใบเสร็จแสดงยอดเต็มและ "ชำระผ่าน …" ไม่แสดงค่าบริการ
- เลื่อนวัน = คงราคาเดิม · อยู่ต่อ = คืนที่เพิ่มเก็บที่ที่พัก · เอาห้องออก = ต้องแก้ยอด OTA เอง

## ห้องรายเดือน — `/api/owner/leases` (ตาราง `Lease`, `LeaseBill`, `LeasePhoto`)
ห้องที่มีสัญญา = ปิดขายรายวันอัตโนมัติ (เว็บจอง หน้าเคาน์เตอร์ และปฏิทินที่ส่ง OTA) ตั้งแต่ `start` จนถึงวันย้ายออก · `end` ใช้เตือนว่าครบสัญญา ไม่ได้เปิดห้องเอง · การคำนวณอยู่ใน `services/leases.js`

บิลเดือน M = ค่าเช่าของเดือน M + ค่าน้ำ/ไฟที่ใช้มาจนถึงวันจด · บิลแรกของผู้เช่าใหม่คิดค่าเช่าตามจำนวนวันและออกให้ตอนทำสัญญา · ปัดเป็นบาทเต็มทุกรายการ · เงินประกันไม่นับเป็นรายได้ จนกว่าจะหักตอนย้ายออก

| Method | Path | สิทธิ์ | ใช้ทำ |
|---|---|---|---|
| GET | `/?m=YYYY-MM` · `/contracts` · `/:id` | leases | บิลของเดือน + ห้องที่รอจดมิเตอร์ · รายการสัญญา · รายละเอียด (เลขบัตรและรูปเห็นเฉพาะ admin) |
| GET | `/rooms?start=` | admin | ห้องที่ทำสัญญาได้ (`busy` = เหตุผลที่ไม่ว่าง) |
| POST | `/` | admin | ทำสัญญา `{roomId, name, phone, idcard?, start, end?, rent, dueDay, water, elec, fees, meter, deposit, depositPaid, depositMethod, depositSlip?, photos?, old?, from?}` · water/elec = `{mode:'meter'\|'flat'\|'none', rate, flat}` · `old` = ผู้เช่าอยู่มาก่อน เริ่มออกบิลเดือน `from` · `own` = รหัสการจองรายวันที่พักอยู่ตอนนี้และเป็นของผู้เช่าคนนี้ (ทำสัญญาทับได้) |
| PUT | `/:id` | admin | แก้/ต่อสัญญา (ส่งเฉพาะช่องที่แก้) · ราคาใหม่มีผลกับบิลที่ออกหลังจากนี้ |
| POST | `/:id/deposit` · `/:id/notice` · `/:id/settle` · `/:id/cancel` | admin | รับเงินประกัน · แจ้งย้ายออก `{out}` · ปิดสัญญา `{out, water, elec, adds, back, method, slip, preview?}` · ยกเลิกสัญญาที่ทำผิด (ยังไม่มีเงินเข้า) |
| POST/DELETE | `/:id/photos` · `/:id/photos/:pid` | admin | รูปบัตร/สัญญา (ลิงก์มีลายเซ็น `/api/public/leasephotos/:id/:sig`) |
| POST | `/bills` | leases | ออกบิลหลายห้อง `{month, rows:[{leaseId, water:{prev?,cur}, elec:{prev?,cur}, adds?}]}` · ผิดห้องเดียวไม่ออกทั้งชุด · ต้องออกเรียงเดือน |
| PUT/DELETE | `/bills/:bid` | leases | แก้บิล (ก่อนออกใบเสร็จ) · ลบบิลล่าสุดที่ยังไม่รับเงิน |
| POST | `/bills/:bid/pay` | leases + payments | รับเงิน `{amount, method, slip?}` · `DELETE /bills/:bid/pays/:pid` (admin) ลบรายการที่บันทึกผิด |
| POST | `/bills/:bid/docs` | leases + docs | ใบเสร็จ (เลขรันชุดเดียวกับการจอง ไม่มี VAT) `{preview?}` · เปิดที่หน้า `/doc/rent-<billId>/<เลขที่>` |
| POST | `/:id/line-link` · `/:id/line-send` | leases | สร้างลิงก์ให้ผู้เช่าเชื่อม LINE `{reset?}` (ใช้ได้ครั้งเดียว กติกาเดียวกับการจอง) · ส่งข้อความอีกครั้ง พร้อมบิลที่ค้าง |
| POST | `/bills/:bid/line` | leases | ส่งบิลนี้ทาง LINE |

**LINE ของผู้เช่า** (`services/leaseLine.js`): เก็บใน `Lease.notify` · เชื่อมแล้วระบบส่งเองเมื่อออกบิล รับเงิน และออกใบเสร็จ (ส่งไม่ได้ก็ยังบันทึกงานสำเร็จ และบอกใน `message`) · บันทึกข้อความใน `OutboxMessage` (`ev` = `rent_link` / `rent_bill` / `rent_paid` / `rent_doc`, `code` = เลขสัญญา) · ลิงก์ใบเสร็จของผู้เช่า `/h/:slug/doc/rent-<billId>-<ลายเซ็น>/<เลขที่>` · สรุปปิดสัญญาไม่ส่งอัตโนมัติ

`GET /revenue` และ `/dashboard` ส่ง `lease` แยกจากยอดรายวัน: `billed` ยอดบิล · `received` เงินที่รับ · `dep` หักจากเงินประกัน · `due` ค้างจ่าย

## สรุปเงินรายวัน

นับตามวันที่บันทึกรับ/คืนเงิน รวมห้องรายเดือน · `pays[]`, `keyDep.collect/refund`, `deposit.collect/settle` เก็บ `time`, `by` · จ่ายผ่าน OTA แยกไว้ ไม่รวมยอด

ยกเลิกแบบคืนเงิน: `POST /bookings/:id/op {op:'cancel', refund:{how, slip}}` · `how` = วิธีคืน, `wait` (ยังไม่ได้คืน), `void` (ไม่มีเงินเข้าจริง) · ผลเก็บใน `hist[].out` (`services/refunds.js`) · คืนส่วนที่ชำระเกิน: `pays[].amount` ลดลงและจดใน `pays[].back` (ยอดที่รับวันนั้น = `amount + back`)

## ราคาลดในเว็บจอง

คืนที่ตั้งราคารายวันต่ำกว่าราคาปกติของคืนนั้น (ศ.–ส. เทียบกับราคา ศ.–ส.) = ลดราคา · `GET /sites/:slug` ส่ง `roomTypes[].now {price, full}` (คืนนี้ลด) · `/availability` ส่ง `full` · `POST /holds` ส่ง `lines[].full`, `nightly[].full`, `saved` · `full` = ราคาปกติ · ราคาที่ตั้งสูงกว่าปกติ (เทศกาล) ไม่นับเป็นส่วนลด

## รายการเสริม (`settings.extras`, `Booking.extras`)

- เมนู (PUT `/api/owner/settings {extras:[…]}`): `{id, name, desc, price, per, max, show, active}` · `active:false` = ของหมด/ปิด ลูกค้าเลือกไม่ได้ · `show:false` = ลูกค้าไม่เห็น Admin เพิ่มให้
- ลูกค้าเลือกตอนจอง: เก็บชื่อและราคาไว้กับการล็อกห้อง (`hold.draft.addons`) · ที่พักปิดหรือแก้ราคาระหว่างนั้น การจองที่เลือกไว้แล้วใช้ราคาเดิม
- ในการจอง: `{id,key,name,price,per,qty,amount,room,at,by}` · `room` = ห้องที่ขอ อยู่ในบิลของห้องนั้น (null = รายการเก่าที่ยังไม่ระบุห้อง อยู่ในบิลของห้องแรก)
- ยอดรวม = ค่าห้อง − ส่วนลด + รายการเสริม (ส่วนลดคิดเฉพาะค่าห้อง) · รายการต่อคืนคิดใหม่เมื่อเลื่อนวัน/อยู่ต่อ · เอาห้องออก = รายการของห้องนั้นออกด้วย
- ระบบไม่นับสต็อก (เปิด/ปิดเอง) · คำแปลชื่อ: `settings.i18n.<lang>.labels`

## ข้อมูลบัตรผู้เข้าพัก (`settings.guestId`)

`required` (ค่าเริ่มต้น) · `optional` · `off` — ตั้งในแท็บนโยบายการจอง (`PUT /settings {guestId}`) · รายละเอียดการจองและรายการแขกส่ง `guestId` มาให้หน้าเช็คอินซ่อน/แสดงช่องบัตร · ข้อมูลบัตรที่บันทึกไว้ก่อนหน้าไม่ถูกลบ

## จองข้ามคืน (`settings.lateUntil`)

- ตั้งใน **ตั้งค่าระบบจอง → นโยบายการจอง**: `''` (ไม่รับ) หรือ `01:00`–`06:00` · ที่พักที่สมัครใหม่ได้ `03:00` · ที่พักเดิมเป็น `''` จนกว่า Admin จะเปิดเอง
- หลังเที่ยงคืนจนถึงเวลานั้น ลูกค้ายังจองเช็คอิน "เมื่อวาน" ได้ เช่น 13 ธ.ค. 01:30 → พักคืน 12 ธ.ค. เช็คเอาท์ 13 ธ.ค. ตามเวลาเช็คเอาท์ปกติ
- ตรวจทุกขั้น: ค้นหาห้องว่าง · ล็อกห้อง · ยืนยันการจอง (เปิดหน้าค้างแล้วกดหลังเวลาปิด → ได้ข้อความ "เลยเวลารับจองคืนวันที่ … แล้ว")
- การจองที่ `createdAt > checkin` ได้ `lateIn: true` · ข้อความถึงลูกค้า (อีเมล/LINE/หน้าการจอง) แสดง "เข้าพักได้ทันที" แทนเวลาเช็คอิน
- แดชบอร์ด "เช็คอินวันนี้" รวมแขกคืนเมื่อวานที่ยังไม่มาถึง ระหว่างช่วงจองข้ามคืน และแขกที่จองหลังเที่ยงคืนตลอดวัน
- ทดสอบในเครื่อง: ใส่ `FAKE_NOW=2026-12-13T01:30` ใน `backend/.env` (ไม่มีผลเมื่อ `NODE_ENV=production`)

## การเก็บรูปสลิป (ลดข้อมูลที่ดึงจากฐานข้อมูล)
- ส่งสลิปเข้ามาเป็น data URL เหมือนเดิม · ตอนบันทึกการจอง (`db.js` → `services/slips.js`) รูป JPG/PNG/WEBP ถูกย้ายไปเก็บในตาราง `Photo` (id สุ่ม ขึ้นต้น `s_`) และในแถวการจองเก็บแค่ `photo:<id>` ทุกช่อง: `slip` · `pays[].slip` · `keyDep.collect.slip` · `keyDep.refund.slip`
- ตอนส่งออก แปลงเป็น URL `GET /api/public/photos/:id` (สลิป = `Cache-Control: private` · รูปห้อง/โลโก้ = cache ที่ CDN ได้ 1 ปี)
- `loadCtx` (ห้องว่าง · ถูกเรียกแทบทุกคำขอ) ไม่ดึง slip / pays / docs / hist / keyDep / taxReq / notify
- ย้ายสลิปเก่า: `node scripts/migrate-slips.js` (ดูอย่างเดียว) · `--apply` (ย้ายจริง รันซ้ำได้) · ฐานข้อมูลจริง: `npm run remote:run -- scripts/migrate-slips.js --apply`
- `GET /dashboard` และ `GET /bookings` ไม่ดึงการจองทั้งหมดแล้ว: ภาพรวม = เข้า/ออกวันนี้ + นับตามสถานะ (groupBy) + รอคืนเงินประกัน (กรอง `keyDep.status` ในฐานข้อมูล ด้วย `jsonPath()` ใน `db.js`) + ยอดขาย 6 เดือน · รายการ = กรองช่วงวัน/เดือนในฐานข้อมูล ดึงคอลัมน์เล็กเพื่อนับ/ค้นหา/เรียง แล้วดึงเต็มเฉพาะ 20 รายการของหน้านั้น (ไม่ดึง docs / notify / taxReq)
- รูปบัตร/พาสปอร์ต: รายละเอียดการจองส่ง `idPhotos[].src` เป็นลิงก์ `GET /api/public/idphotos/:id/:sig` (ไม่ฝังรูป) · `sig` = HMAC ของ id ด้วย `JWT_SECRET` (ผิด = 404) · `Cache-Control: private` 1 ปี · เปลี่ยน `JWT_SECRET` = ลิงก์เดิมใช้ไม่ได้ แต่เปิดการจองใหม่ได้ลิงก์ใหม่
