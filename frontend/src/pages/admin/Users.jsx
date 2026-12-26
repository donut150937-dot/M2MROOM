// Super Admin · ผู้ใช้ทั้งหมด: Admin และ Operator ของทุกที่พัก
// เข้าใช้งานในนามผู้ใช้ · รีเซ็ตรหัสผ่าน · เปิด/ปิดใช้งาน Operator · ส่งออก CSV
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox, Pager, Modal, copyText } from '../../components/ui.jsx';
import { downloadCsv } from '../../utils/csv.js';

const PAGE = 20;
const ROLES = [['all', 'ทั้งหมด'], ['owner', 'Admin'], ['operator', 'Operator']];
const roleName = (u) => (u.role === 'owner' ? 'Admin (เจ้าของ)' : u.full ? 'ผู้จัดการ (สิทธิ์เต็ม)' : 'Operator');

export default function AdminUsers() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast(), confirm = useConfirm();
  const { impersonate } = useAuth();
  const role = sp.get('role') || 'all', q = sp.get('q') || '';
  const [search, setSearch] = useState(q);
  const [page, setPage] = useState(1);
  const [pw, setPw] = useState(null);
  const { data, error, reload } = useLoad(() => adminApi.users({ role, q }), [role, q]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const asUser = async (u) => { try { impersonate(await adminApi.impersonateUser(u.id)); nav('/app'); } catch (x) { toast(x.message, true); } };
  const toggle = async (u) => { if (!(await confirm(u.active ? `ปิดใช้งานบัญชี ${u.name || u.email}?\nจะเข้าสู่ระบบไม่ได้ทันที` : `เปิดใช้งานบัญชี ${u.name || u.email}?`, { danger: u.active, ok: u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน' }))) return; try { toast((await adminApi.updateUser(u.id, { active: !u.active })).message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  const reset = async (u) => {
    if (!(await confirm(`รีเซ็ตรหัสผ่านของ ${u.name || u.email}?\nรหัสเดิมจะใช้ไม่ได้ทันที`, { danger: true, ok: 'รีเซ็ต' }))) return;
    try { setPw(await adminApi.resetPassword(u.id)); } catch (x) { toast(x.message, true); }
  };
  const list = data?.items || [];
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), p = Math.min(page, pages);
  const csv = () => downloadCsv('users_' + role, [['ชื่อ', 'อีเมล', 'บทบาท', 'ที่พัก', 'ลิงก์ที่พัก', 'สถานะที่พัก', 'จำนวนสิทธิ์', 'สถานะผู้ใช้', 'สร้างเมื่อ'],
    ...list.map((u) => [u.name, u.email, roleName(u), u.tenant?.name || '', u.tenant?.slug || '', u.tenant?.statusLabel || '', u.role === 'owner' || u.full ? 'ทุกส่วน' : u.permCount, u.active === false ? 'ปิดใช้งาน' : 'ใช้งาน', String(u.createdAt).slice(0, 10)])]);

  return (
    <>
      <div className="row between" style={{ marginBottom: 4 }}><h1 className="ph1">ผู้ใช้ทั้งหมด</h1>
        {list.length > 0 && <button className="btn sec" onClick={csv}>ดาวน์โหลด CSV ({list.length})</button>}
      </div>
      <p className="muted" style={{ marginBottom: 16 }}>Admin และ Operator ของทุกที่พัก · เข้าใช้งานในนามผู้ใช้ เพื่อดูหรือตั้งค่าแทนได้ทั้งหมด</p>
      {data && <div className="grid-s" style={{ marginBottom: 14 }}>
        <div className="card kpi"><span className="muted">ผู้ใช้ทั้งหมด</span><span className="v">{(data.counts.owner || 0) + (data.counts.operator || 0)}</span></div>
        <div className="card kpi"><span className="muted">Admin (เจ้าของที่พัก)</span><span className="v">{data.counts.owner || 0}</span></div>
        <div className="card kpi"><span className="muted">Operator (พนักงาน)</span><span className="v">{data.counts.operator || 0}</span></div>
      </div>}
      <div className="card flat">
        <div className="row" style={{ padding: '14px 16px', borderBottom: '1px solid var(--line2)' }}>
          <form onSubmit={(e) => { e.preventDefault(); setSp({ role, q: search.trim() }); setPage(1); }} style={{ flex: '1 1 240px' }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ อีเมล ชื่อที่พัก" aria-label="ค้นหา" /></form>
          <div className="chips">{ROLES.map(([k, l]) => <button key={k} className={'chip' + (role === k ? ' on' : '')} onClick={() => { setSp({ role: k, q }); setPage(1); }}>{l}</button>)}</div>
        </div>
        {!data ? <Loading /> : <>
          <div className="tblw"><table className="tbl" style={{ minWidth: 900 }}>
            <thead><tr><th>ผู้ใช้</th><th>ที่พัก</th><th>บทบาท</th><th>สถานะ</th><th></th></tr></thead>
            <tbody>
              {list.slice((p - 1) * PAGE, p * PAGE).map((u) => (
                <tr key={u.id}>
                  <td><b>{u.name || '-'}</b><div className="muted sm">{u.email}</div></td>
                  <td>{u.tenant ? <><Link to={'/admin/tenants/' + u.tenant.id}>{u.tenant.name}</Link><div><span className={'pill st-' + u.tenant.status}>{u.tenant.statusLabel}</span></div></> : '-'}</td>
                  <td><span className={'pill ' + (u.role === 'owner' ? 'st-active' : 'st-trial')}>{roleName(u)}</span>{u.role === 'operator' && <div className="muted sm">{u.full ? 'ทุกส่วน' : `${u.permCount} จาก ${data.perms} สิทธิ์`}</div>}</td>
                  <td>{u.active === false ? <span className="pill bk-cancelled">ปิดใช้งาน</span> : <span className="pill py-approved">ใช้งาน</span>}</td>
                  <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <button className="btn sm" disabled={u.active === false} onClick={() => asUser(u)}>เข้าใช้งานในนามนี้</button>
                    <button className="btn sec sm" onClick={() => reset(u)}>รีเซ็ตรหัสผ่าน</button>
                    {u.role !== 'owner' && <button className="btn ghost sm" onClick={() => toggle(u)}>{u.active === false ? 'เปิด' : 'ปิด'}</button>}
                  </div></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={5} className="empty">ไม่พบผู้ใช้</td></tr>}
            </tbody>
          </table></div>
          <Pager page={p} pages={pages} total={list.length} pageSize={PAGE} onPage={(n) => setPage(Math.min(Math.max(1, n), pages))} />
        </>}
      </div>
      {pw && (
        <Modal title="รหัสผ่านใหม่" onClose={() => setPw(null)}>
          <div className="stack">
            <p>รหัสผ่านใหม่ของ <b>{pw.email}</b> — แจ้งผู้ใช้ให้เข้าสู่ระบบแล้วเปลี่ยนรหัสเอง · รหัสนี้แสดงครั้งเดียว</p>
            <div className="row"><input readOnly value={pw.password} aria-label="รหัสผ่านใหม่" style={{ flex: '1 1 200px', fontFamily: 'monospace', fontSize: 18 }} /><button className="btn sec" onClick={() => copyText(pw.password, toast)}>คัดลอก</button></div>
            <button className="btn" onClick={() => setPw(null)}>เสร็จแล้ว</button>
          </div>
        </Modal>
      )}
    </>
  );
}
