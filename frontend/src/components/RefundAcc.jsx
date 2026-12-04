// บัญชีสำหรับโอนคืนเงินประกัน (ธนาคาร / เลขบัญชี / ชื่อบัญชี)
// หน้าเว็บลูกค้า: บังคับกรอกเมื่อมีเงินประกัน · หลังบ้าน: ไม่บังคับ แก้ไขภายหลังได้
import { Field, Select } from './ui.jsx';

export const BANKS = ['กสิกรไทย', 'ไทยพาณิชย์', 'กรุงเทพ', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต (ttb)', 'ออมสิน', 'ธ.ก.ส.', 'อาคารสงเคราะห์', 'ซีไอเอ็มบี ไทย', 'ยูโอบี', 'แลนด์ แอนด์ เฮ้าส์', 'เกียรตินาคินภัทร', 'ทิสโก้', 'พร้อมเพย์', 'อื่น ๆ'];
export const EMPTY_ACC = { bank: '', no: '', name: '' };
export const accText = (a) => (a ? `${a.bank} ${a.no} · ${a.name}` : '');

export function RefundAccFields({ value, onChange, required }) {
  const v = value || EMPTY_ACC;
  const set = (k) => (e) => onChange({ ...v, [k]: e.target.value });
  return (
    <div className="grid">
      <Select label={'ธนาคาร' + (required ? '' : ' (ไม่บังคับ)')} value={v.bank} onChange={set('bank')} required={required} options={[['', '— เลือกธนาคาร —'], ...BANKS]} />
      <Field label={v.bank === 'พร้อมเพย์' ? 'เบอร์ / เลขบัตรพร้อมเพย์' : 'เลขบัญชี'} inputMode="numeric" value={v.no} onChange={set('no')} required={required} pattern="[0-9\- ]{6,24}" title="ตัวเลขอย่างน้อย 6 หลัก" placeholder="เช่น 123-4-56789-0" />
      <Field label="ชื่อบัญชี" value={v.name} onChange={set('name')} required={required} placeholder="ชื่อ-นามสกุล ตามบัญชี" />
    </div>
  );
}
