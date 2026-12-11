// Shared defaults + helpers. Loaded by the service worker, content script, popup and options page.
(function (root) {
  const DEFAULTS = {
    enabled: true,
    sites: { areena: true, youtube: true }, // per-site on/off
    youtubeFinnishOnly: true,
    pageColors: {            // web pages: highlight colours (pages are light, so text colour isn't used)
      unknown: '#9aa0a6',
      new: '#60a5fa',
      young: '#ffd166',
      mature: '#6ee7a8'
    },
    pageHideMature: true,    // web pages: don't highlight mature words, to keep pages readable
    autoSites: [],           // hostnames to colour automatically, e.g. "yle.fi" // on YouTube, only colour captions whose language is Finnish
    ankiUrl: 'http://127.0.0.1:8765',
    apiKey: '',
    decks: [],               // deck names to read; sub-decks are included automatically
    wordFields: 'Finnish, Suomi, Word, Sana, Front', // first one a note has is used; else its first field
    meaningField: '',        // shown in the hover tooltip; blank = the note's second field
    matureDays: 21,          // interval (days) at which a review card counts as mature
    colors: {
      unknown: '#9aa0a6',    // not in your deck
      new: '#ffffff',        // in deck, never studied
      young: '#ffd166',      // learning / young
      mature: '#6ee7a8'      // mature
    },
    skipNames: true,         // leave capitalised mid-sentence words (names) uncoloured
    matchInflections: true,  // try to match inflected Finnish forms to base forms
    showTooltip: true,
    pauseOnHover: false
  };

  async function getSettings() {
    const stored = await chrome.storage.sync.get('settings');
    const s = stored.settings || {};
    return { ...DEFAULTS, ...s, colors: { ...DEFAULTS.colors, ...(s.colors || {}) }, sites: { ...DEFAULTS.sites, ...(s.sites || {}) },
      pageColors: { ...DEFAULTS.pageColors, ...(s.pageColors || {}) } };
  }

  async function saveSettings(patch) {
    const cur = await getSettings();
    const next = { ...cur, ...patch, colors: { ...cur.colors, ...(patch.colors || {}) }, sites: { ...cur.sites, ...(patch.sites || {}) },
      pageColors: { ...cur.pageColors, ...(patch.pageColors || {}) } };
    await chrome.storage.sync.set({ settings: next });
    return next;
  }

  root.AkSettings = { DEFAULTS, getSettings, saveSettings };
})(typeof globalThis !== 'undefined' ? globalThis : this);
