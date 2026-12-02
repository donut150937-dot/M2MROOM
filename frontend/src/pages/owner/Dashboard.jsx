// ภาพรวมวันนี้: เช็คอิน/เช็คเอาท์ ห้องที่มีแขก รายได้รายเดือน
import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { BkPill, Icon, Loading, ErrorBox, Pager, copyText } from '../../components/ui.jsx';
import { th, thShort, thMonth, money, monthShift, TM } from '../../utils/format.js';
import { DOMAIN } from '../../components/PlatformHeader.jsx';
import BookingModal from './BookingModal.jsx';
import WalkInModal from './WalkInModal.jsx';

const typesTxt = (b) => { const m = {}; b.items.forEach((i) => { m[i.typeName] = (m[i.typeName] || 0) + 1; }); return Object.entries(m).map(([k, v]) => k + (v > 1 ? ' ×' + v : '')).join(', '); };

// แสดงครั้งละ 20 รายการ แล้วกดไปหน้าถัดไป
const PER_PAGE = 20;
function PagedList({ list, empty, render }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const p = Math.min(page, pages);
  if (!list.length) return <p className="muted">{empty}</p>;
  return (
    <>
      <div className="stack-sm">{list.slice((p - 1) * PER_PAGE, p * PER_PAGE).map(render)}</div>
      <Pager page={p} pages={pages} total={list.length} pageSize={PER_PAGE} onPage={(n) => setPage(Math.min(Math.max(1, n), pages))} />
    </>
  );
}

