// ห้องพักและราคา: 3 แท็บ หมวดหมู่ห้อง · ห้อง (เลขห้อง) · ราคารายวัน + รูปห้อง
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { photoUrl } from '../../api/client.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Area, Loading, ErrorBox } from '../../components/ui.jsx';
import { resizeImage } from '../../utils/images.js';
import { RoomForm, CatTab, RoomsTab, PriceTab, PHOTO_MAX } from './RoomTabs.jsx';
import OtaTab from './OtaTab.jsx';

// จัดการรูปห้อง: อัปโหลด (ย่อเป็น 1600px ก่อนส่ง) · ตั้งรูปปก · เลื่อนลำดับ · ลบ
function PhotoManager({ type, onClose, onChanged }) {
  const toast = useToast(), confirm = useConfirm();
  const inputId = useId();
  const [photos, setPhotos] = useState(type.photos.map((p, i) => ({ ...p, id: p.id || 'seed' + i })));
  const [busy, setBusy] = useState('');
  const room = PHOTO_MAX - photos.length;

  const upload = async (e) => {
    const files = [...(e.target.files || [])].slice(0, room); e.target.value = '';
    if (!files.length) return;
    if (!(await confirm(`อัปโหลด ${files.length} รูปเข้าหมวด ${type.name}?`, { ok: 'อัปโหลด' }))) return;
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
  const move = async (i, d) => { if (!(await confirm(`ย้ายรูปที่ ${i + 1} ${d < 0 ? 'ไปข้างหน้า' : 'ไปข้างหลัง'}?`, { ok: 'ย้าย' }))) return; const n = [...photos]; [n[i], n[i + d]] = [n[i + d], n[i]]; save(n, 'บันทึกลำดับรูปแล้ว'); };
  const cover = async (i) => { if (!(await confirm(`ตั้งรูปที่ ${i + 1} เป็นรูปปก?`, { ok: 'ตั้งเป็นปก' }))) return; const n = [...photos]; n.unshift(n.splice(i, 1)[0]); save(n, 'ตั้งเป็นรูปปกแล้ว'); };
  const del = async (i) => (await confirm('ลบรูปนี้?', { danger: true, ok: 'ลบ' })) && save(photos.filter((_, k) => k !== i), 'ลบรูปแล้ว');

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
  const toast = useToast(), confirm = useConfirm();
  const [f, setF] = useState(type ? { ...type, weekendPrice: type.weekendPrice || '', numbers: '' } : { name: '', price: '', weekendPrice: '', capacity: 2, size: '', desc: '', numbers: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(type ? `บันทึกการแก้ไขหมวด ${type.name}?` : `เพิ่มหมวดห้อง ${f.name}?`, { ok: 'บันทึก' }))) return;
    setBusy(true);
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


const TABS = [['cat', 'หมวดหมู่ห้อง'], ['rooms', 'ห้อง (เลขห้อง)'], ['price', 'ราคารายวัน'], ['ota', 'เชื่อม OTA']];

export default function Rooms() {
  const toast = useToast(), confirm = useConfirm();
  const [sp, setSp] = useSearchParams();
  const tab = TABS.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'cat';
  const { data, error, reload } = useLoad(() => ownerApi.roomTypes(), []);
  const [edit, setEdit] = useState(null); // null | 'new' | type
  const [photosFor, setPhotosFor] = useState(null);
  const [roomForm, setRoomForm] = useState(null); // null | {typeId} | {room}
  const [priceKey, setPriceKey] = useState(0);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const act = async (fn, confirmMsg, o = { danger: true }) => { if (confirmMsg && !(await confirm(confirmMsg, o))) return; try { const r = await fn(); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  const nav = (patch) => setSp({ ...Object.fromEntries(sp), ...patch });

  let body;
  if (!data.length) body = (
    <div className="card empty stack" style={{ justifyItems: 'center' }}>
      <b style={{ color: 'var(--ink)', fontSize: 17 }}>ยังไม่มีหมวดหมู่ห้อง</b>
      <span>เริ่มจากสร้างหมวดหมู่ เช่น “ห้องเตียงเดี่ยว” แล้วเพิ่มห้อง 101, 102 … เข้าไป</span>
      <button className="btn" onClick={() => setEdit('new')}>+ สร้างหมวดหมู่แรก</button>
    </div>
  );
  else if (tab === 'rooms') body = <RoomsTab data={data} act={act} setRoomForm={setRoomForm} onChanged={() => reload({ silent: true })} />;
  else if (tab === 'price') body = <PriceTab key={priceKey} types={data} typeId={sp.get('cat') || ''} month={sp.get('m') || ''} onNav={nav} setEdit={setEdit} />;
  else if (tab === 'ota') body = <OtaTab />;
  else body = <CatTab data={data} act={act} setEdit={setEdit} setPhotosFor={setPhotosFor} setRoomForm={setRoomForm} goPrice={(id) => setSp({ tab: 'price', cat: id })} />;

  return (
    <>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div><h1 className="ph1">ห้องพักและราคา</h1><p className="muted">สร้างหมวดหมู่ → เพิ่มห้องในหมวดหมู่ → กำหนดราคาแต่ละวัน</p></div>
        <div className="row"><button className="btn sec" onClick={() => setEdit('new')}>+ หมวดหมู่</button><button className="btn" disabled={!data.length} onClick={() => setRoomForm({})}>+ เพิ่มห้อง</button></div>
      </div>
      <nav className="tabs">{TABS.map(([k, l]) => <a key={k} href="#" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp({ tab: k }); }}>{l}</a>)}</nav>
      {body}
      {photosFor && <PhotoManager type={photosFor} onClose={() => setPhotosFor(null)} onChanged={() => reload({ silent: true })} />}
      {edit && <TypeForm type={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload({ silent: true }); setPriceKey((k) => k + 1); }} />}
      {roomForm && <RoomForm types={data} room={roomForm.room} typeId={roomForm.typeId} onClose={() => setRoomForm(null)} onSaved={() => { setRoomForm(null); reload({ silent: true }); }} />}
    </>
  );
}
