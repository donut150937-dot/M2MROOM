// สรุปเงินรายวัน: วันนี้รับเงินเท่าไร จากการจองไหน เงินสด/โอน/บัตร คืนลูกค้าเท่าไร เหลือเข้าที่พักสุทธิเท่าไร
import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox, Icon, Modal } from '../../components/ui.jsx';
import { th, thShort, money, money2, addDays, parse, PM, hhmm } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';
import BookingModal from './BookingModal.jsx';
import LeaseModal from './LeaseModal.jsx';

const WD_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const WAY = { cash: 'เงินสด', transfer: 'เงินโอน / พร้อมเพย์', card: 'บัตรเครดิต/เดบิต' };
const OUT = { dep: 'คืนเงินประกัน', cancel: 'ยกเลิกการจอง · คืนเงิน', over: 'คืนเงินที่ชำระเกิน', settle: 'ปิดสัญญา · คืนผู้เช่า' };
// รายละเอียดของแถว: ค่าอะไรเท่าไร
function whatTxt(x, out) {
  if (out) return OUT[x.what] + (x.room && x.dep ? ` (ค่าห้อง ${money(x.room)} + ${x.depName} ${money(x.dep)})` : '');
  const room = x.kind === 'lease' ? x.what : x.extras ? 'ค่าห้อง/รายการเสริม' : 'ค่าห้อง';
  return (x.what === 'web' ? 'จองผ่านเว็บ · ' : '') + (x.room && x.dep ? `${room} ${money(x.room)} + ${x.depName} ${money(x.dep)}` : x.dep ? x.depName : room) + (x.cancelled ? ' · ยกเลิกภายหลัง' : '');
}
const byTxt = (x, out) => (x.by ? `${out ? 'คืน' : x.what === 'web' ? 'ยืนยันสลิป' : 'รับ'}โดย ${x.by}` : '');
// เงินเข้าจริงวันถัดไป (หลังเที่ยงคืน) แต่นับเป็นวันเช็คอิน / จ่ายคนละวันกับคืนที่เข้าพัก → บอกไว้
const stayTxt = (x, day) => (x.paidOn ? `เงินเข้าจริง ${thShort(x.paidOn)} (หลังเที่ยงคืน)` : x.stay && x.stay !== day ? `เข้าพักคืนวันที่ ${thShort(x.stay)}` : '');
// หัวกลุ่ม: แยกค่าห้องกับเงินประกัน
const splitTxt = (w) => (w.roomIn && w.depIn ? `ค่าห้อง ${money(w.roomIn)} + เงินประกัน ${money(w.depIn)}` : w.depIn ? 'เงินประกันทั้งหมด' : 'ค่าห้องทั้งหมด');
const nameTxt = (x) => (x.kind === 'lease' ? 'รายเดือน' : x.code) + ' · ' + x.name;

function Row({ x, out, day, onOpen, onSlip, amount, sub }) {
  return (
    <div className="cashrow">
      <span className="muted sm">{x.time || '–'}</span>
      <div>
        <button type="button" className="lnk" onClick={() => onOpen(x)}>{nameTxt(x)}</button>
        <div className="muted sm">{[x.rooms && 'ห้อง ' + x.rooms, sub || whatTxt(x, out), out && PM[x.method], byTxt(x, out)].filter(Boolean).join(' · ')}{(!out || x.paidOn) && stayTxt(x, day) && <> · <b className="cashstay">{stayTxt(x, day)}</b></>}{x.slip && <span className="noprint"> · <button type="button" className="lnk sm" onClick={() => onSlip(x.slip)}>ดูสลิป</button></span>}</div>
      </div>
      <b style={out ? { color: 'var(--danger)' } : undefined}>{amount ?? (out ? '-' : '') + money(x.amount)}</b>
    </div>
  );
}

