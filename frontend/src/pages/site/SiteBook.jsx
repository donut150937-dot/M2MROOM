// หน้ากรอกข้อมูลและชำระเงิน: ล็อกห้องไว้ N นาที ระหว่างลูกค้ากรอก/โอน
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { apiUrl } from '../../api/client.js';
import { Field, Area, Check, KV, SlipInput, QR, Countdown, Icon, Loading, LineProfile } from '../../components/ui.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getHoldKey, releaseHold } from './SiteLayout.jsx';
import { RefundAccFields } from '../../components/RefundAcc.jsx';

let releaseTimer = null;
import { th, thShort, money, WD, parse, kdBreak } from '../../utils/format.js';

export default function SiteBook() {
  const { site } = useOutletContext();
  const s = site.settings, slug = site.slug, nt = s.notify;
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const ci = sp.get('ci'), co = sp.get('co'), g = +(sp.get('g') || 2);
  const ids = (sp.get('rooms') || '').split(',').filter(Boolean);
  const back = `/h/${slug}?ci=${ci}&co=${co}&g=${g}&rooms=${ids.join(',')}`; // กลับไปเลือกห้องใหม่ โดยติ๊กห้องเดิมไว้ให้
  const [quote, setQuote] = useState(null);
  const [err, setErr] = useState('');
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);
  const [f, setF] = useState({ fname: '', lname: '', phone: '', email: '', note: '', viaEmail: nt.email, viaLine: false, lineName: '', wantTax: false, tax: { name: '', taxId: '', phone: '', branch: 'สำนักงานใหญ่', address: '' }, accept: false, refundAcc: { bank: '', no: '', name: '' } });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setTax = (k) => (e) => setF({ ...f, tax: { ...f.tax, [k]: e.target.value } });

  const hold = useCallback(() => {
    setExpired(false); setErr('');
    publicApi.hold(slug, { holdKey: getHoldKey(), roomIds: ids, ci, co }).then(setQuote).catch((x) => setErr(x.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, ci, co, sp.get('rooms')]);
  // ล็อกห้องเมื่อเข้าหน้านี้ · ออกจากหน้า/ย้อนกลับไปเลือกห้องใหม่ = ปล่อยห้องทันที
  // (หน่วง 0ms เพื่อไม่ปล่อยห้องตอน React mount ซ้ำ หรือตอนลบห้องบางห้องแล้วล็อกชุดใหม่)
  useEffect(() => {
    if (!ids.length) { releaseHold(slug); return undefined; }
    clearTimeout(releaseTimer); hold();
    return () => { releaseTimer = setTimeout(() => releaseHold(slug), 0); };
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps
  // ปิดแท็บ/ออกไปเว็บอื่น = ปล่อยห้อง · กดย้อนกลับมาหน้านี้จากแคชเบราว์เซอร์ = ล็อกใหม่
  // (สลับไปแอปธนาคารเพื่อโอนเงินไม่นับว่าออก ห้องยังล็อกอยู่)
  useEffect(() => {
    if (!ids.length) return undefined;
    const onHide = () => releaseHold(slug);
    const onShow = (e) => { if (e.persisted) hold(); };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => { window.removeEventListener('pagehide', onHide); window.removeEventListener('pageshow', onShow); };
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ci || !co || !ids.length) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>ยังไม่ได้เลือกห้อง</h1><Link className="btn" to={`/h/${slug}`}>เลือกห้อง</Link></div>;
  if (err) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{err}</h1><Link className="btn" to={back}>เลือกห้องใหม่</Link></div>;
  if (!quote) return <Loading />;
  const nums = quote.lines.map((l) => l.number).join(', ');
  if (expired) {
    return (
      <div className="wrap lock"><span style={{ color: 'var(--danger)' }}><Icon name="lock" size={30} /></span><h1 style={{ fontSize: 24 }}>หมดเวลาล็อกห้องแล้ว</h1>
        <p className="muted">ห้อง {nums} ถูกปล่อยให้ลูกค้าคนอื่นจองได้ หากยังว่างอยู่ คุณล็อกใหม่ได้ทันที</p>
        <div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={hold}>ล็อกห้องเดิมอีกครั้ง</button><Link className="btn sec" to={back}>เลือกห้องใหม่</Link></div></div>
    );
  }

  // LINE Login จริง: เปิด popup → backend คุยกับ LINE → ส่ง lineToken กลับมาด้วย postMessage
  function lineLogin() {
    if (!nt.lineLogin) { setF((x) => ({ ...x, viaLine: true, lineName: x.name || 'ผู้เข้าพัก' })); return; } // โหมดจำลอง
    const url = apiUrl(publicApi.lineLoginPath(slug));
    const apiOrigin = new URL(url, window.location.href).origin;
    const w = window.open(url, 'line-login', 'width=480,height=680');
    if (!w) { toast('เบราว์เซอร์บล็อกหน้าต่าง LINE — อนุญาต popup แล้วลองใหม่', true); return; }
    const onMsg = (e) => {
      if (e.origin !== apiOrigin || e.data?.type !== 'hotelhub-line') return;
      window.removeEventListener('message', onMsg);
      if (e.data.error) toast('เชื่อมต่อ LINE ไม่สำเร็จ', true);
      else setF((x) => ({ ...x, viaLine: true, lineName: e.data.name, linePic: e.data.pic || '', lineToken: e.data.token }));
    };
    window.addEventListener('message', onMsg);
  }

  const removeRoom = (id) => nav(`/h/${slug}/book?ci=${ci}&co=${co}&g=${g}&rooms=${ids.filter((x) => x !== id).join(',')}`);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await publicApi.book(slug, { holdKey: getHoldKey(), ci, co, guests: g, ...f, slip });
      toast('จองสำเร็จ' + (r.sent ? ' · ส่งรายละเอียดทาง ' + r.sent : ''));
      nav(`/h/${slug}/done/${r.token}`);
    } catch (x) {
      if (x.data?.holdExpired) setExpired(true);
      toast(x.message, true);
    } finally { setBusy(false); }
  };
  const kd = quote.keyDeposit;
  const canCancel = s.cancelDays > 0 ? `ยกเลิกฟรีก่อนเข้าพัก ${s.cancelDays} วัน` : 'ไม่สามารถยกเลิก/คืนเงินได้';

  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <Link to={back}>← เปลี่ยนห้อง</Link>
      <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: '12px 0 4px' }}>
        <div><b>ล็อกห้อง {nums} ไว้ให้คุณแล้ว</b><div className="sm">ชำระเงินและแนบสลิปภายในเวลาที่เหลือ หากไม่ทัน ห้องจะถูกปล่อยว่างให้ผู้อื่นจอง</div></div>
        <div style={{ fontSize: 26, fontWeight: 700 }}><Countdown until={quote.until} onEnd={() => setExpired(true)} /></div>
      </div>
      <div className="steps" style={{ marginTop: 12 }}><span className="pill bk-checked_out">1 เลือกห้อง ✓</span><span className="pill bk-confirmed">2 ข้อมูลและชำระเงิน</span><span className="pill bk-checked_out">3 ยืนยัน</span></div>

      <form className="row" style={{ alignItems: 'flex-start', gap: 24 }} onSubmit={submit}>
        <div className="stack" style={{ flex: '999 1 480px', minWidth: 0 }}>
          <div className="card stack"><h2 style={{ fontSize: 20 }}>ข้อมูลผู้จอง</h2>
            <div className="grid"><Field label="ชื่อ" value={f.fname} onChange={set('fname')} required autoComplete="given-name" /><Field label="นามสกุล" value={f.lname} onChange={set('lname')} required autoComplete="family-name" /></div>
            <div className="grid"><Field label="เบอร์โทรศัพท์ (ใช้ค้นหาการจอง)" type="tel" value={f.phone} onChange={set('phone')} required /></div>
            <Field label="อีเมล" type="email" value={f.email} onChange={set('email')} />
            <Area label="คำขอพิเศษ" value={f.note} onChange={set('note')} placeholder="เช่น ขอห้องติดกัน, มาถึงดึก" />
          </div>

          {kd.amount > 0 && <div className="card stack-sm"><h2 style={{ fontSize: 20 }}>บัญชีสำหรับรับ{kd.label}คืน</h2>
            <p className="muted sm">ที่พักจะโอน{kd.label} {money(kd.amount)} คืนเข้าบัญชีนี้หลังเช็คเอาท์ · กรุณากรอกให้ถูกต้อง</p>
            <RefundAccFields required value={f.refundAcc} onChange={(v) => setF({ ...f, refundAcc: v })} />
          </div>}

          <div className="card stack-sm"><h2 style={{ fontSize: 20 }}>รับรหัสการจองและการแจ้งเตือนทาง</h2>
            <p className="muted sm">เราจะส่งรหัสการจอง ลิงก์ดูการจอง สถานะการชำระเงิน และเตือนก่อนวันเข้าพัก {nt.reminderDays} วัน — ไม่ต้องกลัวลืมรหัส</p>
            {nt.email && <Check label={<>อีเมล <span className="muted sm">(กรอกอีเมลด้านบน)</span></>} checked={f.viaEmail} onChange={set('viaEmail')} />}
            {nt.line && <>
              <Check label={<>LINE <span className="muted sm">ผ่าน LINE OA {nt.lineOA}</span></>} checked={f.viaLine} onChange={set('viaLine')} />
              <div className="row" style={{ paddingLeft: 30 }}>
                <button type="button" className="btn sm" style={{ background: '#06C755', borderColor: '#06C755' }} onClick={lineLogin}>เข้าสู่ระบบด้วย LINE และเพิ่มเพื่อน</button>
                <span className="sm" style={f.lineName ? { color: '#06893B', fontWeight: 600 } : { color: 'var(--muted)' }}>{f.lineName ? <>✓ เชื่อมต่อแล้ว: {f.linePic ? <LineProfile name={f.lineName} pic={f.linePic} size={24} /> : f.lineName}{nt.lineLogin ? '' : ' (จำลอง LINE Login)'}</> : 'ยังไม่เชื่อมต่อ'}</span>
              </div>
            </>}
            {!nt.email && !nt.line && <p className="muted">ที่พักนี้ยังไม่เปิดการแจ้งเตือนออนไลน์ กรุณาบันทึกรหัสการจองไว้ในหน้าถัดไป</p>}
          </div>

          <details className="card stack-sm"><summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 17 }}>ต้องการ{s.invoiceVat ? 'ใบกำกับภาษี' : 'ใบเสร็จเต็มรูป'}</summary>
            <Check label={'ขอ' + (s.invoiceVat ? 'ใบกำกับภาษีเต็มรูป' : 'ใบเสร็จรับเงินเต็มรูป')} checked={f.wantTax} onChange={set('wantTax')} />
            <div className="grid">
              <Field label="ชื่อผู้ซื้อ / บริษัท" value={f.tax.name} onChange={setTax('name')} />
              <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" inputMode="numeric" maxLength={13} value={f.tax.taxId} onChange={setTax('taxId')} />
              <Field label="เบอร์โทร" type="tel" value={f.tax.phone} onChange={setTax('phone')} />
              <Field label="สาขา" value={f.tax.branch} onChange={setTax('branch')} />
            </div>
            <Area label="ที่อยู่" value={f.tax.address} onChange={setTax('address')} />
          </details>

          <div className="card stack"><h2 style={{ fontSize: 20 }}>ชำระเงิน{s.depositPct < 100 && ` (มัดจำ ${s.depositPct}%)`}</h2>
            {s.promptpay || s.bankAcc ? (
              <div className="row" style={{ gap: 24, alignItems: 'center' }}>
                {s.promptpay && <QR promptpay={s.promptpay} amount={quote.payNow} />}
                <div className="stack-sm" style={{ flex: '1 1 220px' }}>
                  <span className="muted">ยอดที่ต้องชำระ (ยอดเดียวทุกห้อง)</span><b style={{ fontSize: 30 }}>{money(quote.payNow)}</b>
                  {kd.online > 0 && <span className="sm muted">ค่าห้อง {money(quote.roomDep)} + {kd.label} {money(kd.online)}</span>}
                  {s.promptpay && <span>พร้อมเพย์: <b>{s.promptpay}</b></span>}
                  {s.bankAcc && <span>{s.bank} <b>{s.bankAcc}</b></span>}
                  <span className="muted sm">ชื่อบัญชี {s.accName || site.name}</span>
                </div>
              </div>
            ) : <p className="muted">ที่พักจะติดต่อกลับเพื่อแจ้งช่องทางชำระ</p>}
            <SlipInput value={slip} onChange={setSlip} demo={{ amount: quote.payNow, from: [f.fname, f.lname].filter(Boolean).join(' ') || 'ผู้จอง', to: site.name }} />
            {kd.amount > 0 && <div className="banner" style={{ background: '#FBF3E4', color: '#4a3000', margin: 0, fontSize: 14, display: 'block' }}><b>{kd.label} รวม {money(kd.amount)}</b> ({kdBreak(kd.items, quote.lines.length)}) {kd.online ? <b>รวมอยู่ในยอดที่ต้องโอนตอนนี้แล้ว</b> : 'ชำระที่เคาน์เตอร์ตอนเช็คอิน'} และได้รับคืนหลังเช็คเอาท์</div>}
            <p className="muted sm">ยังไม่สะดวกแนบตอนนี้? กดจองได้ แล้วแนบสลิปผ่านลิงก์ที่ส่งให้ ภายในเวลาที่ล็อกห้องไว้</p>
          </div>
        </div>

        <aside className="card stack-sm" style={{ flex: '1 1 340px', minWidth: 0, position: 'sticky', top: 16 }}>
          <h3>สรุปการจอง · {quote.lines.length} ห้อง</h3>
          <KV k="เช็คอิน">{th(ci)} · <b>ตั้งแต่ {s.checkin} น.</b></KV><KV k="เช็คเอาท์">{th(co)} · <b>ก่อน {s.checkout} น.</b></KV><KV k="ผู้เข้าพัก">{g} ท่าน</KV>
          {quote.lines.map((l) => (
            <div key={l.roomId} style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: '10px 12px' }}>
              <div className="row between"><b>ห้อง {l.number}</b><span>{money(l.total)}</span></div>
              <div className="row between"><span className="muted sm">{l.typeName} · {l.capacity} ท่าน</span>{quote.lines.length > 1 && <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: 0 }} onClick={() => removeRoom(l.roomId)}>เอาออก</button>}</div>
              <details><summary className="muted sm" style={{ cursor: 'pointer' }}>ราคาแต่ละคืน</summary>
                {l.nightly.map((n) => <div key={n.date} className="row between sm" style={{ padding: '2px 0' }}><span>{WD[parse(n.date).getDay()]} {thShort(n.date)}</span><span>{money(n.price)}</span></div>)}
              </details>
            </div>
          ))}
          {quote.capacity < g && <div className="banner" style={{ background: '#FBE7C2', color: '#5b3a00', margin: 0, fontSize: 14 }}>ห้องที่เลือกรองรับ {quote.capacity} ท่าน (คุณระบุ {g} ท่าน) <Link to={back}>เพิ่มห้อง</Link></div>}
          <div className="kv" style={{ fontSize: 19, fontWeight: 700 }}><span>ยอดรวม</span><span>{money(quote.total)}</span></div>
          {kd.online > 0 && <KV k={kd.label + ' (ได้คืน)'}>{money(kd.online)}</KV>}
          {(s.depositPct < 100 || kd.online > 0) && <><KV k="ชำระตอนนี้"><b>{money(quote.payNow)}</b></KV>{quote.payAtHotel > 0 && <KV k="ชำระที่ที่พัก">{money(quote.payAtHotel)}</KV>}</>}
          <p className="muted sm">{canCancel}{s.terms && ' · ' + s.terms}</p>
          <Check label="ยอมรับเงื่อนไขการจอง" checked={f.accept} onChange={set('accept')} required />
          <button className="btn block" style={{ minHeight: 50 }} disabled={busy}>ยืนยันการจอง {quote.lines.length} ห้อง</button>
        </aside>
      </form>
    </div>
  );
}
