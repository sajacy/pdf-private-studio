import { studioState, triggerDownload } from '../state';
import { loadPdfProxy, renderPageToCanvas } from '../pdf/engine';
import {
  applyFormAndAnnotations,
  inspectFormFields,
  type FormAnnotation,
  type FormFieldDescriptor
} from '../pdf/form';

export async function renderFormView(
  container: HTMLElement,
  showToast: (msg: string, isError?: boolean) => void
): Promise<void> {
  container.innerHTML = '';

  if (!studioState.primaryPdf) {
    container.innerHTML = `
      <div class="empty-state">
        <h2>Fill PDF Forms</h2>
        <p>Load a PDF to fill interactive AcroForm fields or place text and checkmarks onto any flat PDF.</p>
      </div>
    `;
    return;
  }

  const pdf = studioState.primaryPdf;
  let fields: FormFieldDescriptor[] = [];
  try {
    fields = await inspectFormFields(pdf.bytes);
  } catch (err) {
    showToast((err as Error).message, true);
    return;
  }

  const fieldValues: Record<string, string | boolean | string[]> = {};
  for (const f of fields) {
    fieldValues[f.name] = f.value;
  }

  const annotations: FormAnnotation[] = [];
  let activeStampKind: 'none' | 'text' | 'check' = 'none';
  let currentPage = 1;
  const proxy = await loadPdfProxy(pdf.bytes);
  const totalPages = proxy.numPages;

  const layout = document.createElement('div');
  layout.className = 'form-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = 'form-sidebar';

  const sidebarHeader = document.createElement('div');
  sidebarHeader.className = 'form-sidebar-header';
  sidebarHeader.innerHTML = `
    <h3>Form Fields (${fields.length})</h3>
    <p class="muted">Also supports placing text or checkmarks on flat PDFs.</p>
  `;
  sidebar.appendChild(sidebarHeader);

  const fieldsContainer = document.createElement('div');
  fieldsContainer.className = 'form-fields-list';

  if (fields.length === 0) {
    fieldsContainer.innerHTML =
      '<div class="muted">No interactive AcroForm fields found. Use the "Add Text" or "Add Checkmark" tools above the preview to fill this flat PDF.</div>';
  } else {
    for (const field of fields) {
      const group = document.createElement('div');
      group.className = 'form-field-item';

      const label = document.createElement('label');
      label.textContent = field.name;
      group.appendChild(label);

      if (field.type === 'text') {
        const input = document.createElement('input');
        input.type = 'text';
        input.value = String(field.value ?? '');
        input.disabled = field.isReadOnly;
        input.addEventListener('input', () => {
          fieldValues[field.name] = input.value;
        });
        group.appendChild(input);
      } else if (field.type === 'checkbox') {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(field.value);
        cb.disabled = field.isReadOnly;
        cb.addEventListener('change', () => {
          fieldValues[field.name] = cb.checked;
        });
        group.appendChild(cb);
      } else if (field.type === 'dropdown' || field.type === 'radio') {
        const select = document.createElement('select');
        select.disabled = field.isReadOnly;
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '-- Select --';
        select.appendChild(emptyOpt);
        for (const opt of field.options ?? []) {
          const option = document.createElement('option');
          option.value = opt;
          option.textContent = opt;
          option.selected = opt === field.value;
          select.appendChild(option);
        }
        select.addEventListener('change', () => {
          fieldValues[field.name] = select.value;
        });
        group.appendChild(select);
      } else {
        const note = document.createElement('span');
        note.className = 'muted';
        note.textContent = `(${field.type})`;
        group.appendChild(note);
      }

      fieldsContainer.appendChild(group);
    }
  }

  const actions = document.createElement('div');
  actions.className = 'form-actions';
  actions.innerHTML = `
    <label class="checkbox-row">
      <input type="checkbox" id="flattenCheck" />
      <span>Flatten form fields (bake into PDF)</span>
    </label>
    <button id="saveFilledBtn" class="btn btn-primary btn-full">Download Filled PDF</button>
  `;

  sidebar.append(fieldsContainer, actions);

  const previewArea = document.createElement('div');
  previewArea.className = 'form-preview-area';

  const previewToolbar = document.createElement('div');
  previewToolbar.className = 'toolbar';
  previewToolbar.innerHTML = `
    <div class="toolbar-group">
      <button id="prevPageBtn" class="btn btn-secondary">← Prev</button>
      <span id="pageIndicator">Page 1 / ${totalPages}</span>
      <button id="nextPageBtn" class="btn btn-secondary">Next →</button>
    </div>
    <div class="toolbar-group">
      <button id="stampTextBtn" class="btn btn-secondary">T Add Text</button>
      <button id="stampCheckBtn" class="btn btn-secondary">✓ Add Checkmark</button>
      <button id="clearAnnBtn" class="btn btn-secondary">Clear Stamps</button>
    </div>
  `;

  const canvasStage = document.createElement('div');
  canvasStage.className = 'canvas-stage';
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('div');
  overlay.className = 'annotation-overlay';
  canvasStage.append(canvas, overlay);

  previewArea.append(previewToolbar, canvasStage);
  layout.append(sidebar, previewArea);
  container.appendChild(layout);

  const pageIndicator = previewToolbar.querySelector('#pageIndicator')!;
  const stampTextBtn = previewToolbar.querySelector('#stampTextBtn') as HTMLButtonElement;
  const stampCheckBtn = previewToolbar.querySelector('#stampCheckBtn') as HTMLButtonElement;

  const updateStampButtons = () => {
    stampTextBtn.classList.toggle('btn-primary', activeStampKind === 'text');
    stampTextBtn.classList.toggle('btn-secondary', activeStampKind !== 'text');
    stampCheckBtn.classList.toggle('btn-primary', activeStampKind === 'check');
    stampCheckBtn.classList.toggle('btn-secondary', activeStampKind !== 'check');
    overlay.style.cursor = activeStampKind === 'none' ? 'default' : 'crosshair';
  };

  const renderOverlay = () => {
    overlay.innerHTML = '';
    for (const ann of annotations.filter((a) => a.pageNumber === currentPage)) {
      const chip = document.createElement('div');
      chip.className = 'placed-annotation';
      chip.style.left = `${ann.xRatio * 100}%`;
      chip.style.top = `${ann.yRatio * 100}%`;
      chip.textContent = ann.kind === 'check' ? '✓' : ann.text;
      chip.title = 'Click to remove';
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = annotations.findIndex((a) => a.id === ann.id);
        if (idx >= 0) annotations.splice(idx, 1);
        renderOverlay();
      });
      overlay.appendChild(chip);
    }
  };

  const renderCurrentPage = async () => {
    pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
    const { width, height } = await renderPageToCanvas(proxy, currentPage, canvas, 1.35);
    overlay.style.width = `${width}px`;
    overlay.style.height = `${height}px`;
    renderOverlay();
  };

  stampTextBtn.addEventListener('click', () => {
    activeStampKind = activeStampKind === 'text' ? 'none' : 'text';
    updateStampButtons();
  });

  stampCheckBtn.addEventListener('click', () => {
    activeStampKind = activeStampKind === 'check' ? 'none' : 'check';
    updateStampButtons();
  });

  previewToolbar.querySelector('#clearAnnBtn')!.addEventListener('click', () => {
    annotations.length = 0;
    renderOverlay();
  });

  overlay.addEventListener('click', (e) => {
    if (activeStampKind === 'none') return;
    if ((e.target as HTMLElement).classList.contains('inline-text-input')) return;
    const rect = overlay.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;

    if (activeStampKind === 'check') {
      annotations.push({
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageNumber: currentPage,
        kind: 'check',
        text: '✓',
        xRatio,
        yRatio,
        fontSize: 13
      });
      activeStampKind = 'none';
      updateStampButtons();
      renderOverlay();
      return;
    }

    // Spawn an inline editable input directly on the PDF canvas
    const existingInput = overlay.querySelector('.inline-text-input');
    existingInput?.remove();

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-text-input';
    input.placeholder = 'Type text, press Enter...';
    input.style.left = `${xRatio * 100}%`;
    input.style.top = `${yRatio * 100}%`;

    let committed = false;
    const commit = () => {
      if (committed) return;
      committed = true;
      const val = input.value.trim();
      input.remove();
      if (val) {
        annotations.push({
          id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          pageNumber: currentPage,
          kind: 'text',
          text: val,
          xRatio,
          yRatio,
          fontSize: 13
        });
      }
      activeStampKind = 'none';
      updateStampButtons();
      renderOverlay();
    };

    input.addEventListener('keydown', (ke) => {
      if (ke.key === 'Enter') {
        ke.preventDefault();
        commit();
      } else if (ke.key === 'Escape') {
        committed = true;
        input.remove();
        activeStampKind = 'none';
        updateStampButtons();
      }
    });
    input.addEventListener('blur', commit);

    overlay.appendChild(input);
    input.focus();
  });

  previewToolbar.querySelector('#prevPageBtn')!.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage--;
      void renderCurrentPage();
    }
  });

  previewToolbar.querySelector('#nextPageBtn')!.addEventListener('click', () => {
    if (currentPage < totalPages) {
      currentPage++;
      void renderCurrentPage();
    }
  });

  actions.querySelector('#saveFilledBtn')!.addEventListener('click', async () => {
    const flatten = (actions.querySelector('#flattenCheck') as HTMLInputElement).checked;
    try {
      const outBytes = await applyFormAndAnnotations(pdf.bytes, fieldValues, annotations, flatten);
      const outName = pdf.name.replace(/\.pdf$/i, '') + '-filled.pdf';
      triggerDownload(new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }), outName);
      showToast(`Saved ${outName}`);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  await renderCurrentPage();
}
