// หลักฐานราคาจาก OTA (ภาพหน้ารายละเอียดราคาในแอป/เว็บ OTA) แยกจากสลิป · หลังบ้านเท่านั้น เพราะมียอดที่ที่พักได้รับจริง
import { useEffect, useId, useRef, useState } from 'react';
import { resizeImage } from '../utils/images.js';
import { th, money, money2 } from '../utils/format.js';

export const PROOF_MAX = 4;

// ปุ่มเลือกรูป + วางภาพหน้าจอด้วย Ctrl+V ได้เลย · onAdd(dataUrls[])
export function ProofAdd({ left, disabled, onAdd, label = '+ แนบรูปหน้าราคา' }) {
  const id = useId(), [err, setErr] = useState(''), ref = useRef(null);
  const take = async (list) => {
    const files = list.slice(0, left);
    if (!files.length || disabled) return;
    try { setErr(''); onAdd(await Promise.all(files.map((f) => resizeImage(f, 1600, 0.85)))); } catch (x) { setErr(x.message); }
  };
  ref.current = take;
  useEffect(() => {
    if (left <= 0) return undefined;
    const paste = (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); ref.current(files); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (left <= 0) return null;
  return (
    <div className="row" style={{ gap: 8 }}>
      <label className={'btn sec sm' + (disabled ? ' dis' : '')} htmlFor={id}>{label}</label>
      <input id={id} type="file" accept="image/*" multiple disabled={disabled} onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; take(l); }} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
      <span className="muted sm">หรือแคปหน้าจอแล้วกด Ctrl+V · ไม่เกิน {PROOF_MAX} รูป</span>
      {err && <span className="sm" style={{ color: 'var(--danger)' }}>{err}</span>}
    </div>
  );
}

// หน้า A4 ต่อท้ายใบเสร็จ: สรุปยอด + ภาพหลักฐาน 1 รูปต่อหน้า · ota มาจาก API ของเอกสาร (view.ota)
export function OtaSheets({ view }) {
  const o = view.ota, b = view.booking;
  const kv = (k, v) => <div className="kv" style={{ padding: '4px 0' }}><span>{k}</span><b>{v}</b></div>;
  return (o?.files || []).map((f, k) => (
    <div key={f.id} className="docsheet proofsheet">
      <div className="row between"><b style={{ fontSize: 18 }}>หลักฐานราคาจาก {o.channel}</b><span className="dsm">เอกสารภายในของที่พัก · {k + 1}/{o.files.length}</span></div>
      <div className="proofkv">
        <div>{kv('การจอง', b.code)}{kv(`เลขที่จอง ${o.channel}`, o.ref || '-')}{kv('ใบเสร็จเลขที่', view.doc.no)}</div>
        <div>{kv('ลูกค้าจ่าย', money(o.gross))}{kv(`ค่าบริการ ${o.channel}`, o.net == null ? '-' : '-' + money2(o.fee))}{kv('ที่พักได้รับจริง', o.net == null ? 'ยังไม่ระบุ' : money2(o.net))}</div>
      </div>
      <img src={f.src} crossOrigin="anonymous" alt={`หลักฐานราคาจาก ${o.channel} ${k + 1}`} />
      <span className="dsm">แนบโดย {f.by} · {th(f.at)}</span>
    </div>
  ));
}
