// เชื่อมต่อ LINE ระหว่างจอง โดยไม่ทำให้การจองหาย
//   ก่อนไปหน้า LINE: บันทึกข้อมูลที่กรอก + holdKey (ห้องที่ล็อกไว้) ลง localStorage
//   LINE เสร็จ → หน้า /line-done เขียนผลลง localStorage → หน้าจองที่เปิดค้างไว้ได้รับทันที (storage event)
//   ถ้าหน้า LINE เปิดเป็นแท็บใหม่/หน้าเดิม → /line-done พากลับหน้าจอง แล้วหน้าจองดึงข้อมูลคืน
export const LINE_RESULT = 'hotelhub_line_result';
const DRAFT = 'hotelhub_book_draft';
const HOLD = 'hotelhub_hold';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว */ } };

export function saveDraft(slug, path, f) {
  let holdKey = '';
  try { holdKey = sessionStorage.getItem(HOLD) || ''; } catch { /* ไม่มี sessionStorage */ }
  const { lineToken, ...rest } = f; // eslint-disable-line no-unused-vars
  write(DRAFT, { slug, path, f: rest, holdKey, at: Date.now() });
}

// ข้อมูลที่กรอกไว้ของหน้าจองนี้ (ภายใน 40 นาที) · ตั้ง holdKey เดิมให้แท็บนี้ เพื่อใช้ห้องที่ล็อกไว้ต่อ
export function takeDraft(slug, path) {
  const d = read(DRAFT);
  if (!d || d.slug !== slug || d.path !== path || Date.now() - d.at > 40 * 60000) return null;
  if (d.holdKey) { try { sessionStorage.setItem(HOLD, d.holdKey); } catch { /* ignore */ } }
  return d;
}

// ผลการเชื่อมต่อ LINE ของที่พักนี้ (ภายใน 30 นาที)
export function lineResult(slug) {
  const r = read(LINE_RESULT);
  return r && r.slug === slug && Date.now() - r.at < 30 * 60000 ? r : null;
}
export const saveLineResult = (r) => write(LINE_RESULT, { ...r, at: Date.now() });
// แจ้งผลครั้งเดียว (เพิ่งกลับมาจากหน้า LINE ภายใน 1 นาที) → true ถ้ายังไม่เคยแจ้ง
export function firstNotice(slug) {
  const r = lineResult(slug);
  if (!r || r.shown || Date.now() - r.at > 60000) return null;
  write(LINE_RESULT, { ...r, shown: true });
  return r;
}

export function clearLineState() {
  try { localStorage.removeItem(DRAFT); localStorage.removeItem(LINE_RESULT); } catch { /* ignore */ }
}
