// รายละเอียดสัญญาเช่ารายเดือน: ข้อมูลสัญญา บิล รับเงิน ใบเสร็จ เงินประกัน แจ้งย้ายออก ปิดสัญญา
import { useState } from 'react';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Check, KV, Loading, ErrorBox, SlipInput, copyText } from '../../components/ui.jsx';
import { IdPhotoAdd, IdThumbs } from '../../components/IdPhotos.jsx';
import LineLinkBox from '../../components/LineLinkBox.jsx';
import DocPreview from '../../components/DocPreview.jsx';
import { PM, addDays, diffDays, money, payWay, th, thMonth, todayIso } from '../../utils/format.js';
import { STATE, UTIL, billName, billText, itemTxt, meterCalc, num } from '../../utils/lease.js';
import LeaseForm, { AddRows, PayWays } from './LeaseForm.jsx';

const utilTxt = (t) => (t.mode === 'meter' ? `${num(t.rate)} บาท/หน่วย` : t.mode === 'flat' ? `เหมา ${money(t.flat)}/เดือน` : 'ไม่คิด');
export const StatePill = ({ b }) => (b.total < 0 ? <span className="pill bk-checked_out">คืนเงินแล้ว</span> : <span className={'pill ' + STATE[b.state][1]}>{STATE[b.state][0]}{b.state === 'late' && ` ${diffDays(b.due, todayIso())} วัน`}</span>);

export function PayForm({ bill: b, title, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ amount: b.left, method: 'transfer', slip: null }), [busy, setBusy] = useState(false);
  const save = async (e) => { e.preventDefault(); setBusy(true); try { const r = await ownerApi.payBill(b.id, f); toast(r.message); onSaved(r.lease); } catch (x) { toast(x.message, true); } finally { setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div><KV k={billName(b)}>{money(b.total)}</KV>{b.paid > 0 && <KV k="จ่ายแล้ว">{money(b.paid)}</KV>}<KV k={<b>ค้างจ่าย</b>}><b>{money(b.left)}</b></KV></div>
        <Field label="จำนวนเงินที่รับ (บาท)" type="number" min="1" max={b.left} inputMode="numeric" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <PayWays value={f.method} onChange={(method) => setF({ ...f, method })} />
        {f.method !== 'cash' && <SlipInput value={f.slip} onChange={(slip) => setF((o) => ({ ...o, slip }))} label="แนบสลิป (ไม่บังคับ)" />}
        <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : `บันทึกรับเงิน ${money(f.amount)}`}</button>
      </form>
    </Modal>
  );
}

function BillEdit({ bill: b, onClose, run, busy }) {
  const mt = b.items.filter((i) => i.cur != null), rent = b.items.filter((i) => i.k === 'rent');
  const [f, setF] = useState({ due: b.due, rent: rent.length === 1 ? rent[0].amount : null, adds: b.items.filter((i) => i.k === 'add'), ...Object.fromEntries(mt.map((i) => [i.k, { prev: i.prev, cur: i.cur }])) });
  const sum = b.items.filter((i) => !['add'].includes(i.k) && i.cur == null && !(i.k === 'rent' && f.rent != null)).reduce((a, i) => a + i.amount, 0) + (f.rent != null ? +f.rent || 0 : 0) + f.adds.reduce((a, x) => a + (+x.amount || 0), 0) + mt.reduce((a, i) => a + (meterCalc(i.price, f[i.k].prev, f[i.k].cur)?.amount || 0), 0);
  return (
    <Modal title={'แก้' + billName(b)} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => ownerApi.editBill(b.id, f)); }}>
        {f.rent != null && <Field label="ค่าเช่าในบิลนี้ (บาท)" type="number" min="0" required value={f.rent} onChange={(e) => setF({ ...f, rent: e.target.value })} />}
        {mt.map((i) => <div key={i.k} className="f2">{[['prev', 'ครั้งก่อน'], ['cur', 'ล่าสุด']].map(([k, l]) => <Field key={k} label={`มิเตอร์${UTIL[i.k][1]} ${l}`} type="number" step="0.01" min="0" required value={f[i.k][k]} onChange={(e) => setF({ ...f, [i.k]: { ...f[i.k], [k]: e.target.value } })} />)}</div>)}
        <div className="stack-sm"><span className="lbl">รายการเพิ่ม / ส่วนลด (ใส่ติดลบ)</span><AddRows rows={f.adds} onChange={(adds) => setF({ ...f, adds })} /></div>
        <Field label="ครบกำหนดจ่าย" type="date" required value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />
        <KV k={<b>ยอดใหม่</b>}><b>{money(sum)}</b></KV>
        <button className="btn" disabled={busy}>บันทึกบิล</button>
      </form>
    </Modal>
  );
}

