// แพ็กเกจและการชำระค่าบริการระบบ (ใช้ได้แม้ระบบถูกล็อก)
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { KV, SlipInput, QR, Loading, ErrorBox } from '../../components/ui.jsx';
import { th, money, money2, PY, planName } from '../../utils/format.js';
import { PLATFORM } from '../../components/PlatformHeader.jsx';

export default function Billing() {
  const { ov, reloadOverview } = useOutletContext();
  const toast = useToast(), confirm = useConfirm();
  const { data, error, reload } = useLoad(() => ownerApi.billing(), []);
  const [sizeSel, setSize] = useState(null);
  const [period, setPeriod] = useState('m1');
  const [slip, setSlip] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  // เริ่มที่ไซซ์ปัจจุบัน (ถ้ายังเปิดขาย) ไม่งั้นใช้ไซซ์แรกที่มีราคา
  const open = data.sizes.filter((s) => s.price);
  const size = open.find((s) => s.id === (sizeSel || String(data.plan).split('-')[0])) || open[0];
  const periods = data.plans.filter((p) => p.size === size?.id);
  const plan = periods.find((p) => p.period === period) || periods[0];
  const pending = data.payments.some((p) => p.status === 'pending');
  const pay = data.payTo;
  const submit = async (e) => {
    e.preventDefault();
    if (!(await confirm(`ส่งสลิปชำระค่าบริการแพ็กเกจ ${plan.name || plan.id} ${money2(plan.total)}${plan.vat ? ' (รวม VAT)' : ''}?`, { ok: 'ส่งสลิป' }))) return;
    setBusy(true);
    try { const r = await ownerApi.payPlan(plan.id, slip); toast(r.message); setSlip(null); reload({ silent: true }); reloadOverview(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <>
      <h1 className="ph1" style={{ marginBottom: 16 }}>แพ็กเกจและการชำระเงิน</h1>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card stack-sm"><h3>แพ็กเกจปัจจุบัน</h3>
          <KV k="แพ็กเกจ"><b>{planName(data.plan, data.legacy)}</b></KV>
          <KV k="ใช้งานได้ถึง">{th(data.expiresAt)}</KV>
          <KV k="สถานะ"><span className={'pill st-' + data.status.status}>{data.status.label}</span></KV>
          <KV k="เหลือ">{data.status.daysLeft < 0 ? `เกิน ${-data.status.daysLeft} วัน` : `${data.status.daysLeft} วัน`}</KV>
        </div>
        {pending ? (
          <div className="card stack-sm" style={{ background: '#E6DDF5' }}><b>ได้รับสลิปแล้ว · รอตรวจสอบ</b><p className="sm">ทีมงาน {PLATFORM} จะตรวจสอบภายใน 24 ชั่วโมง ระหว่างนี้ใช้งานได้ตามปกติ</p></div>
        ) : ov.status.status === 'off' ? (
          <div className="card stack-sm"><b>บัญชีถูกระงับ</b><p className="muted sm">กรุณาติดต่อทีมงาน {PLATFORM}</p></div>
        ) : !plan ? (
          <div className="card stack-sm"><b>ยังไม่เปิดให้ชำระ</b><p className="muted sm">กรุณาติดต่อทีมงาน {PLATFORM}</p></div>
        ) : (
          <form className="card stack" onSubmit={submit}><h3>ต่ออายุ / ชำระค่าบริการ</h3>
            <div className="stack-sm"><span className="lbl">ไซซ์ที่พัก</span>{data.sizes.map((s) => (
              <label key={s.id} className="plan" style={s.price ? undefined : { opacity: 0.6, cursor: 'default' }}><span className="row between"><span className="row" style={{ gap: 8 }}><input type="radio" name="size" disabled={!s.price} checked={size.id === s.id} onChange={() => setSize(s.id)} /><b>ไซซ์ {s.name}</b></span><b>{s.price ? `${money(s.price)}/เดือน` : 'แจ้งราคาเร็ว ๆ นี้'}</b></span><span className="muted sm">{s.bookings.toLocaleString()} การจองต่อเดือน · เหมาะสำหรับที่พัก {s.rooms} ห้อง</span></label>
            ))}</div>
            <div className="stack-sm"><span className="lbl">ชำระครั้งละ{data.vat > 0 && <span className="muted sm" style={{ fontWeight: 400 }}> · ราคายังไม่รวม VAT {data.vat}%</span>}</span>{periods.map((p) => (
              <label key={p.id} className="plan"><span className="row between"><span className="row" style={{ gap: 8 }}><input type="radio" name="period" checked={plan.id === p.id} onChange={() => setPeriod(p.period)} /><b>{p.periodName}</b>{p.disc > 0 && <span className="pill st-active">ลด {p.disc}%</span>}</span><b>{money(p.price)}</b></span><span className="muted sm">{p.days} วัน{p.disc > 0 && <> · จากปกติ {money(p.full)}</>}</span></label>
            ))}</div>
            <div className="paysum">
              <KV k={`ราคา ${plan.name}`}>{money(plan.full)}</KV>
              {plan.disc > 0 && <KV k={`ส่วนลด ${plan.disc}%`}><span style={{ color: 'var(--danger)' }}>-{money(plan.full - plan.price)}</span></KV>}
              {plan.vat > 0 && <KV k={`VAT ${data.vat}%`}>{money2(plan.vat)}</KV>}
              <KV k={<b>ยอดที่ต้องโอน</b>}><b>{money2(plan.total)}</b></KV>
            </div>
            <div className="row" style={{ gap: 20 }}>
              {pay.promptpay && <QR promptpay={pay.promptpay} amount={plan.total} size={140} />}
              <div className="stack-sm"><span className="muted">โอนเข้าบัญชี</span><b style={{ fontSize: 26 }}>{money2(plan.total)}</b>{pay.promptpay && <span>พร้อมเพย์ <b>{pay.promptpay}</b></span>}{pay.accNo && <span>{pay.bank} <b>{pay.accNo}</b></span>}<span className="muted sm">{pay.accName}</span></div>
            </div>
            {pay.note && <p className="muted sm">{pay.note}</p>}
            <SlipInput value={slip} onChange={setSlip} demo={{ amount: plan.total, from: ov.tenant.name, to: PLATFORM }} />
            <button className="btn" disabled={busy || !slip}>ส่งสลิป {money2(plan.total)}</button>
          </form>
        )}
      </div>
      <div className="card flat" style={{ marginTop: 18 }}>
        <div style={{ padding: '12px 16px' }}><b>ประวัติการชำระ</b></div>
        {data.payments.length ? <div className="tblw"><table className="tbl"><thead><tr><th>วันที่</th><th>แพ็กเกจ</th><th>ยอด</th><th>สถานะ</th><th>หมายเหตุ</th></tr></thead>
          <tbody>{data.payments.map((p) => <tr key={p.id}><td>{th(p.createdAt)}</td><td>{planName(p.planId, data.legacy)}</td><td>{money2(p.amount + p.vat)}</td><td><span className={'pill py-' + p.status}>{PY[p.status]}</span></td><td className="muted sm">{p.reason}</td></tr>)}</tbody></table></div>
          : <div className="empty">ยังไม่มีประวัติการชำระ</div>}
      </div>
    </>
  );
}
