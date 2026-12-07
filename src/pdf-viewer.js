import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

let activeDialog = null;

function installStyles() {
  if (document.querySelector('[data-pdf-viewer-styles]')) return;
  const style = document.createElement('style');
  style.dataset.pdfViewerStyles = 'true';
  style.textContent = `
    .pdf-document-viewer{width:min(980px,calc(100vw - 20px));height:min(94dvh,1000px);max-width:none;max-height:none;padding:0;border:1px solid #cbd1d4;border-radius:16px;background:#f0f2f3;color:#20272b;box-shadow:0 24px 80px #0005;overflow:hidden}
    .pdf-document-viewer::backdrop{background:#111a;backdrop-filter:blur(3px)}
    .pdf-viewer-header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;background:#fff;border-bottom:1px solid #d8dddf}
    .pdf-viewer-heading{min-width:0;display:flex;flex-direction:column;gap:3px}
    .pdf-viewer-heading strong{font-size:15px;overflow-wrap:anywhere}
    .pdf-viewer-heading small{font-size:12px;color:#59646a}
    .pdf-viewer-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}.pdf-viewer-share,.pdf-viewer-close{flex:0 0 auto;min-height:38px;padding:7px 13px;border:1px solid #cbd1d4;border-radius:9px;background:#fff;color:#20272b;font:inherit;font-weight:700}.pdf-viewer-share{background:#50595e;color:#fff;border-color:#50595e}.pdf-viewer-share:disabled{opacity:.65}.pdf-viewer-close{flex:0 0 auto;min-height:38px;padding:7px 13px;border:1px solid #cbd1d4;border-radius:9px;background:#fff;color:#20272b;font:inherit;font-weight:700}
    .pdf-viewer-pages{height:calc(100% - 64px);overflow:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;align-items:center;gap:14px}
    .pdf-viewer-page{width:100%;min-height:280px;display:flex;flex-direction:column;align-items:center;gap:7px}
    .pdf-viewer-page-label{align-self:flex-start;color:#566168;font-size:12px;font-weight:700}
    .pdf-viewer-page canvas{display:block;max-width:100%;height:auto;background:#fff;box-shadow:0 2px 10px #0002}
    .pdf-viewer-page-status{padding:24px;color:#59646a;font-size:13px}
    @media(prefers-color-scheme:dark){.pdf-document-viewer{background:#20272b;color:#f0f2f3;border-color:#465057}.pdf-viewer-header{background:#252d32;border-color:#465057}.pdf-viewer-heading small,.pdf-viewer-page-label,.pdf-viewer-page-status{color:#c0c8cc}.pdf-viewer-close{background:#303a40;color:#f0f2f3;border-color:#58636a}}
  `;
  document.head.append(style);
}

