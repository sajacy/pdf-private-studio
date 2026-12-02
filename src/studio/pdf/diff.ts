export type DiffKind = 'equal' | 'added' | 'removed';

export interface DiffLine {
  kind: DiffKind;
  text: string;
  lineA?: number;
  lineB?: number;
}

export interface PageDiffResult {
  pageNumber: number;
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  pixelDiffPercent: number | null;
  diffImageDataUrl?: string;
}

export interface PdfComparisonReport {
  docAName: string;
  docBName: string;
  docAPages: number;
  docBPages: number;
  generatedAt: string;
  pages: PageDiffResult[];
}

export function diffLines(a: string[], b: string[]): DiffLine[] {
  const m = a.length;
  const n = b.length;
  // Build LCS table
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ kind: 'equal', text: a[i], lineA: i + 1, lineB: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: 'removed', text: a[i], lineA: i + 1 });
      i++;
    } else {
      result.push({ kind: 'added', text: b[j], lineB: j + 1 });
      j++;
    }
  }
  while (i < m) {
    result.push({ kind: 'removed', text: a[i], lineA: i + 1 });
    i++;
  }
  while (j < n) {
    result.push({ kind: 'added', text: b[j], lineB: j + 1 });
    j++;
  }
  return result;
}

export function computePixelDiff(
  canvasA: HTMLCanvasElement,
  canvasB: HTMLCanvasElement,
  diffCanvas: HTMLCanvasElement,
  threshold = 24
): { changedPixels: number; totalPixels: number; diffPercent: number } {
  const width = Math.max(canvasA.width, canvasB.width);
  const height = Math.max(canvasA.height, canvasB.height);
  diffCanvas.width = width;
  diffCanvas.height = height;

  const ctxA = canvasA.getContext('2d');
  const ctxB = canvasB.getContext('2d');
  const ctxDiff = diffCanvas.getContext('2d');
  if (!ctxA || !ctxB || !ctxDiff) {
    throw new Error('Canvas 2D context unavailable for pixel diff');
  }

  const dataA = ctxA.getImageData(0, 0, canvasA.width, canvasA.height);
  const dataB = ctxB.getImageData(0, 0, canvasB.width, canvasB.height);
  const out = ctxDiff.createImageData(width, height);

  let changedPixels = 0;
  const totalPixels = width * height;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const outIdx = (y * width + x) * 4;
      const inA = x < canvasA.width && y < canvasA.height;
      const inB = x < canvasB.width && y < canvasB.height;

      const idxA = (y * canvasA.width + x) * 4;
      const idxB = (y * canvasB.width + x) * 4;

      const rA = inA ? dataA.data[idxA] : 255;
      const gA = inA ? dataA.data[idxA + 1] : 255;
      const bA = inA ? dataA.data[idxA + 2] : 255;

      const rB = inB ? dataB.data[idxB] : 255;
      const gB = inB ? dataB.data[idxB + 1] : 255;
      const bB = inB ? dataB.data[idxB + 2] : 255;

      const delta = Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB);
      if (delta > threshold || inA !== inB) {
        changedPixels++;
        out.data[outIdx] = 239;
        out.data[outIdx + 1] = 68;
        out.data[outIdx + 2] = 68;
        out.data[outIdx + 3] = 220;
      } else {
        // Dimmed grayscale context
        const luma = Math.round((rB * 0.3 + gB * 0.59 + bB * 0.11) * 0.35 + 165);
        out.data[outIdx] = luma;
        out.data[outIdx + 1] = luma;
        out.data[outIdx + 2] = luma;
        out.data[outIdx + 3] = 255;
      }
    }
  }

  ctxDiff.putImageData(out, 0, 0);
  const diffPercent = totalPixels > 0 ? Number(((changedPixels / totalPixels) * 100).toFixed(2)) : 0;
  return { changedPixels, totalPixels, diffPercent };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateHtmlDiffReport(report: PdfComparisonReport): string {
  const totalAdded = report.pages.reduce((sum, p) => sum + p.addedCount, 0);
  const totalRemoved = report.pages.reduce((sum, p) => sum + p.removedCount, 0);

  const pageSections = report.pages
    .map((page) => {
      const diffRows = page.lines
        .filter((l) => l.kind !== 'equal')
        .map((l) => {
          const prefix = l.kind === 'added' ? '+' : '-';
          const cls = l.kind === 'added' ? 'added' : 'removed';
          return `<div class="line ${cls}"><span class="sigil">${prefix}</span><span>${escapeHtml(l.text)}</span></div>`;
        })
        .join('');

      const imgHtml = page.diffImageDataUrl
        ? `<div class="img-wrap"><img src="${page.diffImageDataUrl}" alt="Visual diff page ${page.pageNumber}" /></div>`
        : '';

      return `
        <section class="page-card">
          <div class="page-head">
            <h2>Page ${page.pageNumber}</h2>
            <div class="badges">
              <span class="badge add">+${page.addedCount} added</span>
              <span class="badge rem">-${page.removedCount} removed</span>
              ${
                page.pixelDiffPercent !== null
                  ? `<span class="badge px">${page.pixelDiffPercent}% visual diff</span>`
                  : ''
              }
            </div>
          </div>
          ${imgHtml}
          <div class="diff-box">
            ${diffRows || '<p class="muted">No text differences on this page.</p>'}
          </div>
        </section>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PDF Diff Report — ${escapeHtml(report.docAName)} vs ${escapeHtml(report.docBName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f2fbf9; color: #0f2922; margin: 0; padding: 32px; }
    .container { max-width: 980px; margin: 0 auto; }
    header { background: #fff; border: 1px solid #cce3de; border-radius: 12px; padding: 20px 24px; margin-bottom: 20px; border-top: 4px solid #2dd4bf; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    .meta { color: #52796f; font-size: 13px; display: flex; flex-wrap: wrap; gap: 16px; }
    .page-card { background: #fff; border: 1px solid #cce3de; border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; }
    .page-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .page-head h2 { margin: 0; font-size: 16px; }
    .badges { display: flex; gap: 8px; font-size: 12px; }
    .badge { padding: 3px 8px; border-radius: 999px; font-weight: 600; }
    .add { background: #a7f3d0; color: #065f46; }
    .rem { background: #fee2e2; color: #991b1b; }
    .px { background: #fef3c7; color: #b45309; }
    .img-wrap { margin-bottom: 12px; text-align: center; background: #f0fdfa; padding: 10px; border-radius: 8px; }
    .img-wrap img { max-width: 100%; max-height: 460px; border: 1px solid #cbd5e1; }
    .diff-box { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; border: 1px solid #cce3de; border-radius: 8px; overflow: hidden; }
    .line { display: flex; gap: 10px; padding: 4px 10px; white-space: pre-wrap; }
    .line.added { background: #ecfdf5; color: #065f46; }
    .line.removed { background: #fef2f2; color: #991b1b; }
    .sigil { font-weight: 700; width: 14px; flex-shrink: 0; }
    .muted { color: #52796f; padding: 10px; margin: 0; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>PDF Comparison Report</h1>
      <div class="meta">
        <span><strong>Document A:</strong> ${escapeHtml(report.docAName)} (${report.docAPages} pages)</span>
        <span><strong>Document B:</strong> ${escapeHtml(report.docBName)} (${report.docBPages} pages)</span>
        <span><strong>Total Changes:</strong> +${totalAdded} / -${totalRemoved} lines</span>
        <span><strong>Generated:</strong> ${escapeHtml(report.generatedAt)}</span>
      </div>
    </header>
    ${pageSections}
  </div>
</body>
</html>`;
}

export function generateMarkdownDiffReport(report: PdfComparisonReport): string {
  const lines: string[] = [
    `# PDF Comparison Report`,
    ``,
    `- **Document A:** ${report.docAName} (${report.docAPages} pages)`,
    `- **Document B:** ${report.docBName} (${report.docBPages} pages)`,
    `- **Generated:** ${report.generatedAt}`,
    ``
  ];

  for (const page of report.pages) {
    lines.push(`## Page ${page.pageNumber} (+${page.addedCount} / -${page.removedCount}${page.pixelDiffPercent !== null ? `, ${page.pixelDiffPercent}% visual diff` : ''})`);
    const changed = page.lines.filter((l) => l.kind !== 'equal');
    if (changed.length === 0) {
      lines.push(`_No text differences._`);
    } else {
      lines.push('```diff');
      for (const l of changed) {
        lines.push(`${l.kind === 'added' ? '+' : '-'} ${l.text}`);
      }
      lines.push('```');
    }
    lines.push('');
  }

  return lines.join('\n');
}
