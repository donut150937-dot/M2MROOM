// หลังบ้าน: ส่งลิงก์ให้ลูกค้าเชื่อม LINE กับการจอง (ใช้ได้ครั้งเดียว) + สถานะการเชื่อมต่อ · rent = ผู้เช่าห้องรายเดือน (b = สัญญาเช่า)
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ownerApi } from '../api/endpoints.js';
import { useToast, useConfirm } from '../context/ToastContext.jsx';
import { LANGS } from '../i18n/index.js';
import { th } from '../utils/format.js';
import { copyText, LineProfile } from './ui.jsx';

// ข้อความพร้อมส่งให้ลูกค้า (ตามภาษาของลิงก์)
const MSG = {
  th: (n, b, url) => `${n}\nการจอง ${b.code} · เช็คอิน ${th(b.checkin)}\nกดลิงก์เพื่อเชื่อมต่อ LINE และรับรายละเอียดการจอง (ใช้ได้ครั้งเดียว กรุณาอย่าส่งต่อ)\n${url}`,
  en: (n, b, url) => `${n}\nBooking ${b.code} · Check-in ${b.checkin}\nOpen this link to connect LINE and receive your booking details (one-time link, please do not forward)\n${url}`,
  zh: (n, b, url) => `${n}\n预订号 ${b.code} · 入住 ${b.checkin}\n请打开链接连接 LINE，接收预订信息（链接仅限使用一次，请勿转发）\n${url}`,
};

// ผู้เช่าห้องรายเดือน
const MSG_RENT = {
  th: (n, b, url) => `${n}\nห้อง ${b.roomNo} · สัญญาเช่า ${b.code}\nกดลิงก์เพื่อเชื่อมต่อ LINE รับบิลค่าเช่าและใบเสร็จ (ใช้ได้ครั้งเดียว กรุณาอย่าส่งต่อ)\n${url}`,
  en: (n, b, url) => `${n}\nRoom ${b.roomNo} · Rental ${b.code}\nOpen this link to connect LINE and receive your rent bills and receipts (one-time link, please do not forward)\n${url}`,
  zh: (n, b, url) => `${n}\n${b.roomNo} 号房 · 租约 ${b.code}\n请打开链接连接 LINE，接收租金账单和收据（链接仅限使用一次，请勿转发）\n${url}`,
};
const TXT = {
  stay: { who: 'ลูกค้า', again: 'ส่งรายละเอียดอีกครั้ง', ask: 'ส่งรายละเอียดการจองทาง LINE ให้ลูกค้าอีกครั้ง?', of: 'การจองนี้', after: 'เชื่อมแล้วระบบส่งรายละเอียดการจองเข้า LINE ให้ทันที', msg: MSG, link: ownerApi.lineLink, send: ownerApi.lineSend },
  rent: { who: 'ผู้เช่า', again: 'ส่งข้อความอีกครั้ง', ask: 'ส่งข้อความทาง LINE ให้ผู้เช่าอีกครั้ง? (มีบิลค้าง = ส่งบิลที่ค้างไปด้วย)', of: 'ห้องนี้', after: 'เชื่อมแล้วระบบส่งบิล แจ้งรับเงิน และใบเสร็จเข้า LINE ให้อัตโนมัติ', msg: MSG_RENT, link: ownerApi.leaseLine, send: ownerApi.leaseLineSend },
};
const SENT = { sent: ['ส่งแล้ว', 'st-active'], failed: ['ส่งไม่สำเร็จ', 'st-expired'], simulated: ['จำลอง', 'st-trial'] };

