// Run with: node test/fi-match.test.js
const F = typeof require !== 'undefined' ? require('../lib/fi-match.js') : globalThis.FiMatch;

const words = ['talo', 'kauppa', 'kirja', 'tietää', 'puhua', 'ottaa', 'tulla', 'mennä', 'juoda', 'haluta',
  'tarvita', 'nainen', 'kieli', 'huone', 'vastaus', 'kaunis', 'puhelin', 'kissa', 'katu', 'pöytä', 'rakastaa',
  'sydän', 'koko', 'hypätä', 'lehti', 'jalka', 'ruoka', 'ystävä', 'olla', 'minä', 'sinä', 'hän', 'eilen'];
const index = {};
words.forEach((w, i) => { index[w] = { s: ['new', 'young', 'mature'][i % 3], h: w, m: '' }; });
const m = F.buildMatcher(index);

const expect = {
  talossa: 'talo', taloon: 'talo', taloja: 'talo', taloissa: 'talo', talostakin: 'talo',
  kaupassa: 'kauppa', kaupat: 'kauppa', kauppoja: 'kauppa',
  kirjakaupassa: 'kirja + kauppa',
  tiedän: 'tietää', tietää: 'tietää', tiedätkö: 'tietää',
  puhun: 'puhua', puhuu: 'puhua', puhuivat: 'puhua',
  otan: 'ottaa', otti: 'ottaa', ottaa: 'ottaa',
  tulen: 'tulla', tuli: 'tulla', tullut: 'tulla',
  menen: 'mennä', meni: 'mennä',
  juon: 'juoda', juovat: 'juoda',
  haluan: 'haluta', haluatko: 'haluta',
  tarvitsen: 'tarvita',
  naisen: 'nainen', naiset: 'nainen', naisia: 'nainen',
  kielellä: 'kieli', kieliä: 'kieli',
  huoneessa: 'huone',
  vastauksen: 'vastaus',
  kauniin: 'kaunis',
  puhelimessa: 'puhelin',
  kissoja: 'kissa', kissani: 'kissa',
  kadulla: 'katu',
  pöydällä: 'pöytä',
  rakastan: 'rakastaa', rakastatteko: 'rakastaa',
  hyppään: 'hypätä',
  lehdessä: 'lehti',
  jalan: 'jalka',
  ruoan: 'ruoka',
  ystäväni: 'ystävä',
  sydämestäni: 'sydän', // from the irregular-forms table
  oli: 'olla', ovat: 'olla', minulle: 'minä', mulle: 'minä', hänelle: 'hän', sinut: 'sinä',
  'TV-talossa': 'talo'
};

let pass = 0, fail = 0;
for (const [tok, want] of Object.entries(expect)) {
  const r = m.match(tok);
  const got = r ? r.entry.h : null;
  const ok = got === want;
  ok ? pass++ : fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + tok.padEnd(16) + ' -> ' + got + (ok ? '' : '   (expected ' + want + ')'));
}

// False-positive checks: these should NOT match anything in this small deck.
for (const tok of ['pois', 'auto', 'kun', 'että', 'mutta', 'paljon', 'talvi', 'tulevaisuus', 'kaikki', 'kotona', 'jotain']) {
  const r = m.match(tok);
  const ok = !r;
  ok ? pass++ : fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + tok.padEnd(16) + ' -> ' + (r ? r.entry.h + ' (false positive)' : 'no match'));
}

console.log('\nheadwords:', JSON.stringify(F.headwordsFromField('<b>talo</b>, rakennus (house)<br>[sound:x.mp3]&nbsp;koti')));
console.log('tokenize:', JSON.stringify(F.tokenize('- En voi puhua Ángelan puolesta, -').filter((p) => p.word).map((p) => p.text)));
console.log(`\n${pass} passed, ${fail} failed`);
if (typeof process !== 'undefined') process.exit(fail ? 1 : 0);
