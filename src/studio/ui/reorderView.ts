import { studioState, triggerDownload } from '../state';
import { loadPdfProxy, renderPageToCanvas } from '../pdf/engine';
import { buildPdfFromPageSpecs, reorderSpecs, type PageSpec } from '../pdf/organizer';

export async function renderReorderView(
  container: HTMLElement,
  showToast: (msg: string, isError?: boolean) => void
): Promise<void> {
  container.innerHTML = '';

  if (!studioState.primaryPdf) {
    container.innerHTML = `
      <div class="empty-state">
        <h2>Reorder Pages</h2>
        <p>Load a PDF to drag-and-drop pages into a new order, rotate, duplicate, or delete pages.</p>
      </div>
    `;
    return;
  }

  const pdf = studioState.primaryPdf;
  const proxy = await loadPdfProxy(pdf.bytes);
  let specs: PageSpec[] = Array.from({ length: proxy.numPages }, (_, i) => ({
    docIndex: 0,
    pageNumber: i + 1,
    rotationDelta: 0
  }));

  const wrapper = document.createElement('div');
  wrapper.className = 'feature-layout';

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <div class="toolbar-group">
      <span id="reorderCount" class="pill pill-a">${specs.length} pages</span>
      <span class="muted">Drag cards to reorder</span>
    </div>
    <div class="toolbar-group">
      <button id="reverseBtn" class="btn btn-secondary">Reverse Order</button>
      <button id="resetReorderBtn" class="btn btn-secondary">Reset</button>
      <button id="saveReorderBtn" class="btn btn-primary">Export Reordered PDF</button>
    </div>
  `;

  const grid = document.createElement('div');
  grid.className = 'thumb-grid';
  wrapper.append(toolbar, grid);
  container.appendChild(wrapper);

  let dragFromIndex: number | null = null;

  const renderGrid = () => {
    grid.innerHTML = '';
    toolbar.querySelector('#reorderCount')!.textContent = `${specs.length} pages`;

    specs.forEach((spec, idx) => {
      const card = document.createElement('div');
      card.className = 'thumb-card draggable';
      card.draggable = true;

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
        renderGrid();
      });

      const canvas = document.createElement('canvas');
      void renderPageToCanvas(proxy, spec.pageNumber, canvas, 0.35, spec.rotationDelta);

      const meta = document.createElement('div');
      meta.className = 'thumb-footer';
      meta.textContent = `#${idx + 1} (Orig p.${spec.pageNumber})`;

      const controls = document.createElement('div');
      controls.className = 'thumb-controls';

      const leftBtn = makeMiniBtn('←', 'Move left', () => {
        if (idx === 0) return;
        [specs[idx - 1], specs[idx]] = [specs[idx], specs[idx - 1]];
        renderGrid();
      });
      const rightBtn = makeMiniBtn('→', 'Move right', () => {
        if (idx === specs.length - 1) return;
        [specs[idx], specs[idx + 1]] = [specs[idx + 1], specs[idx]];
        renderGrid();
      });
      const rotBtn = makeMiniBtn('↻', 'Rotate 90°', () => {
        spec.rotationDelta = (spec.rotationDelta + 90) % 360;
        renderGrid();
      });
      const dupBtn = makeMiniBtn('+', 'Duplicate page', () => {
        specs.splice(idx + 1, 0, { ...spec });
        renderGrid();
      });
      const delBtn = makeMiniBtn('×', 'Remove page', () => {
        if (specs.length <= 1) {
          showToast('At least one page must remain.', true);
          return;
        }
        specs.splice(idx, 1);
        renderGrid();
      });

      controls.append(leftBtn, rightBtn, rotBtn, dupBtn, delBtn);
      card.append(canvas, meta, controls);
      grid.appendChild(card);
    });
  };

  toolbar.querySelector('#reverseBtn')!.addEventListener('click', () => {
    specs.reverse();
    renderGrid();
  });

  toolbar.querySelector('#resetReorderBtn')!.addEventListener('click', () => {
    specs = Array.from({ length: proxy.numPages }, (_, i) => ({
      docIndex: 0,
      pageNumber: i + 1,
      rotationDelta: 0
    }));
    renderGrid();
  });

  toolbar.querySelector('#saveReorderBtn')!.addEventListener('click', async () => {
    try {
      const outBytes = await buildPdfFromPageSpecs([pdf.bytes], specs);
      const outName = pdf.name.replace(/\.pdf$/i, '') + '-reordered.pdf';
      triggerDownload(new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }), outName);
      showToast(`Exported ${outName}`);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  renderGrid();
}

function makeMiniBtn(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'mini-btn';
  btn.textContent = label;
  btn.title = title;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}
