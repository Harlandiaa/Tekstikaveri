// Content script: recolours each subtitle word by its Anki status.
// Each supported site describes where its subtitle text lives:
//   rows    - elements whose text is one subtitle line (we replace their children with coloured spans)
//   wrap    - the subtitle area (for pause-on-hover)
//   host    - element the tooltip is placed in, so it still shows in fullscreen
//   video   - the main video element
//   active  - optional check per row (e.g. only Finnish captions on YouTube)
(function () {
  const SITES = [
    {
      key: 'areena',
      test: (h) => h === 'areena.yle.fi',
      // <section data-testid="subtitles-wrapper"> <div aria-live> <div data-testid="subtitle-row">text</div> ...
      rows: '[data-testid="subtitle-row"]',
      wrap: '[data-testid="subtitles-wrapper"]',
      host: (wrap) => (wrap && wrap.parentElement) || document.body,
      video: 'video'
    },
    {
      key: 'youtube',
      test: (h) => /(^|\.)youtube(-nocookie)?\.com$/.test(h),
      // <div class="caption-window" lang="fi"> <span class="captions-text"> <span class="caption-visual-line">
      //   <span class="ytp-caption-segment">text</span> ...
      rows: '.ytp-caption-segment',
      wrap: '.ytp-caption-window-container',
      host: () => document.getElementById('movie_player') || document.querySelector('.html5-video-player') || document.body,
      video: 'video.html5-main-video',
      // Auto-generated captions carry lang="fi" on the caption window; uploaded ones don't, so
      // fall back to the language sites/youtube-lang.js reads from the player. Unknown = colour.
      active: (row) => {
        if (!settings.youtubeFinnishOnly) return true;
        const win = row.closest('.caption-window');
        const lang = (win && win.getAttribute('lang')) || document.documentElement.dataset.tkCaptionLang;
        return !lang || /^fi\b/i.test(lang);
      }
    }
  ];
  const SITE = SITES.find((s) => s.test(location.hostname));
  if (!SITE) return;
  const ROW_SEL = SITE.rows;
  const WRAP_SEL = SITE.wrap;
  const siteOn = () => settings.enabled && settings.sites[SITE.key] !== false;
  let settings = AkSettings.DEFAULTS;
  let matcher = FiMatch.buildMatcher({});
  let pausedByUs = null;
  const ownNodes = new WeakSet();

  // ---------- data ----------

  async function loadAll() {
    settings = await AkSettings.getSettings();
    const { akIndex } = await chrome.storage.local.get('akIndex');
    matcher = FiMatch.buildMatcher(akIndex || {}, { inflections: settings.matchInflections });
    applyColors();
    reprocessAll();
  }

  function applyColors() {
    const st = document.documentElement.style;
    for (const [k, v] of Object.entries(settings.colors)) st.setProperty('--ak-' + k, v);
    document.documentElement.classList.toggle('ak-off', !siteOn());
  }

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings || changes.akIndex) loadAll();
  });

  // ---------- colouring ----------

  function renderRow(row) {
    const text = row.textContent;
    if (!text) return;
    // Already coloured, and the player hasn't replaced our nodes since.
    if (row.dataset.akText === text && ownNodes.has(row.firstChild)) return;
    if (!siteOn() || (SITE.active && !SITE.active(row))) { row.dataset.akText = text; return; }

    const frag = TkRender.buildFragment(text, matcher, settings);
    row.dataset.akText = text;
    ownNodes.add(frag.firstChild);
    row.replaceChildren(frag);
  }

  function reprocessAll() {
    document.querySelectorAll(ROW_SEL).forEach((row) => {
      if (!siteOn()) {
        // Restore plain text when switched off
        if (row.querySelector('.ak-w')) row.textContent = row.textContent;
        delete row.dataset.akText;
        return;
      }
      delete row.dataset.akText;
      renderRow(row);
    });
  }

  // Runs before the browser paints, so the uncoloured text never flashes on screen.
  const observer = new MutationObserver((mutations) => {
    const rows = new Set();
    for (const m of mutations) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el) continue;
      const row = el.closest(ROW_SEL);
      if (row) { rows.add(row); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches(ROW_SEL)) rows.add(n);
        else n.querySelectorAll && n.querySelectorAll(ROW_SEL).forEach((r) => rows.add(r));
      }
    }
    if (siteOn()) rows.forEach(renderRow);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // ---------- tooltip + pause on hover ----------

  // Tooltip: subtitle words sit inside the player, so the tooltip goes there too (fullscreen).
  TkRender.installTooltip({
    getSettings: () => settings,
    resolveHost: (span) => {
      if (span.classList.contains('ak-page')) return null; // a web-page word, not a subtitle
      const wrap = span.closest(WRAP_SEL);
      return wrap ? SITE.host(wrap) : null;
    }
  });

  document.addEventListener('mouseover', (e) => {
    if (!settings.pauseOnHover || !siteOn()) return;
    const wrap = e.target.closest && e.target.closest(WRAP_SEL);
    if (!wrap || !wrap.textContent.trim()) return;
    const video = document.querySelector(SITE.video) || document.querySelector('video');
    if (video && !video.paused) { video.pause(); pausedByUs = video; }
  });

  document.addEventListener('mouseout', (e) => {
    const wrap = e.target.closest && e.target.closest(WRAP_SEL);
    if (!wrap || wrap.contains(e.relatedTarget)) return;
    if (pausedByUs) { pausedByUs.play(); pausedByUs = null; }
  });

  // ---------- start ----------

  loadAll();
  chrome.runtime.sendMessage({ type: 'maybeRefresh' }).catch(() => {});
})();
