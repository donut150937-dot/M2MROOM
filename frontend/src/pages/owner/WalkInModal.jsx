// จองหน้าเคาน์เตอร์ (Walk-in / โทรจอง)
// เลือก % มัดจำ (ค่าเริ่มต้นตามตั้งค่าที่พัก) หรือกรอกจำนวนเงินเอง · เลือก "โอนเงิน" แล้วแนบสลิปได้ทันที
// ลูกค้ามาหลังเที่ยงคืน: เลือกเข้าพัก "คืนเมื่อวาน" ได้ · Admin ให้ส่วนลดเป็น % หรือ บาท/ห้อง/คืน ได้
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { ownerApi } from '../../api/endpoints.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Modal, Field, Radios, SlipInput, Check } from '../../components/ui.jsx';
import ExtraForm, { extraAmt, extraCalc } from '../../components/ExtraForm.jsx';
import { OtaPayFields, EMPTY_OTA, otaBody } from '../../components/OtaPay.jsx';
import { ProofAdd, PROOF_MAX } from '../../components/OtaProof.jsx';
import { IdThumbs } from '../../components/IdPhotos.jsx';
import { RefundAccFields, EMPTY_ACC } from '../../components/RefundAcc.jsx';
import { addDays, diffDays, todayIso, money, floorTxt, kdBreak, th } from '../../utils/format.js';

const PCTS = [0, 30, 50, 100];

