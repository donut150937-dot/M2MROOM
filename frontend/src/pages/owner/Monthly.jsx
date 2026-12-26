// ห้องรายเดือน: จดมิเตอร์และออกบิลทั้งเดือนในหน้าเดียว · รับเงิน · สัญญาเช่า
import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox } from '../../components/ui.jsx';
import { money, monthShift, th, thMonth, todayIso } from '../../utils/format.js';
import { UTIL, meterCalc, num } from '../../utils/lease.js';
import LeaseForm, { AddRows } from './LeaseForm.jsx';
import LeaseModal, { PayForm, StatePill } from './LeaseModal.jsx';

const meters = (l) => Object.keys(UTIL).filter((k) => l.terms[k].mode === 'meter');
// ยอดของห้องที่กำลังจด · ready = กรอกครบ ออกบิลได้
function calc(x, v = {}) {
  const adds = (v.adds || []).filter((a) => a.name || a.amount), m = Object.fromEntries(meters(x.lease).map((k) => [k, meterCalc(x.lease.terms[k].rate, v[k]?.prev ?? x.last[k], v[k]?.cur)]));
  const total = x.base.reduce((a, i) => a + i.amount, 0) + Object.values(m).reduce((a, i) => a + (i?.amount || 0), 0) + adds.reduce((a, i) => a + (+i.amount || 0), 0);
  return { m, total, ready: Object.values(m).every(Boolean) && adds.every((a) => a.name && +a.amount) && total >= 0 };
}

function MeterInput({ k, x, v, onChange, c }) {
  const t = x.lease.terms[k], [fix, setFix] = useState(false), prev = v?.prev ?? x.last[k], [, short] = UTIL[k];
  if (t.mode !== 'meter') return <div><span className="lk">{short}</span>{t.mode === 'flat' ? 'เหมาจ่าย' : <span className="muted">–</span>}</div>;
  const wrong = v?.cur !== undefined && v.cur !== '' && !c;
  return (
    <div className="stack-sm" style={{ gap: 4 }}>
      <span className="lk">มิเตอร์{short} · ครั้งก่อน {fix ? '' : num(prev)} {!fix && <button type="button" className="linkb sm" onClick={() => setFix(true)}>แก้</button>}</span>
      <span className="mtr">
        {fix && <><input type="number" step="0.01" min="0" value={prev} aria-label={`มิเตอร์${short}ครั้งก่อน ห้อง ${x.lease.roomNo}`} onChange={(e) => onChange({ ...v, prev: e.target.value })} />→</>}
        <input type="number" step="0.01" min="0" inputMode="decimal" placeholder="เลขล่าสุด" value={v?.cur ?? ''} aria-label={`มิเตอร์${short}ล่าสุด ห้อง ${x.lease.roomNo}`} aria-invalid={wrong} onChange={(e) => onChange({ ...v, cur: e.target.value })} />
      </span>
      {c ? <span className="sm">{num(c.qty)} หน่วย · <b>{money(c.amount)}</b></span> : wrong ? <span className="sm" style={{ color: 'var(--danger)' }}>น้อยกว่าครั้งก่อน</span> : <span className="muted sm">{num(t.rate)} บาท/หน่วย</span>}
    </div>
  );
}
const Who = ({ l, onOpen, children }) => <button type="button" className="lwho" onClick={onOpen}><b>{l.roomNo}</b><br />{l.name}{l.out && <><br /><span className="sm" style={{ color: '#A35A00' }}>ย้ายออก {th(l.out)}</span></>}{children}</button>;

