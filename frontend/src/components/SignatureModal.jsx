// ลายเซ็นของฉัน: เซ็นบนหน้าจอ หรืออัปโหลดรูป · ตั้งครั้งเดียว ใช้กับทุกใบที่คนนี้เป็นคนออก
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ownerApi } from '../api/endpoints.js';
import { useToast, useConfirm } from '../context/ToastContext.jsx';
import { inkOf, loadImage, signPng } from '../utils/signature.js';
import { Modal, Loading } from './ui.jsx';

const W = 900, H = 330;
export default function SignatureModal({ onClose, onSaved }) {
  const id = useId(), pad = useRef(null), pen = useRef(false);
  const toast = useToast(), confirm = useConfirm();
  const [cur, setCur] = useState(null); // { sign, name }
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => ownerApi.mySign().then(setCur).catch((x) => { toast(x.message, true); setCur({ sign: null }); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // Esc = ปิดเฉพาะหน้าต่างนี้ (ไม่ปิดหน้าต่างการจองด้านหลัง)
    const k = (e) => { if (e.key === 'Escape' && !document.querySelector('.alertbox')) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  const ctx = () => pad.current.getContext('2d', { willReadFrequently: true });
  const clear = () => { ctx().clearRect(0, 0, W, H); setDirty(false); };
  const at = (e) => { const r = pad.current.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
  const down = (e) => {
    if (e.button > 0) return;
    pen.current = true; e.currentTarget.setPointerCapture?.(e.pointerId);
    const x = ctx(), p = at(e);
    x.strokeStyle = '#1B2F7A'; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(...p); x.lineTo(p[0] + 0.1, p[1]); x.stroke(); setDirty(true);
  };
  const move = (e) => { if (!pen.current) return; const x = ctx(); for (const v of e.nativeEvent.getCoalescedEvents?.() || []) x.lineTo(...at(v)); x.lineTo(...at(e)); x.stroke(); };
  const up = () => { pen.current = false; };
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try {
      const c = inkOf(await loadImage(f)), k = Math.min((W - 60) / c.width, (H - 40) / c.height), w = c.width * k, h = c.height * k;
      clear(); ctx().drawImage(c, (W - w) / 2, (H - h) / 2, w, h); setDirty(true);
    } catch (x) { toast(x.message, true); }
  };
  const save = async () => {
    const png = signPng(pad.current);
    if (!png) return toast('เซ็นในช่อง หรืออัปโหลดรูปลายเซ็นก่อน', true);
    if (!(await confirm('ใช้ลายเซ็นนี้กับใบเสร็จที่คุณออกต่อจากนี้?' + (cur?.sign ? '\nใบที่ออกไปแล้วยังใช้ลายเซ็นเดิม' : ''), { ok: 'บันทึกลายเซ็น' }))) return;
    setBusy(true);
    try { toast((await ownerApi.saveSign(png)).message); onSaved?.(); onClose(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const del = async () => {
    if (!(await confirm('ลบลายเซ็นของคุณ?\nใบที่ออกไปแล้วยังมีลายเซ็นเดิม · ใบใหม่จะเว้นช่องไว้ให้เซ็นเอง', { danger: true, ok: 'ลบ' }))) return;
    setBusy(true);
    try { toast((await ownerApi.deleteSign()).message); await load(); onSaved?.(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return createPortal(
    <Modal title="ลายเซ็นของฉัน" onClose={onClose}>
      {!cur ? <Loading /> : <div className="stack">
        {cur.sign && <div className="box"><span className="muted sm">ลายเซ็นที่ใช้อยู่</span>
          <div className="row between"><img src={cur.sign} alt="ลายเซ็นที่ใช้อยู่" className="signimg" /><button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={busy} onClick={del}>ลบ</button></div></div>}
        <div className="stack-sm">
          <b>{cur.sign ? 'เปลี่ยนลายเซ็นใหม่' : 'เซ็นชื่อในช่องนี้'}</b>
          <span className="muted sm">ใช้นิ้วหรือเมาส์เซ็นได้เลย หรืออัปโหลดรูปลายเซ็นบนกระดาษขาว ระบบลบพื้นกระดาษให้</span>
          <canvas ref={pad} width={W} height={H} className="signpad" role="img" aria-label="ช่องเซ็นชื่อ" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          <div className="row" style={{ gap: 8 }}>
            <label className="btn sec sm" htmlFor={id}>อัปโหลดรูปลายเซ็น</label>
            <input id={id} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
            {dirty && <button type="button" className="btn ghost sm" onClick={clear}>ล้างแล้วเซ็นใหม่</button>}
          </div>
        </div>
        <span className="muted sm">ใช้เฉพาะใบที่คุณเป็นคนกดออก · คนอื่นในที่พักเลือกใช้ลายเซ็นของคุณไม่ได้</span>
        <button type="button" className="btn" disabled={busy || !dirty} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึกลายเซ็น'}</button>
      </div>}
    </Modal>, document.body);
}
