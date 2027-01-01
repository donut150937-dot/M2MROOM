// หน้า "จองสำเร็จ" และ "การจองของฉัน" (เปิดด้วยลิงก์ส่วนตัว /h/:slug/my/:token)
import { useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { BkPill, KV, Field, Area, SlipInput, QR, Countdown, Icon, Loading, copyText } from '../../components/ui.jsx';
import { th, money, hhmm, pm, kdBreak, discText } from '../../i18n/format.js';
import { kdRooms } from '../../utils/format.js';
import { DOMAIN } from '../../components/PlatformHeader.jsx';
import CheckedForm from '../../components/CheckedForm.jsx';
import { LineConnected } from './SiteLine.jsx';
import PayMethods from '../../components/PayMethods.jsx';
import { BookingTerms, PlaceBox, mapLink } from '../../components/BookingTerms.jsx';
import { curLang, t, tx } from '../../i18n/index.js';

function downloadIcs(site, b) {
  const f = (d) => d.replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HotelHub//TH', 'BEGIN:VEVENT', `UID:${b.code}@${DOMAIN}`, `DTSTART;VALUE=DATE:${f(b.checkin)}`, `DTEND;VALUE=DATE:${f(b.checkout)}`,
    'SUMMARY:' + t('เข้าพัก {0} ({1})', [site.name, b.code]), `LOCATION:${site.settings.address || site.name}`, 'DESCRIPTION:' + [t('รหัสการจอง {0}', [b.code]), t('เช็คอินตั้งแต่ {0} น. · เช็คเอาท์ก่อน {1} น.', [site.settings.checkin, site.settings.checkout]), mapLink(site.settings) && t('แผนที่: {0}', [mapLink(site.settings)])].filter(Boolean).join('\\n'), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `booking-${b.code}.ics`; document.body.appendChild(a); a.click(); a.remove();
}

const HEAD_OFFICE = 'สำนักงานใหญ่';
const KD_GUEST = { held: 'ที่พักถือไว้ · คืนหลังเช็คเอาท์', refunded: 'คืนแล้ว', forfeited: 'ไม่คืน (ยึดเงินประกัน)', waived: 'ยกเว้น' };

export function ReservationCard({ site, b, actions, onChange }) {
  const s = site.settings, st = b.status, toast = useToast(), confirm = useConfirm();
  const [slip, setSlip] = useState(null);
  const [tax, setTax] = useState({ name: '', taxId: '', phone: b.phone, branch: curLang() === 'th' ? HEAD_OFFICE : '', address: '' });
  const [busy, setBusy] = useState(false);
  const [noSlip, setNoSlip] = useState(false); // กดส่งโดยยังไม่แนบสลิป
  const run = async (fn, okMsg) => { setBusy(true); try { const r = await fn(); toast(r?.sent ? t('{0} · แจ้งทาง {1}', [okMsg, r.sent]) : okMsg); onChange(); } catch (x) { toast(x.message, true); } finally { setBusy(false); } };
  const kd = b.keyDep || {};
  const kdIn = kd.mode === 'online' && kd.amount > 0 ? kd.amount : 0; // เงินประกันที่รวมอยู่ในยอดชำระตอนจอง
  return (
    <div className="card stack">
      <div className="row between"><div><span className="muted sm">{t('รหัสการจอง')}</span><div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 1 }}>{b.code}</div></div><BkPill status={st} style={{ fontSize: 15 }} /></div>
      {st === 'pending_payment' && b.holdUntil && <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: 0 }}><span>{tx('แนบสลิปภายใน {0} มิฉะนั้นการจองจะถูกยกเลิกอัตโนมัติ', [<b>{tx('{0} น.', [hhmm(b.holdUntil)])}</b>])}</span><b style={{ fontSize: 22 }}><Countdown until={b.holdUntil} onEnd={() => setTimeout(onChange, 61000)} /></b></div>}
      {st === 'cancelled' && b.cancelReason && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>{tx('ยกเลิกแล้ว: {0}', [t(b.cancelReason)])}</div>}
      <div><KV k={t('ผู้จอง')}>{b.name}</KV><KV k={t('เช็คอิน')}>{th(b.checkin)} · <b>{b.lateIn ? t('เข้าพักได้ทันที') : t('ตั้งแต่ {0} น.', [s.checkin])}</b></KV><KV k={t('เช็คเอาท์')}>{th(b.checkout)} · <b>{tx('ก่อน {0} น.', [s.checkout])}</b></KV><KV k={t('จำนวน')}>{tx('{0} คืน · {1} ห้อง · {2} ท่าน', [b.nights, b.items.length, b.guests])}</KV></div>
      <div className="stack-sm">{b.items.map((i) => <div key={i.id} className="row between" style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: '10px 12px' }}><span><b>{tx('ห้อง {0}', [i.roomNo])}</b> <span className="muted sm">{i.typeName}</span></span><span>{money(i.total)}</span></div>)}
        {b.extras.map((x) => <div key={x.id} className="row between" style={{ border: '1px dashed var(--line2)', borderRadius: 10, padding: '10px 12px' }}><span>+ {x.name}{x.qty > 1 && ' × ' + x.qty}{b.items.length > 1 && x.roomNo && <span className="muted sm"> {tx('ห้อง {0}', [x.roomNo])}</span>}</span><span>{money(x.amount)}</span></div>)}</div>
      <div>{b.discount && <KV k={t('ส่วนลด ({0})', [discText(b.discount)])}>-{money(b.discount.amount)}</KV>}<KV k={t('ยอดรวม')}><b>{money(b.total)}</b></KV>
        {b.payNow !== b.total && <KV k={t('ชำระตอนจอง')}><b>{money(b.payNow)}</b>{kdIn > 0 && <div className="muted sm">{tx(b.extrasTotal ? 'ค่าห้องและรายการเสริม {0} + {1} {2}' : 'ค่าห้อง {0} + {1} {2}', [money(b.payNow - kdIn), kd.label, money(kdIn)])}</div>}</KV>}
        {(['confirmed', 'checked_in'].includes(st) || (st === 'checked_out' && b.extrasTotal > 0)) && b.due > 0 && <KV k={st !== 'confirmed' ? t('คงเหลือชำระ') : t('คงเหลือชำระตอนเช็คอิน')}>{money(b.due)}</KV>}
      </div>

      {st === 'pending_payment' && actions && (
        <div className="stack"><b>{tx('แนบสลิปการชำระ {0}', [money(b.payNow)])}</b>
          <PayMethods s={s} amount={b.payNow} name={site.name} qrSize={140} />
          <SlipInput value={slip} onChange={setSlip} />
          {noSlip && !slip && <span className="fld-err" role="alert">{t('กรุณาแนบรูปสลิปก่อนกดส่ง')}</span>}
          <button className="btn" disabled={busy} onClick={() => (!slip ? (setNoSlip(true), toast(t('กรุณาแนบรูปสลิปก่อนกดส่ง'), true)) : run(() => publicApi.sendSlip(site.slug, b.token, slip), t('ส่งสลิปแล้ว รอที่พักตรวจสอบ')))}>{t('ส่งสลิป')}</button>
        </div>
      )}
      {st === 'paid_review' && <p className="muted">{t('ที่พักได้รับสลิปแล้ว กำลังตรวจสอบ เราจะแจ้งผลให้ทราบ')}</p>}

      {kd.amount > 0 && (
        <div className="box" style={{ background: '#FBF3E4', borderColor: '#EBD3A6' }}>
          <KV k={kd.label}><b>{money(kd.amount)}</b></KV>
          {(kd.items || []).length > 1 && <div className="muted sm">{kdBreak(kd.items, kdRooms(kd, b.items.length))}</div>}
          <KV k={t('สถานะ')}>{kd.status === 'none' ? (kd.mode === 'online' ? t('รวมในยอดชำระตอนจอง') : t('ชำระที่เคาน์เตอร์ตอนเช็คอิน')) : t(KD_GUEST[kd.status]) + (kdIn && kd.status === 'held' ? t(' (ชำระแล้วพร้อมค่าห้อง)') : '')}</KV>
          {kd.refundAcc && <KV k={t('บัญชีรับเงินคืน')}>{t(kd.refundAcc.bank)} {kd.refundAcc.no} · {kd.refundAcc.name}</KV>}
          {kd.refund && !kd.refund.forfeit && <KV k={t('คืนเงิน')}>{money(kd.refund.amount)} · {pm(kd.refund.method)} · {th(kd.refund.at)}</KV>}
          {kd.refund?.forfeit && <KV k={t('เหตุผล')}>{kd.refund.reason}</KV>}
        </div>
      )}

      {(b.docs || []).length > 0 && (
        <div className="box"><b>{t('ใบเสร็จ / ใบกำกับภาษี')}</b>
          {b.docs.map((d) => (
            <div key={d.no} className="row between">
              <span>{d.no} <span className="muted sm">{th(d.at)}{d.rooms ? ' · ' + t('ห้อง {0}', [d.rooms.join(', ')]) : ''}</span></span>
              <Link className="btn sec sm" to={`/h/${site.slug}/doc/${b.token}/${encodeURIComponent(d.no)}`}>{t('เปิด / ดาวน์โหลด')}</Link>
            </div>
          ))}
        </div>
      )}

      {actions && !b.taxReq && st !== 'cancelled' && (
        <details className="box"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('ขอใบกำกับภาษี')}</summary>
          <CheckedForm className="stack-sm" onSubmit={() => { run(() => publicApi.taxRequest(site.slug, b.token, tax), t('ส่งคำขอใบกำกับภาษีแล้ว')); }}>
            <div className="grid">
              <Field label={t('ชื่อผู้ซื้อ / บริษัท')} value={tax.name} onChange={(e) => setTax({ ...tax, name: e.target.value })} required />
              <Field label={t('เลขประจำตัวผู้เสียภาษี (13 หลัก)')} value={tax.taxId} onChange={(e) => setTax({ ...tax, taxId: e.target.value })} required inputMode="numeric" maxLength={13} pattern="[0-9]{13}" title={t('ต้องเป็นตัวเลข 13 หลัก')} />
              <Field label={t('เบอร์โทร')} type="tel" value={tax.phone} onChange={(e) => setTax({ ...tax, phone: e.target.value })} />
              <Field label={t('สาขา')} placeholder={t('สำนักงานใหญ่')} value={tax.branch} onChange={(e) => setTax({ ...tax, branch: e.target.value })} />
            </div>
            <Area label={t('ที่อยู่')} value={tax.address} onChange={(e) => setTax({ ...tax, address: e.target.value })} required />
            <button className="btn sec" style={{ justifySelf: 'start' }} disabled={busy}>{t('ส่งคำขอ')}</button>
          </CheckedForm>
        </details>
      )}
      {b.taxReq && st !== 'cancelled' && <p className="muted sm">{t('ส่งคำขอใบกำกับภาษีแล้ว ที่พักจะออกเอกสารให้')}</p>}
      {st !== 'cancelled' && <BookingTerms s={s} />}
      {st !== 'cancelled' && <PlaceBox name={site.name} s={s} />}

      <div className="row">
        <button className="btn sec sm" onClick={() => copyText(b.code, toast)}>{tx('{0} คัดลอกรหัส', [<Icon name="copy" />])}</button>
        <button className="btn sec sm" onClick={() => downloadIcs(site, b)}>{t('เพิ่มลงปฏิทิน')}</button>
        <button className="btn sec sm" onClick={() => window.print()}>{t('พิมพ์ / บันทึก PDF')}</button>
        {actions && b.canCancel && <button className="btn danger sm" disabled={busy} onClick={async () => (await confirm(t('ยืนยันยกเลิกการจอง {0} ({1} ห้อง) ?', [b.code, b.items.length]), { danger: true, ok: t('ยกเลิกการจอง'), cancel: t('ไม่ยกเลิก') })) && run(() => publicApi.cancel(site.slug, b.token), t('ยกเลิกการจองแล้ว'))}>{t('ยกเลิกการจอง')}</button>}
      </div>
    </div>
  );
}

