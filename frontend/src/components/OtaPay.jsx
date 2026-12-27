// ยอดของการจองที่มาจาก OTA (หลังบ้านเท่านั้น): ลูกค้าจ่ายเท่าไร ที่พักได้รับจริงเท่าไร · ส่วนต่าง = ค่าบริการของ OTA
// ใช้ในฟอร์มจองหน้าเคาน์เตอร์ และแก้ไข/ใส่ทีหลังในหน้าการจอง · ใบเสร็จแสดงยอดเต็มอย่างเดียว
import { Field, Radios } from './ui.jsx';
import { money, money2 } from '../utils/format.js';

export const EMPTY_OTA = { channel: '', ref: '', mode: 'prepaid', gross: '', net: '' };
export const otaBody = (o) => (o.channel ? { ...o, gross: +o.gross || 0, net: o.net === '' || o.net == null ? null : +o.net } : null);

export function OtaPayFields({ value: o, onChange, channels = [], none = 'ไม่ใช่ (จองกับที่พักเอง)' }) {
  const set = (k) => (e) => onChange({ ...o, [k]: e?.target ? e.target.value : e });
  const gross = +o.gross || 0, has = o.net !== '' && o.net != null, fee = gross - (+o.net || 0);
  return (
    <div className="stack-sm">
      <div className="chips">
        {[...(none ? [''] : []), ...channels].map((c) => <button type="button" key={c} className={'chip' + (o.channel === c ? ' on' : '')} aria-pressed={o.channel === c} onClick={() => onChange({ ...o, channel: c })}>{c || none}</button>)}
      </div>
      {o.channel && <>
        <Radios name="otamode" value={o.mode} onChange={set('mode')} options={[['prepaid', `ลูกค้าจ่ายผ่าน ${o.channel} แล้ว`], ['hotel', 'ลูกค้าจ่ายที่ที่พัก']]} />
        <div className="grid">
          <Field label={`ลูกค้าจ่ายใน ${o.channel} (บาท)`} type="number" min={1} value={o.gross ?? ''} onChange={set('gross')} placeholder="เช่น 1000" required />
          <Field label="ที่พักได้รับจริง (บาท)" type="number" min={0} step="0.01" max={gross || undefined} value={o.net ?? ''} onChange={set('net')} placeholder="เช่น 647.94" />
          <Field label={`เลขที่จอง ${o.channel} (ไม่บังคับ)`} value={o.ref} onChange={set('ref')} maxLength={40} autoComplete="off" />
        </div>
        {has && gross > 0 && (fee < 0
          ? <span className="sm" style={{ color: 'var(--danger)', fontWeight: 600 }}>ยอดที่ที่พักได้รับมากกว่ายอดที่ลูกค้าจ่าย ตรวจว่าใส่สลับช่องหรือไม่</span>
          : <div className="kv"><span>ค่าบริการ {o.channel} ({Math.round((fee / gross) * 1000) / 10}%)</span><b>{money2(fee)}</b></div>)}
        <span className="muted sm">รายได้นับตามยอดที่ที่พักได้รับ · ใบเสร็จแสดงยอดเต็มที่ลูกค้าจ่าย ไม่แสดงค่าบริการ{!has && ' · ยังไม่ใส่ยอดที่ได้รับ = นับยอดเต็มไปก่อน'}</span>
      </>}
    </div>
  );
}