function WaitRow({ x, m, v = {}, onChange, onOpen }) {
  const l = x.lease, set = (p) => onChange({ ...v, ...p });
  if (!x.base) return <div className="lrow"><Who l={l} onOpen={onOpen} /><div style={{ gridColumn: 'span 3' }}><span className="pill st-ending">ต้องออกบิล {thMonth(x.next)} ก่อน</span></div></div>;
  const c = calc(x, v), rent = x.base.filter((i) => i.k === 'rent').reduce((a, i) => a + i.amount, 0), other = x.base.filter((i) => i.k !== 'rent').reduce((a, i) => a + i.amount, 0), part = x.base.find((i) => i.k === 'rent' && i.days !== i.of);
  return (
    <div className="lrow">
      <Who l={l} onOpen={onOpen} />
      {Object.keys(UTIL).map((k) => <MeterInput key={k} k={k} x={x} v={v[k]} c={c.m[k]} onChange={(y) => set({ [k]: y })} />)}
      <div><span className="lk">ค่าเช่า</span>{money(rent)}{part && <div className="muted sm">{part.days} วัน</div>}{other > 0 && <div className="muted sm">ค่าบริการ {money(other)}</div>}</div>
      <div className="lend"><span className="lk">รวม {thMonth(m)}</span><b style={{ fontSize: 18 }}>{money(c.total)}</b><span className={'pill ' + (c.ready ? 'bk-checked_in' : 'st-ending')}>{c.ready ? 'พร้อมออกบิล' : 'รอจดมิเตอร์'}</span>{!v.adds && <button type="button" className="linkb sm" onClick={() => set({ adds: [{ name: '', amount: '' }] })}>+ รายการเพิ่ม / ส่วนลด</button>}</div>
      {v.adds && <div className="ladd"><AddRows rows={v.adds} onChange={(adds) => set({ adds: adds.length ? adds : undefined })} hint="เช่น ที่จอดรถ · ส่วนลดใส่ติดลบ" /></div>}
    </div>
  );
}

function BillRow({ x, b, user, onOpen, onPay }) {
  const l = x.lease, of = (k) => b.items.filter((i) => i.k === k), sum = (a) => a.reduce((s, i) => s + i.amount, 0), rest = sum(b.items.filter((i) => !['rent', 'water', 'elec'].includes(i.k)));
  return (
    <div className="lrow">
      <Who l={l} onOpen={onOpen}>{b.kind === 'final' && <><br /><span className="pill bk-checked_out">บิลปิดสัญญา</span></>}</Who>
      {Object.entries(UTIL).map(([k, [, short]]) => { const i = of(k).find((y) => y.cur != null); return <div key={k}><span className="lk">{short}</span>{i ? <>{num(i.prev)} → {num(i.cur)}<div className="muted sm">{num(i.qty)} หน่วย · {money(i.amount)}</div></> : of(k).length ? money(sum(of(k))) : <span className="muted">–</span>}</div>; })}
      <div><span className="lk">ค่าเช่า</span>{money(sum(of('rent')))}{rest !== 0 && <div className="muted sm">อื่น ๆ {money(rest)}</div>}</div>
      <div className="lend"><b style={{ fontSize: 18 }}>{money(b.total)}</b><StatePill b={b} />
        {b.left > 0 ? <>{b.paid > 0 && <span className="sm">เหลือ {money(b.left)}</span>}<span className="muted sm">ครบกำหนด {th(b.due)}</span><span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}><button type="button" className="btn ghost sm" onClick={onOpen}>ดูบิล</button>{can(user, 'payments') && <button type="button" className="btn sm" onClick={onPay}>รับเงิน</button>}</span></>
          : <button type="button" className="btn ghost sm" onClick={onOpen}>{b.docs.length ? 'ใบเสร็จ ' + b.docs[0].no : b.total > 0 ? 'ดูบิล / ใบเสร็จ' : 'ดูบิล'}</button>}
      </div>
    </div>
  );
}

