// เส้นทางของทั้งเว็บ
//   /               หน้าแพลตฟอร์ม + สมัคร        /login  เข้าสู่ระบบ
//   /h/:slug/...    เว็บจองของแต่ละที่พัก (ลูกค้า)
//   /app/...        หลังบ้านที่พัก (Admin/Operator)
//   /admin/...      Super Admin
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { Loading } from './components/ui.jsx';
import Landing from './pages/platform/Landing.jsx';
import Login from './pages/platform/Login.jsx';
import SiteLayout from './pages/site/SiteLayout.jsx';
import SiteHome from './pages/site/SiteHome.jsx';
import SiteBook from './pages/site/SiteBook.jsx';
import SiteBookingView from './pages/site/SiteBookingView.jsx';
import SiteCheck from './pages/site/SiteCheck.jsx';
import SiteLine from './pages/site/SiteLine.jsx';
import LineDone from './pages/site/LineDone.jsx';
import DocPage from './pages/DocPage.jsx';
import OwnerLayout from './pages/owner/OwnerLayout.jsx';
import Dashboard from './pages/owner/Dashboard.jsx';
import Calendar from './pages/owner/Calendar.jsx';
import Bookings from './pages/owner/Bookings.jsx';
import Rooms from './pages/owner/Rooms.jsx';
import Guests from './pages/owner/Guests.jsx';
import Settings from './pages/owner/Settings.jsx';
import Users from './pages/owner/Users.jsx';
import Billing from './pages/owner/Billing.jsx';
import Docs from './pages/owner/Docs.jsx';
import Monthly from './pages/owner/Monthly.jsx';
import CashDay from './pages/owner/CashDay.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import Tenants from './pages/admin/Tenants.jsx';
import TenantDetail from './pages/admin/TenantDetail.jsx';
import Slips from './pages/admin/Slips.jsx';
import Plans from './pages/admin/Plans.jsx';
import AdminUsers from './pages/admin/Users.jsx';
import AdminSupers from './pages/admin/Supers.jsx';
import AdminRevenue from './pages/admin/Revenue.jsx';
import { HTML_LANG, t, useLang } from './i18n/index.js';

function RequireRole({ roles, children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  if (!user || !roles.includes(user.role)) return <Navigate to="/login" replace />;
  return children;
}

const TITLE = document.title;

export default function App() {
  // เปลี่ยนภาษา = วาดใหม่ทั้งหน้า · บอกภาษาของหน้าให้เบราว์เซอร์/โปรแกรมอ่านหน้าจอด้วย
  const lang = useLang();
  useLocation();
  useEffect(() => { document.documentElement.lang = HTML_LANG[lang]; document.title = t(TITLE); }, [lang]);
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/line-done" element={<LineDone />} />

      <Route path="/h/:slug/doc/:token/:no" element={<DocPage guest />} />
      <Route path="/doc/:id/:no" element={<RequireRole roles={['owner', 'operator']}><DocPage /></RequireRole>} />

      <Route path="/h/:slug" element={<SiteLayout />}>
        <Route index element={<SiteHome />} />
        <Route path="book" element={<SiteBook />} />
        <Route path="done/:token" element={<SiteBookingView done />} />
        <Route path="my/:token" element={<SiteBookingView />} />
        <Route path="check" element={<SiteCheck />} />
        <Route path="line/:key" element={<SiteLine />} />
      </Route>

      <Route path="/app" element={<RequireRole roles={['owner', 'operator']}><OwnerLayout /></RequireRole>}>
        <Route index element={<Dashboard />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="calendar" element={<Calendar />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="rooms" element={<Rooms />} />
        <Route path="guests" element={<Guests />} />
        <Route path="settings" element={<Settings />} />
        <Route path="users" element={<Users />} />
        <Route path="billing" element={<Billing />} />
        <Route path="docs" element={<Docs />} />
        <Route path="monthly" element={<Monthly />} />
        <Route path="cash" element={<CashDay />} />
      </Route>

      <Route path="/admin" element={<RequireRole roles={['super']}><AdminLayout /></RequireRole>}>
        <Route index element={<AdminDashboard />} />
        <Route path="tenants" element={<Tenants />} />
        <Route path="tenants/:id" element={<TenantDetail />} />
        <Route path="slips" element={<Slips />} />
        <Route path="plans" element={<Plans />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="supers" element={<AdminSupers />} />
        <Route path="revenue" element={<AdminRevenue />} />
      </Route>

      <Route path="*" element={<div className="wrap empty" style={{ padding: '80px 16px' }}><h1>{t('ไม่พบหน้านี้')}</h1><p><a href="/">{t('กลับหน้าแรก')}</a></p></div>} />
    </Routes>
  );
}
