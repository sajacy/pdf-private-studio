import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';

let workerConfigured = false;

export function ensurePdfWorker(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('assets/pdf.worker.min.mjs');
  }
}

export async function loadPdfProxy(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  ensurePdfWorker();
  // Clone bytes so pdf.js worker transfer never detaches our master Uint8Array.
  const copy = bytes.slice();
  const task = pdfjsLib.getDocument({ data: copy });
  return task.promise;
}

export async function renderPageToCanvas(
  proxy: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.5,
  rotationDelta = 0
): Promise<{ width: number; height: number }> {
  const page = await proxy.getPage(pageNumber);
  const effectiveRotation = (page.rotate + rotationDelta + 360) % 360;
  const viewport = page.getViewport({ scale, rotation: effectiveRotation });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not obtain 2D canvas context');
  }
  await page.render({ canvasContext: ctx, canvas, viewport }).promise;
  return { width: canvas.width, height: canvas.height };
}

export async function extractPageText(proxy: PDFDocumentProxy, pageNumber: number): Promise<string[]> {
  const page = await proxy.getPage(pageNumber);
  const content = await page.getTextContent();
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of content.items) {
    if (!('str' in item)) continue;
    const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
    const y = textItem.transform?.[5] ?? null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = textItem.str;
    } else {
      currentLine += (currentLine && textItem.str && !currentLine.endsWith(' ') ? ' ' : '') + textItem.str;
    }

    if (textItem.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else {
      lastY = y;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines;
}
