// รายการที่ขายผ่าน OTA (จากปฏิทิน iCal) + เรื่องที่ต้องจัดการ · ใช้ในปฏิทินห้องและภาพรวม
import { useState } from 'react';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { diffDays, th, thShort, todayIso } from '../../utils/format.js';
import { when } from './OtaTab.jsx';
import BookingModal from './BookingModal.jsx';
import WalkInModal from './WalkInModal.jsx';

const RED = { background: '#FBE3E1', color: '#7A1F14' }, AMB = { background: '#FBE7C2', color: '#4a3000' };
const box = { display: 'block', margin: 0, fontSize: 14 };
const GENERIC = /^(reserved|not available|closed|booked|blocked|unavailable|busy)?$/i;

// part: 'alerts' = เรื่องที่ต้องจัดการ · 'today' = alerts + แขกที่เข้าพักวันนี้แต่ยังไม่ได้บันทึก (ภาพรวม) · 'list' = รายการทั้งหมด
export default function OtaPanel({ board, part, onChanged, onSync, syncing }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(null), [rec, setRec] = useState(null);
  const manage = can(user, 'bookings_manage'), view = can(user, 'bookings_view'), t0 = todayIso();
  if (!board?.linked) return null;
  const bkBtn = (b) => (b.lease ? <b>ผู้เช่ารายเดือน {b.name} ({b.code})</b> : view ? <button type="button" className="linkb" onClick={() => setOpen(b.id)}>{b.name} ({b.code})</button> : <b>{b.code}</b>);
  const recBtn = (s, label = 'บันทึกเป็นการจอง') => manage && !s.booking && <button type="button" className="btn sec sm" onClick={() => setRec(s)}>{label}</button>;
  const errs = board.alerts.filter((a) => a.kind === 'error');
  const arrive = part === 'today' ? board.stays.filter((s) => s.start === t0 && !s.booking && !s.clash.length && !s.also.length) : [];
  const alerts = [
    ...board.alerts.filter((a) => a.kind === 'clash').map((a) => (
      <div key={'c' + a.linkId + a.uid} className="banner" style={{ ...RED, ...box }}>
        <b>จองซ้อน ห้อง {a.roomNo} · {thShort(a.start)} – {thShort(a.end)}</b>
        <div>ขายผ่าน {a.channel}{a.also.length > 0 && ` และ ${a.also.join(', ')}`}{a.clash.length > 0 && <> ซ้อนกับการจอง {a.clash.map((b, i) => <span key={b.id}>{i > 0 && ', '}{bkBtn(b)}</span>)}</>} · ย้ายแขกคนใดคนหนึ่งไปห้องอื่น หรือติดต่อ {a.channel}</div>
        <div className="row" style={{ marginTop: 6 }}>{recBtn(a, `จัดห้องอื่นให้แขก ${a.channel}`)}</div>
      </div>
    )),
    ...board.alerts.filter((a) => a.kind === 'gone').map((a) => (
      <div key={'g' + a.linkId + a.uid} className="banner" style={{ ...AMB, ...box }}><b>{a.channel} ไม่มีรายการนี้แล้ว · ห้อง {a.roomNo} · {thShort(a.start)} – {thShort(a.end)}</b><div>แขกอาจยกเลิกหรือเปลี่ยนวันใน {a.channel} · ตรวจสอบแล้วแก้การจอง {bkBtn(a.booking)}</div></div>
    )),
    errs.length > 0 && <div key="e" className="banner" style={{ ...AMB, ...box }}><b>ดึงปฏิทิน OTA ไม่ได้ {errs.length} รายการ</b><div>{errs.slice(0, 5).map((a) => `ห้อง ${a.roomNo} (${a.channel})`).join(', ')}{errs.length > 5 && ' …'} · {errs[0].error}</div></div>,
    arrive.length > 0 && <div key="a" className="banner" style={{ ...AMB, ...box }}><b>แขก OTA เข้าพักวันนี้ ยังไม่ได้บันทึกเป็นการจอง {arrive.length} ห้อง</b>{arrive.map((s) => <div key={s.linkId + s.uid} className="row between" style={{ marginTop: 6 }}><span>ห้อง {s.roomNo} · {s.channel} · ออก {thShort(s.end)}</span>{recBtn(s)}</div>)}</div>,
  ].filter(Boolean);

  return (
    <>
      {part !== 'list' && alerts.length > 0 && <div className="stack-sm" style={{ marginBottom: 18 }}>{alerts}</div>}
      {part === 'list' && (
        <div className="card stack-sm" style={{ marginBottom: 18 }}>
          <div className="row between"><h3>จองผ่าน OTA ({board.stays.length})</h3>
            <div className="row" style={{ gap: 8 }}><span className="muted sm">{board.syncedAt ? 'ข้อมูล ณ ' + when(board.syncedAt) : 'ยังไม่ได้วางลิงก์ของ OTA'}</span><button type="button" className="btn sec sm" disabled={syncing} onClick={onSync}>{syncing ? 'กำลังซิงค์…' : 'ซิงค์ตอนนี้'}</button></div>
          </div>
          {board.stays.map((s) => (
            <div key={s.linkId + s.uid} className="otas">
              <span><b>ห้อง {s.roomNo}</b> <span className="pill ch-ota">{s.channel}</span></span>
              <span>{th(s.start)} – {th(s.end)} <span className="muted sm">({diffDays(s.start, s.end)} คืน)</span></span>
              <span className="muted sm otai">{[GENERIC.test(s.sum) || s.sum === s.channel || /not available/i.test(s.sum) ? '' : s.sum, s.info].filter(Boolean).join(' · ')}</span>
              <span>{s.booking ? <>บันทึกแล้ว {bkBtn(s.booking)}</> : recBtn(s) || <span className="muted sm">ยังไม่ได้บันทึก</span>}</span>
            </div>
          ))}
          {!board.stays.length && <p className="muted">ยังไม่มีรายการจาก OTA</p>}
          <p className="muted sm">OTA ส่งมาเฉพาะวันที่ · ดูชื่อและเบอร์แขกในแอป OTA แล้วกด “บันทึกเป็นการจอง” เพื่อเช็คอินและออกใบเสร็จได้</p>
        </div>
      )}
      {open && <BookingModal id={open} onClose={() => setOpen(null)} onChanged={onChanged} />}
      {rec && <WalkInModal preset={rec} onClose={() => setRec(null)} onCreated={(id) => { setRec(null); onChanged(); if (view) setOpen(id); }} />}
    </>
  );
}
