// ตั้งค่าระบบจอง: ข้อมูลที่พัก/หน้าเว็บ · การชำระเงิน+เงินประกัน · นโยบาย · แจ้งเตือน · เอกสาร
import { useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Field, Select, Area, Check, Radios, Loading, ErrorBox, QR } from '../../components/ui.jsx';
import { promptpayTarget } from '../../utils/promptpay.js';
import LineSettingsFields from '../../components/LineSettingsFields.jsx';
import MailSettingsFields from '../../components/MailSettingsFields.jsx';
import TranslationFields from '../../components/TranslationFields.jsx';
import ExtrasMenu from '../../components/ExtrasMenu.jsx';
import LogoUpload from '../../components/LogoUpload.jsx';
import { photoUrl } from '../../api/client.js';
import { bookingUrl, bookingShort } from '../../components/PlatformHeader.jsx';

const TABS = [['info', 'ข้อมูลที่พักและหน้าเว็บ'], ['payment', 'การชำระเงินและเงินประกัน'], ['extras', 'รายการเสริม'], ['policy', 'นโยบายการจอง'], ['notify', 'การแจ้งเตือน'], ['docs', 'ใบเสร็จ / ใบกำกับภาษี'], ['i18n', 'ภาษา EN / 中文']];

export default function Settings() {
  const { reloadOverview } = useOutletContext();
  const toast = useToast(), confirm = useConfirm();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'info';
  const { data, error, reload } = useLoad(() => ownerApi.settings(), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const keepForm = useRef(false); // อัปโหลดรูปแล้วโหลดใหม่: ไม่ล้างค่าที่กรอกไว้แต่ยังไม่กดบันทึก
  const imgChanged = (also) => () => { keepForm.current = true; reload({ silent: true }); also?.(); };
  useEffect(() => { if (keepForm.current) { keepForm.current = false; return; } if (data) { const s = data.settings; setF({ name: data.name, type: data.type, ...s, payPromptpay: s.payPromptpay ?? !!s.promptpay, payBank: s.payBank ?? !!s.bankAcc }); } }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data || !f) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  const setIn = (grp, k) => (e) => setF({ ...f, [grp]: { ...f[grp], [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e } });
  const kdItem = (i, k, v) => setF({ ...f, keyDeposit: { ...f.keyDeposit, items: f.keyDeposit.items.map((x, n) => (n === i ? { ...x, [k]: v } : x)) } });

  const save = async (e) => {
    e.preventDefault();
    if (!(await confirm('บันทึกการตั้งค่าหน้านี้?\nมีผลกับเว็บจองและการจองใหม่ทันที', { ok: 'บันทึก' }))) return;
    setBusy(true);
    const pick = {
      info: ['name', 'type', 'color', 'welcome', 'address', 'mapUrl', 'phone', 'checkin', 'checkout'],
      payment: ['payPromptpay', 'payBank', 'promptpay', 'bank', 'bankAcc', 'accName', 'depositPct', 'holdMinutes', 'keyDeposit'],
      extras: ['extras'], policy: ['cancelDays', 'minNights', 'maxAdvance', 'terms', 'lateUntil', 'guestId'],
      notify: ['notify', 'mail'], docs: ['invoice'], i18n: ['i18n'],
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
          <LogoUpload logo={data.settings.logo} onChanged={imgChanged(reloadOverview)} />
          <div className="fld"><span className="lbl">สีหลักของเว็บจอง</span>
            <div className="swatches">{data.colors.map(([c, n]) => <label key={c} title={n}><input type="radio" name="color" checked={f.color === c} onChange={() => setF({ ...f, color: c })} /><span style={{ background: c }} /></label>)}</div>
          </div>
          <Field label="ข้อความต้อนรับบนหน้าเว็บ" value={f.welcome} onChange={set('welcome')} />
          <div className="grid"><Field label="เบอร์โทรติดต่อ" type="tel" value={f.phone} onChange={set('phone')} /><Field label="เวลาเช็คอิน" type="time" value={f.checkin} onChange={set('checkin')} /><Field label="เวลาเช็คเอาท์" type="time" value={f.checkout} onChange={set('checkout')} /></div>
          <Area label="ที่อยู่" value={f.address} onChange={set('address')} placeholder="เลขที่ ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์" />
          <Field label="ลิงก์แผนที่ที่พัก (Google Maps)" type="url" value={f.mapUrl || ''} onChange={set('mapUrl')} placeholder="https://maps.app.goo.gl/..." />
          <p className="muted sm" style={{ marginTop: -8 }}>เปิด Google Maps → ค้นหาที่พัก → กด “แชร์” → “คัดลอกลิงก์” แล้ววางที่นี่ · ลูกค้าจะเห็นปุ่ม “เปิดแผนที่” ในหน้าการจอง อีเมล และ LINE{f.mapUrl && /^https?:\/\//i.test(f.mapUrl) && <> · <a href={f.mapUrl} target="_blank" rel="noreferrer">ทดลองเปิด</a></>}</p>
          <p className="muted sm" style={{ marginTop: -8 }}>กรอกเฉพาะที่อยู่ · เลขประจำตัวผู้เสียภาษี / ทะเบียนการค้า และชื่อนิติบุคคล กรอกแยกที่แท็บ “ใบเสร็จ / ใบกำกับภาษี” แล้วจะแสดงบนใบเสร็จเป็นบรรทัดของตัวเอง</p>
          <p className="muted sm">ลิงก์เว็บจอง: <a href={bookingUrl(data.slug)} target="_blank" rel="noreferrer">{bookingShort(data.slug)}</a> (เปลี่ยนลิงก์ไม่ได้ · QR สำหรับดาวน์โหลดอยู่ที่หน้าภาพรวม)</p>
        </>}
        {tab === 'payment' && <>
          <h3>ช่องทางรับเงินจากแขก</h3>
          <p className="muted sm" style={{ marginTop: -8 }}>เลือกใช้พร้อมเพย์ เลขบัญชี หรือทั้งสองอย่าง · ลูกค้าจะเห็นเฉพาะช่องทางที่เปิดใช้</p>
          <Field label="ชื่อบัญชีผู้รับเงิน" value={f.accName} onChange={set('accName')} placeholder={f.name} />
          <div className={'payset' + (f.payPromptpay ? ' on' : '')}>
            <Check label={<b>พร้อมเพย์</b>} checked={f.payPromptpay} onChange={set('payPromptpay')} />
            {f.payPromptpay && <div className="row" style={{ gap: 18, alignItems: 'center' }}>
              <div style={{ flex: '1 1 240px' }}><Field label="เบอร์มือถือ 10 หลัก หรือเลข 13 หลัก" value={f.promptpay} onChange={set('promptpay')} inputMode="numeric" required /></div>
              {promptpayTarget(f.promptpay) && <div className="stack-sm" style={{ justifyItems: 'center' }}><QR promptpay={f.promptpay} size={96} /><span className="muted sm">ลูกค้าเห็น QR พร้อมยอดเงิน</span></div>}
            </div>}
          </div>
          <div className={'payset' + (f.payBank ? ' on' : '')}>
            <Check label={<b>เลขบัญชีธนาคาร</b>} checked={f.payBank} onChange={set('payBank')} />
            {f.payBank && <>
              <div className="grid"><Field label="ธนาคาร" value={f.bank} onChange={set('bank')} required placeholder="เช่น กสิกรไทย" /><Field label="เลขบัญชี" value={f.bankAcc} onChange={set('bankAcc')} required inputMode="numeric" /></div>
              <LogoUpload kind="bank-qr" label="รูป QR ของบัญชี (ไม่บังคับ)" logo={data.settings.bankQr} max={900} size={110} onChanged={imgChanged()}
                hint="เช่น QR รับเงินจากแอปธนาคาร · ถ้าไม่ใส่ ลูกค้าจะเห็นแค่เลขบัญชี · อัปโหลดแล้วบันทึกทันที" />
            </>}
          </div>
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
        {tab === 'extras' && <ExtrasMenu value={f.extras} onChange={(extras) => setF({ ...f, extras })} />}
        {tab === 'policy' && <>
          <div className="grid">
            <Field label="ยกเลิกฟรีก่อนเข้าพัก (วัน) · 0 = ยกเลิกไม่ได้" type="number" min={0} value={f.cancelDays} onChange={set('cancelDays')} />
            <Field label="พักขั้นต่ำ (คืน)" type="number" min={1} value={f.minNights} onChange={set('minNights')} />
            <Field label="จองล่วงหน้าได้ไม่เกิน (วัน)" type="number" min={1} value={f.maxAdvance} onChange={set('maxAdvance')} />
          </div>
          <div className="payset" style={{ gap: 8 }}>
            <Select label="รับจองข้ามคืน (ลูกค้าจองหลังเที่ยงคืน)" value={f.lateUntil || ''} onChange={set('lateUntil')}
              options={[['', 'ไม่รับ · หลังเที่ยงคืนจองได้ตั้งแต่คืนวันใหม่'], ...['01:00', '02:00', '03:00', '04:00', '05:00', '06:00'].map((h) => [h, 'รับถึง ' + h + ' น.' + (h === '03:00' ? ' (แนะนำ)' : '')])]} />
            <span className="muted sm">{f.lateUntil
              ? `ตัวอย่าง: วันที่ 13 เวลา 00:00–${f.lateUntil} ลูกค้ายังจองคืนวันที่ 12 ได้ (เข้าพักได้ทันที เช็คเอาท์วันที่ 13 ก่อน ${f.checkout} น.) · หลัง ${f.lateUntil} จองได้ตั้งแต่คืนวันที่ 13`
              : 'หลังเที่ยงคืน ลูกค้าจองได้ตั้งแต่คืนของวันใหม่เท่านั้น · ห้องคืนที่ผ่านไปแล้วขายหน้าเคาน์เตอร์ได้ (จองหน้าเคาน์เตอร์ → คืนเมื่อวาน)'}</span>
          </div>
          <div className="payset" style={{ gap: 8 }}>
            <Select label="ข้อมูลบัตรผู้เข้าพักตอนเช็คอิน" value={f.guestId || 'required'} onChange={set('guestId')}
              options={[['required', 'ต้องกรอกเลขบัตรประชาชน / พาสปอร์ต'], ['optional', 'ไม่บังคับ · กรอกหรือไม่ก็ได้'], ['off', 'ไม่เก็บข้อมูลบัตร (ไม่มีช่องเลขบัตรและรูปบัตร)']]} />
            <span className="muted sm">{f.guestId === 'off'
              ? 'เช็คอินได้ทันทีโดยไม่ต้องกรอกเลขบัตรหรือถ่ายรูปบัตร · ข้อมูลบัตรที่บันทึกไว้ก่อนหน้ายังอยู่'
              : f.guestId === 'optional' ? 'พนักงานเลือกกรอกเลขบัตร/แนบรูปบัตรได้ ถ้าไม่กรอกก็เช็คอินได้' : 'ต้องกรอกเลขบัตรก่อนเช็คอิน · รูปบัตรไม่บังคับ'}</span>
          </div>
          <Area label="เงื่อนไขเพิ่มเติม" value={f.terms} onChange={set('terms')} placeholder="เช่น ห้ามสูบบุหรี่ในห้องพัก" />
        </>}
        {tab === 'notify' && <>
          <Check label="ส่งอีเมลถึงลูกค้า" checked={f.notify.email} onChange={setIn('notify', 'email')} />
          {f.notify.email && <MailSettingsFields value={f.mail} onChange={(p) => setF({ ...f, mail: { ...f.mail, ...p } })} onTest={(body) => ownerApi.testMail(body)} platformReady={data.emailReady} />}
          <LineSettingsFields value={f.notify} onChange={(p) => setF({ ...f, notify: { ...f.notify, ...p } })} callbackUrl={data.lineCallbackUrl} onTest={(body) => ownerApi.testLine(body)} />
          <Field label="เตือนก่อนวันเข้าพัก (วัน)" type="number" min={0} max={14} value={f.notify.reminderDays} onChange={setIn('notify', 'reminderDays')} />
          <span className="lbl">ส่งเมื่อ</span>
          {[['created', 'รับการจอง'], ['slip', 'ได้รับสลิป'], ['confirmed', 'ยืนยันการจอง'], ['cancelled', 'ยกเลิก / หมดเวลา'], ['reminder', 'เตือนก่อนเข้าพัก']].map(([k, l]) => (
            <Check key={k} label={l} checked={!!f.notify.events[k]} onChange={(e) => setF({ ...f, notify: { ...f.notify, events: { ...f.notify.events, [k]: e.target.checked } } })} />
          ))}
        </>}
        {tab === 'docs' && <>
          <div className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
            <LogoUpload kind="doc-logo" label="ตรา / โลโก้บนใบเสร็จ (ไม่บังคับ)" logo={data.settings.invoice?.logo} onChanged={imgChanged()}
              hint="ใช้เมื่อตราบนใบเสร็จต่างจากโลโก้ที่พัก · ใบเสร็จแสดงโลโก้เดียว: ถ้ามีตรานี้ใช้ตรานี้ ถ้าไม่มีใช้โลโก้ที่พัก" />
            <div className="fld"><span className="lbl">ใบเสร็จจะแสดง</span>
              <div className="row" style={{ gap: 10 }}>
                <div style={{ width: 64, height: 64, border: '1px solid var(--line2)', borderRadius: 8, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {(data.settings.invoice?.logo || data.settings.logo)?.id ? <img src={photoUrl(data.settings.invoice?.logo || data.settings.logo)} alt="โลโก้บนใบเสร็จ" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <span className="muted sm">ไม่มี</span>}
                </div>
                <span className="muted sm">{data.settings.invoice?.logo?.id ? 'ตราใบเสร็จ' : data.settings.logo?.id ? 'โลโก้ที่พัก' : 'ไม่มีโลโก้'}</span>
              </div>
            </div>
          </div>
          <Check label="จดทะเบียนภาษีมูลค่าเพิ่ม (VAT 7%)" checked={f.invoice.vat} onChange={setIn('invoice', 'vat')} />
          <div className="grid">
            <Field label="ชื่อนิติบุคคล / ผู้ประกอบการ" value={f.invoice.legalName} onChange={setIn('invoice', 'legalName')} />
            <Field label="เลขประจำตัวผู้เสียภาษี / ทะเบียนการค้า (13 หลัก)" value={f.invoice.taxId} onChange={setIn('invoice', 'taxId')} maxLength={13} inputMode="numeric" />
            <Field label="สาขา" value={f.invoice.branch} onChange={setIn('invoice', 'branch')} />
            <Field label="คำนำหน้าเลขใบเสร็จ" value={f.invoice.prefixRc} onChange={setIn('invoice', 'prefixRc')} />
            <Field label="คำนำหน้าเลขใบกำกับภาษี" value={f.invoice.prefixInv} onChange={setIn('invoice', 'prefixInv')} />
          </div>
          <Area label="ที่อยู่บนใบเสร็จ / ใบกำกับภาษี (เว้นว่าง = ใช้ที่อยู่ที่พัก)" value={f.invoice.address} onChange={setIn('invoice', 'address')} />
          <p className="muted sm">ออกใบเสร็จ/ใบกำกับภาษีได้จากหน้ารายละเอียดการจอง → แท็บ “ใบเสร็จ / ใบกำกับภาษี” · โลโก้ตั้งได้ที่แท็บ “ข้อมูลที่พักและหน้าเว็บ”</p>
        </>}
        {tab === 'i18n' && <TranslationFields value={f.i18n} onChange={(i18n) => setF({ ...f, i18n })} base={{ ...data.settings, name: data.name }} slug={data.slug} />}
        <button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>บันทึก</button>
      </form>
    </>
  );
}