function toCsv(c) {
  const line = (x, k) => [c.day, x.time, k > 0 ? 'รับ' : 'คืน', PM[x.method] || x.method, x.kind === 'lease' ? 'รายเดือน' : 'รายวัน', x.code, x.name, x.rooms, whatTxt(x, k < 0), k * x.room, k * x.dep, k * x.amount, x.by, x.stay || '', x.paidOn || c.day];
  return [
    ['วันที่', 'เวลา', 'รับ/คืน', 'วิธี', 'ประเภท', 'รหัส', 'ชื่อ', 'เลขห้อง', 'รายการ', 'ค่าห้อง', 'เงินประกัน', 'รวม', 'ผู้ทำรายการ', 'คืนที่เข้าพัก', 'เงินเข้า/ออกจริงวันที่'],
    ...c.ins.map((x) => line(x, 1)), ...c.outs.map((x) => line(x, -1)),
    [], ['สรุป', '', '', '', '', '', '', '', '', 'รับ', 'คืน', 'สุทธิ'],
    ...c.ways.filter((w) => w.nIn || w.nOut || w.key !== 'card').map((w) => [WAY[w.key], '', '', '', '', '', '', '', '', w.in, w.out, w.in - w.out]),
    ['รวมทั้งวัน', '', '', '', '', '', '', '', '', c.totals.in, c.totals.out, c.totals.net],
    ['ค่าห้อง', '', '', '', '', '', '', '', '', c.totals.roomIn, c.totals.roomOut, c.totals.roomIn - c.totals.roomOut],
    ['เงินประกัน (ต้องคืนลูกค้า)', '', '', '', '', '', '', '', '', c.totals.depIn, c.totals.depOut, c.totals.depIn - c.totals.depOut],
    ...(c.ota.length ? [[], ['จ่ายผ่าน OTA (ไม่รวมในยอดด้านบน)', '', '', 'ช่องทาง', '', 'รหัส', 'ชื่อ', 'เลขห้อง', '', 'ลูกค้าจ่าย', '', ...(c.full ? ['ที่พักได้รับ'] : [])], ...c.ota.map((x) => ['', x.time, '', x.via, '', x.code, x.name, x.rooms, '', x.gross, '', ...(c.full ? [x.net ?? 'ยังไม่ระบุ'] : [])])] : []),
  ];
}

