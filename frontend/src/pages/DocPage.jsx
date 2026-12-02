// หน้าเปิด/พิมพ์เอกสาร — หลังบ้าน: /doc/:id/:no · ลูกค้า: /h/:slug/doc/:token/:no
// แผ่นเอกสารเป็นขนาด A4 แนวตั้งเสมอ (794 × 1123 px) · จอเล็กจะย่อการแสดงผลลงให้พอดีจอ (พิมพ์/PDF ยังเป็น A4 เต็ม)
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ownerApi, publicApi } from '../api/endpoints.js';
import { useLoad } from '../utils/useLoad.js';
import { Loading } from '../components/ui.jsx';
import DocSheet from '../components/DocSheet.jsx';

const A4_W = 794;

function FitA4({ children }) {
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

export default function DocPage({ guest }) {
  const { id, slug, token, no } = useParams();
  const { data, error } = useLoad(() => (guest ? publicApi.doc(slug, token, no) : ownerApi.doc(id, no)), [id, token, no]);
  const back = guest ? `/h/${slug}/my/${token}` : '/app/bookings';
  if (error) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>ไม่พบเอกสาร</h1><Link className="btn" to={back}>กลับ</Link></div>;
  if (!data) return <Loading />;
  return (
    <>
      <div className="doctool noprint"><div className="wrap row between">
        <Link className="btn sec sm" to={back}>← กลับ</Link>
        <span className="muted sm">{data.doc.title} · {data.doc.no}</span>
        <button className="btn sm" onClick={() => window.print()}>พิมพ์ / บันทึกเป็น PDF</button>
      </div></div>
      <div className="docwrap"><FitA4><DocSheet view={data} /></FitA4></div>
    </>
  );
}
