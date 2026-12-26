// คำแปลของข้อความที่ที่พักพิมพ์เอง (ชื่อห้อง รายละเอียด เงื่อนไข ฯลฯ) สำหรับลูกค้าที่เลือก English / 中文
// value = settings.i18n = { en: { name, welcome, address, terms, labels: { [ชื่อเงินประกัน / รายการเสริม]: … }, rooms: { [typeId]: { name, desc } } }, zh: {…} }
// เว้นว่าง = ลูกค้าเห็นข้อความไทย (ลูกค้าจีนเห็นภาษาอังกฤษก่อน ถ้ากรอกไว้)
import { useState } from 'react';
import { Field, Area, ErrorBox, Loading } from './ui.jsx';
import { ownerApi } from '../api/endpoints.js';
import { useLoad } from '../utils/useLoad.js';

const TABS = [['en', 'English'], ['zh', '中文 (จีน)']];

export default function TranslationFields({ value, onChange, base, slug }) {
  const [lang, setLang] = useState('en');
  const { data: rooms, error, reload } = useLoad(() => ownerApi.roomTypes(), []);
  const v = value?.[lang] || {};
  const put = (patch) => onChange({ ...value, [lang]: { ...v, ...patch } });
  const set = (k) => (e) => put({ [k]: e.target.value });
  const setRoom = (id, k) => (e) => put({ rooms: { ...v.rooms, [id]: { ...v.rooms?.[id], [k]: e.target.value } } });
  const kd = base.keyDeposit?.enabled ? (base.keyDeposit.items || []).filter((i) => i.enabled !== false) : [];
  const setLabel = (k) => (e) => put({ labels: { ...v.labels, [k]: e.target.value } });
  const extras = (base.extras || []).filter((x) => x.name);
  const url = `/h/${slug}?lang=${lang}`;
  return (
    <>
      <p className="muted sm">ลูกค้าเลือกภาษาได้ที่มุมบนของเว็บจอง · ปุ่ม หัวข้อ สถานะ อีเมล และ LINE ระบบแปลให้แล้ว ที่นี่กรอกเฉพาะข้อความที่ที่พักพิมพ์เอง · ช่องที่เว้นว่างจะแสดงเป็นภาษาไทย (ภาษาจีนที่เว้นว่างใช้ภาษาอังกฤษแทน ถ้ากรอกไว้) · ใบเสร็จ / ใบกำกับภาษีเป็นภาษาไทยเสมอ</p>
      <div className="row between">
        <div className="langs" role="group" aria-label="ภาษาที่กรอก">{TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>{l}</button>)}</div>
        <a className="sm" href={url} target="_blank" rel="noreferrer">ดูเว็บจองภาษานี้</a>
      </div>
      <div key={lang} lang={lang === 'zh' ? 'zh-CN' : 'en'} className="stack">
        <Field label="ชื่อที่พัก" value={v.name || ''} onChange={set('name')} placeholder={base.name} maxLength={120} />
        <Field label="ข้อความต้อนรับบนหน้าเว็บ" value={v.welcome || ''} onChange={set('welcome')} placeholder={base.welcome} maxLength={300} />
        <Area label="ที่อยู่" value={v.address || ''} onChange={set('address')} placeholder={base.address} maxLength={500} />
        <Area label="เงื่อนไขเพิ่มเติม (1 บรรทัด = 1 ข้อ)" value={v.terms || ''} onChange={set('terms')} placeholder={base.terms} maxLength={3000} rows={Math.min(10, Math.max(3, String(base.terms || '').split('\n').length))} />
        {kd.length > 0 && <div className="grid">{kd.map((i) => (
          <Field key={i.id} label={`ชื่อเงินประกัน: ${i.label}`} value={v.labels?.[i.label] || ''} onChange={setLabel(i.label)} placeholder={i.label} maxLength={80} />
        ))}</div>}
        {extras.length > 0 && <><h3>รายการเสริม</h3>{extras.map((x) => (
          <div key={x.id} className="grid">
            <Field label={`ชื่อรายการ: ${x.name}`} value={v.labels?.[x.name] || ''} onChange={setLabel(x.name)} placeholder={x.name} maxLength={80} />
            {x.desc && <Field label="รายละเอียด" value={v.labels?.[x.desc] || ''} onChange={setLabel(x.desc)} placeholder={x.desc} maxLength={80} />}
          </div>
        ))}</>}
        <h3>ห้องพัก</h3>
        {error && <ErrorBox error={error} onRetry={reload} />}
        {!rooms && !error && <Loading />}
        {rooms?.length === 0 && <p className="muted sm">ยังไม่มีประเภทห้อง</p>}
        {rooms?.map((x) => (
          <div key={x.id} className="payset" style={{ gap: 10 }}>
            <Field label={`ชื่อห้อง: ${x.name}`} value={v.rooms?.[x.id]?.name || ''} onChange={setRoom(x.id, 'name')} placeholder={x.name} maxLength={120} />
            <Area label="รายละเอียดห้อง" value={v.rooms?.[x.id]?.desc || ''} onChange={setRoom(x.id, 'desc')} placeholder={x.desc} maxLength={1000} rows={2} />
          </div>
        ))}
      </div>
    </>
  );
}
