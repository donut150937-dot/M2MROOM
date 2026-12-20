// Super Admin · ผู้ดูแลแพลตฟอร์ม: เพิ่ม / รีเซ็ตรหัส / ปิด-เปิด / ลบ · เปลี่ยนรหัสผ่านของตัวเอง
// ปิดหรือลบตัวเองไม่ได้ จึงเหลือ Super Admin อย่างน้อย 1 คนเสมอ
import { useState } from 'react';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox, Modal, Field, copyText } from '../../components/ui.jsx';
import ChangePasswordModal from '../../components/ChangePasswordModal.jsx';
import { th } from '../../utils/format.js';

function AddForm({ onDone }) {
  const toast = useToast(), confirm = useConfirm();
  const [f, setF] = useState({ email: '', name: '', password: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(`เพิ่ม ${f.email} เป็น Super Admin?\nจะเข้าถึงข้อมูลทุกที่พักได้`, { ok: 'เพิ่ม Super Admin' }))) return;
    setBusy(true);
    try { const r = await adminApi.addSuper(f); toast(r.message); onDone(r); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <form className="stack" onSubmit={submit}>
      <Field label="อีเมล (ใช้เข้าสู่ระบบ)" type="email" value={f.email} onChange={set('email')} required autoComplete="off" />
      <Field label="ชื่อ" value={f.name} onChange={set('name')} placeholder="ผู้ดูแลแพลตฟอร์ม" />
      <Field label="รหัสผ่าน (เว้นว่าง = สุ่มให้ แล้วแสดงครั้งเดียว)" type="password" value={f.password} onChange={set('password')} minLength={8} autoComplete="new-password" />
      <p className="muted sm">Super Admin เห็นและจัดการได้ทุกที่พัก ทุกผู้ใช้ และรายได้ทั้งหมด · เพิ่มเฉพาะคนที่ไว้ใจได้ · แนะนำให้ผู้ใช้ใหม่เปลี่ยนรหัสเองหลังเข้าสู่ระบบครั้งแรก</p>
      <button className="btn" disabled={busy}>{busy ? 'กำลังเพิ่ม…' : 'เพิ่ม Super Admin'}</button>
    </form>
  );
}

export default function AdminSupers() {
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => adminApi.supers(), []);
  const [adding, setAdding] = useState(false);
  const [pw, setPw] = useState(null);
  const [myPw, setMyPw] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const act = async (fn, confirmText) => {
    if (confirmText && !(await confirm(confirmText, { danger: true }))) return;
    try { const r = await fn(); if (r.password) setPw(r); else toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); }
  };
  return (
    <>
      <div className="row between" style={{ marginBottom: 4 }}><h1 className="ph1">Super Admin</h1>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sec" onClick={() => setMyPw(true)}>เปลี่ยนรหัสผ่านของฉัน</button>
          <button className="btn" onClick={() => setAdding(true)}>+ เพิ่ม Super Admin</button>
        </div>
      </div>
      <p className="muted" style={{ marginBottom: 16 }}>ผู้ดูแลแพลตฟอร์มทั้งหมด · ปิดหรือลบบัญชีของตัวเองไม่ได้ ระบบจึงมี Super Admin อย่างน้อย 1 คนเสมอ</p>
      <div className="card flat"><div className="tblw"><table className="tbl" style={{ minWidth: 720 }}>
        <thead><tr><th>ผู้ใช้</th><th>เพิ่มเมื่อ</th><th>สถานะ</th><th></th></tr></thead>
        <tbody>{data.items.map((u) => (
          <tr key={u.id}>
            <td><b>{u.name || '-'}</b>{u.me && <span className="pill st-active" style={{ marginLeft: 6 }}>คุณ</span>}<div className="muted sm">{u.email}</div></td>
            <td style={{ whiteSpace: 'nowrap' }}>{th(String(u.createdAt).slice(0, 10))}</td>
            <td>{u.active ? <span className="pill py-approved">ใช้งาน</span> : <span className="pill bk-cancelled">ปิดใช้งาน</span>}</td>
            <td>{u.me ? <span className="muted sm">บัญชีของคุณ</span> : (
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <button className="btn sec sm" onClick={() => act(() => adminApi.resetSuper(u.id), `รีเซ็ตรหัสผ่านของ ${u.email}?\nรหัสเดิมจะใช้ไม่ได้ทันที`)}>รีเซ็ตรหัสผ่าน</button>
                <button className="btn ghost sm" onClick={() => act(() => adminApi.updateSuper(u.id, { active: !u.active }), u.active ? `ปิดใช้งาน Super Admin ${u.email}?\nจะเข้าสู่ระบบไม่ได้ทันที` : `เปิดใช้งาน Super Admin ${u.email}?`)}>{u.active ? 'ปิด' : 'เปิด'}</button>
                <button className="btn ghost sm" style={{ color: 'var(--danger)' }} onClick={() => act(() => adminApi.deleteSuper(u.id), `ลบ Super Admin ${u.email} ถาวร?\nกู้คืนไม่ได้`)}>ลบ</button>
              </div>
            )}</td>
          </tr>
        ))}</tbody>
      </table></div></div>
      {adding && <Modal title="เพิ่ม Super Admin" onClose={() => setAdding(false)}><AddForm onDone={(r) => { setAdding(false); if (r.password) setPw(r); reload({ silent: true }); }} /></Modal>}
      {myPw && <ChangePasswordModal onClose={() => setMyPw(false)} />}
      {pw && (
        <Modal title="รหัสผ่าน" onClose={() => setPw(null)}>
          <div className="stack">
            <p>รหัสผ่านของ <b>{pw.email}</b> — แจ้งผู้ใช้ให้เข้าสู่ระบบแล้วเปลี่ยนรหัสเอง · รหัสนี้แสดงครั้งเดียว</p>
            <div className="row"><input readOnly value={pw.password} aria-label="รหัสผ่าน" style={{ flex: '1 1 200px', fontFamily: 'monospace', fontSize: 18 }} /><button className="btn sec" onClick={() => copyText(pw.password, toast)}>คัดลอก</button></div>
            <button className="btn" onClick={() => setPw(null)}>เสร็จแล้ว</button>
          </div>
        </Modal>
      )}
    </>
  );
}
