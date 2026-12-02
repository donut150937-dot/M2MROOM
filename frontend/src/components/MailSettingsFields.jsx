// อีเมลผู้ส่งของที่พัก — ส่งจากระบบของแพลตฟอร์ม หรือจากอีเมลของที่พักเอง (Gmail + App Password / SMTP อื่น)
// value: settings.mail (รหัสผ่านถูกซ่อน มีแค่ passSet) · onChange(patch) · onTest(body) → Promise<{ok,error}>
import { useState } from 'react';
import { Field, Radios } from './ui.jsx';

export default function MailSettingsFields({ value: m, onChange, onTest, platformReady }) {
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);
  const set = (k) => (e) => { onChange({ [k]: e?.target ? e.target.value : e }); setTest(null); };
  const runTest = async () => {
    setTesting(true); setTest(null);
    try { setTest(await onTest({ host: m.host, port: m.port, user: m.user, pass: m.pass || '' })); } catch (x) { setTest({ ok: false, error: x.message }); } finally { setTesting(false); }
  };
  return (
    <section className="box stack-sm" style={{ background: '#fff' }}>
      <b style={{ fontSize: 17 }}>อีเมลผู้ส่ง</b>
      <Radios name="mailmode" value={m.mode} onChange={set('mode')} options={[['smtp', 'ส่งจากอีเมลของที่พักเอง'], ['platform', 'ใช้ระบบของแพลตฟอร์ม']]} />
      {m.mode === 'platform' ? (
        <span className="sm" style={{ color: platformReady ? 'var(--brand)' : '#A35A00' }}>
          {platformReady ? '✓ ระบบของแพลตฟอร์มพร้อมส่ง' : 'ระบบของแพลตฟอร์มยังไม่ได้ตั้งค่า — แนะนำให้เลือก “ส่งจากอีเมลของที่พักเอง”'}
        </span>
      ) : <>
        <p className="muted sm">ลูกค้าจะเห็นผู้ส่งเป็น <b>ชื่อที่พัก</b> และตอบกลับเข้ากล่องอีเมลนี้ได้โดยตรง</p>
        <div className="grid">
          <Field label="อีเมลที่ใช้ส่ง" type="email" value={m.user || ''} onChange={set('user')} placeholder="เช่น yourhotel@gmail.com" autoComplete="off" />
          <Field label={m.passSet ? 'App Password (บันทึกไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : 'App Password (16 ตัว)'} type="password" value={m.pass || ''} onChange={set('pass')} autoComplete="new-password" placeholder="xxxx xxxx xxxx xxxx" />
        </div>
        <details>
          <summary className="sm" style={{ cursor: 'pointer', fontWeight: 600 }}>วิธีสร้าง App Password ของ Gmail</summary>
          <ol className="sm" style={{ paddingLeft: 20, display: 'grid', gap: 4, marginTop: 6 }}>
            <li>เปิด <a href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Google Account → Security</a> แล้วเปิด <b>2-Step Verification</b></li>
            <li>เปิด <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App passwords</a> ตั้งชื่อ เช่น “ระบบจองห้อง” แล้วกด Create</li>
            <li>คัดลอกรหัส 16 ตัวมาใส่ช่อง App Password (ไม่ใช่รหัสผ่าน Gmail ปกติ)</li>
          </ol>
        </details>
        <details>
          <summary className="sm" style={{ cursor: 'pointer', fontWeight: 600 }}>ใช้อีเมลอื่นที่ไม่ใช่ Gmail (ตั้งค่า SMTP)</summary>
          <div className="grid" style={{ marginTop: 6 }}>
            <Field label="SMTP server" value={m.host || ''} onChange={set('host')} placeholder="smtp.gmail.com" />
            <Field label="Port" type="number" value={m.port || 465} onChange={set('port')} />
          </div>
        </details>
        <div className="row">
          <button type="button" className="btn sec sm" disabled={testing || !m.user || !(m.pass || m.passSet)} onClick={runTest}>{testing ? 'กำลังทดสอบ…' : 'ทดสอบการเชื่อมต่อ'}</button>
          {test && <span className="sm" style={{ color: test.ok ? 'var(--brand)' : 'var(--danger)', fontWeight: 600 }}>{test.ok ? '✓ ล็อกอินอีเมลได้ พร้อมส่ง (กดบันทึก)' : '✗ ' + test.error}</span>}
        </div>
      </>}
    </section>
  );
}
