/**
 * controls.js — Real-time phone size controls for all mockup pages.
 * Reads/writes --phone-w and --phone-h on :root.
 *
 * Required include order for every mockup page (after shared.css):
 *   <script src="init.js"></script>      ← applies stored settings before paint (no flash)
 *   <script src="theme.js"></script>     ← dark/light toggle (skip for always-light pages)
 *   <script src="controls.js"></script>  ← phone size control panel
 *
 * Settings are stored in localStorage and applied by init.js on every page load,
 * so any change made on one page is the new default on all pages instantly.
 */
(function () {
  const ROOT = document.documentElement;
  const STORAGE_KEY = 'amd-phone-size';

  /* ── Defaults ─────────────────────────────────────────────────────────── */
  const DEFAULTS = { w: 390, h: 845 };
  const MIN_W = 260, MAX_W = 520;

  /* ── Aspect ratio presets ─────────────────────────────────────────────── */
  const PRESETS = [
    { label: 'iPhone 16',  w: 390, h: 845  },
    { label: 'Pixel 9a',  w: 412, h: 892  },
    { label: 'S24',        w: 360, h: 780  },
    { label: 'Mini',       w: 320, h: 693  },
  ];

  /* ── State ────────────────────────────────────────────────────────────── */
  let state = load() || { ...DEFAULTS };
  let lockAR = true;   // lock aspect ratio by default
  let aspect = state.w / state.h;

  /* ── Persist & apply ──────────────────────────────────────────────────── */
  function apply() {
    ROOT.style.setProperty('--phone-w', state.w + 'px');
    ROOT.style.setProperty('--phone-h', state.h + 'px');
    // Scale border-radius proportionally
    const r = Math.round(state.w * 0.118);
    ROOT.style.setProperty('--phone-r', r + 'px');
    // Dynamic island width scales too
    ROOT.style.setProperty('--di-w', Math.round(state.w * 0.303) + 'px');
    // Keep CSS grid columns in sync (CSS custom props in repeat() update on repaint, but force it)
    document.querySelectorAll('.mockup-grid').forEach(g => {
      g.style.gridTemplateColumns = `repeat(3, ${state.w}px)`;
    });
    save();
    syncUI();
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ w: state.w, h: state.h })); } catch(e) {}
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch(e) { return null; }
  }

  /* ── UI sync ──────────────────────────────────────────────────────────── */
  function syncUI() {
    const wIn  = document.getElementById('ctrl-w');
    const hIn  = document.getElementById('ctrl-h');
    const wNum = document.getElementById('ctrl-w-num');
    const hNum = document.getElementById('ctrl-h-num');
    const arLk = document.getElementById('ctrl-ar-lock');
    const arTx = document.getElementById('ctrl-ar-text');

    if (wIn)  wIn.value  = state.w;
    if (hIn)  hIn.value  = state.h;
    if (wNum) wNum.value = state.w;
    if (hNum) hNum.value = state.h;
    if (arLk) arLk.classList.toggle('locked', lockAR);
    if (arTx) arTx.textContent = lockAR ? '🔒' : '🔓';

    // Highlight matching preset
    document.querySelectorAll('.preset-chip').forEach(chip => {
      const pw = parseInt(chip.dataset.w), ph = parseInt(chip.dataset.h);
      chip.classList.toggle('active', pw === state.w && ph === state.h);
    });
  }

  /* ── Event wiring ─────────────────────────────────────────────────────── */
  function onWChange(val) {
    state.w = Math.max(MIN_W, Math.min(MAX_W, Math.round(val)));
    if (lockAR) state.h = Math.round(state.w / aspect);
    else aspect = state.w / state.h;
    apply();
  }
  function onHChange(val) {
    state.h = Math.max(Math.round(MIN_W / 0.48), Math.min(Math.round(MAX_W / 0.48), Math.round(val)));
    if (lockAR) state.w = Math.max(MIN_W, Math.min(MAX_W, Math.round(state.h * aspect)));
    else aspect = state.w / state.h;
    apply();
  }
  function toggleLock() {
    lockAR = !lockAR;
    aspect = state.w / state.h;
    syncUI();
  }
  function applyPreset(w, h) {
    state.w = w; state.h = h;
    aspect = w / h;
    apply();
  }
  function resetSize() {
    state = { ...DEFAULTS };
    aspect = state.w / state.h;
    apply();
  }

  /* ── Build & inject controls HTML ─────────────────────────────────────── */
  function buildControls() {
    const wrap = document.getElementById('phone-size-controls');
    if (!wrap) return;

    const presetHTML = PRESETS.map(p =>
      `<button class="preset-chip ${p.w === state.w && p.h === state.h ? 'active' : ''}"
        data-w="${p.w}" data-h="${p.h}">${p.label}</button>`
    ).join('');

    wrap.innerHTML = `
      <div class="ctrl-panel">
        <span class="ctrl-label">📐</span>

        <!-- Width -->
        <div class="ctrl-field">
          <span class="ctrl-field-label">W</span>
          <input class="ctrl-num" id="ctrl-w-num" type="number" min="${MIN_W}" max="${MAX_W}" value="${state.w}" />
          <input class="ctrl-range" id="ctrl-w" type="range" min="${MIN_W}" max="${MAX_W}" value="${state.w}" />
        </div>

        <!-- Lock -->
        <button class="ctrl-lock ${lockAR ? 'locked' : ''}" id="ctrl-ar-lock" title="Lock aspect ratio">
          <span id="ctrl-ar-text">${lockAR ? '🔒' : '🔓'}</span>
        </button>

        <!-- Height -->
        <div class="ctrl-field">
          <span class="ctrl-field-label">H</span>
          <input class="ctrl-num" id="ctrl-h-num" type="number" min="500" max="1100" value="${state.h}" />
          <input class="ctrl-range" id="ctrl-h" type="range" min="500" max="1100" value="${state.h}" />
        </div>

        <span class="ctrl-sep"></span>

        <!-- Presets -->
        <div class="ctrl-presets">${presetHTML}</div>

        <!-- Reset -->
        <button class="ctrl-reset" title="Reset to default">↺</button>
      </div>
    `;

    /* Wire events */
    const wRange = document.getElementById('ctrl-w');
    const hRange = document.getElementById('ctrl-h');
    const wNum   = document.getElementById('ctrl-w-num');
    const hNum   = document.getElementById('ctrl-h-num');
    const arLk   = document.getElementById('ctrl-ar-lock');

    wRange.addEventListener('input', e => onWChange(+e.target.value));
    hRange.addEventListener('input', e => onHChange(+e.target.value));
    wNum.addEventListener('change',  e => onWChange(+e.target.value));
    hNum.addEventListener('change',  e => onHChange(+e.target.value));
    arLk.addEventListener('click',   toggleLock);

    document.querySelectorAll('.preset-chip').forEach(chip => {
      chip.addEventListener('click', () => applyPreset(+chip.dataset.w, +chip.dataset.h));
    });

    document.querySelector('.ctrl-reset')?.addEventListener('click', resetSize);
  }

  /* ── Header Toggle ───────────────────────────────────────────────────── */
  const HEADER_KEY = 'amd-header-visible';

  function getHeaderVisible() {
    try { return localStorage.getItem(HEADER_KEY) !== 'false'; } catch(e) { return true; }
  }
  function setHeaderVisible(show) {
    try { localStorage.setItem(HEADER_KEY, String(show)); } catch(e) {}
    ROOT.classList.toggle('header-hidden', !show);
    const lbl = document.querySelector('#header-toggle .htoggle-label');
    if (lbl) lbl.textContent = show ? 'Header' : 'Header';
  }

  /* ── Page nav order (prev / next chevrons embedded in the header pill) ──── */
  const PAGES = ['index.html', 'icon-design.html', 'today.html', 'mobile-resurfacing.html', 'journal.html', 'habits.html', 'shell.html', 'auth.html', 'web-resurfacing.html'];
  function currentPage() {
    return (location.pathname.split('/').pop() || 'index.html') || 'index.html';
  }

  function buildHeaderToggle() {
    // Inject the merged pill if not already present: ‹ prev | toggle | next ›
    if (document.getElementById('header-toggle')) return;

    const idx = PAGES.indexOf(currentPage());
    const prev = idx > 0 ? PAGES[idx - 1] : null;
    const next = idx !== -1 && idx < PAGES.length - 1 ? PAGES[idx + 1] : null;
    const L = '<svg width="13" height="13" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>';
    const R = '<svg width="13" height="13" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>';

    const wrap = document.createElement('div');
    wrap.id = 'header-toggle';
    wrap.innerHTML =
      (prev ? `<a class="htoggle-nav" href="${prev}" title="Previous page: ${prev}">${L}</a>`
            : `<span class="htoggle-nav disabled">${L}</span>`) +
      `<button type="button" class="htoggle-toggle" title="Toggle header">
        <span class="htoggle-icon">
          <svg width="14" height="14" viewBox="0 0 24 24">
            <polyline points="18 15 12 9 6 15"/>
          </svg>
        </span>
        <span class="htoggle-label">Header</span>
      </button>` +
      (next ? `<a class="htoggle-nav" href="${next}" title="Next page: ${next}">${R}</a>`
            : `<span class="htoggle-nav disabled">${R}</span>`);
    document.body.appendChild(wrap);

    wrap.querySelector('.htoggle-toggle')
      .addEventListener('click', () => setHeaderVisible(ROOT.classList.contains('header-hidden')));
  }

  /* ── Init ─────────────────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    apply();
    buildControls();
    buildHeaderToggle();
  });
})();
