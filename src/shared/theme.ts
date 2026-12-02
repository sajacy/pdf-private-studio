export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'themePreference';

export function applyTheme(pref: ThemePreference, root: HTMLElement = document.documentElement): void {
  if (pref === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', pref);
  }
}

export function nextTheme(current: ThemePreference): ThemePreference {
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}

export function formatThemeButton(pref: ThemePreference): { text: string; title: string } {
  switch (pref) {
    case 'light':
      return { text: '☀️ Light', title: 'Theme: Light (click to switch to Dark)' };
    case 'dark':
      return { text: '🌙 Dark', title: 'Theme: Dark (click to follow System)' };
    default:
      return { text: '🖥️ System', title: 'Theme: System default (click to switch to Light)' };
  }
}

export async function getThemePreference(): Promise<ThemePreference> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const val = result[STORAGE_KEY];
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
  }
  return 'system';
}

export async function setThemePreference(pref: ThemePreference): Promise<void> {
  applyTheme(pref);
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: pref });
  }
}

export async function initThemeToggle(button: HTMLButtonElement): Promise<void> {
  let current = await getThemePreference();
  const syncButton = (pref: ThemePreference) => {
    const { text, title } = formatThemeButton(pref);
    button.textContent = text;
    button.title = title;
    applyTheme(pref);
  };

  syncButton(current);

  button.addEventListener('click', async () => {
    current = nextTheme(current);
    syncButton(current);
    await setThemePreference(current);
  });

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes[STORAGE_KEY]) {
        const next = changes[STORAGE_KEY].newValue as ThemePreference;
        if (next === 'system' || next === 'light' || next === 'dark') {
          current = next;
          syncButton(current);
        }
      }
    });
  }
}
