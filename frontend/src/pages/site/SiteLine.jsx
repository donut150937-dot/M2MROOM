// ลูกค้าเปิดลิงก์ที่ที่พักส่งให้ (/h/:slug/line/:key) → เชื่อม LINE กับการจอง · ใช้ได้ครั้งเดียว
import { useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { publicApi } from '../../api/endpoints.js';
import { apiUrl } from '../../api/client.js';
import { useLoad } from '../../utils/useLoad.js';
import { ErrorBox, KV, Loading } from '../../components/ui.jsx';
import { th } from '../../i18n/format.js';
import { curLang, t } from '../../i18n/index.js';

export default function SiteLine() {
  const { site } = useOutletContext();
  const { key } = useParams();
  const [q] = useSearchParams();
  const [going, setGoing] = useState(false);
  const { data: d, error } = useLoad(() => publicApi.lineLink(site.slug, key), [key, curLang()]);
  if (error) return <div className="wrap lock"><ErrorBox error={error} /></div>;
  if (!d) return <Loading />;
  const on = q.get('line');
  if (d.rent && d.state === 'used' && (on === 'ok' || on === 'add')) return <div className="wrap" style={{ maxWidth: 520, paddingTop: 36, paddingBottom: 48 }}><LineConnected site={site} state={on} rent /></div>;
  if (d.state !== 'ready') {
    return (
      <div className="wrap lock" style={{ textAlign: 'center' }}>
        <h1 style={{ fontSize: 24 }}>{d.state === 'used' ? t('ลิงก์นี้ถูกใช้ไปแล้ว') : t('ลิงก์นี้ใช้ไม่ได้แล้ว')}</h1>
        <p className="muted">{d.state === 'used' ? t(d.rent ? 'เชื่อมต่อ LINE เรียบร้อยแล้ว ถ้าไม่ใช่คุณ กรุณาติดต่อที่พักเพื่อขอลิงก์ใหม่' : 'การจองนี้เชื่อมต่อ LINE เรียบร้อยแล้ว ถ้าไม่ใช่คุณ กรุณาติดต่อที่พักเพื่อขอลิงก์ใหม่') : t('กรุณาติดต่อที่พักเพื่อขอลิงก์ใหม่')}</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          {site.settings.phone && <a className="btn" href={'tel:' + site.settings.phone}>{t('โทร {0}', [site.settings.phone])}</a>}
          {!d.rent && <Link className="btn sec" to={`/h/${site.slug}/check`}>{t('ค้นหาการจอง')}</Link>}
        </div>
      </div>
    );
  }
  const b = d.booking, l = d.lease;
  const url = apiUrl(publicApi.lineLoginPath(site.slug)) + '?link=' + encodeURIComponent(key) + '&lang=' + curLang();
  return (
    <div className="wrap" style={{ maxWidth: 520, paddingTop: 36, paddingBottom: 48 }}>
      <div className="card stack">
        <div>
          <h1 style={{ fontSize: 24 }}>{t(l ? 'รับบิลค่าเช่าทาง LINE' : 'รับรายละเอียดการจองทาง LINE')}</h1>
          <p className="muted" style={{ marginTop: 6 }}>{t(l ? 'เชื่อมต่อ LINE เพื่อรับบิลค่าเช่า แจ้งรับเงิน และใบเสร็จจากที่พัก' : 'เชื่อมต่อ LINE เพื่อรับรายละเอียดการจองและแจ้งเตือนก่อนเข้าพัก')}</p>
        </div>
        {q.get('err') && <div className="banner" role="alert" style={{ background: '#F6D9D4', color: '#7A1F14', margin: 0 }}>{t('เชื่อมต่อ LINE ไม่สำเร็จ กรุณาลองอีกครั้ง')}</div>}
        {l ? <div>
          <KV k={t('ห้อง')}><b>{l.roomNo}</b></KV>
          <KV k={t('ผู้เช่า')}>{l.name}</KV>
          <KV k={t('สัญญาเช่า')}>{l.code}</KV>
          <KV k={t('วันเข้าอยู่')}>{th(l.start)}</KV>
        </div> : <div>
          <KV k={t('รหัสการจอง')}><b>{b.code}</b></KV>
          <KV k={t('ผู้จอง')}>{b.name}</KV>
          <KV k={t('เช็คอิน')}>{th(b.checkin)}</KV>
          <KV k={t('เช็คเอาท์')}>{th(b.checkout)}</KV>
          {b.items.map((i) => <KV key={i.id} k={t('ห้อง {0}', [i.roomNo])}>{i.typeName}</KV>)}
        </div>}
        <a className="btn" href={url} aria-disabled={going} onClick={(e) => { if (going) e.preventDefault(); else { setGoing(true); setTimeout(() => setGoing(false), 4000); } }} style={{ background: '#06C755', borderColor: '#06C755', color: '#fff', justifyContent: 'center' }}>{going ? t('กำลังเปิด LINE…') : t('เชื่อมต่อ LINE และเพิ่มเพื่อน')}</a>
        <p className="muted sm">{t('ลิงก์นี้ใช้ได้ครั้งเดียว กรุณาเชื่อมต่อด้วย LINE ของคุณเอง และไม่ส่งต่อให้ผู้อื่น')}</p>
      </div>
    </div>
  );
}

// แถบบนหน้า "การจองของฉัน" หลังเชื่อมสำเร็จ (?line=ok | add)
export function LineConnected({ site, state, rent }) {
  const oa = site.settings.notify.lineOA;
  if (state !== 'ok' && state !== 'add') return null;
  return (
    <div className="card stack-sm" role="status" style={{ background: 'var(--tint)', borderColor: '#C4DAD5', marginBottom: 16 }}>
      <b>{t('✓ เชื่อมต่อ LINE เรียบร้อยแล้ว')}</b>
      {state === 'ok' ? <p className="muted sm">{t(rent ? 'ที่พักจะส่งบิลค่าเช่าและใบเสร็จให้ทาง LINE · ปิดหน้านี้ได้เลย' : 'ส่งรายละเอียดการจองไปทาง LINE ให้แล้ว')}</p> : <>
        <p className="sm">{t(rent ? 'เหลืออีกขั้น: เพิ่ม LINE ของที่พักเป็นเพื่อน เพื่อรับบิลและใบเสร็จ' : 'เหลืออีกขั้น: เพิ่ม LINE ของที่พักเป็นเพื่อนเพื่อรับข้อความ แล้วแจ้งที่พักให้ส่งรายละเอียดอีกครั้ง')}</p>
        {oa && <a className="btn sm" style={{ background: '#06C755', borderColor: '#06C755', color: '#fff', justifySelf: 'start' }} href={'https://line.me/R/ti/p/' + encodeURIComponent(oa)} target="_blank" rel="noreferrer">{t('เพิ่มเพื่อน {0}', [oa])}</a>}
      </>}
    </div>
  );
}
