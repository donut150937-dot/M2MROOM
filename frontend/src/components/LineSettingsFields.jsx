// ช่องตั้งค่า LINE ของที่พัก (Messaging API + LINE Login) — ใช้ทั้งหลังบ้านที่พักและ Super Admin
// value: ค่า notify ของที่พัก (รหัสลับถูกซ่อน มีแค่ lineChannelTokenSet / lineLoginSecretSet)
// onChange(patch) · callbackUrl · onTest(token) → Promise<{ok,name,basicId,error}>
import { useState } from 'react';
import { Field, Check } from './ui.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function LineSettingsFields({ value: n, onChange, callbackUrl, onTest }) {
  const toast = useToast();
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);
  const set = (k) => (e) => onChange({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const ready = (n.lineChannelTokenSet || n.lineChannelToken) && (n.lineLoginSecretSet || n.lineLoginSecret) && n.lineLoginChannelId;
  const runTest = async () => {
    setTesting(true); setTest(null);
    try { setTest(await onTest(n.lineChannelToken || '')); } catch (x) { setTest({ ok: false, error: x.message }); } finally { setTesting(false); }
  };

  return (
    <div className="box stack-sm">
      <Check label="ส่งแจ้งเตือนทาง LINE ถึงลูกค้า" checked={!!n.line} onChange={set('line')} />
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>วิธีสร้าง channel ใน LINE Developers (ทีละขั้น)</summary>
        <ol className="sm" style={{ paddingLeft: 20, display: 'grid', gap: 4, marginTop: 6 }}>
          <li>เข้า <a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer">LINE Developers Console</a> ด้วยบัญชี LINE ของที่พัก แล้วสร้าง <b>Provider</b> (ชื่อที่พัก)</li>
          <li>ใน Provider นั้น สร้าง <b>Messaging API channel</b> (จะได้ LINE OA ของที่พัก) → แท็บ <b>Messaging API</b> → กด Issue <b>Channel access token (long-lived)</b> → คัดลอกมาใส่ช่องด้านล่าง</li>
          <li>ใน Provider เดียวกัน สร้าง <b>LINE Login channel</b> → แท็บ <b>Basic settings</b> คัดลอก <b>Channel ID</b> และ <b>Channel secret</b></li>
          <li>LINE Login channel → <b>Basic settings → Linked LINE Official Account</b> เลือก OA จากข้อ 2 (เพื่อชวนลูกค้าเพิ่มเพื่อน)</li>
          <li>LINE Login channel → แท็บ <b>LINE Login → Callback URL</b> ใส่ URL ด้านล่าง แล้วกด <b>Publish</b> ให้ channel เป็นสถานะ Published</li>
        </ol>
      </details>
      <div className="grid">
        <Field label="LINE OA ID (แสดงให้ลูกค้า)" value={n.lineOA || ''} onChange={set('lineOA')} placeholder="@yourhotel" />
        <Field label="LINE Login · Channel ID" value={n.lineLoginChannelId || ''} onChange={set('lineLoginChannelId')} inputMode="numeric" placeholder="เช่น 2001234567" />
      </div>
      <Field label={'LINE Login · Channel secret' + (n.lineLoginSecretSet ? ' (ตั้งไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : '')} type="password" autoComplete="off" value={n.lineLoginSecret || ''} onChange={set('lineLoginSecret')} />
      <Field label={'Messaging API · Channel access token' + (n.lineChannelTokenSet ? ' (ตั้งไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : '')} type="password" autoComplete="off" value={n.lineChannelToken || ''} onChange={set('lineChannelToken')} />
      <div className="fld"><span className="lbl">Callback URL (ใส่ใน LINE Login channel)</span>
        <div className="row">
          <input readOnly value={callbackUrl} style={{ flex: '1 1 260px' }} aria-label="Callback URL" />
          <button type="button" className="btn sec sm" onClick={() => navigator.clipboard?.writeText(callbackUrl).then(() => toast('คัดลอกแล้ว'))}>คัดลอก</button>
        </div>
      </div>
      <div className="row">
        <button type="button" className="btn sec sm" disabled={testing || !(n.lineChannelTokenSet || n.lineChannelToken)} onClick={runTest}>{testing ? 'กำลังทดสอบ…' : 'ทดสอบ Messaging API token'}</button>
        {test && <span className="sm" style={{ color: test.ok ? 'var(--brand)' : 'var(--danger)', fontWeight: 600 }}>{test.ok ? `✓ เชื่อมต่อ LINE OA “${test.name}” (${test.basicId}) ได้` : '✗ ' + test.error}</span>}
      </div>
      <span className="sm" style={{ color: n.line && ready ? 'var(--brand)' : '#A35A00' }}>
        {!n.line ? 'ปิดการแจ้งเตือนทาง LINE อยู่' : ready ? '✓ ตั้งค่าครบ — ลูกค้ากด “เข้าสู่ระบบด้วย LINE” ตอนจองเพื่อรับแจ้งเตือน (กดบันทึกก่อน)' : 'ยังตั้งค่าไม่ครบ — ระบบจะยังไม่ส่ง LINE จริง'}
      </span>
      {(n.lineChannelTokenSet || n.lineLoginSecretSet) && <Check label="ลบรหัส LINE ที่บันทึกไว้ (token และ secret)" checked={!!n.lineClear} onChange={set('lineClear')} />}
    </div>
  );
}
