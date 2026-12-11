const $ = (id) => document.getElementById(id);
const STATUSES = ['unknown', 'new', 'young', 'mature'];
let selectedDecks = [];

function send(msg) {
  return chrome.runtime.sendMessage(msg);
}

function setStatus(el, text, kind) {
  el.textContent = text;
  el.className = 'status ' + (kind || '');
}

function updatePagePreview() {
  const p = $('pagePreview');
  for (const s of STATUSES) p.style.setProperty('--tkp-' + s, $('pc-' + s).value);
  p.classList.toggle('hide-mature', $('pageHideMature').checked);
}

async function renderAutoSites() {
  const s = await AkSettings.getSettings();
  const ul = $('autoSites');
  ul.replaceChildren();
  if (!s.autoSites.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'None yet.';
    ul.append(li);
    return;
  }
  for (const host of s.autoSites) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.textContent = 'Remove';
    btn.addEventListener('click', async () => {
      const cur = await AkSettings.getSettings();
      await AkSettings.saveSettings({ autoSites: cur.autoSites.filter((x) => x !== host) });
      // Give the site access back too; nothing else needs it.
      chrome.permissions.remove({ origins: ['*://' + host + '/*', '*://*.' + host + '/*'] }).catch(() => {});
      renderAutoSites();
    });
    li.append(host + ' ', btn);
    ul.append(li);
  }
}

function updatePreview() {
  const p = $('preview');
  for (const s of STATUSES) p.style.setProperty('--ak-' + s, $('c-' + s).value);
}

function renderDecks(all) {
  const box = $('decks');
  box.replaceChildren();
  // Only show top-level choices plus sub-decks; ticking a parent covers its children.
  for (const name of all.sort()) {
    const label = document.createElement('label');
    label.className = 'inline';
    label.style.paddingLeft = (name.split('::').length - 1) * 18 + 'px';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = name;
    cb.checked = selectedDecks.includes(name);
    cb.addEventListener('change', () => {
      selectedDecks = [...box.querySelectorAll('input:checked')].map((x) => x.value);
      loadFields();
    });
    label.append(cb, ' ' + name.split('::').pop());
    box.append(label);
  }
}

async function loadFields() {
  if (!selectedDecks.length) return;
  const r = await send({ type: 'fields', decks: selectedDecks });
  if (!r.ok) return;
  const dl = $('fieldNames');
  dl.replaceChildren(...r.fields.map((f) => Object.assign(document.createElement('option'), { value: f })));
  $('fieldHint').textContent = r.fields.length ? 'Fields found in these decks: ' + r.fields.join(', ') : '';
}

async function loadDecks() {
  // Save the connection details first so the background uses them.
  await AkSettings.saveSettings({ ankiUrl: $('ankiUrl').value.trim(), apiKey: $('apiKey').value });
  setStatus($('connStatus'), 'Connecting… (check Anki for a permission prompt)');
  const r = await send({ type: 'decks' });
  if (!r.ok) return setStatus($('connStatus'), r.error, 'err');
  setStatus($('connStatus'), 'Connected. ' + r.decks.length + ' decks found.', 'ok');
  renderDecks(r.decks);
  loadFields();
}

async function init() {
  const s = await AkSettings.getSettings();
  selectedDecks = s.decks;
  $('ankiUrl').value = s.ankiUrl;
  $('apiKey').value = s.apiKey;
  $('wordFields').value = s.wordFields;
  $('meaningField').value = s.meaningField;
  $('matureDays').value = s.matureDays;
  for (const st of STATUSES) $('c-' + st).value = s.colors[st];
  for (const st of STATUSES) $('pc-' + st).value = s.pageColors[st];
  $('pageHideMature').checked = s.pageHideMature;
  updatePagePreview();
  renderAutoSites();
  $('sameKnown').checked = s.colors.young.toLowerCase() === s.colors.mature.toLowerCase();
  for (const k of ['matchInflections', 'skipNames', 'showTooltip', 'pauseOnHover', 'youtubeFinnishOnly']) $(k).checked = s[k];
  for (const site of ['areena', 'youtube']) $('site-' + site).checked = s.sites[site] !== false;
  updatePreview();
  if (s.decks.length && (await updateAccess())) {
    $('decks').textContent = 'Selected: ' + s.decks.join(', ');
    loadDecks();
  }
}

for (const st of STATUSES) $('pc-' + st).addEventListener('input', updatePagePreview);
$('pageHideMature').addEventListener('change', updatePagePreview);

for (const st of STATUSES) {
  $('c-' + st).addEventListener('input', () => {
    if ($('sameKnown').checked && (st === 'young' || st === 'mature')) {
      $('c-young').value = $('c-mature').value = $('c-' + st).value;
    }
    updatePreview();
  });
}
$('sameKnown').addEventListener('change', () => {
  if ($('sameKnown').checked) { $('c-mature').value = $('c-young').value; updatePreview(); }
});

// Firefox can install MV3 extensions without their host permissions (Areena + AnkiConnect).
// permissions.request() must be called directly inside the click, before any await.
const ORIGINS = chrome.runtime.getManifest().host_permissions;

async function updateAccess() {
  const ok = await chrome.permissions.contains({ origins: ORIGINS });
  $('accessBanner').hidden = ok;
  return ok;
}

function requestAccess() {
  return chrome.permissions.request({ origins: ORIGINS }).catch(() => false).then(updateAccess);
}

$('grantAccess').addEventListener('click', requestAccess);
$('loadDecks').addEventListener('click', () => {
  requestAccess().then((ok) => {
    if (ok) loadDecks();
    else setStatus($('connStatus'), 'The extension needs access to the video sites and to Anki (127.0.0.1:8765). Click "Allow access" above.', 'err');
  });
});
updateAccess();

$('save').addEventListener('click', async () => {
  const colors = {};
  for (const st of STATUSES) colors[st] = $('c-' + st).value;
  const pageColors = {};
  for (const st of STATUSES) pageColors[st] = $('pc-' + st).value;
  await AkSettings.saveSettings({
    ankiUrl: $('ankiUrl').value.trim(),
    apiKey: $('apiKey').value,
    decks: selectedDecks,
    wordFields: $('wordFields').value,
    meaningField: $('meaningField').value.trim(),
    matureDays: Math.max(1, parseInt($('matureDays').value, 10) || 21),
    colors,
    matchInflections: $('matchInflections').checked,
    skipNames: $('skipNames').checked,
    showTooltip: $('showTooltip').checked,
    pauseOnHover: $('pauseOnHover').checked,
    youtubeFinnishOnly: $('youtubeFinnishOnly').checked,
    sites: { areena: $('site-areena').checked, youtube: $('site-youtube').checked },
    pageColors,
    pageHideMature: $('pageHideMature').checked
  });
  setStatus($('saveStatus'), 'Saved. Syncing from Anki…');
  const r = await send({ type: 'refresh' });
  const m = r.meta || {};
  if (m.error) setStatus($('saveStatus'), m.error, 'err');
  else setStatus($('saveStatus'), 'Synced ' + m.wordCount + ' words from ' + m.cardCount + ' cards.', 'ok');
});

init();
