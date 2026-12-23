// ปุ่มเลือกภาษา (หน้าเว็บที่ลูกค้าเห็น) · จำภาษาที่เลือกไว้ในเบราว์เซอร์
import { LANGS, HTML_LANG, curLang, setLang } from '../i18n/index.js';

export default function LangPicker() {
  const cur = curLang();
  return (
    <div className="langs noprint" role="group" aria-label="ภาษา / Language / 语言">
      {LANGS.map(([id, name, short]) => (
        <button key={id} type="button" lang={HTML_LANG[id]} title={name} aria-label={name} aria-pressed={cur === id} className={cur === id ? 'on' : ''} onClick={() => setLang(id)}>{short}</button>
      ))}
    </div>
  );
}
