// Builds the itinerary as a real PDF file on the device (no print dialog: iPhone home-screen apps
// can't print). Each A4 page is drawn on a canvas, so Thai/Chinese use the phone's own fonts,
// then saved as JPEG and wrapped in a minimal PDF.
const W = 1240, H = 1754, M = 90; // A4 at 150 dpi
const FONT = '-apple-system, "Sukhumvit Set", Thonburi, "PingFang SC", "Noto Sans Thai", "Noto Sans SC", sans-serif';
const seg = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

// blocks: { text, size, bold, color, indent, gap } | { image: HTMLImageElement, caption } | { rule: true } | { page: true }
export async function buildPdf(blocks) {
  const pages = [];
  let c, g, y;
  const newPage = () => {
    c = document.createElement('canvas'); c.width = W; c.height = H; g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'top';
    pages.push(c); y = M;
  };
  const lines = (text, maxW) => {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      const words = seg ? [...seg.segment(para)].map((s) => s.segment) : para.split(/(?<=\s)/);
      for (const w of words) {
        if (line && g.measureText(line + w).width > maxW) { out.push(line.trimEnd()); line = w.trimStart(); } else line += w;
      }
      out.push(line);
    }
    return out;
  };
  newPage();
  for (const b of blocks) {
    if (b.page) { if (y > M) newPage(); continue; }
    if (b.rule) { if (y + 30 > H - M) newPage(); g.fillStyle = '#ddd'; g.fillRect(M, y + 12, W - 2 * M, 2); y += 30; continue; }
    if (b.image) {
      const im = b.image, maxW = W - 2 * M, maxH = 900;
      const k = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight, 1.5);
      const w = im.naturalWidth * k, h = im.naturalHeight * k;
      if (y + h + 60 > H - M) newPage();
      g.drawImage(im, M, y, w, h); g.strokeStyle = '#ccc'; g.strokeRect(M, y, w, h);
      y += h + 12;
      if (b.caption) { g.font = `24px ${FONT}`; g.fillStyle = '#555'; for (const l of lines(b.caption, maxW)) { g.fillText(l, M, y); y += 32; } }
      y += 24; continue;
    }
    const size = b.size || 26, lh = Math.round(size * 1.5), x = M + (b.indent || 0);
    g.font = `${b.bold ? '700 ' : ''}${size}px ${FONT}`;
    for (const l of lines(b.text, W - M - x)) {
      if (y + lh > H - M) { newPage(); g.font = `${b.bold ? '700 ' : ''}${size}px ${FONT}`; }
      g.fillStyle = b.color || '#1d1d1f'; g.fillText(l, x, y); y += lh;
    }
    y += b.gap ?? 4;
  }
  const jpegs = await Promise.all(pages.map((p) => new Promise((ok) => p.toBlob(ok, 'image/jpeg', 0.85)).then((bl) => bl.arrayBuffer())));
  return pdfFromJpegs(jpegs.map((a) => new Uint8Array(a)));
}

// Minimal PDF: one full-page JPEG per page.
export function pdfFromJpegs(jpegs) {
  const enc = new TextEncoder(), parts = [], offsets = [];
  let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  const n = jpegs.length, pw = 595.28, ph = 841.89;
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
  jpegs.forEach((j, i) => {
    const p = 3 + i * 3, draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im Do Q`;
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
    obj(p + 1, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(p + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`); put(j); put('\nendstream'); });
  });
  const xref = len, count = 3 + n * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
