(function () {
  var STORAGE_KEY = 'pdf-private-studio-theme';
  var root = document.documentElement;

  function getSavedTheme() {
    try {
      var val = localStorage.getItem(STORAGE_KEY);
      if (val === 'light' || val === 'dark' || val === 'system') return val;
    } catch (_) {}
    return 'system';
  }

  function applyTheme(pref) {
    if (pref === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', pref);
    }
  }

  function nextTheme(current) {
    if (current === 'system') return 'light';
    if (current === 'light') return 'dark';
    return 'system';
  }

  var ICONS = {
    system:
      '<svg class="icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 21h8M12 17v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    light:
      '<svg class="icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    dark:
      '<svg class="icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  var LABELS = {
    system: 'System',
    light: 'Light',
    dark: 'Dark'
  };

  var current = getSavedTheme();
  applyTheme(current);

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('themeToggleBtn');
    if (!btn) return;

    function sync(pref) {
      btn.innerHTML = ICONS[pref] + '<span>' + LABELS[pref] + '</span>';
      btn.title = 'Theme: ' + LABELS[pref] + ' (click to switch)';
      applyTheme(pref);
    }

    sync(current);

    btn.addEventListener('click', function () {
      current = nextTheme(current);
      sync(current);
      try {
        localStorage.setItem(STORAGE_KEY, current);
      } catch (_) {}
    });
  });
})();
