// เงื่อนไขการจอง (ข้อ ๆ) และลิงก์แผนที่ของที่พัก — ใช้ทั้งหน้าจองและหน้า "การจองของฉัน"
import { termsList } from '../utils/format.js';
import { t, tx } from '../i18n/index.js';

export const cancelText = (s) => (s.cancelDays > 0 ? t('ยกเลิกฟรีก่อนเข้าพัก {0} วัน', [s.cancelDays]) : t('ไม่สามารถยกเลิก/คืนเงินได้'));
export const mapLink = (s) => (/^https?:\/\/\S+$/i.test(s.mapUrl || '') ? s.mapUrl : '');

export function BookingTerms({ s }) {
  return (
    <div className="sm" style={{ background: 'var(--soft)', borderRadius: 10, padding: '10px 12px' }}>
      <b style={{ display: 'block', marginBottom: 4 }}>{t('เงื่อนไขการจอง')}</b>
      <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4, lineHeight: 1.55, color: 'var(--muted)' }}>
        {[cancelText(s), ...termsList(s.terms)].map((t, i) => <li key={i}>{t}</li>)}
      </ol>
    </div>
  );
}

// ที่อยู่ + ปุ่มเปิดแผนที่ (แสดงเมื่อมีที่อยู่หรือมีลิงก์แผนที่)
export function PlaceBox({ name, s }) {
  const map = mapLink(s);
  if (!map && !s.address) return null;
  return (
    <div className="box row between" style={{ gap: 10, alignItems: 'center' }}>
      <div className="sm" style={{ flex: '1 1 200px' }}><b>{name}</b>{s.address && <div className="muted">{s.address}</div>}{s.phone && <div className="muted">{tx('โทร {0}', [<a href={'tel:' + s.phone.replace(/[^\d+]/g, '')}>{s.phone}</a>])}</div>}</div>
      {map && <a className="btn sec sm" href={map} target="_blank" rel="noreferrer">{t('📍 เปิดแผนที่')}</a>}
    </div>
  );
}
