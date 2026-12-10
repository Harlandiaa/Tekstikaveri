// Finnish word matching: cleans Anki field text into headwords, and maps inflected subtitle
// words (talossa, kaupungissa, tiedän) back to deck headwords (talo, kaupunki, tietää).
// This is a heuristic stemmer, not a full morphological analyser: it is tuned to prefer
// leaving a word grey over colouring it with the wrong card.
(function (root) {
  const RANK = { unknown: 0, new: 1, young: 2, mature: 3 };
  const VOWEL = /[aeiouyäöå]/;
  const MIN_STEM = 3;

  // ---------- Anki field cleaning ----------

  function decodeEntities(s) {
    return s
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
  }

  function cleanFieldText(html) {
    return decodeEntities(String(html || '')
      .replace(/\[sound:[^\]]*\]/g, ' ')
      .replace(/\{\{c\d+::(.*?)(::[^}]*)?\}\}/g, '$1')
      .replace(/<br\s*\/?>|<\/div>|<\/p>|<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, ' '))
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function normalize(w) {
    return String(w).normalize('NFC').toLocaleLowerCase('fi').replace(/[’`´]/g, "'");
  }

  // "talo, rakennus (house)" -> ["talo", "rakennus"]; multi-word phrases are skipped.
  function headwordsFromField(html) {
    const text = cleanFieldText(html).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
    const out = new Set();
    for (let piece of text.split(/[,;\/|\n]+/)) {
      piece = piece.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      if (!piece || /\s/.test(piece)) continue;
      out.add(normalize(piece));
    }
    return [...out];
  }

  // ---------- tokenising subtitle text ----------

  const WORD_RE = /[\p{L}\p{M}]+(?:[-'’:][\p{L}\p{M}]+)*/gu;

  // Returns [{text, word: bool, start}] covering the whole string.
  function tokenize(text) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(WORD_RE)) {
      if (m.index > last) parts.push({ text: text.slice(last, m.index), word: false });
      parts.push({ text: m[0], word: true });
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last), word: false });
    return parts;
  }

  // ---------- endings ----------

  const CASES = ['', 'n', 'a', 'ä', 'ta', 'tä', 'tta', 'ttä', 'ssa', 'ssä', 'sta', 'stä', 'lla', 'llä',
    'lta', 'ltä', 'lle', 'na', 'nä', 'ksi', 't', 'ne', 'neen', 'in', 'en', 'an', 'än', 'on', 'un', 'yn',
    'ön', 'hin', 'han', 'hen', 'hon', 'hun', 'hyn', 'hän', 'hön', 'seen', 'siin', 'den', 'tten', 'ten', 'tse'];
  const PLURAL_CASES = ['', 'n', 'a', 'ä', 'ta', 'tä', 'ssa', 'ssä', 'sta', 'stä', 'lla', 'llä', 'lta',
    'ltä', 'lle', 'na', 'nä', 'ksi', 'hin', 'den', 'tten', 'ne', 'neen', 'in', 'en', 'sta', 'tta', 'ttä'];
  const PLURAL_MARKERS = ['i', 'oi', 'öi', 'ei', 'ii', 'j', 'oj', 'öj', 'it'];
  const VERB = ['n', 't', 'mme', 'tte', 'vat', 'vät', 'i', 'in', 'it', 'imme', 'itte', 'ivat', 'ivät',
    'isi', 'isin', 'isit', 'isimme', 'isitte', 'isivat', 'isivät', 'nut', 'nyt', 'neet', 'lut', 'lyt',
    'leet', 'rut', 'ryt', 'reet', 'sut', 'syt', 'seet', 'ttu', 'tty', 'tu', 'ty', 'ttiin', 'tiin',
    'ttaan', 'ttään', 'taan', 'tään', 'daan', 'dään', 'laan', 'lään', 'naan', 'nään', 'ttava', 'ttävä',
    'va', 'vä', 'vaa', 'vää', 'van', 'vän', 'maan', 'mään', 'massa', 'mässä', 'masta', 'mästä', 'malla',
    'mällä', 'matta', 'mättä', 'ma', 'mä', 'minen', 'misen', 'mista', 'mistä', 'kaa', 'kää', 'koon',
    'köön', 'kaamme', 'käämme', 'kaa', 'ne', 'nee', 'nen', 'net', 'nemme', 'nette', 'nevat', 'nevät',
    'en', 'essa', 'essä', 'ssa', 'ssä', 'da', 'dä', 'la', 'lä', 'ra', 'rä', 'ta', 'tä', 'a', 'ä', 'ja', 'jä'];

  const ENDINGS = new Set([...CASES, ...VERB, 'ia', 'iä', 'iden', 'itten', 'ojen', 'öjen', 'jen']);
  for (const p of PLURAL_MARKERS) for (const c of PLURAL_CASES) ENDINGS.add(p + c);

  const CLITICS = ['kaan', 'kään', 'kin', 'han', 'hän', 'pa', 'pä', 'ko', 'kö'];
  const POSSESSIVES = ['mme', 'nne', 'nsa', 'nsä', 'ni', 'si'];

  // Irregular high-frequency forms the stemmer can't derive: lemma -> forms (incl. spoken ones).
  const IRREGULAR_LISTS = {
    olla: 'on oli ovat olen olet olemme olette olin olit olimme olitte olivat ollut olleet olisi olisin olisit olisimme olisitte olisivat ole oltu ollaan oltiin olkaa',
    minä: 'minun minua minut minulla minulle minulta minussa minusta minuun mä mun mua mut mulla mulle multa mussa muhun',
    sinä: 'sinun sinua sinut sinulla sinulle sinulta sinussa sinusta sinuun sä sun sua sut sulla sulle sulta sussa suhun',
    hän: 'hänen häntä hänet hänellä hänelle häneltä hänessä hänestä häneen',
    me: 'meidän meitä meidät meillä meille meiltä meissä meistä meihin',
    te: 'teidän teitä teidät teillä teille teiltä teissä teistä teihin',
    he: 'heidän heitä heidät heillä heille heiltä heissä heistä heihin',
    se: 'sen sitä siinä siitä siihen sillä sille siltä',
    ne: 'niiden niitä niissä niistä niihin niillä niille niiltä',
    tämä: 'tämän tätä tässä tästä tähän tällä tälle tältä nämä näiden näitä näissä näistä näihin näillä näille',
    tuo: 'tuon tuota tuossa tuosta tuohon tuolla tuolle tuolta nuo noiden noita noissa noista noihin',
    mikä: 'minkä mitä missä mistä mihin millä mille miltä mitkä',
    kuka: 'kenen ketä kenet kenellä kenelle keneltä kenessä kenestä keneen ketkä',
    joka: 'jonka jota jossa josta johon jolla jolle jolta jotka joiden joita joissa joista joihin joilla joille',
    ei: 'en et emme ette eivät',
    tehdä: 'teen teet tekee teemme teette tekevät tein teit teki teimme teitte tekivät tehnyt tehneet tehty tee tehdään tehtiin tekisi tekisin tekisit tehkää',
    nähdä: 'näen näet näkee näemme näette näkevät näit näki näimme näitte näkivät nähnyt nähneet nähty näe nähdään nähtiin näkisi nähkää',
    käydä: 'käyn käyt käy käymme käytte käyvät kävin kävit kävi kävimme kävitte kävivät käynyt',
    juosta: 'juoksen juokset juoksee juoksi juoksin juossut',
    hyvä: 'paremmin parempi paras',
    mies: 'miehen miestä miehet miehiä miehellä miehelle mieheen miehestä',
    vesi: 'veden vettä vedessä vedestä veteen',
    käsi: 'käden kättä kädet käsiä kädessä kädestä käteen',
    sydän: 'sydämen sydäntä sydämet sydämessä sydämestä sydämeen sydämeni sydämestäni'
  };
  const IRREGULAR = new Map();
  for (const [lemma, forms] of Object.entries(IRREGULAR_LISTS)) {
    for (const f of forms.split(' ')) if (!IRREGULAR.has(f)) IRREGULAR.set(f, lemma);
  }

  // token -> [token, token without clitic, without possessive, both]
  function baseForms(t) {
    const out = [t];
    const strip = (w, list) => {
      for (const e of list) if (w.length - e.length >= MIN_STEM && w.endsWith(e)) return w.slice(0, -e.length);
      return null;
    };
    const noClitic = strip(t, CLITICS);
    if (noClitic) out.push(noClitic);
    for (const w of [...out]) {
      const noPoss = strip(w, POSSESSIVES);
      if (noPoss) out.push(noPoss);
    }
    return out;
  }

  function isEnding(suffix, stem) {
    if (ENDINGS.has(suffix)) return true;
    // Vowel lengthening: puhu+u (puhuu), talo+on (taloon), kissa+an (kissaan)
    const v = stem[stem.length - 1];
    if (VOWEL.test(v)) {
      if (suffix === v || suffix === v + 'n') return true;
      if (suffix.startsWith(v) && ENDINGS.has(suffix.slice(1))) return true;
    }
    return false;
  }

  // ---------- consonant gradation ----------

  const WEAK = { kk: 'k', pp: 'p', tt: 't', nk: 'ng', mp: 'mm', lt: 'll', nt: 'nn', rt: 'rr', lk: 'l',
    rk: 'r', hk: 'h', ht: 'hd', lp: 'lv', rp: 'rv', k: '', p: 'v', t: 'd' };
  const STRONG = { k: 'kk', p: 'pp', t: 'tt', d: 't', v: 'p', ng: 'nk', mm: 'mp', ll: 'lt', nn: 'nt', rr: 'rt', hd: 'ht' };
  const CLUSTER_RE = /^(.*?[aeiouyäöå])([^aeiouyäöå]+)([aeiouyäöå]+)$/;

  function grade(stem, table) {
    const m = stem.match(CLUSTER_RE);
    if (!m) return null;
    const [, pre, cons, vow] = m;
    // Try the whole cluster, then just its last consonant(s): "rk" in "särki" vs "k" in "ruoka".
    for (let i = 0; i < cons.length; i++) {
      const tail = cons.slice(i);
      if (tail in table) return pre + cons.slice(0, i) + table[tail] + vow;
    }
    return null;
  }

  // ---------- stems for a dictionary word ----------

  // Returns [[stem, priority]]. Lower priority wins when two words share a stem.
  function stemsFor(w) {
    const out = [[w, 0]];
    const add = (s, p) => { if (s && s.length >= MIN_STEM) out.push([s, p]); };
    const end2 = w.slice(-2), end3 = w.slice(-3);
    const cut = (n) => w.slice(0, -n);
    const back = !/[äöy]/.test(w); // vowel harmony: a or ä

    // Verbs
    if (/[aeiouyäö](da|dä)$/.test(w)) add(cut(2), 1);                              // juoda -> juo
    if (/(lla|llä|nna|nnä|rra|rrä|sta|stä)$/.test(w)) { add(cut(2), 1); add(cut(2) + 'e', 1); } // tulla -> tul, tule
    if (/[aeiouyäö](ta|tä)$/.test(w)) {
      if (/i(ta|tä)$/.test(w)) add(cut(1) + 'se', 1);                                // tarvita -> tarvitse
      else if (/e(ta|tä)$/.test(w)) add(cut(2) + 'ne', 1);                           // vanheta -> vanhene
      else add(cut(2) + w.slice(-1), 1);                                             // haluta -> halua
    }
    if (/[aeiouyäö](a|ä)$/.test(w) && w.length > 3) add(cut(1), 1);                // puhua -> puhu, ottaa -> otta
    if (/(aa|ää)$/.test(w)) add(cut(2), 1);                                         // ottaa -> ott (otti)

    // Nouns / adjectives
    if (end3 === 'nen') { add(cut(3) + 'se', 1); add(cut(3) + 's', 1); }           // nainen -> naise, nais
    if (/[^aeiouyäö]i$/.test(w)) { add(cut(1) + 'e', 1); add(cut(1), 1); }         // kieli -> kiele, kiel
    if (/[^aeiouyäö]e$/.test(w)) add(w + 'e', 1);                                   // huone -> huonee
    if (/(us|ys)$/.test(w)) { add(cut(1) + 'de', 1); add(cut(1) + 'te', 1); add(cut(1) + 'kse', 1); add(cut(1) + 'ks', 1); }
    else if (/[aeiouyäö]s$/.test(w)) {
      add(cut(1) + 'kse', 1); add(cut(1) + 'ks', 1);                                // vastaus/kysymys -> -kse
      add(cut(1) + end2[0], 1);                                                     // vieras -> vieraa, kaunis -> kaunii
    }
    if (end2 === 'in') add(cut(1) + 'me', 1);                                       // puhelin -> puhelime
    if (/[aä]$/.test(w) && w.length > 3) add(cut(1), 1);                            // kissa -> kiss(oja)
    if (/(ton|tön)$/.test(w)) add(cut(1) + (back ? 'ma' : 'mä'), 1);                // rahaton -> rahattoma (approx)

    // Gradation variants of every stem so far (kauppa -> kaupa, tietä -> tiedä, hypää -> hyppää)
    for (const [s] of out.slice()) {
      add(grade(s, WEAK), 2);
      add(grade(s, STRONG), 2);
      const weak = grade(s, WEAK);
      if (weak && /[aä]$/.test(weak)) add(weak.slice(0, -1), 2);                   // kaupa -> kaup(oissa)
    }
    return out;
  }

  // ---------- matcher ----------

  function buildMatcher(index, opts = {}) {
    const exact = new Map();
    const stems = new Map(); // stem -> {entry, prio}
    for (const [word, entry] of Object.entries(index || {})) {
      exact.set(word, entry);
      if (opts.inflections === false) continue;
      for (const [stem, prio] of stemsFor(word)) {
        const prev = stems.get(stem);
        if (!prev || prio < prev.prio) stems.set(stem, { entry, prio });
      }
    }

    function matchSimple(t) {
      if (exact.has(t)) return { entry: exact.get(t), how: 'exact' };
      if (opts.inflections === false) return null;
      for (const base of baseForms(t)) {
        if (exact.has(base)) return { entry: exact.get(base), how: 'inflected' };
        const lemma = IRREGULAR.get(base);
        if (lemma && exact.has(lemma)) return { entry: exact.get(lemma), how: 'inflected' };
        for (let i = base.length; i >= MIN_STEM; i--) {
          const hit = stems.get(base.slice(0, i));
          if (hit && isEnding(base.slice(i), base.slice(0, i))) return { entry: hit.entry, how: 'inflected' };
        }
      }
      return null;
    }

    function match(raw) {
      const t = normalize(raw);
      const direct = matchSimple(t);
      if (direct) return direct;
      if (opts.inflections === false) return null;

      // Hyphenated words: match on the last part (TV-sarjassa -> sarja)
      if (t.includes('-')) {
        const last = t.split('-').pop();
        if (last.length >= MIN_STEM) {
          const r = matchSimple(last);
          if (r) return { entry: r.entry, how: 'compound' };
        }
      }

      // Compounds: both halves must be known; take the weaker status (kirja + kaupassa).
      for (let j = MIN_STEM; j <= t.length - MIN_STEM; j++) {
        const head = t.slice(0, j);
        const headEntry = exact.get(head) || (head.endsWith('n') && exact.get(head.slice(0, -1))) ||
          (stems.get(head) && stems.get(head).prio <= 1 && stems.get(head).entry);
        if (!headEntry) continue;
        const tail = matchSimple(t.slice(j));
        if (!tail) continue;
        const weaker = RANK[headEntry.s] <= RANK[tail.entry.s] ? headEntry : tail.entry;
        return {
          entry: { ...weaker, h: headEntry.h + ' + ' + tail.entry.h, m: [headEntry.m, tail.entry.m].filter(Boolean).join(' + ') },
          how: 'compound'
        };
      }
      return null;
    }

    return { match, size: exact.size };
  }

  const api = { RANK, normalize, cleanFieldText, headwordsFromField, tokenize, stemsFor, buildMatcher };
  root.FiMatch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
