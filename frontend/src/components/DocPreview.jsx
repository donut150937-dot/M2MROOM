// หน้าต่างตัวอย่างเอกสารก่อนบันทึก: ตรวจความถูกต้อง → "บันทึก" ถึงจะออกเลขที่/บันทึกจริง · "กลับไปแก้ไข" ปิดตัวอย่าง
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import DocSheet, { FitA4 } from './DocSheet.jsx';

export default function DocPreview({ view, title, changes, saveLabel = 'บันทึก', busy, onSave, onBack }) {
  useEffect(() => {
    // Esc = กลับไปแก้ไข (ไม่ปิดหน้าต่างการจองด้านหลัง)
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onBack(); } };
    window.addEventListener('keydown', k, true);
    const ov = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k, true); document.body.style.overflow = ov; };
  }, [onBack]);
  return createPortal(
    <div className="docprev" role="dialog" aria-modal="true" aria-label={title}>
      <div className="docprev-bar">
        <div className="row between" style={{ gap: 8 }}>
          <b>{title}</b>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sec sm" onClick={onBack} disabled={busy}>← กลับไปแก้ไข</button>
            <button type="button" className="btn sm" onClick={onSave} disabled={busy}>{busy ? 'กำลังบันทึก…' : saveLabel}</button>
          </div>
        </div>
        <span className="muted sm">ตรวจข้อมูลให้ถูกต้องก่อน · ยังไม่บันทึกจนกว่าจะกด “{saveLabel}”</span>
        {changes && (changes.length
          ? <span className="sm" style={{ color: '#7a4a00' }}>สิ่งที่แก้: {changes.join(' · ')}</span>
          : <span className="sm muted">ยังไม่มีข้อมูลที่เปลี่ยน</span>)}
      </div>
      <div style={{ maxWidth: 820, margin: '0 auto' }}><FitA4><DocSheet view={view} draft /></FitA4></div>
    </div>
  , document.body);
}
