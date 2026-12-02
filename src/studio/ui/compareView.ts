import { studioState, triggerDownload } from '../state';
import { loadFromFile, type LoadedPdf } from '../pdf/loader';
import { extractPageText, loadPdfProxy, renderPageToCanvas } from '../pdf/engine';
import {
  computePixelDiff,
  diffLines,
  generateHtmlDiffReport,
  generateMarkdownDiffReport,
  type PageDiffResult,
  type PdfComparisonReport
} from '../pdf/diff';

export function renderCompareView(
  container: HTMLElement,
  openDriveModal: (cb: (pdf: LoadedPdf) => void) => void,
  openUrlModal: (title: string, cb: (pdf: LoadedPdf) => void) => void,
  showToast: (msg: string, isError?: boolean) => void
): void {
  container.innerHTML = '';

  if (!studioState.primaryPdf) {
    container.innerHTML = `
      <div class="empty-state">
        <h2>Compare Two PDFs</h2>
        <p>Load Document A first using the top bar or drop a PDF anywhere, then select Document B to highlight text and visual differences.</p>
      </div>
    `;
    return;
  }

  let lastReport: PdfComparisonReport | null = null;

  const wrapper = document.createElement('div');
  wrapper.className = 'feature-layout';

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <div class="toolbar-group">
      <span class="pill pill-a">Doc A: ${escapeText(studioState.primaryPdf.name)}</span>
      <span class="pill pill-b" id="docBLabel">${
        studioState.comparePdf ? `Doc B: ${escapeText(studioState.comparePdf.name)}` : 'Doc B: Not selected'
      }</span>
    </div>
    <div class="toolbar-group">
      <label class="btn btn-secondary">
        Upload Doc B
        <input type="file" id="compareFileInput" accept=".pdf,application/pdf" hidden />
      </label>
      <button id="compareUrlBtn" class="btn btn-secondary">Doc B from URL</button>
      <button id="compareDriveBtn" class="btn btn-secondary">Doc B from Drive</button>
      <button id="runCompareBtn" class="btn btn-primary" ${studioState.comparePdf ? '' : 'disabled'}>
        Run Comparison
      </button>
    </div>
  `;

  const exportBar = document.createElement('div');
  exportBar.className = 'toolbar hidden';
  exportBar.id = 'compareExportBar';
  exportBar.innerHTML = `
    <div class="toolbar-group">
      <strong id="compareSummary"></strong>
    </div>
    <div class="toolbar-group">
      <button id="exportHtmlBtn" class="btn btn-primary">Export HTML Report</button>
      <button id="exportMdBtn" class="btn btn-secondary">Export Markdown</button>
      <button id="exportJsonBtn" class="btn btn-secondary">Export JSON</button>
    </div>
  `;

  const resultsEl = document.createElement('div');
  resultsEl.className = 'compare-results';
  resultsEl.id = 'compareResults';

  wrapper.append(toolbar, exportBar, resultsEl);
  container.appendChild(wrapper);

  const fileInput = toolbar.querySelector('#compareFileInput') as HTMLInputElement;
  const docBLabel = toolbar.querySelector('#docBLabel')!;
  const runCompareBtn = toolbar.querySelector('#runCompareBtn') as HTMLButtonElement;

  const setDocB = (pdf: LoadedPdf) => {
    studioState.comparePdf = pdf;
    docBLabel.textContent = `Doc B: ${pdf.name}`;
    runCompareBtn.disabled = false;
    showToast(`Loaded Document B: ${pdf.name}`);
    void runComparison();
  };

  const renderDocAPreview = async () => {
    if (!studioState.primaryPdf) return;
    resultsEl.innerHTML = '<div class="loading-box">Rendering Document A preview...</div>';
    try {
      const proxyA = await loadPdfProxy(studioState.primaryPdf.bytes);
      resultsEl.innerHTML = '';
      for (let p = 1; p <= proxyA.numPages; p++) {
        const card = document.createElement('div');
        card.className = 'diff-page-card';
        const header = document.createElement('div');
        header.className = 'diff-page-header';
        header.innerHTML = `<h3>Page ${p} of ${proxyA.numPages}</h3><span class="badge badge-info">Document A</span>`;
        const canvas = document.createElement('canvas');
        const col = wrapCanvas(studioState.primaryPdf.name, canvas);
        card.append(header, col);
        resultsEl.appendChild(card);
        await renderPageToCanvas(proxyA, p, canvas, 1.0);
      }
    } catch (err) {
      showToast((err as Error).message, true);
      resultsEl.innerHTML = '';
    }
  };

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      setDocB(await loadFromFile(file));
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  toolbar.querySelector('#compareUrlBtn')!.addEventListener('click', () => {
    openUrlModal('Open Document B from URL', (pdf) => setDocB(pdf));
  });

  toolbar.querySelector('#compareDriveBtn')!.addEventListener('click', () => {
    openDriveModal((pdf) => setDocB(pdf));
  });

  const runComparison = async () => {
    if (!studioState.primaryPdf || !studioState.comparePdf) return;
    runCompareBtn.disabled = true;
    runCompareBtn.textContent = 'Comparing...';
    resultsEl.innerHTML = '<div class="loading-box">Analyzing text and rendering visual diffs...</div>';

    try {
      const [proxyA, proxyB] = await Promise.all([
        loadPdfProxy(studioState.primaryPdf.bytes),
        loadPdfProxy(studioState.comparePdf.bytes)
      ]);

      const maxPages = Math.max(proxyA.numPages, proxyB.numPages);
      const pageResults: PageDiffResult[] = [];
      resultsEl.innerHTML = '';

      for (let p = 1; p <= maxPages; p++) {
        const linesA = p <= proxyA.numPages ? await extractPageText(proxyA, p) : [];
        const linesB = p <= proxyB.numPages ? await extractPageText(proxyB, p) : [];
        const diff = diffLines(linesA, linesB);
        const addedCount = diff.filter((d) => d.kind === 'added').length;
        const removedCount = diff.filter((d) => d.kind === 'removed').length;

        const canvasA = document.createElement('canvas');
        const canvasB = document.createElement('canvas');
        const diffCanvas = document.createElement('canvas');

        if (p <= proxyA.numPages) {
          await renderPageToCanvas(proxyA, p, canvasA, 1.0);
        } else {
          canvasA.width = 400;
          canvasA.height = 520;
        }
        if (p <= proxyB.numPages) {
          await renderPageToCanvas(proxyB, p, canvasB, 1.0);
        } else {
          canvasB.width = 400;
          canvasB.height = 520;
        }

        const px = computePixelDiff(canvasA, canvasB, diffCanvas);
        const diffImageDataUrl = diffCanvas.toDataURL('image/png');

        const pageRes: PageDiffResult = {
          pageNumber: p,
          lines: diff,
          addedCount,
          removedCount,
          pixelDiffPercent: px.diffPercent,
          diffImageDataUrl
        };
        pageResults.push(pageRes);

        const card = document.createElement('div');
        card.className = 'diff-page-card';

        const header = document.createElement('div');
        header.className = 'diff-page-header';
        header.innerHTML = `
          <h3>Page ${p}</h3>
          <div class="toolbar-group">
            <span class="badge badge-add">+${addedCount} added</span>
            <span class="badge badge-rem">-${removedCount} removed</span>
            <span class="badge badge-info">${px.diffPercent}% visual diff</span>
          </div>
        `;

        const canvasesWrap = document.createElement('div');
        canvasesWrap.className = 'diff-canvases';

        const colA = wrapCanvas('Document A', canvasA);
        const colB = wrapCanvas('Document B', canvasB);
        const colDiff = wrapCanvas('Visual Diff', diffCanvas);
        canvasesWrap.append(colA, colB, colDiff);

        const textDiffBox = document.createElement('div');
        textDiffBox.className = 'diff-text-box';
        const changedLines = diff.filter((l) => l.kind !== 'equal');
        if (changedLines.length === 0) {
          textDiffBox.innerHTML = '<div class="diff-empty">No text differences on this page.</div>';
        } else {
          for (const line of changedLines) {
            const row = document.createElement('div');
            row.className = `diff-line diff-${line.kind}`;
            const sigil = document.createElement('span');
            sigil.className = 'diff-sigil';
            sigil.textContent = line.kind === 'added' ? '+' : '-';
            const txt = document.createElement('span');
            txt.textContent = line.text;
            row.append(sigil, txt);
            textDiffBox.appendChild(row);
          }
        }

        card.append(header, canvasesWrap, textDiffBox);
        resultsEl.appendChild(card);
      }

      lastReport = {
        docAName: studioState.primaryPdf.name,
        docBName: studioState.comparePdf.name,
        docAPages: proxyA.numPages,
        docBPages: proxyB.numPages,
        generatedAt: new Date().toISOString(),
        pages: pageResults
      };

      const totalAdded = pageResults.reduce((s, p) => s + p.addedCount, 0);
      const totalRemoved = pageResults.reduce((s, p) => s + p.removedCount, 0);
      exportBar.classList.remove('hidden');
      exportBar.querySelector('#compareSummary')!.textContent =
        `Compared ${maxPages} page(s): +${totalAdded} added, -${totalRemoved} removed lines`;
    } catch (err) {
      showToast((err as Error).message, true);
      resultsEl.innerHTML = '';
    } finally {
      runCompareBtn.disabled = false;
      runCompareBtn.textContent = 'Run Comparison';
    }
  };

  runCompareBtn.addEventListener('click', () => {
    void runComparison();
  });

  if (studioState.comparePdf) {
    void runComparison();
  } else {
    void renderDocAPreview();
  }

  exportBar.querySelector('#exportHtmlBtn')!.addEventListener('click', () => {
    if (!lastReport) return;
    const html = generateHtmlDiffReport(lastReport);
    triggerDownload(new Blob([html], { type: 'text/html' }), 'pdf-diff-report.html');
  });

  exportBar.querySelector('#exportMdBtn')!.addEventListener('click', () => {
    if (!lastReport) return;
    const md = generateMarkdownDiffReport(lastReport);
    triggerDownload(new Blob([md], { type: 'text/markdown' }), 'pdf-diff-report.md');
  });

  exportBar.querySelector('#exportJsonBtn')!.addEventListener('click', () => {
    if (!lastReport) return;
    const clean = {
      ...lastReport,
      pages: lastReport.pages.map(({ diffImageDataUrl: _omit, ...rest }) => rest)
    };
    triggerDownload(
      new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' }),
      'pdf-diff-report.json'
    );
  });
}

function wrapCanvas(label: string, canvas: HTMLCanvasElement): HTMLElement {
  const div = document.createElement('div');
  div.className = 'diff-canvas-col';
  const title = document.createElement('div');
  title.className = 'diff-canvas-label';
  title.textContent = label;
  div.append(title, canvas);
  return div;
}

function escapeText(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
