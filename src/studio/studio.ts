import { studioState, type StudioMode } from './state';
import { initThemeToggle } from '../shared/theme';
import {
  HostPermissionError,
  PICKER_BRIDGE_URL,
  downloadDrivePdf,
  getDriveAppId,
  hasAllWebsitesPermission,
  listDrivePdfs,
  loadFromFile,
  loadFromUrl,
  requestAllWebsitesPermission,
  requestDriveToken,
  revokeAllWebsitesPermission,
  type LoadedPdf,
  type PdfSource
} from './pdf/loader';
import { renderCompareView } from './ui/compareView';
import { renderFormView } from './ui/formView';
import { renderExportView } from './ui/exportView';
import { renderReorderView } from './ui/reorderView';
import { renderCombineView } from './ui/combineView';

const workspace = document.getElementById('workspace')!;
const activeDocName = document.getElementById('activeDocName')!;
const primaryFileInput = document.getElementById('primaryFileInput') as HTMLInputElement;
const toastContainer = document.getElementById('toastContainer')!;

const driveModal = document.getElementById('driveModal')!;
const driveSearchInput = document.getElementById('driveSearchInput') as HTMLInputElement;
const driveStatus = document.getElementById('driveStatus')!;
const driveFilesList = document.getElementById('driveFilesList')!;
const driveShareInput = document.getElementById('driveShareInput') as HTMLInputElement;
const privacyModal = document.getElementById('privacyModal')!;
const urlModal = document.getElementById('urlModal')!;
const urlModalTitle = document.getElementById('urlModalTitle')!;
const urlModalForm = document.getElementById('urlModalForm') as HTMLFormElement;
const urlModalInput = document.getElementById('urlModalInput') as HTMLInputElement;
const urlModalError = document.getElementById('urlModalError')!;
const submitUrlModal = document.getElementById('submitUrlModal') as HTMLButtonElement;
const permissionBanner = document.getElementById('permissionBanner')!;
const permissionBannerText = document.getElementById('permissionBannerText')!;
const grantPermissionBtn = document.getElementById('grantPermissionBtn') as HTMLButtonElement;
const grantAllSitesBtn = document.getElementById('grantAllSitesBtn') as HTMLButtonElement;
const dismissPermissionBtn = document.getElementById('dismissPermissionBtn')!;
const allSitesStatus = document.getElementById('allSitesStatus')!;
const toggleAllSitesBtn = document.getElementById('toggleAllSitesBtn') as HTMLButtonElement;

let driveCallback: ((pdf: LoadedPdf) => void) | null = null;
let urlCallback: ((pdf: LoadedPdf) => void) | null = null;
let pendingPermissionRetry: (() => Promise<void>) | null = null;
let pendingAllSitesRetry: (() => Promise<void>) | null = null;
let cachedDriveToken: string | null = null;