function SentPanel({ b }) {
  if (!b.sentVia.length) {
    return <div className="card stack-sm" style={{ background: '#FBF3E4', borderColor: '#EBD3A6' }}><b>{t('บันทึกรหัสการจองไว้นะคะ')}</b><p className="muted sm">{t('คุณไม่ได้เลือกรับข้อมูลทางอีเมลหรือ LINE กรุณาคัดลอกรหัส หรือเก็บลิงก์หน้านี้ไว้ ถ้าลืมรหัส ค้นหาได้ด้วยเบอร์โทรที่หน้า “การจองของฉัน”')}</p></div>;
  }
  return (
    <div className="card stack-sm" style={{ background: 'var(--tint)', borderColor: '#C4DAD5' }}><b>{t('ส่งรายละเอียดการจองให้แล้ว')}</b>
      {b.sentVia.map((c) => <div key={c} className="row" style={{ gap: 8 }}><span className={'pill ' + (c === 'email' ? 'st-trial' : 'ch-line')}>{c === 'email' ? t('อีเมล') : 'LINE'}</span><span>{c === 'email' ? b.maskedEmail : b.name}</span></div>)}
      <p className="muted sm">{t('ในข้อความมีรหัสการจองและลิงก์ “การจองของฉัน” กดเปิดได้ทุกเมื่อโดยไม่ต้องจำรหัส')}</p>
    </div>
  );
}

