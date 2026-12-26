// หน้าเปิด/พิมพ์เอกสาร — หลังบ้าน: /doc/:id/:no · ลูกค้า: /h/:slug/doc/:token/:no
// แผ่นเอกสารเป็นขนาด A4 แนวตั้งเสมอ (794 × 1123 px) · จอเล็กจะย่อการแสดงผลลงให้พอดีจอ (พิมพ์/PDF ยังเป็น A4 เต็ม)
import { Link, useParams } from 'react-router-dom';
import { ownerApi, publicApi } from '../api/endpoints.js';
import { useLoad } from '../utils/useLoad.js';
import { Loading } from '../components/ui.jsx';
import DocSheet, { FitA4 } from '../components/DocSheet.jsx';
import { t } from '../i18n/index.js';

export default function DocPage({ guest }) {
  const { id, slug, token, no } = useParams();
  const rent = id?.startsWith('rent-') ? id.slice(5) : null; // ใบเสร็จของบิลห้องรายเดือน
  const { data, error } = useLoad(() => (guest ? publicApi.doc(slug, token, no) : rent ? ownerApi.leaseDoc(rent, no) : ownerApi.doc(id, no)), [id, token, no]);
  const back = guest ? (token.startsWith('rent-') ? `/h/${slug}` : `/h/${slug}/my/${token}`) : rent ? '/app/monthly' : '/app/bookings';
  if (error) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{t('ไม่พบเอกสาร')}</h1><Link className="btn" to={back}>{t('กลับ')}</Link></div>;
  if (!data) return <Loading />;
  return (
    <>
      <div className="doctool noprint"><div className="wrap row between">
        <Link className="btn sec sm" to={back}>{t('← กลับ')}</Link>
        <span className="muted sm">{t(data.doc.title)} · {data.doc.no}</span>
        <button className="btn sm" onClick={() => window.print()}>{t('พิมพ์ / บันทึกเป็น PDF')}</button>
      </div></div>
      <div className="docwrap"><FitA4><DocSheet view={data} /></FitA4></div>
    </>
  );
}
