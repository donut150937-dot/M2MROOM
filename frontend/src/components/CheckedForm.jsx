// ฟอร์มของลูกค้าที่เตือนช่องบังคับ: กดส่งแล้วยังไม่ครบ → เลื่อนไปช่องแรกที่ขาด + บอกใต้ช่องว่าต้องทำอะไร
// ใช้แทน <form> · ช่องที่มี required / pattern / type=email ตรวจให้เอง (Field, Select, Area, Check แสดงข้อความและ * เองเมื่ออยู่ในฟอร์มนี้)
//   need  = ข้อความเตือนเฉพาะช่อง ใส่ที่ช่องเป็น data-need · title = ข้อความเมื่อรูปแบบไม่ถูกต้อง
//   extra = เงื่อนไขที่ไม่ใช่ช่องกรอกช่องเดียว [{ id, msg }] · id = id ของส่วนนั้น แสดงข้อความด้วย <FormNote id="…" />
//   bar   = ฟอร์มยาว: แถบล่างจอบอกว่ายังขาดกี่รายการ และพาไปช่องถัดไป / ไปปุ่มยืนยัน
import { useContext, useEffect, useRef, useState } from 'react';
import { FormErr } from './formErr.js';
import { t } from '../i18n/index.js';

const blank = (el) => (el.type === 'checkbox' ? !el.checked : !String(el.value).trim());
const badMail = (el) => el.type === 'email' && !blank(el) && !/^\S+@\S+\.\S+$/.test(el.value.trim()); // ตรงกับฝั่งเซิร์ฟเวอร์
function problems(form, extra) {
  const out = [...form.elements].filter((el) => el.id && el.willValidate && (!el.checkValidity() || (el.required && blank(el)) || badMail(el))).map((el) => {
    const label = (el.labels?.[0]?.textContent || '').replace(/\s*\*\s*$/, '').replace(/\s*[（(][^)）]*[)）]\s*$/, '').trim();
    const msg = !blank(el) ? (el.type === 'email' ? t('รูปแบบอีเมลไม่ถูกต้อง เช่น name@example.com') : el.title || t('{0} ไม่ถูกต้อง', [label]))
      : el.dataset.need || t(el.type === 'checkbox' ? 'กรุณาติ๊ก “{0}”' : el.tagName === 'SELECT' ? 'กรุณาเลือก{0}' : 'กรุณากรอก{0}', [label]);
    return { id: el.id, el, msg };
  });
  for (const x of extra || []) { const el = document.getElementById(x.id); if (el) out.push({ ...x, el }); }
  return out.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}
function goTo(id) {
  const el = document.getElementById(id); if (!el) return;
  const d = el.closest('details'); if (d) d.open = true;
  el.scrollIntoView({ block: 'center' });
  if (el.matches('input,select,textarea')) el.focus({ preventScroll: true });
}

export default function CheckedForm({ onSubmit, extra, bar = false, children, ...props }) {
  const ref = useRef(null);
  const [tried, setTried] = useState(false);
  const [errs, setErrs] = useState([]);
  const sig = (l) => l.map((x) => x.id + x.msg).join('|');
  // หลังกดส่งครั้งแรก: ตรวจใหม่ทุกครั้งที่ลูกค้าแก้ ข้อความเตือนของช่องที่กรอกแล้วหายไปเอง
  useEffect(() => {
    if (!tried || !ref.current) return;
    const now = problems(ref.current, extra);
    if (sig(now) !== sig(errs)) setErrs(now);
  });
  const submit = (e) => {
    e.preventDefault();
    const now = problems(ref.current, extra);
    setErrs(now); setTried(now.length > 0);
    if (!now.length) { onSubmit(e); return; }
    goTo(now[0].id);
  };
  const toEnd = () => { setTried(false); ref.current.querySelector('button:not([type=button])')?.scrollIntoView({ block: 'center' }); };
  return (
    <FormErr.Provider value={Object.fromEntries(errs.map((x) => [x.id, x.msg]))}>
      <form {...props} ref={ref} noValidate onSubmit={submit}>{children}</form>
      {bar && tried && <div className="needbar" role="status">
        <span>{errs.length ? <><b>{t('ยังขาดอีก {0} รายการ', [errs.length])}</b><span className="sm">{errs[0].msg}</span></> : <b>{t('✓ กรอกครบแล้ว')}</b>}</span>
        {errs.length ? <button type="button" className="btn sm" onClick={() => goTo(errs[0].id)}>{t('ไปกรอก')}</button> : <button type="button" className="btn sm" onClick={toEnd}>{t('ไปที่ปุ่มยืนยัน')}</button>}
      </div>}
    </FormErr.Provider>
  );
}

export function FormNote({ id }) {
  const e = useContext(FormErr)?.[id];
  return e ? <span className="fld-err" role="alert">{e}</span> : null;
}
