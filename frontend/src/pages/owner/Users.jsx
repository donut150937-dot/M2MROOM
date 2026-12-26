// ผู้ใช้งาน / Operator (เจ้าของ และผู้จัดการสิทธิ์เต็ม): สร้างพนักงานพร้อมสิทธิ์ · สิทธิ์เต็ม (perms.admin) ให้/ถอนได้เฉพาะเจ้าของ
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Check, Loading, ErrorBox } from '../../components/ui.jsx';

const FULL_WARN = '\nผู้ใช้นี้จะแก้ราคา บัญชีรับเงิน ตั้งค่า และเพิ่มพนักงานได้เหมือนเจ้าของ';
function UserForm({ u, meta, onClose, onSaved }) {
  const toast = useToast(), confirm = useConfirm();
  const [f, setF] = useState(u ? { name: u.name, email: u.email, password: '', perms: { ...u.perms } } : { name: '', email: '', password: '', perms: { ...meta.presets.counter.perms } });
  const [busy, setBusy] = useState(false);
  const full = !!f.perms.admin;
  const groups = [...new Set(meta.perms.map((p) => p[2]))];
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(u ? `บันทึกการแก้ไขผู้ใช้ ${u.name}?${full && !u.perms.admin ? FULL_WARN : ''}` : `เพิ่มผู้ใช้ ${f.name} (${f.email})?${full ? FULL_WARN : ''}`, { ok: 'บันทึก' }))) return;
    setBusy(true);
    try { const r = u ? await ownerApi.updateUser(u.id, f) : await ownerApi.createUser(f); toast(r.message); onSaved(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title={u ? 'แก้ไข ' + u.name : 'เพิ่ม Operator'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="grid"><Field label="ชื่อ" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /><Field label="อีเมล (ใช้เข้าสู่ระบบ)" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
        <Field label={u ? 'รหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)' : 'รหัสผ่าน (อย่างน้อย 8 ตัว)'} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required={!u} minLength={8} autoComplete="new-password" />
        {meta.canFull && <div className={'payset' + (full ? ' on' : '')} style={{ gap: 6 }}>
          <Check label={<b>ผู้จัดการ · ทำได้ทุกอย่างเหมือนเจ้าของ</b>} checked={full} onChange={(e) => setF({ ...f, perms: { ...f.perms, admin: e.target.checked } })} />
          <span className="muted sm">รวมงานที่ติ๊กสิทธิ์รายข้อแล้วยังทำไม่ได้: ห้องพักและราคา · OTA · ส่วนลด · รายการเสริม · เปลี่ยนห้อง / เอาห้องออก · ยกเลิกรายการที่เช็คเอาท์แล้ว · ตั้งค่าระบบจอง · เพิ่มพนักงาน · แพ็กเกจ</span>
          <span className="muted sm">ให้เฉพาะคนที่ไว้ใจ · ผู้จัดการแก้บัญชีเจ้าของหรือผู้จัดการคนอื่นไม่ได้</span>
        </div>}
        {!full && <><div className="row" style={{ gap: 6 }}><span className="lbl">ใช้ชุดสิทธิ์:</span>{Object.entries(meta.presets).map(([k, p]) => <button type="button" key={k} className="chip" onClick={() => setF({ ...f, perms: { ...p.perms } })}>{p.name}</button>)}</div>
        {groups.map((g) => (
          <div key={g} className="stack-sm"><b className="sm">{g}</b>
            {meta.perms.filter((p) => p[2] === g).map(([k, label]) => <Check key={k} label={label} checked={!!f.perms[k]} onChange={(e) => setF({ ...f, perms: { ...f.perms, [k]: e.target.checked } })} />)}
          </div>
        ))}</>}
        <button className="btn" disabled={busy}>บันทึก</button>
      </form>
    </Modal>
  );
}

export default function Users() {
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => ownerApi.users(), []);
  const [edit, setEdit] = useState(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const toggle = async (u) => { if (!(await confirm(u.active ? `ปิดใช้งาน ${u.name}?\nจะเข้าสู่ระบบไม่ได้ทันที` : `เปิดใช้งาน ${u.name}?`, { danger: u.active, ok: u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน' }))) return; try { const r = await ownerApi.updateUser(u.id, { active: !u.active }); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}><h1 className="ph1">ผู้ใช้งาน / Operator</h1><button className="btn" onClick={() => setEdit('new')}>+ เพิ่ม Operator</button></div>
      <div className="card flat"><div className="tblw"><table className="tbl">
        <thead><tr><th>ชื่อ</th><th>อีเมล</th><th>บทบาท</th><th>สิทธิ์</th><th>สถานะ</th><th /></tr></thead>
        <tbody>{data.users.map((u) => (
          <tr key={u.id}>
            <td><b>{u.name}</b></td><td>{u.email}</td>
            <td><span className={'pill ' + (u.role === 'owner' || u.perms.admin ? 'st-active' : 'st-trial')}>{u.role === 'owner' ? 'Admin (เจ้าของ)' : u.perms.admin ? 'ผู้จัดการ (สิทธิ์เต็ม)' : 'Operator'}</span></td>
            <td className="sm muted">{u.role === 'owner' || u.perms.admin ? 'ทุกอย่าง' : `${Object.values(u.perms).filter(Boolean).length} รายการ`}</td>
            <td>{u.active ? <span className="pill py-approved">ใช้งาน</span> : <span className="pill st-off">ปิดใช้งาน</span>}</td>
            <td>{u.role === 'operator' && (data.canFull || !u.perms.admin) && <span className="row" style={{ gap: 6 }}><button className="btn sec sm" onClick={() => setEdit(u)}>แก้ไขสิทธิ์</button><button className="btn ghost sm" onClick={() => toggle(u)}>{u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</button></span>}</td>
          </tr>
        ))}</tbody>
      </table></div></div>
      {edit && <UserForm u={edit === 'new' ? null : edit} meta={data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload({ silent: true }); }} />}
    </>
  );
}
