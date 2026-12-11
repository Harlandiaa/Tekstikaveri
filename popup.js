const $ = (id) => document.getElementById(id);
const LABELS = { unknown: 'Not in deck', new: 'New', young: 'Young', mature: 'Mature' };

function ago(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return min + ' min ago';
  return Math.round(min / 60) + ' h ago';
}

async function render() {
  const s = await AkSettings.getSettings();
  const { akMeta } = await chrome.storage.local.get('akMeta');
  $('enabled').checked = s.enabled;
  $('info').textContent = akMeta && akMeta.builtAt
    ? akMeta.wordCount + ' words from ' + s.decks.join(', ') + ' · synced ' + ago(akMeta.builtAt)
    : 'Not synced yet.';
  $('error').textContent = akMeta && akMeta.error && (!akMeta.builtAt || akMeta.errorAt > akMeta.builtAt) ? akMeta.error : '';
  const hasAccess = await chrome.permissions.contains({ origins: chrome.runtime.getManifest().host_permissions });
  if (!hasAccess) $('error').textContent = 'No access to the video sites / Anki yet. Open Settings and click "Allow access".';
  $('legend').replaceChildren(...Object.entries(LABELS).map(([k, label]) => {
    const el = document.createElement('span');
    el.className = 'chip';
    const dot = document.createElement('i');
    dot.style.background = s.colors[k];
    el.append(dot, label);
    return el;
  }));
}

$('enabled').addEventListener('change', async () => {
  await AkSettings.saveSettings({ enabled: $('enabled').checked });
});
$('opts').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('sync').addEventListener('click', async () => {
  $('sync').disabled = true;
  $('sync').textContent = 'Syncing…';
  await chrome.runtime.sendMessage({ type: 'refresh' });
  $('sync').disabled = false;
  $('sync').textContent = 'Sync from Anki';
  render();
});

render();

// ---------- this page ----------

let tab = null;
let host = '';

function siteHost(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return '';
    return u.hostname.replace(/^www\./, '');
  } catch (e) { return ''; }
}

function showPageState(st) {
  const btn = $('colourPage');
  if (st && st.active) {
    btn.textContent = 'Remove colours';
    btn.dataset.action = 'remove';
    const s = st.stats;
    $('pageStats').replaceChildren();
    if (s && s.total) {
      const big = document.createElement('div');
      big.className = 'big';
      big.textContent = s.knownPct + '% known';
      const small = document.createElement('div');
      small.className = 'muted';
      small.textContent = s.inDeckPct + '% in your deck · ' + s.total.toLocaleString() + ' words coloured';
      $('pageStats').append(big, small);
    } else {
      $('pageStats').textContent = 'No Finnish words found to colour.';
    }
  } else {
    btn.textContent = 'Colour this page';
    btn.dataset.action = 'page';
    $('pageStats').textContent = '';
  }
}

async function initPage() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = tab ? siteHost(tab.url) : '';
  if (!tab || !host) {
    $('colourPage').disabled = true;
    $('autoRow').hidden = true;
    $('pageNote').textContent = 'This page can’t be coloured (browser pages and the add-on store are off-limits to extensions).';
    return;
  }
  $('autoLabel').textContent = 'Always colour ' + host;
  const s = await AkSettings.getSettings();
  const origins = ['*://' + host + '/*', '*://*.' + host + '/*'];
  $('autoSite').checked = (s.autoSites || []).includes(host) && (await chrome.permissions.contains({ origins }));
  try {
    showPageState(await TkInject.runPageCommand(tab.id, 'state'));
  } catch (e) {
    $('colourPage').disabled = true;
    $('autoRow').hidden = true;
    $('pageNote').textContent = 'This page can’t be coloured (' + e.message + ').';
  }
}

$('colourPage').addEventListener('click', async () => {
  const btn = $('colourPage');
  const action = btn.dataset.action || 'page';
  btn.disabled = true;
  btn.textContent = action === 'remove' ? 'Removing…' : 'Colouring…';
  try {
    showPageState(await TkInject.runPageCommand(tab.id, action));
  } catch (e) {
    $('pageNote').textContent = 'Couldn’t colour this page: ' + e.message;
  }
  btn.disabled = false;
});

async function setAutoSite(on) {
  const s = await AkSettings.getSettings();
  const list = new Set(s.autoSites || []);
  on ? list.add(host) : list.delete(host);
  await AkSettings.saveSettings({ autoSites: [...list] });
}

$('autoSite').addEventListener('change', () => {
  const on = $('autoSite').checked;
  if (!on) { setAutoSite(false); $('pageNote').textContent = ''; return; }
  const origins = ['*://' + host + '/*', '*://*.' + host + '/*'];
  // The permission request must start straight away in the click, before anything is awaited.
  // Firefox may close this popup while asking, so the site is saved too; the background only
  // colours sites the browser has actually given access to.
  const ask = chrome.permissions.request({ origins });
  const saved = setAutoSite(true);
  Promise.all([ask, saved]).then(([granted]) => {
    if (!granted) { $('autoSite').checked = false; setAutoSite(false); return; }
    $('pageNote').textContent = 'Pages on ' + host + ' will be coloured when they load.';
  }).catch(() => { $('autoSite').checked = false; setAutoSite(false); });
});

initPage();
