// หน้าเปิด/พิมพ์เอกสาร — หลังบ้าน: /doc/:id/:no · ลูกค้า: /h/:slug/doc/:token/:no
import { Link, useParams } from 'react-router-dom';
import { ownerApi, publicApi } from '../api/endpoints.js';
import { useLoad } from '../utils/useLoad.js';
import { Loading } from '../components/ui.jsx';
import DocSheet from '../components/DocSheet.jsx';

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
      <div className="docwrap"><DocSheet view={data} /></div>
    </>
  );
}
