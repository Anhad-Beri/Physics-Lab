/** PDF / image import (spec 05 §6). Everything runs locally; the pdf.js worker is bundled. */

export const PAGE_WIDTH = 1600;
export const MAX_PAGES = 60;

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isImage = (f: File) =>
  /^image\/(png|jpe?g|svg\+xml|webp|gif)$/.test(f.type) || /\.(png|jpe?g|svg|webp|gif)$/i.test(f.name);

function canvasToBlob(c: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode page'))), type),
  );
}

/** Render every page of a PDF at 1600 px wide → PNG blobs (in page order). */
export async function pdfToImages(
  data: ArrayBuffer,
  onPage?: (done: number, total: number) => void,
  width = PAGE_WIDTH,
): Promise<Blob[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  const out: Blob[] = [];
  const n = Math.min(doc.numPages, MAX_PAGES);
  try {
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: width / base.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
      out.push(await canvasToBlob(c));
      page.cleanup();
      onPage?.(i, n);
    }
  } finally {
    await task.destroy();
  }
  return out;
}

/** Files → page images (PDF pages expanded, images as they are), in the order given. */
export async function filesToImages(
  files: File[],
  onPage?: (done: number, total: number) => void,
): Promise<Blob[]> {
  const out: Blob[] = [];
  for (const f of files) {
    if (isPdf(f)) out.push(...(await pdfToImages(await f.arrayBuffer(), onPage)));
    else if (isImage(f)) out.push(f);
  }
  return out;
}
