// เพิ่มรายการเสริมให้การจอง (Admin): เลือกจากเมนู หรือพิมพ์ชื่อ/ราคาเอง
// ใช้ในหน้ารายละเอียดการจอง (บันทึกทันที) และจองหน้าเคาน์เตอร์ (เก็บไว้ก่อน) · ไม่ใช่ <form> เพราะอยู่ในฟอร์มอื่นได้
import { useState } from 'react';
import { Field, Select } from './ui.jsx';
import { money } from '../utils/format.js';

export const extraAmt = (x, nights) => Math.round(+x.price || 0) * (+x.qty || 0) * (x.per === 'night' ? nights : 1);
// เช่น "฿300 × 2 × 3 คืน" · ชิ้นเดียวครั้งเดียว = ไม่ต้องแสดง
export const extraCalc = (x, nights) => { const n = x.per === 'night' ? (x.amount && x.price ? Math.round(x.amount / x.price / x.qty) : nights) : 1; return +x.qty > 1 || x.per === 'night' ? `${money(+x.price || 0)}${+x.qty > 1 ? ` × ${x.qty}` : ''}${x.per === 'night' ? ` × ${n} คืน` : ''}` : ''; };

const OTHER = { key: '', name: '', price: '', per: 'stay', qty: 1, room: '' };
export default function ExtraForm({ menu = [], nights, rooms = [], busy, onAdd, onClose, okLabel = 'เพิ่มรายการ' }) {
  const [f, setF] = useState(null); // null = ยังไม่ได้เลือก
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ok = f && f.name.trim() && f.price !== '' && +f.price >= 0 && +f.qty >= 1;
  const add = async () => { if (ok && (await onAdd({ ...f, name: f.name.trim(), price: Math.round(+f.price), qty: Math.round(+f.qty), room: f.room || null })) !== false) setF(null); };
  const enter = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); add(); } };
  return (
    <div className="box stack-sm" style={{ borderColor: 'var(--brand)' }} onKeyDown={enter}>
      <div className="row between"><b>เพิ่มรายการเสริม</b><button type="button" className="btn ghost sm" onClick={onClose}>ปิด</button></div>
      <div className="chips">
        {menu.map((x) => <button type="button" key={x.id} className={'chip' + (f?.key === x.id ? ' on' : '')} onClick={() => setF({ ...OTHER, key: x.id, name: x.name, price: x.price, per: x.per })}>{x.name} · {money(x.price)}{x.per === 'night' ? '/คืน' : ''}{x.active === false ? ' (ปิดอยู่)' : ''}</button>)}
        <button type="button" className={'chip' + (f && !f.key ? ' on' : '')} onClick={() => setF({ ...OTHER })}>อื่น ๆ (พิมพ์เอง)</button>
      </div>
      {!menu.length && <span className="muted sm">รายการที่ใช้บ่อย ตั้งไว้ล่วงหน้าได้ที่ ตั้งค่าระบบจอง → รายการเสริม</span>}
      {f && <>
        {menu.find((x) => x.id === f.key)?.active === false && <span className="sm" style={{ color: '#A35A00' }}>รายการนี้ปิดอยู่ (ของอาจไม่พอ) · ตรวจสอบของก่อนเพิ่มให้ลูกค้า</span>}
        <div className="grid">
          {!f.key && <Field label="ชื่อรายการ" value={f.name} onChange={set('name')} maxLength={80} placeholder="เช่น ชุดที่นอนปิคนิค" autoFocus />}
          <Field label="ราคา (บาท)" type="number" min={0} value={f.price} onChange={set('price')} />
          <Field label="จำนวน" type="number" min={1} max={99} value={f.qty} onChange={set('qty')} />
          <Select label="คิดราคา" value={f.per} onChange={set('per')} options={[['stay', 'ครั้งเดียวต่อการเข้าพัก'], ['night', `ต่อคืน (${nights} คืน)`]]} />
          {rooms.length > 1 && <Select label="คิดในบิลของ" value={f.room} onChange={set('room')} options={[['', 'ทั้งการจอง'], ...rooms.map((r) => [r.id, r.roomId ? 'ห้อง ' + r.roomNo : r.typeName])]} />}
        </div>
        <div className="row between"><span>รวม <b>{money(extraAmt(f, nights))}</b> <span className="muted sm">{extraCalc(f, nights)}</span></span>
          <button type="button" className="btn sm" disabled={busy || !ok} onClick={add}>{okLabel}</button></div>
      </>}
    </div>
  );
}
