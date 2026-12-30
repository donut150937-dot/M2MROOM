// รายละเอียดการจอง (หลังบ้าน): ยืนยันสลิป จัดห้อง เช็คอิน/เช็คเอาท์ รับชำระ เงินประกัน
import { useEffect, useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, KV, Field, Select, Radios, Check, BkPill, Loading, ErrorBox, Countdown, LineProfile, SlipInput } from '../../components/ui.jsx';
import { ProofAdd } from '../../components/OtaProof.jsx';
import { th, money, money2, hhmm, payWay, PM, KD, floorTxt, kdBreak, kdRooms, thaiIdOk, discText, dueBreak, addDays } from '../../utils/format.js';
import { RefundAccFields, EMPTY_ACC, accText } from '../../components/RefundAcc.jsx';
import { BackFields, CancelBack, OverBack, NO_BACK, backErr, backTxt } from '../../components/CashBack.jsx';
import { copyText } from '../../components/ui.jsx';
import { IdPhotoAdd, IdThumbs } from '../../components/IdPhotos.jsx';
import LineLinkBox from '../../components/LineLinkBox.jsx';
import { OtaPayFields, EMPTY_OTA, otaBody } from '../../components/OtaPay.jsx';
import ExtraForm, { extraAmt, extraCalc } from '../../components/ExtraForm.jsx';
import SignatureModal from '../../components/SignatureModal.jsx';
import DocPreview from '../../components/DocPreview.jsx';

// บัญชีโอนคืนเงินประกัน: แสดง + คัดลอกเลขบัญชี
function AccLine({ acc, toast }) {
  if (!acc) return <span className="muted">ยังไม่มี</span>;
  return <span>{accText(acc)} <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => copyText(acc.no, toast)}>คัดลอกเลขบัญชี</button></span>;
}

// กล่องบัญชีโอนคืนเงินประกัน: ธนาคาร / เลขบัญชี / ชื่อบัญชี แยกช่องอ่านง่าย + ยอดที่ต้องโอน
function RefundAccBox({ acc, amount, label, toast }) {
  const cell = (k, v, extra) => (
    <div style={{ minWidth: 0 }}>
      <div className="muted sm">{k}</div>
      <div style={{ fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere' }}>{v}{extra}</div>
    </div>
  );
  return (
    <div className="box stack-sm" style={{ background: 'var(--tint)', borderColor: 'var(--brand)' }}>
      <div className="row between" style={{ gap: 8 }}>
        <b>โอนคืน{label} เข้าบัญชีลูกค้า</b>
        {amount > 0 && <span>ยอดโอน <b style={{ fontSize: 18, color: 'var(--brand)' }}>{money(amount)}</b></span>}
      </div>
      {acc ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
          {cell('ธนาคาร', acc.bank)}
          {cell(acc.bank === 'พร้อมเพย์' ? 'เบอร์ / เลขพร้อมเพย์' : 'เลขบัญชี', acc.no, <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 6px', marginLeft: 4, fontSize: 13, fontWeight: 400, textDecoration: 'underline' }} onClick={() => copyText(acc.no, toast)}>คัดลอก</button>)}
          {cell('ชื่อบัญชี', acc.name)}
        </div>
      ) : <span style={{ color: '#A35A00', fontWeight: 600 }}>! ลูกค้ายังไม่ให้บัญชี — เพิ่มได้ที่แท็บ{label} (ปุ่ม “+ เพิ่มบัญชี”)</span>}
    </div>
  );
}

const PAY_METHODS = [['cash', 'เงินสด'], ['transfer', 'โอนเงิน'], ['card', 'บัตร']];
// แนบสลิปเมื่อรับเงินแบบโอน (ไม่บังคับ) — เก็บไว้กับรายการรับชำระ
export const PaySlip = ({ method, value, onChange }) => (method === 'transfer' ? <SlipInput value={value} onChange={onChange} label="แนบสลิปการโอน (ไม่บังคับ)" /> : null);
// รูปสลิปขยายดูเต็มจอ
function SlipView({ src, onClose, title = 'สลิป' }) {
  return <Modal title={title} onClose={onClose}><img src={src} alt={title} style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }} /></Modal>;
}

const ID_MAX = 4; // รูปบัตรต่อการจอง (ตรงกับ API)

function CheckinForm({ b, onDone, busy, onView }) {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ idType: 'thai', idcard: '', idname: b.name, nation: 'ไทย', payNow: b.due > 0, pm: 'cash', kdm: 'cash', kdSame: true, idPhotos: [] });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  const idWarn = f.idType === 'thai' && f.idcard.replace(/\D/g, '').length === 13 && !thaiIdOk(f.idcard);
  const idMode = b.guestId || 'required'; // ตั้งค่าที่พัก: required / optional / off
  // เงินประกันแบบโอนต้องแนบสลิป · โอนมาพร้อมค่าห้อง = ใช้สลิปค่าห้องใบเดียว
  const kdTr = b.keyDep?.amount > 0 && b.keyDep.status === 'none' && f.kdm === 'transfer', roomTr = b.due > 0 && can(user, 'payments') && f.payNow && f.pm === 'transfer';
  const same = kdTr && roomTr && f.kdSame;
  const submit = (e) => {
    e.preventDefault();
    if (kdTr && !(same ? f.slip : f.kdSlip)) { toast(`แนบสลิปการโอน${same ? 'ค่าห้องและ' : ''}${b.keyDep.label}ก่อนยืนยันเช็คอิน`, true); return; }
    const v = { ...f, kdSame: same, slip: roomTr ? f.slip : null, kdSlip: kdTr && !same ? f.kdSlip : null };
    onDone(idMode === 'off' ? { ...v, idcard: '', idPhotos: [] } : v);
  };
  return (
    <form className="box" onSubmit={submit}>
      <b>{idMode === 'off' ? 'เช็คอิน' : 'เช็คอิน · กรอกบัตรผู้เข้าพัก'}{idMode === 'optional' && <span className="muted sm" style={{ fontWeight: 400 }}> (ไม่บังคับ · ไม่กรอกก็เช็คอินได้)</span>}</b>
      {idMode !== 'off' && <>
      <Radios name="idType" value={f.idType} onChange={set('idType')} options={[['thai', 'บัตรประชาชน'], ['passport', 'พาสปอร์ต']]} />
      <div className="grid">
        <Field label="เลขบัตรประชาชน / พาสปอร์ต" value={f.idcard} onChange={set('idcard')} required={idMode === 'required'} autoComplete="off" maxLength={17} placeholder="เช่น 1-1007-00123-45-6" />
        <Field label="ชื่อ-นามสกุลตามบัตร" value={f.idname} onChange={set('idname')} />
        <Field label="สัญชาติ" value={f.nation} onChange={set('nation')} />
      </div>
      {idWarn && <span className="sm" style={{ color: 'var(--danger)' }}>เลขบัตรประชาชนไม่ผ่านการตรวจหลักสุดท้าย</span>}
      <span className="lbl">รูปบัตรประชาชน / พาสปอร์ต <span className="muted sm">(ไม่บังคับ · สูงสุด {ID_MAX} รูป · มือถือถ่ายจากกล้องได้เลย)</span></span>
      <IdThumbs items={f.idPhotos.map((src, k) => ({ key: k, src }))} onOpen={onView} onDel={(k) => setF({ ...f, idPhotos: f.idPhotos.filter((_, i) => i !== k) })} />
      <IdPhotoAdd left={ID_MAX - f.idPhotos.length} onAdd={(v) => setF((o) => ({ ...o, idPhotos: [...o.idPhotos, ...v].slice(0, ID_MAX) }))} label={f.idPhotos.length ? '+ เพิ่มรูป' : 'ถ่าย / เลือกรูปบัตร'} />
      </>}
      {b.due > 0 && can(user, 'payments') && <>
        <Check label={`รับชำระยอดคงเหลือ ${money(b.due)} ตอนนี้`} checked={f.payNow} onChange={set('payNow')} />
        {f.payNow && <Radios name="pm" value={f.pm} onChange={set('pm')} options={PAY_METHODS} />}
        {f.payNow && f.pm === 'transfer' && <SlipInput value={f.slip} onChange={(v) => setF((o) => ({ ...o, slip: v }))} label={same ? `แนบสลิปค่าห้อง + ${b.keyDep.label} (บังคับ)` : 'แนบสลิปค่าห้อง (ไม่บังคับ)'} />}
      </>}
      {b.keyDep?.amount > 0 && b.keyDep.status === 'none' && <>
        <span className="lbl">รับ{b.keyDep.label} {money(b.keyDep.amount)}</span>
        <Radios name="kdm" value={f.kdm} onChange={set('kdm')} options={[...PAY_METHODS, ['waived', 'ยกเว้น']]} />
        {kdTr && roomTr && <Check label={`โอนรวมกับค่าห้องในสลิปเดียว (${money(b.due + b.keyDep.amount)})`} checked={f.kdSame} onChange={set('kdSame')} />}
        {kdTr && !same && <SlipInput value={f.kdSlip} onChange={(v) => setF((o) => ({ ...o, kdSlip: v }))} label={`แนบสลิป${b.keyDep.label} (บังคับ)`} />}
      </>}
      <button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>ยืนยันเช็คอิน</button>
    </form>
  );
}

// แก้ไขข้อมูลลูกค้า (+ บัตรผู้เข้าพัก ถ้ากรอกตอนเช็คอินแล้ว)
function GuestForm({ b, busy, onSave, onCancel }) {
  const sp = String(b.name || '').trim().split(/\s+/);
  const [f, setF] = useState({
    fname: sp[0] || '', lname: sp.slice(1).join(' '), phone: b.phone || '', email: b.email || '', guests: b.guests, note: b.note || '',
    ...(b.idcard ? { idType: b.idType || 'thai', idcard: b.idcard, idname: b.idname || '', nation: b.nation || 'ไทย' } : {}),
  });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const idWarn = b.idcard && f.idType === 'thai' && f.idcard.replace(/\D/g, '').length === 13 && !thaiIdOk(f.idcard);
  return (
    <form className="box" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <b>แก้ไขข้อมูลลูกค้า</b>
      <div className="grid">
        <Field label="ชื่อ" value={f.fname} onChange={set('fname')} required autoComplete="off" autoFocus />
        <Field label="นามสกุล" value={f.lname} onChange={set('lname')} autoComplete="off" />
        <Field label="เบอร์โทร" type="tel" value={f.phone} onChange={set('phone')} required maxLength={30} autoComplete="off" />
        <Field label="อีเมล (ไม่บังคับ)" type="email" value={f.email} onChange={set('email')} maxLength={120} autoComplete="off" />
        <Field label="ผู้เข้าพัก (ท่าน)" type="number" min={1} value={f.guests} onChange={set('guests')} required />
      </div>
      <Field label="คำขอพิเศษ (ไม่บังคับ)" value={f.note} onChange={set('note')} maxLength={1000} />
      {b.idcard && <>
        <span className="lbl">บัตรผู้เข้าพัก</span>
        <Radios name="gidType" value={f.idType} onChange={set('idType')} options={[['thai', 'บัตรประชาชน'], ['passport', 'พาสปอร์ต']]} />
        <div className="grid">
          <Field label="เลขบัตรประชาชน / พาสปอร์ต" value={f.idcard} onChange={set('idcard')} required autoComplete="off" maxLength={17} />
          <Field label="ชื่อ-นามสกุลตามบัตร" value={f.idname} onChange={set('idname')} />
          <Field label="สัญชาติ" value={f.nation} onChange={set('nation')} />
        </div>
        {idWarn && <span className="sm" style={{ color: 'var(--danger)' }}>เลขบัตรประชาชนไม่ผ่านการตรวจหลักสุดท้าย</span>}
      </>}
      <div className="row" style={{ gap: 6 }}><button className="btn" disabled={busy}>บันทึกข้อมูลลูกค้า</button><button type="button" className="btn ghost" onClick={onCancel}>ยกเลิก</button></div>
    </form>
  );
}

