// หน้ากรอกข้อมูลและชำระเงิน: ล็อกห้องไว้ N นาที ระหว่างลูกค้ากรอก/โอน
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { apiUrl } from '../../api/client.js';
import { Field, Area, Check, KV, SlipInput, QR, Countdown, Icon, Loading, LineProfile } from '../../components/ui.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getHoldKey, releaseHold, parkHold } from './SiteLayout.jsx';
import { RefundAccFields } from '../../components/RefundAcc.jsx';
import RoomQty from '../../components/RoomQty.jsx';
import PayMethods, { hasPay } from '../../components/PayMethods.jsx';
import { LINE_RESULT, saveDraft, takeDraft, lineResult, firstNotice, clearLineState } from '../../utils/lineConnect.js';

let releaseTimer = null, keepHold = false;
import { th, thShort, money, wd, parse, kdBreak } from '../../i18n/format.js';
import { Was, CutTag } from '../../components/PriceCut.jsx';
import { BookingTerms } from '../../components/BookingTerms.jsx';
import { curLang, t, tx } from '../../i18n/index.js';

const HEAD_OFFICE = 'สำนักงานใหญ่'; // ข้อมูลที่ไปอยู่บนใบกำกับภาษี (ไทยเสมอ) · ภาษาอื่นเว้นว่าง = ระบบใส่ให้

