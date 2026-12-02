// เลือกช่วงเวลา: รายวัน / รายเดือน / (รายปี) / ทั้งหมด + ปุ่มเลื่อนก่อน-ถัดไป
// value: { view, d, m, y } · onChange(patch) · views: [['day','รายวัน'], ...] · today: 'YYYY-MM-DD'
import { addDays, monthShift, thMonth } from '../utils/format.js';

export default function PeriodNav({ value, onChange, views, today }) {
  const { view, d, m, y } = value;
  const seg = (
    <div className="seg" role="group" aria-label="ช่วงเวลา">
      {views.map(([k, l]) => <a key={k} href="#" className={view === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); onChange({ view: k }); }}>{l}</a>)}
    </div>
  );
  let nav = null;
  if (view === 'day') nav = <>
    <button type="button" className="btn sec sm" onClick={() => onChange({ d: addDays(d, -1) })} aria-label="วันก่อน">←</button>
    <input type="date" value={d} onChange={(e) => e.target.value && onChange({ d: e.target.value })} aria-label="เลือกวัน" style={{ width: 'auto', minHeight: 36 }} />
    <button type="button" className="btn sec sm" onClick={() => onChange({ d: addDays(d, 1) })} aria-label="วันถัดไป">→</button>
    {d !== today && <button type="button" className="btn ghost sm" onClick={() => onChange({ d: today })}>วันนี้</button>}
  </>;
  else if (view === 'month') nav = <>
    <button type="button" className="btn sec sm" onClick={() => onChange({ m: monthShift(m, -1) })} aria-label="เดือนก่อน">←</button>
    <b style={{ minWidth: 110, textAlign: 'center' }}>{thMonth(m)}</b>
    <button type="button" className="btn sec sm" onClick={() => onChange({ m: monthShift(m, 1) })} aria-label="เดือนถัดไป">→</button>
    {m !== today.slice(0, 7) && <button type="button" className="btn ghost sm" onClick={() => onChange({ m: today.slice(0, 7) })}>เดือนนี้</button>}
  </>;
  else if (view === 'year') nav = <>
    <button type="button" className="btn sec sm" onClick={() => onChange({ y: String(+y - 1) })} aria-label="ปีก่อน">←</button>
    <b style={{ minWidth: 80, textAlign: 'center' }}>ปี {+y + 543}</b>
    <button type="button" className="btn sec sm" onClick={() => onChange({ y: String(+y + 1) })} aria-label="ปีถัดไป">→</button>
    {y !== today.slice(0, 4) && <button type="button" className="btn ghost sm" onClick={() => onChange({ y: today.slice(0, 4) })}>ปีนี้</button>}
  </>;
  return <div className="row between" style={{ marginBottom: 14 }}>{seg}<div className="row" style={{ gap: 6 }}>{nav}</div></div>;
}
