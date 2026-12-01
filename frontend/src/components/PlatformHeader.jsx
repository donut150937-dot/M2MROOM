import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export const PLATFORM = 'HotelHub';
export const DOMAIN = 'hotelhub.app';

export default function PlatformHeader() {
  const { user } = useAuth();
  return (
    <header className="pub-h">
      <div className="wrap in">
        <Link to="/" style={{ fontSize: 22, fontWeight: 700, textDecoration: 'none' }}>{PLATFORM}</Link>
        <nav className="row" style={{ gap: 20 }}>
          <a href="/#how">วิธีใช้งาน</a><a href="/#price">ราคา</a><Link to="/h/baanrimnam">ตัวอย่างเว็บจอง</Link>
          {user
            ? <Link className="btn sm" to={user.role === 'super' ? '/admin' : '/app'}>ไปหลังบ้าน</Link>
            : <><Link to="/login">เข้าสู่ระบบ</Link><a className="btn sm" href="/#signup">ทดลองใช้ฟรี</a></>}
        </nav>
      </div>
    </header>
  );
}