// ย้ายออก: มิเตอร์ครั้งสุดท้าย + รายการหัก → ดูสรุป → ปิดสัญญา
function Settle({ l, onClose, run, busy }) {
  const toast = useToast(), t0 = todayIso(), mt = Object.keys(UTIL).filter((k) => l.terms[k].mode === 'meter');
  const [f, setF] = useState({ out: l.out && l.out < t0 ? l.out : t0, water: { cur: '' }, elec: { cur: '' }, adds: [], back: false, method: 'transfer', slip: null });
  const [pv, setPv] = useState(null), [load, setLoad] = useState(false);
  const set = (p) => { setF((o) => ({ ...o, ...p })); setPv(null); };
  const see = async (e) => { e?.preventDefault(); setLoad(true); try { setPv(await ownerApi.leaseOp(l.id, 'settle', { ...f, slip: null, preview: true })); } catch (x) { toast(x.message, true); } finally { setLoad(false); } };
  const p = pv?.plan;
  return (
    <Modal title={`ย้ายออก · ห้อง ${l.roomNo}`} onClose={onClose}>
      <form className="stack" onSubmit={see}>
        <Field label="วันที่ย้ายออก (คืนนั้นเปิดขายรายวันได้)" type="date" required max={t0} min={addDays(l.start, 1)} value={f.out} onChange={(e) => set({ out: e.target.value })} />
        {mt.length > 0 && <div className="f2">{mt.map((k) => <Field key={k} label={`มิเตอร์${UTIL[k][1]}ครั้งสุดท้าย (ก่อนหน้า ${num(l.last[k])})`} type="number" step="0.01" min="0" inputMode="decimal" required value={f[k].cur} onChange={(e) => set({ [k]: { cur: e.target.value } })} />)}</div>}
        <div className="stack-sm"><span className="lbl">ค่าเสียหาย / ค่าทำความสะอาด (ถ้ามี)</span><AddRows rows={f.adds} onChange={(adds) => set({ adds })} hint="เช่น ค่าทำความสะอาด" /></div>
        {!pv && <button className="btn" disabled={load}>{load ? 'กำลังคำนวณ…' : 'ดูสรุปยอด'}</button>}
      </form>
      {pv && <div className="stack" style={{ marginTop: 16 }}>
        <div className="box">
          {pv.arrears.map((a) => <KV key={a.month + a.kind} k={`ค้างบิล ${thMonth(a.month)}`}>{money(a.left)}</KV>)}
          {pv.bill.items.map((i, k) => { const x = itemTxt(i); return <KV key={k} k={<>{x.name}{x.sub && <span className="sm"> · {x.sub}</span>}</>}>{money(i.amount)}</KV>; })}
          <KV k="เงินประกันที่ถือไว้">{money(p.held)}</KV>
          {p.owe > 0 ? <KV k={<b>ผู้เช่ายังต้องจ่ายเพิ่ม</b>}><b style={{ color: 'var(--danger)' }}>{money(p.owe)}</b></KV> : <KV k={<b>คืนเงินผู้เช่า</b>}><b style={{ color: 'var(--brand)' }}>{money(p.refund)}</b></KV>}
        </div>
        {pv.over.amount > 0 && <Check label={`คืนค่าเช่าที่จ่ายล่วงหน้าเลยวันย้ายออก ${pv.over.days} วัน (${money(pv.over.amount)})`} checked={f.back} onChange={async (e) => { const back = e.target.checked; setF({ ...f, back }); setLoad(true); try { setPv(await ownerApi.leaseOp(l.id, 'settle', { ...f, back, slip: null, preview: true })); } catch (x) { toast(x.message, true); } finally { setLoad(false); } }} />}
        {p.refund > 0 && <><PayWays value={f.method} onChange={(method) => setF({ ...f, method })} label="คืนเงินทาง" />{f.method !== 'cash' && <SlipInput value={f.slip} onChange={(slip) => setF((o) => ({ ...o, slip }))} label="แนบสลิปที่โอนคืน (ไม่บังคับ)" />}</>}
        {p.owe > 0 && <p className="muted sm">ปิดสัญญาแล้วยังกด "รับเงิน" ในบิลที่ค้างได้</p>}
        <button type="button" className="btn" disabled={busy || load} onClick={() => run(() => ownerApi.leaseOp(l.id, 'settle', f), `ปิดสัญญาห้อง ${l.roomNo}?\nย้ายออก ${th(f.out)}${p.refund ? ` · คืนเงิน ${money(p.refund)}` : ''}${p.owe ? ` · ยังค้าง ${money(p.owe)}` : ''}\nปิดแล้วแก้กลับไม่ได้`, { danger: true, ok: 'ปิดสัญญา' })}>ปิดสัญญา</button>
      </div>}
    </Modal>
  );
}