export async function openPdfViewer(input, { title = 'Documento PDF', filename = '' } = {}) {
  installStyles();
  if (activeDialog?.open) activeDialog.close();

  const bytes = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input?.buffer || input || []);
  if (!bytes.length) throw new Error('O arquivo PDF está vazio.');

  // PDF.js pode transferir o buffer recebido ao worker. Preserve uma cópia independente
  // para que o compartilhamento não gere um PDF vazio ou incompleto.
  const shareBytes = bytes.slice();
  const loadingTask = pdfjs.getDocument({ data: bytes });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch {
    await loadingTask.destroy().catch(() => {});
    throw new Error('Não foi possível interpretar o PDF. O arquivo pode estar danificado ou indisponível.');
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'pdf-document-viewer';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = '<header class="pdf-viewer-header"><div class="pdf-viewer-heading"><strong></strong><small></small></div><div class="pdf-viewer-actions"><button class="pdf-viewer-share" type="button">Compartilhar PDF</button><button class="pdf-viewer-close" type="button">Fechar</button></div></header><div class="pdf-viewer-pages" role="region" aria-label="Páginas do documento"></div>';
  dialog.querySelector('.pdf-viewer-heading strong').textContent = title;
  dialog.querySelector('.pdf-viewer-heading small').textContent = pdf.numPages + (pdf.numPages === 1 ? ' página' : ' páginas');
  const pagesContainer = dialog.querySelector('.pdf-viewer-pages');
  const pageElements = [];
  const rendered = new Set();
  const rendering = new Map();
  let observer = null;

  const renderPage = async (pageNumber) => {
    if (rendered.has(pageNumber)) return;
    if (rendering.has(pageNumber)) return rendering.get(pageNumber);
    const task = (async () => {
      const element = pageElements[pageNumber - 1];
      if (!element || !dialog.isConnected) return;
      const status = element.querySelector('.pdf-viewer-page-status');
      try {
        const page = await pdf.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(1.35, 1100 / Math.max(1, base.width));
        const viewport = page.getViewport({ scale });
        const pixelRatio = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
        const renderViewport = page.getViewport({ scale: scale * pixelRatio });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(renderViewport.width);
        canvas.height = Math.ceil(renderViewport.height);
        canvas.style.width = Math.ceil(viewport.width) + 'px';
        canvas.style.height = Math.ceil(viewport.height) + 'px';
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('Canvas indisponível');
        await page.render({ canvasContext: context, viewport: renderViewport }).promise;
        if (!dialog.isConnected) { canvas.width = 0; canvas.height = 0; return; }
        status?.remove();
        element.append(canvas);
        page.cleanup();
        rendered.add(pageNumber);
      } catch {
        if (status) status.textContent = 'Não foi possível renderizar esta página.';
      }
    })();
    rendering.set(pageNumber, task);
    try { await task; } finally { rendering.delete(pageNumber); }
  };

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const section = document.createElement('section');
    section.className = 'pdf-viewer-page';
    const label = document.createElement('span');
    label.className = 'pdf-viewer-page-label';
    label.textContent = 'Página ' + pageNumber;
    const status = document.createElement('span');
    status.className = 'pdf-viewer-page-status';
    status.textContent = 'Preparando página…';
    section.append(label, status);
    pagesContainer.append(section);
    pageElements.push(section);
  }

  const shareButton = dialog.querySelector('.pdf-viewer-share');
  shareButton.addEventListener('click', async () => {
    if (shareButton.disabled) return;
    shareButton.disabled = true;
    const originalLabel = shareButton.textContent;
    shareButton.textContent = 'Preparando…';
    const safeName = String(filename || title || 'documento').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 110) || 'documento.pdf';
    const sharedFilename = safeName.toLowerCase().endsWith('.pdf') ? safeName : safeName + '.pdf';
    const blob = new Blob([shareBytes], { type: 'application/pdf' });
    const file = new File([blob], sharedFilename, { type: 'application/pdf' });
    try {
      const { Capacitor } = await import('@capacitor/core');
      if (Capacitor.isNativePlatform()) {
        const [{ Share }, { Filesystem, Directory }] = await Promise.all([
          import('@capacitor/share'),
          import('@capacitor/filesystem')
        ]);
        const data = await blob.arrayBuffer();
        const octets = new Uint8Array(data);
        let binary = '';
        for (let offset = 0; offset < octets.length; offset += 0x8000) binary += String.fromCharCode(...octets.subarray(offset, offset + 0x8000));
        const saved = await Filesystem.writeFile({
          path: 'shared-pdfs/' + Date.now() + '-' + sharedFilename,
          // Sem Encoding: o Filesystem do Capacitor interpreta a string base64
          // como conteúdo binário e grava os bytes reais do PDF.
          data: btoa(binary),
          directory: Directory.Cache,
          recursive: true
        });
        if (!saved?.uri) throw new Error('O Android não retornou o endereço do PDF.');
        await Share.share({ title, text: title, files: [saved.uri], dialogTitle: 'Compartilhar PDF' });
      } else if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text: title, files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = sharedFilename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      shareButton.textContent = 'PDF compartilhado';
    } catch (error) {
      if (error?.name === 'AbortError' || error?.message === 'Share canceled') {
        shareButton.textContent = originalLabel;
      } else {
        console.error('Falha ao compartilhar PDF:', error);
        shareButton.textContent = 'Falha ao compartilhar';
      }
    } finally {
      shareButton.disabled = false;
      if (shareButton.textContent === 'Preparando…') shareButton.textContent = originalLabel;
    }
  });
  dialog.querySelector('.pdf-viewer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    observer?.disconnect();
    for (const section of pageElements) {
      const canvas = section.querySelector('canvas');
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
    void loadingTask.destroy().catch(() => {});
    if (activeDialog === dialog) activeDialog = null;
    dialog.remove();
  }, { once: true });

  document.body.append(dialog);
  activeDialog = dialog;
  dialog.showModal();

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const index = pageElements.indexOf(entry.target);
        if (index >= 0) {
          observer.unobserve(entry.target);
          void renderPage(index + 1);
        }
      }
    }, { root: pagesContainer, rootMargin: '500px 0px' });
    for (const section of pageElements) observer.observe(section);
  } else {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) await renderPage(pageNumber);
  }
  await renderPage(1);
}
