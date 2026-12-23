import { useEffect, useState } from 'react';
import LineSettingsFields from '../../components/LineSettingsFields.jsx';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { KV, Field, Loading, ErrorBox } from '../../components/ui.jsx';
import { th, money2, PY, planName } from '../../utils/format.js';

// Super Admin ตั้งค่า LINE (Messaging API + LINE Login) แทนที่พัก
function LineCard({ tenantId }) {
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => adminApi.tenantLine(tenantId), [tenantId]);
  const [n, setN] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setN({ ...data.notify }); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!n) return null;
  const save = async (e) => {
    e.preventDefault();
    if (!(await confirm('บันทึกการตั้งค่า LINE ของที่พักนี้ (แทนเจ้าของ)?', { ok: 'บันทึก' }))) return;
    setBusy(true);
    try { const r = await adminApi.saveTenantLine(tenantId, n); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <form className="card stack-sm" onSubmit={save} style={{ marginTop: 16 }}>
      <h3>ตั้งค่า LINE ของที่พัก (แทนเจ้าของ)</h3>
      <p className="muted sm">Messaging API ใช้ส่งข้อความถึงลูกค้า · LINE Login ใช้ให้ลูกค้าเชื่อมบัญชี LINE ตอนจอง · เจ้าของที่พักแก้ไขเองได้ที่ ตั้งค่าระบบจอง → การแจ้งเตือน</p>
      <LineSettingsFields value={n} onChange={(p) => setN({ ...n, ...p })} callbackUrl={data.callbackUrl} onTest={(body) => adminApi.testTenantLine(tenantId, body)} />
      <button className="btn" style={{ justifySelf: 'start' }} disabled={busy}>บันทึกการตั้งค่า LINE</button>
    </form>
  );
}

export default function TenantDetail() {
  const confirm = useConfirm();
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { impersonate } = useAuth();
  const { data: t, error, reload } = useLoad(() => adminApi.tenant(id), [id]);
  const [days, setDays] = useState({ n: 30, reason: '' });
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!t) return <Loading />;
  const act = async (fn) => { try { const r = await fn(); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  const asOwner = async () => { try { impersonate(await adminApi.impersonate(t.id)); nav('/app'); } catch (x) { toast(x.message, true); } };

  return (
    <>
      <Link to="/admin/tenants">← ลูกค้าทั้งหมด</Link>
      <div className="row between" style={{ margin: '10px 0 16px' }}>
        <div><h1 className="ph1">{t.name}</h1><span className="muted">{t.slug} · {t.type} · สมัคร {th(t.createdAt)}</span></div>
        <div className="row"><span className={'pill st-' + t.status}>{t.statusLabel}</span><a className="btn sec sm" href={'/h/' + t.slug} target="_blank" rel="noreferrer">เปิดเว็บจอง</a><button className="btn sm" onClick={asOwner}>เข้าใช้งานในนามที่พัก</button></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card stack-sm"><h3>ข้อมูลบัญชี</h3>
          <KV k="ผู้ติดต่อ">{t.contact}</KV><KV k="เบอร์โทร">{t.phone || '-'}</KV><KV k="อีเมล">{t.email}</KV>
          <KV k="แพ็กเกจ">{planName(t.plan)}</KV><KV k="หมดอายุ">{th(t.expiresAt)} ({t.daysLeft < 0 ? `เกิน ${-t.daysLeft} วัน` : `เหลือ ${t.daysLeft} วัน`})</KV>
          <KV k="ห้อง / การจอง">{t.rooms} ห้อง · {t.bookings} การจอง</KV>
          <KV k="ผู้ใช้">{t.users.map((u) => u.email).join(', ')}</KV>
          <button className={'btn sm ' + (t.enabled ? 'danger' : '')} style={{ justifySelf: 'start' }} onClick={async () => (await confirm(t.enabled ? 'ระงับบัญชีนี้? เว็บจองจะปิดรับจองทันที' : 'เปิดใช้งานบัญชีนี้?', { danger: t.enabled })) && act(() => adminApi.updateTenant(t.id, { enabled: !t.enabled }))}>{t.enabled ? 'ระงับบัญชี' : 'เปิดใช้งานบัญชี'}</button>
        </div>
        <form className="card stack-sm" onSubmit={async (e) => { e.preventDefault(); if (await confirm(`${+days.n > 0 ? 'เพิ่ม' : 'ลด'}วันใช้งาน ${t.name} ${Math.abs(+days.n)} วัน?`, { ok: 'ยืนยัน' })) act(() => adminApi.addDays(t.id, +days.n, days.reason)); }}><h3>เพิ่ม / ลดวันใช้งาน</h3>
          <div className="chips">{[7, 15, 30, -7].map((n) => <button type="button" key={n} className={'chip' + (+days.n === n ? ' on' : '')} onClick={() => setDays({ ...days, n })}>{n > 0 ? '+' : ''}{n} วัน</button>)}</div>
          <div className="grid"><Field label="จำนวนวัน (ติดลบ = ลด)" type="number" value={days.n} onChange={(e) => setDays({ ...days, n: e.target.value })} /><Field label="เหตุผล" value={days.reason} onChange={(e) => setDays({ ...days, reason: e.target.value })} placeholder="เช่น ชดเชยระบบขัดข้อง" /></div>
          <button className="btn sec" style={{ justifySelf: 'start' }}>บันทึก</button>
        </form>
      </div>
      <div className="grid" style={{ marginTop: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card flat"><div style={{ padding: '12px 16px' }}><b>การชำระค่าแพ็กเกจ</b></div>
          {t.payments.length ? <table className="tbl"><tbody>{t.payments.map((p) => <tr key={p.id}><td>{th(p.createdAt)}</td><td>{planName(p.planId)}</td><td>{money2(p.amount + p.vat)}</td><td><span className={'pill py-' + p.status}>{PY[p.status]}</span></td></tr>)}</tbody></table> : <div className="empty">ยังไม่มี</div>}
        </div>
        <div className="card stack-sm"><b>ประวัติบัญชี</b>{(t.log || []).map((l, i) => <div key={i} className="kv"><span>{l.text}</span><span className="muted sm" style={{ whiteSpace: 'nowrap' }}>{th(l.at)}</span></div>)}</div>
      </div>
      <LineCard tenantId={t.id} />
    </>
  );
}
