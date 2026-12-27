// รายได้บนหน้าภาพรวม: รายวัน (แยกทุกวันในเดือน) / รายเดือน (6 เดือนล่าสุด) + ดาวน์โหลด CSV
// ยอดจอง = การจองที่ยืนยันแล้ว นับตามวันเข้าพัก · รับเงินจริง = เงินที่รับในวันนั้น (ค่าห้อง + เงินประกัน) ไม่นับการจองที่ยกเลิก
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading } from '../../components/ui.jsx';
import { th, thShort, thMonth, money2 as money, monthShift, parse, TM, WD, BK, PM, srcTxt } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const HEAD = ['จำนวนการจอง', 'ห้อง-คืน', 'ยอดจอง (ยืนยันแล้ว)', 'รับเงินจริง', 'ในนั้นเป็นเงินประกัน', 'รอชำระ/รอตรวจ', 'ค่าบริการ OTA (หักออกแล้ว)'];
const rowCsv = (x) => [x.bookings, x.roomNights, x.revenue, x.received, x.kd || 0, x.pending, x.fee || 0];
const kdNote = (x) => (x.kd ? ` (รวมเงินประกัน ${money(x.kd)})` : '');
function detailCsv(list) {
  return [['วันที่เข้าพัก', 'วันที่ออก', 'จำนวนคืน', 'รหัสการจอง', 'ชื่อผู้เข้าพัก', 'เบอร์โทร', 'เลขห้อง', 'ยอดค่าห้อง', 'ชำระแล้ว', 'คงค้าง', 'สถานะ', 'ช่องทาง', 'ค่าบริการ OTA', 'รายได้ที่ที่พักได้รับ'],
    ...list.map((b) => [b.checkin, b.checkout, b.nights, b.code, b.name, b.phone, b.rooms, b.total, b.paid, b.due, BK[b.status] + (b.noRefund ? ' · ไม่คืนเงิน' : ''), srcTxt(b), b.ota ? (b.ota.net == null ? 'ยังไม่ระบุ' : b.ota.fee) : '', b.sale])];
}

