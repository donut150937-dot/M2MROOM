// แพ็กเกจ ราคา วันทดลองใช้ และบัญชีรับเงินของแพลตฟอร์ม
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { money } from '../../utils/format.js';
import { Field, Area, Check, Loading, ErrorBox } from '../../components/ui.jsx';

const MONTHS = { m6: 6, y1: 12 };

export default function Plans() {
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => adminApi.plans(), []);
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF(structuredClone(data)); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!f) return <Loading />;
  const pr = f.pricing;
  const setPr = (patch) => setF({ ...f, pricing: { ...pr, ...patch } });
  const setSize = (id, k) => (e) => setPr({ sizes: pr.sizes.map((s) => (s.id === id ? { ...s, [k]: e.target.value } : s)) });
  const setDisc = (k) => (e) => setPr({ discounts: { ...pr.discounts, [k]: e.target.value } });
  const total = (s, k) => money(Math.round((s.price * MONTHS[k] * (100 - (+pr.discounts[k] || 0))) / 100));
  const setPay = (k) => (e) => setF({ ...f, platformPay: { ...f.platformPay, [k]: e.target.value } });
  const save = async (e) => { e.preventDefault(); if (!(await confirm('บันทึกแพ็กเกจและบัญชีรับเงิน?\nมีผลกับลูกค้าทุกที่พักทันที', { ok: 'บันทึก' }))) return; try { const r = await adminApi.savePlans(f); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  return (
    <form className="stack" onSubmit={save} style={{ maxWidth: 760 }}>
      <h1 className="ph1">แพ็กเกจและบัญชีรับเงิน</h1>
      <div className="card stack"><div><h3>ไซซ์และราคา</h3><p className="muted sm">แสดงที่หน้าแรกและหน้าชำระเงินของที่พัก · ใส่ราคาก่อน VAT · เว้นราคาว่าง = ขึ้น “แจ้งราคาเร็ว ๆ นี้” และที่พักยังเลือกชำระไม่ได้</p></div>
        {pr.sizes.map((s) => (
          <div key={s.id} className="row" style={{ gap: 14, alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <span className="size-b">{s.name}</span>
            <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
              <div className="grid-s">
                <Field label="ราคาต่อเดือน (บาท)" type="number" min={1} value={s.price ?? ''} placeholder="ยังไม่กำหนด" onChange={setSize(s.id, 'price')} />
                <Field label="การจองต่อเดือน" type="number" min={1} required value={s.bookings} onChange={setSize(s.id, 'bookings')} />
                <Field label="เหมาะกับที่พัก (ห้อง)" required maxLength={30} value={s.rooms} onChange={setSize(s.id, 'rooms')} />
              </div>
              {+s.price > 0 && <span className="muted sm">6 เดือน {total(s, 'm6')} · 1 ปี {total(s, 'y1')}{+pr.vat > 0 && ' (ยังไม่รวม VAT)'}</span>}
            </div>
          </div>
        ))}
        <div className="grid-s">
          <Field label="ส่วนลดเมื่อจ่าย 6 เดือน (%)" type="number" min={0} max={90} required value={pr.discounts.m6} onChange={setDisc('m6')} />
          <Field label="ส่วนลดเมื่อจ่าย 1 ปี (%)" type="number" min={0} max={90} required value={pr.discounts.y1} onChange={setDisc('y1')} />
          <Field label="VAT (%) บวกเพิ่มตอนชำระ" type="number" min={0} max={30} required value={pr.vat} onChange={(e) => setPr({ vat: e.target.value })} />
          <Field label="วันทดลองใช้ฟรี (ที่พักใหม่)" type="number" min={1} value={f.trialDays} onChange={(e) => setF({ ...f, trialDays: e.target.value })} />
        </div>
        <Check label="แสดงราคา 6 เดือน และ 1 ปี บนหน้าแรกด้วย" checked={pr.showPeriods} onChange={(e) => setPr({ showPeriods: e.target.checked })} />
      </div>
      <div className="card stack-sm"><h3>เบอร์ติดต่อบนหน้าแรก</h3>
        <Field label="เบอร์โทร (เว้นว่าง = ไม่แสดงปุ่มโทร)" type="tel" maxLength={20} value={pr.phone} onChange={(e) => setPr({ phone: e.target.value })} />
      </div>
      <div className="card stack-sm"><h3>ฟังก์ชันที่ลูกค้าได้รับ</h3>
        <Area label="1 บรรทัด = 1 ข้อ (แสดงที่หน้าแรก ในการ์ดทุกไซซ์)" rows={12} value={pr.features.join('\n')} onChange={(e) => setPr({ features: e.target.value.split('\n') })} />
      </div>
      <div className="card stack-sm"><h3>บัญชีรับเงินค่าแพ็กเกจ (ที่พักทุกแห่งเห็นบัญชีนี้)</h3>
        <div className="grid">
          <Field label="ธนาคาร" value={f.platformPay.bank || ''} onChange={setPay('bank')} />
          <Field label="เลขบัญชี" value={f.platformPay.accNo || ''} onChange={setPay('accNo')} />
          <Field label="ชื่อบัญชี" value={f.platformPay.accName || ''} onChange={setPay('accName')} />
          <Field label="พร้อมเพย์" value={f.platformPay.promptpay || ''} onChange={setPay('promptpay')} />
        </div>
        <Field label="หมายเหตุถึงที่พัก" value={f.platformPay.note || ''} onChange={setPay('note')} />
      </div>
      <button className="btn" style={{ justifySelf: 'start' }}>บันทึก</button>
    </form>
  );
}
