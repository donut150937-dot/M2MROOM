// หน้ากรอกข้อมูลและชำระเงิน: ล็อกห้องไว้ N นาที ระหว่างลูกค้ากรอก/โอน
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { apiUrl } from '../../api/client.js';
import { Field, Area, Check, KV, SlipInput, QR, Countdown, Icon, Loading, LineProfile } from '../../components/ui.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getHoldKey, releaseHold, parkHold } from './SiteLayout.jsx';
import { RefundAccFields } from '../../components/RefundAcc.jsx';
import PayMethods, { hasPay } from '../../components/PayMethods.jsx';
import { LINE_RESULT, saveDraft, takeDraft, lineResult, firstNotice, clearLineState } from '../../utils/lineConnect.js';

let releaseTimer = null, keepHold = false;
import { th, thShort, money, WD, parse, kdBreak, termsList } from '../../utils/format.js';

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
  const path = window.location.pathname + window.location.search;
  // กลับมาจากหน้า LINE: ดึงข้อมูลที่กรอกไว้ + ห้องที่ล็อกไว้ (holdKey) คืน ก่อนล็อกห้อง
  const [f, setF] = useState(() => {
    const base = { fname: '', lname: '', phone: '', email: '', note: '', viaEmail: nt.email, viaLine: false, lineName: '', wantTax: false, tax: { name: '', taxId: '', phone: '', branch: 'สำนักงานใหญ่', address: '' }, accept: false, refundAcc: { bank: '', no: '', name: '' } };
    const d = takeDraft(slug, path), lr = lineResult(slug);
    const x = d ? { ...base, ...d.f } : base;
    return lr && !lr.error && lr.token ? { ...x, viaLine: true, lineName: lr.name, linePic: lr.pic, lineToken: lr.token } : x;
  });
  const [lw, setLw] = useState(false); // Alert รอเชื่อมต่อ LINE
  // ผลจากหน้าต่าง LINE (แท็บ/หน้าต่างอื่น) → อัปเดตทันที
  useEffect(() => {
    const on = (e) => {
      if (e.key !== LINE_RESULT) return;
      const r = lineResult(slug);
      if (!r) return;
      setLw(false);
      if (r.error || !r.token) toast('เชื่อมต่อ LINE ไม่สำเร็จ ลองใหม่อีกครั้ง', true);
      else { setF((x) => ({ ...x, viaLine: true, lineName: r.name, linePic: r.pic, lineToken: r.token })); toast('เชื่อมต่อ LINE แล้ว: ' + r.name); }
    };
    window.addEventListener('storage', on);
    // เพิ่งกลับมาจากหน้า LINE ในหน้านี้: แจ้งผล
    const r = firstNotice(slug);
    if (r) toast(r.error || !r.token ? 'เชื่อมต่อ LINE ไม่สำเร็จ ลองใหม่อีกครั้ง' : 'เชื่อมต่อ LINE แล้ว: ' + r.name, !!(r.error || !r.token));
    return () => window.removeEventListener('storage', on);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  // ดึงข้อมูลจากเซิร์ฟเวอร์ (ผูกกับห้องที่ล็อกไว้): มือถือกลับจาก LINE มาเป็นหน้าใหม่ = ข้อมูลที่กรอกไว้ยังอยู่
  // กลับมาที่หน้าจองเดิม (สลับแท็บ/แอป) = ได้ผลเชื่อม LINE ทันที
  const sync = useCallback(async (withDraft) => {
    let st; try { st = await publicApi.holdState(slug, getHoldKey()); } catch { return; }
    if (!st?.active) return;
    setF((x) => {
      const blank = !x.fname && !x.phone && !x.email;
      let y = withDraft && blank && st.draft ? { ...x, ...st.draft, tax: { ...x.tax, ...(st.draft.tax || {}) }, refundAcc: { ...x.refundAcc, ...(st.draft.refundAcc || {}) } } : x;
      if (x.lineToken) y = { ...y, viaLine: true, lineName: x.lineName, linePic: x.linePic, lineToken: x.lineToken };
      else if (st.line) y = { ...y, viaLine: true, lineName: st.line.name, linePic: st.line.pic, lineToken: st.line.token };
      return y;
    });
    if (st.line) setLw(false);
  }, [slug]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') sync(false); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis); };
  }, [sync]);
  // ระหว่างรอ LINE: เช็คผลจากเซิร์ฟเวอร์ทุก 3 วินาที (กรณี LINE เสร็จในหน้าต่าง/แอปอื่น)
  useEffect(() => { if (!lw) return undefined; const t = setInterval(() => sync(false), 3000); return () => clearInterval(t); }, [lw, sync]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setTax = (k) => (e) => setF({ ...f, tax: { ...f.tax, [k]: e.target.value } });

  const hold = useCallback(() => {
    setExpired(false); setErr('');
    publicApi.hold(slug, { holdKey: getHoldKey(), roomIds: ids, ci, co }).then((q) => { setQuote(q); sync(true); }).catch((x) => setErr(x.message));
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
    const onHide = () => { if (!keepHold) releaseHold(slug); }; // ไปหน้า LINE ในหน้าเดิม = ยังล็อกห้องไว้
    const onShow = (e) => { keepHold = false; if (e.persisted) hold(); }; // กดย้อนกลับจากหน้า LINE = ล็อกห้องเดิมคืน
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => { window.removeEventListener('pagehide', onHide); window.removeEventListener('pageshow', onShow); };
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps
  // มือถือปิดแท็บ/ปัดปิดแอปโดยไม่แจ้งเว็บ → ใช้ "ออกจากหน้าจอ" แทน: ปล่อยห้องทันที
  // กลับมาที่หน้านี้ (เช่น ไปโอนเงินแล้วกลับมา) = ล็อกห้องเดิมคืน เวลาเดิม · ห้องถูกจองไประหว่างนั้น = แจ้งให้เลือกห้องใหม่
  const untilRef = useRef(null);
  untilRef.current = quote?.until || null;
  // เริ่มชำระเงินแล้ว (แตะส่วนชำระเงิน: บันทึก QR / คัดลอกเลขบัญชี / แนบสลิป) → สลับไปแอปธนาคาร ห้องยังล็อกไว้จนหมดเวลานับถอยหลัง
  const payingRef = useRef(false);
  useEffect(() => {
    if (!ids.length) return undefined;
    const onVis = () => {
      if (document.visibilityState === 'hidden') { if (!keepHold && !payingRef.current && untilRef.current) parkHold(slug); return; }
      // กลับมาบนหน้าจอได้ = หน้านี้ไม่ได้ออกไปไหน (iPhone เปิด LINE แยกออกไป หน้าจองเดิมยังอยู่) → ทำงานปกติ ปิดเมื่อไรห้องว่าง
      keepHold = false;
      if (!untilRef.current) return;
      if (new Date(untilRef.current) <= new Date()) setExpired(true); // หมดเวลาแล้ว ไม่ต่อเวลาให้
      else hold();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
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

  // LINE Login จริง: บันทึกข้อมูลที่กรอกไว้ → เปิดหน้าต่าง LINE + Alert รอจนเสร็จ
  // เสร็จแล้วหน้า /line-done ส่งผลกลับมา (ดู utils/lineConnect.js) · การจองไม่หาย แม้มือถือเปิด LINE เป็นแท็บใหม่
  // มือถือ: ไปหน้า LINE ในหน้านี้ (ไม่เปิดแท็บใหม่) · ห้องยังล็อกไว้ · ข้อมูลที่กรอกเก็บไว้ที่เซิร์ฟเวอร์ด้วย (ผูกกับการล็อกห้อง)
  // คอมพิวเตอร์: หน้าต่างเล็ก + Alert รอจนเสร็จเหมือนเดิม
  async function lineLogin() {
    if (!nt.lineLogin) { setF((x) => ({ ...x, viaLine: true, lineName: x.name || 'ผู้เข้าพัก' })); return; } // โหมดจำลอง
    saveDraft(slug, path, f);
    const hk = getHoldKey();
    const { lineToken, ...draft } = f; // eslint-disable-line no-unused-vars
    const saved = publicApi.holdDraft(slug, hk, draft).catch(() => null);
    const mobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768;
    const url = apiUrl(publicApi.lineLoginPath(slug)) + '?ret=' + encodeURIComponent(path) + '&hk=' + encodeURIComponent(hk) + (mobile ? '&park=1' : '');
    const w = mobile ? null : window.open(url, 'line-login', 'width=480,height=720');
    if (!w) { keepHold = true; setLw(true); await saved; window.location.href = mobile ? url : url + '&park=1'; return; } // ออกจากหน้านี้ = ปล่อยห้องระหว่างไป LINE
    setLw(true);
  }

  const removeRoom = (id) => nav(`/h/${slug}/book?ci=${ci}&co=${co}&g=${g}&rooms=${ids.filter((x) => x !== id).join(',')}`);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await publicApi.book(slug, { holdKey: getHoldKey(), ci, co, guests: g, ...f, slip });
      clearLineState();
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

          <div className="card stack" onPointerDownCapture={() => { payingRef.current = true; }}><h2 style={{ fontSize: 20 }}>ชำระเงิน{s.depositPct < 100 && ` (มัดจำ ${s.depositPct}%)`}</h2>
            {hasPay(s) ? <>
              <div className="stack-sm">
                <span className="muted">ยอดที่ต้องชำระ (ยอดเดียวทุกห้อง)</span><b style={{ fontSize: 30 }}>{money(quote.payNow)}</b>
                {kd.online > 0 && <span className="sm muted">ค่าห้อง {money(quote.roomDep)} + {kd.label} {money(kd.online)}</span>}
              </div>
              <PayMethods s={s} amount={quote.payNow} name={site.name} />
            </> : <p className="muted">ที่พักจะติดต่อกลับเพื่อแจ้งช่องทางชำระ</p>}
            <SlipInput value={slip} onChange={setSlip} demo={{ amount: quote.payNow, from: [f.fname, f.lname].filter(Boolean).join(' ') || 'ผู้จอง', to: site.name }} />
            {kd.amount > 0 && <div className="banner" style={{ background: '#FBF3E4', color: '#4a3000', margin: 0, fontSize: 14, display: 'block' }}><b>{kd.label} รวม {money(kd.amount)}</b> ({kdBreak(kd.items, quote.lines.length)}) {kd.online ? <b>รวมอยู่ในยอดที่ต้องโอนตอนนี้แล้ว</b> : 'ชำระที่เคาน์เตอร์ตอนเช็คอิน'} และได้รับคืนหลังเช็คเอาท์</div>}
            <p className="muted sm">ยังไม่สะดวกแนบตอนนี้? กดจองได้ แล้วแนบสลิปผ่านลิงก์ที่ส่งให้ ภายในเวลาที่ล็อกห้องไว้</p>
          </div>
        </div>

        <aside className="card stack-sm" style={{ flex: '1 1 340px', minWidth: 0, position: 'sticky', top: 16 }}>
          <h3>สรุปการจอง · {quote.lines.length} ห้อง</h3>
          <KV k="เช็คอิน">{th(ci)} · <b>{site.lateNight?.date === ci ? "เข้าพักได้ทันที" : `ตั้งแต่ ${s.checkin} น.`}</b></KV><KV k="เช็คเอาท์">{th(co)} · <b>ก่อน {s.checkout} น.</b></KV><KV k="ผู้เข้าพัก">{g} ท่าน</KV>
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
          <div className="sm" style={{ background: 'var(--soft)', borderRadius: 10, padding: '10px 12px' }}>
            <b style={{ display: 'block', marginBottom: 4 }}>เงื่อนไขการจอง</b>
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4, lineHeight: 1.55, color: 'var(--muted)' }}>
              {[canCancel, ...termsList(s.terms)].map((t, i) => <li key={i}>{t}</li>)}
            </ol>
          </div>
          <Check label="ยอมรับเงื่อนไขการจอง" checked={f.accept} onChange={set('accept')} required />
          <button className="btn block" style={{ minHeight: 50 }} disabled={busy}>ยืนยันการจอง {quote.lines.length} ห้อง</button>
        </aside>
      </form>
      {lw && <div className="ov alert-ov">
        <div className="alertbox" role="alertdialog" aria-modal="true" aria-label="กำลังเชื่อมต่อ LINE">
          <span className="alert-ic" style={{ background: '#06C755' }} aria-hidden="true">L</span>
          <b className="alert-tt">กำลังเชื่อมต่อ LINE…</b>
          <p className="alert-tx">เข้าสู่ระบบ LINE และเพิ่มเพื่อนในหน้าต่าง LINE ให้เสร็จ แล้วระบบจะพากลับมาที่การจองนี้เอง</p>
          <p className="muted sm" style={{ margin: 0 }}>ข้อมูลที่กรอกไว้และห้อง {nums} ที่ล็อกไว้จะไม่หาย</p>
          <div className="alert-bt">
            <button type="button" className="btn ghost" onClick={() => setLw(false)}>ยกเลิก</button>
            <button type="button" className="btn" style={{ background: '#06C755', borderColor: '#06C755' }} onClick={lineLogin}>เปิดหน้า LINE อีกครั้ง</button>
          </div>
        </div>
      </div>}
    </div>
  );
}
