// รายการการจอง: กรองตามสถานะ / ช่วงเวลา / ค้นหา + แบ่งหน้า
import { useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { BkPill, Pager, Loading, ErrorBox, Countdown } from '../../components/ui.jsx';
import { BK, TM, parse, thShort, thMonth, money, addDays, monthShift, diffDays } from '../../utils/format.js';
import BookingModal from './BookingModal.jsx';
import WalkInModal from './WalkInModal.jsx';

const ST = [['pending_payment', 'รอชำระเงิน', '#F2C078', '#1B2B2A'], ['paid_review', 'รอตรวจสอบสลิป', '#E6DDF5', '#3B2270'], ['confirmed', 'ยืนยันแล้ว', '#D6EBE6', '#0B4A44'], ['checked_in', 'เข้าพักอยู่', '#DCE9F7', '#173F6E'], ['checked_out', 'เช็คเอาท์แล้ว', '#EFEBE0', '#3d4644'], ['cancelled', 'ยกเลิก', '#F6D9D4', '#7A1F14']];

function When({ b, today }) {
  const dd = diffDays(today, b.checkin);
  if (b.status === 'checked_in') return <span className="pill bk-checked_in">ออก {b.checkout === today ? 'วันนี้' : thShort(b.checkout)}</span>;
  if (['checked_out', 'cancelled'].includes(b.status)) return null;
  if (dd === 0) return <span className="pill st-ending">เข้าวันนี้</span>;
  if (dd === 1) return <span className="pill st-trial">พรุ่งนี้</span>;
  if (dd > 1 && dd <= 7) return <span className="pill st-trial">อีก {dd} วัน</span>;
  if (dd < 0) return <span className="pill bk-cancelled">เลยกำหนด</span>;
  return null;
}

export default function Bookings() {
  const { reloadOverview } = useOutletContext();
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const q = Object.fromEntries(sp.entries());
  const f = q.f || 'all', view = q.view || 'all';
  const { data, error, reload } = useLoad(() => ownerApi.bookings(q), [sp.toString()]);
  const [search, setSearch] = useState(q.q || '');
  const [open, setOpen] = useState(null);
  const [walkIn, setWalkIn] = useState(false);
  const go = (o) => { const n = { ...q, ...o }; if (!('p' in o)) delete n.p; Object.keys(n).forEach((k) => (n[k] === '' || n[k] == null) && delete n[k]); setSp(n); };
  const refresh = () => { reload({ silent: true }); reloadOverview(); };
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const day = data.day, mon = data.month;

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}><h1 className="ph1">การจอง</h1>{can(user, 'bookings_manage') && <button className="btn" onClick={() => setWalkIn(true)}>+ จองหน้าเคาน์เตอร์ (Walk-in)</button>}</div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="seg" role="group" aria-label="ช่วงเวลา">{[['all', 'ทั้งหมด'], ['day', 'รายวัน'], ['month', 'รายเดือน']].map(([k, l]) => <a key={k} href="#" className={view === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); go({ view: k }); }}>{l}</a>)}</div>
        <div className="row" style={{ gap: 6 }}>
          {view === 'day' && <>
            <button className="btn sec sm" onClick={() => go({ d: addDays(day, -1) })} aria-label="วันก่อน">←</button>
            <input type="date" value={day} onChange={(e) => go({ d: e.target.value })} aria-label="เลือกวัน" style={{ width: 'auto', minHeight: 36 }} />
            <button className="btn sec sm" onClick={() => go({ d: addDays(day, 1) })} aria-label="วันถัดไป">→</button>
            {day !== data.today && <button className="btn ghost sm" onClick={() => go({ d: data.today })}>วันนี้</button>}
          </>}
          {view === 'month' && <>
            <button className="btn sec sm" onClick={() => go({ m: monthShift(mon, -1) })} aria-label="เดือนก่อน">←</button>
            <b style={{ minWidth: 110, textAlign: 'center' }}>{thMonth(mon)}</b>
            <button className="btn sec sm" onClick={() => go({ m: monthShift(mon, 1) })} aria-label="เดือนถัดไป">→</button>
          </>}
        </div>
      </div>
      <div className="stbox">
        <a href="#" onClick={(e) => { e.preventDefault(); go({ f: '' }); }} className={'sb' + (f === 'all' ? ' on' : '')} style={{ '--c': '#fff', '--fc': '#1B2B2A' }}><span>ทั้งหมด</span><b>{data.counts.all}</b></a>
        {ST.map(([k, l, c, fc]) => <a key={k} href="#" onClick={(e) => { e.preventDefault(); go({ f: k }); }} className={'sb' + (f === k ? ' on' : '')} style={{ '--c': c, '--fc': fc }}><span>{l}</span><b>{data.counts[k]}</b></a>)}
        <a href="#" onClick={(e) => { e.preventDefault(); go({ f: 'refund' }); }} className={'sb' + (f === 'refund' ? ' on' : '')} style={{ '--c': '#fff', '--fc': '#7a4a00', border: '2px dashed #E0A940' }}><span>รอคืนเงินประกัน</span><b>{data.counts.refund}</b></a>
      </div>
      <div className="card flat">
        <div className="row between" style={{ padding: '12px 16px', borderBottom: '1px solid var(--line2)' }}>
          <b>{f === 'all' ? 'ทุกสถานะ' : f === 'refund' ? 'รอคืนเงินประกัน' : BK[f]} · {data.total} การจอง</b>
          <form onSubmit={(e) => { e.preventDefault(); go({ q: search }); }} style={{ flex: '0 1 320px' }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ รหัส เบอร์ เลขห้อง" aria-label="ค้นหา" /></form>
        </div>
        {data.items.length ? (
          <div className="bklist">{data.items.map((b) => (
            <button key={b.id} className="bkrow" onClick={() => setOpen(b.id)}>
              <span className="bkd"><b>{parse(b.checkin).getDate()}</b><small>{TM[parse(b.checkin).getMonth()]}</small></span>
              <span className="bkm"><span className="row" style={{ gap: 8 }}><b>{b.name}</b><When b={b} today={data.today} /></span><span className="muted sm">{b.code} · {thShort(b.checkin)} – {thShort(b.checkout)} · {b.nights} คืน · {b.guests} ท่าน{b.ota ? ' · ' + b.ota.channel : b.source === 'staff' && ' · พนักงานสร้าง'}</span></span>
              <span className="rnos">{b.items.map((i) => <span key={i.id} className="rno" title={i.typeName}>{i.roomNo}</span>)}</span>
              <span className="bka"><b>{money(b.total)}</b>
                {b.dueAll > 0 && ['confirmed', 'checked_in', 'checked_out'].includes(b.status) && <span className="sm" style={{ color: '#A35A00' }} title={b.kdDue ? `ค่าห้อง ${money(b.due)} + ${b.keyDep?.label || 'เงินประกัน'} ${money(b.kdDue)}` : undefined}>ค้าง {money(b.dueAll)}</span>}
                {b.needRefund && <span className="sm" style={{ color: '#7a4a00', fontWeight: 600 }}>คืนประกัน {money(b.keyDep.amount)}</span>}
                {b.status === 'pending_payment' && b.holdUntil && <span className="sm" style={{ color: '#A35A00' }}>ล็อกอีก <Countdown until={b.holdUntil} /></span>}
              </span>
              <BkPill status={b.status} noRefund={b.noRefund} />
            </button>
          ))}</div>
        ) : <div className="empty">ไม่มีการจอง{view !== 'all' && 'ในช่วงนี้'}</div>}
        <Pager page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={(p) => go({ p })} />
      </div>
      {open && <BookingModal id={open} onClose={() => setOpen(null)} onChanged={refresh} />}
      {walkIn && <WalkInModal onClose={() => setWalkIn(false)} onCreated={(id) => { setWalkIn(false); refresh(); setOpen(id); }} />}
    </>
  );
}
