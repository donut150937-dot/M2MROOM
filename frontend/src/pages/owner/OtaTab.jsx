// แท็บเชื่อมปฏิทิน OTA (iCal): แต่ละห้องมีลิงก์ของเราให้นำไปวางใน OTA และช่องวางลิงก์ของ OTA
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Loading, ErrorBox, copyText } from '../../components/ui.jsx';
import { hhmm, iso, thShort, todayIso } from '../../utils/format.js';

export const when = (v) => { if (!v) return ''; const d = iso(new Date(v)); return (d === todayIso() ? 'วันนี้ ' : thShort(d) + ' ') + hhmm(v) + ' น.'; };

// เมนูใน OTA ที่ใช้วาง/คัดลอกลิงก์
const HOW = {
  Agoda: 'ใน Agoda YCS ไปที่ Calendar → Calendar connections → Connect calendars · ใช้ได้เฉพาะประเภทห้องที่มี 1 ห้อง',
  Airbnb: 'ใน Airbnb เปิดปฏิทินของประกาศ → Availability → Connect to another website · วันที่คุณปิดเองใน Airbnb จะไม่ถูกนำเข้า ให้ปิดห้องในระบบนี้แทน',
  'Booking.com': 'ใน Extranet ไปที่ Rates & Availability → Sync calendars · ใช้ได้เฉพาะประเภทห้องที่มี 1 ห้อง',
};

function LinkModal({ room, link: first, channels, onClose, onChanged }) {
  const toast = useToast(), confirm = useConfirm();
  const [link, setLink] = useState(first);
  const [url, setUrl] = useState(first?.url || '');
  const [busy, setBusy] = useState(false);
  const free = channels.filter((c) => !room.links.some((l) => l.channel === c));
  const run = async (fn, after) => { setBusy(true); try { const r = await fn(); toast(r.message); after(r); onChanged(); } catch (x) { toast(x.message, true); } finally { setBusy(false); } };

  if (!link) {
    return (
      <Modal title={`เชื่อม OTA · ห้อง ${room.number}`} onClose={onClose}>
        <div className="stack">
          <span className="lbl">ห้องนี้ลงขายที่ไหน</span>
          <div className="chips">{free.map((c) => <button type="button" key={c} className="chip" disabled={busy} onClick={() => run(() => ownerApi.addOta(room.id, c), (r) => setLink(r.link))}>{c}</button>)}</div>
          <p className="muted sm">ใน OTA ต้องลงขายห้องนี้เป็น 1 ประเภท มี 1 ห้อง เช่น “{room.typeName} – ห้อง {room.number}”</p>
        </div>
      </Modal>
    );
  }
  const save = (e) => { e.preventDefault(); run(() => ownerApi.setOta(link.id, url), (r) => { setLink(r.link); setUrl(r.link.url); }); };
  const del = async () => {
    if (!(await confirm(`ยกเลิกการเชื่อม ${link.channel} ของห้อง ${room.number}?\nวันที่ขายผ่าน ${link.channel} จะกลับมาว่างบนเว็บเรา ยกเว้นที่บันทึกเป็นการจองแล้ว`, { danger: true, ok: 'ยกเลิกการเชื่อม' }))) return;
    run(() => ownerApi.deleteOta(link.id), onClose);
  };
  return (
    <Modal title={`${link.channel} · ห้อง ${room.number}`} onClose={onClose}>
      <div className="stack">
        {HOW[link.channel] && <p className="muted sm">{HOW[link.channel]}</p>}
        <div className="box stack-sm">
          <b>1. นำลิงก์นี้ไปวางใน {link.channel}</b>
          <span className="muted sm">วันที่ห้อง {room.number} ไม่ว่าง จะถูกปิดใน {link.channel} · ลิงก์ไม่มีข้อมูลแขก</span>
          <div className="row"><input readOnly value={link.exportUrl} aria-label={`ลิงก์สำหรับวางใน ${link.channel}`} style={{ flex: '1 1 200px' }} onFocus={(e) => e.target.select()} /><button type="button" className="btn sec" onClick={() => copyText(link.exportUrl, toast)}>คัดลอก</button></div>
          <span className="sm">{link.sentAt ? `✓ ${link.channel} มาดึงล่าสุด ${when(link.sentAt)}` : <span className="muted">{link.channel} ยังไม่เคยมาดึงลิงก์นี้</span>}</span>
        </div>
        <form className="box stack-sm" onSubmit={save}>
          <b>2. วางลิงก์ที่คัดลอกจาก {link.channel}</b>
          <span className="muted sm">วันที่ขายผ่าน {link.channel} จะถูกปิดบนเว็บเรา</span>
          <Field label={`ลิงก์ปฏิทินของ ${link.channel}`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" autoComplete="off" spellCheck={false} />
          {link.error ? <span className="sm" style={{ color: 'var(--danger)' }}>{link.error}</span> : link.okAt && <span className="sm">✓ รับข้อมูลล่าสุด {when(link.okAt)} · {link.count} รายการ</span>}
          <button className="btn" disabled={busy || url.trim() === link.url}>{busy ? 'กำลังตรวจสอบ…' : link.url && !url.trim() ? 'หยุดรับปฏิทิน' : 'ตรวจสอบและบันทึก'}</button>
        </form>
        <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)', justifySelf: 'start' }} disabled={busy} onClick={del}>ยกเลิกการเชื่อม {link.channel}</button>
      </div>
    </Modal>
  );
}

