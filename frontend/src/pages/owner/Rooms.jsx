// ห้องพักและราคา: หมวดหมู่ห้อง + เลขห้อง + รูปห้อง
import { useId, useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { photoUrl } from '../../api/client.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Field, Area, Loading, ErrorBox } from '../../components/ui.jsx';
import { money, floorTxt } from '../../utils/format.js';
import { resizeImage } from '../../utils/images.js';

const PHOTO_MAX = 5;

// จัดการรูปห้อง: อัปโหลด (ย่อเป็น 1600px ก่อนส่ง) · ตั้งรูปปก · เลื่อนลำดับ · ลบ
function PhotoManager({ type, onClose, onChanged }) {
  const toast = useToast();
  const inputId = useId();
  const [photos, setPhotos] = useState(type.photos.map((p, i) => ({ ...p, id: p.id || 'seed' + i })));
  const [busy, setBusy] = useState('');
  const room = PHOTO_MAX - photos.length;

  const upload = async (e) => {
    const files = [...(e.target.files || [])].slice(0, room); e.target.value = '';
    if (!files.length) return;
    let ok = 0;
    for (const [k, f] of files.entries()) {
      setBusy(`กำลังอัปโหลด ${k + 1}/${files.length}…`);
      try {
        const image = await resizeImage(f, 1600, 0.82);
        const r = await ownerApi.addPhoto(type.id, { image });
        setPhotos((p) => [...p, r.photo]); ok++;
      } catch (x) { toast(x.message, true); }
    }
    setBusy('');
    if (ok) { toast(`เพิ่ม ${ok} รูปแล้ว`); onChanged(); }
  };
  const save = async (next, msg) => {
    setBusy('กำลังบันทึก…');
    try { await ownerApi.setPhotos(type.id, next.map((p) => p.id)); setPhotos(next); toast(msg); onChanged(); } catch (x) { toast(x.message, true); } finally { setBusy(''); }
  };
  const move = (i, d) => { const n = [...photos]; [n[i], n[i + d]] = [n[i + d], n[i]]; save(n, 'บันทึกลำดับรูปแล้ว'); };
  const cover = (i) => { const n = [...photos]; n.unshift(n.splice(i, 1)[0]); save(n, 'ตั้งเป็นรูปปกแล้ว'); };
  const del = (i) => window.confirm('ลบรูปนี้?') && save(photos.filter((_, k) => k !== i), 'ลบรูปแล้ว');

  return (
    <Modal title={'รูปห้อง · ' + type.name} onClose={onClose} wide>
      <p className="muted sm">สูงสุด {PHOTO_MAX} รูป · แนะนำแนวนอน 3:2 (เช่น 1600 × 1067 px) · ระบบย่อรูปให้อัตโนมัติก่อนอัปโหลด · รูปแรกคือรูปปกบนเว็บจอง</p>
      <div className="pgallery">
        {photos.map((p, i) => (
          <div key={p.id} className="pcell">
            {i === 0 && <span className="pill st-active pcover">รูปปก</span>}
            <img src={photoUrl(p)} alt={`รูปที่ ${i + 1}`} />
            <div className="row" style={{ gap: 4, justifyContent: 'center' }}>
              <button className="btn ghost sm" disabled={!!busy || i === 0} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น">←</button>
              {i > 0 && <button className="btn ghost sm" disabled={!!busy} onClick={() => cover(i)}>ตั้งเป็นปก</button>}
              <button className="btn ghost sm" disabled={!!busy || i === photos.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนลง">→</button>
              <button className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={!!busy} onClick={() => del(i)}>ลบ</button>
            </div>
            {p.kb && <span className="pmeta">{p.kb} KB</span>}
          </div>
        ))}
        {room > 0 && (
          <label className="pcell padd" htmlFor={inputId}>
            <b style={{ fontSize: 28 }}>+</b><span>เพิ่มรูป (เหลือ {room})</span>
            <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={upload} disabled={!!busy} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
          </label>
        )}
      </div>
      {busy && <p className="muted sm">{busy}</p>}
    </Modal>
  );
}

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
  const [photosFor, setPhotosFor] = useState(null);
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
                <button className="pthumb" style={{ width: 96, height: 64 }} onClick={() => setPhotosFor(x)} aria-label={`จัดการรูป ${x.name}`}>
                  {x.photos?.[0] ? <img src={photoUrl(x.photos[0])} alt="" /> : 'เพิ่มรูป'}
                  <small>{x.photos?.length || 0}/{PHOTO_MAX}</small>
                </button>
                <div><h3 style={{ fontSize: 19 }}>{x.name} {!x.active && <span className="pill st-off">ปิดขาย</span>}</h3>
                  <span className="muted sm">{money(x.price)} / คืน{x.weekendPrice && ` · ศ.–ส. ${money(x.weekendPrice)}`} · {x.capacity} ท่าน · {x.size} ตร.ม. · {x.rooms.filter((z) => z.active).length} ห้อง</span></div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sec sm" onClick={() => setPhotosFor(x)}>รูปห้อง ({x.photos?.length || 0}/{PHOTO_MAX})</button>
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
      <p className="muted sm" style={{ marginTop: 16 }}>ราคาพิเศษรายวัน จะเพิ่มในเฟสถัดไป</p>
      {photosFor && <PhotoManager type={photosFor} onClose={() => setPhotosFor(null)} onChanged={() => reload({ silent: true })} />}
      {edit && <TypeForm type={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload({ silent: true }); }} />}
    </>
  );
}
