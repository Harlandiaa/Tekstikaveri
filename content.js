// Content script for areena.yle.fi: recolours each subtitle word by its Anki status.
// Areena renders subtitles as DOM rows:
//   <section data-testid="subtitles-wrapper"> <div aria-live> <div data-testid="subtitle-row">text</div> ...
(function () {
  const ROW_SEL = '[data-testid="subtitle-row"]';
  const WRAP_SEL = '[data-testid="subtitles-wrapper"]';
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
    document.documentElement.classList.toggle('ak-off', !settings.enabled);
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
    if (!settings.enabled) { row.dataset.akText = text; return; }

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
      if (!settings.enabled) {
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
    if (settings.enabled) rows.forEach(renderRow);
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
    if (!span || !settings.showTooltip || !settings.enabled) return;
    const wrap = span.closest(WRAP_SEL);
    const host = (wrap && wrap.parentElement) || document.body;
    const tip = getTooltip(host);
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
    const r = span.getBoundingClientRect();
    tip.style.left = Math.round(r.left + r.width / 2) + 'px';
    tip.style.top = Math.round(r.top - 8) + 'px';
    tip.classList.add('ak-show');
  });

  document.addEventListener('mouseout', (e) => {
    const span = e.target.closest && e.target.closest('.ak-w');
    if (span && tooltip && !span.contains(e.relatedTarget)) tooltip.classList.remove('ak-show');
  });

  document.addEventListener('mouseover', (e) => {
    if (!settings.pauseOnHover || !settings.enabled) return;
    const wrap = e.target.closest && e.target.closest(WRAP_SEL);
    if (!wrap || !wrap.textContent.trim()) return;
    const video = document.querySelector('video');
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
