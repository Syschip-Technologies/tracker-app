/**
 * init.js — Runs synchronously in <head> before first paint.
 * Reads localStorage and immediately applies:
 *   1. Theme (data-theme attribute)
 *   2. Phone size (--phone-w/h/r CSS vars)
 *   3. Header visibility (html.header-hidden class)
 *
 * Must be loaded as a plain <script> (no defer/async) right after shared.css.
 */
(function () {
  var root = document.documentElement;

  /* ── 1. Theme ────────────────────────────────────────────────────────────
     Only applied on pages that support theming (non-auth).
     Auth pages hardcode data-theme="light" in HTML and don't call this. */
  try {
    var theme = localStorage.getItem('amd-mockup-theme') || 'light';
    root.setAttribute('data-theme', theme);
  } catch (e) {}

  /* ── 2. Phone size ───────────────────────────────────────────────────────
     Apply stored --phone-w / --phone-h / --phone-r before CSS paints. */
  try {
    var saved = JSON.parse(localStorage.getItem('amd-phone-size') || 'null');
    if (saved && saved.w && saved.h) {
      root.style.setProperty('--phone-w', saved.w + 'px');
      root.style.setProperty('--phone-h', saved.h + 'px');
      root.style.setProperty('--phone-r', Math.round(saved.w * 0.118) + 'px');
      root.style.setProperty('--di-w',    Math.round(saved.w * 0.303) + 'px');
    }
  } catch (e) {}

  /* ── 3. Header visibility ────────────────────────────────────────────────
     Apply before paint so the header never flashes open then collapses. */
  try {
    if (localStorage.getItem('amd-header-visible') === 'false') {
      root.classList.add('header-hidden');
    }
  } catch (e) {}
})();

