// ชิ้นส่วน UI ที่ใช้ซ้ำทุกหน้า (ช่องกรอก, ป้ายสถานะ, modal, แบ่งหน้า, แนบสลิป ฯลฯ)
import { useContext, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { BK } from '../utils/format.js';
import { FormErr } from './formErr.js';
import QRCode from 'qrcode';
import { resizeImage, fakeSlip } from '../utils/images.js';
import { promptpayPayload } from '../utils/promptpay.js';
import { curLang, t, tx } from '../i18n/index.js';

// อยู่ใน CheckedForm (ฟอร์มลูกค้า): ช่องบังคับมี * และแสดงข้อความเตือนใต้ช่อง
function useNeed(id, required) {
  const errs = useContext(FormErr), e = errs?.[id];
  return { star: errs && required ? <span className="req" aria-hidden="true"> *</span> : null, bad: e ? { 'aria-invalid': true } : {}, note: e ? <span className="fld-err" role="alert">{e}</span> : null };
}
export function Field({ label, type = 'text', ...props }) {
  const id = useId(), n = useNeed(id, props.required);
  return <div className="fld"><label htmlFor={id}>{label}{n.star}</label><input id={id} type={type} {...n.bad} {...props} />{n.note}</div>;
}
export function Select({ label, options, ...props }) {
  const id = useId(), n = useNeed(id, props.required);
  return (
    <div className="fld"><label htmlFor={id}>{label}{n.star}</label>
      <select id={id} {...n.bad} {...props}>{options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t}</option>; })}</select>{n.note}
    </div>
  );
}
export function Area({ label, ...props }) {
  const id = useId(), n = useNeed(id, props.required);
  return <div className="fld"><label htmlFor={id}>{label}{n.star}</label><textarea id={id} {...n.bad} {...props} />{n.note}</div>;
}
export function Check({ label, ...props }) {
  const id = useId(), n = useNeed(id, props.required);
  return <><label className="check"><input id={id} type="checkbox" {...n.bad} {...props} /> {n.star ? <span>{label}{n.star}</span> : label}</label>{n.note}</>;
}
export function Radios({ name, value, onChange, options }) {
  return (
    <div className="radios">
      {options.map(([v, t]) => <label key={v}><input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} /> {t}</label>)}
    </div>
  );
}
export function KV({ k, children }) { return <div className="kv"><span className="muted">{k}</span><span style={{ textAlign: 'right' }}>{children}</span></div>; }
export const BkPill = ({ status, noRefund, style }) => <span className={'pill bk-' + status} style={style}>{status === 'cancelled' && curLang() !== 'th' ? t('สถานะยกเลิก') : t(BK[status])}{status === 'cancelled' && noRefund ? t(' · ไม่คืนเงิน') : ''}</span>;

export function Icon({ name, size = 18 }) {
  const p = {
    check: <path d="M5 12l5 5L20 7" />,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    ext: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
    upload: <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />,
    download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  }[name];
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">{p}</svg>;
}

export function Loading() { return <div className="empty">{t('กำลังโหลด…')}</div>; }
export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  if (error.data?.locked) return <LockCard title={t('ระบบถูกล็อกชั่วคราว')} text={error.message} action={<Link className="btn" to="/app/billing">{t('ไปหน้าชำระเงิน')}</Link>} />;
  return (
    <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14' }}>
      <span>{error.message}</span>{onRetry && <button className="btn sec sm" onClick={() => onRetry()}>{t('ลองใหม่')}</button>}
    </div>
  );
}
export function LockCard({ title, text, action, danger = true }) {
  return (
    <div className="card lock">
      <span style={{ color: danger ? 'var(--danger)' : 'var(--muted)' }}><Icon name="lock" size={30} /></span>
      <h1 style={{ fontSize: 22 }}>{title}</h1>{text && <p className="muted">{text}</p>}{action}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 860 } : undefined}>
        <div className="hd"><h2 style={{ fontSize: 21 }}>{title}</h2><button className="x" onClick={onClose} aria-label={t('ปิด')}>×</button></div>
        {children}
      </div>
    </div>
  );
}

