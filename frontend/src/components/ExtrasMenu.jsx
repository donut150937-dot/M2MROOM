// ตั้งค่าเมนูรายการเสริม (settings.extras): ชื่อ ราคา · เปิด/ปิด (ของหมด) · ให้ลูกค้าเห็นตอนจองหรือไม่
import { Field, Select, Check } from './ui.jsx';

export default function ExtrasMenu({ value, onChange }) {
  const list = value || [];
  const set = (i, patch) => onChange(list.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  return (
    <>
      <p className="muted sm">อุปกรณ์หรือบริการที่คิดเงินเพิ่มจากค่าห้อง เช่น ชุดที่นอนปิคนิค เตียงเสริม · แก้ราคาแล้วมีผลเฉพาะการจองใหม่ รายการที่อยู่ในการจองเดิมใช้ราคาเดิม</p>
      {!list.length && <p className="muted">ยังไม่มีรายการเสริม</p>}
      {list.map((x, i) => {
        const on = x.active !== false;
        return (
          <div key={x.id} className={'payset' + (on ? ' on' : '')}>
            <div className="row between" style={{ gap: 8 }}>
              <Check label={<b>เปิดใช้ (มีของพร้อม)</b>} checked={on} onChange={(e) => set(i, { active: e.target.checked })} />
              <span className={'pill ' + (!on ? 'bk-cancelled' : x.show ? 'bk-confirmed' : 'bk-checked_out')}>{!on ? 'ปิดอยู่ · ลูกค้าเลือกไม่ได้' : x.show ? 'ลูกค้าเลือกเองได้ตอนจอง' : 'ลูกค้าไม่เห็น · Admin เพิ่มให้'}</span>
            </div>
            <div className="grid">
              <Field label="ชื่อรายการ" value={x.name} onChange={(e) => set(i, { name: e.target.value })} required maxLength={80} placeholder="เช่น ชุดที่นอนปิคนิค" />
              <Field label="รายละเอียดสั้น ๆ (ไม่บังคับ)" value={x.desc || ''} onChange={(e) => set(i, { desc: e.target.value })} maxLength={80} placeholder="เช่น ที่นอน หมอน ผ้าห่ม 1 ชุด" />
            </div>
            <div className="grid">
              <Field label="ราคา (บาท)" type="number" min={0} value={x.price} onChange={(e) => set(i, { price: e.target.value })} required />
              <Select label="คิดราคา" value={x.per} onChange={(e) => set(i, { per: e.target.value })} options={[['stay', 'ครั้งเดียวต่อการเข้าพัก'], ['night', 'ต่อคืน']]} />
              <Field label="ลูกค้าเลือกได้สูงสุด (ชุด ต่อการจอง รวมทุกห้อง)" type="number" min={1} max={99} value={x.max} onChange={(e) => set(i, { max: e.target.value })} required />
            </div>
            <div className="row between" style={{ gap: 8 }}>
              <Check label="ให้ลูกค้าเห็นและเลือกเองตอนจอง (ไม่ติ๊ก = ลูกค้าต้องแจ้งที่พักก่อน)" checked={!!x.show} onChange={(e) => set(i, { show: e.target.checked })} />
              <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} onClick={() => onChange(list.filter((_, n) => n !== i))}>ลบรายการ</button>
            </div>
          </div>
        );
      })}
      <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} onClick={() => onChange([...list, { id: 'e' + Date.now().toString(36), name: '', desc: '', price: '', per: 'stay', max: 1, show: true, active: true }])}>+ เพิ่มรายการเสริม</button>
    </>
  );
}
