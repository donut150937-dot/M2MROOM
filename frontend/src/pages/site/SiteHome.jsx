// หน้าแรกเว็บจอง: ค้นหาวันที่ → เห็นเลขห้องที่ว่างจริง → เลือกได้หลายห้อง
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { photoUrl } from '../../api/client.js';
import CheckedForm from '../../components/CheckedForm.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Field, Select, Modal } from '../../components/ui.jsx';
import { getHoldKey, releaseHold } from './SiteLayout.jsx';
import { addDays, money, th, thShort, floorTxt, todayIso } from '../../i18n/format.js';
import { Was, CutTag } from '../../components/PriceCut.jsx';
import { curLang, t, tx } from '../../i18n/index.js';

function Gallery({ type, onClose }) {
  const [i, setI] = useState(0);
  const ph = type.photos;
  return (
    <Modal title={type.name} onClose={onClose} wide>
      <div className="gal"><img src={photoUrl(ph[i])} alt={t('{0} รูปที่ {1}', [type.name, i + 1])} />
        {ph.length > 1 && <><button className="gnav gprev" onClick={() => setI((i - 1 + ph.length) % ph.length)} aria-label={t('รูปก่อนหน้า')}>‹</button><button className="gnav gnext" onClick={() => setI((i + 1) % ph.length)} aria-label={t('รูปถัดไป')}>›</button></>}
      </div>
      <div className="gthumbs">{ph.map((p, k) => <button key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)}><img src={photoUrl(p)} alt="" /></button>)}</div>
    </Modal>
  );
}

