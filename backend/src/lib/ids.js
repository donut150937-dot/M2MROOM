import { randomBytes, randomInt } from 'node:crypto';

export function uid(prefix = '') { return prefix + randomBytes(5).toString('hex'); }
export function bookingCode() { return 'BK' + randomInt(100000, 1000000); }
// token ลิงก์ "การจองของฉัน" — ต้องเดายาก
export function bookingToken() { return randomBytes(16).toString('hex'); }
