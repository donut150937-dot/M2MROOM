// เปลี่ยนรหัสผ่านของตัวเอง (ต้องกรอกรหัสเดิม) — ใช้ได้ทุกบทบาท
import { useState } from 'react';
import { authApi } from '../api/endpoints.js';
import { useToast, useConfirm } from '../context/ToastContext.jsx';
import { Modal, Field } from './ui.jsx';

export default function ChangePasswordModal({ onClose }) {
  const toast = useToast(), confirm = useConfirm();
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return toast('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน', true);
    if (!(await confirm('ยืนยันเปลี่ยนรหัสผ่าน?\nครั้งต่อไปต้องเข้าสู่ระบบด้วยรหัสใหม่', { ok: 'เปลี่ยนรหัสผ่าน' }))) return;
    setBusy(true);
    try { toast((await authApi.changePassword(f.current, f.next)).message); onClose(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title="เปลี่ยนรหัสผ่านของฉัน" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="รหัสผ่านเดิม" type="password" value={f.current} onChange={set('current')} required autoComplete="current-password" />
        <Field label="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" type="password" value={f.next} onChange={set('next')} required minLength={8} autoComplete="new-password" />
        <Field label="ยืนยันรหัสผ่านใหม่" type="password" value={f.again} onChange={set('again')} required minLength={8} autoComplete="new-password" />
        <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกรหัสผ่านใหม่'}</button>
      </form>
    </Modal>
  );
}
