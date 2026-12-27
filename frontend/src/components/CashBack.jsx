// คืนเงินลูกค้า: ตอนยกเลิกการจอง · บันทึกภายหลัง · คืนส่วนที่ชำระเกิน (ใช้ในสรุปเงินรายวัน)
import { useState } from 'react';
import { Field, Radios, SlipInput, KV } from './ui.jsx';
import { useToast, useConfirm } from '../context/ToastContext.jsx';
import { th, money, todayIso, PM } from '../utils/format.js';

const WAYS = [['cash', 'คืนเงินสด'], ['transfer', 'โอนคืน'], ['card', 'คืนเข้าบัตร']];
export const NO_BACK = { how: '', slip: null };
export const backErr = (v) => (!v.how ? 'เลือกว่าคืนเงินลูกค้าอย่างไร' : v.how === 'transfer' && !v.slip ? 'แนบสลิปการโอนคืนก่อนบันทึก' : '');
export const backTxt = (v, amount) => (v.how === 'void' ? 'ไม่มีเงินเข้าจริง · ไม่นับในสรุปเงิน' : v.how === 'wait' ? `ยังไม่ได้คืนเงิน ${money(amount)}` : `คืนเงิน ${money(amount)} (${PM[v.how]})`);

// x = { room, kd, amount, claim } · later = มีตัวเลือก "ยังไม่ได้คืน" (ตอนกดยกเลิก)
export function BackFields({ x, value, onChange, later = false }) {
  return (
    <div className="stack-sm">
      {later && <b className="sm">{x.claim ? `ลูกค้าแนบสลิปไว้ ${money(x.amount)} แต่ยังไม่ได้ยืนยัน` : `เงินที่ต้องคืนลูกค้า ${money(x.amount)}`}{x.kd > 0 && x.room > 0 && <span className="muted"> (ค่าห้อง {money(x.room)} + เงินประกัน {money(x.kd)})</span>}</b>}
      <Radios name="cback" value={value.how} onChange={(how) => onChange({ ...value, how })} options={[...WAYS, ...(later ? [['wait', 'ยังไม่ได้คืน · บันทึกทีหลัง']] : []), ['void', x.claim ? 'เงินไม่ได้เข้าจริง (สลิปไม่ถูกต้อง)' : 'ไม่มีเงินเข้าจริง (บันทึกผิด)']]} />
      {value.how === 'transfer' && <SlipInput value={value.slip} onChange={(slip) => onChange({ ...value, slip })} label="แนบสลิปการโอนคืน" />}
    </div>
  );
}

// กล่องในหน้าการจอง: ผลการคืนเงินของรายการที่ยกเลิก
export function CancelBack({ b, busy, canPay, onSave, onView }) {
  const toast = useToast(), confirm = useConfirm();
  const [v, setV] = useState(null), x = b.cancelBack;
  if (!x) return null;
  if (x.state === 'void') return <p className="muted sm">บันทึกไว้ว่าไม่มีเงินเข้าจริง · ไม่นับในสรุปเงินรายวัน</p>;
  if (x.state === 'done') return (
    <div className="box"><KV k="คืนเงินลูกค้าแล้ว"><b>{money(x.amount)}</b> · {PM[x.method]} · {th(x.at)}{x.slip && <> · <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', textDecoration: 'underline' }} onClick={() => onView(x.slip)}>ดูสลิปโอนคืน</button></>}</KV></div>
  );
  const save = async (e) => {
    e.preventDefault();
    const err = backErr(v);
    if (err) { toast(err, true); return; }
    if (await confirm(`บันทึก ${b.code}: ${backTxt(v, x.amount)}?${v.how === 'void' ? '' : `\nวันที่คืนเงิน ${th(v.at)}`}`, { ok: 'บันทึก' })) if (await onSave(v)) setV(null);
  };
  return (
    <div className="box" style={x.state === 'wait' ? { borderColor: 'var(--amber)' } : undefined}>
      <div className="row between">
        <b className="sm">{x.state === 'wait' ? `${x.claim ? 'ยังไม่ได้บันทึกผลของสลิปที่ลูกค้าแนบ' : 'ยังไม่ได้คืนเงินลูกค้า'} ${money(x.amount)}` : `ยังไม่ได้ระบุว่าคืนเงิน ${money(x.amount)} อย่างไร · ไม่นับในสรุปเงินรายวัน`}</b>
        {canPay && !v && <button type="button" className="btn sec sm" onClick={() => setV({ ...NO_BACK, at: todayIso() })}>บันทึกการคืนเงิน</button>}
      </div>
      {v && <form className="stack-sm" onSubmit={save}>
        <BackFields x={x} value={v} onChange={setV} />
        {v.how && v.how !== 'void' && <Field label="วันที่คืนเงิน" type="date" value={v.at} max={todayIso()} onChange={(e) => setV({ ...v, at: e.target.value })} required />}
        <div className="row" style={{ gap: 6 }}><button className="btn sm" disabled={busy}>บันทึก</button><button type="button" className="btn ghost sm" onClick={() => setV(null)}>ปิด</button></div>
      </form>}
    </div>
  );
}

// ลูกค้าชำระเกินยอดใหม่ (เอาห้องออก / เลื่อนวัน / เอารายการเสริมออก)
export function OverBack({ b, busy, onSave }) {
  const toast = useToast(), confirm = useConfirm();
  const [v, setV] = useState(null);
  if (!(b.overPaid > 0)) return null;
  const save = async (e) => {
    e.preventDefault();
    const err = backErr(v);
    if (err) { toast(err, true); return; }
    if (await confirm(`คืนเงินที่ชำระเกิน ${money(+v.amount)} (${PM[v.how]}) ของ ${b.code}?`, { ok: 'บันทึกการคืนเงิน' })) if (await onSave(v)) setV(null);
  };
  return (
    <div className="box" style={{ borderColor: 'var(--amber)' }}>
      <div className="row between"><b>ลูกค้าชำระเกิน {money(b.overPaid)}</b>{!v && <button type="button" className="btn sec sm" onClick={() => setV({ ...NO_BACK, at: todayIso(), amount: String(b.overPaid) })}>บันทึกการคืนเงิน</button>}</div>
      {v && <form className="stack-sm" onSubmit={save}>
        <div className="grid"><Field label="จำนวนที่คืน (บาท)" type="number" min={1} max={b.overPaid} value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} required /><Field label="วันที่คืนเงิน" type="date" value={v.at} max={todayIso()} onChange={(e) => setV({ ...v, at: e.target.value })} required /></div>
        <Radios name="oback" value={v.how} onChange={(how) => setV({ ...v, how })} options={WAYS} />
        {v.how === 'transfer' && <SlipInput value={v.slip} onChange={(slip) => setV({ ...v, slip })} label="แนบสลิปการโอนคืน" />}
        <div className="row" style={{ gap: 6 }}><button className="btn sm" disabled={busy}>บันทึก</button><button type="button" className="btn ghost sm" onClick={() => setV(null)}>ปิด</button></div>
      </form>}
    </div>
  );
}
