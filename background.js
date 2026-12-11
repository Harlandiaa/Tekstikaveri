// Background: talks to AnkiConnect, builds the word -> status index, stores it in chrome.storage.local.
// Chrome runs this as a service worker and loads the helpers here; Firefox runs it as a background
// page with the helpers already loaded from manifest "background.scripts".
if (typeof importScripts === 'function' && typeof FiMatch === 'undefined') {
  importScripts('lib/settings.js', 'lib/fi-match.js', 'lib/inject.js');
}

const RANK = FiMatch.RANK;

async function anki(action, params = {}, settings) {
  const s = settings || (await AkSettings.getSettings());
  const body = { action, version: 6, params };
  if (s.apiKey) body.key = s.apiKey;
  let res;
  try {
    // A plain string body is sent as text/plain, so no CORS preflight is needed.
    res = await fetch(s.ankiUrl, { method: 'POST', body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('Could not reach AnkiConnect at ' + s.ankiUrl + '. Is Anki open with the AnkiConnect add-on installed?');
  }
  if (!res.ok) throw new Error('AnkiConnect replied HTTP ' + res.status);
  const json = await res.json();
  if (json.error) throw new Error('AnkiConnect: ' + json.error);
  return json.result;
}

async function ensurePermission(s) {
  // Shows a one-time "allow this origin?" dialog inside Anki if the extension isn't trusted yet.
  const r = await anki('requestPermission', {}, s);
  if (r && r.permission === 'denied') {
    throw new Error('Anki denied access. Click Yes in Anki\'s permission dialog, or add this extension to AnkiConnect\'s webCorsOriginList.');
  }
}

function pickField(fields, wanted) {
  const names = Object.keys(fields);
  for (const w of wanted) {
    const hit = names.find((n) => n.toLowerCase() === w.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

function fieldByOrder(fields, order) {
  return Object.keys(fields).find((n) => fields[n].order === order) || null;
}

function cardStatus(card, matureDays) {
  // type: 0 new, 1 learning, 2 review, 3 relearning
  if (card.type === 0) return 'new';
  if (card.type === 2 && card.interval >= matureDays) return 'mature';
  return 'young';
}

let building = null;

async function buildIndex() {
  if (building) return building;
  building = (async () => {
    const s = await AkSettings.getSettings();
    try {
      if (!s.decks.length) throw new Error('No deck selected yet. Open the extension options and tick your deck(s).');
      await ensurePermission(s);

      const query = s.decks.map((d) => 'deck:"' + d.replace(/"/g, '\\"') + '"').join(' OR ');
      const cardIds = await anki('findCards', { query: '(' + query + ')' }, s);

      const wanted = s.wordFields.split(',').map((x) => x.trim()).filter(Boolean);
      const index = {}; // word -> { s: status, h: headword, m: meaning }

      for (let i = 0; i < cardIds.length; i += 500) {
        const cards = await anki('cardsInfo', { cards: cardIds.slice(i, i + 500) }, s);
        for (const c of cards) {
          const f = c.fields || {};
          const wordField = pickField(f, wanted) || fieldByOrder(f, 0);
          if (!wordField) continue;
          const meaningName = (s.meaningField && pickField(f, [s.meaningField])) ||
            Object.keys(f).filter((n) => n !== wordField).sort((a, b) => f[a].order - f[b].order)[0];
          const meaning = meaningName ? FiMatch.cleanFieldText(f[meaningName].value).slice(0, 140) : '';
          const status = cardStatus(c, s.matureDays);
          for (const w of FiMatch.headwordsFromField(f[wordField].value)) {
            const prev = index[w];
            // A note can have several cards (e.g. both directions): use its most advanced one.
            if (!prev || RANK[status] > RANK[prev.s]) index[w] = { s: status, h: w, m: meaning };
          }
        }
      }

      const meta = { builtAt: Date.now(), cardCount: cardIds.length, wordCount: Object.keys(index).length, error: null };
      await chrome.storage.local.set({ akIndex: index, akMeta: meta });
      return meta;
    } catch (e) {
      const old = (await chrome.storage.local.get('akMeta')).akMeta || {};
      const meta = { ...old, error: e.message, errorAt: Date.now() };
      await chrome.storage.local.set({ akMeta: meta });
      return meta;
    } finally {
      building = null;
    }
  })();
  return building;
}

async function listFieldNames(decks) {
  const s = await AkSettings.getSettings();
  if (!decks.length) return [];
  const query = decks.map((d) => 'deck:"' + d.replace(/"/g, '\\"') + '"').join(' OR ');
  const noteIds = (await anki('findNotes', { query: '(' + query + ')' }, s)).slice(0, 200);
  const notes = await anki('notesInfo', { notes: noteIds }, s);
  const names = new Set();
  notes.forEach((n) => Object.keys(n.fields || {}).forEach((k) => names.add(k)));
  return [...names];
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'refresh') return sendResponse({ ok: true, meta: await buildIndex() });
      if (msg.type === 'decks') {
        const s = await AkSettings.getSettings();
        await ensurePermission(s);
        return sendResponse({ ok: true, decks: await anki('deckNames', {}, s) });
      }
      if (msg.type === 'fields') return sendResponse({ ok: true, fields: await listFieldNames(msg.decks || []) });
      if (msg.type === 'maybeRefresh') {
        const meta = (await chrome.storage.local.get('akMeta')).akMeta;
        if (!meta || !meta.builtAt || Date.now() - meta.builtAt > 5 * 60 * 1000) buildIndex();
        return sendResponse({ ok: true });
      }
      sendResponse({ ok: false, error: 'unknown message' });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
  })();
  return true; // keep the channel open for the async reply
});

// ---------- web pages: right-click menu ----------

function createMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'tk-selection', title: 'Colour selected text with Tekstikaveri', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'tk-page', title: 'Colour this page with Tekstikaveri', contexts: ['page'] });
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id === undefined) return;
  const command = info.menuItemId === 'tk-selection' ? 'selection' : 'page';
  TkInject.runPageCommand(tab.id, command).catch((e) => console.warn('Tekstikaveri: cannot colour this page:', e.message));
});

