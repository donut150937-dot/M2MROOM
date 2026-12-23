// รูปแบบวันที่/ป้ายสถานะตามภาษาที่ลูกค้าเลือก (ชื่อฟังก์ชันเดียวกับ utils/format.js ซึ่งเป็นไทยเสมอ ใช้ในหลังบ้านและเอกสาร)
import * as F from '../utils/format.js';
import { curLang, t } from './index.js';

export { iso, parse, todayIso, addDays, diffDays, hhmm, money, PROPERTY_TYPES } from '../utils/format.js';

const EM = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ZW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// ไทยใช้ พ.ศ. · อังกฤษ/จีนใช้ ค.ศ.
export function th(s) {
  const l = curLang();
  if (l === 'th' || !s) return F.th(s);
  const d = F.parse(s);
  return l === 'en' ? `${d.getDate()} ${EM[d.getMonth()]} ${d.getFullYear()}` : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
export function thShort(s) {
  const l = curLang();
  if (l === 'th') return F.thShort(s);
  const d = F.parse(s);
  return l === 'en' ? `${d.getDate()} ${EM[d.getMonth()]}` : `${d.getMonth() + 1}月${d.getDate()}日`;
}
export const wd = (i) => ({ th: F.WD, en: EW, zh: ZW })[curLang()][i];
export const pm = (k) => t(F.PM[k] || '');
export const discText = (z) => (z ? (z.type === 'pct' ? `${z.value}%` : t('{0}/ห้อง/คืน', [F.money(z.value)])) : '');
export const floorTxt = (f) => (/^\d+$/.test(f) ? t('ชั้น {0}', [f]) : f);
export const kdBreak = (items, n) => (items || []).map((i) => i.label + ' ' + (i.per === 'booking' ? t('{0}/การจอง', [F.money(i.unit)]) : n > 1 ? t('{0} × {1} ห้อง', [F.money(i.unit), n]) : t('{0}/ห้อง', [F.money(i.unit)]))).join(' + ');
