// ข้อมูลแขก: รายการเข้าพัก (รายวัน/รายเดือน/ทั้งหมด) + รายชื่อลูกค้าทั้งหมด · ส่งออก CSV
// ลูกค้าที่จองผ่าน LINE แสดงรูปโปรไฟล์และชื่อ LINE
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { BkPill, Loading, ErrorBox, Pager, LineProfile } from '../../components/ui.jsx';
import PeriodNav from '../../components/PeriodNav.jsx';
import { th, thShort, thMonth, money, todayIso, KD } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';
import BookingModal from './BookingModal.jsx';

const PAGE = 20;
const IDT = { thai: 'บัตรประชาชน', passport: 'พาสปอร์ต' };
const fmtThaiId = (v) => { const d = String(v).replace(/\D/g, ''); return d.length === 13 ? `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}` : v; };
const idTxt = (b) => (b.idcard ? (IDT[b.idType] || 'บัตร') + ' ' + (b.idType === 'thai' ? fmtThaiId(b.idcard) : b.idcard) : '');
const roomsTxt = (b) => b.items.map((i) => i.roomNo).join(', ');
const typesTxt = (b) => { const m = {}; b.items.forEach((i) => { m[i.typeName] = (m[i.typeName] || 0) + 1; }); return Object.entries(m).map(([k, v]) => k + (v > 1 ? ' ×' + v : '')).join(', '); };
const BKT = { pending_payment: 'รอชำระเงิน', paid_review: 'รอตรวจสลิป', confirmed: 'ยืนยันแล้ว', checked_in: 'เข้าพักอยู่', checked_out: 'เช็คเอาท์แล้ว', cancelled: 'ยกเลิก' };

function stayCsv(list) {
  return [['วันที่เข้าพัก', 'วันที่ออก', 'จำนวนคืน', 'รหัสการจอง', 'ชื่อผู้เข้าพัก', 'เบอร์โทร', 'อีเมล', 'ชื่อ LINE', 'ประเภทบัตร', 'เลขบัตร/พาสปอร์ต', 'ชื่อตามบัตร', 'สัญชาติ', 'จำนวนผู้เข้าพัก', 'เลขห้อง', 'หมวดหมู่ห้อง', 'ยอดค่าห้อง', 'ชำระแล้ว', 'คงค้าง', 'สถานะ', 'เงินประกัน', 'สถานะเงินประกัน', 'ช่องทางการจอง'],
    ...list.map((b) => [b.checkin, b.checkout, b.nights, b.code, b.name, b.phone, b.email || '', b.lineName || '', b.idcard ? IDT[b.idType] || '' : '', b.idcard ? "'" + b.idcard : '', b.idname || '', b.nation || '', b.guests, roomsTxt(b), typesTxt(b), b.total, b.paid, b.due, BKT[b.status], b.keyDep?.amount || 0, KD[b.keyDep?.status || 'none'], b.source === 'staff' ? 'เคาน์เตอร์' : 'เว็บ'])];
}
function dirCsv(list) {
  return [['ชื่อ', 'เบอร์โทร', 'อีเมล', 'ชื่อ LINE', 'เลขบัตร/พาสปอร์ต', 'เข้าพัก (ครั้ง)', 'คืนรวม', 'ยอดใช้จ่าย', 'เข้าพักครั้งแรก', 'เข้าพักล่าสุด'],
    ...list.map((g) => [g.name, g.phone, g.email, g.lineName, g.idcard ? "'" + g.idcard : '', g.stays, g.nights, g.spent, g.first, g.last])];
}

