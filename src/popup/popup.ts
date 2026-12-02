import { initThemeToggle } from '../shared/theme';
import { classifyCompatibleUrl } from '../shared/urlCompatibility';

function openStudio(params: Record<string, string>): void {
  const query = new URLSearchParams(params).toString();
  const url = chrome.runtime.getURL(`src/studio/studio.html${query ? `?${query}` : ''}`);
  chrome.tabs.create({ url });
  window.close();
}

async function initPopup(): Promise<void> {
  const themeToggleBtn = document.getElementById('themeToggleBtn') as HTMLButtonElement;
  void initThemeToggle(themeToggleBtn);

  const activeTabHint = document.getElementById('activeTabHint')!;
  const openActiveTabBtn = document.getElementById('openActiveTabBtn')!;
  const uploadBtn = document.getElementById('uploadBtn')!;
  const driveBtn = document.getElementById('driveBtn')!;
  const urlForm = document.getElementById('urlForm') as HTMLFormElement;
  const urlInput = document.getElementById('urlInput') as HTMLInputElement;
  const scanLinksBtn = document.getElementById('scanLinksBtn')!;
  const scannedLinks = document.getElementById('scannedLinks')!;
  const openStudioBtn = document.getElementById('openStudioBtn')!;
  const privacyLink = document.getElementById('privacyLink')!;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabMatch = tab?.url ? classifyCompatibleUrl(tab.url) : null;

  if (tab?.url && tabMatch) {
    openActiveTabBtn.classList.remove('hidden');
    openActiveTabBtn.textContent =
      tabMatch.kind === 'gdoc' ? 'Open Doc as PDF' : 'Open in Studio';
    activeTabHint.classList.remove('hidden');
    activeTabHint.textContent = `Detected ${tabMatch.label}: ${tab.title || tab.url}`;
    openActiveTabBtn.addEventListener('click', () => {
      openStudio({ source: 'tab', url: tab.url! });
    });
  }

  openStudioBtn.addEventListener('click', () => openStudio({}));
  uploadBtn.addEventListener('click', () => openStudio({ source: 'upload' }));
  driveBtn.addEventListener('click', () => openStudio({ source: 'drive' }));

  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) return;
    openStudio({ source: 'url', url });
  });

  document.querySelectorAll<HTMLButtonElement>('.tool-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode || 'compare';
      if (tab?.url && tabMatch) {
        openStudio({ mode, source: 'tab', url: tab.url });
      } else {
        openStudio({ mode });
      }
    });
  });

  scanLinksBtn.addEventListener('click', async () => {
    if (!tab?.id) return;
    scannedLinks.innerHTML = '';
    scannedLinks.classList.remove('hidden');

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'));
          const seen = new Set<string>();
          const found: Array<{ href: string; text: string }> = [];
          for (const a of anchors) {
            const href = a.href;
            if (!href || seen.has(href)) continue;
            seen.add(href);
            found.push({
              href,
              text: (a.textContent || href).trim().slice(0, 80)
            });
          }
          return found;
        }
      });

      const rawLinks = results[0]?.result ?? [];
      const compatibleLinks = rawLinks
        .map((link) => ({ ...link, match: classifyCompatibleUrl(link.href) }))
        .filter((item): item is { href: string; text: string; match: NonNullable<typeof item.match> } =>
          item.match !== null
        )
        .slice(0, 25);

      if (compatibleLinks.length === 0) {
        scannedLinks.innerHTML =
          '<div class="subtitle">No compatible PDF or Google Docs links found on this page.</div>';
        return;
      }

      for (const link of compatibleLinks) {
        const item = document.createElement('button');
        item.className = 'link-item';
        item.title = link.href;
        const label = document.createElement('span');
        label.textContent = `📄 ${link.text}`;
        const action = document.createElement('span');
        action.textContent = `${link.match.label} →`;
        item.append(label, action);
        item.addEventListener('click', () => {
          openStudio({ source: 'url', url: link.href });
        });
        scannedLinks.appendChild(item);
      }
    } catch {
      scannedLinks.innerHTML =
        '<div class="subtitle">Cannot scan this page (e.g. Chrome internal page).</div>';
    }
  });

  privacyLink.addEventListener('click', (e) => {
    e.preventDefault();
    openStudio({ modal: 'privacy' });
  });
}

void initPopup();