function State({ l }) {
  if (!l.url) return <span className="sm" style={{ color: '#A35A00' }}>ยังไม่ได้วางลิงก์ของ {l.channel}</span>;
  if (l.error) return <span className="sm" style={{ color: 'var(--danger)' }}>{l.error}</span>;
  if (!l.sentAt) return <span className="sm" style={{ color: '#A35A00' }}>รับแล้ว · {l.channel} ยังไม่เคยดึงลิงก์ของเรา</span>;
  return <span className="muted sm">รับ {when(l.okAt)} · ส่ง {when(l.sentAt)}</span>;
}

export default function OtaTab() {
  const { data, error, reload } = useLoad(() => ownerApi.ota(), []);
  const [open, setOpen] = useState(null); // {room, link?}
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const types = [...new Set(data.rooms.map((r) => r.typeName))];
  return (
    <div className="stack">
      <div className="card stack-sm">
        <h3>เชื่อมปฏิทินกับ Agoda, Airbnb, Booking.com</h3>
        <p className="muted sm">เชื่อมทีละห้อง ซิงค์เฉพาะวันที่ว่าง/ไม่ว่าง · ราคาและข้อมูลแขกดูในแอป OTA · ห้องที่เชื่อมไว้จะแสดงท้ายรายการบนเว็บจอง เพื่อขายห้องอื่นก่อน</p>
        <p className="sm"><b>OTA อัปเดตเป็นรอบ อาจช้าเป็นชั่วโมง</b> หลังรับจองห้องที่ลง OTA สำหรับคืนนี้หรือพรุ่งนี้ ควรปิดวันใน OTA เองด้วย</p>
      </div>
      {types.map((ty) => (
        <section key={ty} className="card stack-sm"><h3>{ty}</h3>
          {data.rooms.filter((r) => r.typeName === ty).map((r) => (
            <div key={r.id} className="otar">
              <b>{r.number}{!r.active && <span className="muted sm" style={{ fontWeight: 400 }}> (ปิดใช้งาน)</span>}</b>
              <div className="stack-sm">
                {r.links.map((l) => <button type="button" key={l.id} className="otal" onClick={() => setOpen({ room: r, link: l })}><b>{l.channel}</b><State l={l} /></button>)}
                {r.links.length < data.channels.length && <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} onClick={() => setOpen({ room: r })}>+ เชื่อม OTA</button>}
              </div>
            </div>
          ))}
        </section>
      ))}
      {open && <LinkModal room={open.room} link={open.link} channels={data.channels} onClose={() => setOpen(null)} onChanged={() => reload({ silent: true })} />}
    </div>
  );
}