// รายการที่ยังกรอกไม่ครบ/ไม่ถูกต้อง [{label, el}] — แสดงข้างปุ่มยืนยัน แทนการเด้งขึ้นไปที่ช่องนั้นเองโดยลูกค้าไม่รู้ว่าเกิดอะไรขึ้น
function findMissing(form, f, nt) {
  if (!form) return [];
  const out = [...form.elements].filter((x) => x.willValidate && !x.checkValidity()).map((el) => {
    const label = (el.labels?.[0]?.textContent || '').trim();
    return { el, label: el.value && el.type !== 'checkbox' ? t('{0} ไม่ถูกต้อง', [label]) : label };
  });
  const lineOk = f.viaLine && (!nt.lineLogin || !!f.lineToken), box = form.querySelector('#book-notify');
  if (f.viaLine && !lineOk) out.push({ el: box, label: t('กดเข้าสู่ระบบด้วย LINE (หรือเอาติ๊ก LINE ออก)') });
  else if (nt.email && f.viaEmail && !f.email.trim() && !lineOk) out.push({ el: form.querySelector('input[type=email]'), label: nt.line ? t('อีเมล (หรือเข้าสู่ระบบด้วย LINE)') : t('อีเมล') });
  else if ((nt.email || nt.line) && !f.viaEmail && !lineOk) out.push({ el: box, label: t('เลือกช่องทางรับรหัสการจอง') });
  return out;
}
function goTo(el) {
  const d = el.closest('details'); if (d) d.open = true;
  el.scrollIntoView({ block: 'center' });
  if (el.matches('input,select,textarea')) el.focus({ preventScroll: true });
}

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
  const [xb, setXb] = useState(false); // กำลังคิดยอดใหม่หลังติ๊กรายการเสริม
  const picksRef = useRef(null);
  picksRef.current = quote ? quote.extras.flatMap((x) => Object.entries(x.rooms).map(([room, qty]) => ({ id: x.id, qty, room }))) : undefined;
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);
  const path = window.location.pathname + window.location.search;
  // กลับมาจากหน้า LINE: ดึงข้อมูลที่กรอกไว้ + ห้องที่ล็อกไว้ (holdKey) คืน ก่อนล็อกห้อง
  const [f, setF] = useState(() => {
    const base = { fname: '', lname: '', phone: '', email: '', note: '', viaEmail: nt.email, viaLine: false, lineName: '', wantTax: false, tax: { name: '', taxId: '', phone: '', branch: curLang() === 'th' ? HEAD_OFFICE : '', address: '' }, accept: false, refundAcc: { bank: '', no: '', name: '' } };
    const d = takeDraft(slug, path), lr = lineResult(slug);
    const x = d ? { ...base, ...d.f, ...(nt.lineLogin ? { viaLine: false, lineName: '', linePic: '' } : {}) } : base; // ผล LINE มาจาก lineResult / เซิร์ฟเวอร์เท่านั้น
    return lr && !lr.error && lr.token ? { ...x, viaLine: true, lineName: lr.name, linePic: lr.pic, lineToken: lr.token } : x;
  });
  const [lw, setLw] = useState(false); // Alert รอเชื่อมต่อ LINE
  // เก็บข้อมูลที่กรอกไว้ในเครื่องลูกค้าระหว่างจอง: มือถือโหลดหน้าใหม่เองหลังไปแอปธนาคาร = ไม่ต้องกรอกใหม่ (ลบเมื่อจองสำเร็จ · หมดอายุ 40 นาที)
  useEffect(() => {
    if (!f.fname && !f.phone) return undefined;
    const k = setTimeout(() => saveDraft(slug, path, f), 400);
    return () => clearTimeout(k);
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tried, setTried] = useState(false); // กดยืนยันแล้วแต่ยังกรอกไม่ครบ → บอกรายการที่ขาดข้างปุ่ม
  const [miss, setMiss] = useState([]);
  const [fail, setFail] = useState('');
  const [netErr, setNetErr] = useState(false);
  const formRef = useRef(null), againRef = useRef(null), busyRef = useRef(false);
  useEffect(() => { if (tried) setMiss(findMissing(formRef.current, f, nt)); }, [tried, f]); // eslint-disable-line react-hooks/exhaustive-deps
  // ผลจากหน้าต่าง LINE (แท็บ/หน้าต่างอื่น) → อัปเดตทันที
  useEffect(() => {
    const on = (e) => {
      if (e.key !== LINE_RESULT) return;
      const r = lineResult(slug);
      if (!r) return;
      setLw(false);
      if (r.error || !r.token) toast(t('เชื่อมต่อ LINE ไม่สำเร็จ ลองใหม่อีกครั้ง'), true);
      else { setF((x) => ({ ...x, viaLine: true, lineName: r.name, linePic: r.pic, lineToken: r.token })); toast(t('เชื่อมต่อ LINE แล้ว: {0}', [r.name])); }
    };
    window.addEventListener('storage', on);
    // เพิ่งกลับมาจากหน้า LINE ในหน้านี้: แจ้งผล
    const r = firstNotice(slug);
    if (r) toast(r.error || !r.token ? t('เชื่อมต่อ LINE ไม่สำเร็จ ลองใหม่อีกครั้ง') : t('เชื่อมต่อ LINE แล้ว: {0}', [r.name]), !!(r.error || !r.token));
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

  const gotQuote = (q) => { setQuote(q); if (q.extrasGone.length) toast(t('{0} ไม่พร้อมให้บริการแล้ว จึงไม่ได้เพิ่มในการจอง', [q.extrasGone.join(', ')]), true); };
  // เลือกรายการเสริมของห้อง room (จองหลายห้อง = ลูกค้าระบุว่าห้องไหนต้องการ): เซิร์ฟเวอร์ตรวจว่ายังเปิดอยู่ แล้วคิดยอดใหม่ให้ (เวลาล็อกห้องเท่าเดิม)
  const pickExtra = async (id, room, qty) => {
    setXb(true);
    try { gotQuote(await publicApi.hold(slug, { holdKey: getHoldKey(), roomIds: ids, ci, co, extras: [...picksRef.current.filter((x) => x.id !== id || x.room !== room), ...(qty > 0 ? [{ id, qty, room }] : [])] })); }
    catch (x) { toast(x.message, true); } finally { setXb(false); }
  };
  const hold = useCallback((again) => {
    clearTimeout(againRef.current);
    if (again === true && (busyRef.current || document.visibilityState === 'hidden')) return;
    setExpired(false); setErr('');
    publicApi.hold(slug, { holdKey: getHoldKey(), roomIds: ids, ci, co, extras: picksRef.current }).then((q) => { gotQuote(q); sync(true); }).catch((x) => {
      const net = !x.status || x.status >= 500;
      // เน็ตสะดุดตอนกลับมาจากแอปอื่น: อยู่หน้าเดิม ข้อมูลไม่หาย แล้วลองใหม่เอง
      if (net && untilRef.current && new Date(untilRef.current) > new Date()) { againRef.current = setTimeout(() => hold(true), 3000); return; }
      setNetErr(net); setErr(x.message);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, ci, co, sp.get('rooms'), curLang()]);
  // ล็อกห้องเมื่อเข้าหน้านี้ · ออกจากหน้า/ย้อนกลับไปเลือกห้องใหม่ = ปล่อยห้องทันที
  // (หน่วง 0ms เพื่อไม่ปล่อยห้องตอน React mount ซ้ำ หรือตอนลบห้องบางห้องแล้วล็อกชุดใหม่)
  // กลับมาที่หน้านี้: ล็อกคืนทันที แล้วล็อกซ้ำอีกครั้ง เผื่อสัญญาณ "ออกจากหน้าจอ" มาถึงเซิร์ฟเวอร์ทีหลัง
  const rehold = () => { hold(); clearTimeout(againRef.current); againRef.current = setTimeout(() => hold(true), 3000); };
  useEffect(() => {
    if (!ids.length) { releaseHold(slug); return undefined; }
    clearTimeout(releaseTimer); hold();
    return () => { clearTimeout(againRef.current); releaseTimer = setTimeout(() => releaseHold(slug), 0); };
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps
  // ปิดแท็บ/ออกไปเว็บอื่น = ปล่อยห้อง · กดย้อนกลับมาหน้านี้จากแคชเบราว์เซอร์ = ล็อกใหม่
  // (สลับไปแอปธนาคารเพื่อโอนเงินไม่นับว่าออก ห้องยังล็อกอยู่)
  useEffect(() => {
    if (!ids.length) return undefined;
    const onHide = () => { if (!keepHold) releaseHold(slug); }; // ไปหน้า LINE ในหน้าเดิม = ยังล็อกห้องไว้
    const onShow = (e) => { keepHold = false; if (e.persisted) rehold(); }; // กดย้อนกลับจากหน้า LINE = ล็อกห้องเดิมคืน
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
      else rehold();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ci || !co || !ids.length) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{t('ยังไม่ได้เลือกห้อง')}</h1><Link className="btn" to={`/h/${slug}`}>{t('เลือกห้อง')}</Link></div>;
  if (err) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{err}</h1><div className="row" style={{ justifyContent: 'center' }}>{netErr && <button className="btn" onClick={hold}>{t('ลองใหม่')}</button>}<Link className={netErr ? 'btn sec' : 'btn'} to={back}>{t('เลือกห้องใหม่')}</Link></div></div>;
  if (!quote) return <Loading />;
  const nums = quote.lines.map((l) => l.number).join(', ');
  if (expired) {
    return (
      <div className="wrap lock"><span style={{ color: 'var(--danger)' }}><Icon name="lock" size={30} /></span><h1 style={{ fontSize: 24 }}>{t('หมดเวลาล็อกห้องแล้ว')}</h1>
        <p className="muted">{tx('ห้อง {0} ถูกปล่อยให้ลูกค้าคนอื่นจองได้ หากยังว่างอยู่ คุณล็อกใหม่ได้ทันที', [nums])}</p>
        <div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={hold}>{t('ล็อกห้องเดิมอีกครั้ง')}</button><Link className="btn sec" to={back}>{t('เลือกห้องใหม่')}</Link></div></div>
    );
  }

  // LINE Login จริง: บันทึกข้อมูลที่กรอกไว้ → เปิดหน้าต่าง LINE + Alert รอจนเสร็จ
  // เสร็จแล้วหน้า /line-done ส่งผลกลับมา (ดู utils/lineConnect.js) · การจองไม่หาย แม้มือถือเปิด LINE เป็นแท็บใหม่
  // มือถือ: ไปหน้า LINE ในหน้านี้ (ไม่เปิดแท็บใหม่) · ห้องยังล็อกไว้ · ข้อมูลที่กรอกเก็บไว้ที่เซิร์ฟเวอร์ด้วย (ผูกกับการล็อกห้อง)
  // คอมพิวเตอร์: หน้าต่างเล็ก + Alert รอจนเสร็จเหมือนเดิม
  async function lineLogin() {
    if (!nt.lineLogin) { setF((x) => ({ ...x, viaLine: true, lineName: x.name || t('ผู้เข้าพัก') })); return; } // โหมดจำลอง
    saveDraft(slug, path, f);
    const hk = getHoldKey();
    const { lineToken, ...draft } = f; // eslint-disable-line no-unused-vars
    const saved = publicApi.holdDraft(slug, hk, draft).catch(() => null);
    const mobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768;
    const url = apiUrl(publicApi.lineLoginPath(slug)) + '?ret=' + encodeURIComponent(path) + '&hk=' + encodeURIComponent(hk) + '&lang=' + curLang() + (mobile ? '&park=1' : '');
    const w = mobile ? null : window.open(url, 'line-login', 'width=480,height=720');
    if (!w) { keepHold = true; setLw(true); await saved; window.location.href = mobile ? url : url + '&park=1'; return; } // ออกจากหน้านี้ = ปล่อยห้องระหว่างไป LINE
    setLw(true);
  }

  const removeRoom = (id) => nav(`/h/${slug}/book?ci=${ci}&co=${co}&g=${g}&rooms=${ids.filter((x) => x !== id).join(',')}`);
  const submit = async (e) => {
    e.preventDefault(); setFail(''); setTried(true);
    const lack = findMissing(formRef.current, f, nt);
    setMiss(lack);
    if (lack.length) return;
    clearTimeout(againRef.current); busyRef.current = true; setBusy(true);
    // เชื่อม LINE แล้วแต่ไม่ได้กรอกอีเมล = ส่งทาง LINE อย่างเดียว
    const send = () => publicApi.book(slug, { holdKey: getHoldKey(), ci, co, guests: g, ...f, viaEmail: f.viaEmail && !!f.email.trim(), slip });
    try {
      let r;
      try { r = await send(); } catch (x) {
        // เวลายังเหลือแต่เซิร์ฟเวอร์ไม่มีการล็อกแล้ว (เช่น เปิดไว้ 2 แท็บ): ล็อกใหม่แล้วจองต่อ ถ้าห้องยังว่าง
        if (!x.data?.holdExpired || new Date(quote.until) <= new Date()) throw x;
        const q = await publicApi.hold(slug, { holdKey: getHoldKey(), roomIds: ids, ci, co, extras: picksRef.current });
        gotQuote(q);
        if (q.payNow !== quote.payNow) throw new Error(t('ยอดชำระเปลี่ยนแปลง กรุณาตรวจสอบยอดแล้วกดยืนยันอีกครั้ง'));
        r = await send();
      }
      clearLineState();
      toast(r.sent ? t('จองสำเร็จ · ส่งรายละเอียดทาง {0}', [r.sent]) : t('จองสำเร็จ'));
      nav(`/h/${slug}/done/${r.token}`);
    } catch (x) {
      if (x.data?.holdExpired) setExpired(true);
      setFail(x.message); toast(x.message, true);
    } finally { busyRef.current = false; setBusy(false); }
  };
  const many = quote.lines.length > 1, room1 = quote.lines[0].roomId;
  const kd = quote.keyDeposit, picked = quote.extras.filter((x) => x.qty > 0);

  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
      <Link to={back}>{t('← เปลี่ยนห้อง')}</Link>
      <div className="banner" style={{ background: '#FBE7C2', color: '#4a3000', margin: '12px 0 4px' }}>
        <div><b>{tx('ล็อกห้อง {0} ไว้ให้คุณแล้ว', [nums])}</b><div className="sm">{t('ชำระเงินและแนบสลิปภายในเวลาที่เหลือ หากไม่ทัน ห้องจะถูกปล่อยว่างให้ผู้อื่นจอง')}</div></div>
        <div style={{ fontSize: 26, fontWeight: 700 }}><Countdown until={quote.until} onEnd={() => setExpired(true)} /></div>
      </div>
      <div className="steps" style={{ marginTop: 12 }}><span className="pill bk-checked_out">{t('1 เลือกห้อง ✓')}</span><span className="pill bk-confirmed">{t('2 ข้อมูลและชำระเงิน')}</span><span className="pill bk-checked_out">{t('3 ยืนยัน')}</span></div>

      <form className={'row' + (miss.length ? ' tried' : '')} style={{ alignItems: 'flex-start', gap: 24 }} ref={formRef} noValidate onSubmit={submit}>
        <div className="stack" style={{ flex: '999 1 480px', minWidth: 0 }}>
          <div className="card stack"><h2 style={{ fontSize: 20 }}>{t('ข้อมูลผู้จอง')}</h2>
            <div className="grid"><Field label={t('ชื่อ')} value={f.fname} onChange={set('fname')} required autoComplete="given-name" /><Field label={t('นามสกุล')} value={f.lname} onChange={set('lname')} required autoComplete="family-name" /></div>
            <div className="grid"><Field label={t('เบอร์โทรศัพท์ (ใช้ค้นหาการจอง)')} type="tel" value={f.phone} onChange={set('phone')} required /></div>
            <Field label={t('อีเมล')} type="email" value={f.email} onChange={set('email')} />
            <Area label={t('คำขอพิเศษ')} value={f.note} onChange={set('note')} placeholder={t('เช่น ขอห้องติดกัน, มาถึงดึก')} />
          </div>

          {quote.extras.length > 0 && <div className="card stack-sm"><h2 style={{ fontSize: 20 }}>{t('รายการเสริม')} <span className="muted sm" style={{ fontWeight: 400 }}>{t('(ไม่บังคับ)')}</span></h2>
            {quote.extras.map((x) => (
              <div key={x.id} className={'payset' + (x.qty ? ' on' : '')} style={{ gap: 6 }}>
                <div className="row between" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  {many ? <span><b>{x.name}</b>{x.desc && <span className="muted sm" style={{ display: 'block' }}>{x.desc}</span>}</span>
                    : <Check label={<span><b>{x.name}</b>{x.desc && <span className="muted sm" style={{ display: 'block' }}>{x.desc}</span>}</span>} checked={x.qty > 0} disabled={xb} onChange={(e) => pickExtra(x.id, room1, e.target.checked ? 1 : 0)} />}
                  <span style={{ flex: 'none' }}>{x.per === 'night' ? t('{0} / คืน', [money(x.price)]) : money(x.price)}</span>
                </div>
                {many && <div className="stack-sm">
                  <span className="sm">{t('ห้องไหนต้องการ กด + ที่ห้องนั้น')} <span className="muted">{t('(รวมไม่เกิน {0} ต่อการจอง)', [x.max])}</span></span>
                  <RoomQty rooms={quote.lines.map((l) => ({ id: l.roomId, name: t('ห้อง {0}', [l.number]), sub: l.typeName }))} value={x.rooms} max={x.max} disabled={xb} onChange={(room, n) => pickExtra(x.id, room, n)} />
                  {x.qty > 0 && <div style={{ textAlign: 'right' }}><b>{money(x.amount)}</b></div>}
                </div>}
                {!many && x.qty > 0 && (x.max > 1 || x.per === 'night') && <div className="row between" style={{ gap: 10, paddingLeft: 30 }}>
                  {x.max > 1 ? <label className="row sm" style={{ gap: 8 }}>{t('จำนวนที่ต้องการ')} <select style={{ width: 'auto', minHeight: 36 }} value={x.qty} disabled={xb} onChange={(e) => pickExtra(x.id, room1, +e.target.value)}>{Array.from({ length: x.max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label> : <span />}
                  <b>{money(x.amount)}</b>
                </div>}
              </div>
            ))}
          </div>}

          {kd.amount > 0 && <div className="card stack-sm"><h2 style={{ fontSize: 20 }}>{tx('บัญชีสำหรับรับ{0}คืน', [kd.label])}</h2>
            <p className="muted sm">{tx('ที่พักจะโอน{0} {1} คืนเข้าบัญชีนี้หลังเช็คเอาท์ · กรุณากรอกให้ถูกต้อง', [kd.label, money(kd.amount)])}</p>
            <RefundAccFields required value={f.refundAcc} onChange={(v) => setF({ ...f, refundAcc: v })} />
          </div>}

          <div className="card stack-sm" id="book-notify"><h2 style={{ fontSize: 20 }}>{t('รับรหัสการจองและการแจ้งเตือนทาง')}</h2>
            <p className="muted sm">{tx('เราจะส่งรหัสการจอง ลิงก์ดูการจอง สถานะการชำระเงิน และเตือนก่อนวันเข้าพัก {0} วัน — ไม่ต้องกลัวลืมรหัส', [nt.reminderDays])}</p>
            {nt.email && <Check label={<>{tx('อีเมล {0}', [<span className="muted sm">{t('(กรอกอีเมลด้านบน)')}</span>])}</>} checked={f.viaEmail} onChange={set('viaEmail')} />}
            {nt.line && <>
              <Check label={<>LINE <span className="muted sm">{tx('ผ่าน LINE OA {0}', [nt.lineOA])}</span></>} checked={f.viaLine} onChange={set('viaLine')} />
              <div className="row" style={{ paddingLeft: 30 }}>
                <button type="button" className="btn sm" style={{ background: '#06C755', borderColor: '#06C755' }} onClick={lineLogin}>{t('เข้าสู่ระบบด้วย LINE และเพิ่มเพื่อน')}</button>
                <span className="sm" style={f.lineName ? { color: '#06893B', fontWeight: 600 } : { color: 'var(--muted)' }}>{f.lineName ? <>{tx('✓ เชื่อมต่อแล้ว: {0}{1}', [f.linePic ? <LineProfile name={f.lineName} pic={f.linePic} size={24} /> : f.lineName, nt.lineLogin ? '' : t(' (จำลอง LINE Login)')])}</> : t('ยังไม่เชื่อมต่อ')}</span>
              </div>
            </>}
            {!nt.email && !nt.line && <p className="muted">{t('ที่พักนี้ยังไม่เปิดการแจ้งเตือนออนไลน์ กรุณาบันทึกรหัสการจองไว้ในหน้าถัดไป')}</p>}
          </div>

          <details className="card stack-sm"><summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 17 }}>{s.invoiceVat ? t('ต้องการใบกำกับภาษี') : t('ต้องการใบเสร็จเต็มรูป')}</summary>
            <Check label={s.invoiceVat ? t('ขอใบกำกับภาษีเต็มรูป') : t('ขอใบเสร็จรับเงินเต็มรูป')} checked={f.wantTax} onChange={set('wantTax')} />
            <div className="grid">
              <Field label={t('ชื่อผู้ซื้อ / บริษัท')} value={f.tax.name} onChange={setTax('name')} required={f.wantTax} />
              <Field label={t('เลขประจำตัวผู้เสียภาษี (13 หลัก)')} inputMode="numeric" maxLength={13} value={f.tax.taxId} onChange={setTax('taxId')} required={f.wantTax && !!s.invoiceVat} pattern={s.invoiceVat ? '[0-9]{13}' : undefined} />
              <Field label={t('เบอร์โทร')} type="tel" value={f.tax.phone} onChange={setTax('phone')} />
              <Field label={t('สาขา')} placeholder={t('สำนักงานใหญ่')} value={f.tax.branch} onChange={setTax('branch')} />
            </div>
            <Area label={t('ที่อยู่')} value={f.tax.address} onChange={setTax('address')} required={f.wantTax} />
          </details>

          <div className="card stack" onPointerDownCapture={() => { payingRef.current = true; }}><h2 style={{ fontSize: 20 }}>{s.depositPct < 100 ? t('ชำระเงิน (มัดจำ {0}%)', [s.depositPct]) : t('ชำระเงิน')}</h2>
            {hasPay(s) ? <>
              <div className="stack-sm">
                <span className="muted">{t('ยอดที่ต้องชำระ (ยอดเดียวทุกห้อง)')}</span><b style={{ fontSize: 30 }}>{money(quote.payNow)}</b>
                {kd.online > 0 && <span className="sm muted">{tx(quote.extrasTotal ? 'ค่าห้องและรายการเสริม {0} + {1} {2}' : 'ค่าห้อง {0} + {1} {2}', [money(quote.roomDep), kd.label, money(kd.online)])}</span>}
              </div>
              <PayMethods s={s} amount={quote.payNow} name={site.name} />
            </> : <p className="muted">{t('ที่พักจะติดต่อกลับเพื่อแจ้งช่องทางชำระ')}</p>}
            <SlipInput value={slip} onChange={setSlip} />
            {kd.amount > 0 && <div className="banner" style={{ background: '#FBF3E4', color: '#4a3000', margin: 0, fontSize: 14, display: 'block' }}>{tx('{0} ({1}) {2} และได้รับคืนหลังเช็คเอาท์', [<b>{tx('{0} รวม {1}', [kd.label, money(kd.amount)])}</b>, kdBreak(kd.items, quote.lines.length), kd.online ? <b>{t('รวมอยู่ในยอดที่ต้องโอนตอนนี้แล้ว')}</b> : t('ชำระที่เคาน์เตอร์ตอนเช็คอิน')])}</div>}
            <p className="muted sm">{t('ยังไม่สะดวกแนบตอนนี้? กดจองได้ แล้วแนบสลิปผ่านลิงก์ที่ส่งให้ ภายในเวลาที่ล็อกห้องไว้')}</p>
          </div>
        </div>

        <aside className="card stack-sm" style={{ flex: '1 1 340px', minWidth: 0, position: 'sticky', top: 16 }}>
          <h3>{tx('สรุปการจอง · {0} ห้อง', [quote.lines.length])}</h3>
          <KV k={t('เช็คอิน')}>{th(ci)} · <b>{site.lateNight?.date === ci ? t('เข้าพักได้ทันที') : t('ตั้งแต่ {0} น.', [s.checkin])}</b></KV><KV k={t('เช็คเอาท์')}>{th(co)} · <b>{tx('ก่อน {0} น.', [s.checkout])}</b></KV><KV k={t('ผู้เข้าพัก')}>{tx('{0} ท่าน', [g])}</KV>
          {quote.lines.map((l) => (
            <div key={l.roomId} style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: '10px 12px' }}>
              <div className="row between"><b>{tx('ห้อง {0}', [l.number])}</b><span><CutTag full={l.full} now={l.total} /> <Was full={l.full} now={l.total} /> {money(l.total)}</span></div>
              <div className="row between"><span className="muted sm">{tx('{0} · {1} ท่าน', [l.typeName, l.capacity])}</span>{quote.lines.length > 1 && <button type="button" className="btn ghost sm" style={{ minHeight: 24, padding: 0 }} onClick={() => removeRoom(l.roomId)}>{t('เอาออก')}</button>}</div>
              <details><summary className="muted sm" style={{ cursor: 'pointer' }}>{t('ราคาแต่ละคืน')}</summary>
                {l.nightly.map((n) => <div key={n.date} className="row between sm" style={{ padding: '2px 0' }}><span>{wd(parse(n.date).getDay())} {thShort(n.date)}</span><span><Was full={n.full} now={n.price} /> {money(n.price)}</span></div>)}
              </details>
            </div>
          ))}
          {picked.map((x) => <KV key={x.id} k={<>+ {x.name}{x.qty > 1 && ' × ' + x.qty}{many && <span className="muted sm" style={{ display: 'block' }}>{quote.lines.filter((l) => x.rooms[l.roomId]).map((l) => t('ห้อง {0}', [l.number]) + (x.rooms[l.roomId] > 1 ? ' × ' + x.rooms[l.roomId] : '')).join(', ')}</span>}</>}>{money(x.amount)}</KV>)}
          {quote.capacity < g && <div className="banner" style={{ background: '#FBE7C2', color: '#5b3a00', margin: 0, fontSize: 14 }}>{tx('ห้องที่เลือกรองรับ {0} ท่าน (คุณระบุ {1} ท่าน) {2}', [quote.capacity, g, <Link to={back}>{t('เพิ่มห้อง')}</Link>])}</div>}
          {quote.saved > 0 && <><KV k={t('ราคาปกติ')}><s className="was">{money(quote.total + quote.saved)}</s></KV><KV k={t('ส่วนลด')}><b className="cuttxt">-{money(quote.saved)}</b></KV></>}
          <div className="kv" style={{ fontSize: 19, fontWeight: 700 }}><span>{t('ยอดรวม')}</span><span>{money(quote.total)}</span></div>
          {kd.online > 0 && <KV k={t('{0} (ได้คืน)', [kd.label])}>{money(kd.online)}</KV>}
          {(s.depositPct < 100 || kd.online > 0) && <><KV k={t('ชำระตอนนี้')}><b>{money(quote.payNow)}</b></KV>{quote.payAtHotel > 0 && <KV k={t('ชำระที่ที่พัก')}>{money(quote.payAtHotel)}</KV>}</>}
          <BookingTerms s={s} />
          <Check label={t('ยอมรับเงื่อนไขการจอง')} checked={f.accept} onChange={set('accept')} required />
          {(miss.length > 0 || fail) && <div className="missbox" role="alert">
            {miss.length > 0 ? <><b>{t('ยังจองไม่ได้ · กรอกให้ครบก่อน')}</b><span className="sm">{t('แตะรายการเพื่อไปกรอก')}</span>
              {miss.map((m) => <button key={m.label} type="button" onClick={() => goTo(m.el)}>{m.label} →</button>)}</>
              : <><b>{t('จองไม่สำเร็จ')}</b><span>{fail}</span></>}
          </div>}
          <button className="btn block" style={{ minHeight: 50 }} disabled={busy || xb}>{tx('ยืนยันการจอง {0} ห้อง', [quote.lines.length])}</button>
        </aside>
      </form>
      {lw && <div className="ov alert-ov">
        <div className="alertbox" role="alertdialog" aria-modal="true" aria-label={t('กำลังเชื่อมต่อ LINE')}>
          <span className="alert-ic" style={{ background: '#06C755' }} aria-hidden="true">L</span>
          <b className="alert-tt">{t('กำลังเชื่อมต่อ LINE…')}</b>
          <p className="alert-tx">{t('เข้าสู่ระบบ LINE และเพิ่มเพื่อนในหน้าต่าง LINE ให้เสร็จ แล้วระบบจะพากลับมาที่การจองนี้เอง')}</p>
          <p className="muted sm" style={{ margin: 0 }}>{tx('ข้อมูลที่กรอกไว้และห้อง {0} ที่ล็อกไว้จะไม่หาย', [nums])}</p>
          <div className="alert-bt">
            <button type="button" className="btn ghost" onClick={() => setLw(false)}>{t('ยกเลิก')}</button>
            <button type="button" className="btn" style={{ background: '#06C755', borderColor: '#06C755' }} onClick={lineLogin}>{t('เปิดหน้า LINE อีกครั้ง')}</button>
          </div>
        </div>
      </div>}
    </div>
  );
}
