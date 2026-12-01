// ข้อผิดพลาดที่ส่งกลับให้ฝั่งเว็บ: { error: "ข้อความ" } พร้อม HTTP status
export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const notFound = (msg = 'ไม่พบข้อมูล') => new HttpError(404, msg);
export const forbidden = (msg = 'ไม่มีสิทธิ์เข้าถึงส่วนนี้') => new HttpError(403, msg);

// ห่อ handler แบบ async ให้ส่ง error ไปที่ error middleware
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function str(v, max = 500) { return String(v ?? '').trim().slice(0, max); }
export function int(v, def = 0) { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : def; }
