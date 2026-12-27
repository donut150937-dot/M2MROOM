// โครงหลังบ้านที่พัก: เมนูด้านข้างตามสิทธิ์ + แถบสถานะแพ็กเกจ + ล็อกเมื่อหมดอายุ
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { Icon, Loading, LockCard, ErrorBox } from '../../components/ui.jsx';
import { th } from '../../utils/format.js';
import { bookingShort, PLATFORM } from '../../components/PlatformHeader.jsx';

const PAGE_PERM = { dashboard: 'dashboard', calendar: 'calendar_view', bookings: 'bookings_view', cash: ['revenue', 'payments'], monthly: 'leases', docs: 'docs', rooms: 'admin', guests: 'guests', settings: 'admin', users: 'admin', billing: 'admin' };
const canPage = (u, k) => [].concat(PAGE_PERM[k] || 'admin').some((p) => can(u, p)); // หลายสิทธิ์ = มีข้อใดข้อหนึ่งก็เข้าได้
const roleName = (u) => (u.role === 'owner' ? 'Admin (เจ้าของ)' : u.perms?.admin ? 'ผู้จัดการ (สิทธิ์เต็ม)' : 'Operator');

function SubBanner({ t, st, page }) {
  const l = st.daysLeft;
  const m = {
    trial: ['#DCE9F7', '#173F6E', `ทดลองใช้ฟรี เหลืออีก ${l} วัน`, `ใช้งานได้ครบทุกฟีเจอร์ถึง ${th(t.expiresAt)}`, 'ดูแพ็กเกจ'],
    ending: ['#F2C078', '#1B2B2A', `${t.plan === 'trial' ? 'ทดลองใช้ฟรี' : 'แพ็กเกจ'}เหลืออีก ${l} วัน`, 'ชำระเงินก่อนหมดอายุ เพื่อให้เว็บจองเปิดรับจองต่อเนื่อง', 'ชำระเงินตอนนี้'],
    pending: ['#E6DDF5', '#3B2270', 'ได้รับสลิปแล้ว · รอตรวจสอบ', 'ใช้งานได้ตามปกติระหว่างรอ ทีมงานจะตรวจสอบภายใน 24 ชั่วโมง', ''],
    expired: ['#9B2C1F', '#fff', 'หมดอายุการใช้งานแล้ว', `ครบกำหนดเมื่อ ${th(t.expiresAt)} · เว็บจองปิดรับจองใหม่ ข้อมูลยังอยู่ครบ`, 'ชำระเงินเพื่อใช้งานต่อ'],
    off: ['#3F3F3F', '#fff', 'บัญชีถูกระงับโดยผู้ดูแลแพลตฟอร์ม', `กรุณาติดต่อทีมงาน ${PLATFORM}`, ''],
  }[st.status];
  if (!m) return null;
  return (
    <div className="banner" style={{ background: m[0], color: m[1] }}>
      <div><b style={{ fontSize: 16 }}>{m[2]}</b><div style={{ fontSize: 14 }}>{m[3]}</div></div>
      {m[4] && page !== 'billing' && <Link className="btn sm" to="/app/billing" style={{ background: '#fff', color: '#0F6B63', borderColor: '#fff' }}>{m[4]}</Link>}
    </div>
  );
}

export default function OwnerLayout() {
  const { user, logout, asAdmin, backToAdmin } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const { data: ov, error, reload } = useLoad(() => ownerApi.overview(), [user?.id]);
  if (error && !ov) return <div className="wrap"><ErrorBox error={error} onRetry={reload} /></div>;
  if (!ov) return <Loading />;
  const t = ov.tenant, st = ov.status;
  const menu = [['dashboard', 'ภาพรวม'], ['calendar', can(user, 'calendar_block') ? 'ปฏิทินห้อง (เปิด/ปิด)' : 'ปฏิทินห้องว่าง'], ['bookings', 'การจอง', ov.reviewCount], ['monthly', 'รายเดือน', ov.leaseLate], ['cash', 'สรุปเงินรายวัน'], ['docs', 'ใบเสร็จ / เอกสาร'], ['rooms', 'ห้องพักและราคา'], ['guests', 'ข้อมูลแขก'], ['settings', 'ตั้งค่าระบบจอง'], ['users', 'ผู้ใช้งาน / Operator'], ['billing', 'แพ็กเกจและการชำระเงิน']]
    .filter((n) => canPage(user, n[0]));
  let page = loc.pathname.split('/')[2] || 'dashboard';
  if (!loc.pathname.split('/')[2] && !can(user, 'dashboard') && menu[0]) page = menu[0][0];
  const allowed = canPage(user, page);
  const locked = !st.canUse && page !== 'billing';

  let body;
  if (!allowed) body = <LockCard danger={false} title="ไม่มีสิทธิ์เข้าถึงส่วนนี้" text="ส่วนนี้สำหรับ Admin (เจ้าของที่พัก) หรือผู้ที่ได้รับสิทธิ์ · ติดต่อ Admin ของที่พักเพื่อขอสิทธิ์" action={<Link className="btn sec" to={'/app/' + (menu[0]?.[0] || '')}>กลับหน้าแรก</Link>} />;
  else if (locked) body = can(user, 'admin')
    ? <LockCard title={st.status === 'off' ? 'บัญชีถูกระงับ' : 'ระบบถูกล็อกชั่วคราว'} text={st.status === 'off' ? 'ผู้ดูแลแพลตฟอร์มได้ระงับบัญชีนี้ ข้อมูลทั้งหมดยังถูกเก็บไว้ กรุณาติดต่อทีมงาน' : 'ครบกำหนดการใช้งานแล้ว ข้อมูลห้อง การจอง และแขกยังอยู่ครบ ชำระเงินและแนบสลิปเพื่อใช้งานต่อได้ทันที'} action={st.status !== 'off' && <Link className="btn" to="/app/billing">ไปหน้าชำระเงิน</Link>} />
    : <LockCard title="ระบบถูกล็อกชั่วคราว" text="กรุณาแจ้งเจ้าของที่พัก (Admin) เพื่อชำระค่าบริการระบบ" />;
  else body = <Outlet context={{ ov, reloadOverview: () => reload({ silent: true }), page }} />;

  return (
    <div className="shell" style={{ minHeight: '100vh' }}>
      <aside className="side">
        <span className="brand">{t.name}</span><span className="sub">{bookingShort(t.slug)}</span>
        <div className="who"><b>{user.name || user.email}</b><span className={'pill ' + (can(user, 'admin') ? 'st-active' : 'st-trial')}>{roleName(user)}</span></div>
        <nav>
          {menu.map(([k, label, badge]) => (
            <NavLink key={k} to={'/app/' + k} className={() => (page === k ? 'on' : '')}>{label}{badge ? <span className="badge">{badge}</span> : null}</NavLink>
          ))}
          <a href={'/h/' + t.slug} target="_blank" rel="noreferrer">เปิดเว็บจอง <Icon name="ext" /></a>
          <a href="/" onClick={(e) => { e.preventDefault(); logout(); nav('/login'); }}>ออกจากระบบ</a>
        </nav>
      </aside>
      <main className="main">
        {asAdmin && <div className="banner" style={{ background: '#1B2B2A', color: '#fff' }}>โหมด Super Admin · กำลังใช้งานในนาม {user.name || user.email}<button className="btn sec sm" onClick={async () => { await backToAdmin(); nav('/admin/tenants'); }}>กลับไป Super Admin</button></div>}
        {(can(user, 'admin') || page === 'billing') && <SubBanner t={t} st={st} page={page} />}
        {body}
      </main>
    </div>
  );
}
