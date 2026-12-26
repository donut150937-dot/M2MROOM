// ภาพรวมวันนี้: เช็คอิน/เช็คเอาท์ ห้องที่มีแขก รายได้รายวัน/รายเดือน
import { useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { BkPill, Icon, Loading, ErrorBox, Pager, copyText } from '../../components/ui.jsx';
import { th, thShort, money, dueBreak } from '../../utils/format.js';
import { bookingUrl } from '../../components/PlatformHeader.jsx';
import BookingQR from '../../components/BookingQR.jsx';
import BookingModal from './BookingModal.jsx';
import WalkInModal from './WalkInModal.jsx';
import RevenueCard from './RevenueCard.jsx';
import OtaPanel from './OtaPanel.jsx';

// ยอดค้างจ่าย = ค่าห้อง + เงินประกันที่ยังไม่เก็บ (dueAll จาก API)
const sumBy = (list, f) => list.reduce((a, b) => a + f(b), 0);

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
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const month = sp.get('rm') || '';
  const { data: d, error, reload } = useLoad(() => ownerApi.dashboard(month), [month]);
  const { data: ota, reload: reloadOta } = useLoad(() => (can(user, 'calendar_view') ? ownerApi.otaBoard() : Promise.resolve(null)), []);
  const [open, setOpen] = useState(null);
  const [walkIn, setWalkIn] = useState(false);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!d) return <Loading />;
  const t = ov.tenant, link = bookingUrl(t.slug);
  const refresh = () => { reload({ silent: true }); reloadOverview(); if (ota?.linked) reloadOta({ silent: true }); };
  const dueIn = d.arrivals.filter((b) => b.dueAll > 0), dueOut = d.departures.filter((b) => b.dueAll > 0);
  const kdIn = sumBy(dueIn, (b) => b.kdDue || 0);
  const rows = (list, empty, kind) => <PagedList list={list} empty={empty} render={(b) => (
    // 3 บรรทัด อ่านง่ายทุกขนาดจอ: ชื่อ + สถานะ / เลขห้อง (ขึ้นบรรทัดใหม่เองถ้าหลายห้อง) + รายละเอียด / ยอดค้าง
    <button key={b.id} className="dl" onClick={() => setOpen(b.id)}>
      <span className="dlh"><b className="dln">{b.name}</b><BkPill status={b.status} /></span>
      <span className="rnos">{b.items.map((i) => <span key={i.id} className="rno">{i.roomNo}</span>)}</span>
      <span className="muted sm">{b.items.length > 1 ? b.items.length + ' ห้อง · ' : ''}{typesTxt(b)} · {b.guests} ท่าน · {kind === 'in' ? `เข้า ${thShort(b.checkin)} · ${b.nights} คืน` : `${b.nights} คืน · ออก ${thShort(b.checkout)}`}</span>
      {b.keyDep?.amount > 0 && ['none', 'held'].includes(b.keyDep.status) && (b.keyDep.refundAcc
        ? <span className="sm" style={{ color: 'var(--brand)', fontWeight: 600 }}>✓ มีบัญชีคืน{b.keyDep.label}แล้ว</span>
        : <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>! ยังไม่มีบัญชีคืน{b.keyDep.label}</span>)}
      {b.dueAll > 0 && <span className="dld"><span className="pill st-ending">ค้างชำระ {money(b.dueAll)}</span>{b.kdDue > 0 && <span className="muted sm">{dueBreak(b)}</span>}</span>}
    </button>
  )} />;

  return (
    <>
      <div className="row between" style={{ marginBottom: 18 }}><h1 className="ph1">ภาพรวมวันนี้ · {th(d.today)}</h1>{can(user, 'bookings_manage') && <button className="btn" onClick={() => setWalkIn(true)}>+ จองหน้าเคาน์เตอร์ (Walk-in)</button>}</div>
      {d.todo.some((x) => !x.done) && can(user, 'admin') && (
        <div className="card stack-sm" style={{ marginBottom: 18 }}><b>เริ่มต้นใช้งาน ({d.todo.filter((x) => x.done).length}/{d.todo.length})</b>
          {d.todo.map((x) => <div key={x.text} className="row" style={{ gap: 10 }}><span className="dot" style={{ background: x.done ? 'var(--brand)' : 'var(--soft)', color: x.done ? '#fff' : 'var(--muted)' }}>{x.done ? '✓' : ''}</span>{x.done ? <span className="muted" style={{ textDecoration: 'line-through' }}>{x.text}</span> : <Link to={x.to}>{x.text}</Link>}</div>)}
        </div>
      )}
      <OtaPanel board={ota} part="today" onChanged={refresh} />
      <div className="grid-s" style={{ marginBottom: 18 }}>
        <div className="card kpi"><span className="muted">เช็คอินวันนี้</span><span className="v">{d.arrivals.length}</span><span className="muted sm">{d.arrivals.reduce((a, b) => a + b.items.length, 0)} ห้อง</span>{dueIn.length > 0 && <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>ค้างชำระ {money(sumBy(dueIn, (b) => b.dueAll))}</span>}</div>
        <div className="card kpi"><span className="muted">เช็คเอาท์วันนี้</span><span className="v">{d.departures.length}</span><span className="muted sm">{d.departures.reduce((a, b) => a + b.items.length, 0)} ห้อง</span></div>
        <div className="card kpi"><span className="muted">ห้องที่มีแขกคืนนี้</span><span className="v">{d.occupied + d.leased}/{d.roomsTotal}</span><span className="muted sm">{d.roomsTotal ? Math.round(((d.occupied + d.leased) / d.roomsTotal) * 100) : 0}%{d.leased > 0 && ` · รวมรายเดือน ${d.leased} ห้อง`}</span></div>
        <Link className="card kpi" to="/app/bookings?f=refund" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">รอคืนเงินประกัน</span><span className="v" style={{ color: '#7a4a00' }}>{d.refundCount}</span><span className="sm" style={{ color: 'var(--brand)' }}>{money(d.refundAmount)}</span></Link>
        <Link className="card kpi" to="/app/bookings?f=paid_review" style={{ textDecoration: 'none', color: 'inherit' }}><span className="muted">รอตรวจสลิป / รอชำระ</span><span className="v">{d.review} / {d.unpaid}</span><span className="sm" style={{ color: 'var(--brand)' }}>ไปที่การจอง</span></Link>
      </div>
      <div className="grid" style={{ marginBottom: 18, gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
        <div className="card stack-sm dashcol"><div className="row between"><h3>เช็คอินวันนี้ ({d.arrivals.length}){d.lateNight && <span className="muted sm" style={{ fontWeight: 400 }}> · รวมแขกคืน {th(d.lateNight.date)} (จองข้ามคืนได้ถึง {d.lateNight.until})</span>}</h3><Link className="sm" to={`/app/bookings?view=day&d=${d.today}`}>ดูทั้งหมด</Link></div>
          {dueIn.length > 0 && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0, fontSize: 14, display: 'block' }}><b>ค้างชำระ {dueIn.length} การจอง · รวม {money(sumBy(dueIn, (b) => b.dueAll))}</b>{kdIn > 0 ? ` (ค่าห้อง ${money(sumBy(dueIn, (b) => b.due))} + เงินประกัน ${money(kdIn)})` : ''} — เก็บเงินให้ครบตอนเช็คอิน</div>}{rows(d.arrivals, 'ไม่มีแขกเช็คอินวันนี้', 'out')}</div>
        <div className="card stack-sm dashcol"><div className="row between"><h3>เช็คเอาท์วันนี้ ({d.departures.length})</h3><span className="muted sm">เข้าพักอยู่ {d.inHouse} การจอง</span></div>
          {dueOut.length > 0 && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0, fontSize: 14, display: 'block' }}><b>ค้างชำระ {dueOut.length} การจอง · รวม {money(sumBy(dueOut, (b) => b.dueAll))}</b> — เก็บก่อนเช็คเอาท์</div>}{rows(d.departures, 'ไม่มีแขกเช็คเอาท์วันนี้', 'in')}</div>
      </div>
      {d.revenue && <RevenueCard rv={d.revenue} month={month} today={d.today} view={sp.get('rv') === 'day' ? 'day' : 'month'} setView={(v) => setSp({ ...Object.fromEntries(sp), rv: v })} setMonth={(m) => { const n = { ...Object.fromEntries(sp), rm: m }; if (!m) delete n.rm; setSp(n); }} onOpenDay={(day) => navigate(`/app/bookings?view=day&d=${day}`)} />}
      <div className="grid">
        <div className="card stack-sm"><h3>ลิงก์เว็บจองของคุณ</h3>
          <div className="row"><input readOnly value={link} aria-label="ลิงก์เว็บจอง" style={{ flex: '1 1 200px' }} /><button className="btn sec" onClick={() => copyText(link, toast)}><Icon name="copy" /> คัดลอก</button><a className="btn sec" href={link} target="_blank" rel="noreferrer">เปิดดู</a></div>
          <BookingQR url={link} name={t.name} slug={t.slug} />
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
