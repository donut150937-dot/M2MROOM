// หน้าแรกของแพลตฟอร์ม + ฟอร์มสมัครใช้งาน
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PlatformHeader, { PLATFORM, SITE_HOST } from '../../components/PlatformHeader.jsx';
import { Field, Select, Check, Icon } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { publicApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { money, PROPERTY_TYPES } from '../../i18n/format.js';
import { t, tx } from '../../i18n/index.js';

const Ck = ({ children }) => <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><span style={{ color: 'var(--amber)' }}><Icon name="check" /></span><span>{children}</span></div>;

const Tick = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M8 12.2l2.8 2.8L16 9.5" /></svg>;

export default function Landing() {
  const { data } = useLoad(() => publicApi.plans(), []);
  const sizes = data?.sizes || [], features = data?.features || [], td = data?.trialDays || 30, tdTxt = td === 30 ? t('1 เดือน') : t('{0} วัน', [td]);
  const { signup } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', type: PROPERTY_TYPES[0], slug: '', contact: '', phone: '', email: '', password: '', accept: false });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  // เปิดจากลิงก์ /#signup หรือ /#price → เลื่อนไปยังส่วนนั้น
  useEffect(() => { if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView(); }, [data]);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await signup(f); toast(t('สมัครสำเร็จ! เริ่มทดลองใช้ฟรี {0} วัน', [td])); nav('/app'); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  return (
    <>
      <PlatformHeader />
      <section className="hero" style={{ '--brand': '#0F6B63' }}>
        <div className="wrap row" style={{ gap: 40, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 400px', minWidth: 0, paddingTop: 16 }} className="stack">
            <span className="pill" style={{ background: 'var(--amber)', color: '#1B2B2A', justifySelf: 'start' }}>{tx('ทดลองใช้ฟรี {0} วัน · ไม่ต้องผูกบัตร', [td])}</span>
            <h1>{tx('เว็บจองห้องพักของคุณเอง{0}พร้อมใช้ใน 10 นาที', [<br />])}</h1>
            <p style={{ fontSize: 18, color: '#E3F0EE' }}>{t('สำหรับโรงแรม รีสอร์ท โฮมสเตย์ และห้องพักรายวัน รับจองตรง ไม่เสียค่าคอมมิชชั่น ทุกที่พักมีหลังบ้านและข้อมูลแยกเป็นของตัวเอง')}</p>
            <div className="stack-sm" style={{ fontSize: 16 }}>
              <Ck>{tx('ลิงก์เว็บจองเฉพาะของคุณ เช่น {0}', [<b>{tx('{0}/h/ชื่อที่พัก', [SITE_HOST])}</b>])}</Ck>
              <Ck>{t('ปฏิทินห้องว่าง ราคา เปิด/ปิดห้องรายวัน ตั้งค่าเองได้')}</Ck>
              <Ck>{t('รับชำระผ่านพร้อมเพย์ / โอน พร้อมระบบแนบสลิป')}</Ck>
            </div>
          </div>
          <form id="signup" className="card stack" onSubmit={submit} style={{ flex: '1 1 380px', minWidth: 0, color: 'var(--ink)' }}>
            <div><h2 style={{ fontSize: 24 }}>{t('สมัครใช้งาน')}</h2><p className="muted">{tx('เริ่มทดลองทันที ครบ {0} วันค่อยตัดสินใจ', [td])}</p></div>
            <Field label={t('ชื่อที่พัก')} value={f.name} onChange={set('name')} required placeholder={t('เช่น บ้านสวน โฮมสเตย์')} />
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
              <Select label={t('ประเภท')} value={f.type} onChange={set('type')} options={PROPERTY_TYPES.map((x) => [x, t(x)])} />
              <Select label={t('จำนวนห้อง')} options={[t('1–10 ห้อง'), t('11–30 ห้อง'), t('31–100 ห้อง')]} />
            </div>
            <div className="fld"><label htmlFor="su-slug">{t('ลิงก์เว็บจองของคุณ')}</label>
              <div style={{ display: 'flex', border: '1px solid var(--field)', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
                <span className="muted" style={{ padding: '0 0 0 12px', background: 'var(--soft)', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', fontSize: 14 }}>{SITE_HOST}/h/</span>
                <input id="su-slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} required pattern="[a-z0-9\-]{3,30}" placeholder={t('ชื่อภาษาอังกฤษ')} style={{ border: 0, borderRadius: 0, minWidth: 0, flex: 1 }} />
              </div>
              <span className="sm muted">{t('a-z, 0-9 และ - อย่างน้อย 3 ตัวอักษร')}</span>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
              <Field label={t('ชื่อผู้ติดต่อ')} value={f.contact} onChange={set('contact')} required />
              <Field label={t('เบอร์โทร')} type="tel" value={f.phone} onChange={set('phone')} required />
            </div>
            <Field label={t('อีเมล (ใช้เข้าสู่ระบบ)')} type="email" value={f.email} onChange={set('email')} required />
            <Field label={t('รหัสผ่าน (อย่างน้อย 8 ตัว)')} type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />
            <Check label={t('ยอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว')} checked={f.accept} onChange={set('accept')} required />
            <button className="btn block" style={{ minHeight: 52, fontSize: 17 }} disabled={busy}>{tx('เริ่มทดลองใช้ฟรี {0} วัน', [td])}</button>
            <p className="muted sm" style={{ textAlign: 'center' }}>{tx('หมดทดลองแล้วระบบจะแจ้งเตือน ไม่มีการตัดเงินอัตโนมัติ · มีบัญชีแล้ว? {0}', [<Link to="/login">{t('เข้าสู่ระบบ')}</Link>])}</p>
          </form>
        </div>
      </section>
      <section id="how" style={{ padding: '56px 0' }}><div className="wrap"><h2 style={{ fontSize: 28, marginBottom: 24 }}>{t('เริ่มรับจองได้ใน 3 ขั้นตอน')}</h2><div className="grid">
        {[[t('สมัครและเข้าระบบ'), t('ระบบสร้างพื้นที่ข้อมูลแยกสำหรับที่พักของคุณทันที เริ่มนับวันทดลองฟรี {0} วัน', [td])], [t('ตั้งค่าเว็บจองของคุณ'), t('ใส่สีแบรนด์ ประเภทห้อง ราคา เวลาเช็คอิน และบัญชีรับเงิน')], [t('แชร์ลิงก์ รับจองได้เลย'), t('ส่งลิงก์ให้ลูกค้าทาง LINE, Facebook หรือติดบนเว็บไซต์ของคุณ')]].map((s, i) => (
          <div key={i} className="card stack-sm"><span className="dot" style={{ background: 'var(--brand)', color: '#fff' }}>{i + 1}</span><h3 style={{ fontSize: 19 }}>{s[0]}</h3><p className="muted">{s[1]}</p></div>
        ))}
      </div></div></section>
      <section id="price" className="pz"><div className="wrap">
        <div className="pz-head">
          <h2>{t('เลือกแพ็กเกจที่เหมาะกับที่พักของคุณ')}</h2>
          <p>{tx('ทุกไซซ์ใช้ได้ครบทุกฟังก์ชัน ต่างกันแค่จำนวนการจองต่อเดือน{0}ทดลองใช้ฟรี {1} วันก่อน แล้วค่อยเลือกแพ็กเกจ', [<br />, td])}</p>
        </div>
        <div className="pz-grid">{sizes.map((s) => (
          <article key={s.id} className="pz-card">
            <header><h3 aria-label={t('ไซซ์ {0}', [s.name])}>{s.name}</h3><span>{tx('เหมาะสำหรับที่พัก {0} ห้อง', [s.rooms])}</span></header>
            <div className="pz-price">
              {s.price ? <><div>{tx('{0} / เดือน', [<b>{money(s.price)}</b>])}</div>{data.vat > 0 && <span className="muted sm">{tx('ยังไม่รวม VAT {0}%', [data.vat])}</span>}</> : <b className="soon">{t('แจ้งราคาเร็ว ๆ นี้')}</b>}
            </div>
            {s.periods.length > 0 && <div className="pz-per">{s.periods.map((p) => <div key={p.id} className="row between"><span>{t(p.periodName)}{p.disc > 0 && <em>{tx('ลด {0}%', [p.disc])}</em>}</span><b>{money(p.price)}</b></div>)}</div>}
            <ul>
              <li className="q"><Tick /><span>{tx('รับได้ {0} การจอง/เดือน', [s.bookings.toLocaleString()])}</span></li>
              {features.map((x, i) => <li key={i}><Tick />{t(x)}</li>)}
            </ul>
            <a className={'btn' + (s.price ? '' : ' sec')} href="#signup">{t('เริ่มทดลองฟรี')}</a>
          </article>
        ))}</div>
        {data?.vat > 0 && <p className="pz-note">{tx('หมายเหตุ: ราคาแพ็กเกจยังไม่รวมภาษีมูลค่าเพิ่ม (VAT) {0}%', [data.vat])}</p>}
        <div className="pz-safe"><Icon name="lock" size={22} /><div><b>{t('ข้อมูลของแต่ละที่พักแยกจากกันโดยสมบูรณ์')}</b><p>{t('ห้องพัก การจอง ข้อมูลแขก และการตั้งค่า เห็นได้เฉพาะที่พักของคุณเท่านั้น')}</p></div></div>
      </div></section>
      <section className="cta"><div className="wrap">
        <div><h2>{t('พร้อมรับจองตรงแล้วหรือยัง?')}</h2><p>{tx('ทดลองใช้ฟรี {0} เปิดบัญชีทดลองให้ที่พักของคุณ ใช้ได้ทุกฟีเจอร์ก่อนตัดสินใจ', [tdTxt])}</p></div>
        <div className="cta-bt">
          <a className="btn go" href="#signup">{tx('ทดลองใช้ฟรี {0}', [tdTxt])}</a>
          {data?.phone && <a className="btn tel" href={'tel:' + data.phone.replace(/[^\d+]/g, '')}>{tx('โทร {0}', [data.phone])}</a>}
        </div>
      </div></section>
      <footer className="pf">© {PLATFORM}</footer>
    </>
  );
}