// ---------- web pages: sites coloured automatically ----------
// The user adds a site from the popup, which asks the browser for access to that site only.
// Sites without access are skipped.

function originsFor(host) {
  return ['*://' + host + '/*', '*://*.' + host + '/*'];
}

async function syncAutoSites() {
  const s = await AkSettings.getSettings();
  const matches = [];
  for (const host of s.autoSites || []) {
    const origins = originsFor(host);
    if (await chrome.permissions.contains({ origins })) matches.push(...origins);
  }
  try { await chrome.scripting.unregisterContentScripts({ ids: ['tk-auto'] }); } catch (e) { /* none registered */ }
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{
    id: 'tk-auto',
    matches,
    js: [...TkInject.PAGE_FILES, 'page-auto.js'],
    css: ['content.css'],
    runAt: 'document_idle'
  }]);
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings) {
    const before = (changes.settings.oldValue || {}).autoSites || [];
    const after = (changes.settings.newValue || {}).autoSites || [];
    if (before.join() !== after.join()) syncAutoSites();
  }
});
chrome.permissions.onAdded.addListener(syncAutoSites);
chrome.permissions.onRemoved.addListener(syncAutoSites);
syncAutoSites(); // every time the background starts (Firefox doesn't keep registrations across restarts)

chrome.runtime.onInstalled.addListener((details) => {
  chrome.alarms.create('ak-refresh', { periodInMinutes: 15 });
  createMenus();
  if (details.reason === 'install') chrome.runtime.openOptionsPage(); // not on every update
});
chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('ak-refresh', { periodInMinutes: 15 });
  createMenus();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'ak-refresh') buildIndex(); });
