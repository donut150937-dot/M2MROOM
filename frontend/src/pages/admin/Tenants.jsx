import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { Loading, ErrorBox } from '../../components/ui.jsx';
import { th, planName } from '../../utils/format.js';

const FILTERS = [['all', 'ทั้งหมด'], ['trial', 'ทดลองใช้'], ['ending', 'ใกล้หมดอายุ'], ['pending', 'รอตรวจสลิป'], ['active', 'ใช้งาน'], ['expired', 'หมดอายุ'], ['off', 'ระงับ']];

export default function Tenants() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const status = sp.get('status') || 'all', q = sp.get('q') || '';
  const [search, setSearch] = useState(q);
  const { data, error, reload } = useLoad(() => adminApi.tenants({ status, q }), [status, q]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <>
      <h1 className="ph1" style={{ marginBottom: 14 }}>ลูกค้า (ที่พัก)</h1>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="chips">{FILTERS.map(([k, l]) => <button key={k} className={'chip' + (status === k ? ' on' : '')} onClick={() => setSp({ status: k, q })}>{l}</button>)}</div>
        <form onSubmit={(e) => { e.preventDefault(); setSp({ status, q: search }); }} style={{ flex: '0 1 300px' }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ ลิงก์ อีเมล เบอร์" aria-label="ค้นหา" /></form>
      </div>
      {!data ? <Loading /> : (
        <div className="card flat"><div className="tblw"><table className="tbl">
          <thead><tr><th>ที่พัก</th><th>ผู้ติดต่อ</th><th>แพ็กเกจ</th><th>สถานะ</th><th>หมดอายุ</th><th>เหลือ</th><th>การจอง</th></tr></thead>
          <tbody>{data.map((t) => (
            <tr key={t.id} className="click" onClick={() => nav('/admin/tenants/' + t.id)}>
              <td><b>{t.name}</b><div className="muted sm">{t.slug} · {t.type}</div></td>
              <td>{t.contact}<div className="muted sm">{t.email}</div></td>
              <td>{planName(t.plan)}</td><td><span className={'pill st-' + t.status}>{t.statusLabel}</span></td>
              <td>{th(t.expiresAt)}</td>
              <td style={{ color: t.daysLeft < 0 ? 'var(--danger)' : t.daysLeft <= 7 ? '#A35A00' : 'var(--brand)', fontWeight: 600 }}>{t.status === 'off' ? '—' : t.daysLeft < 0 ? `เกิน ${-t.daysLeft} วัน` : `${t.daysLeft} วัน`}</td>
              <td>{t.bookings}</td>
            </tr>
          ))}</tbody>
        </table></div>{!data.length && <div className="empty">ไม่พบที่พัก</div>}</div>
      )}
    </>
  );
}
