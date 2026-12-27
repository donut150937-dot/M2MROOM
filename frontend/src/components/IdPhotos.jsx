// รูปบัตรประชาชน / พาสปอร์ต: เลือกรูป (มือถือถ่ายจากกล้องได้) · ย่อก่อนส่ง · แสดงเป็นรูปย่อ
import { useId, useState } from 'react';
import { resizeImage } from '../utils/images.js';

// ปุ่มเลือกรูป: onAdd(dataUrls[])
export function IdPhotoAdd({ onAdd, left, label = '+ เพิ่มรูปบัตร / พาสปอร์ต', disabled }) {
  const id = useId();
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const files = [...(e.target.files || [])].slice(0, left); e.target.value = '';
    if (!files.length) return;
    try { setErr(''); onAdd(await Promise.all(files.map((f) => resizeImage(f, 1600, 0.82)))); } catch (x) { setErr(x.message); }
  };
  if (left <= 0) return null;
  return (
    <span className="stack-sm">
      <label className={'btn sec sm' + (disabled ? ' dis' : '')} htmlFor={id} style={{ justifySelf: 'start' }}>{label}</label>
      <input id={id} type="file" accept="image/*" multiple disabled={disabled} onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
      {err && <span className="sm" style={{ color: 'var(--danger)' }}>{err}</span>}
    </span>
  );
}

// รูปย่อ: items = [{key, src}] · onOpen(src) · onDel(key) (ไม่ส่ง = ลบไม่ได้)
export function IdThumbs({ items, onOpen, onDel, disabled, name = 'รูปบัตร' }) {
  if (!items.length) return null;
  return (
    <div className="idthumbs">
      {items.map((x, k) => (
        <span key={x.key} className="idthumb">
          <button type="button" className="btn ghost" onClick={() => onOpen(x.src)} aria-label={`ขยาย${name} ${k + 1}`}><img src={x.src} alt={`${name} ${k + 1}`} /></button>
          {onDel && <button type="button" className="btn ghost sm idx" disabled={disabled} onClick={() => onDel(x.key)} aria-label={`ลบ${name} ${k + 1}`}>×</button>}
        </span>
      ))}
    </div>
  );
}
