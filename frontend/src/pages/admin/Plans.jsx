// แพ็กเกจ ราคา วันทดลองใช้ และบัญชีรับเงินของแพลตฟอร์ม
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Field, Loading, ErrorBox } from '../../components/ui.jsx';

export default function Plans() {
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => adminApi.plans(), []);
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF(structuredClone(data)); }, [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!f) return <Loading />;
  const setPlan = (i, k, v) => setF({ ...f, plans: f.plans.map((p, n) => (n === i ? { ...p, [k]: v } : p)) });
  const setPay = (k) => (e) => setF({ ...f, platformPay: { ...f.platformPay, [k]: e.target.value } });
  const save = async (e) => { e.preventDefault(); if (!(await confirm('บันทึกแพ็กเกจและบัญชีรับเงิน?\nมีผลกับลูกค้าทุกที่พักทันที', { ok: 'บันทึก' }))) return; try { const r = await adminApi.savePlans(f); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  return (
    <form className="stack" onSubmit={save} style={{ maxWidth: 760 }}>
      <h1 className="ph1">แพ็กเกจและบัญชีรับเงิน</h1>
      <div className="card stack-sm"><h3>แพ็กเกจ</h3>
        {f.plans.map((p, i) => (
          <div key={p.id} className="grid" style={{ gridTemplateColumns: '80px 2fr 1fr 1fr', alignItems: 'end' }}>
            <span className="pill bk-checked_out">{p.id}</span>
            <Field label="ชื่อ" value={p.name} onChange={(e) => setPlan(i, 'name', e.target.value)} />
            <Field label="จำนวนวัน" type="number" min={1} value={p.days} onChange={(e) => setPlan(i, 'days', e.target.value)} />
            <Field label="ราคา (บาท)" type="number" min={0} value={p.price} onChange={(e) => setPlan(i, 'price', e.target.value)} />
          </div>
        ))}
        <div className="grid"><Field label="วันทดลองใช้ฟรี (ที่พักที่สมัครใหม่)" type="number" min={1} value={f.trialDays} onChange={(e) => setF({ ...f, trialDays: e.target.value })} /></div>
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
