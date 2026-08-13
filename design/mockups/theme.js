/* theme.js — shared dark/light toggle logic for all non-auth mockup pages */
(function () {
  const STORAGE_KEY = 'amd-mockup-theme';

  function getTheme() {
    return localStorage.getItem(STORAGE_KEY) || 'light';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEY, theme);
    // Update all toggle buttons on the page
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      btn.setAttribute('data-current', theme);
      const label = btn.querySelector('.toggle-label');
      if (label) label.textContent = theme === 'dark' ? 'Light' : 'Dark';
      const icon = btn.querySelector('.toggle-icon');
      if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    });
  }

  function toggle() {
    const current = getTheme();
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // Apply immediately for zero-flash (init.js already handles pre-paint;
  // this call syncs the toggle button UI once the DOM is ready)
  document.addEventListener('DOMContentLoaded', function () {
    applyTheme(getTheme());
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      btn.addEventListener('click', toggle);
    });
  });

  window.__amdTheme = { toggle, applyTheme, getTheme };
})();
