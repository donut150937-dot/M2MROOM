// หน้า "จองสำเร็จ" และ "การจองของฉัน" (เปิดด้วยลิงก์ส่วนตัว /h/:slug/my/:token)
import { useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { BkPill, KV, Field, Area, SlipInput, QR, Countdown, Icon, Loading, copyText } from '../../components/ui.jsx';
import { th, money, hhmm, PM, kdBreak, discText } from '../../utils/format.js';
import { DOMAIN } from '../../components/PlatformHeader.jsx';
import PayMethods from '../../components/PayMethods.jsx';
import { BookingTerms, PlaceBox, mapLink } from '../../components/BookingTerms.jsx';

function downloadIcs(site, b) {
  const f = (d) => d.replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HotelHub//TH', 'BEGIN:VEVENT', `UID:${b.code}@${DOMAIN}`, `DTSTART;VALUE=DATE:${f(b.checkin)}`, `DTEND;VALUE=DATE:${f(b.checkout)}`,
    `SUMMARY:เข้าพัก ${site.name} (${b.code})`, `LOCATION:${site.settings.address || site.name}`, `DESCRIPTION:รหัสการจอง ${b.code}\\nเช็คอินตั้งแต่ ${site.settings.checkin} น. · เช็คเอาท์ก่อน ${site.settings.checkout} น.${mapLink(site.settings) ? '\\nแผนที่: ' + mapLink(site.settings) : ''}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `booking-${b.code}.ics`; document.body.appendChild(a); a.click(); a.remove();
}

const KD_GUEST = { held: 'ที่พักถือไว้ · คืนหลังเช็คเอาท์', refunded: 'คืนแล้ว', forfeited: 'ไม่คืน (ยึดเงินประกัน)', waived: 'ยกเว้น' };

export function ReservationCard({ site, b, actions, onChange }) {
  const s = site.settings, st = b.status, toast = useToast(), confirm = useConfirm();
  const [slip, setSlip] = useState(null);
  const [tax, setTax] = useState({ name: '', taxId: '', phone: b.phone, branch: 'สำนักงานใหญ่', address: '' });
  const [busy, setBusy] = useState(false);
  const run = async (fn, okMsg) => { setBusy(true); try { const r = await fn(); toast(okMsg + (r?.sent ? ' · แจ้งทาง ' + r.sent : '')); onChange(); } catch (x) { toast(x.message, true); } finally { setBusy(false); } };
  const kd = b.keyDep || {};
  const kdIn = kd.mode === 'online' && kd.amount > 0 ? kd.amount : 0; // เงินประกันที่รวมอยู่ในยอดชำระตอนจอง
  return (
    <div className="card stack">
      <div className="row between"><div><span className="muted sm">รหัสการจอง</span><div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 1 }}>{b.code}</div></div><BkPill status={st} style={{ fontSize: 15 }} /></div>
      {st === 'pending_payment' && b.holdUntil && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0 }}><span>แนบสลิปภายใน <b>{hhmm(b.holdUntil)} น.</b> มิฉะนั้นการจองจะถูกยกเลิกอัตโนมัติ</span><b style={{ fontSize: 22 }}><Countdown until={b.holdUntil} onEnd={() => setTimeout(onChange, 61000)} /></b></div>}
      {st === 'cancelled' && b.cancelReason && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>ยกเลิกแล้ว: {b.cancelReason}</div>}
      <div><KV k="ผู้จอง">{b.name}</KV><KV k="เช็คอิน">{th(b.checkin)} · <b>{b.lateIn ? "เข้าพักได้ทันที" : `ตั้งแต่ ${s.checkin} น.`}</b></KV><KV k="เช็คเอาท์">{th(b.checkout)} · <b>ก่อน {s.checkout} น.</b></KV><KV k="จำนวน">{b.nights} คืน · {b.items.length} ห้อง · {b.guests} ท่าน</KV></div>
      <div className="stack-sm">{b.items.map((i) => <div key={i.id} className="row between" style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: '10px 12px' }}><span><b>ห้อง {i.roomNo}</b> <span className="muted sm">{i.typeName}</span></span><span>{money(i.total)}</span></div>)}</div>
      <div>{b.discount && <KV k={`ส่วนลด (${discText(b.discount)})`}>-{money(b.discount.amount)}</KV>}<KV k="ยอดรวม"><b>{money(b.total)}</b></KV>
        {b.payNow !== b.total && <KV k="ชำระตอนจอง"><b>{money(b.payNow)}</b>{kdIn > 0 && <div className="muted sm">ค่าห้อง {money(b.payNow - kdIn)} + {kd.label} {money(kdIn)}</div>}</KV>}
        {['confirmed', 'checked_in'].includes(st) && b.due > 0 && <KV k={st === 'checked_in' ? 'คงเหลือชำระ' : 'คงเหลือชำระตอนเช็คอิน'}>{money(b.due)}</KV>}
      </div>

      {st === 'pending_payment' && actions && (
        <div className="stack"><b>แนบสลิปการชำระ {money(b.payNow)}</b>
          <PayMethods s={s} amount={b.payNow} name={site.name} qrSize={140} />
          <SlipInput value={slip} onChange={setSlip} demo={{ amount: b.payNow, from: b.name, to: site.name }} />
          <button className="btn" disabled={busy || !slip} onClick={() => run(() => publicApi.sendSlip(site.slug, b.token, slip), 'ส่งสลิปแล้ว รอที่พักตรวจสอบ')}>ส่งสลิป</button>
        </div>
      )}
      {st === 'paid_review' && <p className="muted">ที่พักได้รับสลิปแล้ว กำลังตรวจสอบ เราจะแจ้งผลให้ทราบ</p>}

      {kd.amount > 0 && (
        <div className="box" style={{ background: '#FBF3E4', borderColor: '#EBD3A6' }}>
          <KV k={kd.label}><b>{money(kd.amount)}</b></KV>
          {(kd.items || []).length > 1 && <div className="muted sm">{kdBreak(kd.items, b.items.length)}</div>}
          <KV k="สถานะ">{kd.status === 'none' ? (kd.mode === 'online' ? 'รวมในยอดชำระตอนจอง' : 'ชำระที่เคาน์เตอร์ตอนเช็คอิน') : KD_GUEST[kd.status] + (kdIn && kd.status === 'held' ? ' (ชำระแล้วพร้อมค่าห้อง)' : '')}</KV>
          {kd.refundAcc && <KV k="บัญชีรับเงินคืน">{kd.refundAcc.bank} {kd.refundAcc.no} · {kd.refundAcc.name}</KV>}
          {kd.refund && !kd.refund.forfeit && <KV k="คืนเงิน">{money(kd.refund.amount)} · {PM[kd.refund.method]} · {th(kd.refund.at)}</KV>}
          {kd.refund?.forfeit && <KV k="เหตุผล">{kd.refund.reason}</KV>}
        </div>
      )}

      {(b.docs || []).length > 0 && (
        <div className="box"><b>ใบเสร็จ / ใบกำกับภาษี</b>
          {b.docs.map((d) => (
            <div key={d.no} className="row between">
              <span>{d.no} <span className="muted sm">{th(d.at)}</span></span>
              <Link className="btn sec sm" to={`/h/${site.slug}/doc/${b.token}/${encodeURIComponent(d.no)}`}>เปิด / ดาวน์โหลด</Link>
            </div>
          ))}
        </div>
      )}

      {actions && !b.taxReq && st !== 'cancelled' && (
        <details className="box"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>ขอใบกำกับภาษี</summary>
          <form className="stack-sm" onSubmit={(e) => { e.preventDefault(); run(() => publicApi.taxRequest(site.slug, b.token, tax), 'ส่งคำขอใบกำกับภาษีแล้ว'); }}>
            <div className="grid">
              <Field label="ชื่อผู้ซื้อ / บริษัท" value={tax.name} onChange={(e) => setTax({ ...tax, name: e.target.value })} required />
              <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" value={tax.taxId} onChange={(e) => setTax({ ...tax, taxId: e.target.value })} required inputMode="numeric" maxLength={13} />
              <Field label="เบอร์โทร" type="tel" value={tax.phone} onChange={(e) => setTax({ ...tax, phone: e.target.value })} />
              <Field label="สาขา" value={tax.branch} onChange={(e) => setTax({ ...tax, branch: e.target.value })} />
            </div>
            <Area label="ที่อยู่" value={tax.address} onChange={(e) => setTax({ ...tax, address: e.target.value })} required />
            <button className="btn sec" style={{ justifySelf: 'start' }} disabled={busy}>ส่งคำขอ</button>
          </form>
        </details>
      )}
      {b.taxReq && st !== 'cancelled' && <p className="muted sm">ส่งคำขอใบกำกับภาษีแล้ว ที่พักจะออกเอกสารให้</p>}
      {st !== 'cancelled' && <BookingTerms s={s} />}
      {st !== 'cancelled' && <PlaceBox name={site.name} s={s} />}

      <div className="row">
        <button className="btn sec sm" onClick={() => copyText(b.code, toast)}><Icon name="copy" /> คัดลอกรหัส</button>
        <button className="btn sec sm" onClick={() => downloadIcs(site, b)}>เพิ่มลงปฏิทิน</button>
        <button className="btn sec sm" onClick={() => window.print()}>พิมพ์ / บันทึก PDF</button>
        {actions && b.canCancel && <button className="btn danger sm" disabled={busy} onClick={async () => (await confirm(`ยืนยันยกเลิกการจอง ${b.code} (${b.items.length} ห้อง) ?`, { danger: true, ok: 'ยกเลิกการจอง', cancel: 'ไม่ยกเลิก' })) && run(() => publicApi.cancel(site.slug, b.token), 'ยกเลิกการจองแล้ว')}>ยกเลิกการจอง</button>}
      </div>
    </div>
  );
}

function SentPanel({ b }) {
  if (!b.sentVia.length) {
    return <div className="card stack-sm" style={{ background: '#FBF3E4', borderColor: '#EBD3A6' }}><b>บันทึกรหัสการจองไว้นะคะ</b><p className="muted sm">คุณไม่ได้เลือกรับข้อมูลทางอีเมลหรือ LINE กรุณาคัดลอกรหัส หรือเก็บลิงก์หน้านี้ไว้ ถ้าลืมรหัส ค้นหาได้ด้วยเบอร์โทรที่หน้า “การจองของฉัน”</p></div>;
  }
  return (
    <div className="card stack-sm" style={{ background: 'var(--tint)', borderColor: '#C4DAD5' }}><b>ส่งรายละเอียดการจองให้แล้ว</b>
      {b.sentVia.map((c) => <div key={c} className="row" style={{ gap: 8 }}><span className={'pill ' + (c === 'email' ? 'st-trial' : 'ch-line')}>{c === 'email' ? 'อีเมล' : 'LINE'}</span><span>{c === 'email' ? b.maskedEmail : b.name}</span></div>)}
      <p className="muted sm">ในข้อความมีรหัสการจองและลิงก์ “การจองของฉัน” กดเปิดได้ทุกเมื่อโดยไม่ต้องจำรหัส</p>
    </div>
  );
}

export default function SiteBookingView({ done }) {
  const { site } = useOutletContext();
  const { token } = useParams();
  const { data: b, error, reload } = useLoad(() => publicApi.booking(site.slug, token), [token]);
  if (error) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>ลิงก์ไม่ถูกต้องหรือหมดอายุ</h1><Link className="btn" to={`/h/${site.slug}/check`}>ค้นหาการจอง</Link></div>;
  if (!b) return <Loading />;
  const refresh = () => reload({ silent: true });
  if (done) {
    const title = { paid_review: 'จองสำเร็จ รอที่พักตรวจสลิป', pending_payment: 'จองไว้แล้ว รอชำระเงิน', cancelled: 'การจองถูกยกเลิก' }[b.status] || 'การจองของคุณ';
    return (
      <div className="wrap" style={{ maxWidth: 680, paddingTop: 36, paddingBottom: 48 }}>
        <div className="stack" style={{ textAlign: 'center', justifyItems: 'center', marginBottom: 20 }}>
          <div style={{ width: 68, height: 68, borderRadius: '50%', background: '#D6EBE6', color: 'var(--brand)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={34} /></div>
          <h1 style={{ fontSize: 28 }}>{title}</h1><p className="muted">จอง {b.items.length} ห้อง · รหัสการจอง <b>{b.code}</b></p>
        </div>
        <div className="stack"><SentPanel b={b} /><ReservationCard site={site} b={b} actions={site.open} onChange={refresh} />
          <div className="row" style={{ justifyContent: 'center' }}><Link className="btn sec" to={`/h/${site.slug}/my/${b.token}`}>เปิดหน้า “การจองของฉัน”</Link><Link className="btn ghost" to={`/h/${site.slug}`}>กลับหน้าแรก</Link></div>
        </div>
      </div>
    );
  }
  return (
    <div className="wrap" style={{ maxWidth: 680, paddingTop: 32, paddingBottom: 48 }}>
      <h1 style={{ fontSize: 26, marginBottom: 4 }}>การจองของฉัน</h1>
      <p className="muted" style={{ marginBottom: 16 }}>ลิงก์ส่วนตัว ไม่ต้องกรอกรหัส · อย่าส่งต่อให้ผู้อื่น</p>
      <ReservationCard site={site} b={b} actions={site.open} onChange={refresh} />
    </div>
  );
}
