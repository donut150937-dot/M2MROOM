// ปิดห้องรายห้องเป็นรายวัน (ซ่อม / ทำความสะอาดใหญ่ / เจ้าของใช้เอง)
// ปฏิทินรายเดือน: คลิกเลือกหลายวัน แล้วกด "ปิดห้อง" หรือ "เปิดห้อง" · วันที่มีแขกจองห้องนี้ปิดไม่ได้
// วันที่ผ่านแล้ว: เลือกได้เฉพาะวันที่ปิดอยู่ เพื่อเปิดแล้วบันทึกแขกย้อนหลัง (ปิดย้อนหลังไม่ได้)
import { useEffect, useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Loading, ErrorBox } from '../../components/ui.jsx';
import { th, thShort, thMonth, monthShift, parse, todayIso, WD, floorTxt } from '../../utils/format.js';

const REASONS = ['ซ่อมแซม', 'ทำความสะอาดใหญ่', 'เจ้าของใช้เอง', 'ปรับปรุงห้อง'];

export default function RoomCloseModal({ room, onClose, onChanged }) {
  const toast = useToast(), confirm = useConfirm();
  const [m, setM] = useState(todayIso().slice(0, 7));
  const { data, error, reload } = useLoad(() => ownerApi.roomBlocks(room.id, m), [room.id, m]);
  const [sel, setSel] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSel([]); }, [m]);

  const days = data?.days || [];
  const t0 = data?.today || todayIso();
  const lead = parse(m + '-01').getDay();
  const toggle = (d) => setSel((s) => (s.includes(d) ? s.filter((y) => y !== d) : [...s, d]));
  const selectable = days.filter((z) => z.date >= t0);
  const pick = (mode) => setSel(mode === 'clear' ? [] : selectable.filter((z) => (mode === 'free' ? !z.closed && !z.booking && !z.ota && !z.lease : z.closed)).map((z) => z.date));
  const selDays = days.filter((z) => sel.includes(z.date));
  const nPast = sel.filter((x) => x < t0).length;
  const nClosed = selDays.filter((z) => z.closed).length, nBooked = selDays.filter((z) => z.booking && !z.closed).length;
  const closedThisMonth = days.filter((z) => z.closed && z.date >= t0).length;

  const apply = async (closed) => {
    if (!(await confirm(`${closed ? 'ปิด' : 'เปิด'}ห้อง ${room.number} ${sel.length} วัน?${closed ? '\nลูกค้าจะจองห้องนี้วันที่เลือกไม่ได้' : ''}`, { danger: closed, ok: closed ? 'ปิดห้อง' : 'เปิดห้อง' }))) return;
    setBusy(true);
    try {
      const r = await ownerApi.setRoomBlocks(room.id, sel, closed, closed ? note : '');
      toast(r.message); setSel([]); reload({ silent: true }); onChanged?.();
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  return (
    <Modal title={`ปิดห้อง ${room.number} บางวัน`} onClose={onClose} wide>
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div style={{ flex: '999 1 420px', minWidth: 0 }}>
            <p className="muted sm" style={{ marginBottom: 8 }}>{data.room.typeName}{data.room.floor ? ' · ' + floorTxt(data.room.floor) : ''} · ห้องที่ปิดจะไม่ขายบนหน้าเว็บ และไม่ถูกจัดให้แขกในวันนั้น (ห้องอื่นในหมวดยังขายได้ตามปกติ)</p>
            <div className="row between" style={{ marginBottom: 10 }}>
              <button className="btn sec sm" onClick={() => setM(monthShift(m, -1))} aria-label="เดือนก่อน">←</button>
              <b style={{ fontSize: 17 }}>{thMonth(m)}</b>
              <button className="btn sec sm" onClick={() => setM(monthShift(m, 1))} aria-label="เดือนถัดไป">→</button>
            </div>
            <div className="pgrid">
              {WD.map((w, i) => <div key={w} className={'pwd' + (i === 5 || i === 6 ? ' wkh' : '')}>{w}</div>)}
              {[...Array(lead)].map((_, i) => <div key={'e' + i} />)}
              {days.map((z) => {
                const on = sel.includes(z.date);
                return (
                  <button key={z.date} type="button" className={'pday' + (on ? ' on' : '') + (z.closed ? ' rcl' : z.booking || z.ota || z.lease ? ' rbk' : '')} disabled={z.date < t0 && !z.closed} onClick={() => toggle(z.date)} aria-pressed={on}
                    aria-label={`${th(z.date)} ${z.closed ? 'ปิดอยู่' + (z.note ? ' ' + z.note : '') : z.booking ? 'มีแขก ' + z.booking.name : z.lease ? 'ผู้เช่ารายเดือน ' + z.lease : 'เปิด'}`} title={z.closed ? z.note || 'ปิดอยู่' : z.booking ? `${z.booking.name} · ${z.booking.code}` : z.ota ? 'ขายผ่าน ' + z.ota : ''}>
                    <span className="dn">{+z.date.slice(8)}</span>
                    <span className="tag">{z.closed ? 'ปิด' : z.booking ? 'มีแขก' : z.ota ? 'OTA' : z.lease ? 'รายเดือน' : ''}</span>
                  </button>
                );
              })}
            </div>
            <div className="row" style={{ marginTop: 10, fontSize: 13, gap: 14 }}>
              <span><span className="lg" style={{ background: '#fff', border: '1px solid var(--line)' }} />เปิด</span>
              <span><span className="lg" style={{ background: '#FBE3E1', border: '1px solid #D9534F' }} />ปิดห้อง</span>
              <span><span className="lg" style={{ background: '#E6EEFA', border: '1px solid #6C8FC7' }} />มีแขกจอง</span>
              <span><span className="lg" style={{ background: 'var(--ink)' }} />เลือกอยู่</span>
            </div>
          </div>
          <div className="stack-sm" style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn sec sm" onClick={() => pick('free')}>เลือกวันว่างทั้งเดือน</button>
              {closedThisMonth > 0 && <button type="button" className="btn sec sm" onClick={() => pick('closed')}>เลือกวันที่ปิดอยู่</button>}
              <button type="button" className="btn ghost sm" onClick={() => pick('clear')}>ล้าง</button>
            </div>
            <b>{sel.length ? `เลือกอยู่ ${sel.length} วัน` : 'คลิกวันในปฏิทินเพื่อเลือก'}</b>
            {sel.length > 0 && <span className="muted sm">{[...sel].sort().map(thShort).join(', ')}</span>}
            {nBooked > 0 && <span className="sm" style={{ color: 'var(--danger)' }}>มี {nBooked} วันที่มีแขกจองห้องนี้ — ย้ายห้องให้แขกก่อนจึงจะปิดได้</span>}
            {nPast > 0 && <span className="muted sm">วันที่ผ่านแล้วเปิดได้อย่างเดียว ปิดไม่ได้ · เปิดแล้วบันทึกแขกย้อนหลังได้ที่ “จองหน้าเคาน์เตอร์” โดยเลือกวันเข้าพักเป็นวันนั้น</span>}
            <Field label="เหตุผล (ไม่บังคับ)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="เช่น ซ่อมแอร์" />
            <div className="chips">{REASONS.map((r) => <button type="button" key={r} className={'chip' + (note === r ? ' on' : '')} onClick={() => setNote(note === r ? '' : r)}>{r}</button>)}</div>
            <button type="button" className="btn" disabled={busy || !sel.length || nPast > 0} onClick={() => apply(true)}>ปิดห้อง {room.number}{sel.length ? ` ${sel.length} วัน` : ''}</button>
            <button type="button" className="btn sec" disabled={busy || !nClosed} onClick={() => apply(false)}>เปิดห้องอีกครั้ง{nClosed ? ` ${nClosed} วัน` : ''}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
