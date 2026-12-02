import { studioState, triggerDownload } from '../state';
import { extractPageText, loadPdfProxy, renderPageToCanvas } from '../pdf/engine';
import { canvasToBlob, exportPagesAsPdf, parsePageRange } from '../pdf/exporter';

export async function renderExportView(
  container: HTMLElement,
  showToast: (msg: string, isError?: boolean) => void
): Promise<void> {
  container.innerHTML = '';

  if (!studioState.primaryPdf) {
    container.innerHTML = `
      <div class="empty-state">
        <h2>Export Pages</h2>
        <p>Load a PDF to export specific pages or ranges as PNG, JPEG, a new PDF, or plain text.</p>
      </div>
    `;
    return;
  }

  const pdf = studioState.primaryPdf;
  const proxy = await loadPdfProxy(pdf.bytes);
  const totalPages = proxy.numPages;
  const selectedPages = new Set<number>(Array.from({ length: totalPages }, (_, i) => i + 1));

  const wrapper = document.createElement('div');
  wrapper.className = 'feature-layout';

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <div class="toolbar-group">
      <label class="inline-label">
        Page range:
        <input id="rangeInput" type="text" value="1-${totalPages}" placeholder="e.g. 1-3, 5" />
      </label>
      <button id="selectAllBtn" class="btn btn-secondary">All</button>
      <button id="selectNoneBtn" class="btn btn-secondary">None</button>
    </div>
    <div class="toolbar-group">
      <label class="inline-label">
        Format:
        <select id="formatSelect">
          <option value="png">PNG Images</option>
          <option value="jpeg">JPEG Images</option>
          <option value="pdf">Extracted PDF</option>
          <option value="txt">Plain Text (.txt)</option>
        </select>
      </label>
      <label class="inline-label" id="scaleWrap">
        Scale:
        <select id="scaleSelect">
          <option value="1">1x (72 DPI)</option>
          <option value="2" selected>2x (144 DPI)</option>
          <option value="3">3x (216 DPI)</option>
        </select>
      </label>
      <button id="exportActionBtn" class="btn btn-primary">Export Selected</button>
    </div>
  `;

  const grid = document.createElement('div');
  grid.className = 'thumb-grid';

  wrapper.append(toolbar, grid);
  container.appendChild(wrapper);

  const rangeInput = toolbar.querySelector('#rangeInput') as HTMLInputElement;
  const formatSelect = toolbar.querySelector('#formatSelect') as HTMLSelectElement;
  const scaleSelect = toolbar.querySelector('#scaleSelect') as HTMLSelectElement;
  const scaleWrap = toolbar.querySelector('#scaleWrap') as HTMLElement;
  const exportBtn = toolbar.querySelector('#exportActionBtn') as HTMLButtonElement;

  const syncGridCheckboxes = () => {
    grid.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => {
      const p = Number(cb.dataset.page);
      cb.checked = selectedPages.has(p);
      cb.closest('.thumb-card')?.classList.toggle('selected', cb.checked);
    });
  };

  rangeInput.addEventListener('input', () => {
    selectedPages.clear();
    for (const p of parsePageRange(rangeInput.value, totalPages)) {
      selectedPages.add(p);
    }
    syncGridCheckboxes();
  });

  toolbar.querySelector('#selectAllBtn')!.addEventListener('click', () => {
    for (let p = 1; p <= totalPages; p++) selectedPages.add(p);
    rangeInput.value = `1-${totalPages}`;
    syncGridCheckboxes();
  });

  toolbar.querySelector('#selectNoneBtn')!.addEventListener('click', () => {
    selectedPages.clear();
    rangeInput.value = '';
    syncGridCheckboxes();
  });

  formatSelect.addEventListener('change', () => {
    const isImg = formatSelect.value === 'png' || formatSelect.value === 'jpeg';
    scaleWrap.style.display = isImg ? 'inline-flex' : 'none';
  });

  exportBtn.addEventListener('click', async () => {
    const pages = Array.from(selectedPages).sort((a, b) => a - b);
    if (pages.length === 0) {
      showToast('Select at least one page to export.', true);
      return;
    }

    const baseName = pdf.name.replace(/\.pdf$/i, '');
    const format = formatSelect.value as 'png' | 'jpeg' | 'pdf' | 'txt';
    exportBtn.disabled = true;
    exportBtn.textContent = 'Exporting...';

    try {
      if (format === 'pdf') {
        const outBytes = await exportPagesAsPdf(pdf.bytes, pages);
        triggerDownload(
          new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
          `${baseName}-pages.pdf`
        );
      } else if (format === 'txt') {
        const chunks: string[] = [];
        for (const p of pages) {
          const lines = await extractPageText(proxy, p);
          chunks.push(`--- Page ${p} ---\n${lines.join('\n')}`);
        }
        triggerDownload(new Blob([chunks.join('\n\n')], { type: 'text/plain' }), `${baseName}.txt`);
      } else {
        const scale = Number(scaleSelect.value) || 2;
        const offscreen = document.createElement('canvas');
        for (const p of pages) {
          await renderPageToCanvas(proxy, p, offscreen, scale, 0, false);
          const blob = await canvasToBlob(offscreen, format);
          triggerDownload(blob, `${baseName}-page-${p}.${format}`);
        }
      }
      showToast(`Exported ${pages.length} page(s) as ${format.toUpperCase()}`);
    } catch (err) {
      showToast((err as Error).message, true);
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = 'Export Selected';
    }
  });

  for (let p = 1; p <= totalPages; p++) {
    const card = document.createElement('label');
    card.className = 'thumb-card selected';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.dataset.page = String(p);
    cb.addEventListener('change', () => {
      if (cb.checked) selectedPages.add(p);
      else selectedPages.delete(p);
      card.classList.toggle('selected', cb.checked);
      rangeInput.value = Array.from(selectedPages)
        .sort((a, b) => a - b)
        .join(', ');
    });

    const canvas = document.createElement('canvas');
    const footer = document.createElement('div');
    footer.className = 'thumb-footer';
    footer.append(cb, document.createTextNode(`Page ${p}`));

    card.append(canvas, footer);
    grid.appendChild(card);

    void renderPageToCanvas(proxy, p, canvas, 0.35);
  }
}
