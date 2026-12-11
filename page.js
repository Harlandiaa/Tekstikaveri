// Colours the words of an ordinary web page (or just the selected text) by Anki status.
// Injected on demand from the toolbar popup or the right-click menu, or automatically on
// sites in the "always colour" list. Exposes globalThis.TkPage:
//   colour('page' | 'selection') -> stats      remove()      state() -> {active, mode, stats}
//
// Web pages usually have light backgrounds, so words get a soft highlight (page colours in
// the settings) instead of the subtitle text colours, and the page's own text colour stays.
(function (root) {
  if (root.TkPage) return;

  // Never touch text inside these (forms, code, links, buttons, page chrome, our own tooltip).
  const SKIP = 'script,style,noscript,template,textarea,input,select,option,button,code,pre,kbd,samp,' +
    'svg,math,iframe,a,nav,footer,aside,form,label,[contenteditable=""],[contenteditable="true"],' +
    '[aria-hidden="true"],.ak-w,.ak-tooltip';
  const CHUNK = 250; // text nodes per slice, so long pages don't freeze

  let settings = AkSettings.DEFAULTS;
  let matcher = null;
  let cache = new Map();
  let mode = null;            // null (off), 'page' or 'selection'
  let roots = [];             // elements being coloured
  let observer = null;
  let counts = { unknown: 0, new: 0, young: 0, mature: 0 };

  async function load() {
    settings = await AkSettings.getSettings();
    const { akIndex } = await chrome.storage.local.get('akIndex');
    matcher = FiMatch.buildMatcher(akIndex || {}, { inflections: settings.matchInflections });
    cache = new Map();
    applyColors();
  }

  function applyColors() {
    const de = document.documentElement;
    for (const [k, v] of Object.entries(settings.pageColors)) de.style.setProperty('--tkp-' + k, v);
    de.classList.toggle('tk-hide-mature', !!settings.pageHideMature);
  }

  // ---------- choosing what to colour ----------

  // The main article if the page marks one, otherwise the whole body.
  function pageRoots() {
    const found = [...document.querySelectorAll('main, [role="main"], article')]
      .filter((el) => !el.parentElement.closest('main, [role="main"], article'));
    return found.length ? found : [document.body];
  }

  function skipped(el, rootEl) {
    if (!el || el.closest(SKIP)) return true;
    // The site header is page chrome, but a header inside the article holds its title.
    const header = el.closest('header');
    return !!header && rootEl === document.body;
  }

  function collectTextNodes(rootEl, filter) {
    const out = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (!/\p{L}/u.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (skipped(n.parentElement, rootEl)) return NodeFilter.FILTER_REJECT;
        if (filter && !filter(n)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (walker.nextNode()) out.push(walker.currentNode);
    return out;
  }

  // ---------- colouring ----------

  function colourNode(node) {
    if (!node.parentNode) return;
    const frag = TkRender.buildFragment(node.nodeValue, matcher, settings, { extraClass: 'ak-page', cache, counts });
    node.parentNode.replaceChild(frag, node);
  }

  function colourNodes(nodes) {
    return new Promise((resolve) => {
      let i = 0;
      const step = () => {
        pauseObserver();
        const end = Math.min(i + CHUNK, nodes.length);
        for (; i < end; i++) colourNode(nodes[i]);
        resumeObserver();
        if (i < nodes.length) setTimeout(step, 0);
        else resolve();
      };
      step();
    });
  }

  // Colour text added later (infinite scroll, "load more", live updates).
  function pauseObserver() { if (observer) observer.disconnect(); }
  function resumeObserver() {
    if (!observer || mode !== 'page') return;
    for (const r of roots) observer.observe(r, { childList: true, subtree: true });
  }
  let pending = new Set();
  let timer = null;
  function onMutations(records) {
    for (const rec of records) for (const n of rec.addedNodes) {
      if (n.nodeType === 1 && !n.classList.contains('ak-w')) pending.add(n);
      else if (n.nodeType === 3) pending.add(n);
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      const nodes = [];
      for (const n of pending) {
        if (!n.isConnected) continue;
        const rootEl = roots.find((r) => r.contains(n)) || document.body;
        if (n.nodeType === 3) {
          if (/\p{L}/u.test(n.nodeValue) && !skipped(n.parentElement, rootEl)) nodes.push(n);
        } else if (!skipped(n, rootEl)) nodes.push(...collectTextNodes(n));
      }
      pending = new Set();
      colourNodes(nodes);
    }, 300);
  }

  async function colour(newMode) {
    if (!matcher) await load();
    if (newMode === 'selection') {
      const sel = window.getSelection();
      const ranges = [];
      for (let i = 0; sel && i < sel.rangeCount; i++) if (!sel.getRangeAt(i).collapsed) ranges.push(sel.getRangeAt(i));
      if (!ranges.length) return state();
      const nodes = [];
      for (const range of ranges) {
        let base = range.commonAncestorContainer;
        if (base.nodeType === 3) base = base.parentElement;
        if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
          const n = range.startContainer;
          if (!skipped(n.parentElement, document.documentElement)) nodes.push(n);
        } else {
          nodes.push(...collectTextNodes(base, (n) => range.intersectsNode(n)));
        }
      }
      if (mode !== 'page') mode = 'selection';
      sel.removeAllRanges();
      await colourNodes(nodes);
      return state();
    }
    // Whole page
    mode = 'page';
    roots = pageRoots();
    if (!observer) observer = new MutationObserver(onMutations);
    const nodes = [];
    for (const r of roots) nodes.push(...collectTextNodes(r));
    await colourNodes(nodes);
    resumeObserver();
    return state();
  }

  function remove() {
    pauseObserver();
    observer = null;
    clearTimeout(timer);
    TkRender.hideTooltip();
    const parents = new Set();
    document.querySelectorAll('.ak-w.ak-page').forEach((span) => {
      parents.add(span.parentNode);
      span.replaceWith(document.createTextNode(span.textContent));
    });
    parents.forEach((p) => p && p.normalize());
    mode = null;
    roots = [];
    counts = { unknown: 0, new: 0, young: 0, mature: 0 };
    return state();
  }

  // Recount from the spans on the page (they may have been removed by the site since).
  function recount() {
    counts = { unknown: 0, new: 0, young: 0, mature: 0 };
    document.querySelectorAll('.ak-w.ak-page[data-ak-status]').forEach((s) => { counts[s.dataset.akStatus]++; });
  }

  function state() {
    recount();
    const total = counts.unknown + counts.new + counts.young + counts.mature;
    const pct = (n) => (total ? Math.round((100 * n) / total) : 0);
    return {
      active: !!mode,
      mode,
      stats: { total, ...counts, knownPct: pct(counts.young + counts.mature), inDeckPct: pct(counts.new + counts.young + counts.mature) }
    };
  }

  // When the deck syncs or settings change, update the colours of words already on the page.
  chrome.storage.onChanged.addListener(async (changes) => {
    if (!changes.settings && !changes.akIndex) return;
    await load();
    if (!mode) return;
    document.querySelectorAll('.ak-w.ak-page').forEach((span) => {
      const hit = matcher.match(span.textContent);
      TkRender.decorate(span, hit, span.dataset.akName === '1', 'ak-page');
    });
  });

  TkRender.installTooltip({ getSettings: () => settings });

  root.TkPage = { colour, remove, state };
})(typeof globalThis !== 'undefined' ? globalThis : this);