// ห้องในการจอง: พนักงานจัดห้องให้รายการที่ยังไม่มีห้องได้
// เปลี่ยนเลขห้อง / หมวดห้อง = เฉพาะ Admin · เลือกได้เฉพาะห้องที่ว่างตลอดช่วง · ต้องระบุเหตุผล
function RoomsBox({ b, busy, run }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const open = ['pending_payment', 'paid_review', 'confirmed', 'checked_in'].includes(b.status);
  const staff = open && can(user, 'bookings_manage'), admin = staff && can(user, 'admin');
  const init = () => b.items.map((i) => ({ typeId: i.typeId, roomId: i.roomId || '' }));
  const [picks, setPicks] = useState(init);
  const [mv, setMv] = useState({ reason: '', reprice: !b.ota }); // จองผ่าน OTA = คงราคาที่ขายใน OTA ไว้ก่อน
  const [rm, setRm] = useState([]); // id รายการห้องที่เลือกเอาออก
  const canRm = admin && b.items.length > 1;
  const typeOf = (id) => (b.typeOpts || []).find((x) => x.id === id) || { rooms: [], price: 0 };
  const set = (k, v) => setPicks(picks.map((p, j) => (j === k ? { ...p, ...v } : p)));
  const ch = picks.map((p, k) => p.roomId !== (b.items[k].roomId || '') || p.typeId !== b.items[k].typeId);
  const moved = picks.some((p, k) => ch[k] && (b.items[k].roomId || p.typeId !== b.items[k].typeId));
  const typeMoved = picks.some((p, k) => p.typeId !== b.items[k].typeId);
  // ราคาใหม่: ราคาเดิม − ราคาหมวดเดิม + ราคาหมวดใหม่ (ช่วงคืนที่ย้าย) · ส่วนลดคิดใหม่ตามยอด
  const newTot = picks.map((p, k) => { const it = b.items[k]; return p.typeId === it.typeId || !mv.reprice ? it.total : Math.max(0, it.total - typeOf(it.typeId).price + typeOf(p.typeId).price); });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const sub = sum(newTot), diff = sub - sum(b.items.map((i) => i.total)), dc = b.discount;
  const nd = !dc ? 0 : dc.type === 'pct' ? Math.min(sub, Math.round((sub * dc.value) / 100)) : Math.min(sub, dc.value * b.nights * b.items.length);
  const total = diff ? Math.max(0, b.total + diff - (nd - (dc?.amount || 0))) : b.total;
  const ids = picks.map((p) => p.roomId).filter(Boolean);
  const dup = ids.some((x, i) => ids.indexOf(x) !== i);
  const missing = picks.some((p, k) => p.typeId !== b.items[k].typeId && !p.roomId);
  const dirty = ch.some(Boolean);
  const sel = { minHeight: 36, width: 'auto', maxWidth: '100%' };
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(moved ? `ยืนยันเปลี่ยนห้อง ${b.code} ?` : `บันทึกห้องที่จัดให้ ${b.code} ?`, { ok: moved ? 'เปลี่ยนห้อง' : 'บันทึกห้อง' }))) return;
    run(() => ownerApi.assignRooms(b.id, { items: picks.map((p) => ({ typeId: p.typeId, roomId: p.roomId || null })), reason: mv.reason, reprice: mv.reprice }));
  };
  return (<>
    <form className="stack-sm" style={{ background: 'var(--tint)', padding: 12, borderRadius: 10 }} onSubmit={submit}>
      <b>ห้องในการจองนี้ ({b.items.length} ห้อง)</b>
      {admin && <span className="muted sm">Admin เปลี่ยนหมวด/เลขห้องได้ · แสดงเฉพาะห้องที่ว่างตลอด {th(b.moveFrom)} – {th(b.checkout)}</span>}
      <div className="tblw"><table className="tbl" style={{ background: 'transparent', tableLayout: 'fixed', width: '100%', minWidth: 0 }}><tbody>{b.items.map((it, k) => {
        const p = picks[k], off = rm.includes(it.id);
        return (
          <tr key={it.id} style={off ? { opacity: 0.55 } : undefined}>
            <td><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,150px),1fr))', gap: 6, alignItems: 'center', justifyItems: 'start' }}>{admin && !rm.length ? (
              <select aria-label={'หมวดห้อง รายการที่ ' + (k + 1)} style={sel} value={p.typeId} onChange={(e) => set(k, { typeId: e.target.value, roomId: e.target.value === it.typeId ? it.roomId || '' : '' })}>
                {(b.typeOpts || []).map((x) => <option key={x.id} value={x.id} disabled={x.id !== it.typeId && !x.rooms.length}>{x.name}{x.id === it.typeId ? ' (เดิม)' : x.rooms.length ? ` · ว่าง ${x.rooms.length}` : ' · เต็ม'}</option>)}
              </select>
            ) : <b style={off ? { textDecoration: 'line-through' } : undefined}>{it.typeName}</b>}
            {!rm.length && (admin || (staff && !it.roomId)) ? (
              <select aria-label={'เลขห้อง รายการที่ ' + (k + 1)} style={sel} value={p.roomId} onChange={(e) => set(k, { roomId: e.target.value })}>
                {!p.roomId && <option value="">— {p.typeId === it.typeId ? 'ยังไม่จัดห้อง' : 'เลือกเลขห้อง'} —</option>}
                {it.roomId && p.typeId === it.typeId && <option value={it.roomId}>ห้อง {it.roomNo} (ปัจจุบัน)</option>}
                {(admin ? typeOf(p.typeId).rooms : it.options).filter((n) => n.id !== it.roomId).map((n) => <option key={n.id} value={n.id}>ห้อง {n.number}{n.floor && ' · ' + floorTxt(n.floor)}</option>)}
              </select>
            ) : <span className="rno">{it.roomNo}</span>}</div></td>
            <td style={{ width: 'min(190px,30vw)' }}><div className="row" style={{ gap: '2px 10px', justifyContent: 'flex-end' }}><span>{newTot[k] !== it.total ? <><s className="muted sm">{money(it.total)}</s> <b>{money(newTot[k])}</b></> : money(it.total)}</span>
              {canRm && <button type="button" className="btn ghost sm" style={off ? undefined : { color: 'var(--danger)' }} aria-label={`${off ? 'ไม่เอาออก' : 'เอาออก'} ห้อง ${it.roomNo}`}
                disabled={busy || dirty || (!off && rm.length === b.items.length - 1)} title={dirty ? 'บันทึกหรือยกเลิกการเปลี่ยนห้องก่อน' : !off && rm.length === b.items.length - 1 ? 'ต้องเหลืออย่างน้อย 1 ห้อง' : undefined}
                onClick={() => setRm(off ? rm.filter((x) => x !== it.id) : [...rm, it.id])}>{off ? 'ไม่เอาออก' : 'เอาออก'}</button>}
            </div></td>
          </tr>
        );
      })}</tbody></table></div>
      {staff && !admin && b.items.some((i) => i.roomId) && <span className="muted sm">เปลี่ยนเลขห้อง / หมวดห้องได้เฉพาะ Admin</span>}
      {dup && <span className="sm" style={{ color: 'var(--danger)' }}>เลือกห้องซ้ำกัน</span>}
      {moved && <>
        {typeMoved && <Check label={'คิดราคาตามหมวดใหม่' + (b.status === 'checked_in' ? ` (เฉพาะคืนที่เหลือ ตั้งแต่ ${th(b.moveFrom)})` : '')} checked={mv.reprice} onChange={(e) => setMv({ ...mv, reprice: e.target.checked })} />}
        {typeMoved && <span className="sm">{!mv.reprice ? <>คงราคาเดิม <b>{money(b.total)}</b></> : total !== b.total
          ? <>ยอดรวมใหม่ <b>{money(total)}</b> (เดิม {money(b.total)} · {total > b.total ? 'เพิ่ม' : 'ลด'} {money(Math.abs(total - b.total))})</> : 'ราคาเท่าเดิม'}</span>}
        {typeMoved && mv.reprice && b.paid > total && <span className="sm" style={{ color: '#A35A00' }}>ลูกค้าชำระแล้ว {money(b.paid)} เกินยอดใหม่ {money(b.paid - total)} — คืนส่วนเกินให้ลูกค้าเอง แล้วกด “บันทึกการคืนเงิน” ที่แท็บการชำระเงิน</span>}
        <Field label="เหตุผลที่เปลี่ยนห้อง" value={mv.reason} onChange={(e) => setMv({ ...mv, reason: e.target.value })} required maxLength={300} placeholder="เช่น แอร์เสีย / ลูกค้าขออัปเกรด / จองผิดหมวด" />
      </>}
      {dirty && <div className="row" style={{ gap: 6 }}>
        <button className="btn sec sm" disabled={busy || dup || missing}>{moved ? 'บันทึกการเปลี่ยนห้อง' : 'บันทึกห้อง'}</button>
        <button type="button" className="btn ghost sm" onClick={() => { setPicks(init()); setMv({ reason: '', reprice: !b.ota }); }}>ยกเลิก</button>
      </div>}
    </form>
    {rm.length > 0 && <RemoveRoomsForm b={b} ids={rm} busy={busy} run={run} onClose={() => setRm([])} />}
  </>);
}

// จองมาจาก OTA: ลูกค้าจ่าย / ค่าบริการ / ที่พักได้รับ · Admin ใส่หรือแก้ทีหลังได้ แม้เช็คเอาท์แล้ว
function OtaBox({ b, busy, run, onView }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const [o, setO] = useState(null);
  const kept = b.status === 'cancelled' && b.noRefund;
  const admin = can(user, 'bookings_manage') && can(user, 'admin') && (['confirmed', 'checked_in', 'checked_out'].includes(b.status) || (kept && b.ota));
  if (!b.ota && (!admin || b.source !== 'staff')) return null;
  const docs = (b.docs || []).length ? '\nใบเสร็จที่ออกแล้วจะปรับยอดตาม (เลขที่เดิม)' : '';
  const save = async (e) => {
    e.preventDefault();
    const x = otaBody(o), rooms = b.total - b.extrasTotal;
    const total = (x.gross === b.ota?.gross ? rooms : x.gross + (b.ota ? Math.max(0, rooms - b.ota.gross) : 0)) + b.extrasTotal;
    const own = (b.pays || []).filter((p) => p.kind !== 'ota').reduce((a, p) => a + p.amount, 0);
    const dup = x.mode === 'prepaid' && !kept ? Math.max(0, Math.min(own, own + x.gross - total)) : 0;
    if (!(await confirm(`บันทึกยอด ${x.channel} ของ ${b.code}?\nลูกค้าจ่าย ${money(x.gross)} · ที่พักได้รับ ${x.net == null ? 'ยังไม่ระบุ' : money2(x.net)}${total !== b.total ? `\nยอดรวม ${money(b.total)} → ${money(total)}${docs}` : ''}${dup ? `\nเคยบันทึกรับชำระไว้ ${money(own)} ซ้ำกับที่จ่ายผ่าน ${x.channel} จะตัดออก ${money(dup)}` : ''}`, { ok: 'บันทึกยอด' }))) return;
    if (await run(() => ownerApi.otaPay(b.id, { ...x, replace: dup > 0 }))) setO(null);
  };
  const off = async () => { if (await confirm(`การจอง ${b.code} ไม่ได้มาจาก ${b.ota.channel}?\nเอายอด ${b.ota.channel} ออก${b.ota.mode === 'prepaid' ? ` · ${money(b.ota.gross)} จะกลับเป็นยอดค้างชำระ` : ''}${b.ota.files.length ? `\nรูปหลักฐานราคาที่แนบไว้ ${b.ota.files.length} รูปจะถูกลบถาวร` : ''}`, { danger: true, ok: 'เอาออก' }) && await run(() => ownerApi.otaPay(b.id, { channel: '' }))) setO(null); };
  if (o) return (
    <form className="box" onSubmit={save}>
      <div className="row between"><b>{b.ota ? 'แก้ยอด ' + b.ota.channel : 'จองมาจากเว็บจอง (OTA)'}</b><button type="button" className="btn ghost sm" onClick={() => setO(null)}>ปิด</button></div>
      <OtaPayFields value={o} channels={kept ? [b.ota.channel] : b.otaChannels} none="" onChange={(v) => setO(kept ? { ...v, gross: b.ota.gross, mode: b.ota.mode } : v)} />
      <div className="row" style={{ gap: 6 }}><button className="btn sm" disabled={busy || !o.channel || !(+o.gross > 0)}>บันทึกยอด</button>{b.ota && !kept && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={busy} onClick={off}>ไม่ได้มาจาก OTA</button>}</div>
    </form>
  );
  if (!b.ota) return <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => setO({ ...EMPTY_OTA, gross: b.total - b.extrasTotal })}>จองมาจาก Agoda / OTA · ใส่ยอดที่ได้รับ</button>;
  return (
    <div className="box">
      <div className="row between"><b>จองผ่าน {b.ota.channel}{b.ota.ref && <span className="muted sm"> · {b.ota.ref}</span>}</b>{admin && <button type="button" className="btn sec sm" disabled={busy} onClick={() => setO({ ...b.ota, net: b.ota.net ?? '' })}>{b.ota.net == null ? 'ใส่ยอดที่ได้รับ' : 'แก้ยอด'}</button>}</div>
      <KV k={`ลูกค้าจ่าย · ${b.ota.mode === 'hotel' ? 'จ่ายที่ที่พัก' : 'จ่ายผ่าน ' + b.ota.channel + ' แล้ว'}`}>{money(b.ota.gross)}</KV>
      {b.ota.net == null ? <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>ยังไม่ได้ใส่ยอดที่ที่พักได้รับจริง · รายได้นับยอดเต็มไปก่อน</span> : <>
        <KV k={`ค่าบริการ ${b.ota.channel}`}>-{money2(b.ota.fee)}</KV>
        <KV k="ที่พักได้รับจริง"><b>{money2(b.ota.net)}</b></KV></>}
      <div className="stack-sm"><div className="row between"><b className="sm">หลักฐานราคาจาก {b.ota.channel}{b.ota.files.length > 0 && ` (${b.ota.files.length})`}</b>{!b.ota.files.length && <span className="pill st-ending">ยังไม่ได้แนบ</span>}</div>
        <IdThumbs name="หลักฐานราคา" items={b.ota.files.map((f) => ({ key: f.id, src: f.src }))} onOpen={(src) => onView({ src, title: 'หลักฐานราคาจาก ' + b.ota.channel })} disabled={busy}
          onDel={can(user, 'bookings_manage') && can(user, 'admin') ? async (fid) => { if (await confirm('ลบหลักฐานราคารูปนี้?\nลบแล้วกู้คืนไม่ได้', { danger: true, ok: 'ลบ' })) run(() => ownerApi.delOtaFile(b.id, fid)); } : null} />
        {can(user, 'bookings_manage') && <ProofAdd left={b.otaFileMax - b.ota.files.length} disabled={busy} onAdd={async (v) => { for (const p of v) if (!(await run(() => ownerApi.addOtaFile(b.id, p)))) break; }} />}
        {b.ota.files.length > 0 && (b.docs || []).length > 0 && <span className="muted sm">พิมพ์คู่กับใบเสร็จได้: แท็บใบเสร็จ → เปิด/พิมพ์ → “พิมพ์พร้อมหลักฐาน {b.ota.channel}”</span>}</div>
      <span className="muted sm">ลูกค้าไม่เห็นข้อมูลนี้ · ใบเสร็จแสดงยอดเต็ม</span>
    </div>
  );
}

