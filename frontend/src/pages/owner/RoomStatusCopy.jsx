// คัดลอกสถานะห้องรายห้องของวันที่เลือก เป็นข้อความส่ง LINE ให้ทีมงาน
// ตัวอย่าง:  ห้อง 101 = ว่าง  /  ห้อง 102 = สมชาย 5/12/2569  (ชื่อ ไม่มีนามสกุล + วันเช็คเอาท์ สั้นพอไม่ขึ้นบรรทัดใหม่ใน LINE)
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal, Field, Check, Loading, copyText } from '../../components/ui.jsx';
import { todayIso, WD, parse } from '../../utils/format.js';

// ชื่อเท่านั้น (ไม่มีนามสกุล): ตัดคำนำหน้า นาย/นาง/คุณ/Mr. ออก · ชื่อบริษัท/หน่วยงานแสดง 2 คำแรก (ไม่เอาวงเล็บ)
const HONOR = /^(นางสาว|นาย|นาง|น\.ส\.|คุณ|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss|dr\.?)(\s+|(?<=\.))/i;
const ORG = /^(บริษัท|บจก\.?|หจก\.?|ห้างหุ้นส่วน|โรงเรียน|มหาวิทยาลัย|สำนักงาน|กรม|มูลนิธิ|สมาคม|co\.?|company)(\s|$)/i;
function firstName(n) {
  const full = String(n || '').replace(/\s+/g, ' ').trim();
  if (ORG.test(full)) return full.split(' (')[0].split(' ').slice(0, 2).join(' ');
  return full.replace(HONOR, '').trim().split(' ')[0] || full;
}
const dmy = (iso) => { const [y, m, d] = iso.split('-'); return `${+d}/${+m}/${+y + 543}`; };

function buildText(data, opt) {
  const d = data.date;
  const L = [`สถานะห้อง ${WD[parse(d).getDay()]} ${dmy(d)}`, `ว่าง ${data.free}/${data.total} ห้อง · มีลูกค้า ${data.occupied} ห้อง`];
  // ชื่อ (ไม่มีนามสกุล) + วันเช็คเอาท์ (เบอร์โทรเลือกแสดงได้)
  const who = (b) => `${firstName(b.name)}${opt.phone && b.phone ? ' ' + b.phone : ''} ${dmy(b.checkout)}`;
  for (const t of data.types) {
    const rooms = t.rooms.filter((z) => !opt.freeOnly || z.state === 'free');
    if (!rooms.length && !(t.unassigned.length && !opt.freeOnly)) continue;
    L.push('', `【${t.name}】`);
    for (const z of rooms) {
      L.push(`ห้อง ${z.number} = ${z.state === 'free' ? 'ว่าง' : z.state === 'booked' ? who(z.booking) : z.state === 'ota' ? `${z.ota.channel} ${dmy(z.ota.end)}` : z.state === 'lease' ? `${firstName(z.lease.name)} (รายเดือน)` : z.state === 'closed' ? 'ปิดห้อง' + (z.note ? ` (${z.note})` : '') : z.state === 'blocked' ? 'ปิดขาย' : 'ปิดใช้งาน'}`);
    }
    if (!opt.freeOnly) for (const b of t.unassigned) L.push(`ยังไม่จัดห้อง = ${who(b)}`);
  }
  return L.join('\n');
}

export default function RoomStatusCopy({ onClose }) {
  const toast = useToast();
  const [d, setD] = useState(todayIso());
  const [opt, setOpt] = useState({ phone: false, freeOnly: false });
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