export default function SiteHome() {
  const { site } = useOutletContext();
  const s = site.settings, slug = site.slug;
  const [sp] = useSearchParams();
  const nav = useNavigate(), toast = useToast();
  const d = site.today || todayIso();
  const ci = sp.get('ci') || '', co = sp.get('co') || '', g = +(sp.get('g') || 2);
  const [form, setForm] = useState({ ci: ci || d, co: co || addDays(d, 1), g });
  const [avail, setAvail] = useState(null);
  const [err, setErr] = useState('');
  const [cart, setCart] = useState([]);
  const [gallery, setGallery] = useState(null);
  const searched = !!(ci && co && avail && !err);

  const preset = sp.get('rooms') || '';
  // โหลดห้องว่าง · silent = รีเฟรชเบื้องหลัง (เก็บห้องที่เลือกไว้ ตัดเฉพาะห้องที่มีคนอื่นจองไปแล้ว)
  const load = useCallback((silent) => {
    if (!ci || !co) { setAvail(null); setErr(''); return; }
    publicApi.availability(slug, { ci, co, holdKey: getHoldKey() })
      .then((r) => {
        const free = new Set(r.types.flatMap((t) => t.rooms.filter((z) => z.state === 'free').map((z) => z.id)));
        setAvail(r); setErr('');
        setCart((c) => (silent ? c : preset.split(',')).filter((id) => free.has(id)));
      })
      .catch((x) => { if (!silent) { setAvail(null); setErr(x.message); } });
  }, [slug, ci, co]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (err) load(false); }, [curLang()]); // eslint-disable-line react-hooks/exhaustive-deps
  // กลับมาหน้าเลือกห้อง = ปล่อยห้องที่ตัวเองล็อกไว้ (กันพลาดกรณีออกจากหน้าจองแล้วส่งคำขอไม่ทัน)
  useEffect(() => { releaseHold(slug); }, [slug]);
  useEffect(() => { setCart([]); load(false); }, [load]);
  // ห้องที่คนอื่นเพิ่งปล่อย/เพิ่งจอง อัปเดตเองทุก 20 วินาที และทันทีที่กลับมาที่แท็บนี้
  useEffect(() => {
    if (!ci || !co) return undefined;
    const tick = () => { if (document.visibilityState === 'visible') load(true); };
    const iv = setInterval(tick, 20000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', tick); };
  }, [load, ci, co]);

  const byType = useMemo(() => Object.fromEntries((avail?.types || []).map((t) => [t.id, t])), [avail]);
  const search = (e) => { e.preventDefault(); nav(`/h/${slug}?ci=${form.ci}&co=${form.co}&g=${form.g}`); };
  const toggle = (id) => setCart((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const picked = cart.map((id) => {
    for (const t of site.roomTypes) { const z = byType[t.id]?.rooms.find((r) => r.id === id); if (z) return { z, t, total: byType[t.id].total, full: byType[t.id].full }; }
    return null;
  }).filter(Boolean);
  const cap = picked.reduce((a, p) => a + p.t.capacity, 0), tot = picked.reduce((a, p) => a + p.total, 0), full = picked.reduce((a, p) => a + p.full, 0);

  return (
    <>
      <section className="hero"><div className="wrap stack">
        <h1>{s.welcome}</h1>
        <p style={{ fontSize: 17, opacity: 0.9 }}>{tx('{0} · เห็นเลขห้องที่ว่างจริง เลือกได้หลายห้อง ยืนยันทันที', [site.name])}</p>
        {site.lateNight && (
          <div className="banner" style={{ background: '#FBF3E4', color: '#4a3000', margin: 0, fontSize: 15, display: 'block' }}>{tx('🌙 เลยเที่ยงคืนแล้ว แต่ยัง{0} ได้ถึง {1} · เข้าพักได้ทันที เช็คเอาท์ {2} ก่อน {3} น.', [<b>{tx('จองคืนวันที่ {0}', [th(site.lateNight.date)])}</b>, <b>{tx('{0} น.', [site.lateNight.until])}</b>, th(addDays(site.lateNight.date, 1)), s.checkout])}</div>
        )}
        <CheckedForm id="search" className="card search" onSubmit={search}>
          <Field label={t('วันเช็คอิน')} type="date" value={form.ci} min={d} required onChange={(e) => setForm({ ...form, ci: e.target.value, co: form.co <= e.target.value ? addDays(e.target.value, 1) : form.co })} />
          <Field label={t('วันเช็คเอาท์')} type="date" value={form.co} min={addDays(form.ci || d, 1)} required onChange={(e) => setForm({ ...form, co: e.target.value })} />
          <Select label={t('ผู้เข้าพักทั้งหมด')} value={form.g} onChange={(e) => setForm({ ...form, g: +e.target.value })} options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map((i) => [i, t('{0} ท่าน', [i])])} />
          <button className="btn">{t('ค้นหาห้องว่าง')}</button>
        </CheckedForm>
        {err && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>{err}</div>}
      </div></section>

      <section className="wrap" style={{ paddingTop: 36, paddingBottom: picked.length ? 140 : 48 }}>
        <h2 style={{ fontSize: 26, marginBottom: 16 }}>{searched ? t('ห้องว่าง {0} – {1} · {2} คืน · {3} ท่าน', [thShort(ci), thShort(co), avail.nights, g]) : t('ห้องพักของเรา')}</h2>
        <div className="stack">
          {!site.roomTypes.length && <div className="card empty">{t('ที่พักยังไม่ได้เพิ่มห้องพัก')}</div>}
          {site.roomTypes.map((x) => {
            const a = byType[x.id];
            const free = a ? a.rooms.filter((z) => z.state === 'free').length : 0;
            return (
              <div key={x.id} className="card flat room">
                {x.photos.length
                  ? <button className="rphoto" onClick={() => setGallery(x)} aria-label={t('ดูรูป {0} ทั้งหมด {1} รูป', [x.name, x.photos.length])}><img src={photoUrl(x.photos[0])} alt={x.name} /><span className="cnt">{tx('ดูรูปทั้งหมด ({0})', [x.photos.length])}</span></button>
                  : <div className="ph">{tx('ยังไม่มีรูป {0}', [x.name])}</div>}
                <div className="bd">
                  <h3 style={{ fontSize: 20 }}>{x.name}</h3>
                  <p className="muted">{tx('{0} ตร.ม. · พักได้ห้องละ {1} ท่าน · {2}', [x.size, x.capacity, x.desc])}</p>
                  {!searched || !a ? (
                    <div className="row between">
                      <div><span className="muted sm">{t('เริ่มต้น')}</span> <b style={{ fontSize: 22 }}>{money(Math.min(x.price, x.weekendPrice || x.price))}</b><span className="muted">{t(' / คืน')}</span>
                        {x.now && <div className="cutline"><span>{t('คืนนี้')}</span> <Was full={x.now.full} now={x.now.price} /> <b>{money(x.now.price)}</b> <CutTag full={x.now.full} now={x.now.price} /></div>}
                        {x.weekendPrice && <div className="muted sm">{tx('ศ.–ส. {0} · ราคาอาจต่างกันตามวัน', [money(x.weekendPrice)])}</div>}</div>
                      <button className="btn sec" onClick={() => document.getElementById('search')?.scrollIntoView({ behavior: 'smooth' })}>{t('เลือกวันที่เพื่อดูห้องว่าง')}</button>
                    </div>
                  ) : (
                    <>
                      <div className="row between">
                        <div><span className="muted sm">{t('เฉลี่ย')}</span> <Was full={Math.round(a.full / avail.nights)} now={a.avg} /> <b style={{ fontSize: 22 }}>{money(a.avg)}</b><span className="muted">{t(' / คืน')}</span> <CutTag full={a.full} now={a.total} /> <span className="muted sm">{tx('· {0} คืน {1} ต่อห้อง', [avail.nights, money(a.total)])}</span>{a.full > a.total && <div className="sm cuttxt">{t('ประหยัด {0} ต่อห้อง', [money(a.full - a.total)])}</div>}</div>
                        <span className="sm" style={{ fontWeight: 600, color: free ? (free <= 2 ? '#A35A00' : 'var(--brand)') : 'var(--danger)' }}>{free ? t('ว่าง {0} จาก {1} ห้อง', [free, a.rooms.length]) : t('เต็มทุกห้องในช่วงนี้')}</span>
                      </div>
                      <div>
                        {free > 0 && <div className="muted sm" style={{ marginBottom: 6 }}>{t('แตะเลขห้องเพื่อเลือก (เลือกได้หลายห้อง)')}</div>}
                        <div className="rchips">
                          {a.rooms.map((z) => (z.state === 'free'
                            ? <button key={z.id} className={'rchip' + (cart.includes(z.id) ? ' on' : '')} onClick={() => toggle(z.id)} aria-pressed={cart.includes(z.id)} aria-label={t('ห้อง {0} ว่าง', [z.number])}><b>{z.number}</b>{z.floor && <small>{floorTxt(z.floor)}</small>}</button>
                            : <span key={z.id} className="rchip off" title={z.state === 'held' ? t('ห้อง {0} มีลูกค้ากำลังจอง', [z.number]) : t('ห้อง {0} ไม่ว่าง', [z.number])}><b>{z.number}</b><small>{z.state === 'held' ? t('กำลังถูกจอง') : t('ไม่ว่าง')}</small></span>))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {searched && picked.length > 0 && (
        <div className="cartbar"><div className="wrap row between">
          <div><b>{tx('เลือก {0} ห้อง:', [picked.length])}</b> {picked.map((p) => p.z.number).join(', ')} <span className="muted">{tx('· {0} คืน', [avail.nights])}</span>
            <div className="sm" style={{ color: cap < g ? '#A35A00' : 'var(--muted)' }}>{cap < g ? t('รองรับ {0} ท่าน — เลือกห้องเพิ่มให้พอสำหรับ {1} ท่าน', [cap, g]) : t('รองรับได้ {0} ท่าน', [cap])}</div></div>
          <div className="row"><Was full={full} now={tot} /><b style={{ fontSize: 20 }}>{money(tot)}</b><CutTag full={full} now={tot} /><button className="btn ghost sm" onClick={() => setCart([])}>{t('ล้าง')}</button>
            <button className="btn" onClick={() => (cap < g ? toast(t('รองรับ {0} ท่าน — เลือกห้องเพิ่มให้พอสำหรับ {1} ท่าน', [cap, g]), true) : nav(`/h/${slug}/book?ci=${ci}&co=${co}&g=${g}&rooms=${cart.join(',')}`))}>{tx('จอง {0} ห้อง', [picked.length])}</button></div>
        </div></div>
      )}
      {gallery && <Gallery type={gallery} onClose={() => setGallery(null)} />}
    </>
  );
}