export default function Dashboard() {
  const { ov, reloadOverview } = useOutletContext();
  const { user } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const month = sp.get('rm') || '';
  const { data: d, error, reload } = useLoad(() => ownerApi.dashboard(month), [month]);
  const [open, setOpen] = useState(null);
  const [walkIn, setWalkIn] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!d) return <Loading />;
  const t = ov.tenant, link = `https://${t.slug}.${DOMAIN}`;
  const refresh = () => { reload({ silent: true }); reloadOverview(); };
  const rows = (list, empty, kind) => <PagedList list={list} empty={empty} render={(b) => (
    <button key={b.id} className="dl" onClick={() => setOpen(b.id)}>
      <span className="rnos">{b.items.map((i) => <span key={i.id} className="rno">{i.roomNo}</span>)}</span>
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}><b>{b.name}</b><span className="muted sm" style={{ display: 'block' }}>{typesTxt(b)} · {b.guests} ท่าน · {kind === 'in' ? 'ออก ' + thShort(b.checkout) : 'เข้า ' + thShort(b.checkin)}</span></span>
      <BkPill status={b.status} />
    </button>
  )} />;
  const rv = d.revenue, mx = rv ? Math.max(1, ...rv.series.map((x) => x.total)) : 1;

  return (
    <>
      <div className="row between" style={{ marginBottom: 18 }}><h1 className="ph1">ภาพรวมวันนี้ · {th(d.today)}</h1>{can(user, 'bookings_manage') && <button className="btn" onClick={() => setWalkIn(true)}>+ จองหน้าเคาน์เตอร์ (Walk-in)</button>}</div>
      {d.todo.some((x) => !x.done) && user.role === 'owner' && (
        <div className="card stack-sm" style={{ marginBottom: 18 }}><b>เริ่มต้นใช้งาน ({d.todo.filter((x) => x.done).length}/{d.todo.length})</b>
          {d.todo.map((x) => <div key={x.text} className="row" style={{ gap: 10 }}><span className="dot" style={{ background: x.done ? 'var(--brand)' : 'var(--soft)', color: x.done ? '#fff' : 'var(--muted)' }}>{x.done ? '✓' : ''}</span>{x.done ? <span className="muted" style={{ textDecoration: 'line-through' }}>{x.text}</span> : <Link to={x.to}>{x.text}</Link>}</div>)}
        </div>
      )}
      <div className="grid-s" style={{ marginBottom: 18 }}>
        <div className="card kpi"><span className="muted">เช็คอินวันนี้</span><span className="v">{d.arrivals.length}</span><span className="muted sm">{d.arrivals.reduce((a, b) => a + b.items.length, 0)} ห้อง</span></div>
        <div className="card kpi"><span className="muted">เช็คเอาท์วันนี้</span><span className="v">{d.departures.length}</span><span className="muted sm">{d.departures.reduce((a, b) => a + b.items.length, 0)} ห้อง</span></div>
        <div className="card kpi"><span className="muted">ห้องที่มีแขกคืนนี้</span><span className="v">{d.occupied}/{d.roomsTotal}</span><span className="muted sm">{d.roomsTotal ? Math.round((d.occupied / d.roomsTotal) * 100) : 0}%</span></div>
        <Link className="card kpi" to="/app/bookings?f=refund" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">รอคืนเงินประกัน</span><span className="v" style={{ color: '#7a4a00' }}>{d.refundCount}</span><span className="sm" style={{ color: 'var(--brand)' }}>{money(d.refundAmount)}</span></Link>
        <Link className="card kpi" to="/app/bookings?f=paid_review" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">รอตรวจสลิป / รอชำระ</span><span className="v">{d.review} / {d.unpaid}</span><span className="sm" style={{ color: 'var(--brand)' }}>ไปที่การจอง</span></Link>
      </div>
      <div className="grid" style={{ marginBottom: 18, gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
        <div className="card stack-sm dashcol"><div className="row between"><h3>เช็คอินวันนี้ ({d.arrivals.length})</h3><Link className="sm" to={`/app/bookings?view=day&d=${d.today}`}>ดูทั้งหมด</Link></div>{rows(d.arrivals, 'ไม่มีแขกเช็คอินวันนี้', 'out')}</div>
        <div className="card stack-sm dashcol"><div className="row between"><h3>เช็คเอาท์วันนี้ ({d.departures.length})</h3><span className="muted sm">เข้าพักอยู่ {d.inHouse} การจอง</span></div>{rows(d.departures, 'ไม่มีแขกเช็คเอาท์วันนี้', 'in')}</div>
      </div>
      {rv && (
        <div className="card stack" style={{ marginBottom: 18 }}>
          <div className="row between"><h3>รายได้รายเดือน</h3>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sec sm" onClick={() => setSp({ rm: monthShift(rv.month, -1) })} aria-label="เดือนก่อน">←</button>
              <b style={{ minWidth: 110, textAlign: 'center' }}>{thMonth(rv.month)}</b>
              <button className="btn sec sm" onClick={() => setSp({ rm: monthShift(rv.month, 1) })} aria-label="เดือนถัดไป">→</button>
              {month && month !== d.today.slice(0, 7) && <button className="btn ghost sm" onClick={() => setSp({})}>เดือนนี้</button>}
            </div>
          </div>
          <div className="grid-s">
            <div className="kpi"><span className="muted">รายได้ (ยืนยันแล้ว)</span><span className="v" style={{ color: 'var(--brand)' }}>{money(rv.total)}</span></div>
            <div className="kpi"><span className="muted">จำนวนการจอง</span><span className="v">{rv.bookings}</span></div>
            <div className="kpi"><span className="muted">ห้อง-คืนที่ขายได้</span><span className="v">{rv.roomNights}</span></div>
            <div className="kpi"><span className="muted">รอชำระ/รอตรวจ (ยังไม่นับ)</span><span className="v" style={{ color: '#A35A00' }}>{money(rv.pending)}</span></div>
          </div>
          <div className="mbar">{rv.series.map((x) => (
            <a key={x.month} href={'?rm=' + x.month} onClick={(e) => { e.preventDefault(); setSp({ rm: x.month }); }} className={x.month === rv.month ? 'on' : ''} title={money(x.total)}>
              <span className="bv">{x.total ? money(x.total) : '–'}</span><span className="bb" style={{ height: Math.max(3, (x.total / mx) * 90) }} /><span className="bl">{TM[+x.month.slice(5) - 1]}</span>
            </a>
          ))}</div>
        </div>
      )}
      <div className="grid">
        <div className="card stack-sm"><h3>ลิงก์เว็บจองของคุณ</h3>
          <div className="row"><input readOnly value={link} aria-label="ลิงก์เว็บจอง" style={{ flex: '1 1 200px' }} /><button className="btn sec" onClick={() => copyText(link, toast)}><Icon name="copy" /> คัดลอก</button><a className="btn sec" href={'/h/' + t.slug} target="_blank" rel="noreferrer">เปิดดู</a></div>
        </div>
        <div className="card stack-sm"><h3>ข้อความจากแพลตฟอร์ม</h3>
          {d.inbox.length ? d.inbox.map((m, i) => <div key={i} className="kv"><span style={m.bad ? { color: 'var(--danger)' } : undefined}>{m.text}</span><span className="muted sm" style={{ whiteSpace: 'nowrap' }}>{thShort(m.at)}</span></div>) : <p className="muted">ยังไม่มีข้อความ</p>}
        </div>
      </div>
      {open && <BookingModal id={open} onClose={() => setOpen(null)} onChanged={refresh} />}
      {walkIn && <WalkInModal onClose={() => setWalkIn(false)} onCreated={(id) => { setWalkIn(false); refresh(); setOpen(id); }} />}
    </>
  );
}
