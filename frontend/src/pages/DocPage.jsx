// หน้าเปิด/พิมพ์เอกสาร — หลังบ้าน: /doc/:id/:no · ลูกค้า: /h/:slug/doc/:token/:no
// แผ่นเอกสารเป็นขนาด A4 แนวตั้งเสมอ (794 × 1123 px) · จอเล็กจะย่อการแสดงผลลงให้พอดีจอ (พิมพ์/PDF ยังเป็น A4 เต็ม)
import { Link, useParams } from 'react-router-dom';
import { ownerApi, publicApi } from '../api/endpoints.js';
import { useLoad } from '../utils/useLoad.js';
import { Loading } from '../components/ui.jsx';
import DocSheet, { FitA4 } from '../components/DocSheet.jsx';
import { OtaSheets } from '../components/OtaProof.jsx';
import { t } from '../i18n/index.js';

export default function DocPage({ guest }) {
  const { id, slug, token, no } = useParams();
  const rent = id?.startsWith('rent-') ? id.slice(5) : null; // ใบเสร็จของบิลห้องรายเดือน
  const { data, error } = useLoad(() => (guest ? publicApi.doc(slug, token, no) : rent ? ownerApi.leaseDoc(rent, no) : ownerApi.doc(id, no)), [id, token, no]);
  const back = guest ? (token.startsWith('rent-') ? `/h/${slug}` : `/h/${slug}/my/${token}`) : rent ? '/app/monthly' : '/app/bookings';
  if (error) return <div className="wrap lock"><h1 style={{ fontSize: 24 }}>{t('ไม่พบเอกสาร')}</h1><Link className="btn" to={back}>{t('กลับ')}</Link></div>;
  if (!data) return <Loading />;
  // หลังบ้าน: การจองจาก OTA ที่แนบหลักฐานราคาไว้ พิมพ์ต่อท้ายใบเสร็จได้ · ปุ่มพิมพ์ปกติไม่รวมหลักฐาน (ใบที่ให้ลูกค้า)
  const proof = !guest && data.ota?.files?.length > 0;
  const printAll = () => {
    document.body.classList.add('withproof');
    window.addEventListener('afterprint', () => document.body.classList.remove('withproof'), { once: true });
    window.print();
  };
  return (
    <>
      <div className="doctool noprint"><div className="wrap row between">
        <Link className="btn sec sm" to={back}>{t('← กลับ')}</Link>
        <span className="muted sm">{t(data.doc.title)} · {data.doc.no}</span>
        <span className="row" style={{ gap: 6 }}>{proof && <button className="btn sec sm" onClick={printAll}>พิมพ์พร้อมหลักฐาน {data.ota.channel}</button>}
          <button className="btn sm" onClick={() => window.print()}>{t('พิมพ์ / บันทึกเป็น PDF')}</button></span>
      </div></div>
      <div className="docwrap"><FitA4><DocSheet view={data} /></FitA4></div>
      {proof && <div className="docwrap proofs"><p className="noprint muted sm proofnote">หลักฐานราคาจาก {data.ota.channel} (ภายในที่พัก) · พิมพ์ออกมาเฉพาะเมื่อกด “พิมพ์พร้อมหลักฐาน {data.ota.channel}”</p><FitA4><OtaSheets view={data} /></FitA4></div>}
    </>
  );
}
