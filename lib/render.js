// Shared by the subtitle script (content.js) and the web page script (page.js):
// turns a piece of text into coloured word spans, and shows the hover tooltip.
(function (root) {
  if (root.TkRender) return; // already loaded in this page

  const STATUS_LABEL = { unknown: 'Not in deck', new: 'New', young: 'Young / learning', mature: 'Mature' };

  function isSentenceStart(parts, i) {
    for (let k = i - 1; k >= 0; k--) {
      const p = parts[k];
      if (p.word) return false;
      if (/[.!?…:]/.test(p.text)) return true;
    }
    return true; // first word of the text
  }

  // Sets a word span's class and tooltip data from a match result (or null = not in deck).
  function decorate(span, hit, isName, extraClass) {
    const cls = extraClass ? ' ' + extraClass : '';
    for (const k of ['akStatus', 'akHead', 'akMeaning', 'akHow', 'akForm']) delete span.dataset[k];
    if (isName && !hit) {
      span.className = 'ak-w ak-name' + cls;
      span.dataset.akName = '1';
      return null;
    }
    const status = hit ? hit.entry.s : 'unknown';
    span.className = 'ak-w ak-' + status + cls;
    span.dataset.akStatus = status;
    if (hit) {
      span.dataset.akHead = hit.entry.h;
      if (hit.entry.m) span.dataset.akMeaning = hit.entry.m;
      span.dataset.akHow = hit.how;
      if (hit.form) span.dataset.akForm = hit.form;
    }
    return status;
  }

  // Returns a DocumentFragment of text nodes and word spans.
  // opts: extraClass (added to every word span), cache (Map word -> match), counts (status -> n)
  function buildFragment(text, matcher, settings, opts = {}) {
    const parts = root.FiMatch.tokenize(text);
    const frag = document.createDocumentFragment();
    parts.forEach((p, i) => {
      if (!p.word) { frag.appendChild(document.createTextNode(p.text)); return; }
      const span = document.createElement('span');
      span.textContent = p.text;
      const isName = settings.skipNames && /^\p{Lu}/u.test(p.text) && !isSentenceStart(parts, i);
      let hit;
      if (opts.cache && opts.cache.has(p.text)) hit = opts.cache.get(p.text);
      else {
        hit = matcher.match(p.text);
        if (opts.cache) opts.cache.set(p.text, hit);
      }
      const status = decorate(span, hit, isName, opts.extraClass);
      if (status && opts.counts) opts.counts[status] = (opts.counts[status] || 0) + 1;
      frag.appendChild(span);
    });
    return frag;
  }

  // ---------- tooltip (installed once per page) ----------

  const hostResolvers = []; // functions span -> element (or null); first answer wins
  let tooltip = null;
  let getSettings = () => ({ showTooltip: true });

  function tooltipHost(span) {
    for (const f of hostResolvers) {
      const h = f(span);
      if (h) return h;
    }
    return document.body;
  }

  function show(span) {
    const host = tooltipHost(span);
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'ak-tooltip';
    }
    // Keep it inside the player so it still shows in fullscreen.
    if (tooltip.parentElement !== host) host.appendChild(tooltip);
    const tip = tooltip;
    const status = span.dataset.akStatus;
    tip.replaceChildren();
    const head = document.createElement('div');
    head.className = 'ak-tip-head';
    head.textContent = span.dataset.akHead || span.textContent.toLocaleLowerCase('fi');
    tip.append(head);
    if (span.dataset.akForm) {
      const form = document.createElement('div');
      form.className = 'ak-tip-form';
      form.textContent = span.dataset.akForm;
      tip.append(form);
    }
    const meta = document.createElement('div');
    meta.className = 'ak-tip-status ak-' + (status || 'name');
    meta.textContent = status ? STATUS_LABEL[status] + (span.dataset.akHow === 'compound' ? ' · compound word' : '') : 'Name (not coloured)';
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
  }

  let installed = false;
  function installTooltip(opts = {}) {
    if (opts.getSettings) getSettings = opts.getSettings;
    if (opts.resolveHost) hostResolvers.push(opts.resolveHost);
    if (installed) return;
    installed = true;
    document.addEventListener('mouseover', (e) => {
      const span = e.target.closest && e.target.closest('.ak-w');
      if (!span || !getSettings().showTooltip) return;
      if (document.documentElement.classList.contains('ak-off') && !span.classList.contains('ak-page')) return;
      show(span);
    });
    document.addEventListener('mouseout', (e) => {
      const span = e.target.closest && e.target.closest('.ak-w');
      if (span && tooltip && !span.contains(e.relatedTarget)) tooltip.classList.remove('ak-show');
    });
  }

  function hideTooltip() {
    if (tooltip) tooltip.classList.remove('ak-show');
  }

  root.TkRender = { STATUS_LABEL, isSentenceStart, decorate, buildFragment, installTooltip, hideTooltip };
})(typeof globalThis !== 'undefined' ? globalThis : this);
