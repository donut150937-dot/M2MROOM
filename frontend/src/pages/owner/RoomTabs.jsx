// แท็บของหน้า "ห้องพักและราคา": หมวดหมู่ห้อง · ห้อง (เลขห้อง) · ราคารายวัน + ฟอร์มเพิ่ม/แก้ไขห้อง
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { photoUrl } from '../../api/client.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Select, Loading, ErrorBox, Radios } from '../../components/ui.jsx';
import RoomCloseModal from './RoomCloseModal.jsx';
import { money, floorTxt, th, thShort, thMonth, monthShift, addDays, parse, todayIso, WD } from '../../utils/format.js';

export const PHOTO_MAX = 5;

// เพิ่มห้องเข้าหมวดหมู่ หรือแก้ไขห้องเดียว (เลขห้อง ชั้น หมายเหตุ) · ย้ายหมวดใช้ MoveRoomModal
export function RoomForm({ types, room, typeId, onClose, onSaved }) {
  const toast = useToast(), confirm = useConfirm();
  const [f, setF] = useState(room ? { number: room.number, floor: room.floor || '', note: room.note || '' } : { numbers: '', typeId: typeId || types[0]?.id });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(room ? `บันทึกการแก้ไขห้อง ${room.number}?` : `เพิ่มห้อง ${f.numbers} เข้าหมวด ${types.find((x) => x.id === f.typeId)?.name || ''}?`, { ok: 'บันทึก' }))) return;
    setBusy(true);
    try { const r = room ? await ownerApi.updateRoom(room.id, f) : await ownerApi.addRooms(f.typeId, f.numbers); toast(r.message); onSaved(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title={room ? 'แก้ไขห้อง ' + room.number : 'เพิ่มห้อง'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {room
          ? <span className="muted sm">หมวด: <b>{types.find((x) => x.id === room.typeId)?.name}</b> · ย้ายหมวดใช้ปุ่ม “ย้ายหมวด” ที่การ์ดห้อง</span>
          : <Select label="หมวดหมู่ห้อง" value={f.typeId} onChange={set('typeId')} options={types.map((x) => [x.id, x.name])} />}
        {room ? <>
          <div className="grid"><Field label="เลขห้อง" value={f.number} onChange={set('number')} required maxLength={20} /><Field label="ชั้น / อาคาร" value={f.floor} onChange={set('floor')} placeholder="เช่น 2 หรือ ตึก A" /></div>
          <Field label="หมายเหตุ (เห็นเฉพาะหลังบ้าน)" value={f.note} onChange={set('note')} placeholder="เช่น ใกล้ลิฟต์ · วิวสระ" />
        </> : <>
          <Field label="เลขห้อง" value={f.numbers} onChange={set('numbers')} required placeholder="เช่น 101-105, 201, V1" />
          <span className="muted sm">ใส่ช่วงได้ เช่น 101-105 · คั่นหลายห้องด้วย , หรือเว้นวรรค · ชั้นคำนวณจากเลขห้องอัตโนมัติ</span>
        </>}
        <button className="btn" disabled={busy}>บันทึก</button>
      </form>
    </Modal>
  );
}

// ย้ายห้องไปหมวดอื่น: ดูตัวอย่างผลกับการจองที่มีอยู่ก่อนยืนยัน
const BKS = { pending_payment: 'รอชำระ', paid_review: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว', checked_in: 'เช็คอินอยู่' };
export function MoveRoomModal({ room, types, onClose, onSaved }) {
  const toast = useToast(), confirm = useConfirm();
  const others = types.filter((x) => x.id !== room.typeId);
  const [typeId, setTypeId] = useState(others[0]?.id || '');
  const [mode, setMode] = useState('shift');
  const [pv, setPv] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!typeId) return;
    let off = false; setPv(null); setErr('');
    ownerApi.moveRoom(room.id, { typeId, mode, preview: true }).then((r) => !off && setPv(r)).catch((x) => !off && setErr(x.message));
    return () => { off = true; };
  }, [typeId, mode, room.id]);
  const save = async () => {
    if (!(await confirm(`ย้ายห้อง ${room.number} ไปหมวด ${types.find((x) => x.id === typeId)?.name || ''}?`, { ok: 'ย้ายห้อง' }))) return;
    setBusy(true);
    try { const r = await ownerApi.moveRoom(room.id, { typeId, mode }); toast(r.message); onSaved(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const bks = pv?.bookings || [];
  return (
    <Modal title={'ย้ายห้อง ' + room.number + ' ไปหมวดอื่น'} onClose={onClose}>
      <div className="stack">
        {!others.length ? <p className="muted">ยังไม่มีหมวดอื่น · สร้างหมวดหมู่ใหม่ก่อน</p> : <>
          <span className="muted sm">ตอนนี้อยู่หมวด <b>{types.find((x) => x.id === room.typeId)?.name}</b> · ห้องจะใช้ราคาและรูปของหมวดใหม่ทันที</span>
          <Select label="ย้ายไปหมวด" value={typeId} onChange={(e) => setTypeId(e.target.value)} options={others.map((x) => [x.id, x.name + ' · ' + money(x.price) + '/คืน · ' + x.capacity + ' ท่าน'])} />
          {err && <ErrorBox error={{ message: err }} />}
          {!pv && !err && <Loading />}
          {pv && !bks.length && <p className="muted sm">ห้องนี้ไม่มีการจองที่ยังไม่จบ ย้ายได้เลย</p>}
          {pv && bks.length > 0 && <>
            <div className="stack-sm">
              <b>ห้องนี้มีการจองที่ยังไม่จบ {bks.length} รายการ</b>
              <Radios name="mvmode" value={mode} onChange={setMode} options={[
                ['shift', 'ย้ายแขกไปห้องว่างอื่นในหมวดเดิม (แขกได้ห้องตามที่จอง) · ถ้าไม่มีห้องว่างจะพักห้องเดิม'],
                ['keep', 'ให้แขกพักห้อง ' + room.number + ' เหมือนเดิม · การจองเปลี่ยนเป็นหมวดใหม่ ราคาเดิม'],
              ]} />
            </div>
            <div className="card flat tblw"><table className="tbl">
              <thead><tr><th>การจอง</th><th>เข้าพัก</th><th>ผลหลังย้าย</th></tr></thead>
              <tbody>{bks.map((b) => (
                <tr key={b.id}>
                  <td><b>{b.name}</b><div className="muted sm">{b.code} · {BKS[b.status] || b.status}</div></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{thShort(b.checkin)} – {thShort(b.checkout)}</td>
                  <td>{b.action === 'shift'
                    ? <>ย้ายไป <b>ห้อง {b.toRoom}</b> <span className="muted sm">(หมวด{pv.from}เหมือนเดิม)</span></>
                    : <>พักห้อง {room.number} เดิม · เป็นหมวด <b>{pv.to}</b> ราคาเดิม{b.why && <div className="muted sm">{b.why}</div>}{b.overCap && <div className="sm" style={{ color: 'var(--danger)' }}>หมวดใหม่รับได้น้อยกว่าจำนวนแขก ({b.guests} ท่าน)</div>}</>}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <span className="muted sm">ทุกการจองที่ถูกเปลี่ยนจะบันทึกไว้ในประวัติการจอง · ยอดเงินของแขกไม่เปลี่ยน</span>
          </>}
          <button className="btn" disabled={busy || !pv} onClick={save}>ย้ายห้อง {room.number} ไปหมวด {pv?.to || '…'}</button>
        </>}
      </div>
    </Modal>
  );
}

// แท็บหมวดหมู่ห้อง (ตาราง)
export function CatTab({ data, act, setEdit, setPhotosFor, setRoomForm, goPrice }) {
  return (
    <>
      <div className="card flat tblw"><table className="tbl" style={{ minWidth: 900 }}>
        <thead><tr><th>รูป</th><th>หมวดหมู่</th><th>ห้องในหมวดหมู่</th><th>ผู้เข้าพัก</th><th>ราคาปกติ</th><th>ราคา ศ.–ส.</th><th>เปิดขาย</th><th></th></tr></thead>
        <tbody>{data.map((x) => (
          <tr key={x.id}>
            <td><button className="pthumb" onClick={() => setPhotosFor(x)} aria-label={`จัดการรูป ${x.name}`}>{x.photos?.[0] ? <img src={photoUrl(x.photos[0])} alt="" /> : <span>+ รูป</span>}<small>{x.photos?.length || 0}/{PHOTO_MAX}</small></button></td>
            <td><b>{x.name}</b><div className="muted sm">{[x.size ? x.size + ' ตร.ม.' : '', x.desc].filter(Boolean).join(' · ')}</div></td>
            <td style={{ maxWidth: 280 }}>
              {x.rooms.length
                ? <div className="chips" style={{ gap: 4 }}>{x.rooms.map((n) => <span key={n.id} className={'pill ' + (n.active ? 'cl-free' : 'bk-checked_out')} title={n.active ? '' : 'ปิดใช้งาน'}>{n.number}</span>)}</div>
                : <span className="muted sm">ยังไม่มีห้อง</span>}
              <button className="btn ghost sm" style={{ padding: 0, marginTop: 4 }} onClick={() => setRoomForm({ typeId: x.id })}>+ เพิ่มห้องในหมวดนี้</button>
            </td>
            <td style={{ whiteSpace: 'nowrap' }}>{x.capacity} ท่าน</td>
            <td style={{ whiteSpace: 'nowrap' }}>{money(x.price)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{x.weekendPrice ? money(x.weekendPrice) : <span className="muted">เท่าราคาปกติ</span>}</td>
            <td><button className="switch" role="switch" aria-checked={x.active} aria-label={`เปิดขาย ${x.name}`} onClick={() => act(() => ownerApi.toggleRoomType(x.id), x.active ? `ปิดขายหมวด ${x.name}?\nลูกค้าจะไม่เห็นหมวดนี้บนเว็บจอง` : `เปิดขายหมวด ${x.name}?`, { danger: x.active, ok: x.active ? 'ปิดขาย' : 'เปิดขาย' })} /></td>
            <td><div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <button className="btn sec sm" onClick={() => goPrice(x.id)}>ราคารายวัน</button>
              <button className="btn sec sm" onClick={() => setEdit(x)}>แก้ไข</button>
              <button className="btn danger sm" onClick={() => act(() => ownerApi.deleteRoomType(x.id), `ลบหมวด ${x.name} และเลขห้องทั้งหมด?`)}>ลบ</button>
            </div></td>
          </tr>
        ))}</tbody>
      </table></div>
      <p className="muted" style={{ marginTop: 12 }}>ปิดขายบางวัน (เช่น ซ่อมบำรุง) ได้ที่ <Link to="/app/calendar">ปฏิทินห้อง</Link> · ปิดใช้งานเฉพาะห้องได้ที่แท็บ “ห้อง (เลขห้อง)”</p>
    </>
  );
}

// แท็บห้อง (เลขห้อง): การ์ดแต่ละห้อง + สถานะวันนี้
export function RoomsTab({ data, act, setRoomForm, onChanged }) {
  const [closeFor, setCloseFor] = useState(null), [moveFor, setMoveFor] = useState(null);
  return (
    <div className="stack">{closeFor && <RoomCloseModal room={closeFor} onClose={() => setCloseFor(null)} onChanged={onChanged} />}
      {moveFor && <MoveRoomModal room={moveFor} types={data} onClose={() => setMoveFor(null)} onSaved={() => { setMoveFor(null); onChanged(); }} />}{data.map((x) => (
      <section key={x.id} className="card stack-sm">
        <div className="row between">
          <div><h3>{x.name}</h3><span className="muted sm">{x.rooms.filter((n) => n.active).length} ห้องเปิดใช้งาน · {money(x.price)}/คืน</span></div>
          <button className="btn sec sm" onClick={() => setRoomForm({ typeId: x.id })}>+ เพิ่มห้องในหมวดนี้</button>
        </div>
        {x.rooms.length ? (
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(205px,1fr))', gap: 10 }}>
            {x.rooms.map((n) => {
              const g = n.guest, ls = n.lease, cl = n.closed || [], t0 = todayIso(), closedToday = cl[0]?.date === t0;
              const pill = !n.active ? <span className="pill bk-checked_out">ปิดใช้งาน</span>
                : closedToday && !g ? <span className="pill cl-off">ปิดวันนี้</span>
                : g ? <span className={'pill ' + (g.status === 'checked_in' ? 'bk-checked_in' : 'bk-confirmed')}>{g.status === 'checked_in' ? 'มีแขก' : 'จองแล้ว'}</span>
                  : ls && ls.start <= t0 ? <span className="pill st-trial">รายเดือน</span> : <span className="pill cl-free">ว่าง</span>;
              return (
                <div key={n.id} className={'roomcard' + (n.active ? '' : ' off')}>
                  <div className="row between"><b style={{ fontSize: 20 }}>{n.number}</b>{pill}</div>
                  <span className="muted sm">{n.floor ? floorTxt(n.floor) : ' '}{g ? ' · ' + g.name : ''}</span>
                  {ls && <span className="sm" style={{ color: '#173F6E' }}>รายเดือน: {ls.name}{ls.start > t0 ? ` · เริ่ม ${thShort(ls.start)}` : ''}{ls.out ? ` · ย้ายออก ${thShort(ls.out)}` : ''}</span>}
                  {n.note && <span className="sm">{n.note}</span>}
                  {cl.length > 0 && <span className="sm rclose" title={cl.map((c) => thShort(c.date) + (c.note ? ' ' + c.note : '')).join(', ')}>ปิด {cl.length} วัน: {cl.slice(0, 3).map((c) => thShort(c.date)).join(', ')}{cl.length > 3 ? ' …' : ''}{cl[0].note ? ` (${cl[0].note})` : ''}</span>}
                  <div className="row" style={{ gap: 2 }}>
                    <button className="btn sec sm" style={{ padding: '0 10px' }} onClick={() => setRoomForm({ room: n })}>แก้ไข</button>
                    {data.length > 1 && <button className="btn ghost sm" style={{ padding: '0 8px' }} onClick={() => setMoveFor({ ...n, typeId: x.id })} title="ย้ายห้องนี้ไปหมวดอื่น">ย้ายหมวด</button>}
                    {n.active && <button className="btn ghost sm" style={{ padding: '0 8px' }} onClick={() => setCloseFor(n)} title="ปิดห้องนี้เฉพาะวันที่เลือก">ปิดบางวัน</button>}
                    <button className="btn ghost sm" style={{ padding: '0 8px' }} onClick={() => act(() => ownerApi.updateRoom(n.id, { active: !n.active }), n.active ? `ปิดใช้งานห้อง ${n.number} ถาวร (ทุกวัน)?\nถ้าต้องการปิดแค่บางวัน ให้กด "ปิดบางวัน"` : null)} title={n.active ? 'ปิดใช้งานห้องนี้ทุกวัน' : ''}>{n.active ? 'ปิดใช้' : 'เปิดใช้'}</button>
                    <button className="btn ghost sm" style={{ color: 'var(--danger)', padding: '0 8px' }} onClick={() => act(() => ownerApi.deleteRoom(n.id), `ลบห้อง ${n.number}?`)} aria-label={'ลบห้อง ' + n.number}>ลบ</button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : <p className="muted">ยังไม่มีห้องในหมวดหมู่นี้</p>}
      </section>
    ))}</div>
  );
}

// แท็บราคารายวัน: ปฏิทินรายเดือน เลือกหลายวันแล้วตั้งราคา / ตั้งเป็นช่วงวันที่
export function PriceTab({ typeId, month, onNav, setEdit, types }) {
  const toast = useToast(), confirm = useConfirm();
  const t0 = todayIso();
  const { data, error, reload } = useLoad(() => ownerApi.prices(typeId, month), [typeId, month]);
  const [sel, setSel] = useState([]);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [rg, setRg] = useState({ from: t0, to: addDays(t0, 6), price: '', w: [true, true, true, true, true, true, true] });
  useEffect(() => { setSel([]); }, [typeId, month]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.type) return <Loading />;
  const x = data.type, m = data.month, lead = parse(m + '-01').getDay();
  const toggle = (d) => setSel((s) => (s.includes(d) ? s.filter((y) => y !== d) : [...s, d]));
  const pick = (mode) => setSel(mode === 'clear' ? [] : data.days.filter((z) => z.date >= data.today && (mode === 'all' || z.weekend)).map((z) => z.date));
  const apply = async (dates, p, after) => {
    if (!(await confirm(`${p == null || p === '' ? 'คืนราคาปกติ' : `ตั้งราคา ${money(+p)}`} ${x.name} ${dates.length} วัน?`, { ok: 'บันทึกราคา' }))) return;
    setBusy(true);
    try { const r = await ownerApi.setPrices(x.id, dates, p); toast(r.message); after?.(); reload({ silent: true }); } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  };
  const rangeDates = () => {
    const out = [];
    if (!rg.from || !rg.to || rg.to < rg.from) return out;
    for (let d = rg.from; d <= rg.to && out.length <= 400; d = addDays(d, 1)) if (rg.w[parse(d).getDay()]) out.push(d);
    return out;
  };
  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="chips">{data.types.map((y) => <a key={y.id} href="#" className={'chip' + (y.id === x.id ? ' on' : '')} onClick={(e) => { e.preventDefault(); onNav({ cat: y.id }); }}>{y.name}</a>)}</div>
        <span className="muted sm">ราคาปกติ <b>{money(x.price)}</b>{x.weekendPrice ? <> · ศ.–ส. <b>{money(x.weekendPrice)}</b></> : null} · <button className="btn ghost sm" style={{ padding: '0 4px', minHeight: 24 }} onClick={() => setEdit(types.find((y) => y.id === x.id))}>แก้ราคาปกติ</button></span>
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div className="card" style={{ flex: '999 1 520px', minWidth: 0 }}>
          <div className="row between" style={{ marginBottom: 12 }}>
            <button className="btn sec sm" onClick={() => onNav({ m: monthShift(m, -1) })} aria-label="เดือนก่อน">←</button>
            <b style={{ fontSize: 18 }}>{thMonth(m)}</b>
            <button className="btn sec sm" onClick={() => onNav({ m: monthShift(m, 1) })} aria-label="เดือนถัดไป">→</button>
          </div>
          <div className="pgrid">
            {WD.map((w, i) => <div key={w} className={'pwd' + (i === 5 || i === 6 ? ' wkh' : '')}>{w}</div>)}
            {[...Array(lead)].map((_, i) => <div key={'e' + i} />)}
            {data.days.map((z) => {
              const on = sel.includes(z.date);
              return (
                <button key={z.date} type="button" className={'pday' + (on ? ' on' : '') + (z.special ? ' spc' : '') + (z.weekend ? ' wk' : '')} disabled={z.date < data.today} onClick={() => toggle(z.date)} aria-pressed={on} aria-label={`${th(z.date)} ราคา ${z.price} บาท`}>
                  <span className="dn">{+z.date.slice(8)}</span><span className="pr">{z.price.toLocaleString()}</span>{z.special && <span className="tag">พิเศษ</span>}
                </button>
              );
            })}
          </div>
          <div className="row" style={{ marginTop: 12, fontSize: 13, gap: 14 }}>
            <span><span className="lg" style={{ background: '#fff', border: '1px solid var(--line)' }} />ราคาปกติ</span>
            <span><span className="lg" style={{ background: '#EEF5F3' }} />คืนวันศุกร์–เสาร์</span>
            <span><span className="lg" style={{ background: '#FDF1DA', border: '1px solid #E0A940' }} />ราคาพิเศษ</span>
            <span><span className="lg" style={{ background: 'var(--ink)' }} />เลือกอยู่</span>
          </div>
        </div>
        <div className="stack" style={{ flex: '1 1 320px', minWidth: 0, maxWidth: '100%' }}>
          <form className="card stack-sm" onSubmit={(e) => { e.preventDefault(); apply(sel, price, () => { setSel([]); setPrice(''); }); }}>
            <h3>ตั้งราคาวันที่เลือก</h3><p className="muted sm">คลิกวันในปฏิทินเพื่อเลือก (เลือกได้หลายวัน) · ตั้งต่ำกว่าราคาปกติ = เว็บจองแสดงราคาปกติขีดฆ่าและบอกลูกค้าว่าลดกี่ %</p>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn sec sm" onClick={() => pick('weekend')}>เลือก ศ.–ส. ทั้งเดือน</button>
              <button type="button" className="btn sec sm" onClick={() => pick('all')}>ทั้งเดือน</button>
              <button type="button" className="btn ghost sm" onClick={() => pick('clear')}>ล้าง</button>
            </div>
            <b>{sel.length ? `เลือกอยู่ ${sel.length} วัน` : 'ยังไม่ได้เลือกวัน'}</b>
            {sel.length > 0 && <span className="muted sm">{[...sel].sort().map(thShort).join(', ')}</span>}
            <Field label="ราคาต่อคืน (บาท)" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="เช่น 1500" />
            <div className="row">
              <button className="btn" disabled={busy || !sel.length || !(+price > 0)}>ตั้งราคา</button>
              <button type="button" className="btn sec" disabled={busy || !sel.length} onClick={() => apply(sel, null, () => setSel([]))}>กลับเป็นราคาปกติ</button>
            </div>
          </form>
          <form className="card stack-sm" onSubmit={(e) => { e.preventDefault(); const ds = rangeDates(); if (!ds.length) { toast('ช่วงวันที่ไม่ถูกต้อง', true); return; } apply(ds, rg.price, () => setRg({ ...rg, price: '' })); }}>
            <h3>ตั้งราคาเป็นช่วงวันที่</h3><p className="muted sm">เช่น ช่วงเทศกาล ไฮซีซั่น</p>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}>
              <Field label="ตั้งแต่" type="date" value={rg.from} min={t0} onChange={(e) => setRg({ ...rg, from: e.target.value })} required />
              <Field label="ถึง" type="date" value={rg.to} min={rg.from} onChange={(e) => setRg({ ...rg, to: e.target.value })} required />
            </div>
            <div className="fld"><span className="lbl">เฉพาะวัน</span>
              <div className="row" style={{ gap: 8 }}>{WD.map((w, i) => <label key={w} className="check" style={{ fontSize: 13 }}><input type="checkbox" checked={rg.w[i]} onChange={(e) => setRg({ ...rg, w: rg.w.map((v, k) => (k === i ? e.target.checked : v)) })} />{w}</label>)}</div>
            </div>
            <Field label="ราคาต่อคืน (บาท)" type="number" min={1} value={rg.price} onChange={(e) => setRg({ ...rg, price: e.target.value })} required />
            <div className="row">
              <button className="btn" disabled={busy}>ใช้ราคากับช่วงนี้</button>
              <button type="button" className="btn sec" disabled={busy} onClick={() => { const ds = rangeDates(); if (ds.length) apply(ds, null); }}>คืนราคาปกติทั้งช่วง</button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
