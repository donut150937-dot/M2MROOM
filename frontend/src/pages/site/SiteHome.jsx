// หน้าแรกเว็บจอง: ค้นหาวันที่ → เห็นเลขห้องที่ว่างจริง → เลือกได้หลายห้อง
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { photoUrl } from '../../api/client.js';
import { Field, Select, Modal } from '../../components/ui.jsx';
import { getHoldKey, releaseHold } from './SiteLayout.jsx';
import { addDays, money, th, thShort, floorTxt, todayIso } from '../../utils/format.js';

function Gallery({ type, onClose }) {
  const [i, setI] = useState(0);
  const ph = type.photos;
  return (
    <Modal title={type.name} onClose={onClose} wide>
      <div className="gal"><img src={photoUrl(ph[i])} alt={`${type.name} รูปที่ ${i + 1}`} />
        {ph.length > 1 && <><button className="gnav gprev" onClick={() => setI((i - 1 + ph.length) % ph.length)} aria-label="รูปก่อนหน้า">‹</button><button className="gnav gnext" onClick={() => setI((i + 1) % ph.length)} aria-label="รูปถัดไป">›</button></>}
      </div>
      <div className="gthumbs">{ph.map((p, k) => <button key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)}><img src={photoUrl(p)} alt="" /></button>)}</div>
    </Modal>
  );
}

