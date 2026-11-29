/** A tiny valid PDF with `n` pages, each a coloured rectangle + page number (for import tests). */
export function makePdf(n: number): Buffer {
  const objs: string[] = [];
  const kids: number[] = [];
  // 1 catalog, 2 pages, 3 font; then per page: page object + content stream.
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  const colours = ['0.9 0.2 0.2', '0.2 0.7 0.3', '0.2 0.3 0.9'];
  for (let i = 0; i < n; i++) {
    const p = 4 + i * 2;
    const c = p + 1;
    kids.push(p);
    const stream = `${colours[i % 3]} rg 40 40 520 280 re f 0 0 0 rg BT /F1 48 Tf 250 160 Td (Page ${i + 1}) Tj ET`;
    objs[p] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 360] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${c} 0 R >>`;
    objs[c] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${n} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = Buffer.byteLength(out, 'latin1');
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