function BillCard({ b, l, act, run, busy, user, open }) {
  const toast = useToast(), [on, setOn] = useState(open), alive = l.status !== 'cancelled';
  return (
    <div className="box">
      <button type="button" className="row between lwho" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }} aria-expanded={on} onClick={() => setOn(!on)}>
        <span><b>{billName(b)}</b><span className="muted sm"> · ครบกำหนด {th(b.due)}</span></span>
        <span className="row" style={{ gap: 8 }}><b>{money(b.total)}</b><StatePill b={b} /></span>
      </button>
      {on && <div className="stack-sm">
        <div>{b.items.map((i, k) => { const x = itemTxt(i); return <KV key={k} k={<>{x.name}<span className="sm"> {[x.sub, i.cur != null ? `${x.qty} × ${num(i.price)}` : i.k === 'rent' && i.days !== i.of ? x.qty : ''].filter(Boolean).join(' · ')}</span></>}>{money(i.amount)}</KV>; })}</div>
        {b.pays.map((p) => <div key={p.id} className="row between sm" style={{ gap: 6 }}><span>{p.kind === 'deposit' ? `${payWay(p)} · ${th(p.at)}` : `รับเงิน ${th(p.at)} · ${PM[p.method]}`}{p.slip && <> · <a href={p.slip} target="_blank" rel="noreferrer">ดูสลิป</a></>}</span><span className="row" style={{ gap: 6 }}><b>{money(p.amount)}</b>{can(user, 'admin') && p.kind !== 'deposit' && !b.docs.length && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)', padding: '0 4px' }} disabled={busy} onClick={() => run(() => ownerApi.delBillPay(b.id, p.id), `ลบรายการรับเงิน ${money(p.amount)}?\nใช้เมื่อบันทึกผิดเท่านั้น`, { danger: true, ok: 'ลบ' })}>ลบ</button>}</span></div>)}
        {b.docs.map((d) => <div key={d.no} className="row between sm"><span>ใบเสร็จ {d.no} · {th(d.at)}</span><a href={`/doc/rent-${b.id}/${encodeURIComponent(d.no)}`} target="_blank" rel="noreferrer">เปิด / พิมพ์</a></div>)}
        {alive && <div className="row" style={{ gap: 6 }}>
          {b.left > 0 && can(user, 'payments') && <button type="button" className="btn sm" onClick={() => act({ k: 'pay', b })}>รับเงิน</button>}
          {b.paid > 0 && b.total > 0 && !b.docs.length && can(user, 'docs') && <button type="button" className="btn sec sm" disabled={busy} onClick={() => act({ k: 'doc', b })}>ออกใบเสร็จ</button>}
          {b.total > 0 && l.notify.line && <button type="button" className="btn sec sm" disabled={busy} onClick={() => run(() => ownerApi.sendBill(b.id), `ส่ง${billName(b)} ${money(b.total)} ทาง LINE ให้ ${l.name}?`, { ok: 'ส่ง' })}>ส่งบิลทาง LINE</button>}
          {b.total > 0 && <button type="button" className="btn sec sm" onClick={() => copyText(billText(b, l), toast)}>คัดลอกข้อความบิล</button>}
          {b.kind === 'month' && !b.docs.length && <button type="button" className="btn ghost sm" onClick={() => act({ k: 'bill', b })}>แก้บิล</button>}
          {b.kind === 'month' && l.status === 'active' && !b.pays.length && !b.docs.length && l.bills[0].id === b.id && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => run(() => ownerApi.delBill(b.id), `ลบ${billName(b)} ${money(b.total)}?\nออกใหม่ได้`, { danger: true, ok: 'ลบบิล' })}>ลบบิล</button>}
        </div>}
      </div>}
    </div>
  );
}

