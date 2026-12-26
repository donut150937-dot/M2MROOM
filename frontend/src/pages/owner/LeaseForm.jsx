// ทำสัญญาเช่ารายเดือน / แก้สัญญา · onDone(lease)
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Select, Area, Check, Loading, ErrorBox, SlipInput } from '../../components/ui.jsx';
import { IdPhotoAdd, IdThumbs } from '../../components/IdPhotos.jsx';
import { PM, addDays, floorTxt, iso, money, monthShift, parse, th, thMonth, todayIso } from '../../utils/format.js';
import { UTIL, firstRent } from '../../utils/lease.js';

const MODES = [['meter', 'ตามมิเตอร์'], ['flat', 'เหมาจ่ายต่อเดือน'], ['none', 'ไม่คิดเงิน / รวมในค่าเช่า']];
const plusMonths = (d, n) => { const x = parse(d), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return addDays(iso(x), -1); };
const DUE = [...Array(28)].map((_, i) => [i + 1, `วันที่ ${i + 1} ของเดือน`]);
export const PayWays = ({ value, onChange, label = 'รับเงินทาง' }) => (
  <div className="stack-sm"><span className="lbl">{label}</span><div className="chips">{Object.entries(PM).map(([k, l]) => <button type="button" key={k} className={'chip' + (value === k ? ' on' : '')} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div></div>
);
// รายการ [{name, amount}] ที่เพิ่ม/ลบได้
export function AddRows({ rows, onChange, label = '+ เพิ่มรายการ', hint = 'เช่น ที่จอดรถ', max = 10 }) {
  const set = (i, p) => onChange(rows.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return (
    <div className="stack-sm">
      {rows.map((x, i) => (
        <div key={i} className="laddr">
          <input value={x.name} maxLength={80} placeholder={hint} aria-label="ชื่อรายการ" onChange={(e) => set(i, { name: e.target.value })} />
          <input type="number" inputMode="numeric" value={x.amount} placeholder="บาท" aria-label={'จำนวนเงิน ' + (x.name || 'รายการ')} onChange={(e) => set(i, { amount: e.target.value })} />
          <button type="button" className="btn ghost sm" aria-label={'ลบรายการ ' + x.name} onClick={() => onChange(rows.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
      {rows.length < max && <button type="button" className="btn ghost sm" style={{ justifySelf: 'start', padding: 0 }} onClick={() => onChange([...rows, { name: '', amount: '' }])}>{label}</button>}
    </div>
  );
}

// ค่าน้ำ/ไฟ: วิธีคิด + ราคา (+ เลขมิเตอร์เริ่มต้น ตอนทำสัญญาใหม่)
function UtilFields({ f, setF, was, old }) {
  return Object.entries(UTIL).map(([k, [name, short]]) => {
    const u = f[k], set = (p) => setF((o) => ({ ...o, [k]: { ...o[k], ...p } }));
    return (
      <div key={k} className="f2">
        <Select label={name} options={MODES} value={u.mode} onChange={(e) => set({ mode: e.target.value })} />
        {u.mode === 'meter' && <Field label="บาทต่อหน่วย" type="number" step="0.01" min="0" inputMode="decimal" required value={u.rate} onChange={(e) => set({ rate: e.target.value })} />}
        {u.mode === 'meter' && was?.[k].mode !== 'meter' && <Field label={was ? `เลขมิเตอร์${short}ตอนเริ่มคิดตามมิเตอร์` : old ? `เลขมิเตอร์${short}ที่จดล่าสุด` : `เลขมิเตอร์${short}วันเข้าอยู่`} type="number" step="0.01" min="0" inputMode="decimal" required value={f.meter[k] ?? ''} onChange={(e) => { const v = e.target.value; setF((o) => ({ ...o, meter: { ...o.meter, [k]: v } })); }} />}
        {u.mode === 'flat' && <Field label="บาทต่อเดือน" type="number" min="0" inputMode="numeric" required value={u.flat} onChange={(e) => set({ flat: e.target.value })} />}
      </div>
    );
  });
}

export default function LeaseForm({ lease, onClose, onDone }) {
  const toast = useToast(), confirm = useConfirm(), t0 = todayIso(), edit = !!lease;
  const [f, setF] = useState(() => (lease ? {
    name: lease.name, phone: lease.phone, email: lease.email, people: lease.people, idcard: lease.idcard || '', note: lease.note, end: lease.end, rent: lease.rent, dueDay: lease.dueDay,
    water: lease.terms.water, elec: lease.terms.elec, fees: lease.terms.fees, deposit: lease.deposit.amount, meter: {},
  } : {
    roomId: '', old: false, start: t0, from: t0.slice(0, 7), end: '', name: '', phone: '', email: '', people: 1, idcard: '', note: '', rent: '', dueDay: null,
    water: null, elec: null, fees: null, meter: { water: '', elec: '' }, deposit: '', depositPaid: true, depositMethod: 'transfer', depositSlip: null, photos: [], own: false,
  }));
  const [busy, setBusy] = useState(false), [view, setView] = useState(null);
  const { data, error, reload } = useLoad(() => (edit ? Promise.resolve({}) : ownerApi.leaseRooms(f.start)), [edit, f.start]);
  if (error) return <Modal title="ทำสัญญาเช่ารายเดือน" onClose={onClose}><ErrorBox error={error} onRetry={reload} /></Modal>;
  if (!data) return <Modal title="ทำสัญญาเช่ารายเดือน" onClose={onClose}><Loading /></Modal>;
  // ราคาต่อหน่วย/วันจ่าย เติมจากสัญญาล่าสุด
  if (!f.water) { const l = data.last, u = (k) => ({ mode: l?.terms[k].mode || 'meter', rate: l?.terms[k].rate || '', flat: l?.terms[k].flat || '' }); setF({ ...f, water: u('water'), elec: u('elec'), fees: l?.terms.fees || [], dueDay: l?.dueDay || 5 }); return null; }
  const S = (k) => ({ value: f[k], onChange: (e) => { const v = e.target.value; setF((o) => ({ ...o, [k]: v })); } });
  const rooms = (data.types || []).flatMap((x) => x.rooms), room = rooms.find((z) => z.id === f.roomId), sm = (f.start || t0).slice(0, 7), thisM = t0.slice(0, 7);
  const months = [0, 1].map((n) => monthShift(thisM, n));
  // ผู้เช่าเดิมที่เคยลงเป็นการจองรายวันไว้: ยืนยันว่าเป็นคนเดียวกันแล้วทำสัญญาทับได้
  const mine = f.old && room?.stay && !room.rest, codes = (room?.stay || []).map((b) => b.code), blocked = room?.busy && !(mine && f.own) ? (f.old && room.rest) || room.busy : '';
  const fr = !edit && !f.old && f.start && +f.rent > 0 ? firstRent(f.start, +f.rent) : null;
  const first = fr && fr.amount + [...f.fees.map((x) => +x.amount || 0), ...Object.keys(UTIL).map((k) => (f[k].mode === 'flat' ? +f[k].flat || 0 : 0))].reduce((a, n) => a + fr.part(n), 0);
  const submit = async (e) => {
    e.preventDefault();
    if (!edit && !room) return toast('เลือกห้อง', true);
    if (!edit && blocked) return toast(mine ? 'ติ๊กยืนยันก่อนว่าการจองที่พักอยู่เป็นของผู้เช่าคนนี้' : `ห้อง ${room.number} ไม่ว่าง: ${blocked}`, true);
    if (!edit && f.old && f.start > t0) return toast('ผู้เช่าอยู่มาก่อนแล้ว: วันเข้าอยู่ต้องไม่เกินวันนี้', true);
    if (!(await confirm(edit ? 'บันทึกการแก้สัญญา?\nราคาใหม่มีผลกับบิลที่ออกหลังจากนี้' : `ทำสัญญาห้อง ${room.number} ให้ ${f.name}?\nเริ่ม ${th(f.start)} · ค่าเช่า ${money(f.rent)}/เดือน\nห้องนี้จะปิดขายรายวันทุกช่องทางจนกว่าจะย้ายออก`, { ok: edit ? 'บันทึก' : 'ทำสัญญา' }))) return null;
    setBusy(true);
    try {
      const { deposit, ...rest } = f, r = await (edit ? ownerApi.editLease(lease.id, lease.deposit.status === 'none' ? { ...rest, deposit } : rest) : ownerApi.createLease({ ...f, own: mine && f.own ? codes : [] }));
      toast(r.message); onDone(r.lease);
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
    return null;
  };
  return (
    <Modal title={edit ? `แก้สัญญา · ห้อง ${lease.roomNo}` : 'ทำสัญญาเช่ารายเดือน'} onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        {!edit && <>
          <div className="chips" role="group" aria-label="ผู้เช่า">
            {[[false, 'ผู้เช่าใหม่'], [true, 'ผู้เช่าอยู่มาก่อนแล้ว']].map(([v, l]) => <button type="button" key={l} className={'chip' + (f.old === v ? ' on' : '')} aria-pressed={f.old === v} onClick={() => setF({ ...f, old: v })}>{l}</button>)}
          </div>
          <div className="f2">
            <Field label="วันเข้าอยู่" type="date" required {...S('start')} value={f.start} onChange={(e) => e.target.value && setF({ ...f, start: e.target.value, roomId: f.roomId })} />
            <div className="fld"><label htmlFor="ls-room">ห้อง</label>
              <select id="ls-room" required value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value, own: false })}>
                <option value="">เลือกห้อง</option>
                {data.types.map((x) => <optgroup key={x.id} label={x.name}>{x.rooms.map((z) => <option key={z.id} value={z.id}>{z.number}{z.floor ? ' · ' + floorTxt(z.floor) : ''}{z.busy ? (z.stay && !z.rest ? ' · มีแขกพักอยู่' : ' · ไม่ว่าง') : ''}</option>)}</optgroup>)}
              </select>
            </div>
            {f.old && <Select label="เริ่มออกบิลในระบบตั้งแต่เดือน" options={months.map((m) => [m, thMonth(m)])} {...S('from')} />}
          </div>
          {room?.busy && <div className="banner" style={{ background: '#FBE7C2', margin: 0, display: 'block', fontSize: 14 }}>
            {mine ? <>
              <b>ห้อง {room.number} มีการจองรายวันที่พักอยู่ตอนนี้</b>
              <div>{room.stay.map((b) => `${b.name} (${b.code}) ${th(b.checkin)} – ${th(b.checkout)}`).join(' · ')}</div>
              <Check label="เป็นผู้เช่าคนนี้ ทำสัญญารายเดือนทับได้" checked={f.own} onChange={(e) => setF({ ...f, own: e.target.checked })} />
              <div className="sm">การจองเดิมและเงินที่รับไว้ยังอยู่ครบ เช็คเอาท์ตามปกติเมื่อครบวัน ห้องจะยังปิดขายต่อเพราะมีสัญญา</div>
            </> : <>
              <b>ห้อง {room.number} ยังทำสัญญาไม่ได้</b>
              <div>ติด: {blocked}</div>
              <div className="sm">{!f.old && room.stay && !room.rest ? 'ถ้าเป็นคนที่อยู่ห้องนี้อยู่แล้ว เลือก "ผู้เช่าอยู่มาก่อนแล้ว" ด้านบน' : 'ย้ายการจองนี้ไปห้องอื่น หรือยกเลิกก่อน'}</div>
            </>}
          </div>}
          {f.old && <p className="muted sm">ถ้าเก็บค่าเช่าเดือนนี้ไปแล้ว ให้เลือกเริ่มออกบิลเดือนหน้า · ใส่เลขมิเตอร์ที่จดครั้งล่าสุด ระบบจะคิดค่าน้ำค่าไฟต่อจากเลขนั้น · ไม่ออกบิลเดือนก่อน ๆ ให้</p>}
        </>}
        <div className="f2">
          <Field label="ชื่อผู้เช่า" required maxLength={120} {...S('name')} />
          <Field label="เบอร์โทร" type="tel" required maxLength={30} {...S('phone')} />
          <Field label="เลขบัตรประชาชน / พาสปอร์ต" maxLength={20} {...S('idcard')} />
          <Field label="อีเมล (ไม่บังคับ)" type="email" {...S('email')} />
          <Field label="จำนวนผู้พัก" type="number" min="1" max="20" {...S('people')} />
        </div>
        <div className="f2">
          <Field label="ค่าเช่าต่อเดือน (บาท)" type="number" min="1" inputMode="numeric" required {...S('rent')} />
          <Select label="ครบกำหนดจ่ายทุก" options={DUE} {...S('dueDay')} />
          <Field label="สิ้นสุดสัญญา (ไม่กำหนด = เว้นว่าง)" type="date" {...S('end')} />
        </div>
        <div className="chips">{[6, 12].map((n) => <button type="button" key={n} className="chip" onClick={() => setF({ ...f, end: plusMonths((edit && lease.end ? addDays(lease.end, 1) : f.start) || t0, n) })}>{edit && lease.end ? 'ต่ออีก ' : 'สัญญา '}{n === 12 ? '1 ปี' : `${n} เดือน`}</button>)}</div>
        <div className="box stack">
          <UtilFields f={f} setF={setF} was={lease?.terms} old={f.old} />
          <div className="stack-sm"><span className="lbl">ค่าบริการประจำทุกเดือน</span><AddRows rows={f.fees} onChange={(fees) => setF({ ...f, fees })} hint="เช่น อินเทอร์เน็ต, ส่วนกลาง" label="+ เพิ่มค่าบริการ" /></div>
          <span className="muted sm">ห้องเช่าตั้งแต่ 3 ห้องขึ้นไป ประกาศ สคบ. ห้ามเก็บค่าน้ำค่าไฟเกินอัตราที่การประปา/การไฟฟ้าเรียกเก็บ</span>
        </div>
        <div className="box stack">
          <Field label="เงินประกัน (บาท) · คืนตอนย้ายออก ไม่นับเป็นรายได้" type="number" min="0" inputMode="numeric" disabled={edit && lease.deposit.status !== 'none'} {...S('deposit')} />
          {!edit && +f.deposit > 0 && <>
            <Check label="รับเงินประกันแล้ว" checked={f.depositPaid} onChange={(e) => setF({ ...f, depositPaid: e.target.checked })} />
            {f.depositPaid && <PayWays value={f.depositMethod} onChange={(v) => setF({ ...f, depositMethod: v })} />}
            {f.depositPaid && !f.old && f.depositMethod !== 'cash' && <SlipInput value={f.depositSlip} onChange={(v) => setF((o) => ({ ...o, depositSlip: v }))} label="แนบสลิปเงินประกัน (ไม่บังคับ)" />}
          </>}
        </div>
        {!edit && <div className="stack-sm"><span className="lbl">รูปบัตรผู้เช่า / รูปสัญญา (ไม่บังคับ)</span>
          <IdThumbs items={f.photos.map((src, k) => ({ key: k, src }))} onOpen={setView} onDel={(k) => setF({ ...f, photos: f.photos.filter((_, i) => i !== k) })} />
          <IdPhotoAdd left={data.photoMax - f.photos.length} label="+ ถ่าย / เลือกรูป" onAdd={(v) => setF((o) => ({ ...o, photos: [...o.photos, ...v].slice(0, data.photoMax) }))} />
        </div>}
        <Area label="หมายเหตุ" maxLength={1000} {...S('note')} />
        {fr && <div className="banner" style={{ background: 'var(--tint)', color: 'var(--ink)', margin: 0, display: 'block', fontSize: 14 }}><b>บิลแรก {thMonth(sm)}: {money(first)}</b>{fr.days < fr.of ? ` · คิดตามจำนวนวัน ${fr.days} จาก ${fr.of} วัน` : ' · เต็มเดือน'}{Object.keys(UTIL).some((k) => f[k].mode === 'meter') && ' · ค่าน้ำค่าไฟคิดในบิลเดือนถัดไป'}</div>}
        <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : edit ? 'บันทึกสัญญา' : 'ทำสัญญา'}</button>
      </form>
      {view && <Modal title="รูป" onClose={() => setView(null)}><img src={view} alt="รูปที่แนบ" style={{ width: '100%' }} /></Modal>}
    </Modal>
  );
}