// รายการเสริมของการจอง: Admin เพิ่ม / เอาออก · ยอดรวมและใบเสร็จที่ออกแล้วปรับตาม
function ExtrasBox({ b, busy, run }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [notify, setNotify] = useState(false);
  const admin = b.status !== 'cancelled' && can(user, 'bookings_manage') && can(user, 'admin'), nights = Math.max(1, b.nights);
  if (!b.extras.length && !admin) return null;
  const docs = (b.docs || []).length ? '\nใบเสร็จที่ออกแล้วจะปรับยอดตาม (เลขที่เดิม)' : '';
  const many = b.items.length > 1, nameOf = (i) => (i.roomId ? 'ห้อง ' + i.roomNo : i.typeName);
  const add = async (xs) => {
    const amt = xs.reduce((a, x) => a + extraAmt(x, nights), 0), at = (x) => many ? ' · ' + nameOf(b.items.find((i) => i.id === x.room)) : '';
    if (!(await confirm(`เพิ่ม ${xs[0].name} ${money(amt)} ใน ${b.code}?\n${many || xs[0].qty > 1 ? xs.map((x) => `${x.qty} ชิ้น${at(x)}`).join('\n') + '\n' : ''}ยอดรวม ${money(b.total)} → ${money(b.total + amt)}${b.status === 'checked_out' ? '\nแขกเช็คเอาท์แล้ว · รับเงินแล้วบันทึกที่แท็บการชำระเงิน' : ''}${docs}`, { ok: 'เพิ่มรายการ' }))) return false;
    const done = await run(() => ownerApi.bookingExtras(b.id, { add: xs, notify }));
    if (done) setOpen(false);
    return done;
  };
  const del = async (x) => {
    const total = b.total - x.amount, over = Math.max(0, b.paid - total) - Math.max(0, b.paid - b.total);
    if (!(await confirm(`เอา ${x.name} ${money(x.amount)} ออกจาก ${b.code}?\nยอดรวม ${money(b.total)} → ${money(total)}${over > 0 ? `\nลูกค้าชำระเกิน ${money(over)} · คืนให้ลูกค้าเอง แล้วบันทึกที่แท็บการชำระเงิน` : ''}${docs}`, { danger: true, ok: 'เอาออก' }))) return;
    run(() => ownerApi.bookingExtras(b.id, { remove: [x.id] }));
  };
  const move = async (x, room) => {
    if (!(await confirm(`${x.name} เป็นของ${nameOf(b.items.find((i) => i.id === room))}?\nยอดรวมเท่าเดิม · ยอดจะอยู่ในบิลของห้องนี้${docs}`, { ok: 'บันทึกห้อง' }))) return;
    run(() => ownerApi.bookingExtras(b.id, { set: [{ id: x.id, room }] }));
  };
  return (<>
    {b.extras.length > 0 && <div className="box">
      <b>รายการเสริม ({b.extras.length})</b>
      {b.extras.map((x) => (
        <div key={x.id} className="row between" style={{ gap: 8, borderTop: '1px solid var(--line2)', paddingTop: 8, flexWrap: 'nowrap' }}>
          <span style={{ minWidth: 0 }}>{x.name}{x.qty > 1 && <b> × {x.qty}</b>}<span className="muted sm" style={{ display: 'block' }}>{[extraCalc(x, b.nights), many && !admin && x.roomNo && 'ห้อง ' + x.roomNo, `${x.by || 'ระบบ'} · ${th(x.at)}`].filter(Boolean).join(' · ')}</span>
            {many && admin && <select aria-label={'ห้องที่ขอ ' + x.name} style={{ width: 'auto', minHeight: 36, marginTop: 4, ...(x.room ? {} : { borderColor: '#A35A00' }) }} disabled={busy} value={x.room || ''} onChange={(e) => move(x, e.target.value)}>{!x.room && <option value="" disabled>ยังไม่ระบุห้อง</option>}{b.items.map((i) => <option key={i.id} value={i.id}>{nameOf(i)}</option>)}</select>}</span>
          <span className="row" style={{ gap: 8, flex: 'none', flexWrap: 'nowrap' }}><span>{money(x.amount)}</span>{admin && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={busy} aria-label={'เอาออก ' + x.name} onClick={() => del(x)}>เอาออก</button>}</span>
        </div>
      ))}
    </div>}
    {admin && (open ? <div className="stack-sm">
      <ExtraForm menu={b.extraMenu} nights={nights} rooms={b.items.map((i) => ({ id: i.id, name: nameOf(i), sub: i.typeName }))} busy={busy} onAdd={add} onClose={() => setOpen(false)} />
      <Check label="แจ้งลูกค้า (อีเมล / LINE ที่ลูกค้าเลือกไว้)" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
    </div> : <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => setOpen(true)}>+ เพิ่มรายการเสริม</button>)}
  </>);
}

// เอาบางห้องออกจากการจอง (Admin): สรุปยอดใหม่ / เงินที่ต้องคืน / เงินประกัน / ใบเสร็จที่จะปรับ ก่อนยืนยัน
function RemoveRoomsForm({ b, ids, busy, run, onClose }) {
  const confirm = useConfirm();
  const [reason, setReason] = useState('');
  const [notify, setNotify] = useState(b.status !== 'checked_in');
  const [kdBack, setKdBack] = useState(false), [kdMethod, setKdMethod] = useState('cash');
  const [pv, setPv] = useState(null), [err, setErr] = useState('');
  const key = ids.join();
  useEffect(() => {
    let off = false; setErr('');
    ownerApi.removeRooms(b.id, { itemIds: ids, preview: true }).then((r) => !off && setPv(r)).catch((x) => !off && (setPv(null), setErr(x.message)));
    return () => { off = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const back = pv?.kd?.held && kdBack ? pv.kd.cut : 0, was = pv ? Math.max(0, pv.paid - pv.oldTotal) : 0; // was = ชำระเกินอยู่ก่อนแล้ว (เช่น เอาห้องออกรอบก่อน)
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(`เอาห้อง ${pv.rooms} ออกจาก ${b.code}?\nเหลือ ${pv.n} ห้อง · ยอดรวม ${money(pv.oldTotal)} → ${money(pv.total)}\nห้องที่เอาออกจะเปิดให้คนอื่นจองได้ทันที`, { danger: true, ok: 'เอาห้องออก' }))) return;
    run(() => ownerApi.removeRooms(b.id, { itemIds: ids, reason, notify, kdBack, kdMethod }));
  };
  return (
    <form className="box stack-sm" style={{ borderColor: 'var(--danger)' }} onSubmit={submit}>
      <div className="row between"><b>เอาห้องออก {pv ? `· ${pv.rooms}` : ''}</b><button type="button" className="btn ghost sm" onClick={onClose}>ยกเลิก</button></div>
      {err && <ErrorBox error={{ message: err }} />}
      {!pv && !err && <Loading />}
      {pv && !err && <>
        <div className="box" style={{ background: 'var(--tint)' }}>
          <KV k={`เหลือ ${pv.n} ห้อง`}>{pv.left}</KV>
          {pv.extras && <KV k="รายการเสริมที่ออกไปด้วย">{pv.extras}</KV>}
          <KV k="ยอดรวม">{money(pv.oldTotal)} → <b>{money(pv.total)}</b> <span className="muted sm">(-{money(pv.cut)})</span></KV>
          {pv.deposit !== pv.oldDeposit && <KV k="มัดจำที่ลูกค้าต้องโอน">{money(pv.oldDeposit)} → <b>{money(pv.deposit)}</b></KV>}
          <KV k="ชำระค่าห้องแล้ว">{money(pv.paid)}</KV>
          {pv.over > 0 ? <KV k="ต้องคืนค่าห้องให้ลูกค้า"><b style={{ color: '#A35A00' }}>{money(pv.over)}</b>{was > 0 && <div className="muted sm">รอบนี้ {money(pv.over - was)} · เกินอยู่ก่อนแล้ว {money(was)} (ถ้าคืนไปแล้วไม่ต้องคืนซ้ำ)</div>}</KV>
            : <KV k="ค้างชำระค่าห้อง"><b style={{ color: pv.due ? '#A35A00' : 'var(--brand)' }}>{money(pv.due)}</b></KV>}
          {pv.kd && <KV k={pv.kd.label}>{pv.kd.held && !kdBack ? <>รับไว้ <b>{money(pv.kd.old)}</b> <span className="muted sm">คืนทั้งหมดตอนเช็คเอาท์</span></> : <>{money(pv.kd.old)} → <b>{money(pv.kd.now)}</b></>}</KV>}
          {pv.docs.length > 0 && <span className="sm">ใบเสร็จที่ออกแล้วจะปรับยอด: {docsChange(pv.docs)} (เลขที่เดิม · บันทึกว่าแก้ไข)</span>}
        </div>
        {pv.kd?.held && <Check label={`คืน${pv.kd.label}ของห้องที่เอาออกให้ลูกค้าแล้ว ${money(pv.kd.cut)}`} checked={kdBack} onChange={(e) => setKdBack(e.target.checked)} />}
        {back > 0 && <Radios name="kdbm" value={kdMethod} onChange={setKdMethod} options={PAY_METHODS} />}
        {pv.over > 0 && <span className="sm" style={{ color: '#A35A00' }}>คืนเงินให้ลูกค้าเองรวม {money(pv.over - was + back)}{back ? ` (ค่าห้อง ${money(pv.over - was)} + ${pv.kd.label} ${money(back)})` : ''} · ระบบไม่ได้โอนให้ · คืนค่าห้องแล้วกด “บันทึกการคืนเงิน” ที่แท็บการชำระเงิน</span>}
        {pv.stayed > 0 && <span className="sm" style={{ color: 'var(--danger)' }}>แขกเข้าพักมาแล้ว {pv.stayed} คืน · ค่าห้องทุกคืนของห้องที่เอาออกจะถูกตัดออกจากยอด</span>}
        {pv.guests > pv.cap && <span className="sm" style={{ color: '#A35A00' }}>ห้องที่เหลือพักได้ {pv.cap} ท่าน แต่การจองระบุ {pv.guests} ท่าน · แก้จำนวนผู้เข้าพักได้ที่ “แก้ไขข้อมูลลูกค้า”</span>}
        <Field label="เหตุผลที่เอาห้องออก" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} placeholder="เช่น ลูกค้ามาน้อยกว่าที่จอง" />
        <Check label="แจ้งลูกค้า (อีเมล / LINE ที่ลูกค้าเลือกไว้)" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <button className="btn danger fill" style={{ justifySelf: 'start' }} disabled={busy}>เอาออก {ids.length} ห้อง</button>
      </>}
    </form>
  );
}