// แบ่งหน้า: onPage(p)
export function Pager({ page, pages, total, pageSize, onPage }) {
  const from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(page * pageSize, total);
  const info = <span className="muted sm">แสดง {from}–{to} จาก {total} รายการ</span>;
  if (pages <= 1) return <div className="pager">{info}</div>;
  const nums = [];
  for (let i = 1; i <= pages; i++) { if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…'); }
  return (
    <div className="pager">{info}
      <nav className="pg" aria-label="เลือกหน้า">
        <button className={page === 1 ? 'dis' : ''} onClick={() => onPage(page - 1)}>‹ ก่อนหน้า</button>
        {nums.map((i, k) => (i === '…' ? <span key={'e' + k} className="muted">…</span> : i === page ? <span key={i} className="cur" aria-current="page">{i}</span> : <button key={i} onClick={() => onPage(i)} aria-label={'หน้า ' + i}>{i}</button>))}
        <button className={page === pages ? 'dis' : ''} onClick={() => onPage(page + 1)}>ถัดไป ›</button>
      </nav>
    </div>
  );
}

// แนบรูปสลิป/รูปบัตร: value = data URL, onChange(dataUrl)
export function SlipInput({ value, onChange, label = 'แนบสลิปการโอน', demo }) {
  const id = useId();
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { setErr(''); onChange(await resizeImage(f)); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="drop">
      <span style={{ color: 'var(--brand)' }}><Icon name="upload" size={30} /></span>
      <label className="btn sec sm" htmlFor={id}>{t(label)}</label>
      <input id={id} type="file" accept="image/*" onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
      <span className="muted sm">JPG / PNG{demo && <>{tx(' · หรือ {0}', [<button type="button" className="btn ghost sm" style={{ minHeight: 28, padding: '0 4px', textDecoration: 'underline' }} onClick={() => onChange(fakeSlip(demo.amount, demo.from, demo.to))}>{t('ใช้สลิปตัวอย่าง')}</button>])}</>}</span>
      {err && <span className="sm" style={{ color: 'var(--danger)' }}>{err}</span>}
      {value && <div><img src={value} alt={t('ตัวอย่างรูปที่แนบ')} /><div className="sm" style={{ color: 'var(--brand)', fontWeight: 600, marginTop: 6 }}>{tx('✓ แนบแล้ว {0}', [<button type="button" className="btn ghost sm" style={{ minHeight: 24 }} onClick={() => onChange(null)}>{t('ลบ')}</button>])}</div></div>}
    </div>
  );
}

// QR พร้อมเพย์จริง (Thai QR Payment) ระบุยอดเงิน — สแกนด้วยแอปธนาคารได้ทันที
export function QR({ promptpay, amount, size = 168 }) {
  const [svg, setSvg] = useState('');
  const payload = promptpayPayload(promptpay, amount);
  useEffect(() => {
    let alive = true;
    if (!payload) { setSvg(''); return undefined; }
    QRCode.toString(payload, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then((s) => alive && setSvg(s)).catch(() => alive && setSvg(''));
    return () => { alive = false; };
  }, [payload]);
  if (!payload) return <span className="muted sm">{t('เลขพร้อมเพย์ไม่ถูกต้อง (ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลข 13 หลัก)')}</span>;
  return (
    <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
      <div role="img" aria-label={amount ? t('QR พร้อมเพย์ ยอด {0} บาท', [Number(amount).toLocaleString()]) : t('QR พร้อมเพย์')}
        style={{ width: size, height: size, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 6, boxSizing: 'content-box' }}
        dangerouslySetInnerHTML={{ __html: svg }} />
      <span style={{ fontSize: 11, fontWeight: 700, color: '#113566', letterSpacing: 0.5 }}>{t('PromptPay · พร้อมเพย์')}</span>
    </div>
  );
}

// นับถอยหลังถึงเวลา until (ISO string) · onEnd เรียกครั้งเดียวเมื่อหมดเวลา
export function Countdown({ until, onEnd }) {
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(Math.max(0, end - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, end - Date.now());
      setLeft(l);
      if (l === 0) { clearInterval(t); onEnd && onEnd(); }
    }, 1000);
    return () => clearInterval(t);
  }, [end, onEnd]);
  const s = Math.round(left / 1000);
  return <span className="cd">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</span>;
}

export function copyText(text, toast) {
  navigator.clipboard?.writeText(text).then(() => toast && toast(t('คัดลอกแล้ว')), () => toast && toast(t('คัดลอกไม่สำเร็จ'), true));
}

// โปรไฟล์ LINE ของลูกค้า (รูป + ชื่อ) · ไม่มีรูป = วงกลมสีเขียวพร้อมตัวอักษรแรก
export function LineProfile({ name, pic, size = 28 }) {
  return (
    <span className="lineprof" title={'LINE: ' + name}>
      {pic
        ? <img src={pic} alt="" width={size} height={size} referrerPolicy="no-referrer" loading="lazy" style={{ width: size, height: size }} />
        : <span className="lpi" style={{ width: size, height: size }}>{(name || '?').slice(0, 1)}</span>}
      <span className="lpn">{name}</span>
    </span>
  );
}
