import { Link } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { Loading, ErrorBox } from '../../components/ui.jsx';
import { money, th, planName } from '../../utils/format.js';

const LABEL = { trial: 'ทดลองใช้', ending: 'ใกล้หมดอายุ', pending: 'รอตรวจสลิป', active: 'ใช้งาน', expired: 'หมดอายุ', off: 'ระงับ' };

export default function AdminDashboard() {
  const { data: d, error, reload } = useLoad(() => adminApi.dashboard(), []);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!d) return <Loading />;
  return (
    <>
      <h1 className="ph1" style={{ marginBottom: 16 }}>ภาพรวมแพลตฟอร์ม</h1>
      <div className="grid-s" style={{ marginBottom: 18 }}>
        <div className="card kpi"><span className="muted">ที่พักทั้งหมด</span><span className="v">{d.total}</span><span className="muted sm">ใหม่ 7 วัน: {d.newThisWeek}</span></div>
        <Link className="card kpi" to="/admin/revenue" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">รายได้เดือนนี้ (ก่อน VAT)</span><span className="v" style={{ color: 'var(--brand)' }}>{money(d.revenueMonth)}</span><span className="muted sm">รวมทั้งหมด {money(d.revenueAll)}</span></Link>
        <Link className="card kpi" to="/admin/slips" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">สลิปรอตรวจ</span><span className="v">{d.pendingSlips}</span><span className="sm" style={{ color: 'var(--brand)' }}>ไปตรวจสลิป</span></Link>
      </div>
      <div className="card stack-sm" style={{ marginBottom: 18 }}><h3>สถานะที่พัก</h3>
        <div className="chips">{Object.entries(d.byStatus).map(([k, n]) => <Link key={k} className="chip" to={'/admin/tenants?status=' + k}><span className={'pill st-' + k}>{LABEL[k]}</span><span className="n">{n}</span></Link>)}</div>
      </div>
      <div className="card flat"><div style={{ padding: '12px 16px' }}><b>ใกล้หมดอายุภายใน 7 วัน</b></div>
        {d.expiringSoon.length ? <div className="tblw"><table className="tbl"><thead><tr><th>ที่พัก</th><th>แพ็กเกจ</th><th>หมดอายุ</th><th>เหลือ</th></tr></thead>
          <tbody>{d.expiringSoon.map((t) => <tr key={t.id}><td><Link to={'/admin/tenants/' + t.id}>{t.name}</Link></td><td>{planName(t.plan)}</td><td>{th(t.expiresAt)}</td><td style={{ color: '#A35A00', fontWeight: 600 }}>{t.daysLeft} วัน</td></tr>)}</tbody></table></div>
          : <div className="empty">ไม่มี</div>}
      </div>
    </>
  );
}