function showToast(message: string, isError = false): void {
  const toast = document.createElement('div');
  toast.className = `toast ${isError ? 'error' : ''}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3800);
}

function setPrimaryPdf(pdf: LoadedPdf): void {
  studioState.primaryPdf = pdf;
  activeDocName.textContent = `${pdf.name} (${pdf.source})`;
  showToast(`Loaded ${pdf.name}`);
  void renderActiveMode();
}

function addIncomingPdf(pdf: LoadedPdf): void {
  if (!studioState.primaryPdf) {
    setPrimaryPdf(pdf);
    return;
  }
  if (studioState.mode === 'compare' && !studioState.comparePdf) {
    studioState.comparePdf = pdf;
    showToast(`Loaded Document B: ${pdf.name}`);
    void renderActiveMode();
    return;
  }
  if (!studioState.combineDocs.some((d) => d.id === studioState.primaryPdf!.id)) {
    studioState.combineDocs.push(studioState.primaryPdf);
  }
  studioState.combineDocs.push(pdf);
  studioState.mode = 'combine';
  showToast(`Added ${pdf.name} to Combine & Reorder`);
  void renderActiveMode();
}

function showPermissionBanner(err: HostPermissionError, onLoaded: (pdf: LoadedPdf) => void): void {
  permissionBannerText.textContent = `Permission needed to access ${err.origin} and load "${err.targetUrl}".`;
  permissionBanner.classList.remove('hidden');
  pendingPermissionRetry = async () => {
    const pdf = await loadFromUrl(err.targetUrl, err.source, { requestPermission: true });
    permissionBanner.classList.add('hidden');
    pendingPermissionRetry = null;
    pendingAllSitesRetry = null;
    onLoaded(pdf);
  };
  pendingAllSitesRetry = async () => {
    const granted = await requestAllWebsitesPermission();
    if (!granted) {
      throw new Error('All-websites permission was declined.');
    }
    const pdf = await loadFromUrl(err.targetUrl, err.source);
    permissionBanner.classList.add('hidden');
    pendingPermissionRetry = null;
    pendingAllSitesRetry = null;
    onLoaded(pdf);
  };
}

async function syncAllSitesUi(): Promise<void> {
  const granted = await hasAllWebsitesPermission();
  if (granted) {
    allSitesStatus.textContent = 'All-websites access is currently enabled (no per-site prompts).';
    toggleAllSitesBtn.textContent = 'Revoke All-Websites Access';
  } else {
    allSitesStatus.textContent =
      'Per-site mode is active (third-party .pdf links without CORS ask once per domain).';
    toggleAllSitesBtn.textContent = 'Allow All Websites (Skip Future Prompts)';
  }
}

async function renderActiveMode(): Promise<void> {
  document.querySelectorAll<HTMLButtonElement>('.mode-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === studioState.mode);
  });

  switch (studioState.mode) {
    case 'compare':
      renderCompareView(workspace, openDriveModal, openUrlModal, showToast);
      break;
    case 'form':
      await renderFormView(workspace, showToast);
      break;
    case 'export':
      await renderExportView(workspace, showToast);
      break;
    case 'reorder':
      await renderReorderView(workspace, showToast);
      break;
    case 'combine':
      await renderCombineView(workspace, openDriveModal, openUrlModal, showToast);
      break;
  }
}

function openUrlModal(title: string, onSelect: (pdf: LoadedPdf) => void): void {
  urlCallback = onSelect;
  urlModalTitle.textContent = title;
  urlModalInput.value = '';
  urlModalError.textContent = '';
  urlModalError.classList.add('hidden');
  urlModal.classList.remove('hidden');
  setTimeout(() => urlModalInput.focus(), 0);
}

function openDriveModal(onSelect: (pdf: LoadedPdf) => void): void {
  driveCallback = onSelect;
  driveModal.classList.remove('hidden');
  driveStatus.textContent = 'Use Google Drive Picker to select a PDF or Google Doc, or browse recent files.';
}

async function launchGooglePicker(): Promise<void> {
  driveStatus.textContent = 'Connecting to Google Drive...';
  try {
    if (!cachedDriveToken) {
      cachedDriveToken = await requestDriveToken();
    }
    const appId = getDriveAppId();
    const pickerUrl = `${PICKER_BRIDGE_URL}#token=${encodeURIComponent(cachedDriveToken)}&origin=${encodeURIComponent(window.location.origin)}&appId=${encodeURIComponent(appId)}`;
    const width = 920;
    const height = 640;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const popup = window.open(
      pickerUrl,
      'pdf-private-studio-picker',
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no`
    );
    if (!popup) {
      throw new Error('Popup was blocked. Please allow popups for this extension.');
    }
    driveStatus.textContent = 'Select a file in the Google Drive Picker window...';

    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== 'https://sajacy.github.io') return;
      if (event.data?.type === 'PDF_STUDIO_PICKER_CANCEL') {
        window.removeEventListener('message', onMessage);
        driveStatus.textContent = 'Picker cancelled.';
        return;
      }
      if (event.data?.type === 'PDF_STUDIO_PICKER_RESULT' && event.data.file) {
        window.removeEventListener('message', onMessage);
        const { id, name, mimeType } = event.data.file as {
          id: string;
          name: string;
          mimeType?: string;
        };
        try {
          driveStatus.textContent = `Downloading ${name}...`;
          const pdf = await downloadDrivePdf(id, name, cachedDriveToken!, mimeType);
          driveModal.classList.add('hidden');
          driveCallback?.(pdf);
        } catch (err) {
          driveStatus.textContent = (err as Error).message;
          showToast((err as Error).message, true);
        }
      }
    };

    window.addEventListener('message', onMessage);
  } catch (err) {
    driveStatus.textContent = (err as Error).message;
    showToast((err as Error).message, true);
  }
}

function driveTypeLabel(mimeType?: string): string {
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc → PDF';
  if (mimeType === 'application/msword' || mimeType?.includes('wordprocessingml')) return 'Word (.doc)';
  return 'PDF';
}

async function refreshDriveList(): Promise<void> {
  driveFilesList.innerHTML = '';
  driveStatus.textContent = 'Connecting to Google Drive...';
  try {
    if (!cachedDriveToken) {
      cachedDriveToken = await requestDriveToken();
    }
    const files = await listDrivePdfs(cachedDriveToken, driveSearchInput.value);
    if (files.length === 0) {
      driveStatus.textContent = 'No PDFs or Docs found in your Google Drive.';
      return;
    }
    driveStatus.textContent = `Found ${files.length} file(s):`;
    for (const file of files) {
      const row = document.createElement('button');
      row.className = 'drive-file-row';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = `📄 ${file.name}`;
      const actionSpan = document.createElement('span');
      actionSpan.className = 'muted';
      actionSpan.textContent = `${driveTypeLabel(file.mimeType)} →`;
      row.append(nameSpan, actionSpan);
      row.addEventListener('click', async () => {
        try {
          driveStatus.textContent = `Exporting / downloading ${file.name}...`;
          const pdf = await downloadDrivePdf(file.id, file.name, cachedDriveToken!, file.mimeType);
          driveModal.classList.add('hidden');
          driveCallback?.(pdf);
        } catch (err) {
          driveStatus.textContent = (err as Error).message;
          showToast((err as Error).message, true);
        }
      });
      driveFilesList.appendChild(row);
    }
  } catch (err) {
    driveStatus.textContent = (err as Error).message;
  }
}

function setupEventListeners(): void {
  document.querySelectorAll<HTMLButtonElement>('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      studioState.mode = (tab.dataset.mode as StudioMode) || 'compare';
      void renderActiveMode();
    });
  });

  primaryFileInput.addEventListener('change', async () => {
    const file = primaryFileInput.files?.[0];
    if (!file) return;
    try {
      setPrimaryPdf(await loadFromFile(file));
    } catch (err) {
      showToast((err as Error).message, true);
    }
    primaryFileInput.value = '';
  });

  document.getElementById('openUrlBtn')!.addEventListener('click', () => {
    openUrlModal('Open PDF from URL', (pdf) => setPrimaryPdf(pdf));
  });

  const closeUrl = () => urlModal.classList.add('hidden');
  document.getElementById('closeUrlModal')!.addEventListener('click', closeUrl);
  document.getElementById('cancelUrlModal')!.addEventListener('click', closeUrl);

  urlModalForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = urlModalInput.value.trim();
    if (!url) return;
    submitUrlModal.disabled = true;
    submitUrlModal.textContent = 'Loading...';
    urlModalError.classList.add('hidden');
    try {
      const pdf = await loadFromUrl(url, 'url', { requestPermission: true });
      closeUrl();
      urlCallback?.(pdf);
    } catch (err) {
      urlModalError.textContent = (err as Error).message;
      urlModalError.classList.remove('hidden');
    } finally {
      submitUrlModal.disabled = false;
      submitUrlModal.textContent = 'Open PDF';
    }
  });

  document.getElementById('openDriveBtn')!.addEventListener('click', () => {
    openDriveModal((pdf) => setPrimaryPdf(pdf));
  });

  document.getElementById('closeDriveModal')!.addEventListener('click', () => {
    driveModal.classList.add('hidden');
  });

  document.getElementById('openGooglePickerBtn')!.addEventListener('click', () => {
    void launchGooglePicker();
  });

  document.getElementById('driveRefreshBtn')!.addEventListener('click', () => {
    void refreshDriveList();
  });

  document.getElementById('driveShareOpenBtn')!.addEventListener('click', async () => {
    const url = driveShareInput.value.trim();
    if (!url) return;
    try {
      const pdf = await loadFromUrl(url, 'drive');
      driveModal.classList.add('hidden');
      driveCallback?.(pdf);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });

  document.getElementById('privacyBtn')!.addEventListener('click', () => {
    void syncAllSitesUi();
    privacyModal.classList.remove('hidden');
  });

  document.getElementById('closePrivacyModal')!.addEventListener('click', () => {
    privacyModal.classList.add('hidden');
  });

  toggleAllSitesBtn.addEventListener('click', async () => {
    const currentlyGranted = await hasAllWebsitesPermission();
    if (currentlyGranted) {
      await revokeAllWebsitesPermission();
      showToast('Reverted to per-site permission prompts.');
    } else {
      const granted = await requestAllWebsitesPermission();
      if (granted) {
        showToast('Enabled all-websites access. Future .pdf links will load without prompts.');
      }
    }
    await syncAllSitesUi();
  });

  grantPermissionBtn.addEventListener('click', async () => {
    if (!pendingPermissionRetry) return;
    grantPermissionBtn.disabled = true;
    grantPermissionBtn.textContent = 'Requesting...';
    try {
      await pendingPermissionRetry();
    } catch (err) {
      showToast((err as Error).message, true);
    } finally {
      grantPermissionBtn.disabled = false;
      grantPermissionBtn.textContent = 'Allow This Site';
    }
  });

  grantAllSitesBtn.addEventListener('click', async () => {
    if (!pendingAllSitesRetry) return;
    grantAllSitesBtn.disabled = true;
    grantAllSitesBtn.textContent = 'Requesting...';
    try {
      await pendingAllSitesRetry();
      showToast('Enabled all-websites access for future PDFs.');
    } catch (err) {
      showToast((err as Error).message, true);
    } finally {
      grantAllSitesBtn.disabled = false;
      grantAllSitesBtn.textContent = 'Allow All Websites';
    }
  });

  dismissPermissionBtn.addEventListener('click', () => {
    permissionBanner.classList.add('hidden');
    pendingPermissionRetry = null;
    pendingAllSitesRetry = null;
  });

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'ADD_PDF_TO_STUDIO' && message.url) {
        const src = (message.source as PdfSource) || 'url';
        void (async () => {
          try {
            const pdf = await loadFromUrl(message.url as string, src);
            addIncomingPdf(pdf);
          } catch (err) {
            if (err instanceof HostPermissionError) {
              showPermissionBanner(err, (pdf) => addIncomingPdf(pdf));
            } else {
              showToast((err as Error).message, true);
            }
          }
        })();
        sendResponse({ ok: true });
      }
      return false;
    });
  }

  // Drag-and-drop PDF anywhere onto workspace
  workspace.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault();
      workspace.classList.add('drag-over');
    }
  });

  workspace.addEventListener('dragleave', () => {
    workspace.classList.remove('drag-over');
  });

  workspace.addEventListener('drop', async (e) => {
    workspace.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    try {
      setPrimaryPdf(await loadFromFile(file));
    } catch (err) {
      showToast((err as Error).message, true);
    }
  });
}

async function initStudio(): Promise<void> {
  const themeToggleBtn = document.getElementById('themeToggleBtn') as HTMLButtonElement;
  void initThemeToggle(themeToggleBtn);

  setupEventListeners();

  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode') as StudioMode | null;
  if (mode && ['compare', 'form', 'export', 'reorder', 'combine'].includes(mode)) {
    studioState.mode = mode;
  }

  if (params.get('modal') === 'privacy') {
    void syncAllSitesUi();
    privacyModal.classList.remove('hidden');
  }

  const source = params.get('source');
  const url = params.get('url');

  if ((source === 'url' || source === 'tab') && url) {
    try {
      const pdf = await loadFromUrl(url, source);
      setPrimaryPdf(pdf);
      return;
    } catch (err) {
      if (err instanceof HostPermissionError) {
        showPermissionBanner(err, (pdf) => setPrimaryPdf(pdf));
      } else {
        showToast((err as Error).message, true);
      }
    }
  } else if (source === 'drive') {
    openDriveModal((pdf) => setPrimaryPdf(pdf));
  } else if (source === 'upload') {
    primaryFileInput.click();
  }

  await renderActiveMode();
}

void initStudio();
