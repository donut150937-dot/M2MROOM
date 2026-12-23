// ภาษาของหน้าที่ลูกค้าเห็น: ไทย (ค่าเริ่มต้น) · English · 中文 (ตัวย่อ)
//   t('จอง {0} ห้อง', [n])      → ข้อความ (string)
//   tx('จอง {0} ห้อง', [<b/>])  → เหมือน t แต่แทรก element ของ React ได้
// คีย์ = ข้อความไทย · คำแปลอยู่ใน dict.js · ไม่มีคำแปล = แสดงภาษาไทย
// {0#night|nights} ในคำแปล = "1 night" / "2 nights"
// หลังบ้าน (/app, /admin, /doc) เป็นภาษาไทยเสมอ แม้ใช้ component เดียวกัน
import { createElement, Fragment, useSyncExternalStore } from 'react';
import { DICT } from './dict.js';

export const LANGS = [['th', 'ไทย', 'TH'], ['en', 'English', 'EN'], ['zh', '中文', '中文']];
export const HTML_LANG = { th: 'th', en: 'en', zh: 'zh-CN' };
const KEY = 'hotelhub_lang';
const ok = (l) => LANGS.some((x) => x[0] === l);

let chosen = 'th';
try { const v = localStorage.getItem(KEY); if (ok(v)) chosen = v; } catch { /* โหมดส่วนตัว */ }
// ลิงก์ที่ระบุภาษา เช่น /h/slug?lang=en (ใช้ในอีเมล/LINE และที่พักแชร์เองได้) → จำไว้ แล้วเอาออกจาก URL
try {
  const u = new URL(window.location.href), l = u.searchParams.get('lang');
  if (l) {
    if (ok(l)) { chosen = l; localStorage.setItem(KEY, l); }
    u.searchParams.delete('lang');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }
} catch { /* ignore */ }

const listeners = new Set();
const isGuest = () => !/^\/(app|admin|doc)(\/|$)/.test(window.location.pathname);
export const curLang = () => (isGuest() ? chosen : 'th');
export function setLang(l) {
  if (!ok(l) || l === chosen) return;
  chosen = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  listeners.forEach((f) => f());
}
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const useLang = () => useSyncExternalStore(subscribe, curLang);

// หาคำแปล (ช่องว่างหน้า/หลังคงเดิม)
function lookup(key, lang) {
  if (lang === 'th') return key;
  const k = key.trim(), v = DICT[k]?.[lang === 'en' ? 0 : 1];
  return v === undefined ? key : key.slice(0, key.indexOf(k)) + v + key.slice(key.indexOf(k) + k.length);
}
const SLOT = /\{(\d+)(?:#([^|}]*)\|([^}]*))?\}/g;
const plural = (v, one, many) => (Number(v) === 1 ? `${v} ${one}` : `${v} ${many}`);

export function t(key, args = []) {
  return lookup(String(key ?? ''), curLang()).replace(SLOT, (_, i, one, many) => (one === undefined ? String(args[i] ?? '') : plural(args[i], one, many)));
}
export function tx(key, args = []) {
  const s = lookup(key, curLang()), out = [];
  let pos = 0;
  for (const m of s.matchAll(SLOT)) {
    if (m.index > pos) out.push(s.slice(pos, m.index));
    out.push(m[2] === undefined ? createElement(Fragment, { key: out.length }, args[m[1]]) : plural(args[m[1]], m[2], m[3]));
    pos = m.index + m[0].length;
  }
  if (pos < s.length) out.push(s.slice(pos));
  return out;
}
// ชื่อธนาคารที่ที่พักพิมพ์เอง: "กสิกรไทย" หรือ "ธนาคารกสิกรไทย" แปลได้ทั้งคู่ · ไม่รู้จัก = แสดงตามที่พิมพ์
export const bankTxt = (b) => { const s = String(b || ''), k = s.replace(/^ธนาคาร\s*/, ''), v = t(k); return v === k ? s : v; };