export default function SiteBookingView({ done }) {
  const { site } = useOutletContext();
  const { token } = useParams();
  const [q] = useSearchParams();
  const { data: b, error, reload } = useLoad(() => publicApi.booking(site.slug, token), [token, curLang()]);
  if (error) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{t('ลิงก์ไม่ถูกต้องหรือหมดอายุ')}</h1><Link className="btn" to={`/h/${site.slug}/check`}>{t('ค้นหาการจอง')}</Link></div>;
  if (!b) return <Loading />;
  const refresh = () => reload({ silent: true });
  if (done) {
    const title = { paid_review: t('จองสำเร็จ รอที่พักตรวจสลิป'), pending_payment: t('จองไว้แล้ว รอชำระเงิน'), cancelled: t('การจองถูกยกเลิก') }[b.status] || t('การจองของคุณ');
    return (
      <div className="wrap" style={{ maxWidth: 680, paddingTop: 36, paddingBottom: 48 }}>
        <div className="stack" style={{ textAlign: 'center', justifyItems: 'center', marginBottom: 20 }}>
          <div style={{ width: 68, height: 68, borderRadius: '50%', background: '#D6EBE6', color: 'var(--brand)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={34} /></div>
          <h1 style={{ fontSize: 28 }}>{title}</h1><p className="muted">{tx('จอง {0} ห้อง · รหัสการจอง {1}', [b.items.length, <b>{b.code}</b>])}</p>
        </div>
        <div className="stack"><SentPanel b={b} /><ReservationCard site={site} b={b} actions={site.open} onChange={refresh} />
          <div className="row" style={{ justifyContent: 'center' }}><Link className="btn sec" to={`/h/${site.slug}/my/${b.token}`}>{t('เปิดหน้า “การจองของฉัน”')}</Link><Link className="btn ghost" to={`/h/${site.slug}`}>{t('กลับหน้าแรก')}</Link></div>
        </div>
      </div>
    );
  }
  return (
    <div className="wrap" style={{ maxWidth: 680, paddingTop: 32, paddingBottom: 48 }}>
      <h1 style={{ fontSize: 26, marginBottom: 4 }}>{t('การจองของฉัน')}</h1>
      <p className="muted" style={{ marginBottom: 16 }}>{t('ลิงก์ส่วนตัว ไม่ต้องกรอกรหัส · อย่าส่งต่อให้ผู้อื่น')}</p>
      <LineConnected site={site} state={q.get('line')} />
      <ReservationCard site={site} b={b} actions={site.open} onChange={refresh} />
    </div>
  );
}
