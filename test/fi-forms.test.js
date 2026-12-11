// Run with: node test/fi-forms.test.js   (or open test/run.html in a browser)
(function () {
const F = typeof require !== 'undefined' ? require('../lib/fi-match.js') : globalThis.FiMatch;
if (typeof require !== 'undefined') require('../lib/fi-forms.js');

const words = ['talo', 'kauppa', 'kirja', 'tietää', 'puhua', 'ottaa', 'tulla', 'mennä', 'juoda', 'haluta',
  'nainen', 'kieli', 'huone', 'kissa', 'katu', 'pöytä', 'rakastaa', 'sydän', 'olla', 'minä', 'hän', 'ystävä', 'tehdä', 'nähdä', 'vuosi', 'uusi'];
const index = {};
words.forEach((w) => { index[w] = { s: 'young', h: w, m: '' }; });
const m = F.buildMatcher(index);

// token -> [lemma, text the form label must contain]
const expect = {
  talo: ['talo', 'basic form'],
  talossa: ['talo', 'inessive'],
  talosta: ['talo', 'elative'],
  taloon: ['talo', 'illative'],
  talon: ['talo', 'genitive'],
  taloa: ['talo', 'partitive'],
  talolla: ['talo', 'adessive'],
  talolle: ['talo', 'allative'],
  talolta: ['talo', 'ablative'],
  taloksi: ['talo', 'translative'],
  talona: ['talo', 'essive'],
  talot: ['talo', 'plural nominative'],
  taloissa: ['talo', 'plural inessive'],
  taloja: ['talo', 'plural partitive'],
  talojen: ['talo', 'plural genitive'],
  taloihin: ['talo', 'plural illative'],
  talostakin: ['talo', '+kin'],
  kaupassa: ['kauppa', 'inessive'],
  kauppoihin: ['kauppa', 'plural illative'],
  kissani: ['kissa', 'possessive: my'],
  kissoja: ['kissa', 'plural partitive'],
  kadulla: ['katu', 'adessive'],
  pöydältä: ['pöytä', 'ablative'],
  naisen: ['nainen', 'genitive'],
  naisia: ['nainen', 'plural partitive'],
  kielellä: ['kieli', 'adessive'],
  huoneessa: ['huone', 'inessive'],
  tiedän: ['tietää', 'present · 1st person singular'],
  tiedätkö: ['tietää', 'question'],
  tietää: ['tietää', 'infinitive'],
  puhuu: ['puhua', 'present · 3rd person singular'],
  puhumme: ['puhua', 'present · 1st person plural'],
  puhuivat: ['puhua', 'past · 3rd person plural'],
  puhuisin: ['puhua', 'conditional · 1st person singular'],
  puhunut: ['puhua', 'past participle'],
  puhutaan: ['puhua', 'passive present'],
  puhuttiin: ['puhua', 'passive past'],
  puhumaan: ['puhua', 'going to'],
  puhumatta: ['puhua', 'without'],
  puhukaa: ['puhua', 'imperative'],
  otin: ['ottaa', 'past · 1st person singular'],
  otti: ['ottaa', 'past · 3rd person singular'],
  ota: ['ottaa', 'negative'],
  tulen: ['tulla', 'present · 1st person singular'],
  tuli: ['tulla', 'past · 3rd person singular'],
  tullut: ['tulla', 'past participle'],
  menemme: ['mennä', 'present · 1st person plural'],
  juovat: ['juoda', 'present · 3rd person plural'],
  haluan: ['haluta', 'present · 1st person singular'],
  rakastatteko: ['rakastaa', 'present · 2nd person plural'],
  oli: ['olla', 'past · 3rd person singular'],
  ovat: ['olla', 'present · 3rd person plural'],
  olisin: ['olla', 'conditional · 1st person singular'],
  minulle: ['minä', 'allative'],
  minut: ['minä', 'accusative'],
  hänestä: ['hän', 'elative'],
  sydämestäni: ['sydän', 'elative'],
  ystäväni: ['ystävä', 'possessive: my'],
  teki: ['tehdä', 'past · 3rd person singular'],
  kirjakaupassa: ['kirja + kauppa', 'inessive'],
  // -si nouns
  vuotta: ['vuosi', 'partitive'],
  vuoden: ['vuosi', 'genitive'],
  vuosia: ['vuosi', 'plural partitive'],
  uuden: ['uusi', 'genitive'],
  uutta: ['uusi', 'partitive'],
  // spoken Finnish
  nään: ['nähdä', 'spoken form'],
  näen: ['nähdä', 'present · 1st person singular'],
  oon: ['olla', 'written: olen'],
  tuun: ['tulla', 'spoken form'],
  mennää: ['mennä', 'passive present'],
  tiiätkö: ['tietää', 'question'],
  nää: ['nähdä', 'nämä']
};

let pass = 0, fail = 0;
for (const [tok, [lemma, want]] of Object.entries(expect)) {
  const r = m.match(tok);
  const got = r ? r.entry.h : null;
  const form = r ? r.form : '';
  const ok = got === lemma && form.includes(want);
  ok ? pass++ : fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + tok.padEnd(14) + ' -> ' + String(got).padEnd(15) + ' ' + form + (ok ? '' : '   (expected ' + lemma + ' / ' + want + ')'));
}
console.log(`\n${pass} passed, ${fail} failed`);
if (typeof process !== 'undefined') process.exit(fail ? 1 : 0);
})();
