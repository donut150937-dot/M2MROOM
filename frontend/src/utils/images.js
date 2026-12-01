// รูปภาพ: ย่อขนาดก่อนอัปโหลด, สลิปตัวอย่าง และ QR จำลอง

export const MAX_UPLOAD_MB = 15;

// ย่อรูปให้ด้านยาวไม่เกิน max px แล้วแปลงเป็น JPEG data URL (ลดขนาดก่อนส่งให้ API)
export function resizeImage(file, max = 1280, q = 0.8) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error('ไฟล์ ' + file.name + ' ไม่ใช่รูปภาพ'));
    if (file.size > MAX_UPLOAD_MB * 1048576) return reject(new Error('ไฟล์ ' + file.name + ' ใหญ่เกิน ' + MAX_UPLOAD_MB + ' MB'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('เปิดรูป ' + file.name + ' ไม่ได้'));
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', q));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// สลิปตัวอย่างสำหรับทดลองระบบ
export function fakeSlip(amount, from, to) {
  const ref = Math.random().toString(36).slice(2, 12).toUpperCase();
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="430"><rect x="1" y="1" width="298" height="428" rx="16" fill="#fff" stroke="#ddd"/><rect x="1" y="1" width="298" height="70" rx="16" fill="#0F6B63"/><text x="150" y="45" font-size="20" fill="#fff" text-anchor="middle" font-family="sans-serif">โอนเงินสำเร็จ</text><text x="150" y="140" font-size="34" font-weight="700" text-anchor="middle" font-family="sans-serif" fill="#1B2B2A">${Number(amount || 0).toLocaleString()} บาท</text><text x="28" y="205" font-size="15" font-family="sans-serif" fill="#555">จาก: ${e(from)}</text><text x="28" y="240" font-size="15" font-family="sans-serif" fill="#555">ถึง: ${e(to)}</text><text x="28" y="275" font-size="15" font-family="sans-serif" fill="#555">เลขอ้างอิง: ${ref}</text><text x="150" y="395" font-size="13" text-anchor="middle" font-family="sans-serif" fill="#999">สลิปตัวอย่าง (ข้อมูลจำลอง)</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// QR จำลอง (ไม่ใช่ QR พร้อมเพย์จริง) — เฟส 2: เปลี่ยนเป็น PromptPay payload จริง
export function qrRects(str, n = 25) {
  let h = 1; for (const c of String(str)) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; h = h || 7;
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  const cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if ((x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)) continue;
    if (rnd() > 0.5) cells.push([x, y]);
  }
  return cells;
}
