// โครงหน้า Super Admin
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { PLATFORM } from '../../components/PlatformHeader.jsx';

export default function AdminLayout() {
  const { logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const { data, reload } = useLoad(() => adminApi.payments('pending'), [loc.pathname]);
  const cur = loc.pathname.split('/')[2] || 'dashboard';
  const menu = [['dashboard', 'ภาพรวม', '/admin'], ['tenants', 'ลูกค้า (ที่พัก)', '/admin/tenants'], ['slips', 'ตรวจสอบสลิป', '/admin/slips', data?.length], ['plans', 'แพ็กเกจและบัญชีรับเงิน', '/admin/plans'], ['users', 'ผู้ใช้ทั้งหมด', '/admin/users'], ['revenue', 'รายได้', '/admin/revenue'], ['supers', 'Super Admin', '/admin/supers']];
  return (
    <div className="shell" style={{ minHeight: '100vh' }}>
      <aside className="side sa"><span className="brand">{PLATFORM}</span><span className="sub">Super Admin</span>
        <nav>
          {menu.map(([k, l, to, badge]) => <NavLink key={k} to={to} end className={() => (cur === k ? 'on' : '')}>{l}{badge ? <span className="badge">{badge}</span> : null}</NavLink>)}
          <a href="/" onClick={(e) => { e.preventDefault(); logout(); nav('/login'); }}>ออกจากระบบ</a>
        </nav>
      </aside>
      <main className="main"><Outlet context={{ reloadBadge: () => reload({ silent: true }) }} /></main>
    </div>
  );
}
