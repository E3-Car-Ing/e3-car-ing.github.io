async function withPdf(blob, signal, usePage) {
  const { getDocument, GlobalWorkerOptions } = await import('../assets/pdfjs/pdf.min.js');
  signal.throwIfAborted();
  GlobalWorkerOptions.workerSrc = new URL('../assets/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const data = new Uint8Array(await blob.arrayBuffer());
  signal.throwIfAborted();
  const task = getDocument({ data, enableXfa: false, isEvalSupported: false, useWasm: false,
    disableFontFace: true, useSystemFonts: true, maxImageSize: 3000000, stopAtErrors: true });
  const cleanup = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', cleanup, { once: true });
  const timeout = setTimeout(cleanup, 6500);
  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    return await usePage(page, document.numPages);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cleanup);
    await task.destroy().catch(() => {});
  }
}

export function inspectPdf(blob) {
  return withPdf(blob, new AbortController().signal, page => {
    const size = page.getViewport({ scale: 1 });
    if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) {
      throw new Error('Invalid PDF page dimensions.');
    }
  });
}

export function renderPdfPreview(blob, canvas, signal) {
  return withPdf(blob, signal, async (page, pages) => {
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1.5, 1000 / size.width, 1400 / size.height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return pages;
  });
}