// preset = รายการจาก OTA {linkId, uid, channel, roomId, roomNo, start, end} → บันทึกเป็นการจอง
export default function WalkInModal({ onClose, onCreated, preset }) {
  const ota = preset ? preset.linkId + ':' + preset.uid : '';
  const toast = useToast(), confirm = useConfirm();
  const ctx = useOutletContext() || {};
  const defPct = ctx.ov?.tenant?.depositPct ?? 100;
  const { user } = useAuth();
  const isAdmin = can(user, 'admin');
  const d = todayIso(), yday = addDays(d, -1);
  // หลังเที่ยงคืนถึงเวลาปิดรับจองข้ามคืนที่ Admin ตั้ง (ไม่ตั้ง = ก่อน 06:00) → ตั้งค่าเริ่มต้นเป็นคืนเมื่อวาน
  const nowHm = new Date().toTimeString().slice(0, 5), lateNow = nowHm < (ctx.ov?.tenant?.lateUntil || '06:00');
  const [f, setF] = useState({ ci: preset?.start || (lateNow ? yday : d), co: preset?.end || (lateNow ? d : addDays(d, 1)), fname: '', lname: '', phone: '', email: '', guests: 2, note: preset ? 'จองผ่าน ' + preset.channel : '', pm: 'transfer', slip: null });
  const [dep, setDep] = useState({ mode: 'pct', pct: preset ? 0 : defPct, amt: '' }); // mode: pct = คิดจาก % · amt = กรอกจำนวนเงินเอง
  const [types, setTypes] = useState(null);
  const [kd, setKd] = useState(null); // { label, items } เงินประกันต่อห้อง จากตั้งค่าที่พัก
  const [kdOn, setKdOn] = useState(false);
  const [acc, setAcc] = useState(EMPTY_ACC); // บัญชีโอนคืนเงินประกัน (ไม่บังคับ)
  const [disc, setDisc] = useState({ type: '', value: '' }); // type: '' ไม่มี · pct = % · night = บาท/ห้อง/คืน
  const [menu, setMenu] = useState([]), [exs, setExs] = useState([]), [exOpen, setExOpen] = useState(false); // รายการเสริม (Admin)
  const [sel, setSel] = useState([]);
  const [ob, setOb] = useState({ ...EMPTY_OTA, channel: isAdmin && preset ? preset.channel : '' }), [chs, setChs] = useState([]); // จองมาจาก OTA (Admin): ยอดที่ลูกค้าจ่าย / ที่พักได้รับ
  const [proofs, setProofs] = useState([]), [zoom, setZoom] = useState(null); // หลักฐานราคาจาก OTA (แยกจากสลิป)
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  useEffect(() => {
    setSel([]); setTypes(null);
    if (f.co <= f.ci) return;
    ownerApi.availability(f.ci, f.co, ota).then((r) => {
      setTypes(r.types); setKd(r.keyDeposit || null); setMenu(r.extras || []); setChs(r.otaChannels || []);
      if (preset && r.types.some((t) => t.free.some((n) => n.id === preset.roomId))) setSel([preset.roomId]);
    }).catch((x) => toast(x.message, true));
  }, [f.ci, f.co, toast, ota]); // eslint-disable-line react-hooks/exhaustive-deps

  const sysSub = (types || []).reduce((a, t) => a + t.free.filter((n) => sel.includes(n.id)).length * t.total, 0);
  const nights = Math.max(0, diffDays(f.ci, f.co));
  const sub = ob.channel && sel.length ? Math.max(0, Math.round(+ob.gross || 0)) : sysSub; // จาก OTA = ราคาที่ขายใน OTA
  const dv = Math.max(0, +disc.value || 0);
  const discAmt = ob.channel || !disc.type || !dv ? 0 : Math.min(sub, disc.type === 'pct' ? Math.round((sub * Math.min(100, dv)) / 100) : Math.round(dv) * nights * sel.length);
  // รายการเสริมผูกกับห้องที่ขอ · เอาห้องออก = ไม่นับรายการของห้องนั้น
  const selRooms = (types || []).flatMap((t) => t.free.filter((n) => sel.includes(n.id)).map((n) => ({ id: n.id, name: 'ห้อง ' + n.number, sub: t.name })));
  const exOn = exs.filter((x) => sel.includes(x.room)), exOff = exs.length - exOn.length;
  const extSum = exOn.reduce((a, x) => a + extraAmt(x, nights), 0);
  const viaOta = ob.channel && ob.mode === 'prepaid' ? sub : 0; // จ่ายผ่าน OTA แล้ว ไม่ต้องเก็บอีก
  const total = sub - discAmt + extSum - viaOta; // ที่ต้องเก็บเอง: ค่าห้องหลังหักส่วนลด + รายการเสริม
  const roomWord = viaOta ? 'รายการเสริม' : extSum ? 'ค่าห้อง + รายการเสริม' : 'ค่าห้อง';
  const pctOptions = [...new Set([...PCTS, defPct])].sort((a, b) => a - b);
  const nRooms = Math.max(1, sel.length);
  const kdAmt = (kd?.items || []).reduce((a, i) => a + (i.per === 'booking' ? i.unit : i.unit * nRooms), 0);
  const kdTake = kdOn && kdAmt > 0 && total + viaOta > 0;
  // ฐานคิด % = ค่าห้อง + เงินประกัน (ถ้ารับพร้อมกัน) เช่น 1,200 + 200 = 1,400 → 50% = 700
  const base = total + (kdTake ? kdAmt : 0);
  const want = Math.min(base, Math.max(0, dep.mode === 'pct' ? Math.round((base * (+dep.pct || 0)) / 100) : +dep.amt || 0));
  // ยังไม่รับเงินเลย (0) = ยังไม่เก็บเงินประกัน → ค้างจ่ายทั้งค่าห้องและเงินประกัน
  // ถ้ารับเงิน: เก็บเงินประกันให้ครบก่อน ที่เหลือเป็นค่าห้อง (ยอดต่ำสุด = เงินประกัน)
  const kdGet = kdTake && want > 0;
  const recv = kdGet ? Math.max(kdAmt, want) : want;
  const paid = recv - (kdGet ? kdAmt : 0); // ส่วนที่เป็นค่าห้อง
  const owe = total - paid + (kdAmt > 0 && !kdGet ? kdAmt : 0); // ค้างจ่ายทั้งหมด
  const pctNow = base ? Math.round((recv / base) * 100) : +dep.pct || 0;

  const submit = async (e) => {
    e.preventDefault();
    if (recv > 0 && f.pm === 'transfer' && !f.slip && !(await confirm('ยังไม่ได้แนบสลิปการโอน — สร้างการจองต่อเลยไหม?\n(แนบภายหลังได้ที่แท็บการชำระเงิน)', { ok: 'สร้างการจองต่อ' }))) return;
    if (ob.channel && !proofs.length && !(await confirm(`ยังไม่ได้แนบหลักฐานราคาจาก ${ob.channel} — สร้างการจองต่อเลยไหม?\n(แนบภายหลังได้ในหน้าการจอง)`, { ok: 'สร้างการจองต่อ' }))) return;
    setBusy(true);
    try {
      const r = await ownerApi.createBooking({ ...f, ota, otaPay: otaBody(ob), otaFiles: ob.channel ? proofs : [], roomIds: sel, paid, kdPay: kdGet, discount: discAmt ? { type: disc.type, value: dv } : null, extras: exOn, refundAcc: kdAmt > 0 && (acc.bank || acc.no || acc.name) ? acc : null, slip: recv > 0 && f.pm === 'transfer' ? f.slip : null });
      toast(r.message); onCreated(r.id);
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <Modal title={preset ? `บันทึกการจองจาก ${preset.channel} · ห้อง ${preset.roomNo}` : 'จองหน้าเคาน์เตอร์ (Walk-in / โทรจอง)'} onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        {preset && <p className="muted sm">กรอกชื่อและเบอร์แขกจากแอป {preset.channel} · {isAdmin ? `ใส่ยอดที่ลูกค้าจ่ายและยอดที่ที่พักได้รับในช่องด้านล่าง` : `ค่าห้องคิดตามราคาในระบบนี้ อาจไม่ตรงกับที่ขายใน ${preset.channel}`}{types && !types.some((t) => t.free.some((n) => n.id === preset.roomId)) && <b style={{ color: 'var(--danger)' }}> · ห้อง {preset.roomNo} ไม่ว่างช่วงนี้ เลือกห้องอื่นให้แขก</b>}</p>}
        <div className="grid">
          <Field label="วันเข้าพัก" type="date" value={f.ci} onChange={(e) => setF({ ...f, ci: e.target.value, co: f.co <= e.target.value ? addDays(e.target.value, 1) : f.co })} required />
          <Field label="วันออก" type="date" value={f.co} min={addDays(f.ci, 1)} onChange={set('co')} required />
          <Field label="จำนวนผู้เข้าพัก" type="number" min={1} value={f.guests} onChange={set('guests')} />
        </div>
        <div className="chips" style={{ marginTop: -6 }}>
          <button type="button" className={'chip' + (f.ci === d ? ' on' : '')} onClick={() => setF({ ...f, ci: d, co: f.co <= d ? addDays(d, 1) : f.co })}>เข้าพักคืนนี้ ({th(d)})</button>
          <button type="button" className={'chip' + (f.ci === yday ? ' on' : '')} onClick={() => setF({ ...f, ci: yday, co: d })}>คืนเมื่อวาน · มาหลังเที่ยงคืน ({th(yday)} – {th(d)})</button>
        </div>
        {f.ci < d && <div className="muted sm" style={{ marginTop: -6 }}>วันเข้าพักเป็นวันที่ผ่านมาแล้ว — ใช้กรณีลูกค้ามาหลังเที่ยงคืน (นับเป็นคืนก่อนหน้า) หรือบันทึกย้อนหลัง</div>}
        <div className="stack-sm"><span className="lbl">เลือกห้องที่ว่าง</span>
          {!types ? <span className="muted">กำลังโหลด…</span> : types.map((t) => (
            <div key={t.id}><div className="muted sm">{t.name} · {money(t.total)} / ห้อง · {t.capacity} ท่าน</div>
              <div className="rchips" style={{ marginTop: 4 }}>
                {t.free.length ? t.free.map((n) => <button type="button" key={n.id} className={'rchip' + (sel.includes(n.id) ? ' on' : '')} onClick={() => setSel((s) => (s.includes(n.id) ? s.filter((x) => x !== n.id) : [...s, n.id]))}><b>{n.number}</b>{n.floor && <small>{floorTxt(n.floor)}</small>}</button>) : <span className="muted sm">เต็ม</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="grid">
          <Field label="ชื่อ" value={f.fname} onChange={set('fname')} required autoComplete="off" />
          <Field label="นามสกุล (ไม่บังคับ)" value={f.lname} onChange={set('lname')} autoComplete="off" />
          <Field label="เบอร์โทร" type="tel" value={f.phone} onChange={set('phone')} required />
          <Field label="อีเมล (ไม่บังคับ)" type="email" value={f.email} onChange={set('email')} />
        </div>

        {isAdmin && chs.length > 0 && <div className="box">
          <b>จองมาจากเว็บจอง (OTA) ?</b>
          <OtaPayFields value={ob} channels={chs} onChange={(v) => { if (v.channel && !ob.channel) { setDep({ mode: 'pct', pct: 0, amt: '' }); setDisc({ type: '', value: '' }); } setOb(v); }} />
          {ob.channel && <div className="stack-sm"><div className="row between"><span className="lbl">หลักฐานราคาจาก {ob.channel} (แยกจากสลิป · ลูกค้าไม่เห็น)</span>{!proofs.length && <span className="pill st-ending">ยังไม่ได้แนบ</span>}</div>
            <IdThumbs name="หลักฐานราคา" items={proofs.map((src, k) => ({ key: k, src }))} onOpen={setZoom} onDel={(k) => setProofs(proofs.filter((_, i) => i !== k))} />
            <ProofAdd left={PROOF_MAX - proofs.length} onAdd={(v) => setProofs((o) => [...o, ...v].slice(0, PROOF_MAX))} /></div>}
        </div>}

        <div className="box">
          <div className="kv"><span>ค่าห้อง{nights > 0 && sel.length > 0 ? ` (${sel.length} ห้อง × ${nights} คืน)` : ''}</span><span>{money(sub)}</span></div>
          {isAdmin && !ob.channel && <div className="stack-sm">
            <span className="lbl">ส่วนลด (เฉพาะ Admin)</span>
            <div className="chips">
              {[['', 'ไม่มีส่วนลด'], ['pct', 'ลดเป็น %'], ['night', 'ลดบาท / ห้อง / คืน']].map(([k, l]) => <button type="button" key={k} className={'chip' + (disc.type === k ? ' on' : '')} onClick={() => setDisc({ type: k, value: k === disc.type ? disc.value : '' })}>{l}</button>)}
            </div>
            {disc.type && <div className="grid">
              <Field label={disc.type === 'pct' ? 'ลด (%)' : 'ลด (บาท ต่อห้อง ต่อคืน)'} type="number" min={0} max={disc.type === 'pct' ? 100 : undefined} value={disc.value} onChange={(e) => setDisc({ ...disc, value: e.target.value })} placeholder={disc.type === 'pct' ? 'เช่น 10' : 'เช่น 100'} autoFocus />
              <div className="kv" style={{ alignSelf: 'end', paddingBottom: 10 }}><span>ส่วนลด{disc.type === 'night' && dv > 0 && sel.length > 0 ? ` (${money(dv)} × ${sel.length} ห้อง × ${nights} คืน)` : ''}</span><b style={{ color: 'var(--danger)' }}>-{money(discAmt)}</b></div>
            </div>}
          </div>}
          {discAmt > 0 && <div className="kv"><b>ค่าห้องหลังหักส่วนลด</b><b>{money(sub - discAmt)}</b></div>}
          {exOn.map((x, k) => <div key={k} className="kv"><span>+ {x.name}{x.qty > 1 ? ' × ' + x.qty : ''} <span className="muted sm">{[selRooms.find((z) => z.id === x.room)?.name, extraCalc(x, nights)].filter(Boolean).join(' · ')}</span> <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: '0 4px', color: 'var(--danger)' }} onClick={() => setExs(exs.filter((y) => y !== x))}>เอาออก</button></span><span>{money(extraAmt(x, nights))}</span></div>)}
          {exOff > 0 && <span className="sm" style={{ color: '#A35A00' }}>รายการเสริม {exOff} รายการเป็นของห้องที่ไม่ได้เลือกแล้ว จะไม่ถูกบันทึก</span>}
          {isAdmin && (exOpen && sel.length > 0 ? <ExtraForm menu={menu} nights={nights} rooms={selRooms} onAdd={(xs) => { setExs([...exs, ...xs]); setExOpen(false); }} onClose={() => setExOpen(false)} />
            : <button type="button" className="btn sec sm" style={{ justifySelf: 'start' }} disabled={!sel.length} onClick={() => setExOpen(true)}>+ เพิ่มรายการเสริม{!sel.length && ' (เลือกห้องก่อน)'}</button>)}
          {kdAmt > 0 && <div className="stack-sm">
            <Check label={`รับ${kd.label}พร้อมกัน ${money(kdAmt)}`} checked={kdOn} onChange={(e) => setKdOn(e.target.checked)} />
            <span className="muted sm">{kdBreak(kd.items, nRooms)} · ไม่ติ๊ก = เก็บตอนเช็คอินตามปกติ</span>
            <details open={!!(acc.bank || acc.no)}><summary className="sm" style={{ cursor: 'pointer', fontWeight: 600 }}>บัญชีสำหรับโอนคืน{kd.label} (ไม่บังคับ · กรอกภายหลังได้)</summary>
              <div style={{ marginTop: 6 }}><RefundAccFields value={acc} onChange={setAcc} /></div>
            </details>
          </div>}
          {viaOta > 0 && <div className="kv" style={{ color: 'var(--brand)' }}><b>ลูกค้าจ่ายผ่าน {ob.channel} แล้ว</b><b>-{money(viaOta)}</b></div>}
          <div className="row between" style={{ borderTop: '1px dashed var(--line)', paddingTop: 8 }}><b>{viaOta ? 'ที่ต้องเก็บเอง' : 'ยอดรวม'}{kdTake ? ` (${roomWord} + ${kd.label})` : ''}</b><b style={{ fontSize: 20 }}>{money(base)}</b></div>
          {base > 0 && <><span className="lbl">มัดจำ / รับชำระตอนนี้ (คิด % จากยอดรวม)</span>
          <div className="chips">
            {pctOptions.map((p) => (
              <button type="button" key={p} className={'chip' + (dep.mode === 'pct' && +dep.pct === p ? ' on' : '')} onClick={() => setDep({ mode: 'pct', pct: p, amt: '' })}>
                {p === 0 ? 'ยังไม่รับ' : p === 100 ? 'ชำระเต็ม 100%' : p + '%'}{p === defPct && p !== 0 && p !== 100 ? ' (ตามตั้งค่า)' : ''}
              </button>
            ))}
          </div>
          <div className="grid">
            <Field label="มัดจำ (%)" type="number" min={0} max={100} value={dep.mode === 'pct' ? dep.pct : pctNow} onChange={(e) => setDep({ mode: 'pct', pct: Math.min(100, Math.max(0, +e.target.value || 0)), amt: '' })} />
            <Field label="หรือกรอกจำนวนเงิน (บาท)" type="number" min={0} max={base || undefined} value={dep.mode === 'amt' ? dep.amt : recv || ''} placeholder="0" onChange={(e) => setDep({ ...dep, mode: 'amt', amt: e.target.value })} />
          </div>
          <div className="kv"><b>รับตอนนี้</b><b style={{ color: 'var(--brand)', fontSize: 18 }}>{money(recv)}{` (${pctNow}%)`}</b></div></>}
          {kdGet && <div className="muted sm" style={{ textAlign: 'right' }}>= {kd.label} {money(kdAmt)} + {roomWord} {money(paid)}{want < kdAmt ? ` · ยอดต่ำสุดคือ${kd.label}` : ''}</div>}
          <div className="kv" style={owe > 0 ? { color: '#A35A00', fontWeight: 600 } : undefined}><span>ค้างจ่าย ชำระตอนเช็คอิน</span><span>{money(owe)}</span></div>
          {owe > 0 && kdAmt > 0 && !kdGet && <div className="muted sm" style={{ textAlign: 'right' }}>= {roomWord} {money(total - paid)} + {kd.label} {money(kdAmt)}{kdTake ? ' · ยังไม่รับเงิน จึงยังไม่เก็บ' + kd.label : ''}</div>}
          {recv > 0 && <>
            <span className="lbl">ช่องทางชำระ</span>
            <Radios name="wpm" value={f.pm} onChange={set('pm')} options={[['transfer', 'โอนเงิน'], ['cash', 'เงินสด'], ['card', 'บัตร']]} />
            {f.pm === 'transfer' && <SlipInput value={f.slip} onChange={(v) => setF({ ...f, slip: v })} label="แนบสลิปการโอน" />}
          </>}
        </div>
        <button className="btn" disabled={busy || !sel.length}>สร้างการจอง {sel.length ? sel.length + ' ห้อง' : ''}{recv > 0 ? ` · รับ ${money(recv)}` : ''}</button>
      </form>
      {zoom && <Modal title={'หลักฐานราคาจาก ' + ob.channel} onClose={() => setZoom(null)}><img src={zoom} alt="หลักฐานราคา" style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }} /></Modal>}
    </Modal>
  );
}
