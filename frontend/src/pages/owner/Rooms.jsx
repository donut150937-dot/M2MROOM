// ห้องพักและราคา: หมวดหมู่ห้อง + เลขห้อง (เฟส 2: ราคารายวัน, อัปโหลดรูป)
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Field, Area, Loading, ErrorBox } from '../../components/ui.jsx';
import { money, floorTxt } from '../../utils/format.js';

function TypeForm({ type, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(type ? { ...type, weekendPrice: type.weekendPrice || '', numbers: '' } : { name: '', price: '', weekendPrice: '', capacity: 2, size: '', desc: '', numbers: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const r = type ? await ownerApi.updateRoomType(type.id, f) : await ownerApi.createRoomType(f); toast(r.message); onSaved(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title={type ? 'แก้ไขหมวดหมู่ ' + type.name : 'เพิ่มหมวดหมู่ห้อง'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="ชื่อหมวดหมู่ (เช่น ห้องดีลักซ์)" value={f.name} onChange={set('name')} required />
        <div className="grid">
          <Field label="ราคาปกติ / คืน (บาท)" type="number" min={1} value={f.price} onChange={set('price')} required />
          <Field label="ราคาคืนศุกร์–เสาร์ (ไม่บังคับ)" type="number" min={1} value={f.weekendPrice} onChange={set('weekendPrice')} />
          <Field label="พักได้ (ท่าน/ห้อง)" type="number" min={1} value={f.capacity} onChange={set('capacity')} required />
          <Field label="ขนาด (ตร.ม.)" type="number" min={0} value={f.size} onChange={set('size')} />
        </div>
        <Area label="รายละเอียด" value={f.desc} onChange={set('desc')} placeholder="เช่น เตียงคิงไซส์ · วิวสวน · อาหารเช้า" />
        <Field label={type ? 'เพิ่มเลขห้อง (ไม่บังคับ)' : 'เลขห้อง'} value={f.numbers} onChange={set('numbers')} placeholder="เช่น 101-105, 201, V1" />
        <span className="muted sm">ใส่ช่วงได้ เช่น 101-105 · คั่นหลายห้องด้วย , หรือเว้นวรรค</span>
        <button className="btn" disabled={busy}>บันทึก</button>
      </form>
    </Modal>
  );
}

export default function Rooms() {
  const toast = useToast();
  const { data, error, reload } = useLoad(() => ownerApi.roomTypes(), []);
  const [edit, setEdit] = useState(null); // null | 'new' | type
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const act = async (fn, confirmMsg) => { if (confirmMsg && !window.confirm(confirmMsg)) return; try { const r = await fn(); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };

  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}><h1 className="ph1">ห้องพักและราคา</h1><button className="btn" onClick={() => setEdit('new')}>+ เพิ่มหมวดหมู่ห้อง</button></div>
      <div className="stack">
        {!data.length && <div className="card empty">ยังไม่มีห้องพัก เริ่มจากเพิ่มหมวดหมู่ห้องและเลขห้อง</div>}
        {data.map((x) => (
          <div key={x.id} className="card stack-sm" style={x.active ? undefined : { opacity: 0.7 }}>
            <div className="row between">
              <div className="row" style={{ gap: 14 }}>
                {x.photos?.[0] && <img src={x.photos[0].url} alt="" style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
                <div><h3 style={{ fontSize: 19 }}>{x.name} {!x.active && <span className="pill st-off">ปิดขาย</span>}</h3>
                  <span className="muted sm">{money(x.price)} / คืน{x.weekendPrice && ` · ศ.–ส. ${money(x.weekendPrice)}`} · {x.capacity} ท่าน · {x.size} ตร.ม. · {x.rooms.filter((z) => z.active).length} ห้อง</span></div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sec sm" onClick={() => setEdit(x)}>แก้ไข / เพิ่มห้อง</button>
                <button className="btn ghost sm" onClick={() => act(() => ownerApi.toggleRoomType(x.id))}>{x.active ? 'ปิดขาย' : 'เปิดขาย'}</button>
                <button className="btn ghost sm" style={{ color: 'var(--danger)' }} onClick={() => act(() => ownerApi.deleteRoomType(x.id), `ลบหมวด ${x.name} และเลขห้องทั้งหมด?`)}>ลบ</button>
              </div>
            </div>
            {x.desc && <p className="muted sm">{x.desc}</p>}
            <div className="rchips">
              {x.rooms.map((z) => (
                <span key={z.id} className={'rchip' + (z.active ? '' : ' off')} style={{ cursor: 'default' }} title={z.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}>
                  <b>{z.number}</b>{z.floor && <small>{floorTxt(z.floor)}</small>}
                  <span className="row" style={{ gap: 2 }}>
                    <button className="btn ghost sm" style={{ minHeight: 22, padding: '0 4px', fontSize: 11 }} onClick={() => act(() => ownerApi.updateRoom(z.id, { active: !z.active }))}>{z.active ? 'ปิด' : 'เปิด'}</button>
                    <button className="btn ghost sm" style={{ minHeight: 22, padding: '0 4px', fontSize: 11, color: 'var(--danger)' }} onClick={() => act(() => ownerApi.deleteRoom(z.id), `ลบห้อง ${z.number}?`)}>ลบ</button>
                  </span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="muted sm" style={{ marginTop: 16 }}>ราคาพิเศษรายวันและการอัปโหลดรูปห้อง จะเพิ่มในเฟสถัดไป</p>
      {edit && <TypeForm type={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload({ silent: true }); }} />}
    </>
  );
}