export default function LeaseModal({ id, onClose, onChanged }) {
  const { user } = useAuth(), toast = useToast(), confirm = useConfirm(), admin = can(user, 'admin'), t0 = todayIso();
  const { data, error, reload, setData } = useLoad(() => ownerApi.lease(id), [id]);
  const [act, setAct] = useState(null), [busy, setBusy] = useState(false), [f, setF] = useState({}), [doc, setDoc] = useState(null);
  const l = data, back = () => { setAct(null); setF({}); };
  const saved = (x) => { setData(x); back(); onChanged(); };
  const run = async (fn, msg, o) => {
    if (msg && !(await confirm(msg, o))) return;
    setBusy(true);
    try { const r = await fn(); toast(r.message); saved(r.lease); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const openAct = async (a) => {
    if (a.k !== 'doc') { setAct(a); return; }
    setBusy(true);
    try { setDoc({ b: a.b, view: (await ownerApi.issueLeaseDoc(a.b.id, { preview: true })).preview }); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  if (error) return <Modal title="สัญญาเช่า" onClose={onClose}><ErrorBox error={error} onRetry={reload} /></Modal>;
  if (!l) return <Modal title="สัญญาเช่า" onClose={onClose}><Loading /></Modal>;
  const d = l.deposit, live = l.status === 'active', expired = live && !l.out && l.end && l.end < t0;
  if (act?.k === 'pay') return <PayForm bill={act.b} title={`รับเงิน · ห้อง ${l.roomNo}`} onClose={back} onSaved={saved} />;
  if (act?.k === 'bill') return <BillEdit bill={act.b} onClose={back} run={run} busy={busy} />;
  if (act?.k === 'edit') return <LeaseForm lease={l} onClose={back} onDone={saved} />;
  if (act?.k === 'settle') return <Settle l={l} onClose={back} run={run} busy={busy} />;
  if (act?.k === 'dep') return (
    <Modal title={`รับเงินประกัน · ห้อง ${l.roomNo}`} onClose={back}><div className="stack">
      <KV k="เงินประกัน"><b>{money(d.amount)}</b></KV><PayWays value={f.method} onChange={(method) => setF({ ...f, method })} />
      {f.method && f.method !== 'cash' && <SlipInput value={f.slip} onChange={(slip) => setF((o) => ({ ...o, slip }))} label="แนบสลิป (ไม่บังคับ)" />}
      <button type="button" className="btn" disabled={busy || !f.method} onClick={() => run(() => ownerApi.leaseOp(l.id, 'deposit', f))}>บันทึกรับเงินประกัน</button>
    </div></Modal>
  );
  if (act?.k === 'notice') return (
    <Modal title={`แจ้งย้ายออก · ห้อง ${l.roomNo}`} onClose={back}><form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => ownerApi.leaseOp(l.id, 'notice', { out: f.out })); }}>
      <Field label="วันที่จะย้ายออก" type="date" required min={t0} value={f.out || ''} onChange={(e) => setF({ out: e.target.value })} />
      <p className="muted sm">ห้องจะเปิดให้จองรายวันตั้งแต่คืนวันที่ย้ายออก · บิลเดือนที่ย้ายออกคิดค่าเช่าถึงวันนั้น · เมื่อถึงวันจริง กด "ย้ายออก / ปิดสัญญา" เพื่อจดมิเตอร์และคืนเงินประกัน</p>
      <button className="btn" disabled={busy}>บันทึกวันย้ายออก</button>
      {l.out && <button type="button" className="btn sec" disabled={busy} onClick={() => run(() => ownerApi.leaseOp(l.id, 'notice', { out: '' }), `ยกเลิกการแจ้งย้ายออก ${th(l.out)}?\nห้องจะปิดขายรายวันต่อไป`)}>ผู้เช่าอยู่ต่อ (ยกเลิกการแจ้ง)</button>}
    </form></Modal>
  );
  return (
    <Modal title={`ห้อง ${l.roomNo} · ${l.name}`} onClose={onClose} wide>
      <div className="stack">
        {l.status !== 'active' && <div className="banner" style={{ background: 'var(--soft)', margin: 0 }}><b>{l.status === 'ended' ? `ย้ายออกแล้ว ${th(l.out)}` : 'ยกเลิกสัญญาแล้ว'}</b></div>}
        {live && l.out && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0 }}><b>แจ้งย้ายออก {th(l.out)}{l.out < t0 ? ' · เลยวันแล้ว ยังไม่ได้ปิดสัญญา' : ''}</b></div>}
        {expired && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0 }}><b>ครบสัญญาเมื่อ {th(l.end)} · ห้องยังกันไว้ให้ผู้เช่าจนกว่าจะปิดสัญญา</b></div>}
        <div className="grid" style={{ gap: '0 24px' }}>
          <div><KV k="สัญญา">{l.code}</KV><KV k="โทร"><a href={'tel:' + l.phone}>{l.phone}</a></KV>{l.idcard && <KV k="เลขบัตร">{l.idcard}</KV>}{l.email && <KV k="อีเมล">{l.email}</KV>}<KV k="เริ่ม – สิ้นสุด">{th(l.start)} – {l.end ? th(l.end) : 'ไม่กำหนด'}</KV><KV k="ค่าเช่า/เดือน"><b>{money(l.rent)}</b></KV><KV k="ครบกำหนดจ่าย">ทุกวันที่ {l.dueDay}</KV></div>
          <div>{Object.entries(UTIL).map(([k, [n]]) => <KV key={k} k={n}>{utilTxt(l.terms[k])}</KV>)}{l.terms.fees.map((x) => <KV key={x.name} k={x.name}>{money(x.amount)}/เดือน</KV>)}
            <KV k="เงินประกัน">{!d.amount ? 'ไม่มี' : <>{money(d.amount)} · {d.status === 'held' ? 'ถือไว้' : d.status === 'settled' ? `คืน ${money(d.settle.refund)}` : <b style={{ color: '#A35A00' }}>ยังไม่ได้รับ</b>}</>}</KV>
            {d.settle?.slip && <KV k="สลิปคืนเงิน"><a href={d.settle.slip} target="_blank" rel="noreferrer">ดูสลิป</a></KV>}{d.collect?.slip && <KV k="สลิปเงินประกัน"><a href={d.collect.slip} target="_blank" rel="noreferrer">ดูสลิป</a></KV>}</div>
        </div>
        {l.note && <p className="sm" style={{ whiteSpace: 'pre-wrap' }}>{l.note}</p>}
        {live && admin && <div className="row" style={{ gap: 6 }}>
          {d.amount > 0 && d.status === 'none' && <button type="button" className="btn sm" onClick={() => { setF({ method: 'transfer' }); setAct({ k: 'dep' }); }}>รับเงินประกัน</button>}
          <button type="button" className="btn sec sm" onClick={() => setAct({ k: 'edit' })}>แก้ / ต่อสัญญา</button>
          <button type="button" className="btn sec sm" onClick={() => { setF({ out: l.out }); setAct({ k: 'notice' }); }}>{l.out ? 'เปลี่ยนวันย้ายออก' : 'แจ้งย้ายออก'}</button>
          <button type="button" className="btn sec sm" onClick={() => setAct({ k: 'settle' })}>ย้ายออก / ปิดสัญญา</button>
          {l.canCancel && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => run(() => ownerApi.leaseOp(l.id, 'cancel'), `ยกเลิกสัญญาห้อง ${l.roomNo}?\nใช้เมื่อทำสัญญาผิด ห้องจะกลับมาขายรายวันทันที`, { danger: true, ok: 'ยกเลิกสัญญา', cancel: 'ไม่ยกเลิก' })}>ยกเลิกสัญญา</button>}
        </div>}
        <LineLinkBox b={l} busy={busy} run={run} rent />
        <div className="stack-sm"><h3>บิล {l.left > 0 && l.status !== 'cancelled' && <span className="pill st-ending">ค้างรวม {money(l.left)}</span>}</h3>
          {l.bills.map((b, i) => <BillCard key={b.id} b={b} l={l} act={openAct} run={run} busy={busy} user={user} open={i === 0 || b.left > 0} />)}
          {!l.bills.length && <p className="muted">ยังไม่มีบิล</p>}
        </div>
        {admin && <div className="stack-sm"><h3>รูปบัตร / สัญญา</h3>
          <IdThumbs items={l.photos.map((p) => ({ key: p.id, src: p.src }))} disabled={busy} onOpen={(src) => window.open(src, '_blank', 'noopener')} onDel={(pid) => run(() => ownerApi.delLeasePhoto(l.id, pid), 'ลบรูปนี้?', { danger: true, ok: 'ลบ' })} />
          <IdPhotoAdd left={l.photoMax - l.photos.length} disabled={busy} label="+ เพิ่มรูป" onAdd={(v) => run(async () => { let r; for (const photo of v) r = await ownerApi.leaseOp(l.id, 'photos', { photo }); return r; })} />
        </div>}
        <details><summary className="muted sm" style={{ cursor: 'pointer' }}>ประวัติ ({l.hist.length})</summary>{l.hist.map((h, i) => <div key={i} className="sm" style={{ padding: '4px 0' }}><span className="muted">{th(h.at)} {h.time} · {h.by}</span><br />{h.text}</div>)}</details>
      </div>
      {doc && <DocPreview view={doc.view} title={`ใบเสร็จ · ${billName(doc.b)}`} saveLabel="ออกใบเสร็จ" busy={busy} onBack={() => setDoc(null)} onSave={() => run(() => ownerApi.issueLeaseDoc(doc.b.id, {}).then((r) => { setDoc(null); return r; }))} />}
    </Modal>
  );
}
