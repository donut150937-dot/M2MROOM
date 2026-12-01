import { PrismaClient } from '@prisma/client';

// ใช้ PrismaClient ตัวเดียวทั้งแอป
export const prisma = new PrismaClient();