// อยู่ต่อ / เข้าพักเร็วขึ้น (ก่อนเช็คอินเท่านั้น): เพิ่มคืน · ห้องเดิมไม่ว่าง → เลือกห้องใหม่/หมวดใหม่ · รับชำระส่วนเพิ่ม + แนบสลิป · ใบเสร็จที่ออกแล้วปรับยอดตาม
function ExtendForm({ b, busy, run, onClose }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const canEarly = b.status !== 'checked_in';
  const [early, setEarly] = useState(false); // true = ลูกค้าขอเข้าพักเร็วขึ้น (เพิ่มคืนก่อนวันเข้าเดิม)
  const [co, setCo] = useState(addDays(b.checkout, 1));
  const [ci, setCi] = useState(addDays(b.checkin, -1));
  const [notify, setNotify] = useState(true);
  const [picks, setPicks] = useState(b.items.map(() => ({}))); // { typeId, roomId, extra } ที่เลือกเอง
  const [pay, setPay] = useState({ on: false, amount: '', method: 'transfer', slip: null });
  const [pv, setPv] = useState(null), [err, setErr] = useState('');
  const body = (preview) => ({
    ...(early ? { checkin: ci, notify } : { checkout: co }), preview,
    items: picks.map((p) => ({ typeId: p.typeId, roomId: p.roomId, extra: p.extra === '' || p.extra == null ? undefined : +p.extra })),
    ...(preview || !pay.on ? {} : { pay: { amount: +pay.amount || Math.min(pv?.addSum || 0, pv?.due || 0), method: pay.method, slip: pay.method === 'transfer' ? pay.slip : null } }),
  });
  const key = JSON.stringify([early, ci, co, picks]);
  useEffect(() => {
    let off = false; setErr('');
    const t = setTimeout(() => ownerApi.extendStay(b.id, body(true)).then((r) => !off && setPv(r)).catch((x) => !off && (setPv(null), setErr(x.message))), 250);
    return () => { off = true; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPick = (k, v) => setPicks(picks.map((p, j) => (j === k ? { ...p, ...v } : p)));
  const typeOf = (id) => pv?.typeOpts.find((x) => x.id === id) || { rooms: [], extra: 0 };
  const missing = pv?.items.some((it) => !it.pick.roomId);
  const ids = (pv?.items || []).map((it) => it.pick.roomId).filter(Boolean);
  const dup = ids.some((x, i) => ids.indexOf(x) !== i);
  const sel = { minHeight: 36, width: 'auto', maxWidth: '100%' };
  const mode = (v) => { setEarly(v); setPicks(b.items.map(() => ({}))); setPv(null); };
  const what = early ? `เข้าพักเร็วขึ้น +${pv?.add} คืน (เช็คอิน ${th(ci)})` : `อยู่ต่อ +${pv?.add} คืน ถึง ${th(co)}`;
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(`ยืนยัน${what} · ค่าห้องเพิ่ม ${money(pv.addSum)}${pv.extAdd ? ` + รายการเสริม ${money(pv.extAdd)}` : ''}?`, { ok: early ? 'ยืนยันเพิ่มคืน' : 'ยืนยันอยู่ต่อ' }))) return;
    if (await run(() => ownerApi.extendStay(b.id, body(false)))) onClose();
  };
  return (
    <form className="box stack-sm" style={{ borderColor: 'var(--brand)' }} onSubmit={submit}>
      <div className="row between"><b>{canEarly ? 'เพิ่มคืน' : 'อยู่ต่อ / เพิ่มคืน'}</b><button type="button" className="btn ghost sm" onClick={onClose}>ปิด</button></div>
      {canEarly && <div className="seg" role="group" aria-label="เพิ่มคืนช่วงไหน">
        <a href="#" className={!early ? 'on' : ''} onClick={(e) => { e.preventDefault(); mode(false); }}>อยู่ต่อ (หลังวันออก)</a>
        <a href="#" className={early ? 'on' : ''} onClick={(e) => { e.preventDefault(); mode(true); }}>เข้าพักเร็วขึ้น (ก่อนวันเข้า)</a>
      </div>}
      {early ? <div className="row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Field label={`เช็คอินใหม่ (เดิม ${th(b.checkin)} · วันออกเดิม ${th(b.checkout)})`} type="date" value={ci} min={b.today} max={addDays(b.checkin, -1)} onChange={(e) => e.target.value && setCi(e.target.value)} />
        <div className="chips">{[1, 2, 3].map((n) => <button key={n} type="button" className={'chip' + (ci === addDays(b.checkin, -n) ? ' on' : '')} onClick={() => setCi(addDays(b.checkin, -n))}>มาก่อน {n} คืน</button>)}</div>
      </div> : <div className="row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Field label={`เช็คเอาท์ใหม่ (เดิม ${th(b.checkout)})`} type="date" value={co} min={addDays(b.checkout, 1)} onChange={(e) => e.target.value && setCo(e.target.value)} />
        <div className="chips">{[1, 2, 3, 7].map((n) => <button key={n} type="button" className={'chip' + (co === addDays(b.checkout, n) ? ' on' : '')} onClick={() => setCo(addDays(b.checkout, n))}>+{n} คืน</button>)}</div>
      </div>}
      {err && <ErrorBox error={{ message: err }} />}
      {!pv && !err && <Loading />}
      {pv && <>
        <div className="tblw"><table className="tbl" style={{ background: 'transparent' }}>
          <thead><tr><th>ห้อง</th><th>คืนที่เพิ่ม ({pv.before ? `${th(pv.checkin)} – ${th(pv.oldCheckin)}` : `${th(pv.oldCheckout)} – ${th(pv.checkout)}`})</th><th style={{ textAlign: 'right' }}>ค่าห้องเพิ่ม</th></tr></thead>
          <tbody>{pv.items.map((it, k) => {
            const p = picks[k], move = it.pick.roomId !== it.roomId || it.pick.typeId !== it.typeId;
            return (
              <tr key={it.id}>
                <td><span className="rno">{it.roomNo}</span> <span className="muted sm">{it.typeName}</span></td>
                <td>
                  {it.sameFree && !move ? <span style={{ color: 'var(--brand)' }}>✓ ห้องเดิมว่าง {pv.before ? 'ใช้ห้องเดิม' : 'พักต่อห้องเดิม'}</span>
                    : !it.sameFree && <div className="sm" style={{ color: '#A35A00' }}>{it.roomId ? `ห้อง ${it.roomNo} ไม่ว่างคืนที่เพิ่ม` : 'ยังไม่ได้จัดห้อง'} · เลือกห้องใหม่</div>}
                  <div className="row" style={{ gap: 6, marginTop: 4 }}>
                    <select aria-label={'หมวดห้องสำหรับอยู่ต่อ รายการที่ ' + (k + 1)} style={sel} value={it.pick.typeId} onChange={(e) => setPick(k, { typeId: e.target.value, roomId: e.target.value === it.typeId && it.sameFree ? it.roomId : undefined, extra: '' })}>
                      {pv.typeOpts.map((x) => <option key={x.id} value={x.id} disabled={!x.rooms.length && !(x.id === it.typeId && it.sameFree)}>{x.name}{x.id === it.typeId ? ' (เดิม)' : ''} · {x.rooms.length ? `ว่าง ${x.rooms.length}` : 'เต็ม'}</option>)}
                    </select>
                    <select aria-label={'เลขห้องสำหรับอยู่ต่อ รายการที่ ' + (k + 1)} style={sel} value={it.pick.roomId || ''} onChange={(e) => setPick(k, { typeId: it.pick.typeId, roomId: e.target.value || undefined })}>
                      {!it.pick.roomId && <option value="">— เลือกเลขห้อง —</option>}
                      {it.sameFree && it.pick.typeId === it.typeId && <option value={it.roomId}>ห้อง {it.roomNo} (ห้องเดิม)</option>}
                      {typeOf(it.pick.typeId).rooms.filter((n) => n.id !== it.roomId).map((n) => <option key={n.id} value={n.id}>ห้อง {n.number}{n.floor && ' · ' + floorTxt(n.floor)}</option>)}
                    </select>
                  </div>
                  {move && it.pick.roomId && <div className="muted sm">ย้ายไปห้อง {it.pick.roomNo}{b.status === 'checked_in' ? ` ตั้งแต่ ${th(pv.from)}` : ' ตั้งแต่เช็คอิน'} · คืนเดิมราคาเดิม</div>}
                </td>
                <td style={{ textAlign: 'right', minWidth: 120 }}>
                  <input aria-label={'ค่าห้องเพิ่ม รายการที่ ' + (k + 1)} type="number" min={0} style={{ width: 110, textAlign: 'right' }} value={p.extra ?? ''} placeholder={String(it.calc)} onChange={(e) => setPick(k, { extra: e.target.value })} />
                  <div className="muted sm">{p.extra !== '' && p.extra != null && +p.extra !== it.calc ? `ราคาระบบ ${money(it.calc)}` : 'ตามราคารายวัน'}</div>
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
        {b.status === 'checked_in' && pv.items.some((it) => !it.sameFree) && <span className="muted sm">ระบบเก็บ 1 ห้องต่อการจอง ห้องใหม่จึงต้องว่างตั้งแต่ {th(pv.from)} (วันที่ย้าย) ถึง {th(pv.checkout)}</span>}
        {dup && <span className="sm" style={{ color: 'var(--danger)' }}>เลือกห้องซ้ำกัน</span>}
        <div className="box" style={{ background: 'var(--tint)' }}>
          <KV k="เข้าพักใหม่">{th(pv.checkin)} – {th(pv.checkout)} · {pv.nights} คืน (+{pv.add})</KV>
          <KV k="ค่าห้องเพิ่ม"><b>{money(pv.addSum)}</b></KV>
          {pv.extAdd > 0 && <KV k="รายการเสริมที่คิดต่อคืน">+{money(pv.extAdd)}</KV>}
          <KV k="ยอดรวม">{money(pv.oldTotal)} → <b>{money(pv.total)}</b></KV>
          <KV k="ชำระแล้ว">{money(pv.paid)}</KV>
          <KV k="ค้างชำระหลังเพิ่มคืน"><b style={{ color: pv.due ? '#A35A00' : 'var(--brand)' }}>{money(pv.due)}</b></KV>
          {pv.docs.length > 0 && <span className="sm">ใบเสร็จที่ออกแล้วจะปรับยอด: {docsChange(pv.docs)} (เลขที่เดิม · บันทึกว่าแก้ไข)</span>}
        </div>
        {can(user, 'payments') && pv.due > 0 && <div className="stack-sm">
          <Check label="รับชำระส่วนเพิ่มตอนนี้" checked={pay.on} onChange={(e) => setPay({ ...pay, on: e.target.checked })} />
          {pay.on && <>
            <Field label="จำนวนเงิน (บาท)" type="number" min={1} max={pv.due} placeholder={String(Math.min(pv.addSum, pv.due))} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            <Radios name="extpm" value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} options={PAY_METHODS} />
            <PaySlip method={pay.method} value={pay.slip} onChange={(v) => setPay({ ...pay, slip: v })} />
          </>}
        </div>}
        {early && <Check label="แจ้งลูกค้า (อีเมล / LINE ที่ลูกค้าเลือกไว้)" checked={notify} onChange={(e) => setNotify(e.target.checked)} />}
        <button className="btn" style={{ justifySelf: 'start' }} disabled={busy || missing || dup}>{early ? `ยืนยันเข้าพักเร็วขึ้น +${pv.add} คืน` : `ยืนยันอยู่ต่อ +${pv.add} คืน`}</button>
      </>}
    </form>
  );
}

// เลื่อนวันเข้าพัก (ก่อนเช็คอิน): ทั้งการจองหน้าเคาน์เตอร์และที่ลูกค้าจองเอง · เลือกได้เฉพาะห้องที่ว่างตลอดช่วงใหม่
// เปลี่ยนห้อง / หมวดห้องได้ · ค่าห้องคิดตามราคาช่วงใหม่ (แก้เองได้) · ใบเสร็จที่ออกแล้วปรับตาม · แจ้งลูกค้า
function DatesForm({ b, busy, run, onClose }) {
  const confirm = useConfirm();
  const [ci, setCi] = useState(b.checkin < b.today ? b.today : b.checkin);
  const [co, setCo] = useState(addDays(b.checkin < b.today ? b.today : b.checkin, b.nights));
  const [picks, setPicks] = useState(b.items.map(() => ({}))); // { typeId, roomId, total } ที่เลือกเอง
  const [reason, setReason] = useState('');
  const [notify, setNotify] = useState(true);
  const [pv, setPv] = useState(null), [err, setErr] = useState('');
  const body = (preview) => ({
    checkin: ci, checkout: co, preview, reason, notify,
    items: picks.map((p) => ({ typeId: p.typeId, roomId: p.roomId, total: p.total === '' || p.total == null ? undefined : +p.total })),
  });
  const key = JSON.stringify([ci, co, picks]);
  useEffect(() => {
    let off = false; setErr('');
    const t = setTimeout(() => ownerApi.changeDates(b.id, body(true)).then((r) => !off && setPv(r)).catch((x) => !off && (setPv(null), setErr(x.message))), 250);
    return () => { off = true; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPick = (k, v) => setPicks(picks.map((p, j) => (j === k ? { ...p, ...v } : p)));
  // เปลี่ยนวันเข้าพัก = เลื่อนวันออกตามจำนวนคืนเดิม · ห้อง/ราคาที่เลือกไว้ล้างใหม่ (ห้องว่างเปลี่ยนตามช่วง)
  const moveCi = (v) => { if (!v) return; const n = pv?.nights || b.nights; setCi(v); setCo(addDays(v, n)); setPicks(b.items.map(() => ({}))); };
  const moveCo = (v) => { if (!v) return; setCo(v); setPicks(picks.map((p) => ({ ...p, total: '' }))); };
  const typeOf = (id) => pv?.typeOpts.find((x) => x.id === id) || { rooms: [], price: 0 };
  const missing = pv?.items.some((it) => !it.pick.roomId && (it.roomId || it.pick.typeId !== it.typeId));
  const ids = (pv?.items || []).map((it) => it.pick.roomId).filter(Boolean);
  const dup = ids.some((x, i) => ids.indexOf(x) !== i);
  const same = pv && ci === b.checkin && co === b.checkout && pv.items.every((it) => it.pick.roomId === it.roomId && it.pick.typeId === it.typeId && it.total === it.oldTotal);
  const sel = { minHeight: 36, width: 'auto', maxWidth: '100%' };
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(`ยืนยันเลื่อน ${b.code} เป็น ${th(ci)} – ${th(co)} (${pv.nights} คืน) · ยอดรวม ${money(pv.total)}?`, { ok: 'ยืนยันเลื่อนวัน' }))) return;
    if (await run(() => ownerApi.changeDates(b.id, body(false)))) onClose();
  };
  return (
    <form className="box stack-sm" style={{ borderColor: 'var(--brand)' }} onSubmit={submit}>
      <div className="row between"><b>เลื่อนวันเข้าพัก / เปลี่ยนห้อง</b><button type="button" className="btn ghost sm" onClick={onClose}>ปิด</button></div>
      <span className="muted sm">เดิม {th(b.checkin)} – {th(b.checkout)} · {b.nights} คืน · เลือกได้เฉพาะห้องที่ว่างตลอดช่วงใหม่</span>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Field label="เช็คอินใหม่" type="date" value={ci} min={pv?.minDay || b.today} onChange={(e) => moveCi(e.target.value)} />
        <Field label="เช็คเอาท์ใหม่" type="date" value={co} min={addDays(ci, 1)} onChange={(e) => moveCo(e.target.value)} />
        {pv && <span className="sm" style={{ paddingBottom: 8 }}><b>{pv.nights} คืน</b>{pv.nights !== pv.oldNights && <span className="muted"> (เดิม {pv.oldNights})</span>}</span>}
      </div>
      {err && <ErrorBox error={{ message: err }} />}
      {!pv && !err && <Loading />}
      {pv && <>
        <div className="tblw"><table className="tbl" style={{ background: 'transparent' }}>
          <thead><tr><th>ห้องเดิม</th><th>ห้องช่วงใหม่ ({th(pv.checkin)} – {th(pv.checkout)})</th><th style={{ textAlign: 'right' }}>ค่าห้อง</th></tr></thead>
          <tbody>{pv.items.map((it, k) => {
            const p = picks[k], move = it.pick.roomId !== it.roomId || it.pick.typeId !== it.typeId;
            return (
              <tr key={it.id}>
                <td><span className="rno">{it.roomNo}</span> <span className="muted sm">{it.typeName}</span><div className="muted sm">{money(it.oldTotal)}</div></td>
                <td>
                  {it.sameFree && !move ? <span style={{ color: 'var(--brand)' }}>✓ ห้องเดิมว่าง ใช้ห้องเดิม</span>
                    : it.roomId && !it.sameFree ? <div className="sm" style={{ color: '#A35A00' }}>ห้อง {it.roomNo} ไม่ว่างช่วงใหม่ · เลือกห้องใหม่</div>
                    : !it.roomId && !move ? <span className="muted sm">ยังไม่จัดห้อง (จัดทีหลังได้)</span> : null}
                  <div className="row" style={{ gap: 6, marginTop: 4 }}>
                    <select aria-label={'หมวดห้องช่วงใหม่ รายการที่ ' + (k + 1)} style={sel} value={it.pick.typeId} onChange={(e) => setPick(k, { typeId: e.target.value, roomId: e.target.value === it.typeId && it.sameFree ? it.roomId : undefined, total: '' })}>
                      {pv.typeOpts.map((x) => <option key={x.id} value={x.id} disabled={!x.rooms.length && !(x.id === it.typeId && it.sameFree)}>{x.name}{x.id === it.typeId ? ' (เดิม)' : ''} · {x.rooms.length ? `ว่าง ${x.rooms.length}` : 'เต็ม'}</option>)}
                    </select>
                    <select aria-label={'เลขห้องช่วงใหม่ รายการที่ ' + (k + 1)} style={sel} value={it.pick.roomId || ''} onChange={(e) => setPick(k, { typeId: it.pick.typeId, roomId: e.target.value || undefined })}>
                      {!it.pick.roomId && <option value="">— {!it.roomId && it.pick.typeId === it.typeId ? 'ยังไม่จัดห้อง' : 'เลือกเลขห้อง'} —</option>}
                      {it.sameFree && it.pick.typeId === it.typeId && <option value={it.roomId}>ห้อง {it.roomNo} (ห้องเดิม)</option>}
                      {typeOf(it.pick.typeId).rooms.filter((n) => n.id !== it.roomId).map((n) => <option key={n.id} value={n.id}>ห้อง {n.number}{n.floor && ' · ' + floorTxt(n.floor)}</option>)}
                    </select>
                  </div>
                  {move && it.pick.roomId && <div className="muted sm">ย้ายไปห้อง {it.pick.roomNo}{it.pick.typeId !== it.typeId ? ` (${it.pick.typeName})` : ''}</div>}
                </td>
                <td style={{ textAlign: 'right', minWidth: 120 }}>
                  <input aria-label={'ค่าห้องช่วงใหม่ รายการที่ ' + (k + 1)} type="number" min={0} style={{ width: 110, textAlign: 'right' }} value={p.total ?? ''} placeholder={String(it.calc)} onChange={(e) => setPick(k, { total: e.target.value })} />
                  <div className="muted sm">{p.total !== '' && p.total != null && +p.total !== it.calc ? `ราคาระบบ ${money(it.calc)}` : 'ตามราคารายวัน'}</div>
                  {!(p.total !== '' && p.total != null) && it.calc !== it.oldTotal && <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => setPick(k, { total: String(it.oldTotal) })}>ใช้ราคาเดิม {money(it.oldTotal)}</button>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
        {dup && <span className="sm" style={{ color: 'var(--danger)' }}>เลือกห้องซ้ำกัน</span>}
        <div className="box" style={{ background: 'var(--tint)' }}>
          <KV k="เข้าพักใหม่">{th(pv.checkin)} – {th(pv.checkout)} · {pv.nights} คืน</KV>
          {pv.discount && <KV k={`ส่วนลด (${discText(pv.discount)})`}><span style={{ color: 'var(--danger)' }}>-{money(pv.discount.amount)}</span> <span className="muted sm">จาก {money(pv.sub)}</span></KV>}
          {pv.extNew > 0 && <KV k="รายการเสริม">{pv.extNew !== pv.extOld && <>{money(pv.extOld)} → </>}{money(pv.extNew)}</KV>}
          <KV k="ยอดรวม">{money(pv.oldTotal)} → <b>{money(pv.total)}</b>{pv.total !== pv.oldTotal && <span className="muted sm"> ({pv.total > pv.oldTotal ? '+' : '-'}{money(Math.abs(pv.total - pv.oldTotal))})</span>}</KV>
          {pv.deposit !== pv.oldDeposit && <KV k="มัดจำที่ลูกค้าต้องโอน">{money(pv.oldDeposit)} → <b>{money(pv.deposit)}</b></KV>}
          <KV k="ชำระแล้ว">{money(pv.paid)}</KV>
          <KV k="ค้างชำระหลังเลื่อน"><b style={{ color: pv.due ? '#A35A00' : 'var(--brand)' }}>{money(pv.due)}</b></KV>
          {pv.over > 0 && <span className="sm" style={{ color: '#A35A00' }}>ลูกค้าชำระแล้วเกินยอดใหม่ {money(pv.over)} — คืนส่วนเกินให้ลูกค้าเอง แล้วกด “บันทึกการคืนเงิน” ที่แท็บการชำระเงิน</span>}
          {pv.docs.length > 0 && <span className="sm">ใบเสร็จที่ออกแล้วจะปรับเป็นวันเข้าพักใหม่: {docsChange(pv.docs)} (เลขที่เดิม · บันทึกว่าแก้ไข)</span>}
        </div>
        <Field label="เหตุผล (ไม่บังคับ)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="เช่น ลูกค้าขอเลื่อนวัน" />
        <Check label="แจ้งลูกค้า (อีเมล / LINE ที่ลูกค้าเลือกไว้)" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <button className="btn" style={{ justifySelf: 'start' }} disabled={busy || missing || dup || same}>ยืนยันเลื่อนวัน</button>
      </>}
    </form>
  );
}

function CheckoutForm({ b, onDone, busy }) {
  const { user } = useAuth();
  const confirm = useConfirm(), toast = useToast();
  const kd = b.keyDep || {};
  // เช็คเอาท์ก่อนวันออก: ปุ่มสีแดง · ห้องว่างทันที (ขายคืนนี้ได้) · ค่าห้องไม่เปลี่ยน
  const early = b.today && b.today < b.checkout;
  const [f, setF] = useState({ payDue: b.due > 0, pm: 'cash', refund: kd.status === 'held', deduct: 0, reason: '', refundMethod: 'cash' });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  return (
    <form className="box" style={early ? { borderColor: 'var(--danger)' } : undefined} onSubmit={async (e) => {
      e.preventDefault();
      if (early && !(await confirm(`ลูกค้าเช็คเอาท์ก่อนกำหนด (${th(b.checkout)})
ห้อง ${b.items.map((i) => i.roomNo).join(', ')} จะว่างทันที ขายคืนนี้ได้เลย`, { title: 'เช็คเอาท์ก่อนเวลา', danger: true, ok: 'เช็คเอาท์ก่อนเวลา' }))) return;
      if (f.refund && kd.status === 'held' && f.refundMethod === 'transfer' && kd.amount - (+f.deduct || 0) > 0 && !f.refundSlip) { toast('แนบสลิปการโอนคืน' + kd.label + 'ก่อนเช็คเอาท์', true); return; }
      if (!early && !(await confirm(`ยืนยันเช็คเอาท์ ${b.code} · ห้อง ${b.items.map((i) => i.roomNo).join(', ')}?${f.payDue && b.due > 0 ? `\nรับชำระ ${money(b.due)}` : ''}${f.refund && kd.status === 'held' ? `\nคืน${kd.label} ${money(kd.amount - (+f.deduct || 0))}` : ''}`, { ok: 'เช็คเอาท์' }))) return;
      onDone(f);
    }}>
      <b>{early ? 'เช็คเอาท์ก่อนเวลา' : 'เช็คเอาท์'}</b>
      {early && <span className="sm" style={{ color: '#7A1F14' }}>กำหนดออก {th(b.checkout)} — เช็คเอาท์วันนี้ ({th(b.today)}) แล้วห้องจะว่างทันที · ยอดค่าห้อง {money(b.total)} ไม่เปลี่ยน (ถ้าจะคืนเงินบางส่วน ทำแยกเอง)</span>}
      {b.due > 0 && can(user, 'payments') && <><Check label={`รับชำระยอดค้าง ${money(b.due)}`} checked={f.payDue} onChange={set('payDue')} />{f.payDue && <Radios name="pm2" value={f.pm} onChange={set('pm')} options={PAY_METHODS} />}{f.payDue && <PaySlip method={f.pm} value={f.slip} onChange={(v) => setF({ ...f, slip: v })} />}</>}
      {kd.status === 'held' && can(user, 'deposit') && <>
        <Check label={`คืน${kd.label} ตอนนี้`} checked={f.refund} onChange={set('refund')} />
        {f.refund && <div className="grid">
          <Field label="หักเงินประกัน (บาท)" type="number" min={0} max={kd.amount} value={f.deduct} onChange={set('deduct')} />
          <Field label="เหตุผลที่หัก (ถ้ามี)" value={f.reason} onChange={set('reason')} />
        </div>}
        {f.refund && <Radios name="rm" value={f.refundMethod} onChange={set('refundMethod')} options={[['cash', 'เงินสด'], ['transfer', 'โอนคืน']]} />}
        {f.refund && f.refundMethod === 'transfer' && <RefundAccBox acc={kd.refundAcc} amount={kd.amount - (+f.deduct || 0)} label={kd.label} toast={toast} />}
        {f.refund && f.refundMethod === 'transfer' && kd.amount - (+f.deduct || 0) > 0 && <SlipInput value={f.refundSlip} onChange={(v) => setF((o) => ({ ...o, refundSlip: v }))} label="แนบสลิปโอนคืน (บังคับ)" />}
      </>}
      <button className={'btn' + (early ? ' danger fill' : '')} style={{ justifySelf: 'start' }} disabled={busy}>{early ? 'เช็คเอาท์ก่อนเวลา' : 'ยืนยันเช็คเอาท์'}</button>
    </form>
  );
}

// ฟอร์มข้อมูลผู้ซื้อ · tax = เอกสารเต็มรูป (ชื่อ/เลขผู้เสียภาษี/โทร/สาขา/ที่อยู่) · ไม่ใช่ = ใบเสร็จ (ชื่อ/โทร)
// เลือกห้อง (แยกบิล / แยกจ่าย): ติ๊กห้อง + ยอดของแต่ละห้อง · amount = ช่องยอดที่แสดง (net / due)
function RoomPick({ b, value, onChange, amount = 'net', note }) {
  return (
    <div className="stack-sm">
      {b.items.map((i) => (
        <div key={i.id} className="row between" style={{ gap: 8 }}>
          <Check label={<><b>{i.roomId ? 'ห้อง ' + i.roomNo : 'ยังไม่จัดห้อง'}</b> <span className="muted sm">{i.typeName}{i.ext > 0 && amount === 'net' ? ` · รวมรายการเสริม ${money(i.ext)}` : ''}{note?.(i) ? ' · ' + note(i) : ''}</span></>}
            checked={value.includes(i.id)} onChange={(e) => onChange(b.items.map((x) => x.id).filter((x) => (x === i.id ? e.target.checked : value.includes(x))))} />
          <span>{amount === 'due' && !i.due ? <span className="muted sm">ชำระครบ</span> : money(i[amount])}</span>
        </div>
      ))}
    </div>
  );
}
const pickSum = (b, ids, k) => b.items.filter((i) => ids.includes(i.id)).reduce((a, i) => a + i[k], 0);
// ใบเสร็จที่ออกแล้วกับยอดใหม่ เช่น "RC6912-0001 ฿3,000 → ฿4,500"
const docsChange = (docs) => docs.map((x) => `${x.no} ${money(x.old)} → ${money(x.total)}`).join(', ');

// แนบ / เปลี่ยนสลิปที่ลูกค้าโอนเงินประกันมา ภายหลัง
function DepSlipAdd({ b, has, busy, ask, run }) {
  const [slip, setSlip] = useState(null), l = b.keyDep.label;
  return (
    <div className="stack-sm">
      <SlipInput value={slip} onChange={setSlip} label={(has ? 'เปลี่ยนสลิป' : 'แนบสลิป') + l} />
      {slip && <button type="button" className="btn sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => ask(has ? `เปลี่ยนสลิป${l}เป็นรูปที่เลือก?` : `บันทึกสลิป${l}?`, () => run(() => ownerApi.depositSlip(b.id, slip)), { ok: 'บันทึกสลิป' }).then((ok) => ok && setSlip(null))}>บันทึกสลิป{l}</button>}
    </div>
  );
}

// แนบ / เปลี่ยนสลิปโอนคืนเงินประกัน ภายหลัง
function RefundSlipAdd({ b, has, busy, ask, run }) {
  const [slip, setSlip] = useState(null);
  if (has && !slip) return <SlipInput value={null} onChange={setSlip} label="เปลี่ยนสลิปโอนคืน" />;
  return (
    <div className="stack-sm">
      {!has && <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>ยังไม่มีสลิปโอนคืน — แนบเก็บไว้เป็นหลักฐาน</span>}
      <SlipInput value={slip} onChange={setSlip} label={has ? 'เปลี่ยนสลิปโอนคืน' : 'แนบสลิปโอนคืน'} />
      {slip && <button type="button" className="btn sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => ask(has ? 'เปลี่ยนสลิปโอนคืนเป็นรูปที่เลือก?' : 'บันทึกสลิปโอนคืน?', () => run(() => ownerApi.refundSlip(b.id, slip)), { ok: 'บันทึกสลิป' }).then((ok) => ok && setSlip(null))}>บันทึกสลิปโอนคืน</button>}
    </div>
  );
}

function BuyerFields({ v, set, tax, idp }) {
  if (!tax) return <div className="grid"><Field label="ชื่อในใบเสร็จ" value={v.name} onChange={set('name')} required /><Field label="เบอร์โทร" type="tel" value={v.phone} onChange={set('phone')} /></div>;
  return (
    <>
      <div className="grid">
        <Field label="ชื่อผู้ซื้อ / บริษัท" value={v.name} onChange={set('name')} required />
        <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" value={v.taxId} onChange={set('taxId')} inputMode="numeric" maxLength={13} required={v.vat} />
        <Field label="เบอร์โทร" type="tel" value={v.phone} onChange={set('phone')} />
        <Field label="สาขา" value={v.branch} onChange={set('branch')} />
      </div>
      <div className="fld"><label htmlFor={idp + '-addr'}>ที่อยู่</label><textarea id={idp + '-addr'} value={v.address} onChange={set('address')} required /></div>
    </>
  );
}
const buyerOf = (v) => ({ name: v.name, taxId: v.taxId, phone: v.phone, branch: v.branch, address: v.address });
const setter = (v, setV) => (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

// ลายเซ็นบนใบที่จะออก: ใส่ของฉันอัตโนมัติ (ตั้งครั้งเดียว) หรือเว้นช่องไว้เซ็นด้วยปากกา
function SignBox({ me, on, setOn, onSet }) {
  if (!me) return null;
  return (
    <div className="box"><b>ลายเซ็นผู้ออกบิล</b>
      {me.sign ? <>
        <div className="row between"><img src={me.sign} alt="ลายเซ็นของฉัน" className="signimg" style={{ opacity: on ? 1 : 0.25 }} /><button type="button" className="btn ghost sm" onClick={onSet}>เปลี่ยนลายเซ็น</button></div>
        <Check label="ใส่ลายเซ็นของฉันในใบที่ออก (ไม่ติ๊ก = เว้นช่องไว้เซ็นด้วยปากกา)" checked={on} onChange={(e) => setOn(e.target.checked)} />
      </> : <div className="row between"><span className="muted sm">ยังไม่ได้ตั้งลายเซ็น · ใบที่ออกจะมีชื่อและวันที่ แต่เว้นช่องเซ็นไว้</span><button type="button" className="btn sec sm" onClick={onSet}>ตั้งลายเซ็นของฉัน</button></div>}
    </div>
  );
}

// แท็บเอกสาร: ออกใบเสร็จ / ใบกำกับภาษีเต็มรูป · ทุกครั้งแสดงตัวอย่างก่อน กด "บันทึก" ถึงออกจริง · แก้เอกสารที่ออกแล้วได้ (เลขที่เดิม)
function DocsTab({ b, busy, run }) {
  const { user } = useAuth();
  const toast = useToast(), confirm = useConfirm();
  const tr = b.taxReq || {};
  const [rc, setRc] = useState({ vat: b.invoiceVat, name: b.name, phone: b.phone });
  const [tax, setTax] = useState({ vat: b.invoiceVat, name: tr.name || '', taxId: tr.taxId || '', phone: tr.phone || b.phone || '', branch: tr.branch || 'สำนักงานใหญ่', address: tr.address || '' });
  const [edit, setEdit] = useState(null); // เอกสารที่กำลังแก้ { no, type, vat, ...buyer }
  const [pv, setPv] = useState(null); // ตัวอย่างที่เปิดอยู่ { view, title, changes, saveLabel, save }
  const [pbusy, setPbusy] = useState(false);
  const mayIssue = can(user, 'docs');
  const [me, setMe] = useState(null), [signOn, setSignOn] = useState(true), [signM, setSignM] = useState(false); // ลายเซ็นของฉัน { sign, name }
  const loadSign = () => mayIssue && ownerApi.mySign().then(setMe).catch(() => {});
  useEffect(() => { loadSign(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // แยกบิล: ห้องที่จะออกในบิลนี้ · เริ่มต้น = ห้องที่ยังไม่มีบิล (ออกครบแล้ว = ทุกห้อง)
  const many = b.items.length > 1;
  const inDocs = (i) => b.docs.filter((d) => !d.items || d.items.includes(i.id)).map((d) => d.no);
  const unbilled = b.items.filter((i) => !inDocs(i).length).map((i) => i.id);
  const [pick, setPick] = useState(null); // null = ค่าเริ่มต้น
  const rooms = pick || (unbilled.length ? unbilled : b.items.map((i) => i.id));
  const again = many ? b.items.filter((i) => rooms.includes(i.id) && inDocs(i).length) : [];
  const billSum = pickSum(b, rooms, 'net');
  const send = async (no) => { if (!(await confirm(`ส่งเอกสาร ${no} ให้ลูกค้า (อีเมล / LINE)?`, { ok: 'ส่ง' }))) return; try { toast((await ownerApi.sendDoc(b.id, no)).message); } catch (x) { toast(x.message, true); } };

  // ขอตัวอย่างจาก API (ยังไม่บันทึก) แล้วเปิดหน้าต่างตัวอย่าง · save = ส่งข้อมูลชุดเดิมแบบบันทึกจริง
  const openPreview = async (call, meta) => {
    setPbusy(true);
    try {
      const r = await call(true);
      setPv({ ...meta, view: r.preview, changes: r.changes, save: async () => { if (await run(() => call(false))) { setPv(null); setEdit(null); setPick(null); } } });
    } catch (x) { toast(x.message, true); } finally { setPbusy(false); }
  };
  const issueReceipt = () => openPreview((preview) => ownerApi.issueDoc(b.id, { type: 'receipt', vat: rc.vat, buyer: { name: rc.name, phone: rc.phone }, items: rooms, sign: signOn, preview }),
    { title: 'ตัวอย่างใบเสร็จรับเงิน' + (rc.vat ? ' / ใบกำกับภาษีอย่างย่อ' : ''), saveLabel: 'บันทึกและออกใบเสร็จ' });
  const issueTax = () => openPreview((preview) => ownerApi.issueDoc(b.id, { type: 'tax', vat: tax.vat, buyer: buyerOf(tax), items: rooms, sign: signOn, preview }),
    { title: 'ตัวอย่างเอกสารเต็มรูป', saveLabel: 'บันทึกและออกเอกสาร' });
  const saveEdit = () => openPreview((preview) => ownerApi.editDoc(b.id, edit.no, { vat: edit.vat, buyer: buyerOf(edit), items: edit.items, sign: edit.sign || undefined, preview }),
    { title: 'ตัวอย่างหลังแก้ไข · ' + edit.no, saveLabel: 'บันทึกการแก้ไข' });
  const startEdit = (d) => { const by = d.buyer || {}; setEdit({ no: d.no, type: d.type, vat: d.vat, items: d.items || b.items.map((i) => i.id), name: by.name || b.name, taxId: by.taxId || '', phone: by.phone || '', branch: by.branch || 'สำนักงานใหญ่', address: by.address || '' }); };

  return (
    <>
      {signM && <SignatureModal onClose={() => setSignM(false)} onSaved={loadSign} />}
      {pv && <DocPreview view={pv.view} title={pv.title} changes={pv.changes} saveLabel={pv.saveLabel} busy={busy} onSave={pv.save} onBack={() => setPv(null)} />}
      {b.docs.length > 0 && (
        <div className="box"><b>เอกสารที่ออกแล้ว</b>
          {b.docs.map((d) => (
            <div key={d.no} className="stack-sm" style={{ borderTop: '1px solid var(--soft)', paddingTop: 8 }}>
              <div className="row between">
                <span><b>{d.no}</b> <span className="muted sm">{d.title} · {th(d.at)}{d.buyer?.name ? ' · ' + d.buyer.name : ''}{d.edited ? ` · แก้ไขล่าสุด ${th(d.edited.at)}` : ''}</span>
                  {many && <span className="sm" style={{ display: 'block' }}>{d.items ? 'ห้อง ' + d.rooms : 'รวมทุกห้อง'} · {money(d.total)}</span>}</span>
                <span className="row" style={{ gap: 6 }}>
                  <a className="btn sec sm" href={`/doc/${b.id}/${encodeURIComponent(d.no)}`} target="_blank" rel="noreferrer">เปิด / พิมพ์</a>
                  {mayIssue && <button className="btn ghost sm" onClick={() => (edit?.no === d.no ? setEdit(null) : startEdit(d))}>{edit?.no === d.no ? 'ปิดการแก้ไข' : 'แก้ไข'}</button>}
                  {mayIssue && <button className="btn ghost sm" onClick={() => send(d.no)}>ส่งให้ลูกค้า</button>}
                </span>
              </div>
              {edit?.no === d.no && (
                <form className="box" style={{ background: '#FFFBF2' }} onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
                  <b>แก้ไข {d.no}</b>
                  <span className="muted sm">เลขที่และวันที่ออกคงเดิม · รายการห้อง ยอดเงิน และการชำระ ดึงจากข้อมูลการจองล่าสุด (แก้ที่การจองได้เลย)</span>
                  {many && <>
                    <b className="sm">ห้องในบิลนี้</b>
                    <RoomPick b={b} value={edit.items} onChange={(v) => setEdit({ ...edit, items: v })} />
                    <span className="sm">ยอดบิลนี้ <b>{money(pickSum(b, edit.items, 'net'))}</b></span>
                  </>}
                  <Check label={d.type === 'tax' ? 'มี VAT 7% → “ใบกำกับภาษี/ใบเสร็จรับเงิน”' : 'แสดงภาษีมูลค่าเพิ่ม 7% (รวมในราคาแล้ว)'} checked={edit.vat} onChange={setter(edit, setEdit)('vat')} />
                  <BuyerFields v={edit} set={setter(edit, setEdit)} tax={d.type === 'tax'} idp={'ed-' + d.no} />
                  <Select label="ลายเซ็นผู้ออกบิล" value={edit.sign || ''} onChange={(e) => setEdit({ ...edit, sign: e.target.value })} options={[['', d.sign?.img ? `คงเดิม (ลายเซ็น ${d.sign.by})` : 'คงเดิม (ไม่มีลายเซ็น)'], ...(me?.sign ? [['mine', `ใส่ลายเซ็นของฉัน (${me.name})`]] : []), ...(d.sign?.img ? [['none', 'เอาลายเซ็นออก เว้นไว้เซ็นเอง']] : [])]} />
                  <div className="row"><button className="btn" disabled={pbusy || !edit.items.length}>{pbusy ? 'กำลังเตรียมตัวอย่าง…' : 'ดูตัวอย่างก่อนบันทึก'}</button><button type="button" className="btn ghost" onClick={() => setEdit(null)}>ยกเลิก</button></div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
      {b.due > 0 && b.status !== 'cancelled' && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0, fontSize: 14 }}>ยังค้างชำระ {money(b.due)} — เอกสารจะแสดงยอดคงค้าง แนะนำให้รับชำระให้ครบก่อนออกเอกสาร</div>}
      {!mayIssue ? <p className="muted sm">คุณดูเอกสารได้ แต่ไม่มีสิทธิ์ออกหรือแก้ไขเอกสาร</p>
        : b.status === 'cancelled' ? <p className="muted">การจองถูกยกเลิก ไม่สามารถออกเอกสารใหม่ได้</p> : <>
          {many && <div className="box">
            <b>เลือกห้องในบิลนี้</b>
            <span className="muted sm">บิลเดียว = ติ๊กทุกห้อง · แยกบิล = ติ๊กเฉพาะห้องที่อยู่ในบิลเดียวกัน ออกเสร็จแล้วระบบเลือกห้องที่เหลือให้ออกใบต่อไป</span>
            <RoomPick b={b} value={rooms} onChange={setPick} note={(i) => (inDocs(i).length ? 'อยู่ในบิล ' + inDocs(i).join(', ') : '')} />
            <KV k={`ยอดบิลนี้ (${rooms.length} จาก ${b.items.length} ห้อง)`}><b>{money(billSum)}</b></KV>
            {again.length > 0 && <span className="sm" style={{ color: '#A35A00' }}>ห้อง {again.map((i) => i.roomNo).join(', ')} มีบิลแล้ว ออกอีกจะเป็นบิลซ้ำ · ถ้าต้องการแยกบิลที่ออกไปแล้ว ให้กด “แก้ไข” ที่บิลเดิม เอาห้องที่จะแยกออก แล้วค่อยออกบิลใหม่ให้ห้องนั้น</span>}
          </div>}
          <SignBox me={me} on={signOn} setOn={setSignOn} onSet={() => setSignM(true)} />
          <form className="box" onSubmit={(e) => { e.preventDefault(); issueReceipt(); }}>
            <b>ใบเสร็จรับเงิน{rc.vat && ' / ใบกำกับภาษีอย่างย่อ'}</b>
            <span className="muted sm">ยอด {money(billSum)} · ตรวจตัวอย่างก่อน แล้วกดบันทึกถึงจะออกเลขที่</span>
            <BuyerFields v={rc} set={setter(rc, setRc)} idp="rc" />
            <Check label="แสดงภาษีมูลค่าเพิ่ม 7% (รวมในราคาแล้ว)" checked={rc.vat} onChange={setter(rc, setRc)('vat')} />
            <button className="btn sec" style={{ justifySelf: 'start' }} disabled={busy || pbusy || !rooms.length}>{pbusy ? 'กำลังเตรียมตัวอย่าง…' : 'ดูตัวอย่างใบเสร็จ'}</button>
          </form>
          <form className="box" onSubmit={(e) => { e.preventDefault(); issueTax(); }}>
            <b>เอกสารเต็มรูป (ระบุข้อมูลผู้ซื้อ)</b>
            <Check label="มี VAT 7% → “ใบกำกับภาษี/ใบเสร็จรับเงิน” · ไม่ติ๊ก → “ใบเสร็จรับเงิน (เต็มรูป)”" checked={tax.vat} onChange={setter(tax, setTax)('vat')} />
            {b.taxReq && <span className="pill st-trial" style={{ justifySelf: 'start' }}>ลูกค้าขอใบกำกับภาษีไว้ — กรอกข้อมูลให้แล้ว</span>}
            <BuyerFields v={tax} set={setter(tax, setTax)} tax idp="tax" />
            <button className="btn" style={{ justifySelf: 'start' }} disabled={busy || pbusy || !rooms.length}>{pbusy ? 'กำลังเตรียมตัวอย่าง…' : 'ดูตัวอย่างเอกสารเต็มรูป'}</button>
          </form>
        </>}
    </>
  );
}

export default function BookingModal({ id, onClose, onChanged }) {
  const { user } = useAuth();
  const toast = useToast(), confirm = useConfirm();
  const { data: b, error, setData } = useLoad(() => ownerApi.booking(id), [id]);
  const [tab, setTab] = useState('info');
  const [busy, setBusy] = useState(false);
  const [ge, setGe] = useState(false); // ฟอร์มแก้ไขข้อมูลลูกค้า
  const [pay, setPay] = useState({ amount: '', method: 'cash', slip: null });
  const [newSlip, setNewSlip] = useState(null);
  const [view, setView] = useState(null);
  const [refund, setRefund] = useState({ forfeit: false, deduct: 0, reason: '', note: '', method: 'cash' });
  const [accEdit, setAccEdit] = useState(false);
  const [accDraft, setAccDraft] = useState(null);
  const [cx, setCx] = useState(null); // ฟอร์มยกเลิก { reason }
  const [ext, setExt] = useState(false); // ฟอร์มอยู่ต่อ
  const [mvd, setMvd] = useState(false); // ฟอร์มเลื่อนวันเข้าพัก

  const run = async (fn, nextTab) => {
    setBusy(true);
    try { const r = await fn(); toast(r.message); setData(r.booking); if (nextTab) setTab(nextTab); onChanged(); return true; } catch (x) { toast(x.message, true); return false; } finally { setBusy(false); }
  };
  if (error) return <Modal title="การจอง" onClose={onClose}><ErrorBox error={error} /></Modal>;
  if (!b) return <Modal title="การจอง" onClose={onClose}><Loading /></Modal>;
  const kd = b.keyDep || { amount: 0, status: 'none' };
  // รับชำระ: ทั้งการจอง หรือเฉพาะห้อง (แยกจ่าย)
  const payRooms = pay.items || b.items.map((i) => i.id), payDue = pay.items ? pickSum(b, payRooms, 'due') : b.due;
  // เงินประกันที่ยังไม่เก็บ: รับพร้อมค่าห้องได้ก่อนเช็คอิน · เริ่มต้นติ๊กไว้ (แยกจ่ายรายห้อง = ไม่ติ๊ก) · ค่าห้องครบแล้ว = รับเฉพาะเงินประกัน
  const kdLeft = b.status === 'confirmed' ? b.kdDue : 0;
  const payKd = kdLeft > 0 && (!b.due || (pay.kd ?? !pay.items)) ? kdLeft : 0;
  const payMax = payDue + payKd, payAmt = pay.amount === '' ? payMax : +pay.amount, payRoom = payAmt - payKd;
  const roomWord = b.extrasTotal > 0 ? 'ค่าห้องและรายการเสริม' : 'ค่าห้อง';
  const payTxt = payKd ? `${payRoom ? `${roomWord} ${money(payRoom)} + ` : ''}${kd.label} ${money(payKd)}` : `${roomWord} ${money(payRoom)}`;
  const submitPay = async (e) => {
    e.preventDefault();
    const done = await ask(`บันทึกรับชำระ ${money(payAmt)} (${PM[pay.method] || pay.method})?\n= ${payTxt}${pay.items && payRoom ? ' · ' + payRoomTxt(payRooms) : ''}`,
      () => run(() => ownerApi.addPayment(b.id, { amount: payRoom, kd: payKd > 0, items: payRoom ? payRooms : undefined, method: pay.method, slip: pay.method === 'transfer' ? pay.slip : null })), { ok: 'บันทึกรับชำระ' });
    if (done) setPay({ amount: '', method: 'cash', slip: null });
  };
  const payRoomTxt = (ids) => 'ห้อง ' + b.items.filter((i) => ids.includes(i.id)).map((i) => i.roomNo).join(', ');
  // สลิปทุกแหล่ง: ลูกค้าแนบเอง/แนบแทนลูกค้า · แนบตอนรับชำระ (เช่น Walk-in) · แนบตอนรับเงินประกัน
  // เงินประกันที่โอนมาพร้อมค่าห้อง สลิปอยู่กับรายการค่าห้อง (บันทึกพร้อมกัน = วันและเวลาเดียวกัน) · รายการเก่าไม่มีเวลา จึงไม่ระบุและไม่เตือน
  const kc = kd.collect, kdTr = kc?.method === 'transfer' && kd.status !== 'waived';
  const kdWith = kdTr && !kc.slip && (b.pays || []).find((p) => p.slip && p.at === kc.at && p.method === 'transfer' && (p.time || '') === (kc.time || ''));
  const kdNoSlip = kdTr && !kc.slip && !kdWith && !(kd.mode === 'online' && b.slip) && kd.status === 'held' && b.status !== 'cancelled';
  const slips = [
    b.slip && { src: b.slip, label: 'สลิปการจอง' },
    ...(b.pays || []).filter((p) => p.slip).map((p) => ({ src: p.slip, label: `รับชำระ ${money(p.amount)}${p === kdWith && p.time ? ` + ${kd.label} ${money(kd.amount)}` : ''} · ${th(p.at)}` })),
    kd.collect?.slip && { src: kd.collect.slip, label: `${kd.label || 'เงินประกัน'} ${money(kd.amount)} · ${th(kd.collect.at)}` },
    kd.refund?.slip && { src: kd.refund.slip, label: `โอนคืน${kd.label || 'เงินประกัน'} ${money(kd.refund.amount)} · ${th(kd.refund.at)}` },
  ].filter(Boolean);
  const op = (o, confirmMsg, opts) => async () => { if (confirmMsg && !(await confirm(confirmMsg, opts))) return; run(() => ownerApi.bookingOp(b.id, o)); };
  // ทุกการบันทึกต้องยืนยันก่อน · คืน false ถ้าไม่ยืนยัน
  const ask = async (msg, fn, opts) => ((await confirm(msg, opts)) ? fn() : false);
  const tabs = [['info', 'ภาพรวม'], ['pay', 'การชำระเงิน' + (b.dueAll && b.status !== 'cancelled' ? ' •' : '')], ['dep', (kd.label || 'เงินประกัน') + (b.needRefund ? ' •' : '')], ['doc', 'ใบเสร็จ / ใบกำกับภาษี' + (b.taxReq && !b.docs.some((d) => d.type === 'tax') ? ' •' : '')], ['msg', 'แจ้งเตือน']];
  const manage = can(user, 'bookings_manage');

  return (
    <Modal title={'การจอง ' + b.code} onClose={onClose} wide>
      <div className="row between">
        <div className="row" style={{ gap: 8 }}><BkPill status={b.status} noRefund={b.noRefund} /><span className="rnos">{b.items.map((i) => <span key={i.id} className="rno">{i.roomNo}</span>)}</span></div>
        <div className="row" style={{ gap: 6 }}>
          {b.dueAll > 0 && b.status !== 'cancelled' && <span className="pill st-ending" title={dueBreak(b) || undefined}>ค้างชำระ {money(b.dueAll)}</span>}
          {kd.amount > 0 && <span className={'pill ' + (b.status === 'cancelled' && !b.noRefund ? 'bk-checked_out' : kd.status === 'held' ? 'st-pending' : kd.status === 'refunded' ? 'py-approved' : 'bk-checked_out')}>{kd.label} {money(kd.amount)} · {b.status === 'cancelled' && !b.noRefund ? (b.cancelBack?.state === 'wait' && kd.collect ? 'ยกเลิก · ยังไม่ได้คืน' : 'ยกเลิก · ถือว่าคืนแล้ว') : KD[kd.status]}</span>}
        </div>
      </div>
      <div className="mtabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'info' && <>
        {b.status === 'pending_payment' && b.holdUntil && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0 }}><span>ล็อกห้องรอลูกค้าชำระ ถ้าไม่แนบสลิปภายใน {hhmm(b.holdUntil)} น. ระบบยกเลิกอัตโนมัติ</span><b style={{ fontSize: 20 }}><Countdown until={b.holdUntil} /></b></div>}
        {b.status === 'cancelled' && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0, display: 'block' }}>{b.cancelReason ? <><b>ยกเลิก:</b> {b.cancelReason}<br /></> : null}{b.noRefund ? <>ยกเลิกแบบไม่คืนเงิน — เงินที่ชำระแล้ว <b>{money(b.paid)}</b> นับเป็นรายได้ (รายได้ · รับเงินจริง){kd.amount > 0 && kd.status === 'held' ? ` · ${kd.label}ที่ถือไว้ บันทึกคืน/ไม่คืนได้ที่แท็บ${kd.label}` : ''}</> : 'การจองที่ยกเลิกไม่นับในยอดสรุปทุกรายการ (รายได้ · รับเงินจริง · เงินประกัน) ' + (b.cancelBack?.state === 'wait' ? '' : '— ถือว่าคืนเงินทั้งหมดแล้ว')}</div>}
        <CancelBack b={b} busy={busy} canPay={can(user, 'payments')} onView={setView} onSave={(v) => run(() => ownerApi.refundBooking(b.id, v))} />
        <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div style={{ flex: '2 1 260px' }}>
            <KV k="แขก">{b.name}</KV><KV k="เบอร์โทร">{b.phone}</KV>{b.email && <KV k="อีเมล">{b.email}</KV>}
            {b.notify?.line && b.notify.lineName && <KV k="LINE"><LineProfile name={b.notify.lineName} pic={b.notify.linePic} /></KV>}
            {(b.idcard || b.guestId !== 'off') && <KV k="บัตรผู้เข้าพัก">{b.idcard ? `${b.idType === 'thai' ? 'บัตรประชาชน' : 'พาสปอร์ต'} ${b.idcard}`
              : <span className="muted">{['checked_in', 'checked_out'].includes(b.status) ? 'ไม่ได้กรอก' : b.guestId === 'optional' ? 'กรอกตอนเช็คอินได้ (ไม่บังคับ)' : 'กรอกตอนเช็คอิน'}</span>}</KV>}
            {(b.idPhotos.length > 0 || (manage && b.status !== 'cancelled' && b.guestId !== 'off')) && <KV k={'รูปบัตร' + (b.idPhotos.length ? ` (${b.idPhotos.length})` : '')}>
              <div className="stack-sm" style={{ justifyItems: 'end' }}>
                {b.idPhotos.length ? <IdThumbs items={b.idPhotos.map((p) => ({ key: p.id, src: p.src }))} onOpen={(src) => setView({ src, title: 'รูปบัตร / พาสปอร์ต' })} disabled={busy}
                  onDel={manage ? async (pid) => { if (await confirm('ลบรูปบัตรนี้?', { danger: true, ok: 'ลบ' })) run(() => ownerApi.delIdPhoto(b.id, pid)); } : null} /> : <span className="muted">ยังไม่มี</span>}
                {manage && b.guestId !== 'off' && <IdPhotoAdd left={b.idPhotoMax - b.idPhotos.length} disabled={busy} label="+ เพิ่มรูปบัตร"
                  onAdd={async (v) => { if (!(await confirm(`เพิ่มรูปบัตร ${v.length} รูป?`, { ok: 'เพิ่มรูป' }))) return; for (const p of v) if (!(await run(() => ownerApi.addIdPhoto(b.id, p)))) break; }} />}
              </div>
            </KV>}
            <KV k="เข้าพัก">{th(b.checkin)} – {th(b.checkout)} · {b.nights} คืน{b.earlyOut && <span className="sm" style={{ color: '#7A1F14' }}> (เช็คเอาท์ก่อนเวลา · กำหนดเดิม {th(b.earlyOut)})</span>}</KV><KV k="ผู้เข้าพัก">{b.guests} ท่าน</KV>
            {b.discount && <KV k={`ส่วนลด (${discText(b.discount)})`}><span style={{ color: 'var(--danger)' }}>-{money(b.discount.amount)}</span> <span className="muted sm">จาก {money(b.discount.sub)}</span></KV>}{b.extrasTotal > 0 && <KV k="รายการเสริม">{money(b.extrasTotal)}</KV>}<KV k="ยอดรวม"><b>{money(b.total)}</b></KV><KV k="ชำระแล้ว">{money(b.paid)}{b.paidBefore > 0 && <span className="muted sm"> (เดิม {money(b.paidBefore)} · {b.cancelBack?.state === 'wait' ? 'ยกเลิก ยังไม่ได้คืน' : 'ยกเลิก ถือว่าคืนทั้งหมด'})</span>}</KV>{b.dueAll > 0 && b.status !== 'cancelled' && <KV k="ค้างชำระ"><b style={{ color: '#A35A00' }}>{money(b.dueAll)}</b>{b.kdDue > 0 && <span className="muted sm"> ({dueBreak(b)})</span>}</KV>}
            <KV k="ช่องทาง">{b.ota ? b.ota.channel : b.source === 'web' ? 'เว็บจอง' : 'หน้าเคาน์เตอร์'} · สร้าง {th(b.createdAt)}</KV>
            {b.note && <KV k="คำขอพิเศษ">{b.note}</KV>}
            {b.taxReq && <KV k="ขอใบกำกับภาษี">{b.taxReq.name} · {b.taxReq.taxId}</KV>}
            {manage && b.status !== 'cancelled' && !ge && <button type="button" className="btn sec sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => setGe(true)}>แก้ไขข้อมูลลูกค้า</button>}
          </div>
          <div style={{ flex: '1 1 180px' }} className="stack-sm"><span className="lbl">สลิป{slips.length > 1 ? ` (${slips.length})` : ''}</span>
            {slips.length ? <div className="slipset">{slips.map((x, k) => (
              <button key={k} type="button" className={'btn ghost slipbtn' + (k ? ' sm' : '')} onClick={() => setView(x.src)} aria-label={'ขยายสลิป ' + x.label}>
                <img className="slipimg" src={x.src} alt={x.label} style={{ maxHeight: k ? 96 : 260 }} /><span className="muted sm">{x.label}</span>
              </button>))}</div> : <div className="muted card" style={{ textAlign: 'center' }}>ยังไม่มีสลิป</div>}
            {['pending_payment', 'paid_review'].includes(b.status) && can(user, 'payments') && <>
              <SlipInput value={newSlip} onChange={setNewSlip} label={b.slip ? 'เปลี่ยนสลิปแทนลูกค้า' : 'แนบสลิปแทนลูกค้า'} />
              {newSlip && <button type="button" className="btn sm" disabled={busy} onClick={() => ask(b.slip ? 'เปลี่ยนสลิปของการจองนี้เป็นรูปที่เลือก?' : 'บันทึกสลิปแทนลูกค้า?', () => run(() => ownerApi.attachSlip(b.id, newSlip)), { ok: 'บันทึกสลิป' }).then((ok) => ok && setNewSlip(null))}>บันทึกสลิป</button>}
            </>}
            {kdNoSlip && manage && <>
              <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>รับ{kd.label} {money(kd.amount)} แบบโอน · ยังไม่มีสลิป</span>
              <DepSlipAdd b={b} busy={busy} ask={ask} run={run} />
            </>}
          </div>
        </div>
        {ge && <GuestForm b={b} busy={busy} onCancel={() => setGe(false)} onSave={(f) => ask('บันทึกการแก้ไขข้อมูลลูกค้า?', () => run(() => ownerApi.editGuest(b.id, f)), { ok: 'บันทึก' }).then((ok) => ok && setGe(false))} />}
        {manage && <LineLinkBox b={b} busy={busy} run={run} />}
        <RoomsBox key={(b.hist || []).length} b={b} busy={busy} run={run} />
        <ExtrasBox b={b} busy={busy} run={run} />
        <OtaBox b={b} busy={busy} run={run} onView={setView} />
        {manage && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) && (mvd
          ? <DatesForm b={b} busy={busy} run={run} onClose={() => setMvd(false)} />
          : <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => { setMvd(true); setExt(false); }}>เลื่อนวันเข้าพัก / เปลี่ยนห้อง</button>)}
        {manage && ['confirmed', 'checked_in'].includes(b.status) && !mvd && (ext
          ? <ExtendForm b={b} busy={busy} run={run} onClose={() => setExt(false)} />
          : <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => setExt(true)}>{b.status === 'checked_in' ? '+ อยู่ต่อ / เพิ่มคืน' : '+ เพิ่มคืน (อยู่ต่อ / มาก่อน)'}</button>)}
        {/* ค้างชำระ: รับเงินได้เลยโดยไม่ต้องเช็คเอาท์ (เช่น ลูกค้าโอนส่วนต่างหลังเปลี่ยนห้อง) */}
        {b.due > 0 && ['confirmed', 'checked_in', 'checked_out'].includes(b.status) && can(user, 'payments') && (
          <div className="box" style={{ borderColor: '#E8B04A', background: '#FFF8E8', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>ยอดค้างชำระ <b style={{ color: '#A35A00' }}>{money(b.due)}</b> <span className="muted sm">· ลูกค้าจ่ายแล้วบันทึกได้เลย{b.status !== 'checked_out' && ' ไม่ต้องรอเช็คเอาท์'}</span></span>
            <button type="button" className="btn sm" style={{ flex: 'none' }} disabled={busy} onClick={() => setTab('pay')}>บันทึกรับชำระ</button>
          </div>
        )}
        {b.status === 'confirmed' && manage && <CheckinForm b={b} busy={busy} onView={(src) => setView({ src, title: 'รูปบัตร / พาสปอร์ต' })} onDone={(f) => ask(`ยืนยันเช็คอิน ${b.code} · ห้อง ${b.items.map((i) => i.roomNo).join(', ')}?${f.payNow && b.due > 0 && can(user, 'payments') ? `\nรับชำระ ${money(b.due)} (${PM[f.pm]})` : ''}${kdLeft > 0 ? (f.kdm === 'waived' ? `\nยกเว้น${kd.label}` : `\nรับ${kd.label} ${money(kdLeft)} (${PM[f.kdm]})`) : ''}`, () => run(() => ownerApi.checkin(b.id, f)), { ok: 'เช็คอิน' })} />}
        {b.status === 'checked_in' && manage && <CheckoutForm b={b} busy={busy} onDone={(f) => run(() => ownerApi.checkout(b.id, f), b.keyDep?.status === 'held' && !f.refund ? 'dep' : null)} />}
        <div className="row">
          {manage && b.status === 'pending_payment' && <button className="btn" disabled={busy} onClick={op('confirm', `ยืนยันว่าได้รับเงินของ ${b.code} แล้ว?\nระบบจะยืนยันการจองและแจ้งลูกค้า`, { ok: 'ยืนยันการจอง' })}>ยืนยันได้รับเงินแล้ว</button>}
          {manage && b.status === 'paid_review' && <><button className="btn" disabled={busy} onClick={op('confirm', `สลิปของ ${b.code} ถูกต้อง · ยืนยันการจอง?\nระบบจะแจ้งลูกค้า`, { ok: 'ยืนยันการจอง' })}>สลิปถูกต้อง · ยืนยันการจอง</button><button className="btn danger" disabled={busy} onClick={op('badslip', `แจ้งลูกค้าว่าสลิปของ ${b.code} ไม่ถูกต้อง?\nลูกค้าต้องแนบสลิปใหม่`, { danger: true, ok: 'สลิปไม่ถูกต้อง' })}>สลิปไม่ถูกต้อง</button></>}
          {!cx && ((can(user, 'bookings_cancel') && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status)) || (can(user, 'admin') && b.status === 'checked_out')) && <button className="btn danger" disabled={busy} onClick={() => setCx({ reason: '', back: NO_BACK })}>{b.status === 'checked_out' ? 'ยกเลิกรายการ (Admin)' : 'ยกเลิกการจอง'}</button>}
          {!cx && can(user, 'bookings_cancel') && ['pending_payment', 'paid_review', 'confirmed'].includes(b.status) && (b.paid > 0 || (b.status === 'paid_review' && b.deposit > 0)) && <button className="btn danger" disabled={busy} onClick={() => setCx({ reason: '', keep: true })}>ยกเลิกไม่คืนเงิน</button>}
        </div>
        {cx && <form className="box" style={{ borderColor: 'var(--danger)' }} onSubmit={async (e) => { e.preventDefault(); const bk = !cx.keep && b.backable?.amount > 0; if (bk && backErr(cx.back)) { toast(backErr(cx.back), true); return; } if (await confirm(cx.keep ? `ยืนยันยกเลิก ${b.code} แบบไม่คืนเงิน ?` : `ยืนยันยกเลิก ${b.code} ?${bk ? '\n' + backTxt(cx.back, b.backable.amount) : ''}`, { danger: true, ok: cx.keep ? 'ยืนยันยกเลิกไม่คืนเงิน' : 'ยืนยันยกเลิก', cancel: 'ไม่ยกเลิก' })) run(() => ownerApi.bookingOp(b.id, cx.keep ? 'cancel_keep' : 'cancel', { reason: cx.reason, ...(bk ? { refund: cx.back } : {}) })).then((ok) => ok && setCx(null)); }}>
          <b>{cx.keep ? 'ยกเลิกไม่คืนเงิน' : 'ยกเลิก'} {b.code} ({b.items.length} ห้อง)</b>
          {cx.keep && <span className="sm" style={{ color: '#7A1F14' }}>ไม่คืนเงินที่ลูกค้าชำระแล้ว <b>{money(b.status === 'paid_review' && !b.paid ? b.deposit : b.paid)}</b>{b.status === 'paid_review' ? ' (ตามสลิปที่ลูกค้าแนบ)' : ''} — นับเป็นรายได้ · ห้องว่างทันที · ส่งแจ้งเตือนลูกค้า{kd.amount > 0 && (kd.status === 'held' || kd.mode === 'online') ? ` · ${kd.label}ที่ถือไว้ บันทึกคืน/ไม่คืนต่อที่แท็บ${kd.label}` : ''}</span>}
          {b.status === 'checked_out' && <span className="sm" style={{ color: '#7A1F14' }}>รายการนี้เช็คเอาท์แล้ว — ยกเลิกแล้วยอดที่ชำระ {money(b.paid)} จะเป็น ฿0 และไม่นับในรายได้ / รับเงินจริง / เงินประกัน (ถือว่าคืนเงินทั้งหมด) · ไม่ส่งแจ้งเตือนลูกค้า</span>}
          {!cx.keep && b.backable?.amount > 0 && <BackFields x={b.backable} value={cx.back} onChange={(back) => setCx({ ...cx, back })} later />}
          <Field label={'เหตุผลที่ยกเลิก' + (b.status === 'checked_out' ? '' : ' (ไม่บังคับ)')} value={cx.reason} onChange={(e) => setCx({ ...cx, reason: e.target.value })} required={b.status === 'checked_out'} maxLength={300} placeholder={cx.keep ? 'เช่น ลูกค้ายกเลิกวันเช็คอิน' : 'เช่น พนักงานจองผิด / ลูกค้าขอยกเลิก'} autoFocus />
          <div className="row" style={{ gap: 6 }}><button className="btn danger" disabled={busy}>{cx.keep ? 'ยืนยันยกเลิกไม่คืนเงิน' : 'ยืนยันยกเลิก'}</button><button type="button" className="btn ghost" onClick={() => setCx(null)}>ไม่ยกเลิก</button></div>
        </form>}
        <details className="box"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>ประวัติการทำรายการ ({(b.hist || []).length})</summary>
          {(b.hist || []).length ? b.hist.map((x, i) => <div key={i} className="kv"><span>{x.text}</span><span className="muted sm">{th(x.at)} {x.time} · {x.by}</span></div>) : <p className="muted sm">ยังไม่มีประวัติ</p>}
        </details>
      </>}

      {tab === 'pay' && <>
        <div className="box">
          {b.extrasTotal > 0 && <><KV k="ค่าห้อง">{money(b.total - b.extrasTotal)}</KV><KV k={'รายการเสริม · ' + b.extras.map((x) => x.name + (x.qty > 1 ? ' × ' + x.qty : '')).join(', ')}>{money(b.extrasTotal)}</KV></>}
          <KV k={b.extrasTotal > 0 ? 'รวมค่าห้องและรายการเสริม' : 'ค่าห้องรวม'}><b>{money(b.total)}</b></KV>
          {kd.amount > 0 && kd.status !== 'waived' && <KV k={kd.label}><b>{money(kd.amount)}</b></KV>}
          {(b.pays || []).some((p) => p.amount) ? b.pays.filter((p) => p.amount).map((p) => <KV key={p.id} k={<>{th(p.at)}{p.time && ' ' + p.time} · {payWay(p)}{p.by && ' · ' + p.by}{p.items && ' · ' + payRoomTxt(p.items)}{p.slip && <> · <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => setView(p.slip)}>ดูสลิป</button></>}</>}>{money(p.amount)}</KV>) : <span className="muted sm">ยังไม่มีการรับชำระ</span>}
          {kd.collect && <KV k={<>{th(kd.collect.at)} · {kd.label} · {PM[kd.collect.method] || kd.collect.method}{kd.collect.slip && <> · <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => setView(kd.collect.slip)}>ดูสลิป</button></>}</>}>{money(kd.amount)}</KV>}
          <div className="kv" style={{ fontWeight: 700, fontSize: 17, color: b.dueAll ? '#A35A00' : 'var(--brand)' }}><span>{b.dueAll ? 'ยอดคงค้าง' : 'ชำระครบแล้ว'}{b.kdDue > 0 && <span className="muted sm" style={{ display: 'block', fontWeight: 400 }}>{b.due ? dueBreak(b) : `ค่าห้องครบแล้ว · เหลือ${kd.label}`}</span>}</span><span>{b.dueAll ? money(b.dueAll) : '✓'}</span></div>
        </div>
        {can(user, 'payments') && <OverBack b={b} busy={busy} onSave={(v) => run(() => ownerApi.refundBooking(b.id, { ...v, amount: +v.amount }))} />}
        {(b.due > 0 || kdLeft > 0) && b.status !== 'cancelled' && can(user, 'payments') && (
          <form className="box" onSubmit={submitPay}>
            <b>{b.due > 0 ? 'บันทึกรับชำระ' : `รับ${kd.label} ${money(kdLeft)}`}</b>
            {b.due > 0 && b.items.length > 1 && <>
              <span className="muted sm">แยกจ่าย: ติ๊กเฉพาะห้องที่จ่ายครั้งนี้ เงินจะเข้าบิลของห้องนั้น · จ่ายรวม = ติ๊กทุกห้อง</span>
              <RoomPick b={b} amount="due" value={payRooms} onChange={(v) => setPay({ ...pay, items: v.length === b.items.length ? null : v, amount: '' })} />
            </>}
            {b.due > 0 && kdLeft > 0 && <Check label={`รับ${kd.label}พร้อมกัน ${money(kdLeft)}`} checked={payKd > 0} onChange={(e) => setPay({ ...pay, kd: e.target.checked, amount: '' })} />}
            {b.due > 0 && <div className="grid"><Field label={payKd ? `ยอดที่รับ รวม${kd.label} (บาท)` : 'จำนวนเงิน (บาท)'} type="number" min={payKd || 1} max={payMax} placeholder={String(payMax)} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>}
            {b.due > 0 && payKd > 0 && payRoom >= 0 && <span className="muted sm">= {payTxt}</span>}
            <Radios name="paym" value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} options={PAY_METHODS} />
            <PaySlip method={pay.method} value={pay.slip} onChange={(v) => setPay({ ...pay, slip: v })} />
            <button className="btn" style={{ justifySelf: 'start' }} disabled={busy || payAmt <= 0}>บันทึกรับชำระ</button>
          </form>
        )}
        {['paid_review', 'pending_payment'].includes(b.status) && <p className="muted sm">ยอดชำระออนไลน์จะถูกบันทึกเมื่อกด “ยืนยัน” การชำระเงินของการจองนี้</p>}
      </>}

      {tab === 'dep' && (kd.amount ? <>
        <div className="box">
          <KV k={kd.label}><b>{money(kd.amount)}</b> <span className="muted sm">({kdBreak(kd.items, kdRooms(kd, b.items.length))})</span></KV>
          <KV k="สถานะ"><b>{KD[kd.status]}</b>{kdLeft > 0 && can(user, 'payments') && <> <button type="button" className="btn sec sm" onClick={() => setTab('pay')}>บันทึกรับ{kd.label}</button></>}</KV>
          <KV k="บัญชีโอนคืน"><AccLine acc={kd.refundAcc} toast={toast} /> {can(user, 'bookings_manage') && !accEdit && <button type="button" className="btn sec sm" onClick={() => { setAccDraft(kd.refundAcc || EMPTY_ACC); setAccEdit(true); }}>{kd.refundAcc ? 'แก้ไข' : '+ เพิ่มบัญชี'}</button>}</KV>
          {accEdit && <form className="stack-sm" onSubmit={(e) => { e.preventDefault(); ask('บันทึกบัญชีโอนคืนเงินประกัน?', () => run(() => ownerApi.setRefundAcc(b.id, accDraft)), { ok: 'บันทึกบัญชี' }).then((ok) => ok && setAccEdit(false)); }}>
            <RefundAccFields value={accDraft} onChange={setAccDraft} />
            <div className="row" style={{ gap: 6 }}><button className="btn sm" disabled={busy}>บันทึกบัญชี</button><button type="button" className="btn ghost sm" onClick={() => setAccEdit(false)}>ยกเลิก</button></div>
          </form>}
          {kd.collect && <KV k="รับเงินประกัน">{th(kd.collect.at)} · {PM[kd.collect.method]}{kd.collect.slip && <> · <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => setView(kd.collect.slip)}>ดูสลิป</button></>}</KV>}
          {kdTr && !(kd.mode === 'online' && b.slip) && can(user, 'bookings_manage') && <DepSlipAdd b={b} has={!!kc.slip} busy={busy} ask={ask} run={run} />}
          {kd.refund && !kd.refund.forfeit && <KV k="คืนเงิน">{money(kd.refund.amount)} · {PM[kd.refund.method]} · {th(kd.refund.at)}{kd.refund.deduct ? ` (หัก ${money(kd.refund.deduct)}: ${kd.refund.reason})` : ''}{kd.refund.slip && <> · <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => setView(kd.refund.slip)}>ดูสลิปโอนคืน</button></>}</KV>}
          {kd.refund && !kd.refund.forfeit && kd.refund.method === 'transfer' && can(user, 'deposit') && <RefundSlipAdd b={b} has={!!kd.refund.slip} busy={busy} ask={ask} run={run} />}
          {kd.refund?.forfeit && <KV k="ไม่คืนเงินประกัน">{kd.refund.reason} {kd.refund.note && '· ' + kd.refund.note}</KV>}
        </div>
        {b.needRefund && can(user, 'deposit') && (
          <form className="box" onSubmit={(e) => { e.preventDefault(); if (!refund.forfeit && refund.method === 'transfer' && kd.amount - (+refund.deduct || 0) > 0 && !refund.slip) { toast('แนบสลิปการโอนคืน' + kd.label + 'ก่อนบันทึก', true); return; } ask(refund.forfeit ? `ไม่คืน${kd.label} ${money(kd.amount)}?` : `คืน${kd.label} ${money(kd.amount - (+refund.deduct || 0))}${+refund.deduct ? ` (หัก ${money(+refund.deduct)})` : ''}?`, () => run(() => ownerApi.refundDeposit(b.id, refund)), { danger: refund.forfeit, ok: 'บันทึกผล' }); }}>
            <b>คืน / ไม่คืนเงินประกัน</b>
            <Radios name="fo" value={refund.forfeit ? 'no' : 'yes'} onChange={(v) => setRefund({ ...refund, forfeit: v === 'no' })} options={[['yes', 'คืนเงินประกัน'], ['no', 'ไม่คืน (ยึดเงินประกัน)']]} />
            <div className="grid">
              {!refund.forfeit && <Field label="หัก (บาท)" type="number" min={0} max={kd.amount} value={refund.deduct} onChange={(e) => setRefund({ ...refund, deduct: e.target.value })} />}
              <Field label={refund.forfeit ? 'เหตุผลที่ไม่คืน' : 'เหตุผลที่หัก (ถ้ามี)'} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} required={refund.forfeit} />
              {refund.forfeit && <Field label="หมายเหตุถึงลูกค้า" value={refund.note} onChange={(e) => setRefund({ ...refund, note: e.target.value })} />}
            </div>
            {!refund.forfeit && <Radios name="rfm" value={refund.method} onChange={(v) => setRefund({ ...refund, method: v })} options={[['cash', 'เงินสด'], ['transfer', 'โอนคืน']]} />}
            {!refund.forfeit && refund.method === 'transfer' && <RefundAccBox acc={kd.refundAcc} amount={kd.amount - (+refund.deduct || 0)} label={kd.label} toast={toast} />}
            {!refund.forfeit && refund.method === 'transfer' && kd.amount - (+refund.deduct || 0) > 0 && <SlipInput value={refund.slip} onChange={(v) => setRefund((o) => ({ ...o, slip: v }))} label="แนบสลิปโอนคืน (บังคับ)" />}
            <button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>บันทึกผลเงินประกัน</button>
          </form>
        )}
        {kd.status === 'held' && b.status !== 'checked_out' && b.status !== 'cancelled' && <p className="muted sm">คืนเงินประกันได้หลังเช็คเอาท์</p>}
      </> : <div className="box"><span className="muted">การจองนี้ไม่มีเงินประกัน</span></div>)}

      {tab === 'doc' && <DocsTab b={b} busy={busy} run={run} />}

      {tab === 'msg' && <div className="stack-sm">
        <p className="muted sm">ข้อความที่ระบบส่งถึงลูกค้า · อีเมลส่งจริงเมื่อตั้งค่า Resend ที่ backend · LINE ส่งจริงเมื่อที่พักตั้งค่า LINE (ตั้งค่าระบบจอง → การแจ้งเตือน)</p>
        {b.messages.length ? b.messages.map((m) => (
          <div key={m.id} className={'msg' + (m.channel === 'line' ? ' line' : '')}>
            <div className="mh"><span><b>{m.channel === 'email' ? 'อีเมล' : 'LINE'}</b> · ถึง {m.to}</span>
              <span>{{ sent: '✓ ส่งแล้ว', failed: '✗ ส่งไม่สำเร็จ', simulated: 'จำลอง (ยังไม่ได้ตั้งค่า)' }[m.status] || ''} · {th(m.at)}</span></div>
            {m.status === 'failed' && m.error && <div className="sm" style={{ padding: '6px 14px', color: 'var(--danger)', background: '#fff' }}>{m.error}</div>}
            {m.channel === 'line' ? <div className="bubble">{m.lines.join('\n')}</div> : <div className="mb"><b>{m.subject}</b>{'\n\n' + m.lines.join('\n')}</div>}
          </div>
        )) : <div className="empty">ยังไม่มีข้อความ</div>}
      </div>}
      {view && <SlipView src={view.src || view} title={view.title} onClose={() => setView(null)} />}
    </Modal>
  );
}
