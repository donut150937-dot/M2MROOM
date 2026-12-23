import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.js';

// แจ้งเตือนแบบ Alert ทั้งระบบ
//   const toast = useToast();    toast('บันทึกแล้ว') · toast('ผิดพลาด', true)   → แถบ Alert มีไอคอน ✓ / ✕ ปิดเองได้
//   const confirm = useConfirm(); if (await confirm('ลบรูปนี้?', { danger: true })) ...   → กล่อง Alert กลางจอ (แทน window.confirm)
//   const ask = usePrompt();      const v = await ask('เหตุผล', 'ค่าเริ่มต้น')  → null ถ้ากดยกเลิก (แทน window.prompt)
const ToastCtx = createContext(() => {});
const DialogCtx = createContext({ confirm: async () => false, prompt: async () => null });

function AlertDialog({ d, onDone }) {
  const [v, setV] = useState(d.value ?? '');
  const okRef = useRef(null), inRef = useRef(null);
  useEffect(() => {
    (d.input ? inRef : okRef).current?.focus();
    // Esc = ยกเลิก (ดักก่อนถึงหน้าต่างการจองที่อยู่ด้านหลัง ไม่ให้ปิดตามไปด้วย)
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onDone(d.input ? null : false); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [d, onDone]);
  const ok = () => onDone(d.input ? v : true);
  const icon = d.danger ? '!' : d.input ? '✎' : '?';
  return (
    <div className="ov alert-ov" onMouseDown={(e) => e.target === e.currentTarget && onDone(d.input ? null : false)}>
      <form className="alertbox" role="alertdialog" aria-modal="true" aria-label={d.title || d.text} onSubmit={(e) => { e.preventDefault(); ok(); }}>
        <span className={'alert-ic ' + (d.danger ? 'warn' : 'info')} aria-hidden="true">{icon}</span>
        {d.title && <b className="alert-tt">{d.title}</b>}
        <p className="alert-tx">{d.text}</p>
        {d.input && <input ref={inRef} value={v} onChange={(e) => setV(e.target.value)} maxLength={300} aria-label={d.text} />}
        <div className="alert-bt">
          <button type="button" className="btn ghost" onClick={() => onDone(d.input ? null : false)}>{d.cancel || t('ยกเลิก')}</button>
          <button ref={okRef} className={'btn' + (d.danger ? ' danger' : '')}>{d.ok || t('ยืนยัน')}</button>
        </div>
      </form>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const [dlg, setDlg] = useState(null);
  const close = useCallback((id) => setItems((x) => x.filter((t) => t.id !== id)), []);
  const toast = useCallback((text, err = false) => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x.slice(-3), { id, text, err }]);
    setTimeout(() => close(id), err ? 7000 : 4000);
  }, [close]);
  const open = useCallback((d) => new Promise((resolve) => setDlg({ ...d, resolve })), []);
  const confirm = useCallback((text, o = {}) => open({ ...o, text }), [open]);
  const prompt = useCallback((text, value = '', o = {}) => open({ ...o, text, value, input: true }), [open]);
  const done = useCallback((r) => setDlg((d) => { d?.resolve(r); return null; }), []);
  return (
    <ToastCtx.Provider value={toast}>
      <DialogCtx.Provider value={{ confirm, prompt }}>
        {children}
        {dlg && <AlertDialog d={dlg} onDone={done} />}
        <div id="toasts" aria-live="polite">
          {items.map((n) => (
            <div key={n.id} className={'toast ' + (n.err ? 'err' : 'ok')} role={n.err ? 'alert' : 'status'}>
              <span className="alert-ic" aria-hidden="true">{n.err ? '✕' : '✓'}</span>
              <span className="toast-tx">{n.text}</span>
              <button type="button" className="toast-x" onClick={() => close(n.id)} aria-label={t('ปิดการแจ้งเตือน')}>×</button>
            </div>
          ))}
        </div>
      </DialogCtx.Provider>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
export const useConfirm = () => useContext(DialogCtx).confirm;
export const usePrompt = () => useContext(DialogCtx).prompt;
