// ภาพลายเซ็น: ลบพื้นกระดาษจากรูปถ่าย และตัดขอบว่างให้พอดีเส้นหมึก
const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return reject(new Error('รองรับเฉพาะ PNG / JPG / WEBP'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดรูปไม่ได้')); };
    img.src = url;
  });
}

// พื้นกระดาษ (รวมเงา/แสงไม่เท่ากัน) → โปร่งใส: เทียบแต่ละจุดกับความสว่างของกระดาษรอบ ๆ · จุดที่เข้มกว่าชัดเจน = หมึก
export function inkOf(img, max = 1200) {
  const k = Math.min(1, max / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = canvasOf(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h); // PNG โปร่งใส = วางบนพื้นขาว
  const im = x.getImageData(0, 0, w, h), d = im.data;
  const S = Math.max(8, Math.round(Math.max(w, h) / 24)), gw = Math.ceil(w / S), gh = Math.ceil(h / S), bg = canvasOf(gw, gh), bx = bg.getContext('2d'), bi = bx.createImageData(gw, gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const v = [];
    for (let py = gy * S; py < Math.min(h, (gy + 1) * S); py += 2) for (let px = gx * S; px < Math.min(w, (gx + 1) * S); px += 2) v.push(lum(d, (py * w + px) * 4));
    v.sort((a, b) => a - b);
    const l = v[Math.floor(v.length * 0.85)], o = (gy * gw + gx) * 4;
    bi.data[o] = bi.data[o + 1] = bi.data[o + 2] = l; bi.data[o + 3] = 255;
  }
  bx.putImageData(bi, 0, 0);
  const wide = canvasOf(w, h), wx = wide.getContext('2d', { willReadFrequently: true });
  wx.imageSmoothingEnabled = true; wx.imageSmoothingQuality = 'high'; wx.drawImage(bg, 0, 0, gw * S, gh * S);
  const b = wx.getImageData(0, 0, w, h).data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = Math.min(1, Math.max(0, (0.84 - lum(d, i) / Math.max(1, b[i])) / 0.24));
    d[i + 3] = Math.round(a * 255);
    if (a > 0.3) ink++;
  }
  if (ink < 30) throw new Error('ไม่พบลายเซ็นในรูป · ใช้ปากกาสีเข้มเซ็นบนกระดาษขาวแล้วถ่ายใหม่');
  if (ink > w * h * 0.35) throw new Error('แยกลายเซ็นออกจากพื้นหลังไม่ได้ · ถ่ายใหม่บนกระดาษขาวให้เห็นเฉพาะลายเซ็น');
  x.clearRect(0, 0, w, h); x.putImageData(im, 0, 0);
  return trimmed(c) || c;
}

// ตัดขอบว่างรอบเส้น · ไม่มีเส้นเลย = null
export function trimmed(c) {
  const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || (x1 - x0 < 12 && y1 - y0 < 12)) return null; // ว่าง หรือแค่จุดเดียว
  const p = 6, sx = Math.max(0, x0 - p), sy = Math.max(0, y0 - p), sw = Math.min(w, x1 + p) - sx, sh = Math.min(h, y1 + p) - sy, out = canvasOf(sw, sh);
  out.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

// PNG ขนาดพอดีสำหรับใบเสร็จ (พิมพ์คมชัด ไฟล์เล็ก)
export function signPng(c, mw = 600, mh = 240) {
  const t = trimmed(c);
  if (!t) return null;
  const k = Math.min(1, mw / t.width, mh / t.height), o = canvasOf(Math.max(1, Math.round(t.width * k)), Math.max(1, Math.round(t.height * k))), x = o.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}
