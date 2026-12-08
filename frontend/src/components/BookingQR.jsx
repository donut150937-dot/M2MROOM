// QR ลิงก์เว็บจอง: แสดงบนหน้าจอ + ดาวน์โหลดเป็นรูป PNG (มีชื่อที่พักและลิงก์ใต้ QR พร้อมพิมพ์ติดหน้าร้าน)
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Icon } from './ui.jsx';

const W = 1200, PAD = 90, QR = W - PAD * 2;

// วาดการ์ด QR ลงบน canvas: ชื่อที่พัก · QR · "สแกนเพื่อจองห้องพัก" · ลิงก์
async function drawCard(url, name, color) {
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  if (document.fonts?.ready) await document.fonts.ready;
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, url, { width: QR, margin: 0, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
  const H = PAD + 110 + 40 + QR + 60 + 70 + 60 + PAD;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = color; g.fillRect(0, 0, W, 18);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let y = PAD + 55;
  g.fillStyle = '#1B2B2A';
  let size = 76;
  do { g.font = `700 ${size}px ${font}`; size -= 4; } while (g.measureText(name).width > W - PAD * 2 && size > 30);
  g.fillText(name, W / 2, y);
  y += 55 + 40;
  g.drawImage(qr, PAD, y);
  y += QR + 60 + 35;
  g.fillStyle = color; g.font = `700 56px ${font}`;
  g.fillText('สแกนเพื่อจองห้องพัก', W / 2, y);
  y += 35 + 60;
  g.fillStyle = '#5B6B69';
  size = 40;
  const short = url.replace(/^https?:\/\//, '');
  do { g.font = `500 ${size}px ${font}`; size -= 2; } while (g.measureText(short).width > W - PAD * 2 && size > 18);
  g.fillText(short, W / 2, y);
  return c.toDataURL('image/png');
}

export default function BookingQR({ url, name, slug, color = '#0F6E66', size = 150 }) {
  const [png, setPng] = useState('');
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => alive && setSvg(s)).catch(() => {});
    drawCard(url, name, color).then((d) => alive && setPng(d)).catch(() => alive && setPng(''));
    return () => { alive = false; };
  }, [url, name, color]);
  const file = `qr-${slug || 'booking'}`;
  return (
    <div className="row" style={{ gap: 16, alignItems: 'center' }}>
      <div role="img" aria-label="QR ลิงก์เว็บจอง" style={{ width: size, height: size, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 6, boxSizing: 'content-box', flex: 'none' }}
        dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="stack-sm" style={{ flex: '1 1 180px' }}>
        <span className="muted sm">ให้ลูกค้าสแกนเพื่อเปิดเว็บจอง · พิมพ์ติดหน้าร้าน ใส่ในโพสต์ หรือส่งทางแชท</span>
        <div className="row">
          <a className={'btn' + (png ? '' : ' disabled')} href={png || undefined} download={file + '.png'} aria-disabled={!png}><Icon name="download" /> ดาวน์โหลด QR (PNG)</a>
          {svg && <a className="btn sec" href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)} download={file + '.svg'}>SVG สำหรับงานพิมพ์</a>}
        </div>
      </div>
    </div>
  );
}