// CSV รับเงินจริง: 1 แถว = 1 การจองต่อวันที่รับเงิน (ค่าห้อง + เงินประกัน) · ท้ายไฟล์สรุปยอดรวมและแยกตามวิธีรับเงิน
const pmTxt = (by) => Object.entries(by).map(([k, v], _, a) => (a.length > 1 ? `${PM[k] || k} ${v}` : PM[k] || k)).join(' + ');
function receiptCsv(list) {
  const sum = (f) => list.reduce((a, x) => a + f(x), 0);
  const byPm = {};
  for (const x of list) {
    for (const [k, v] of Object.entries(x.roomBy)) byPm[k] = (byPm[k] || 0) + v;
    if (x.kd) byPm[x.kdBy] = (byPm[x.kdBy] || 0) + x.kd;
  }
  const room = sum((x) => x.room), kd = sum((x) => x.kd);
  return [
    ['วันที่รับเงิน', 'รหัสการจอง', 'ชื่อผู้เข้าพัก', 'เบอร์โทร', 'เลขห้อง', 'สถานะ', 'วันเข้าพัก', 'วันออก', 'ช่องทางจอง', 'ค่าห้อง', 'วิธีชำระค่าห้อง', 'เงินประกัน', 'วิธีรับเงินประกัน', 'รวมรับ'],
    ...list.map((x) => [x.day, x.code, x.name, x.phone, x.rooms, BK[x.status] + (x.noRefund ? ' · ไม่คืนเงิน' : ''), x.checkin, x.checkout, srcTxt(x), x.room, pmTxt(x.roomBy), x.kd || '', x.kd ? PM[x.kdBy] || x.kdBy : '', x.room + x.kd]),
    [],
    ['รวม', list.length + ' รายการ', '', '', '', '', '', '', '', room, '', kd, '', room + kd],
    [],
    ['แยกตามวิธีรับเงิน (ค่าห้อง + เงินประกัน)'],
    ...Object.entries(byPm).map(([k, v]) => [PM[k] || k, v]),
    [],
    ...(list.some((x) => x.via) ? [['จองผ่าน OTA: เงินที่ลูกค้าจ่ายผ่าน OTA นับเฉพาะยอดที่ที่พักได้รับจริง (ยังไม่ระบุ = 0)']] : []),
    ['หมายเหตุ: ไม่นับการจองที่ยกเลิก (ถือว่าคืนเงินทั้งหมด) · ยกเว้น "ยกเลิก · ไม่คืนเงิน" นับเงินที่เก็บไว้เป็นรายได้'],
  ];
}
// จองผ่าน OTA: ยอดเต็มที่ลูกค้าจ่าย / ค่าบริการที่หัก / ที่พักได้รับ
function OtaLine({ o }) {
  if (!o?.n) return null;
  return (
    <div className="box stack-sm">
      <div className="row between"><b>จองผ่าน OTA ({o.n} การจอง)</b><span className="muted sm">รายได้ด้านบนหักค่าบริการแล้ว</span></div>
      <div className="kv"><span>ลูกค้าจ่ายรวม</span><span>{money(o.gross)}</span></div>
      <div className="kv"><span>ค่าบริการ OTA</span><span>-{money(o.fee)}</span></div>
      <div className="kv"><b>ที่พักได้รับ</b><b>{money(o.gross - o.fee)}</b></div>
      {o.wait > 0 && <span className="sm" style={{ color: '#A35A00' }}>ยังไม่ได้ใส่ยอดที่ได้รับจริง {o.wait} การจอง (นับยอดเต็มไปก่อน) · เปิดการจองแล้วกด "แก้ยอด"</span>}
    </div>
  );
}
// ห้องรายเดือน (แยกจากรายวัน): x = { n, billed, received, dep, due } · daily = ยอดรายวันของเดือนเดียวกัน
function LeaseBox({ x, daily, onCsv }) {
  if (!x || !(x.n || x.received || x.dep)) return null;
  return (
    <div className="box stack-sm">
      <div className="row between"><b>ห้องรายเดือน ({x.n} บิล)</b><Link className="sm" to="/app/monthly">ดูบิล</Link></div>
      <div className="kv"><span>ยอดบิลของเดือนนี้</span><b>{money(x.billed)}</b></div>
      <div className="kv"><span>รับเงินในเดือนนี้{x.dep ? <span className="muted sm"> · {x.dep > 0 ? `หักจากเงินประกันอีก ${money(x.dep)}` : `คืนค่าเช่าล่วงหน้า ${money(-x.dep)}`}</span> : null}</span><span>{money(x.received)}</span></div>
      {x.due > 0 && <div className="kv" style={{ color: '#A35A00' }}><span>ยังค้างจ่าย</span><span>{money(x.due)}</span></div>}
      <div className="kv"><b>รวมรายวัน + รายเดือน</b><b style={{ color: 'var(--brand)' }}>{money(daily + x.billed)}</b></div>
      <div className="row between"><span className="muted sm">ตัวเลขอื่นในหน้านี้เป็นรายวันเท่านั้น · ไม่รวมเงินประกันผู้เช่า</span>{onCsv && <button className="btn sec sm" onClick={onCsv}>CSV ห้องรายเดือน</button>}</div>
    </div>
  );
}
const leaseCsv = (list) => [['เดือน', 'เลขห้อง', 'ผู้เช่า', 'ประเภท', 'ยอดบิล', 'ชำระแล้ว', 'คงค้าง'], ...list.map((b) => [b.month, b.room, b.name, b.kind === 'final' ? 'บิลปิดสัญญา' : 'บิลประจำเดือน', b.total, b.paid, Math.max(0, b.total - b.paid)])];
// วันล่าสุดที่มีเงินเข้า (ไม่เกินวันนี้) ใช้เป็นค่าเริ่มต้นของ CSV รายวัน
const lastDay = (rows, today) => [...rows].reverse().find((x) => x.received && x.key <= today)?.key || rows[0]?.key;

