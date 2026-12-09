// รวมเอกสารหลายฉบับเป็นไฟล์ PDF เดียว (A4 หนึ่งหน้าต่อฉบับ) · โหลดไลบรารีเฉพาะตอนกดดาวน์โหลด
// วิธี: แผ่น DocSheet ที่วาดไว้นอกจอ (.pdfstage) → html2canvas เป็นรูป → ใส่ลง jsPDF ทีละหน้า
export async function sheetsToPdf(sheets, filename, onProgress) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
  if (document.fonts?.ready) await document.fonts.ready;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const W = 210, H = 297;
  for (let i = 0; i < sheets.length; i++) {
    onProgress?.(i + 1, sheets.length);
    const canvas = await html2canvas(sheets[i], { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false });
    const img = canvas.toDataURL('image/jpeg', 0.9);
    // พอดีความกว้าง A4 · ถ้ายาวเกินหน้าให้ย่อทั้งแผ่นให้อยู่ในหน้าเดียว
    let w = W, h = (canvas.height * W) / canvas.width;
    if (h > H) { w = (W * H) / h; h = H; }
    if (i) pdf.addPage();
    pdf.addImage(img, 'JPEG', (W - w) / 2, 0, w, h, undefined, 'FAST');
  }
  pdf.save(filename);
}
