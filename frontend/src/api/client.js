// ตัวเรียก REST API กลาง — ทุกหน้าคุยกับ backend ผ่านไฟล์นี้
// แนบ JWT อัตโนมัติ · ตอบกลับเป็น JSON · error จะ throw เป็น ApiError พร้อมข้อความภาษาไทยจาก backend
import { curLang, t } from '../i18n/index.js';
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';
const TOKEN_KEY = 'hotelhub_token';

export class ApiError extends Error {
  constructor(status, message, data) { super(message); this.status = status; this.data = data; }
}

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

async function request(method, path, body, { auth = true } = {}) {
  const headers = { Accept: 'application/json', 'Accept-Language': curLang() }; // ข้อความจาก backend ตามภาษาที่ลูกค้าเลือก (หลังบ้าน = ไทย)
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth ? tokenStore.get() : null;
  if (token) headers.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, t('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, data.error || t('เกิดข้อผิดพลาด'), data);
  }
  return data;
}

// URL ของ API (ใช้เปิด popup LINE Login ฯลฯ)
export const apiUrl = (path) => BASE + path;
// URL รูปห้อง: รูปที่อัปโหลดเปิดผ่าน API · รูปตัวอย่างเก่าเป็น data URL
export const photoUrl = (p) => (p?.url ? p.url : `${BASE}/public/photos/${p?.id}`);

// สร้าง query string โดยตัดค่าว่างทิ้ง
export function qs(params) {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
}

export const api = {
  get: (path, opts) => request('GET', path, undefined, opts),
  post: (path, body = {}, opts) => request('POST', path, body, opts),
  put: (path, body = {}, opts) => request('PUT', path, body, opts),
  patch: (path, body = {}, opts) => request('PATCH', path, body, opts),
  del: (path, opts) => request('DELETE', path, undefined, opts),
};
