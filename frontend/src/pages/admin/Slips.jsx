// ตรวจสลิปค่าแพ็กเกจ → อนุมัติ (ต่ออายุอัตโนมัติ) / ปฏิเสธ
import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, usePrompt, useConfirm } from '../../context/ToastContext.jsx';
import { KV, Loading, ErrorBox } from '../../components/ui.jsx';
import { th, money, money2, PY, planName } from '../../utils/format.js';

export default function Slips() {
  const { reloadBadge } = useOutletContext();
  const toast = useToast(), ask = usePrompt(), confirm = useConfirm();
  const [status, setStatus] = useState('pending');
  const { data, error, reload } = useLoad(() => adminApi.payments(status), [status]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const act = async (fn) => { try { const r = await fn(); toast(r.message); reload({ silent: true }); reloadBadge(); } catch (x) { toast(x.message, true); } };
  return (
    <>
      <h1 className="ph1" style={{ marginBottom: 14 }}>ตรวจสอบสลิป</h1>
      <div className="chips" style={{ marginBottom: 14 }}>{Object.entries(PY).map(([k, l]) => <button key={k} className={'chip' + (status === k ? ' on' : '')} onClick={() => setStatus(k)}>{l}</button>)}</div>
      {!data ? <Loading /> : !data.length ? <div className="card empty">ไม่มีสลิป{PY[status]}</div> : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
          {data.map((p) => (
            <div key={p.id} className="card stack-sm">
              <div className="row between"><Link to={'/admin/tenants/' + p.tenantId}><b>{p.tenant.name}</b></Link><span className={'pill py-' + p.status}>{PY[p.status]}</span></div>
              <KV k="แพ็กเกจ">{planName(p.planId)}</KV><KV k="ยอดที่ต้องโอน"><b>{money2(p.amount + p.vat)}</b></KV>{p.vat > 0 && <KV k="ราคา + VAT">{money(p.amount)} + {money2(p.vat)}</KV>}<KV k="ส่งเมื่อ">{th(p.createdAt)}</KV><KV k="หมดอายุปัจจุบัน">{th(p.tenant.expiresAt)}</KV>
              {p.reason && <KV k="เหตุผล">{p.reason}</KV>}
              {p.slip && <img className="slipimg" src={p.slip} alt={'สลิปของ ' + p.tenant.name} style={{ maxHeight: 320, justifySelf: 'center' }} />}
              {p.status === 'pending' && <div className="row">
                <button className="btn" onClick={async () => (await confirm(`อนุมัติสลิปของ ${p.tenant.name} ยอด ${money2(p.amount + p.vat)} และต่ออายุแพ็กเกจ ${planName(p.planId)}?`, { ok: 'อนุมัติ' })) && act(() => adminApi.approve(p.id))}>อนุมัติ · ต่ออายุ</button>
                <button className="btn danger" onClick={async () => { const r = await ask('เหตุผลที่ปฏิเสธ', 'ยอดเงินไม่ตรง', { danger: true, ok: 'ปฏิเสธ' }); if (r !== null) act(() => adminApi.reject(p.id, r)); }}>ปฏิเสธ</button>
              </div>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
