// โครงหน้าเว็บจองของที่พัก: โหลดข้อมูลที่พักครั้งเดียวแล้วส่งต่อให้หน้าลูก (Outlet context)
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { photoUrl, apiUrl } from '../../api/client.js';
import { useLoad } from '../../utils/useLoad.js';
import { Loading, LockCard } from '../../components/ui.jsx';
import PlatformHeader, { PLATFORM, bookingShort } from '../../components/PlatformHeader.jsx';
import { mapLink } from '../../components/BookingTerms.jsx';

// คีย์ของผู้เข้าชมคนนี้ — ใช้แยกการล็อกห้องของตัวเองกับคนอื่น
export function getHoldKey() {
  try {
    let k = sessionStorage.getItem('hotelhub_hold');
    if (!k) { k = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); sessionStorage.setItem('hotelhub_hold', k); }
    return k;
  } catch { return 'anon-' + Date.now(); }
}

// ปล่อยห้องที่ผู้เข้าชมคนนี้ล็อกไว้ทันที (ใช้ sendBeacon จึงยังส่งได้แม้กำลังปิดแท็บ)
export function releaseHold(slug) {
  const url = apiUrl(`/public/sites/${encodeURIComponent(slug)}/holds/${encodeURIComponent(getHoldKey())}/release`);
  try { if (navigator.sendBeacon && navigator.sendBeacon(url)) return; } catch { /* ใช้ fetch แทน */ }
  fetch(url, { method: 'POST', keepalive: true, mode: 'no-cors' }).catch(() => {});
}

// หน้าจองออกจากหน้าจอ: ปล่อยห้องทันที (ยังจำห้องไว้ กลับมาแล้วล็อกคืนได้ เวลาเดิม)
export function parkHold(slug) {
  const url = apiUrl(`/public/sites/${encodeURIComponent(slug)}/holds/${encodeURIComponent(getHoldKey())}/park`);
  try { if (navigator.sendBeacon && navigator.sendBeacon(url)) return; } catch { /* ใช้ fetch แทน */ }
  fetch(url, { method: 'POST', keepalive: true, mode: 'no-cors' }).catch(() => {});
}

export default function SiteLayout() {
  const { slug } = useParams();
  const loc = useLocation();
  const { data: site, error, loading, reload } = useLoad(() => publicApi.site(slug), [slug]);
  if (loading && !site) return <Loading />;
  if (error && !site) return <><PlatformHeader /><div className="wrap empty" style={{ padding: '80px 16px' }}><h1>ไม่พบเว็บจองนี้</h1><p>ตรวจสอบลิงก์อีกครั้ง</p></div></>;
  const s = site.settings;
  const sub = loc.pathname.split('/')[3] || '';
  const closed = !site.open && ['', 'book'].includes(sub);
  return (
    <div style={{ '--brand': s.color, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="pub-h"><div className="wrap in">
        <Link to={`/h/${slug}`} style={{ fontSize: 21, fontWeight: 700, textDecoration: 'none', color: 'var(--brand)', display: 'flex', alignItems: 'center', gap: 10 }}>
          {s.logo?.id && <img src={photoUrl(s.logo)} alt="" style={{ height: 44, width: 'auto', maxWidth: 120, objectFit: 'contain' }} />}
          <span>{site.name}</span>
        </Link>
        <nav className="row" style={{ gap: 20 }}>
          <Link to={`/h/${slug}`}>ห้องพัก</Link><Link to={`/h/${slug}/check`}>การจองของฉัน</Link>
          {s.phone && <a href={'tel:' + s.phone}>โทร {s.phone}</a>}
        </nav>
      </div></header>
      <div style={{ flex: 1 }}>
        {closed
          ? <LockCard danger={false} title="ปิดรับจองออนไลน์ชั่วคราว" text={'กรุณาติดต่อที่พักโดยตรง' + (s.phone ? ' โทร ' + s.phone : '')} action={<Link className="btn sec" to={`/h/${slug}/check`}>ตรวจสอบการจองเดิม</Link>} />
          : <Outlet context={{ site, reloadSite: reload }} />}
      </div>
      <footer className="pf">{site.name}{s.address && ' · ' + s.address}{mapLink(s) && <> · <a href={mapLink(s)} target="_blank" rel="noreferrer">📍 แผนที่</a></>} · เช็คอิน {s.checkin} · เช็คเอาท์ {s.checkout}<br />ระบบจองโดย <Link to="/">{PLATFORM}</Link> · {bookingShort(slug)}</footer>
    </div>
  );
}
