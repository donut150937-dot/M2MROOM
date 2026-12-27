// ใบเสร็จ / เอกสารทั้งหมด: ดูรายการตามวันที่ออก (รายวัน · รายเดือน · ทั้งหมด) และดาวน์โหลดรวมเป็นไฟล์ PDF (A4 หน้าละ 1 ฉบับ)
import { Fragment, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flushSync } from 'react-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox, Icon } from '../../components/ui.jsx';
import SignatureModal from '../../components/SignatureModal.jsx';
import DocSheet from '../../components/DocSheet.jsx';
import { OtaSheets } from '../../components/OtaProof.jsx';
import { sheetsToPdf } from '../../utils/docsPdf.js';
import { th, thMonth, money, todayIso, addDays, monthShift } from '../../utils/format.js';

const VIEWS = [['day', 'รายวัน'], ['month', 'รายเดือน'], ['all', 'ทั้งหมด']];

// รอรูป (โลโก้) ในแผ่นเอกสารโหลดเสร็จก่อนจับภาพ
const imagesReady = (root) => Promise.all([...root.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r; }))));

export default function Docs() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const view = VIEWS.some((v) => v[0] === sp.get('v')) ? sp.get('v') : 'month';
  const d = sp.get('d') || todayIso(), m = sp.get('m') || todayIso().slice(0, 7);
  const q = view === 'day' ? { view, d } : view === 'month' ? { view, m } : { view };
  const { data, error, reload } = useLoad(() => ownerApi.docs(q), [view, d, m]);
  const [pdf, setPdf] = useState(null); // { list, i, n } ระหว่างสร้างไฟล์
  const [sign, setSign] = useState(false);
  const [proof, setProof] = useState(true); // รวมหลักฐานราคาจาก OTA ต่อท้ายใบเสร็จ
  const stage = useRef(null);
  const go = (p) => setSp({ v: view, ...(view === 'day' ? { d } : view === 'month' ? { m } : {}), ...p });

  const label = view === 'day' ? th(d) : view === 'month' ? thMonth(m) : 'ทั้งหมด';
  const file = `เอกสาร-${view === 'day' ? d : view === 'month' ? m : 'ทั้งหมด'}.pdf`;
  const nProof = (data?.list || []).reduce((a, x) => a + (x.ota?.files.length || 0), 0); // จำนวนหน้าหลักฐาน
  const download = async () => {
    const list = data?.list || [];
    if (!list.length) return;
    flushSync(() => setPdf({ list, i: 0, n: list.length + (proof ? nProof : 0) })); // วาดแผ่นเอกสารทั้งหมดไว้นอกจอก่อน
    try {
      await imagesReady(stage.current);
      await sheetsToPdf([...stage.current.querySelectorAll('.docsheet')], file, (i, n) => setPdf((p) => p && { ...p, i, n }));
      toast(`ดาวน์โหลด PDF ${list.length} ฉบับแล้ว (${label})`);
    } catch (x) { toast('สร้าง PDF ไม่สำเร็จ: ' + (x.message || x), true); } finally { setPdf(null); }
  };

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const list = data?.list || [];
  const withProof = list.filter((x) => x.ota?.files.length), noProof = list.filter((x) => x.ota && !x.ota.files.length && !x.booking.cancelled);
  // ยอดรวมนับเหมือนรายได้: ใบที่ยังใช้อยู่ + เงินที่เก็บไว้จากการยกเลิกแบบไม่คืนเงิน · ยกเลิกแบบอื่นแยกแสดง ไม่นับ
  const add = (l, k) => l.reduce((a, x) => a + (x.booking[k] || 0), 0), off = list.filter((x) => x.booking.cancelled);
  const kept = off.filter((x) => x.noRefund && x.booking.paid > 0), gone = off.filter((x) => !kept.includes(x));
  const sum = add(list.filter((x) => !x.booking.cancelled), 'total') + add(kept, 'paid');
  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h1 className="ph1">ใบเสร็จ / ใบกำกับภาษี</h1>
        <div className="row" style={{ gap: 8 }}><button className="btn sec" onClick={() => setSign(true)}>ลายเซ็นของฉัน</button>
        <button className="btn" onClick={download} disabled={!list.length || !!pdf}>
          <Icon name="download" /> {pdf ? `กำลังสร้าง PDF ${pdf.i}/${pdf.n}…` : `ดาวน์โหลด PDF${list.length ? ` (${list.length} ฉบับ)` : ''}`}
        </button></div>
      </div>
      <div className="card stack">
        <div className="row" style={{ gap: 10 }}>
          <div className="seg" role="group" aria-label="ช่วงเวลา">{VIEWS.map(([k, l]) => <a key={k} href="#" className={view === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setSp({ v: k, ...(k === 'day' ? { d } : k === 'month' ? { m } : {}) }); }}>{l}</a>)}</div>
          {view === 'day' && <div className="row" style={{ gap: 6 }}>
            <button className="btn sec sm" aria-label="วันก่อน" onClick={() => go({ d: addDays(d, -1) })}>←</button>
            <input type="date" value={d} onChange={(e) => e.target.value && go({ d: e.target.value })} aria-label="วันที่ออกเอกสาร" style={{ width: 170 }} />
            <button className="btn sec sm" aria-label="วันถัดไป" onClick={() => go({ d: addDays(d, 1) })}>→</button>
          </div>}
          {view === 'month' && <div className="row" style={{ gap: 6 }}>
            <button className="btn sec sm" aria-label="เดือนก่อน" onClick={() => go({ m: monthShift(m, -1) })}>←</button>
            <input type="month" value={m} onChange={(e) => e.target.value && go({ m: e.target.value })} aria-label="เดือนที่ออกเอกสาร" style={{ width: 170 }} />
            <button className="btn sec sm" aria-label="เดือนถัดไป" onClick={() => go({ m: monthShift(m, 1) })}>→</button>
          </div>}
        </div>
        {!data ? <Loading /> : !list.length ? <p className="muted">ยังไม่มีเอกสารที่ออกใน{view === 'all' ? 'ระบบ' : ' ' + label}</p> : <>
          <span className="muted sm">{label} · {list.length} ฉบับ · <b>ยอดรวม {money(sum)}</b>{kept.length > 0 && ` (รวมเงินที่ยกเลิกแล้วไม่คืน ${money(add(kept, 'paid'))})`}{gone.length > 0 && ` · ยกเลิก ${gone.length} ฉบับ ${money(add(gone, 'total'))} (ไม่นับในยอดรวม)`} · PDF ได้หน้าละ 1 ฉบับ เรียงตามวันที่และเลขที่</span>
          {(withProof.length > 0 || noProof.length > 0) && <div className="row" style={{ gap: 12 }}>
            {withProof.length > 0 && <label className="check"><input type="checkbox" checked={proof} onChange={(e) => setProof(e.target.checked)} />รวมหลักฐานราคาจาก OTA ใน PDF ({withProof.length} ใบเสร็จ · {nProof} หน้า)</label>}
            {noProof.length > 0 && <span className="sm" style={{ color: '#A35A00', fontWeight: 600 }}>ยังไม่ได้แนบหลักฐานราคา {noProof.length} ใบ: {noProof.map((x) => x.doc.no).join(', ')}</span>}
          </div>}
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>เลขที่</th><th>วันที่ออก</th><th>ประเภท</th><th>ลูกค้า / ผู้ซื้อ</th><th>การจอง</th><th className="r">ยอด</th><th /></tr></thead>
              <tbody>{list.map((x) => (
                <tr key={x.doc.no}>
                  <td><b>{x.doc.no}</b>{x.booking.cancelled && <div><span className="pill bk-cancelled">{x.noRefund ? 'ยกเลิก · ไม่คืนเงิน' : 'ยกเลิก'}</span></div>}{x.doc.edited && <div className="muted sm">แก้ไข {th(x.doc.edited.at)}</div>}</td>
                  <td>{th(x.doc.at)}</td>
                  <td className="sm">{x.doc.title}</td>
                  <td>{x.doc.buyer?.name || x.booking.name}</td>
                  <td>{x.booking.code}{x.booking.lease && <div className="muted sm">รายเดือน · ห้อง {x.booking.lease.roomNo}</div>}{x.ota && <div className="muted sm">{x.ota.channel} · {x.ota.files.length ? '✓ หลักฐานราคา' : 'ยังไม่แนบหลักฐาน'}</div>}{x.booking.split && <div className="muted sm">แยกบิล · ห้อง {x.booking.rooms}</div>}</td>
                  <td className="r">{x.booking.cancelled ? <s className="muted">{money(x.booking.total)}</s> : money(x.booking.total)}{kept.includes(x) && <div className="muted sm">เก็บไว้ {money(x.booking.paid)}</div>}</td>
                  <td><a className="btn sec sm" href={`/doc/${x.bookingId}/${encodeURIComponent(x.doc.no)}`} target="_blank" rel="noreferrer">เปิด</a></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>}
      </div>
      {pdf && <div className="pdfstage" ref={stage} aria-hidden="true">{pdf.list.map((x) => <Fragment key={x.doc.no}><DocSheet view={x} signs={data.signs} pdf />{proof && <OtaSheets view={x} />}</Fragment>)}</div>}
      {sign && <SignatureModal onClose={() => setSign(false)} />}
    </>
  );
}
