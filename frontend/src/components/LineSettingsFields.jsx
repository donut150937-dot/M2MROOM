// ช่องตั้งค่า LINE ของที่พัก — แบ่ง 2 ส่วน: (1) Messaging API (2) LINE Login
// ใช้ทั้งหลังบ้านที่พักและ Super Admin
// value: ค่า notify (รหัสลับถูกซ่อน มีแค่ lineMsgSecretSet / lineLoginSecretSet)
// onChange(patch) · callbackUrl · onTest({lineMsgChannelId, lineMsgSecret}) → Promise<{ok,name,basicId,error}>
import { useState } from 'react';
import { Field, Check } from './ui.jsx';
import { useToast } from '../context/ToastContext.jsx';

const keptLabel = (isSet) => (isSet ? 'Channel secret (บันทึกไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : 'Channel secret');

function Section({ no, title, desc, children }) {
  return (
    <section className="box stack-sm" style={{ background: '#fff' }}>
      <div className="row" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="dot" style={{ background: '#06C755', color: '#fff' }}>{no}</span>
        <div><b style={{ fontSize: 17 }}>{title}</b><div className="muted sm">{desc}</div></div>
      </div>
      {children}
    </section>
  );
}

export default function LineSettingsFields({ value: n, onChange, callbackUrl, onTest }) {
  const toast = useToast();
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);
  const set = (k) => (e) => { onChange({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); if (k.startsWith('lineMsg')) setTest(null); };
  const msgOk = n.lineMsgChannelId && (n.lineMsgSecret || n.lineMsgSecretSet);
  const loginOk = n.lineLoginChannelId && (n.lineLoginSecret || n.lineLoginSecretSet);
  const runTest = async () => {
    setTesting(true); setTest(null);
    try { setTest(await onTest({ lineMsgChannelId: n.lineMsgChannelId || '', lineMsgSecret: n.lineMsgSecret || '' })); } catch (x) { setTest({ ok: false, error: x.message }); } finally { setTesting(false); }
  };

  return (
    <div className="stack-sm">
      <Check label="ส่งแจ้งเตือนทาง LINE ถึงลูกค้า" checked={!!n.line} onChange={set('line')} />

      <Section no="1" title="Messaging API" desc="ใช้ส่งข้อความแจ้งเตือนถึงลูกค้า · LINE Developers → Messaging API channel → แท็บ Basic settings">
        <div className="grid">
          <Field label="Channel ID" value={n.lineMsgChannelId || ''} onChange={set('lineMsgChannelId')} inputMode="numeric" placeholder="เช่น 2001234567" />
          <Field label={keptLabel(n.lineMsgSecretSet)} type="password" autoComplete="off" value={n.lineMsgSecret || ''} onChange={set('lineMsgSecret')} />
        </div>
        <div className="row">
          <button type="button" className="btn sec sm" disabled={testing || !msgOk} onClick={runTest}>{testing ? 'กำลังทดสอบ…' : 'ทดสอบการเชื่อมต่อ'}</button>
          {test && <span className="sm" style={{ color: test.ok ? 'var(--brand)' : 'var(--danger)', fontWeight: 600 }}>{test.ok ? `✓ เชื่อมต่อ LINE OA “${test.name}” (${test.basicId}) ได้` : '✗ ' + test.error}</span>}
          {!test && n.lineOA && <span className="muted sm">LINE OA ปัจจุบัน: {n.lineOA}</span>}
        </div>
      </Section>

      <Section no="2" title="LINE Login" desc="ให้ลูกค้ากด “เข้าสู่ระบบด้วย LINE” ตอนจอง เพื่อรับข้อความ · LINE Developers → LINE Login channel → แท็บ Basic settings">
        <div className="grid">
          <Field label="Channel ID" value={n.lineLoginChannelId || ''} onChange={set('lineLoginChannelId')} inputMode="numeric" placeholder="เช่น 2001234568" />
          <Field label={keptLabel(n.lineLoginSecretSet)} type="password" autoComplete="off" value={n.lineLoginSecret || ''} onChange={set('lineLoginSecret')} />
        </div>
        <div className="fld"><span className="lbl">Callback URL — คัดลอกไปใส่ที่ LINE Login channel → แท็บ LINE Login</span>
          <div className="row">
            <input readOnly value={callbackUrl} style={{ flex: '1 1 260px' }} aria-label="Callback URL" />
            <button type="button" className="btn sec sm" onClick={() => navigator.clipboard?.writeText(callbackUrl).then(() => toast('คัดลอกแล้ว'))}>คัดลอก</button>
          </div>
        </div>
      </Section>

      <span className="sm" style={{ fontWeight: 600, color: n.line && msgOk && loginOk ? 'var(--brand)' : '#A35A00' }}>
        {!n.line ? 'ปิดการแจ้งเตือนทาง LINE อยู่' : msgOk && loginOk ? '✓ กรอกครบแล้ว — กด “บันทึก” ระบบจะตรวจกับ LINE ให้อัตโนมัติ' : `ยังกรอกไม่ครบ: ${[!msgOk && 'Messaging API', !loginOk && 'LINE Login'].filter(Boolean).join(' และ ')}`}
      </span>

      <details className="box">
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>วิธีสร้าง channel ใน LINE Developers (ทีละขั้น)</summary>
        <ol className="sm" style={{ paddingLeft: 20, display: 'grid', gap: 4, marginTop: 6 }}>
          <li>เข้า <a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer">LINE Developers Console</a> แล้วสร้าง <b>Provider</b> (เช่น ชื่อที่พัก)</li>
          <li>ใน Provider กด <b>Create a Messaging API channel</b> (ได้ LINE OA ของที่พัก) → แท็บ <b>Basic settings</b> คัดลอก Channel ID และ Channel secret มาใส่ข้อ 1</li>
          <li>ใน Provider เดียวกัน กด <b>Create a LINE Login channel</b> (App type: Web app) → แท็บ <b>Basic settings</b> คัดลอก Channel ID และ Channel secret มาใส่ข้อ 2</li>
          <li>LINE Login channel → <b>Basic settings → Linked LINE Official Account</b> เลือก OA จากข้อ 1 (ชวนลูกค้าเพิ่มเพื่อน)</li>
          <li>LINE Login channel → แท็บ <b>LINE Login → Callback URL</b> วาง URL จากข้อ 2 แล้วเปลี่ยนสถานะ channel เป็น <b>Published</b></li>
        </ol>
      </details>

      {(n.lineMsgSecretSet || n.lineLoginSecretSet || n.lineLegacyToken) && <Check label="ลบข้อมูล LINE ที่บันทึกไว้ทั้งหมด" checked={!!n.lineClear} onChange={set('lineClear')} />}
    </div>
  );
}