export default function CashDay() {
  const toast = useToast();
  const { user } = useAuth();
  const { ov } = useOutletContext();
  const [sp, setSp] = useSearchParams();
  const q = sp.get('d') || '';
  const { data: c, error, reload } = useLoad(() => ownerApi.cash(q), [q]);
  const [open, setOpen] = useState(null), [slip, setSlip] = useState(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!c) return <Loading />;
  const go = (d) => setSp(d === c.today ? {} : { d });
  // เปิดรายการได้เฉพาะผู้มีสิทธิ์ดูการจอง / ห้องรายเดือน
  const openRow = (x) => (can(user, x.kind === 'lease' ? 'leases' : 'bookings_view') ? setOpen(x) : toast('ไม่มีสิทธิ์เปิดดูรายการนี้', true));
  const p = { day: c.day, onOpen: openRow, onSlip: setSlip }, t = c.totals, isToday = c.day === c.today, day = isToday ? 'วันนี้' : 'วันนั้น';
  const ways = c.ways.filter((w) => w.key !== 'card' || w.nIn || w.nOut), inWay = (w) => c.ins.filter((x) => w.methods.includes(x.method));
  const empty = !c.ins.length && !c.outs.length && !c.ota.length;
  return (
    <div className="cashpage">
      <div className="row between" style={{ marginBottom: 14 }}>
        <div><h1 className="ph1">สรุปเงินรายวัน</h1><span className="muted">วัน{WD_FULL[parse(c.day).getDay()]}ที่ {th(c.day)}<span className="printonly"> · {ov.tenant.name} · พิมพ์ {hhmm(new Date())} น. โดย {user.name || user.email}</span></span></div>
        <div className="row noprint" style={{ gap: 8 }}>
          <button className="btn sec" onClick={() => (empty ? toast('ไม่มีรายการในวันนี้', true) : downloadCsv('cash_' + c.day, toCsv(c)))}><Icon name="download" /> CSV</button>
          <button className="btn" onClick={() => window.print()}>พิมพ์</button>
        </div>
      </div>
      {c.full && <div className="row noprint" style={{ gap: 6, marginBottom: 14 }}>
        <button className="btn sec sm" aria-label="วันก่อน" onClick={() => go(addDays(c.day, -1))}>←</button>
        <input type="date" value={c.day} max={c.today} onChange={(e) => e.target.value && go(e.target.value)} aria-label="วันที่" style={{ width: 170 }} />
        <button className="btn sec sm" aria-label="วันถัดไป" disabled={isToday} onClick={() => go(addDays(c.day, 1))}>→</button>
        {!isToday && <button className="btn ghost sm" onClick={() => setSp({})}>วันนี้</button>}
      </div>}
      {!c.full && !isToday && <div className="noprint" style={{ marginBottom: 14 }}><button className="btn sec sm" onClick={() => setSp({})}>กลับไปวันนี้</button></div>}
      <div className="stack">
        <div className="card stack">
          <div className="kpi"><span className="muted">{isToday ? 'วันนี้' : thShort(c.day)} เงินเข้าที่พักสุทธิ</span><span className="v" style={{ fontSize: 36, color: t.net < 0 ? 'var(--danger)' : 'var(--brand)' }}>{money(t.net)}</span><span className="muted sm">รับ {money(t.in)} ({c.ins.length} รายการ) − คืนลูกค้า {money(t.out)} ({c.outs.length} รายการ)</span></div>
          <div className="grid-s">
            <div className="box kpi"><span className="muted">ค่าห้อง{c.ins.some((x) => x.extras && x.room) && ' / รายการเสริม'}</span><span className="v">{money(t.roomIn - t.roomOut)}</span><span className="muted sm">{t.roomOut > 0 ? `รับ ${money(t.roomIn)} − คืน ${money(t.roomOut)}` : 'เงินของที่พัก'}</span></div>
            <div className="box kpi"><span className="muted">เงินประกัน</span><span className="v">{money(t.depIn - t.depOut)}</span><span className="muted sm">รับ {money(t.depIn)} − คืน {money(t.depOut)} · เงินของลูกค้า ไม่ใช่รายได้</span></div>
          </div>
          {!empty && <table className="cashtbl">
            <thead><tr><th scope="col">รับทาง</th><th scope="col">ค่าห้อง</th><th scope="col">เงินประกัน</th><th scope="col">คืนลูกค้า</th><th scope="col">คงเหลือ</th></tr></thead>
            <tbody>{ways.map((w) => <tr key={w.key}><th scope="row">{WAY[w.key]}</th><td>{money(w.roomIn)}</td><td>{money(w.depIn)}</td><td>{money(-w.out)}</td><td><b>{money(w.in - w.out)}</b></td></tr>)}</tbody>
            <tfoot><tr><th scope="row">รวม</th><td>{money(t.roomIn)}</td><td>{money(t.depIn)}</td><td>{money(-t.out)}</td><td>{money(t.net)}</td></tr></tfoot>
          </table>}
          {ways.filter((w) => w.in < w.out).map((w) => <span key={w.key} className="sm">{WAY[w.key]}ติดลบ เพราะ{day}คืนลูกค้า {money(w.out)} มากกว่าที่รับเข้ามา {money(w.in)} · เงินที่คืนมักเป็นเงินประกันที่รับไว้ตั้งแต่วันก่อน</span>)}
          {t.lease > 0 && <span className="muted sm">ในยอดรับ เป็นของห้องรายเดือน {money(t.lease)}</span>}
        </div>
        {empty && <div className="card empty">{day}ยังไม่มีการรับหรือคืนเงิน</div>}
        {ways.filter((w) => w.nIn).map((w) => (
          <div key={w.key} className="card"><div className="row between cashhd"><span><b>{WAY[w.key]}</b> <span className="muted sm">{splitTxt(w)}</span></span><b>รับ {money(w.in)}</b></div>{inWay(w).map((x, i) => <Row key={i} x={x} {...p} />)}</div>
        ))}
        {c.outs.length > 0 && <div className="card"><div className="row between cashhd"><span><b>เงินที่คืนลูกค้า</b> <span className="muted sm">{t.roomOut && t.depOut ? `ค่าห้อง ${money(t.roomOut)} + เงินประกัน ${money(t.depOut)}` : t.depOut ? 'เงินประกันทั้งหมด' : 'ค่าห้องทั้งหมด'}</span></span><b style={{ color: 'var(--danger)' }}>-{money(t.out)}</b></div>{c.outs.map((x, i) => <Row key={i} x={x} out {...p} />)}</div>}
        {c.ota.length > 0 && <div className="card">
          <div className="row between cashhd"><b>จ่ายผ่าน OTA</b><span className="muted sm">OTA โอนให้ที่พักทีหลัง · ไม่รวมในยอดด้านบน</span></div>
          {c.ota.map((x, i) => <Row key={i} x={x} {...p} sub={`${x.via} · ลูกค้าจ่าย ${money(x.gross)}`} amount={!c.full ? money(x.gross) : x.net == null ? 'ยังไม่ระบุยอด' : money2(x.net)} />)}
        </div>}
        {c.moved.length > 0 && <div className="card">
          <div className="row between cashhd"><span><b>หลังเที่ยงคืน · นับเป็นของวันที่ {thShort(addDays(c.day, -1))} แล้ว</b> <span className="muted sm">ลูกค้าเช็คอินคืนนั้น · ไม่รวมในยอดด้านบน</span></span>{(c.full || c.min < c.day) && <button type="button" className="btn sec sm noprint" onClick={() => go(addDays(c.day, -1))}>ดูวันที่ {thShort(addDays(c.day, -1))}</button>}</div>
          {c.moved.map((x, i) => <Row key={i} x={x} out={x.out} {...p} day={x.stay} amount={<span className="muted">{x.out ? '-' : ''}{money(x.amount)}</span>} />)}
        </div>}
        {c.waits.length > 0 && <div className="card" style={{ borderColor: 'var(--amber)' }}>
          <div className="row between cashhd"><b>ยกเลิกแล้ว · ยังไม่ได้บันทึกคืนเงิน</b><span className="muted sm">เปิดการจองแล้วกด “บันทึกการคืนเงิน”</span></div>
          {c.waits.map((x, i) => <Row key={i} x={x} {...p} sub={`ยกเลิก ${th(x.at)}${x.claim ? ' · มีสลิปที่ยังไม่ได้ยืนยัน' : ''}`} amount={money(x.amount)} />)}
        </div>}
        {c.old.length > 0 && <div className="card noprint">
          <div className="row between cashhd"><b>ไม่นับในยอด: การจองที่ยกเลิก</b><span className="muted sm">ยังไม่ได้ระบุว่าคืนเงินอย่างไร</span></div>
          {c.old.map((x, i) => <Row key={i} x={x} {...p} sub="ถ้ามีเงินเข้าจริง เปิดการจองแล้วกด “บันทึกการคืนเงิน” ยอดของวันจะปรับให้" amount={<span className="muted">{money(x.amount)}</span>} />)}
        </div>}
        <p className="muted sm noprint">นับตามวันที่บันทึกรับ/คืนเงิน · ลูกค้าที่เช็คอินคืนก่อนแล้วจ่ายหลังเที่ยงคืน (ก่อน 06:00 น.) นับเป็นวันที่เช็คอิน · รวมห้องรายเดือน · จองผ่านเว็บนับวันที่ยืนยันสลิป · รายการก่อนมีหน้านี้อาจไม่มีเวลาและชื่อผู้รับ{c.full && <> · <Link to="/app/dashboard">ดูรายได้</Link></>}</p>
        <div className="printonly cashsign"><span>ผู้ส่งยอด ....................................</span><span>ผู้รับยอด ....................................</span></div>
      </div>
      {slip && <Modal title="สลิป" onClose={() => setSlip(null)}><img src={slip} alt="สลิป" style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }} /></Modal>}
      {open?.kind === 'booking' && <BookingModal id={open.id} onClose={() => setOpen(null)} onChanged={() => reload({ silent: true })} />}
      {open?.kind === 'lease' && <LeaseModal id={open.id} onClose={() => setOpen(null)} onChanged={() => reload({ silent: true })} />}
    </div>
  );
}

