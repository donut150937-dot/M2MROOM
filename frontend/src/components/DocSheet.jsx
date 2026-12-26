// แผ่นเอกสาร ใบเสร็จรับเงิน / ใบกำกับภาษี (ขนาด A4 สำหรับพิมพ์หรือบันทึกเป็น PDF)
// ไม่แสดงเงินประกัน (ค่าประกันกุญแจ) ในใบเสร็จ — เป็นเงินมัดจำที่คืนลูกค้า ไม่ใช่ค่าบริการ
// ข้อมูลมาจาก API: { doc, seller, booking, signs } (ดู backend/src/services/documents.js)
import { useLayoutEffect, useRef, useState } from 'react';
import { th, fmt2, vatSplit, bahtText, payWay, discText } from '../utils/format.js';
import { itemTxt } from '../utils/lease.js';
import { PLATFORM, bookingShort } from './PlatformHeader.jsx';
import { photoUrl } from '../api/client.js';

// แสดงแผ่น A4 ให้พอดีความกว้างจอ (พิมพ์/PDF ยังเป็น A4 เต็ม)
export const A4_W = 794;

export function FitA4({ children }) {
  const box = useRef(null), sheet = useRef(null);
  const [fit, setFit] = useState({ scale: 1, h: 'auto' });
  useLayoutEffect(() => {
    const update = () => {
      if (!box.current || !sheet.current) return;
      const scale = Math.min(1, box.current.clientWidth / A4_W);
      setFit({ scale, h: sheet.current.offsetHeight * scale });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(box.current); ro.observe(sheet.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="docfit" style={{ height: fit.h }}>
      <div ref={sheet} className="docscale" style={{ width: A4_W, transform: `scale(${fit.scale})` }}>{children}</div>
    </div>
  );
}

export default function DocSheet({ view, draft, pdf, signs = view.signs }) {
  const { doc: d, seller: s, booking: b } = view;
  const vat = d.vat, sp = vatSplit(b.total), by = d.buyer || {}, sg = d.sign || {}, sig = signs?.[sg.img], exSum = (b.extras || []).reduce((a, x) => a + x.amount, 0);
  return (
    <div className="docsheet">
      {draft && <div className="ddraft">ตัวอย่าง · ยังไม่บันทึก</div>}
      <div className="dh">
        <div className="dsellerbox">
          {s.logo?.id && (pdf
            // ทำ PDF: ขอรูปแบบ CORS แยก URL จากรูปที่เบราว์เซอร์ cache ไว้ (ไม่งั้นโลโก้อาจหายจาก PDF)
            ? <img className="dlogo" src={photoUrl(s.logo) + "?pdf=1"} crossOrigin="anonymous" alt="" />
            : <img className="dlogo" src={photoUrl(s.logo)} alt="" />)}
          <div>
          <div className="dseller">{s.name}</div>
          {s.address && <div className="dsm">{s.address}</div>}
          {s.phone && <div className="dsm">โทร {s.phone}</div>}
          {vat ? <div className="dsm">เลขประจำตัวผู้เสียภาษี {s.taxId || '-'} · {s.branch}</div> : s.taxId && <div className="dsm">เลขประจำตัวผู้เสียภาษี {s.taxId}</div>}
          </div>
        </div>
        <div className="dtitle">
          <b>{d.title}</b><span className="dorig">ต้นฉบับ</span>
          <table className="dmeta"><tbody>
            <tr><td>เลขที่</td><td><b>{d.no}</b></td></tr>
            <tr><td>วันที่</td><td>{th(d.at)}</td></tr>
            <tr><td>{b.lease ? 'อ้างอิงสัญญา' : 'อ้างอิงการจอง'}</td><td>{b.code}</td></tr>
          </tbody></table>
        </div>
      </div>
      <div className="dbuyer">
        <div className="dsm">ลูกค้า / ผู้ซื้อ</div>
        {d.type === 'tax' ? <>
          <b>{by.name}</b><div>{by.address}</div>
          {by.taxId && <div className="dsm">เลขประจำตัวผู้เสียภาษี {by.taxId}{by.branch && ' · ' + by.branch}</div>}
          {by.phone && <div className="dsm">โทร {by.phone}</div>}
        </> : <><b>{by.name || b.name}</b><div className="dsm">โทร {by.phone || b.phone}</div></>}
      </div>
      <table className="ditems">
        <thead><tr><th>#</th><th>รายการ</th><th className="r">จำนวน</th><th className="r">ราคา/หน่วย</th><th className="r">จำนวนเงิน (บาท)</th></tr></thead>
        <tbody>{b.items.map((i, k) => (
          <tr key={k}><td>{k + 1}</td><td>ค่าห้องพัก {i.typeName} ห้อง {i.roomNo}<div className="dsm">{th(b.checkin)} – {th(b.checkout)}</div></td>
            <td className="r">{b.nights} คืน</td><td className="r">{fmt2(i.total / b.nights)}</td><td className="r">{fmt2(i.total)}</td></tr>
        ))}{(b.extras || []).map((x, k) => (
          <tr key={'x' + k}><td>{b.items.length + k + 1}</td><td>{x.name}{x.roomNo && ` ห้อง ${x.roomNo}`}</td>
            <td className="r">{x.qty}{x.per === 'night' ? ` × ${x.price ? Math.round(x.amount / x.price / x.qty) : b.nights} คืน` : ''}</td><td className="r">{fmt2(x.price)}</td><td className="r">{fmt2(x.amount)}</td></tr>
        ))}{(b.lease?.items || []).map((i, k) => { const x = itemTxt(i, b.lease); return (
          <tr key={'l' + k}><td>{k + 1}</td><td>{x.name}{x.sub && <div className="dsm">{x.sub}</div>}</td><td className="r">{x.qty}</td><td className="r">{fmt2(x.price)}</td><td className="r">{fmt2(i.amount)}</td></tr>
        ); })}</tbody>
      </table>
      <div className="dsum">
        <div className="dwords">({bahtText(b.total)})</div>
        <table className="dtotals"><tbody>
          {vat && <><tr><td>มูลค่าสินค้า/บริการ (ไม่รวมภาษี)</td><td className="r">{fmt2(sp.base)}</td></tr><tr><td>ภาษีมูลค่าเพิ่ม 7%</td><td className="r">{fmt2(sp.vat)}</td></tr></>}
          {b.discount && <><tr><td>รวมค่าห้อง</td><td className="r">{fmt2(b.discount.sub)}</td></tr><tr><td>ส่วนลด ({discText(b.discount)})</td><td className="r">-{fmt2(b.discount.amount)}</td></tr>{exSum > 0 && <tr><td>รวมรายการเสริม</td><td className="r">{fmt2(exSum)}</td></tr>}</>}
          <tr className="dtot"><td>รวมทั้งสิ้น</td><td className="r">{fmt2(b.total)}</td></tr>
        </tbody></table>
      </div>
      <div className="dpay"><b>การชำระเงิน</b>
        {b.pays.length ? b.pays.map((p) => <div key={p.id} className="drow"><span>{th(p.at)} · {payWay(p)}</span><span>{fmt2(p.amount)}</span></div>) : <div className="dsm">ยังไม่มีการชำระ</div>}
        {b.cancelled ? <div className="drow" style={{ color: '#9B2C1F' }}><span>สถานะ</span><span><b>การจองถูกยกเลิก</b></span></div>
          : b.due ? <div className="drow" style={{ color: '#9B2C1F' }}><span>ยอดคงค้าง</span><span>{fmt2(b.due)}</span></div> : <div className="drow"><span>สถานะ</span><span><b>ชำระครบแล้ว</b></span></div>}
      </div>
      {/* ลงชื่อผู้ออกบิลอย่างเดียว ชิดล่างซ้ายของหน้า A4 เสมอ · ลายเซ็นและชื่อของคนที่ออกบิล วันที่ = วันที่ของเอกสาร */}
      <div className="dsign">
        <div className="dsl"><span className="dslb">ลงชื่อ</span><span className="dline sig">{sig && <img src={sig} alt="ลายเซ็นผู้ออกบิล" />}</span> ผู้ออกบิล</div>
        <div className="dsl"><span className="dslb">(</span><span className="dline val">{sg.by}</span>)</div>
        <div className="dsl"><span className="dslb">วันที่</span><span className="dline val short">{th(d.at)}</span></div>
      </div>
      <div className="dfoot">เอกสารนี้ออกโดยระบบ {PLATFORM} · {bookingShort(s.slug)}</div>
    </div>
  );
}