export default function Guests() {
  const [sp, setSp] = useSearchParams();
  const t0 = todayIso();
  const tab = sp.get('tab') === 'dir' ? 'dir' : 'stays';
  const view = sp.get('view') || 'day', d = sp.get('d') || t0, m = sp.get('m') || t0.slice(0, 7), q = sp.get('q') || '';
  const [search, setSearch] = useState(q);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const { data, error, reload } = useLoad(() => ownerApi.guests({ tab, view, d, m, q }), [tab, view, d, m, q]);
  const upd = (patch) => { const n = Object.fromEntries(sp); Object.assign(n, patch); Object.keys(n).forEach((k) => { if (n[k] === '' || n[k] == null) delete n[k]; }); setSp(n); setPage(1); };

  const tabs = (
    <nav className="tabs">
      <a href="#" className={tab === 'stays' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp({}); setSearch(''); setPage(1); }}>รายการเข้าพัก (รายวัน/รายเดือน)</a>
      <a href="#" className={tab === 'dir' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp({ tab: 'dir' }); setSearch(''); setPage(1); }}>รายชื่อลูกค้าทั้งหมด</a>
    </nav>
  );
  const searchBox = (ph) => (
    <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line2)' }}>
      <form onSubmit={(e) => { e.preventDefault(); upd({ q: search.trim() }); }}><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ph} aria-label="ค้นหา" /></form>
    </div>
  );
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const list = data?.items || [];
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), p = Math.min(page, pages);
  const pageItems = list.slice((p - 1) * PAGE, p * PAGE);
  const pager = <Pager page={p} pages={pages} total={list.length} pageSize={PAGE} onPage={(n) => setPage(Math.min(Math.max(1, n), pages))} />;

  if (tab === 'stays') {
    const label = view === 'day' ? th(d) : view === 'month' ? thMonth(m) : 'ทั้งหมด';
    const fname = 'guests_' + (view === 'day' ? d : view === 'month' ? m : 'all');
    const s = data?.summary;
    return (
      <>
        <div className="row between" style={{ marginBottom: 14 }}><h1 className="ph1">ข้อมูลแขก</h1>
          {data?.canExport && <button className="btn" disabled={!list.length} onClick={() => downloadCsv(fname, stayCsv(list))}>ดาวน์โหลด CSV · {label} ({list.length} รายการ)</button>}
        </div>
        {tabs}
        <PeriodNav value={{ view, d, m }} onChange={upd} today={t0} views={[['day', 'รายวัน'], ['month', 'รายเดือน'], ['all', 'ทั้งหมด']]} />
        {!data ? <Loading /> : <>
          <div className="grid-s" style={{ marginBottom: 14 }}>
            <div className="card kpi"><span className="muted">การเข้าพัก</span><span className="v">{s.stays}</span></div>
            <div className="card kpi"><span className="muted">จำนวนผู้เข้าพัก</span><span className="v">{s.guests}</span></div>
            <div className="card kpi"><span className="muted">ห้อง-คืน</span><span className="v">{s.roomNights}</span></div>
            <div className="card kpi"><span className="muted">ยอดค่าห้อง</span><span className="v">{money(s.total)}</span></div>
          </div>
          <div className="card flat">
            {searchBox('ค้นหาชื่อ เบอร์ รหัสการจอง เลขห้อง เลขบัตร ชื่อ LINE')}
            <div className="tblw"><table className="tbl" style={{ minWidth: 960 }}>
              <thead><tr><th>เข้า – ออก</th><th>ผู้เข้าพัก</th><th>เบอร์โทร</th><th>LINE</th><th>เลขบัตร</th><th>ห้อง</th><th>คน</th><th>ยอด</th><th>สถานะ</th></tr></thead>
              <tbody>
                {pageItems.length ? pageItems.map((b) => (
                  <tr key={b.id} className="click" onClick={() => setOpen(b.id)}>
                    <td style={{ whiteSpace: 'nowrap' }}>{thShort(b.checkin)} – {thShort(b.checkout)}<div className="muted sm">{b.code}</div></td>
                    <td><b>{b.name}</b>{b.email && <div className="muted sm">{b.email}</div>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{b.phone}</td>
                    <td>{b.lineName ? <LineProfile name={b.lineName} pic={b.linePic} /> : <span className="muted">-</span>}</td>
                    <td className="muted sm" style={{ whiteSpace: 'nowrap' }}>{b.idcard ? idTxt(b) : (data.guestId || 'required') === 'required' && ['checked_in', 'checked_out'].includes(b.status) ? <span style={{ color: '#A35A00' }}>ยังไม่กรอก</span> : '-'}</td>
                    <td><span className="rnos">{b.items.map((i) => <span key={i.id} className="rno">{i.roomNo}</span>)}</span></td>
                    <td>{b.guests}</td><td style={{ whiteSpace: 'nowrap' }}>{money(b.total)}</td><td><BkPill status={b.status} noRefund={b.noRefund} /></td>
                  </tr>
                )) : <tr><td colSpan={9} className="empty">ไม่มีแขกเข้าพักในช่วงนี้</td></tr>}
              </tbody>
            </table></div>
            {pager}
          </div>
        </>}
        {open && <BookingModal id={open} onClose={() => setOpen(null)} onChanged={() => reload({ silent: true })} />}
      </>
    );
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}><h1 className="ph1">ข้อมูลแขก</h1>
        {data?.canExport && <button className="btn" disabled={!list.length} onClick={() => downloadCsv('customers_' + t0, dirCsv(list))}>ดาวน์โหลด CSV รายชื่อลูกค้า ({list.length})</button>}
      </div>
      {tabs}
      {!data ? <Loading /> : (
        <div className="card flat">
          {searchBox('ค้นหาชื่อ เบอร์โทร อีเมล ชื่อ LINE')}
          <div className="tblw"><table className="tbl" style={{ minWidth: 880 }}>
            <thead><tr><th>ชื่อ</th><th>เบอร์โทร</th><th>อีเมล</th><th>LINE</th><th>เข้าพัก (ครั้ง)</th><th>คืนรวม</th><th>ยอดใช้จ่าย</th><th>เข้าพักล่าสุด</th></tr></thead>
            <tbody>
              {pageItems.length ? pageItems.map((g) => (
                <tr key={g.key} className="click" onClick={() => setOpen(g.lastBookingId)}>
                  <td><b>{g.name}</b>{g.stays > 1 && <> <span className="pill st-trial">ลูกค้าประจำ</span></>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{g.phone}</td><td>{g.email || '-'}</td>
                  <td>{g.lineName ? <LineProfile name={g.lineName} pic={g.linePic} /> : <span className="muted">-</span>}</td>
                  <td>{g.stays}</td><td>{g.nights}</td><td style={{ whiteSpace: 'nowrap' }}>{money(g.spent)}</td><td style={{ whiteSpace: 'nowrap' }}>{th(g.last)}</td>
                </tr>
              )) : <tr><td colSpan={8} className="empty">ยังไม่มีข้อมูลแขก</td></tr>}
            </tbody>
          </table></div>
          {pager}
        </div>
      )}
      {open && <BookingModal id={open} onClose={() => setOpen(null)} onChanged={() => reload({ silent: true })} />}
    </>
  );
}
