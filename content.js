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
  const STATUS_LABEL = { unknown: 'Not in deck', new: 'New', young: 'Young / learning', mature: 'Mature' };

  let settings = AkSettings.DEFAULTS;
  let matcher = FiMatch.buildMatcher({});
  let tooltip = null;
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

  function isSentenceStart(parts, i) {
    for (let k = i - 1; k >= 0; k--) {
      const p = parts[k];
      if (p.word) return false;
      if (/[.!?…:]/.test(p.text)) return true;
    }
    return true; // first word in the row
  }

  function renderRow(row) {
    const text = row.textContent;
    if (!text) return;
    // Already coloured, and the player hasn't replaced our nodes since.
    if (row.dataset.akText === text && ownNodes.has(row.firstChild)) return;
    if (!siteOn() || (SITE.active && !SITE.active(row))) { row.dataset.akText = text; return; }

    const parts = FiMatch.tokenize(text);
    const frag = document.createDocumentFragment();
    parts.forEach((p, i) => {
      if (!p.word) { frag.appendChild(document.createTextNode(p.text)); return; }
      const span = document.createElement('span');
      span.textContent = p.text;
      const isName = settings.skipNames && /^\p{Lu}/u.test(p.text) && !isSentenceStart(parts, i);
      const hit = matcher.match(p.text);
      if (isName && !hit) {
        span.className = 'ak-w ak-name';
      } else {
        const status = hit ? hit.entry.s : 'unknown';
        span.className = 'ak-w ak-' + status;
        span.dataset.akStatus = status;
        if (hit) {
          span.dataset.akHead = hit.entry.h;
          if (hit.entry.m) span.dataset.akMeaning = hit.entry.m;
          span.dataset.akHow = hit.how;
          if (hit.form) span.dataset.akForm = hit.form;
        }
      }
      frag.appendChild(span);
    });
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

  function getTooltip(host) {
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'ak-tooltip';
    }
    // Keep it inside the player so it still shows in fullscreen.
    if (tooltip.parentElement !== host) host.appendChild(tooltip);
    return tooltip;
  }

  document.addEventListener('mouseover', (e) => {
    const span = e.target.closest && e.target.closest('.ak-w');
    if (!span || !settings.showTooltip || !siteOn()) return;
    const tip = getTooltip(SITE.host(span.closest(WRAP_SEL)));
    const status = span.dataset.akStatus;
    tip.replaceChildren();
    const head = document.createElement('div');
    head.className = 'ak-tip-head';
    head.textContent = span.dataset.akHead || span.textContent.toLocaleLowerCase('fi');
    const meta = document.createElement('div');
    meta.className = 'ak-tip-status ak-' + (status || 'name');
    meta.textContent = status ? STATUS_LABEL[status] + (span.dataset.akHow === 'compound' ? ' · compound word' : '') : 'Name (not coloured)';
    tip.append(head);
    if (span.dataset.akForm) {
      const form = document.createElement('div');
      form.className = 'ak-tip-form';
      form.textContent = span.dataset.akForm;
      tip.append(form);
    }
    tip.append(meta);
    if (span.dataset.akMeaning) {
      const m = document.createElement('div');
      m.className = 'ak-tip-meaning';
      m.textContent = span.dataset.akMeaning;
      tip.append(m);
    }
    // Centre above the word. The tooltip is position:fixed, but a player element with a
    // transform makes "fixed" relative to the player, so measure where it landed and correct.
    const r = span.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top - 8;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.classList.add('ak-show');
    const t = tip.getBoundingClientRect();
    const dx = x - (t.left + t.width / 2), dy = y - t.bottom;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      tip.style.left = x + dx + 'px';
      tip.style.top = y + dy + 'px';
    }
  });

  document.addEventListener('mouseout', (e) => {
    const span = e.target.closest && e.target.closest('.ak-w');
    if (span && tooltip && !span.contains(e.relatedTarget)) tooltip.classList.remove('ak-show');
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
