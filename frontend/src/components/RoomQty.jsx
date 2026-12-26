// เลือกว่าห้องไหนขอกี่ชิ้น: ปุ่ม − จำนวน + ต่อห้อง (รายการเสริม · ใช้ทั้งหน้าจองของลูกค้าและหลังบ้าน)
// rooms = [{ id, name, sub }] · value = { [id]: จำนวน } · max = สูงสุดรวมทุกห้อง
import { t } from '../i18n/index.js';

export default function RoomQty({ rooms, value, onChange, max = 99, disabled }) {
  const total = rooms.reduce((a, r) => a + (value[r.id] || 0), 0);
  return (
    <div className="rqty">
      {rooms.map((r) => {
        const n = value[r.id] || 0;
        return (
          <div key={r.id} className={'rq' + (n ? ' on' : '')}>
            <span style={{ minWidth: 0 }}><b>{r.name}</b>{r.sub && <span className="muted sm" style={{ display: 'block' }}>{r.sub}</span>}</span>
            <span className="rqb">
              <button type="button" aria-label={t('ลดจำนวน {0}', [r.name])} disabled={disabled || !n} onClick={() => onChange(r.id, n - 1)}>−</button>
              <b aria-live="polite">{n}</b>
              <button type="button" aria-label={t('เพิ่มจำนวน {0}', [r.name])} disabled={disabled || total >= max} onClick={() => onChange(r.id, n + 1)}>+</button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