export default function SiteHome() {
  const { site } = useOutletContext();
  const s = site.settings, slug = site.slug;
  const [sp] = useSearchParams();
  const nav = useNavigate();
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
    for (const t of site.roomTypes) { const z = byType[t.id]?.rooms.find((r) => r.id === id); if (z) return { z, t, total: byType[t.id].total }; }
    return null;
  }).filter(Boolean);
  const cap = picked.reduce((a, p) => a + p.t.capacity, 0), tot = picked.reduce((a, p) => a + p.total, 0);

  return (
    <>
      <section className="hero"><div className="wrap stack">
        <h1>{s.welcome}</h1>
        <p style={{ fontSize: 17, opacity: 0.9 }}>{site.name} · เห็นเลขห้องที่ว่างจริง เลือกได้หลายห้อง ยืนยันทันที</p>
        {site.lateNight && (
          <div className="banner" style={{ background: '#FBF3E4', color: '#4a3000', margin: 0, fontSize: 15, display: 'block' }}>
            🌙 เลยเที่ยงคืนแล้ว แต่ยัง<b>จองคืนวันที่ {th(site.lateNight.date)}</b> ได้ถึง <b>{site.lateNight.until} น.</b> · เข้าพักได้ทันที เช็คเอาท์ {th(addDays(site.lateNight.date, 1))} ก่อน {s.checkout} น.
          </div>
        )}
        <form id="search" className="card search" onSubmit={search}>
          <Field label="วันเช็คอิน" type="date" value={form.ci} min={d} required onChange={(e) => setForm({ ...form, ci: e.target.value, co: form.co <= e.target.value ? addDays(e.target.value, 1) : form.co })} />
          <Field label="วันเช็คเอาท์" type="date" value={form.co} min={addDays(form.ci || d, 1)} required onChange={(e) => setForm({ ...form, co: e.target.value })} />
          <Select label="ผู้เข้าพักทั้งหมด" value={form.g} onChange={(e) => setForm({ ...form, g: +e.target.value })} options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map((i) => [i, i + ' ท่าน'])} />
          <button className="btn">ค้นหาห้องว่าง</button>
        </form>
        {err && <div className="banner" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>{err}</div>}
      </div></section>

      <section className="wrap" style={{ paddingTop: 36, paddingBottom: picked.length ? 140 : 48 }}>
        <h2 style={{ fontSize: 26, marginBottom: 16 }}>{searched ? `ห้องว่าง ${thShort(ci)} – ${thShort(co)} · ${avail.nights} คืน · ${g} ท่าน` : 'ห้องพักของเรา'}</h2>
        <div className="stack">
          {!site.roomTypes.length && <div className="card empty">ที่พักยังไม่ได้เพิ่มห้องพัก</div>}
          {site.roomTypes.map((x) => {
            const a = byType[x.id];
            const free = a ? a.rooms.filter((z) => z.state === 'free').length : 0;
            return (
              <div key={x.id} className="card flat room">
                {x.photos.length
                  ? <button className="rphoto" onClick={() => setGallery(x)} aria-label={`ดูรูป ${x.name} ทั้งหมด ${x.photos.length} รูป`}><img src={photoUrl(x.photos[0])} alt={x.name} /><span className="cnt">ดูรูปทั้งหมด ({x.photos.length})</span></button>
                  : <div className="ph">ยังไม่มีรูป {x.name}</div>}
                <div className="bd">
                  <h3 style={{ fontSize: 20 }}>{x.name}</h3>
                  <p className="muted">{x.size} ตร.ม. · พักได้ห้องละ {x.capacity} ท่าน · {x.desc}</p>
                  {!searched || !a ? (
                    <div className="row between">
                      <div><span className="muted sm">เริ่มต้น</span> <b style={{ fontSize: 22 }}>{money(Math.min(x.price, x.weekendPrice || x.price))}</b><span className="muted"> / คืน</span>
                        {x.weekendPrice && <div className="muted sm">ศ.–ส. {money(x.weekendPrice)} · ราคาอาจต่างกันตามวัน</div>}</div>
                      <button className="btn sec" onClick={() => document.getElementById('search')?.scrollIntoView({ behavior: 'smooth' })}>เลือกวันที่เพื่อดูห้องว่าง</button>
                    </div>
                  ) : (
                    <>
                      <div className="row between">
                        <div><span className="muted sm">เฉลี่ย</span> <b style={{ fontSize: 22 }}>{money(a.avg)}</b><span className="muted"> / คืน</span> <span className="muted sm">· {avail.nights} คืน {money(a.total)} ต่อห้อง</span></div>
                        <span className="sm" style={{ fontWeight: 600, color: free ? (free <= 2 ? '#A35A00' : 'var(--brand)') : 'var(--danger)' }}>{free ? `ว่าง ${free} จาก ${a.rooms.length} ห้อง` : 'เต็มทุกห้องในช่วงนี้'}</span>
                      </div>
                      <div>
                        {free > 0 && <div className="muted sm" style={{ marginBottom: 6 }}>แตะเลขห้องเพื่อเลือก (เลือกได้หลายห้อง)</div>}
                        <div className="rchips">
                          {a.rooms.map((z) => (z.state === 'free'
                            ? <button key={z.id} className={'rchip' + (cart.includes(z.id) ? ' on' : '')} onClick={() => toggle(z.id)} aria-pressed={cart.includes(z.id)} aria-label={`ห้อง ${z.number} ว่าง`}><b>{z.number}</b>{z.floor && <small>{floorTxt(z.floor)}</small>}</button>
                            : <span key={z.id} className="rchip off" title={`ห้อง ${z.number} ${z.state === 'held' ? 'มีลูกค้ากำลังจอง' : 'ไม่ว่าง'}`}><b>{z.number}</b><small>{z.state === 'held' ? 'กำลังถูกจอง' : 'ไม่ว่าง'}</small></span>))}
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
          <div><b>เลือก {picked.length} ห้อง:</b> {picked.map((p) => p.z.number).join(', ')} <span className="muted">· {avail.nights} คืน</span>
            <div className="sm" style={{ color: cap < g ? '#A35A00' : 'var(--muted)' }}>{cap < g ? `รองรับ ${cap} ท่าน — เลือกห้องเพิ่มให้พอสำหรับ ${g} ท่าน` : `รองรับได้ ${cap} ท่าน`}</div></div>
          <div className="row"><b style={{ fontSize: 20 }}>{money(tot)}</b><button className="btn ghost sm" onClick={() => setCart([])}>ล้าง</button>
            <button className="btn" onClick={() => nav(`/h/${slug}/book?ci=${ci}&co=${co}&g=${g}&rooms=${cart.join(',')}`)}>จอง {picked.length} ห้อง</button></div>
        </div></div>
      )}
      {gallery && <Gallery type={gallery} onClose={() => setGallery(null)} />}
    </>
  );
}
