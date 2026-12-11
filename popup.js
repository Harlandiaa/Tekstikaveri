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
