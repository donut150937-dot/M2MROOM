// ภาษาของข้อความที่ลูกค้าเห็นจาก backend: อีเมล · LINE · ข้อความแจ้งข้อผิดพลาด · ข้อความที่ที่พักพิมพ์เอง
// (คำแปลของหน้าเว็บอยู่ที่ frontend/src/i18n) · ไทยเป็นค่าเริ่มต้น · ไม่มีคำแปล = ภาษาไทย
import { DICT } from './i18nDict.js';
import { th, parse } from './dates.js';

export const LANGS = ['th', 'en', 'zh'];
export const HTML_LANG = { th: 'th', en: 'en', zh: 'zh-CN' };
export const cleanLang = (v) => (LANGS.includes(v) ? v : 'th');
// หน้าเว็บส่ง Accept-Language เป็น th / en / zh ตรงตัว · ค่าอื่น (ที่เบราว์เซอร์ใส่เอง) = ไทย
export const langOf = (req) => cleanLang(req.headers['accept-language']);

const col = (lang) => (lang === 'en' ? 0 : 1);
const fill = (s, args) => s.replace(/\{(\d+)(?:#([^|}]*)\|([^}]*))?\}/g, (_, i, one, many) => (one === undefined ? String(args[i] ?? '') : `${args[i]} ${Number(args[i]) === 1 ? one : many}`));
// const L = tr('en'); L('รหัสการจอง') · L('{0} คืน', [2])
export const tr = (lang) => (key, args = []) => {
  const k = String(key ?? '');
  return fill((lang !== 'th' && DICT[k]?.[col(lang)]) || k, args);
};

const EM = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (lang, d, m, y) => (lang === 'en' ? `${d} ${EM[m]} ${y}` : `${y}年${m + 1}月${d}日`);
export const fmtDate = (lang) => (s) => {
  if (lang === 'th' || !s) return th(s);
  const d = parse(s);
  return dmy(lang, d.getDate(), d.getMonth(), d.getFullYear());
};
// 'YYYY-MM' → ธ.ค. 2569 · Dec 2026 · 2026年12月
export const fmtMonth = (lang) => (m) => { const [y, n] = m.split('-').map(Number); return lang === 'th' ? th(m + '-01').slice(2) : lang === 'en' ? `${EM[n - 1]} ${y}` : `${y}年${n}月`; };
export const bankTxt = (lang, b) => { const s = String(b || ''), k = s.replace(/^ธนาคาร\s*/, ''), v = tr(lang)(k); return v === k ? s : v; };

// ---------- ข้อความแจ้งข้อผิดพลาด: เทียบกับรูปแบบข้อความไทย แล้วแปล (ค่าที่แทรก เช่นวันที่ แปลงตามภาษาด้วย) ----------
const TM = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DATE = new RegExp(`(\\d{1,2}) (${TM.map((m) => m.replace(/\./g, '\\.')).join('|')}) (\\d{4})`, 'g');
const patterns = Object.keys(DICT).filter((k) => /\{\d+\}/.test(k)).map((k) => {
  const idx = [];
  const re = k.split(/\{(\d+)\}/).map((p, i) => { if (i % 2) { idx.push(+p); return '(.*?)'; } return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('');
  return { k, idx, re: new RegExp(`^${re}$`, 's') };
}).sort((a, b) => b.k.length - a.k.length);
export function trMessage(lang, msg) {
  if (lang === 'th' || !msg || !/[\u0E00-\u0E7F]/.test(msg)) return msg;
  if (DICT[msg]) return DICT[msg][col(lang)];
  for (const p of patterns) {
    const m = p.re.exec(msg);
    if (!m) continue;
    const args = [];
    p.idx.forEach((n, i) => { args[n] = m[i + 1].replace(TH_DATE, (_, d, mon, y) => dmy(lang, +d, TM.indexOf(mon), y - 543)); });
    return fill(DICT[p.k][col(lang)], args);
  }
  return msg;
}

// ---------- ข้อความที่ที่พักพิมพ์เอง: settings.i18n = { en: {name, welcome, address, terms, rooms: {[typeId]: {name, desc}}, labels: {[ชื่อเงินประกัน / รายการเสริม]: คำแปล}}, zh: {...} } ----------
// ลำดับ: คำแปลที่ที่พักกรอก → คำแปลของระบบ (ข้อความเริ่มต้น) → ภาษาอังกฤษที่ที่พักกรอก (เฉพาะลูกค้าจีน) → ข้อความไทย
function pick(s, lang, get, thai) {
  if (lang === 'th') return thai;
  const own = get(s.i18n?.[lang] || {}), sys = tr(lang)(thai);
  return own || (sys !== String(thai ?? '') ? sys : (lang === 'zh' && get(s.i18n?.en || {})) || thai);
}
export const siteName = (tenant, s, lang) => pick(s, lang, (o) => o.name, tenant.name);
export const labelTxt = (s, lang) => (label) => pick(s, lang, (o) => o.labels?.[label], label);
export function localSettings(s, lang) {
  if (lang === 'th') return s;
  const lb = labelTxt(s, lang), p = (k) => pick(s, lang, (o) => o[k], s[k]);
  return {
    ...s, welcome: p('welcome'), address: p('address'), terms: p('terms'),
    keyDeposit: { ...s.keyDeposit, items: (s.keyDeposit.items || []).map((i) => ({ ...i, label: lb(i.label) })) },
  };
}
export function localType(x, s, lang) {
  if (lang === 'th') return x;
  const p = (k) => pick(s, lang, (o) => o.rooms?.[x.id]?.[k], x[k]);
  return { ...x, name: p('name'), desc: p('desc') };
}
export function localCtx(ctx, s, lang) {
  if (lang === 'th') return ctx;
  const roomTypes = ctx.roomTypes.map((x) => localType(x, s, lang));
  return { ...ctx, roomTypes, typeById: new Map(roomTypes.map((x) => [x.id, x])) };
}
const txt = (v, n) => String(v ?? '').trim().slice(0, n);
// ค่าจากหน้าตั้งค่า → เก็บเฉพาะช่องที่กรอก
export function cleanI18n(d) {
  const out = {};
  for (const lang of ['en', 'zh']) {
    const v = d?.[lang] || {}, o = {};
    for (const [k, n] of [['name', 120], ['welcome', 300], ['address', 500], ['terms', 3000]]) if (txt(v[k], n)) o[k] = txt(v[k], n);
    const rooms = Object.fromEntries(Object.entries(v.rooms || {}).slice(0, 200).map(([id, r]) => [String(id).slice(0, 60), Object.fromEntries([['name', txt(r?.name, 120)], ['desc', txt(r?.desc, 1000)]].filter((x) => x[1]))]).filter((x) => Object.keys(x[1]).length));
    const labels = Object.fromEntries(Object.entries(v.labels || {}).slice(0, 120).map(([k, x]) => [txt(k, 80), txt(x, 80)]).filter((x) => x[0] && x[1]));
    if (Object.keys(rooms).length) o.rooms = rooms;
    if (Object.keys(labels).length) o.labels = labels;
    if (Object.keys(o).length) out[lang] = o;
  }
  return out;
}
