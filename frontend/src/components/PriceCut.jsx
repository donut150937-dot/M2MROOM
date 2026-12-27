// ราคาลดในเว็บจอง: ราคาปกติขีดฆ่า + ราคาใหม่ + ลดกี่ % · full = ราคาปกติ (เท่ากับ now = ไม่ลด แสดงราคาเดียว)
import { money } from '../i18n/format.js';
import { t } from '../i18n/index.js';

export const cutPct = (full, now) => Math.round(((full - now) / full) * 100);
export const CutTag = ({ full, now }) => (full > now ? <span className="pill cut">{cutPct(full, now) >= 1 ? t('ลด {0}%', [cutPct(full, now)]) : t('ลด {0}', [money(full - now)])}</span> : null);
export const Was = ({ full, now }) => (full > now ? <s className="was" aria-label={t('ราคาปกติ {0}', [money(full)])}>{money(full)}</s> : null);
