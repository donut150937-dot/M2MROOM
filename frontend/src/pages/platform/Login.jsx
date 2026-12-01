import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import PlatformHeader from '../../components/PlatformHeader.jsx';
import { Field } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { authApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';

export default function Login() {
  const { user, login } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: demo } = useLoad(() => authApi.demoAccounts(), []);
  if (user) return <Navigate to={user.role === 'super' ? '/admin' : '/app'} replace />;

  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const u = await login(email, password); nav(u.role === 'super' ? '/admin' : '/app'); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <>
      <PlatformHeader />
      <div className="wrap" style={{ maxWidth: 520, paddingTop: 48, paddingBottom: 48 }}>
        <form className="card stack" onSubmit={submit}>
          <h1 style={{ fontSize: 24 }}>เข้าสู่ระบบ</h1>
          <Field label="อีเมล" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
          <Field label="รหัสผ่าน" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          <button className="btn block" disabled={busy}>เข้าสู่ระบบ</button>
          <p className="muted sm">ยังไม่มีบัญชี? <a href="/#signup">สมัครทดลองใช้ฟรี</a></p>
        </form>
        {demo?.length > 0 && (
          <div className="card" style={{ marginTop: 16 }}>
            <b>บัญชีทดลอง (เฉพาะตอนพัฒนา)</b>
            <p className="muted sm" style={{ marginBottom: 8 }}>คลิกเพื่อกรอกอัตโนมัติ</p>
            {demo.map((d) => (
              <button key={d.email} type="button" className="btn ghost sm" style={{ display: 'flex', width: '100%', justifyContent: 'space-between', whiteSpace: 'normal', textAlign: 'left' }} onClick={() => { setEmail(d.email); setPassword(d.password); }}>
                <span>{d.label}</span><span className="muted sm">{d.email}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