function Bills({ m, setM, onOpen, refresh, tick, onNew }) {
  const { user } = useAuth(), toast = useToast(), confirm = useConfirm();
  const { data: d, error, reload } = useLoad(() => ownerApi.leases(m), [m]);
  const [v, setV] = useState({}), [busy, setBusy] = useState(false), [pay, setPay] = useState(null);
  useEffect(() => { setV({}); }, [m]);
  useEffect(() => { if (tick) reload({ silent: true }); }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!d || d.month !== m) return <Loading />;
  const can1 = d.rows.filter((x) => x.wait && x.base), ready = can1.map((x) => [x, calc(x, v[x.lease.id])]).filter(([, c]) => c.ready), sum = ready.reduce((a, [, c]) => a + c.total, 0);
  const issue = async () => {
    if (!(await confirm(`ออกบิล ${thMonth(m)} ${ready.length} ห้อง รวม ${money(sum)}?\nห้อง ${ready.map(([x]) => x.lease.roomNo).join(', ')}${can1.length > ready.length ? `\nอีก ${can1.length - ready.length} ห้องยังจดไม่ครบ จะยังไม่ออกบิล` : ''}${ready.some(([x]) => x.lease.line) ? `\nส่งบิลทาง LINE ให้ด้วย ${ready.filter(([x]) => x.lease.line).length} ห้องที่เชื่อมแล้ว` : ''}`, { ok: 'ออกบิล' }))) return;
    setBusy(true);
    try {
      const r = await ownerApi.issueBills(m, ready.map(([x]) => { const y = v[x.lease.id] || {}; return { leaseId: x.lease.id, water: y.water, elec: y.elec, adds: y.adds }; }));
      toast(r.message); setV((o) => Object.fromEntries(Object.entries(o).filter(([k]) => !ready.some(([x]) => x.lease.id === k)))); refresh();
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const s = d.sum;
  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row" style={{ gap: 6 }}><button type="button" className="btn sec sm" aria-label="เดือนก่อน" onClick={() => setM(monthShift(m, -1))}>←</button><b style={{ minWidth: 110, textAlign: 'center', fontSize: 17 }}>บิล {thMonth(m)}</b><button type="button" className="btn sec sm" aria-label="เดือนถัดไป" disabled={m >= d.maxMonth} onClick={() => setM(monthShift(m, 1))}>→</button></div>
      </div>
      <div className="grid-s" style={{ marginBottom: 14 }}>
        <div className="card kpi"><span className="muted">ห้องรายเดือน</span><span className="v">{s.rooms}</span>{s.wait > 0 && <span className="sm" style={{ color: '#A35A00' }}>รอออกบิล {s.wait} ห้อง</span>}</div>
        <div className="card kpi"><span className="muted">ยอดบิลรวม</span><span className="v">{money(s.billed)}</span></div>
        <div className="card kpi"><span className="muted">รับแล้ว</span><span className="v" style={{ color: 'var(--brand)' }}>{money(s.paid)}</span></div>
        <div className="card kpi"><span className="muted">ค้างชำระ</span><span className="v" style={{ color: s.left ? 'var(--danger)' : undefined }}>{money(s.left)}</span>{s.late > 0 && <span className="sm" style={{ color: 'var(--danger)' }}>เกินกำหนด {s.late} บิล</span>}</div>
      </div>
      {s.older > 0 && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', display: 'block', marginBottom: 14, fontSize: 14 }}><b>ค้างจากเดือนอื่น {money(s.older)}</b>{d.rows.filter((x) => x.older.length).map((x) => <div key={x.lease.id}><button type="button" className="linkb" onClick={() => onOpen(x.lease.id)}>ห้อง {x.lease.roomNo} {x.lease.name}</button> · {x.older.map((b) => `${thMonth(b.month)} ${money(b.left)}`).join(', ')}</div>)}</div>}
      {!d.active && !d.rows.length ? <div className="card empty">ยังไม่มีห้องรายเดือน<br />ทำสัญญาเช่าแล้วห้องนั้นจะปิดขายรายวันให้อัตโนมัติ{onNew && <div style={{ marginTop: 14 }}><button type="button" className="btn" onClick={onNew}>+ ทำสัญญาเช่า</button></div>}</div>
        : <div className="card flat">{d.rows.flatMap((x) => [
          x.wait && <WaitRow key={x.lease.id} x={x} m={m} v={v[x.lease.id]} onChange={(y) => setV((o) => ({ ...o, [x.lease.id]: y }))} onOpen={() => onOpen(x.lease.id)} />,
          ...x.bills.map((b) => <BillRow key={b.id} x={x} b={b} user={user} onOpen={() => onOpen(x.lease.id)} onPay={() => setPay({ x, b })} />),
        ])}{!d.rows.some((x) => x.wait || x.bills.length) && <div className="empty">ไม่มีบิลในเดือนนี้</div>}</div>}
      {can1.length > 0 && <div className="lbar row between"><span><b>พร้อมออกบิล {ready.length}/{can1.length} ห้อง</b>{ready.length > 0 && ` · รวม ${money(sum)}`}</span><button type="button" className="btn" disabled={busy || !ready.length} onClick={issue}>{busy ? 'กำลังออกบิล…' : `ออกบิล ${ready.length} ห้อง`}</button></div>}
      {pay && <PayForm bill={pay.b} title={`รับเงิน · ห้อง ${pay.x.lease.roomNo} ${pay.x.lease.name}`} onClose={() => setPay(null)} onSaved={() => { setPay(null); refresh(); onOpen(pay.x.lease.id); }} />}
    </>
  );
}

function Contracts({ onOpen, tick }) {
  const { data: d, error, reload } = useLoad(() => ownerApi.leaseList(), [tick]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!d) return <Loading />;
  if (!d.list.length) return <div className="card empty">ยังไม่มีสัญญาเช่า</div>;
  const st = (l) => (l.status === 'cancelled' ? ['ยกเลิก', 'bk-cancelled'] : l.status === 'ended' ? ['ย้ายออกแล้ว', 'bk-checked_out'] : l.out ? [`ย้ายออก ${th(l.out)}`, 'st-ending'] : l.end && l.end < d.today ? ['ครบสัญญาแล้ว', 'st-ending'] : l.start > d.today ? ['ยังไม่เริ่ม', 'st-trial'] : ['เช่าอยู่', 'st-active']);
  return (
    <div className="card flat tblw"><table className="tbl">
      <thead><tr><th>ห้อง</th><th>ผู้เช่า</th><th>เริ่ม – สิ้นสุด</th><th>ค่าเช่า</th><th>เงินประกัน</th><th>ค้างจ่าย</th><th>สถานะ</th></tr></thead>
      <tbody>{d.list.map((l) => (
        <tr key={l.id} className="click" onClick={() => onOpen(l.id)}>
          <td><button type="button" className="linkb" onClick={(e) => { e.stopPropagation(); onOpen(l.id); }}><b>{l.roomNo}</b></button><div className="muted sm">{l.typeName}</div></td><td>{l.name}<div className="muted sm">{l.phone}</div>{l.line && <span className="pill ch-line">✓ LINE</span>}</td>
          <td>{th(l.start)}<div className="muted sm">{l.end ? 'ถึง ' + th(l.end) : 'ไม่กำหนดสิ้นสุด'}</div></td><td>{money(l.rent)}</td>
          <td>{money(l.deposit.amount)}{l.status === 'active' && l.deposit.amount > 0 && l.deposit.status === 'none' && <div className="sm" style={{ color: '#A35A00' }}>ยังไม่ได้รับ</div>}{l.deposit.status === 'settled' && <div className="muted sm">คืน/หักแล้ว</div>}</td>
          <td>{l.left ? <b style={{ color: 'var(--danger)' }}>{money(l.left)}</b> : '–'}</td><td><span className={'pill ' + st(l)[1]}>{st(l)[0]}</span></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export default function Monthly() {
  const { user } = useAuth(), { reloadOverview } = useOutletContext(), [sp, setSp] = useSearchParams(), admin = can(user, 'admin');
  const tab = sp.get('tab') === 'contracts' ? 'contracts' : 'bills', m = /^\d{4}-\d{2}$/.test(sp.get('m') || '') ? sp.get('m') : todayIso().slice(0, 7);
  const [open, setOpen] = useState(null), [form, setForm] = useState(false), [tick, setTick] = useState(0);
  const refresh = () => { setTick((n) => n + 1); reloadOverview(); };
  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}><h1 className="ph1">ห้องรายเดือน</h1>{admin && <button type="button" className="btn" onClick={() => setForm(true)}>+ ทำสัญญาเช่า</button>}</div>
      <div className="tabs">{[['bills', 'บิลประจำเดือน'], ['contracts', 'สัญญาเช่า']].map(([k, l]) => <a key={k} href="#" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp(k === 'bills' ? {} : { tab: k }); }}>{l}</a>)}</div>
      {tab === 'bills' ? <Bills m={m} setM={(x) => setSp({ m: x })} onOpen={setOpen} refresh={refresh} tick={tick} onNew={admin ? () => setForm(true) : null} /> : <Contracts onOpen={setOpen} tick={tick} />}
      {form && <LeaseForm onClose={() => setForm(false)} onDone={(l) => { setForm(false); refresh(); setOpen(l.id); }} />}
      {open && <LeaseModal id={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </>
  );
}
