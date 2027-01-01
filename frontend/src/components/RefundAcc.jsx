// บัญชีสำหรับโอนคืนเงินประกัน (ธนาคาร / เลขบัญชี / ชื่อบัญชี)
// หน้าเว็บลูกค้า: บังคับกรอกเมื่อมีเงินประกัน · หลังบ้าน: ไม่บังคับ แก้ไขภายหลังได้
import { Field, Select } from './ui.jsx';
import { t } from '../i18n/index.js';

const PROMPTPAY = 'พร้อมเพย์';
export const BANKS = ['กสิกรไทย', 'ไทยพาณิชย์', 'กรุงเทพ', 'กรุงไทย', 'กรุงศรีอยุธยา', 'ทหารไทยธนชาต (ttb)', 'ออมสิน', 'ธ.ก.ส.', 'อาคารสงเคราะห์', 'ซีไอเอ็มบี ไทย', 'ยูโอบี', 'แลนด์ แอนด์ เฮ้าส์', 'เกียรตินาคินภัทร', 'ทิสโก้', PROMPTPAY, 'อื่น ๆ'];
export const EMPTY_ACC = { bank: '', no: '', name: '' };
export const accText = (a) => (a ? `${a.bank} ${a.no} · ${a.name}` : '');

export function RefundAccFields({ value, onChange, required }) {
  const v = value || EMPTY_ACC;
  const set = (k) => (e) => onChange({ ...v, [k]: e.target.value });
  return (
    <div className="grid">
      <Select label={required ? t('ธนาคาร') : t('ธนาคาร (ไม่บังคับ)')} value={v.bank} onChange={set('bank')} required={required} options={[['', t('— เลือกธนาคาร —')], ...BANKS.map((x) => [x, t(x)])]} />
      <Field label={v.bank === PROMPTPAY ? t('เบอร์ / เลขบัตรพร้อมเพย์') : t('เลขบัญชี')} inputMode="numeric" value={v.no} onChange={set('no')} required={required} pattern="(?:[\- ]*[0-9]){6,20}[\- ]*" title={t('เลขบัญชีไม่ถูกต้อง ต้องเป็นตัวเลขอย่างน้อย 6 หลัก')} placeholder={t('เช่น 123-4-56789-0')} />
      <Field label={t('ชื่อบัญชี')} value={v.name} onChange={set('name')} required={required} placeholder={t('ชื่อ-นามสกุล ตามบัญชี')} />
    </div>
  );
}
