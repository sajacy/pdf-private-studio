const MENU_LINK_NEW = 'pdf-studio-link-new';
const MENU_LINK_CURRENT = 'pdf-studio-link-current';
const MENU_PAGE_NEW = 'pdf-studio-page-new';
const MENU_PAGE_CURRENT = 'pdf-studio-page-current';

const PDF_URL_PATTERNS = ['*://*/*.pdf', '*://*/*.pdf?*', '*://*/*.PDF', '*://*/*.PDF?*'];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_LINK_NEW,
      title: 'Start new PDF Private Studio tab',
      contexts: ['link'],
      targetUrlPatterns: PDF_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: MENU_LINK_CURRENT,
      title: 'Add to current PDF Private Studio tab',
      contexts: ['link'],
      targetUrlPatterns: PDF_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: MENU_PAGE_NEW,
      title: 'Start new PDF Private Studio tab',
      contexts: ['page'],
      documentUrlPatterns: [...PDF_URL_PATTERNS, 'file:///*.pdf']
    });

    chrome.contextMenus.create({
      id: MENU_PAGE_CURRENT,
      title: 'Add to current PDF Private Studio tab',
      contexts: ['page'],
      documentUrlPatterns: [...PDF_URL_PATTERNS, 'file:///*.pdf']
    });
  });
});

function openStudioWithParams(params: Record<string, string>): void {
  const query = new URLSearchParams(params).toString();
  const url = chrome.runtime.getURL(`src/studio/studio.html${query ? `?${query}` : ''}`);
  chrome.tabs.create({ url });
}

async function addToCurrentStudioOrOpen(source: 'url' | 'tab', targetUrl: string): Promise<void> {
  const studioBase = chrome.runtime.getURL('src/studio/studio.html');
  const tabs = await chrome.tabs.query({ url: `${studioBase}*` });
  const existing = tabs.find((t) => typeof t.id === 'number');

  if (existing && existing.id !== undefined) {
    if (existing.windowId !== undefined) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    await chrome.tabs.update(existing.id, { active: true });
    try {
      await chrome.tabs.sendMessage(existing.id, {
        type: 'ADD_PDF_TO_STUDIO',
        source,
        url: targetUrl
      });
      return;
    } catch {
      // Tab may still be loading or unresponsive; fall back to opening a new tab.
    }
  }

  openStudioWithParams({ source, url: targetUrl });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_LINK_NEW && info.linkUrl) {
    openStudioWithParams({ source: 'url', url: info.linkUrl });
    return;
  }

  if (info.menuItemId === MENU_LINK_CURRENT && info.linkUrl) {
    void addToCurrentStudioOrOpen('url', info.linkUrl);
    return;
  }

  const pageUrl = info.pageUrl || tab?.url;
  if (!pageUrl) return;

  if (info.menuItemId === MENU_PAGE_NEW) {
    openStudioWithParams({ source: 'tab', url: pageUrl });
  } else if (info.menuItemId === MENU_PAGE_CURRENT) {
    void addToCurrentStudioOrOpen('tab', pageUrl);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'OPEN_STUDIO') {
    openStudioWithParams(message.params ?? {});
    sendResponse({ ok: true });
  }
  return false;
});