export default function LineLinkBox({ b, busy, run, rent }) {
  const X = TXT[rent ? 'rent' : 'stay'];
  const toast = useToast(), confirm = useConfirm();
  const [lang, setLang] = useState('th');
  const [svg, setSvg] = useState('');
  const L = b.lineLink, n = b.notify || {};
  const url = L.url && L.url + (lang === 'th' ? '' : '?lang=' + lang);
  useEffect(() => {
    let alive = true;
    if (!url) { setSvg(''); return undefined; }
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => alive && setSvg(s)).catch(() => alive && setSvg(''));
    return () => { alive = false; };
  }, [url]);
  if (!L.can || (!L.on && !n.line)) return null;

  const reset = async () => {
    const ok = await confirm(n.line ? `ยกเลิกการเชื่อมต่อ LINE ของ “${n.lineName}” แล้วออกลิงก์ใหม่? LINE นี้จะไม่ได้รับแจ้งเตือนของ${X.of}อีก` : 'ออกลิงก์ใหม่? ลิงก์เดิมที่ส่งไปแล้วจะใช้ไม่ได้', { danger: true, ok: 'ออกลิงก์ใหม่' });
    if (ok) run(() => X.link(b.id, true));
  };

  if (n.line) {
    return (
      <div className="box stack-sm">
        <div className="row between" style={{ gap: 8 }}><b>LINE ของ{X.who}</b><span className="pill ch-line">✓ เชื่อมต่อแล้ว</span></div>
        <div className="row between" style={{ gap: 8 }}>
          <LineProfile name={n.lineName || b.name} pic={n.linePic} />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sec sm" disabled={busy} onClick={async () => { if (await confirm(X.ask, { ok: 'ส่ง' })) run(() => X.send(b.id)); }}>{X.again}</button>
            {L.on && <button type="button" className="btn ghost sm" disabled={busy} onClick={reset}>เปลี่ยน LINE / ออกลิงก์ใหม่</button>}
          </div>
        </div>
        {n.lineFriend === false && <p className="sm" style={{ color: '#8A4B00' }}>{X.who}ยังไม่ได้เพิ่ม LINE OA ของที่พักเป็นเพื่อน จึงอาจยังไม่ได้รับข้อความ · แจ้ง{X.who}ให้เพิ่มเพื่อน แล้วกด “{X.again}”</p>}
        {rent && b.messages.length > 0 && <details><summary className="muted sm" style={{ cursor: 'pointer' }}>ข้อความที่ส่งล่าสุด</summary>{b.messages.map((m) => <div key={m.id} className="row between sm" style={{ gap: 8, padding: '4px 0' }}><span>{m.subject.replace(/^\[.*?\] /, '').replace(/ · RM\d+$/, '')}<br /><span className="muted">{new Date(m.ts).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.status === 'failed' && ` · ${m.error}`}</span></span><span className={'pill ' + SENT[m.status][1]}>{SENT[m.status][0]}</span></div>)}</details>}
      </div>
    );
  }
  if (!url) {
    return (
      <div className="box row between" style={{ gap: 8 }}>
        <span><b>LINE ของ{X.who}</b> <span className="muted sm">ยังไม่ได้เชื่อมต่อ</span></span>
        <button type="button" className="btn sec sm" disabled={busy} onClick={() => run(() => X.link(b.id))}>สร้างลิงก์ให้{X.who}เชื่อม LINE</button>
      </div>
    );
  }
  return (
    <div className="box stack-sm">
      <div className="row between" style={{ gap: 8 }}><b>ลิงก์ให้{X.who}เชื่อม LINE</b><span className="pill st-pending">รอ{X.who}เชื่อมต่อ</span></div>
      <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
        <div role="img" aria-label="QR ลิงก์เชื่อม LINE" style={{ width: 120, height: 120, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 4, boxSizing: 'content-box', flex: 'none' }} dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="stack-sm" style={{ flex: '1 1 220px', minWidth: 0 }}>
          <span className="muted sm">ส่งลิงก์ให้{X.who} หรือให้สแกน QR · {X.after} · ใช้ได้ครั้งเดียว คนแรกที่เชื่อมสำเร็จเท่านั้น</span>
          <div className="chips" role="group" aria-label="ภาษาของลิงก์">
            {LANGS.map(([k, l]) => <button type="button" key={k} className={'chip' + (lang === k ? ' on' : '')} aria-pressed={lang === k} onClick={() => setLang(k)}>{l}</button>)}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => copyText(X.msg[lang](L.names[lang], b, url), toast)}>คัดลอกข้อความพร้อมลิงก์</button>
            <button type="button" className="btn sec sm" onClick={() => copyText(url, toast)}>คัดลอกเฉพาะลิงก์</button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={reset}>ออกลิงก์ใหม่</button>
          </div>
        </div>
      </div>
    </div>
  );
}
