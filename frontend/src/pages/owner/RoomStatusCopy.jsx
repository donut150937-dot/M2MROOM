// คัดลอกสถานะห้องรายห้องของวันที่เลือก เป็นข้อความส่ง LINE ให้ทีมงาน
// ตัวอย่าง:  ห้อง 101 = ว่าง  /  ห้อง 102 = คุณสมชาย 0812345678 (3/12/2569 - 5/12/2569)
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Field, Check, Loading, copyText } from '../../components/ui.jsx';
import { todayIso, WD, parse } from '../../utils/format.js';

const dmy = (iso) => { const [y, m, d] = iso.split('-'); return `${+d}/${+m}/${+y + 543}`; };
const NOTE = { pending_payment: 'รอชำระ', paid_review: 'รอตรวจสลิป', confirmed: '', checked_in: 'เข้าพักอยู่', checked_out: 'เช็คเอาท์แล้ว' };

function buildText(data, opt) {
  const d = data.date;
  const L = [`สถานะห้อง ${WD[parse(d).getDay()]} ${dmy(d)}`, `ว่าง ${data.free}/${data.total} ห้อง · มีลูกค้า ${data.occupied} ห้อง`];
  const who = (b) => {
    const tags = [b.checkin === d ? 'เข้าวันนี้' : '', NOTE[b.status]].filter(Boolean).join(', ');
    return `${b.name}${opt.phone && b.phone ? ' ' + b.phone : ''} (${dmy(b.checkin)} - ${dmy(b.checkout)})${tags ? ' · ' + tags : ''}`;
  };
  for (const t of data.types) {
    const rooms = t.rooms.filter((z) => !opt.freeOnly || z.state === 'free');
    if (!rooms.length && !(t.unassigned.length && !opt.freeOnly)) continue;
    L.push('', `【${t.name}】`);
    for (const z of rooms) {
      L.push(`ห้อง ${z.number} = ${z.state === 'free' ? 'ว่าง' : z.state === 'booked' ? who(z.booking) : z.state === 'closed' ? 'ปิดห้อง' + (z.note ? ` (${z.note})` : '') : z.state === 'blocked' ? 'ปิดขาย' : 'ปิดใช้งาน'}`);
    }
    if (!opt.freeOnly) for (const b of t.unassigned) L.push(`ยังไม่จัดห้อง = ${who(b)}`);
  }
  return L.join('\n');
}

export default function RoomStatusCopy({ onClose }) {
  const toast = useToast();
  const [d, setD] = useState(todayIso());
  const [opt, setOpt] = useState({ phone: true, freeOnly: false });
  const { data, error } = useLoad(() => ownerApi.roomStatus(d), [d]);
  const text = data ? buildText(data, opt) : '';
  return (
    <Modal title="คัดลอกสถานะห้อง (ส่ง LINE)" onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 180px' }}><Field label="วันที่ (สถานะของคืนนั้น)" type="date" value={d} onChange={(e) => setD(e.target.value || todayIso())} /></div>
          {d !== todayIso() && <button type="button" className="btn ghost sm" onClick={() => setD(todayIso())}>วันนี้</button>}
        </div>
        <div className="row" style={{ gap: 16 }}>
          <Check label="แสดงเบอร์โทรลูกค้า" checked={opt.phone} onChange={(e) => setOpt({ ...opt, phone: e.target.checked })} />
          <Check label="เฉพาะห้องว่าง" checked={opt.freeOnly} onChange={(e) => setOpt({ ...opt, freeOnly: e.target.checked })} />
        </div>
        {error ? <p className="muted">{error.message}</p> : !data ? <Loading /> : <>
          <textarea readOnly value={text} rows={Math.min(18, text.split('\n').length + 1)} aria-label="ข้อความสถานะห้อง" style={{ fontFamily: 'inherit', fontSize: 14, lineHeight: 1.5 }} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn" onClick={() => copyText(text, toast)}>คัดลอกข้อความ</button>
          <p className="muted sm">คัดลอกแล้วไปวางในกลุ่ม LINE ของทีมงานได้เลย · "ไม่ว่าง" นับแขกที่พักคืนนั้น (แขกที่ออกวันนี้ไม่นับ เพราะคืนนี้ห้องว่างแล้ว)</p>
        </>}
      </div>
    </Modal>
  );
}
