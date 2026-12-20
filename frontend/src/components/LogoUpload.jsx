// อัปโหลดโลโก้ทันที (ย่อเป็น PNG 512px) · kind=logo โลโก้ที่พัก · kind=doc-logo ตราบนใบเสร็จ
import { useId, useState } from 'react';
import { photoUrl } from '../api/client.js';
import { ownerApi } from '../api/endpoints.js';
import { useToast, useConfirm } from '../context/ToastContext.jsx';

// ย่อรูปโลโก้เป็น PNG (คงพื้นโปร่งใส) ด้านยาวไม่เกิน max px
function resizeLogo(file, max = 512) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return reject(new Error('รองรับเฉพาะ PNG / JPG / WEBP'));
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('เปิดรูปไม่ได้'));
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

export default function LogoUpload({ logo, onChanged, kind = 'logo', max = 512, size = 88, label = 'โลโก้ที่พัก', hint = 'แนะนำ PNG พื้นโปร่งใส สี่เหลี่ยมจัตุรัส · แสดงบนเว็บจอง อีเมล และใบเสร็จ (ถ้าไม่ได้ตั้งตราบนใบเสร็จแยก)' }) {
  const id = useId();
  const toast = useToast(), confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!(await confirm(`ใช้รูป "${f.name}" เป็น${label}?`, { ok: 'อัปโหลด' }))) return;
    setBusy(true);
    try { const r = await ownerApi.uploadLogo(await resizeLogo(f, max), kind); toast(r.message); onChanged(); } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm('ลบ' + label + '?', { danger: true, ok: 'ลบ' }))) return;
    try { toast((await ownerApi.deleteLogo(kind)).message); onChanged(); } catch (x) { toast(x.message, true); }
  };
  return (
    <div className="fld"><span className="lbl">{label}</span>
      <div className="row" style={{ gap: 14 }}>
        <div style={{ width: size, height: size, flex: 'none', borderRadius: 12, border: '1px dashed var(--field)', background: 'var(--soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {logo?.id ? <img src={photoUrl(logo)} alt={label} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <span className="muted sm">ยังไม่มี</span>}
        </div>
        <div className="stack-sm">
          <div className="row" style={{ gap: 6 }}>
            <label className="btn sec sm" htmlFor={id}>{busy ? 'กำลังอัปโหลด…' : logo?.id ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}</label>
            {logo?.id && <button type="button" className="btn ghost sm" style={{ color: 'var(--danger)' }} onClick={remove}>ลบ</button>}
          </div>
          <input id={id} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
          <span className="muted sm">{hint}</span>
        </div>
      </div>
    </div>
  );
}
