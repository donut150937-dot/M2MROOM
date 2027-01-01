// ค้นหาการจองด้วยรหัส + เบอร์โทร และ "ลืมรหัสการจอง"
import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import CheckedForm from '../../components/CheckedForm.jsx';
import { Field } from '../../components/ui.jsx';
import { t, tx } from '../../i18n/index.js';

export default function SiteCheck() {
  const { site } = useOutletContext();
  const nav = useNavigate();
  const [f, setF] = useState({ code: '', phone: '' });
  const [err, setErr] = useState('');
  const [fg, setFg] = useState({ phone: '', email: '' });
  const [fgRes, setFgRes] = useState(null);
  const [busy, setBusy] = useState(false);

  const lookup = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await publicApi.lookup(site.slug, f.code.trim(), f.phone); nav(`/h/${site.slug}/my/${r.token}`); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const forgot = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setFgRes(await publicApi.forgot(site.slug, fg.phone, fg.email)); } catch (x) { setFgRes({ error: x.message }); } finally { setBusy(false); }
  };
  return (
    <div className="wrap" style={{ maxWidth: 680, paddingTop: 36, paddingBottom: 48 }}>
      <h1 style={{ fontSize: 26, marginBottom: 16 }}>{t('การจองของฉัน')}</h1>
      <CheckedForm className="card stack" onSubmit={lookup} style={{ marginBottom: 16 }}>
        <div className="grid"><Field label={t('รหัสการจอง')} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} required placeholder="BK123456" /><Field label={t('เบอร์โทรที่ใช้จอง')} type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></div>
        <button className="btn" disabled={busy}>{t('ค้นหา')}</button>
        {err && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>{tx('{0} หรือใช้ “ลืมรหัสการจอง” ด้านล่าง', [err])}</div>}
      </CheckedForm>
      <CheckedForm className="card stack-sm" onSubmit={forgot}>
        <h3>{t('ลืมรหัสการจอง?')}</h3>
        <p className="muted sm">{t('กรอกเบอร์โทรที่ใช้จอง ระบบจะส่งรหัสการจองและลิงก์ไปยังอีเมล/LINE ที่ลงทะเบียนไว้ (เพื่อความปลอดภัย จะไม่แสดงบนหน้านี้)')}</p>
        <div className="grid"><Field label={t('เบอร์โทรที่ใช้จอง')} type="tel" value={fg.phone} onChange={(e) => setFg({ ...fg, phone: e.target.value })} required /><Field label={t('อีเมล (ถ้าต้องการให้ส่งไปอีเมลนี้)')} type="email" value={fg.email} onChange={(e) => setFg({ ...fg, email: e.target.value })} /></div>
        <button className="btn sec" disabled={busy}>{t('ส่งรหัสการจองให้ฉัน')}</button>
        {fgRes && <div className="banner" style={{ background: fgRes.count ? 'var(--tint)' : '#FBE7C2', margin: '6px 0 0', fontSize: 14, display: 'block' }}>
          {fgRes.error || (fgRes.count ? t('ส่งข้อมูลการจอง {0} รายการทาง {1} แล้ว', [fgRes.count, fgRes.via]) : t('ไม่พบช่องทางติดต่อที่ลงทะเบียนไว้กับเบอร์นี้ กรุณาโทรหาที่พัก{0}', [site.settings.phone ? ' ' + site.settings.phone : '']))}
        </div>}
      </CheckedForm>
    </div>
  );
}