function DayView({ month, today, onOpenDay }) {
  const toast = useToast();
  const { data, error } = useLoad(() => ownerApi.revenue({ view: 'day', m: month }), [month]);
  const [rDay, setRDay] = useState('');
  if (error) return <p className="muted">{error.message}</p>;
  if (!data) return <Loading />;
  const t = data.totals, mx = Math.max(1, ...data.rows.map((x) => x.revenue));
  const td = data.rows.find((x) => x.key === today);
  const rcDay = rDay && data.rows.some((x) => x.key === rDay) ? rDay : lastDay(data.rows, today);
  const csvRcDay = () => { const l = data.receipts.filter((x) => x.day === rcDay); if (!l.length) toast('ไม่มีรายการรับเงินในวันนั้น', true); else downloadCsv('received_' + rcDay, receiptCsv(l)); };
  const csvRcMonth = () => (data.receipts.length ? downloadCsv('received_' + month, receiptCsv(data.receipts)) : toast('ไม่มีรายการรับเงินในเดือนนี้', true));
  const csvDays = () => downloadCsv('revenue_daily_' + month, [['วันที่', ...HEAD], ...data.rows.map((x) => [x.key, ...rowCsv(x)]), ['รวม', ...rowCsv(t)]]);
  const csvList = () => (data.details.length ? downloadCsv('revenue_bookings_' + month, detailCsv(data.details)) : toast('ไม่มีรายการในเดือนนี้', true));
  return (
    <>
      <div className="grid-s">
        {td && <div className="kpi"><span className="muted">วันนี้ · ยอดจอง</span><span className="v" style={{ color: 'var(--brand)' }}>{money(td.revenue)}</span><span className="muted sm">รับเงินจริง {money(td.received)}{kdNote(td)}</span></div>}
        <div className="kpi"><span className="muted">ยอดจองทั้งเดือน</span><span className="v">{money(t.revenue)}</span><span className="muted sm">{t.bookings} การจอง · {t.roomNights} ห้อง-คืน</span></div>
        <div className="kpi"><span className="muted">รับเงินจริงทั้งเดือน</span><span className="v">{money(t.received)}</span>{t.kd > 0 && <span className="muted sm">ค่าห้อง {money(t.received - t.kd)} + เงินประกัน {money(t.kd)}</span>}</div>
        <div className="kpi"><span className="muted">รอชำระ/รอตรวจ (ยังไม่นับ)</span><span className="v" style={{ color: '#A35A00' }}>{money(t.pending)}</span></div>
      </div>
      <OtaLine o={t.ota} />
      <LeaseBox x={data.lease} daily={t.revenue} onCsv={data.lease.list.length ? () => downloadCsv('monthly_rent_' + month, leaseCsv(data.lease.list)) : null} />
      <div className="dbar" role="img" aria-label={'ยอดจองรายวัน ' + thMonth(month)}>
        {data.rows.map((x) => (
          <button key={x.key} type="button" className={x.key === today ? 'on' : ''} title={`${th(x.key)} · ${money(x.revenue)}`} onClick={() => onOpenDay(x.key)}>
            <span className="bb" style={{ height: x.revenue ? Math.max(3, (x.revenue / mx) * 80) : 2 }} /><span className="bl">{+x.key.slice(8)}</span>
          </button>
        ))}
      </div>
      <div className="row between">
        <span className="muted sm">คลิกแท่งเพื่อดูการจองของวันนั้น · ยอดจองนับตามวันเข้าพัก · รับเงินจริง = เงินที่รับในวันนั้น (ค่าห้อง + เงินประกัน) ไม่นับการจองที่ยกเลิก</span>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sec sm" onClick={csvDays}>CSV รายวัน</button>
          <button className="btn sec sm" onClick={csvList}>CSV รายการจอง</button>
        </div>
      </div>
      <div className="row rcsv" style={{ gap: 6, justifyContent: 'flex-end' }}>
        <Link className="btn sec sm" to="/app/cash">สรุปเงินรายวัน (เงินสด/โอน)</Link>
        <b className="sm">CSV รับเงินจริง</b>
        <select aria-label="วันที่สำหรับ CSV รับเงินจริง" value={rcDay} onChange={(e) => setRDay(e.target.value)} style={{ minHeight: 34, width: 'auto' }}>
          {data.rows.map((x) => <option key={x.key} value={x.key}>{thShort(x.key)}{x.received ? ' · ' + money(x.received) : ''}</option>)}
        </select>
        <button className="btn sec sm" onClick={csvRcDay}>CSV วันนั้น</button>
        <button className="btn sec sm" onClick={csvRcMonth}>CSV ทั้งเดือน · {thMonth(month)}</button>
      </div>
      <div className="tblw"><table className="tbl revtbl" style={{ minWidth: 640 }}>
        <thead><tr><th>วันที่</th><th>การจอง</th><th>ห้อง-คืน</th><th>ยอดจอง</th><th>รับเงินจริง</th><th>รอชำระ</th></tr></thead>
        <tbody>
          {data.rows.map((x) => (
            <tr key={x.key} className={(x.revenue || x.received || x.pending ? 'click' : 'zero') + (x.key === today ? ' today' : '')} onClick={() => onOpenDay(x.key)}>
              <td>{WD[parse(x.key).getDay()]} {thShort(x.key)}{x.key === today && <span className="pill st-ending" style={{ marginLeft: 6 }}>วันนี้</span>}</td>
              <td>{x.bookings || '–'}</td><td>{x.roomNights || '–'}</td><td>{x.revenue ? money(x.revenue) : '–'}</td><td title={x.kd ? `ค่าห้อง ${money(x.received - x.kd)} + เงินประกัน ${money(x.kd)}` : undefined}>{x.received ? money(x.received) : '–'}{x.kd ? <div className="muted sm">ประกัน {money(x.kd)}</div> : null}</td><td>{x.pending ? money(x.pending) : '–'}</td>
            </tr>
          ))}
          <tr className="tot"><td>รวม {thMonth(month)}</td><td>{t.bookings}</td><td>{t.roomNights}</td><td>{money(t.revenue)}</td><td>{money(t.received)}{t.kd ? <div className="muted sm">ประกัน {money(t.kd)}</div> : null}</td><td>{money(t.pending)}</td></tr>
        </tbody>
      </table></div>
    </>
  );
}

