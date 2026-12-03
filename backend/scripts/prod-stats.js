// สรุปข้อมูลในฐานข้อมูล (อ่านอย่างเดียว ไม่แก้อะไร)
// ใช้: npm run remote:run -- scripts/prod-stats.js
import '../src/config.js';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const models = ['tenant', 'user', 'roomType', 'room', 'priceOverride', 'block', 'booking', 'bookingItem', 'photo', 'hold', 'subscriptionPayment', 'outboxMessage', 'plan', 'platformConfig'];
const counts = {};
for (const m of models) counts[m] = await prisma[m].count();
console.log('จำนวนแถว:', JSON.stringify(counts));
const tenants = await prisma.tenant.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, name: true, slug: true, createdAt: true, _count: { select: { bookings: true, users: true, roomTypes: true } } } });
console.log('\nที่พัก:');
for (const t of tenants) console.log(`- ${t.slug} | ${t.name} | สร้าง ${new Date(t.createdAt).toISOString().slice(0, 10)} | ผู้ใช้ ${t._count.users} · หมวดห้อง ${t._count.roomTypes} · การจอง ${t._count.bookings}`);
const roles = await prisma.user.groupBy({ by: ['role'], _count: true });
console.log('\nผู้ใช้ตามบทบาท:', roles.map((r) => `${r.role}=${r._count}`).join(', '));
const supers = await prisma.user.findMany({ where: { role: 'super' }, select: { email: true, createdAt: true } });
console.log('Super Admin:', supers.map((u) => u.email + ' (' + new Date(u.createdAt).toISOString().slice(0, 10) + ')').join(', '));
await prisma.$disconnect();
