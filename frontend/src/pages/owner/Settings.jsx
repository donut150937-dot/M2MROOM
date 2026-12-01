// ตั้งค่าระบบจอง: ข้อมูลที่พัก/หน้าเว็บ · การชำระเงิน+เงินประกัน · นโยบาย · แจ้งเตือน · เอกสาร
import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Field, Select, Area, Check, Radios, Loading, ErrorBox } from '../../components/ui.jsx';

const TABS = [['info', 'ข้อมูลที่พักและหน้าเว็บ'], ['payment', 'การชำระเงินและเงินประกัน'], ['policy', 'นโยบายการจอง'], ['notify', 'การแจ้งเตือน'], ['docs', 'ใบเสร็จ / ใบกำกับภาษี']];

export default function Settings() {
  const { reloadOverview } = useOutletContext();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'info';
  const { data, error, reload } = useLoad(() => ownerApi.settings(), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ name: data.name, type: data.type, ...data.settings }); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data || !f) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  const setIn = (grp, k) => (e) => setF({ ...f, [grp]: { ...f[grp], [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e } });
  const kdItem = (i, k, v) => setF({ ...f, keyDeposit: { ...f.keyDeposit, items: f.keyDeposit.items.map((x, n) => (n === i ? { ...x, [k]: v } : x)) } });

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const pick = {
      info: ['name', 'type', 'color', 'welcome', 'address', 'phone', 'checkin', 'checkout'],
      payment: ['promptpay', 'bank', 'bankAcc', 'accName', 'depositPct', 'holdMinutes', 'keyDeposit'],
      policy: ['cancelDays', 'minNights', 'maxAdvance', 'terms'],
      notify: ['notify'], docs: ['invoice'],
    }[tab];
    try { const r = await ownerApi.saveSettings(Object.fromEntries(pick.map((k) => [k, f[k]]))); toast(r.message); reload({ silent: true }); reloadOverview(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  return (
    <>
      <h1 className="ph1" style={{ marginBottom: 14 }}>ตั้งค่าระบบจอง</h1>
      <div className="tabs">{TABS.map(([k, l]) => <a key={k} href="#" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp({ tab: k }); }}>{l}</a>)}</div>
      <form className="card stack" onSubmit={save} style={{ maxWidth: 760 }}>
        {tab === 'info' && <>
          <div className="grid"><Field label="ชื่อที่พัก" value={f.name} onChange={set('name')} required /><Select label="ประเภท" value={f.type} onChange={set('type')} options={data.propertyTypes} /></div>
          <div className="fld"><span className="lbl">สีหลักของเว็บจอง</span>
            <div className="swatches">{data.colors.map(([c, n]) => <label key={c} title={n}><input type="radio" name="color" checked={f.color === c} onChange={() => setF({ ...f, color: c })} /><span style={{ background: c }} /></label>)}</div>
          </div>
          <Field label="ข้อความต้อนรับบนหน้าเว็บ" value={f.welcome} onChange={set('welcome')} />
          <div className="grid"><Field label="เบอร์โทรติดต่อ" type="tel" value={f.phone} onChange={set('phone')} /><Field label="เวลาเช็คอิน" type="time" value={f.checkin} onChange={set('checkin')} /><Field label="เวลาเช็คเอาท์" type="time" value={f.checkout} onChange={set('checkout')} /></div>
          <Area label="ที่อยู่" value={f.address} onChange={set('address')} />
          <p className="muted sm">ลิงก์เว็บจอง: /h/{data.slug} (เปลี่ยนลิงก์ไม่ได้)</p>
        </>}
        {tab === 'payment' && <>
          <h3>บัญชีรับเงินจากแขก</h3>
          <div className="grid"><Field label="พร้อมเพย์ (เบอร์/เลขบัตร)" value={f.promptpay} onChange={set('promptpay')} /><Field label="ธนาคาร" value={f.bank} onChange={set('bank')} /><Field label="เลขบัญชี" value={f.bankAcc} onChange={set('bankAcc')} /><Field label="ชื่อบัญชี" value={f.accName} onChange={set('accName')} /></div>
          <div className="grid"><Field label="มัดจำตอนจอง (% ของค่าห้อง)" type="number" min={0} max={100} value={f.depositPct} onChange={set('depositPct')} /><Field label="ล็อกห้องรอชำระ (นาที)" type="number" min={5} max={1440} value={f.holdMinutes} onChange={set('holdMinutes')} /></div>
          <h3>เงินประกัน (คืนหลังเช็คเอาท์)</h3>
          <Check label="เก็บเงินประกัน" checked={f.keyDeposit.enabled} onChange={setIn('keyDeposit', 'enabled')} />
          {f.keyDeposit.enabled && <>
            <Radios name="kdmode" value={f.keyDeposit.mode} onChange={setIn('keyDeposit', 'mode')} options={[['checkin', 'เก็บที่เคาน์เตอร์ตอนเช็คอิน'], ['online', 'รวมในยอดโอนตอนจอง']]} />
            {f.keyDeposit.items.map((it, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-end' }}>
                <div style={{ flex: '2 1 200px' }}><Field label="รายการ" value={it.label} onChange={(e) => kdItem(i, 'label', e.target.value)} /></div>
                <div style={{ flex: '1 1 100px' }}><Field label="บาท" type="number" min={0} value={it.amount} onChange={(e) => kdItem(i, 'amount', e.target.value)} /></div>
                <div style={{ flex: '1 1 140px' }}><Select label="คิดต่อ" value={it.per} onChange={(e) => kdItem(i, 'per', e.target.value)} options={[['room', 'ต่อห้อง'], ['booking', 'ต่อการจอง']]} /></div>
                <Check label="ใช้" checked={it.enabled !== false} onChange={(e) => kdItem(i, 'enabled', e.target.checked)} />
              </div>
            ))}
            <button type="button" className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => setF({ ...f, keyDeposit: { ...f.keyDeposit, items: [...f.keyDeposit.items, { id: 'kd' + Date.now(), label: '', amount: 0, per: 'room', enabled: true }] } })}>+ เพิ่มรายการ</button>
          </>}
        </>}
        {tab === 'policy' && <>
          <div className="grid">
            <Field label="ยกเลิกฟรีก่อนเข้าพัก (วัน) · 0 = ยกเลิกไม่ได้" type="number" min={0} value={f.cancelDays} onChange={set('cancelDays')} />
            <Field label="พักขั้นต่ำ (คืน)" type="number" min={1} value={f.minNights} onChange={set('minNights')} />
            <Field label="จองล่วงหน้าได้ไม่เกิน (วัน)" type="number" min={1} value={f.maxAdvance} onChange={set('maxAdvance')} />
          </div>
          <Area label="เงื่อนไขเพิ่มเติม" value={f.terms} onChange={set('terms')} placeholder="เช่น ห้ามสูบบุหรี่ในห้องพัก" />
        </>}
        {tab === 'notify' && <>
          <Check label="ส่งอีเมลถึงลูกค้า" checked={f.notify.email} onChange={setIn('notify', 'email')} />
          <span className="sm" style={{ color: data.emailReady ? 'var(--brand)' : '#A35A00', marginTop: -8 }}>{data.emailReady ? '✓ ระบบส่งอีเมลพร้อมใช้งาน' : 'ระบบส่งอีเมลของแพลตฟอร์มยังไม่ได้ตั้งค่า — ข้อความจะถูกบันทึกไว้แต่ยังไม่ส่งออก'}</span>
          <Check label="ส่ง LINE ถึงลูกค้า" checked={f.notify.line} onChange={setIn('notify', 'line')} />
          {f.notify.line && (
            <div className="box stack-sm">
              <b>ตั้งค่า LINE Official Account ของที่พัก</b>
              <p className="muted sm">สร้างที่ <a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer">LINE Developers Console</a>: (1) <b>Messaging API channel</b> → คัดลอก Channel access token (long-lived) (2) <b>LINE Login channel</b> ใน Provider เดียวกัน → คัดลอก Channel ID / Channel secret, ลิงก์กับ OA ที่ “Linked LINE Official Account” แล้วเพิ่ม Callback URL ด้านล่าง</p>
              <div className="grid">
                <Field label="LINE OA ID (ที่แสดงให้ลูกค้า)" value={f.notify.lineOA} onChange={setIn('notify', 'lineOA')} placeholder="@yourhotel" />
                <Field label="LINE Login · Channel ID" value={f.notify.lineLoginChannelId || ''} onChange={setIn('notify', 'lineLoginChannelId')} inputMode="numeric" />
              </div>
              <Field label={'LINE Login · Channel secret' + (f.notify.lineLoginSecretSet ? ' (ตั้งไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : '')} type="password" autoComplete="off" value={f.notify.lineLoginSecret || ''} onChange={setIn('notify', 'lineLoginSecret')} />
              <Field label={'Messaging API · Channel access token' + (f.notify.lineChannelTokenSet ? ' (ตั้งไว้แล้ว · เว้นว่างเพื่อใช้ค่าเดิม)' : '')} type="password" autoComplete="off" value={f.notify.lineChannelToken || ''} onChange={setIn('notify', 'lineChannelToken')} />
              <div className="fld"><span className="lbl">Callback URL (ใส่ใน LINE Login channel)</span>
                <div className="row"><input readOnly value={data.lineCallbackUrl} style={{ flex: '1 1 260px' }} aria-label="Callback URL" /><button type="button" className="btn sec sm" onClick={() => navigator.clipboard?.writeText(data.lineCallbackUrl).then(() => toast('คัดลอกแล้ว'))}>คัดลอก</button></div>
              </div>
              <span className="sm" style={{ color: f.notify.lineChannelTokenSet && f.notify.lineLoginSecretSet && f.notify.lineLoginChannelId ? 'var(--brand)' : '#A35A00' }}>
                {f.notify.lineChannelTokenSet && f.notify.lineLoginSecretSet && f.notify.lineLoginChannelId ? '✓ LINE พร้อมส่งจริง — ลูกค้ากด “เข้าสู่ระบบด้วย LINE” ตอนจองเพื่อรับแจ้งเตือน' : 'ยังตั้งค่าไม่ครบ — ระบบจะยังไม่ส่ง LINE จริง'}
              </span>
              {(f.notify.lineChannelTokenSet || f.notify.lineLoginSecretSet) && <Check label="ลบรหัส LINE ที่บันทึกไว้" checked={!!f.notify.lineClear} onChange={setIn('notify', 'lineClear')} />}
            </div>
          )}
          <Field label="เตือนก่อนวันเข้าพัก (วัน)" type="number" min={0} max={14} value={f.notify.reminderDays} onChange={setIn('notify', 'reminderDays')} />
          <span className="lbl">ส่งเมื่อ</span>
          {[['created', 'รับการจอง'], ['slip', 'ได้รับสลิป'], ['confirmed', 'ยืนยันการจอง'], ['cancelled', 'ยกเลิก / หมดเวลา'], ['reminder', 'เตือนก่อนเข้าพัก']].map(([k, l]) => (
            <Check key={k} label={l} checked={!!f.notify.events[k]} onChange={(e) => setF({ ...f, notify: { ...f.notify, events: { ...f.notify.events, [k]: e.target.checked } } })} />
          ))}
        </>}
        {tab === 'docs' && <>
          <Check label="จดทะเบียนภาษีมูลค่าเพิ่ม (VAT 7%)" checked={f.invoice.vat} onChange={setIn('invoice', 'vat')} />
          <div className="grid">
            <Field label="ชื่อนิติบุคคล / ผู้ประกอบการ" value={f.invoice.legalName} onChange={setIn('invoice', 'legalName')} />
            <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" value={f.invoice.taxId} onChange={setIn('invoice', 'taxId')} maxLength={13} inputMode="numeric" />
            <Field label="สาขา" value={f.invoice.branch} onChange={setIn('invoice', 'branch')} />
            <Field label="คำนำหน้าเลขใบเสร็จ" value={f.invoice.prefixRc} onChange={setIn('invoice', 'prefixRc')} />
            <Field label="คำนำหน้าเลขใบกำกับภาษี" value={f.invoice.prefixInv} onChange={setIn('invoice', 'prefixInv')} />
          </div>
          <Area label="ที่อยู่ตามใบกำกับภาษี" value={f.invoice.address} onChange={setIn('invoice', 'address')} />
          <p className="muted sm">การออกใบเสร็จ/ใบกำกับภาษีจากหน้าการจอง จะเพิ่มในเฟสถัดไป</p>
        </>}
        <button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>บันทึก</button>
      </form>
    </>
  );
}
