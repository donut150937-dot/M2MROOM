import { Link } from 'react-router-dom';
import LangPicker from './LangPicker.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { t } from '../i18n/index.js';

export const PLATFORM = 'HotelHub';
export const DOMAIN = 'hotelhub.app';
// ลิงก์เว็บจองจริงของที่พัก = โดเมนที่เปิดเว็บอยู่ + /h/<slug> (ตั้ง VITE_SITE_URL ได้ถ้าจะใช้โดเมนอื่น)
const SITE = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '');
export const SITE_HOST = SITE.replace(/^https?:\/\//, '');
export const bookingUrl = (slug) => `${SITE}/h/${slug}`;
export const bookingShort = (slug) => `${SITE_HOST}/h/${slug}`;
// ลิงก์ "ตัวอย่างเว็บจอง" บนเมนู: ตั้ง VITE_DEMO_SLUG (เช่น m2mroom) เมื่อมีที่พักตัวอย่างให้ลูกค้าดู · ไม่ตั้ง = ไม่แสดงลิงก์
export const DEMO_SLUG = import.meta.env.VITE_DEMO_SLUG || '';

export default function PlatformHeader() {
  const { user } = useAuth();
  return (
    <header className="pub-h">
      <div className="wrap in">
        <Link to="/" style={{ fontSize: 22, fontWeight: 700, textDecoration: 'none' }}>{PLATFORM}</Link>
        <nav className="row" style={{ gap: 20 }}>
          <a href="/#how">{t('วิธีใช้งาน')}</a><a href="/#price">{t('ราคา')}</a>{DEMO_SLUG && <Link to={'/h/' + DEMO_SLUG}>{t('ตัวอย่างเว็บจอง')}</Link>}
          {user
            ? <Link className="btn sm" to={user.role === 'super' ? '/admin' : '/app'}>{t('ไปหลังบ้าน')}</Link>
            : <><Link to="/login">{t('เข้าสู่ระบบ')}</Link><a className="btn sm" href="/#signup">{t('ทดลองใช้ฟรี')}</a></>}
          <LangPicker />
        </nav>
      </div>
    </header>
  );
}