export default function RevenueCard({ rv, month, setMonth, today, view, setView, onOpenDay }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const m = rv.month, mx = Math.max(1, ...rv.series.map((x) => x.total + x.lease));
  const year = m.slice(0, 4);
  const csvYear = async () => {
    setBusy(true);
    try {
      const d = await ownerApi.revenue({ view: 'month', y: year });
      downloadCsv('revenue_monthly_' + year, [['เดือน', ...HEAD], ...d.rows.map((x) => [TM[+x.key.slice(5) - 1] + ' ' + (+year + 543), ...rowCsv(x)]), ['รวมปี ' + (+year + 543), ...rowCsv(d.totals)]]);
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const csvList = async () => {
    setBusy(true);
    try { const d = await ownerApi.revenue({ view: 'day', m }); if (!d.details.length) toast('ไม่มีรายการในเดือนนี้', true); else downloadCsv('revenue_bookings_' + m, detailCsv(d.details)); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const csvRc = async () => {
    setBusy(true);
    try { const d = await ownerApi.revenue({ view: 'day', m }); if (!d.receipts.length) toast('ไม่มีรายการรับเงินในเดือนนี้', true); else downloadCsv('received_' + m, receiptCsv(d.receipts)); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  return (
    <div className="card stack" style={{ marginBottom: 18 }}>
      <div className="row between">
        <div className="row" style={{ gap: 12 }}>
          <h3>รายได้</h3>
          <div className="seg" role="group" aria-label="มุมมองรายได้">
            {[['day', 'รายวัน'], ['month', 'รายเดือน']].map(([k, l]) => <a key={k} href="#" className={view === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setView(k); }}>{l}</a>)}
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sec sm" onClick={() => setMonth(monthShift(m, -1))} aria-label="เดือนก่อน">←</button>
          <b style={{ minWidth: 110, textAlign: 'center' }}>{thMonth(m)}</b>
          <button className="btn sec sm" onClick={() => setMonth(monthShift(m, 1))} aria-label="เดือนถัดไป">→</button>
          {m !== today.slice(0, 7) && <button className="btn ghost sm" onClick={() => setMonth('')}>เดือนนี้</button>}
        </div>
      </div>
      {view === 'day' ? <DayView month={m} today={today} onOpenDay={onOpenDay} /> : <>
        <div className="grid-s">
          <div className="kpi"><span className="muted">รายได้ (ยืนยันแล้ว)</span><span className="v" style={{ color: 'var(--brand)' }}>{money(rv.total)}</span></div>
          <div className="kpi"><span className="muted">จำนวนการจอง</span><span className="v">{rv.bookings}</span></div>
          <div className="kpi"><span className="muted">ห้อง-คืนที่ขายได้</span><span className="v">{rv.roomNights}</span></div>
          <div className="kpi"><span className="muted">รอชำระ/รอตรวจ (ยังไม่นับ)</span><span className="v" style={{ color: '#A35A00' }}>{money(rv.pending)}</span></div>
        </div>
        <OtaLine o={rv.ota} />
        <LeaseBox x={rv.lease} daily={rv.total} />
        <div className="mbar">{rv.series.map((x) => (
          <a key={x.month} href="#" onClick={(e) => { e.preventDefault(); setMonth(x.month); }} className={x.month === m ? 'on' : ''} title={x.lease ? `รายวัน ${money(x.total)} + รายเดือน ${money(x.lease)}` : money(x.total)}>
            <span className="bv">{x.total + x.lease ? money(x.total + x.lease) : '–'}</span>{x.lease > 0 && <span className="bb ls" style={{ height: (x.lease / mx) * 90 }} />}<span className="bb" style={{ height: Math.max(3, (x.total / mx) * 90) }} /><span className="bl">{TM[+x.month.slice(5) - 1]}</span>
          </a>
        ))}</div>
        {rv.series.some((x) => x.lease > 0) && <span className="muted sm"><span className="lg" style={{ background: 'var(--brand)' }} />รายวัน <span className="lg" style={{ background: 'var(--amber)', marginLeft: 10 }} />รายเดือน</span>}
        <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
          <button className="btn sec sm" disabled={busy} onClick={csvYear}>CSV รายเดือน · ปี {+year + 543}</button>
          <button className="btn sec sm" disabled={busy} onClick={csvList}>CSV รายการจอง · {thMonth(m)}</button>
          <button className="btn sec sm" disabled={busy} onClick={csvRc}>CSV รับเงินจริง · {thMonth(m)}</button>
        </div>
      </>}
    </div>
  );
}
