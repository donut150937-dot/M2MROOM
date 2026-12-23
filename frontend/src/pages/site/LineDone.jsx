// ปลายทางหลังเชื่อมต่อ LINE: ส่งผลให้หน้าจอง (localStorage) แล้วปิดหน้าต่างนี้ หรือพากลับหน้าจองเดิม
import { useEffect, useState } from 'react';
import { saveLineResult } from '../../utils/lineConnect.js';
import { setLang, t } from '../../i18n/index.js';

export default function LineDone() {
  const [d] = useState(() => {
    try { return JSON.parse(decodeURIComponent(window.location.hash.slice(1))) || {}; } catch { return {}; }
  });
  const slug = typeof d.slug === 'string' ? d.slug : '';
  const ret = typeof d.ret === 'string' && slug && d.ret.startsWith('/h/' + slug) ? d.ret : slug ? '/h/' + slug : '/';
  if (typeof d.lang === 'string') setLang(d.lang); // มือถืออาจกลับมาอีกเบราว์เซอร์หนึ่ง: ใช้ภาษาเดิมต่อ
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname); // ไม่เก็บ token ไว้ในประวัติ
    if (slug) saveLineResult({ slug, error: !!d.error, token: d.token || '', name: d.name || '', pic: d.pic || '' });
    // ใช้ห้องที่ล็อกไว้เดิมต่อ แม้มือถือพากลับมาเป็นหน้าใหม่ (ไม่มีข้อมูลของหน้าจองเดิม)
    if (typeof d.hk === 'string' && d.hk) { try { sessionStorage.setItem('hotelhub_hold', d.hk.slice(0, 64)); } catch { /* ไม่มี sessionStorage */ } }
    // หน้าต่างที่หน้าจองเปิดให้ → ปิดเองได้ (หน้าจองเดิมได้รับผลแล้ว) · ปิดไม่ได้ → กลับไปหน้าจอง
    if (window.opener) { try { window.close(); } catch { /* ปิดไม่ได้ */ } }
    const t = setTimeout(() => window.location.replace(ret), 500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="wrap lock" style={{ textAlign: 'center' }}>
      <h1 style={{ fontSize: 22 }}>{d.error ? t('เชื่อมต่อ LINE ไม่สำเร็จ') : t('เชื่อมต่อ LINE แล้ว')}</h1>
      <p className="muted">{t('กำลังกลับไปหน้าจอง… ข้อมูลที่กรอกไว้ไม่หาย')}</p>
      <a className="btn" href={ret}>{t('กลับไปหน้าจอง')}</a>
    </div>
  );
}
