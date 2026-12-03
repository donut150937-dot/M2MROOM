// จองหน้าเคาน์เตอร์ (Walk-in / โทรจอง)
import { useEffect, useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Field, Radios } from '../../components/ui.jsx';
import { PaySlip } from './BookingModal.jsx';
import { addDays, todayIso, money, floorTxt } from '../../utils/format.js';

export default function WalkInModal({ onClose, onCreated }) {
  const toast = useToast();
  const d = todayIso();
  const [f, setF] = useState({ ci: d, co: addDays(d, 1), name: '', phone: '', email: '', guests: 2, note: '', paid: '', pm: 'cash', slip: null });
  const [types, setTypes] = useState(null);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  useEffect(() => {
    setSel([]); setTypes(null);
    if (f.co <= f.ci) return;
    ownerApi.availability(f.ci, f.co).then((r) => setTypes(r.types)).catch((x) => toast(x.message, true));
  }, [f.ci, f.co, toast]);

  const total = (types || []).reduce((a, t) => a + t.free.filter((n) => sel.includes(n.id)).length * t.total, 0);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const r = await ownerApi.createBooking({ ...f, roomIds: sel, paid: +f.paid || 0, slip: f.pm === 'transfer' && +f.paid > 0 ? f.slip : null }); toast(r.message); onCreated(r.id); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title="จองหน้าเคาน์เตอร์ (Walk-in)" onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <div className="grid">
          <Field label="วันเข้าพัก" type="date" value={f.ci} onChange={(e) => setF({ ...f, ci: e.target.value, co: f.co <= e.target.value ? addDays(e.target.value, 1) : f.co })} required />
          <Field label="วันออก" type="date" value={f.co} min={addDays(f.ci, 1)} onChange={set('co')} required />
          <Field label="จำนวนผู้เข้าพัก" type="number" min={1} value={f.guests} onChange={set('guests')} />
        </div>
        <div className="stack-sm"><span className="lbl">เลือกห้องที่ว่าง</span>
          {!types ? <span className="muted">กำลังโหลด…</span> : types.map((t) => (
            <div key={t.id}><div className="muted sm">{t.name} · {money(t.total)} / ห้อง · {t.capacity} ท่าน</div>
              <div className="rchips" style={{ marginTop: 4 }}>
                {t.free.length ? t.free.map((n) => <button type="button" key={n.id} className={'rchip' + (sel.includes(n.id) ? ' on' : '')} onClick={() => setSel((s) => (s.includes(n.id) ? s.filter((x) => x !== n.id) : [...s, n.id]))}><b>{n.number}</b>{n.floor && <small>{floorTxt(n.floor)}</small>}</button>) : <span className="muted sm">เต็ม</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="grid">
          <Field label="ชื่อแขก" value={f.name} onChange={set('name')} required />
          <Field label="เบอร์โทร" type="tel" value={f.phone} onChange={set('phone')} required />
          <Field label="อีเมล (ไม่บังคับ)" type="email" value={f.email} onChange={set('email')} />
        </div>
        <div className="box">
          <div className="row between"><b>ยอดรวม</b><b style={{ fontSize: 20 }}>{money(total)}</b></div>
          <div className="grid"><Field label="รับชำระตอนนี้ (บาท)" type="number" min={0} max={total} value={f.paid} onChange={set('paid')} placeholder="0" /></div>
          <Radios name="wpm" value={f.pm} onChange={set('pm')} options={[['cash', 'เงินสด'], ['transfer', 'โอนเงิน'], ['card', 'บัตร']]} />
          {+f.paid > 0 && <PaySlip method={f.pm} value={f.slip} onChange={(v) => setF({ ...f, slip: v })} />}
        </div>
        <button className="btn" disabled={busy || !sel.length}>สร้างการจอง {sel.length ? sel.length + ' ห้อง' : ''}</button>
      </form>
    </Modal>
  );
}
