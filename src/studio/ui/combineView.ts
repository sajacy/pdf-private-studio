import type { PDFDocumentProxy } from 'pdfjs-dist';
import { studioState, triggerDownload } from '../state';
import { loadFromFile, type LoadedPdf } from '../pdf/loader';
import { loadPdfProxy, renderPageToCanvas } from '../pdf/engine';
import { buildPdfFromPageSpecs, reorderSpecs, type PageSpec } from '../pdf/organizer';

const DOC_COLORS = ['#0d9488', '#f59e0b', '#52796f', '#2dd4bf', '#0284c7', '#d97706'];

export async function renderCombineView(
  container: HTMLElement,
  openDriveModal: (cb: (pdf: LoadedPdf) => void) => void,
  openUrlModal: (title: string, cb: (pdf: LoadedPdf) => void) => void,
  showToast: (msg: string, isError?: boolean) => void
): Promise<void> {
  container.innerHTML = '';

  if (studioState.primaryPdf && !studioState.combineDocs.some((d) => d.id === studioState.primaryPdf!.id)) {
    studioState.combineDocs.unshift(studioState.primaryPdf);
  }

  const proxies = new Map<string, PDFDocumentProxy>();
  let specs: PageSpec[] = [];

  const rebuildDefaultSpecs = async () => {
    specs = [];
    for (let docIndex = 0; docIndex < studioState.combineDocs.length; docIndex++) {
      const doc = studioState.combineDocs[docIndex];
      let proxy = proxies.get(doc.id);
      if (!proxy) {
        proxy = await loadPdfProxy(doc.bytes);
        proxies.set(doc.id, proxy);
      }
      for (let p = 1; p <= proxy.numPages; p++) {
        specs.push({ docIndex, pageNumber: p, rotationDelta: 0 });
      }
    }
  };

  await rebuildDefaultSpecs();

  const wrapper = document.createElement('div');
  wrapper.className = 'feature-layout';

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <div class="toolbar-group">
      <label class="btn btn-secondary">
        + Add PDF File(s)
        <input type="file" id="combineFileInput" accept=".pdf,application/pdf" multiple hidden />
      </label>
      <button id="combineUrlBtn" class="btn btn-secondary">+ Add from URL</button>
      <button id="combineDriveBtn" class="btn btn-secondary">+ Add from Drive</button>
    </div>
    <div class="toolbar-group">
      <span id="combineStats" class="muted"></span>
      <button id="mergeExportBtn" class="btn btn-primary">Merge &amp; Export PDF</button>
    </div>
  `;

  const docPills = document.createElement('div');
  docPills.className = 'doc-pills';

  const grid = document.createElement('div');
  grid.className = 'thumb-grid';

  wrapper.append(toolbar, docPills, grid);
  container.appendChild(wrapper);

  let dragFromIndex: number | null = null;

  const renderAll = () => {
    docPills.innerHTML = '';
    grid.innerHTML = '';
    toolbar.querySelector('#combineStats')!.textContent =
      `${studioState.combineDocs.length} doc(s), ${specs.length} page(s)`;

    studioState.combineDocs.forEach((doc, docIdx) => {
      const color = DOC_COLORS[docIdx % DOC_COLORS.length];
      const pill = document.createElement('span');
      pill.className = 'doc-pill';
      pill.style.borderColor = color;
      const dot = document.createElement('span');
      dot.className = 'doc-dot';
      dot.style.background = color;
      const label = document.createElement('span');
      label.textContent = `${String.fromCharCode(65 + docIdx)}: ${doc.name}`;
      const removeBtn = document.createElement('button');
      removeBtn.className = 'pill-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Remove document';
      removeBtn.addEventListener('click', async () => {
        studioState.combineDocs.splice(docIdx, 1);
        await rebuildDefaultSpecs();
        renderAll();
      });
      pill.append(dot, label, removeBtn);
      docPills.appendChild(pill);
    });

    if (specs.length === 0) {
      grid.innerHTML =
        '<div class="empty-state"><p>Add two or more PDFs above to combine and reorder their pages.</p></div>';
      return;
    }

    specs.forEach((spec, idx) => {
      const doc = studioState.combineDocs[spec.docIndex];
      const proxy = doc ? proxies.get(doc.id) : undefined;
      if (!doc || !proxy) return;

      const color = DOC_COLORS[spec.docIndex % DOC_COLORS.length];
      const card = document.createElement('div');
      card.className = 'thumb-card draggable';
      card.draggable = true;
      card.style.borderTop = `3px solid ${color}`;

      card.addEventListener('dragstart', () => {
        dragFromIndex = idx;
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        dragFromIndex = null;
        card.classList.remove('dragging');
        grid.querySelectorAll('.drop-before, .drop-after').forEach((el) => {
          el.classList.remove('drop-before', 'drop-after');
        });
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragFromIndex === null || dragFromIndex === idx) return;
        const rect = card.getBoundingClientRect();
        const insertBefore = e.clientX < rect.left + rect.width / 2;
        card.classList.toggle('drop-before', insertBefore);
        card.classList.toggle('drop-after', !insertBefore);
      });
      card.addEventListener('dragleave', () => {
        card.classList.remove('drop-before', 'drop-after');
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-before', 'drop-after');
        if (dragFromIndex === null || dragFromIndex === idx) return;
        const rect = card.getBoundingClientRect();
        const insertBefore = e.clientX < rect.left + rect.width / 2;
        specs = reorderSpecs(specs, dragFromIndex, idx, insertBefore);
        renderAll();
      });

      const canvas = document.createElement('canvas');
      void renderPageToCanvas(proxy, spec.pageNumber, canvas, 0.32, spec.rotationDelta);

      const meta = document.createElement('div');
      meta.className = 'thumb-footer';
      meta.textContent = `${String.fromCharCode(65 + spec.docIndex)} p.${spec.pageNumber}`;

      const controls = document.createElement('div');
      controls.className = 'thumb-controls';
      const rotBtn = document.createElement('button');
      rotBtn.className = 'mini-btn';
      rotBtn.textContent = '↻';
      rotBtn.title = 'Rotate 90°';
      rotBtn.addEventListener('click', () => {
        spec.rotationDelta = (spec.rotationDelta + 90) % 360;
        renderAll();
      });
      const delBtn = document.createElement('button');
      delBtn.className = 'mini-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Remove page';
      delBtn.addEventListener('click', () => {
        specs.splice(idx, 1);
        renderAll();
      });
      controls.append(rotBtn, delBtn);

      card.append(canvas, meta, controls);
      grid.appendChild(card);
    });
  };

  const addLoadedDoc = async (pdf: LoadedPdf) => {
    studioState.combineDocs.push(pdf);
    const proxy = await loadPdfProxy(pdf.bytes);
    proxies.set(pdf.id, proxy);
    const docIndex = studioState.combineDocs.length - 1;
    for (let p = 1; p <= proxy.numPages; p++) {
      specs.push({ docIndex, pageNumber: p, rotationDelta: 0 });
    }
    renderAll();
    showToast(`Added ${pdf.name} (${proxy.numPages} pages)`);
  };

  const fileInput = toolbar.querySelector('#combineFileInput') as HTMLInputElement;
  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files ?? []);
    for (const file of files) {
      try {
        await addLoadedDoc(await loadFromFile(file));
      } catch (err) {
        showToast((err as Error).message, true);
      }
    }
    fileInput.value = '';
  });

  toolbar.querySelector('#combineUrlBtn')!.addEventListener('click', () => {
    openUrlModal('Add PDF from URL', (pdf) => {
      void addLoadedDoc(pdf);
    });
  });

  toolbar.querySelector('#combineDriveBtn')!.addEventListener('click', () => {
    openDriveModal((pdf) => {
      void addLoadedDoc(pdf);
    });
  });

  toolbar.querySelector('#mergeExportBtn')!.addEventListener('click', async () => {
    if (specs.length === 0) {
      showToast('Add at least one PDF page to merge.', true);
      return;
    }
    try {
      const outBytes = await buildPdfFromPageSpecs(
        studioState.combineDocs.map((d) => d.bytes),
        specs
      );
      triggerDownload(new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }), 'combined.pdf');
      showToast(`Exported combined.pdf (${specs.length} pages)`);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  renderAll();
}
