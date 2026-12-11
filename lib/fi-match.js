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

  // Irregular high-frequency forms the stemmer can't derive (incl. spoken ones), as form:grammar-code.
  // Codes: gen/par/acc/ine/ela/ill/ade/abl/all/nom, p- prefix = plural; 1s..3p present, p1s.. past,
  // c1s.. conditional; see fi-forms.js for the rest.
  const IRREGULAR_LISTS = {
    olla: 'on:3s oli:p3s ovat:3p olen:1s olet:2s olemme:1p olette:2p olin:p1s olit:p2s olimme:p1p olitte:p2p olivat:p3p ollut:ptc olleet:ptcp olisi:c3s olisin:c1s olisit:c2s olisimme:c1p olisitte:c2p olisivat:c3p ole:neg oltu:pasptc ollaan:pas oltiin:pasp olkaa:i2p',
    minä: 'minun:gen minua:par minut:acc minulla:ade minulle:all minulta:abl minussa:ine minusta:ela minuun:ill mä:nom mun:gen mua:par mut:acc mulla:ade mulle:all multa:abl mussa:ine muhun:ill',
    sinä: 'sinun:gen sinua:par sinut:acc sinulla:ade sinulle:all sinulta:abl sinussa:ine sinusta:ela sinuun:ill sä:nom sun:gen sua:par sut:acc sulla:ade sulle:all sulta:abl sussa:ine suhun:ill',
    hän: 'hänen:gen häntä:par hänet:acc hänellä:ade hänelle:all häneltä:abl hänessä:ine hänestä:ela häneen:ill',
    me: 'meidän:gen meitä:par meidät:acc meillä:ade meille:all meiltä:abl meissä:ine meistä:ela meihin:ill',
    te: 'teidän:gen teitä:par teidät:acc teillä:ade teille:all teiltä:abl teissä:ine teistä:ela teihin:ill',
    he: 'heidän:gen heitä:par heidät:acc heillä:ade heille:all heiltä:abl heissä:ine heistä:ela heihin:ill',
    se: 'sen:gen sitä:par siinä:ine siitä:ela siihen:ill sillä:ade sille:all siltä:abl',
    ne: 'niiden:gen niitä:par niissä:ine niistä:ela niihin:ill niillä:ade niille:all niiltä:abl',
    tämä: 'tämän:gen tätä:par tässä:ine tästä:ela tähän:ill tällä:ade tälle:all tältä:abl nämä:pnom näiden:pgen näitä:ppar näissä:pine näistä:pela näihin:pill näillä:pade näille:pall',
    tuo: 'tuon:gen tuota:par tuossa:ine tuosta:ela tuohon:ill tuolla:ade tuolle:all tuolta:abl nuo:pnom noiden:pgen noita:ppar noissa:pine noista:pela noihin:pill',
    mikä: 'minkä:gen mitä:par missä:ine mistä:ela mihin:ill millä:ade mille:all miltä:abl mitkä:pnom',
    kuka: 'kenen:gen ketä:par kenet:acc kenellä:ade kenelle:all keneltä:abl kenessä:ine kenestä:ela keneen:ill ketkä:pnom',
    joka: 'jonka:gen jota:par jossa:ine josta:ela johon:ill jolla:ade jolle:all jolta:abl jotka:pnom joiden:pgen joita:ppar joissa:pine joista:pela joihin:pill joilla:pade joille:pall',
    ei: 'en:1s et:2s emme:1p ette:2p eivät:3p',
    tehdä: 'teen:1s teet:2s tekee:3s teemme:1p teette:2p tekevät:3p tein:p1s teit:p2s teki:p3s teimme:p1p teitte:p2p tekivät:p3p tehnyt:ptc tehneet:ptcp tehty:pasptc tee:neg tehdään:pas tehtiin:pasp tekisi:c3s tekisin:c1s tekisit:c2s tehkää:i2p',
    nähdä: 'näen:1s näet:2s näkee:3s näemme:1p näette:2p näkevät:3p näit:p2s näki:p3s näimme:p1p näitte:p2p näkivät:p3p nähnyt:ptc nähneet:ptcp nähty:pasptc näe:neg nähdään:pas nähtiin:pasp näkisi:c3s nähkää:i2p',
    käydä: 'käyn:1s käyt:2s käy:3s käymme:1p käytte:2p käyvät:3p kävin:p1s kävit:p2s kävi:p3s kävimme:p1p kävitte:p2p kävivät:p3p käynyt:ptc',
    juosta: 'juoksen:1s juokset:2s juoksee:3s juoksi:p3s juoksin:p1s juossut:ptc',
    hyvä: 'paremmin:cmpadv parempi:cmp paras:sup',
    mies: 'miehen:gen miestä:par miehet:pnom miehiä:ppar miehellä:ade miehelle:all mieheen:ill miehestä:ela',
    vesi: 'veden:gen vettä:par vedessä:ine vedestä:ela veteen:ill',
    käsi: 'käden:gen kättä:par kädet:pnom käsiä:ppar kädessä:ine kädestä:ela käteen:ill',
    sydän: 'sydämen:gen sydäntä:par sydämet:pnom sydämessä:ine sydämestä:ela sydämeen:ill'
  };
  // Spoken (puhekieli) forms common in subtitles of dialogue. "sp" prefix = spoken form of that code.
  const SPOKEN_LISTS = {
    olla: 'oon:sp1s oot:sp2s oo:spneg',
    nähdä: 'nään:sp1s näät:sp2s nää:spneg nähää:sppas',
    mennä: 'meen:sp1s meet:sp2s mee:spneg mennää:sppas',
    tulla: 'tuun:sp1s tuut:sp2s tuu:spneg tullaa:sppas',
    tietää: 'tiiän:sp1s tiiät:sp2s tiiä:spneg tiietään:sppas',
    tehdä: 'tehää:sppas',
    saada: 'saadaa:sppas',
    tämä: 'tää:spnom tän:spgen täs:spine täst:spela tähä:spill nää:sppnom',
    tuo: 'toi:spnom ton:spgen tota:sppar tos:spine tost:spela tohon:ill noi:sppnom',
    se: 'siit:spela siin:spine',
    mikä: 'mitä:par mis:spine mist:spela',
    minä: 'mul:spade mult:spabl mulle:all',
    sinä: 'sul:spade sult:spabl'
  };
  // Extra notes for forms that stand for more than one written form.
  const FORM_NOTES = {
    'nään': 'also spoken for nähdään (see you / we’ll see)',
    'nää': 'also spoken for nämä (these)',
    'oon': 'written: olen',
    'tiiän': 'written: tiedän',
    'meen': 'written: menen',
    'tuun': 'written: tulen'
  };

  // form -> [{lemma, code}]; a form can belong to several words (spoken "nää" = näe / nämä),
  // and the first one that is in your deck is used.
  const IRREGULAR = new Map();
  for (const [lemma, forms] of [...Object.entries(IRREGULAR_LISTS), ...Object.entries(SPOKEN_LISTS)]) {
    for (const pair of forms.split(' ')) {
      const [f, code] = pair.split(':');
      if (!IRREGULAR.has(f)) IRREGULAR.set(f, []);
      IRREGULAR.get(f).push({ lemma, code });
    }
  }

  // token -> [{w, clitic, poss}]: the token, then without clitic, without possessive, both
  function baseForms(t) {
    const out = [{ w: t, clitic: null, poss: null }];
    const strip = (w, list) => {
      for (const e of list) if (w.length - e.length >= MIN_STEM && w.endsWith(e)) return [w.slice(0, -e.length), e];
      return null;
    };
    const c = strip(t, CLITICS);
    if (c) out.push({ w: c[0], clitic: c[1], poss: null });
    for (const b of [...out]) {
      const p = strip(b.w, POSSESSIVES);
      if (p) out.push({ w: p[0], clitic: b.clitic, poss: p[1] });
    }
    return out;
  }

  function describe(opts) {
    const F = root.FiForms || (typeof require === 'function' ? require('./fi-forms.js') : null);
    return F ? F.describe(opts) : '';
  }
  function describeCode(code, clitic, poss) {
    const F = root.FiForms || (typeof require === 'function' ? require('./fi-forms.js') : null);
    return F ? F.describeCode(code, clitic, poss) : '';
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
    if (/[aeiouyäö]si$/.test(w)) { add(cut(2) + 'de', 1); add(cut(2) + 'te', 1); add(cut(2) + 't', 1); } // vuosi -> vuode(n), vuote(en), vuot(ta)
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
    // -aa/-ää verbs: weak past stem may be only 2 letters (ottaa -> ot|in). Allowed only here,
    // and only with an ending of 2+ letters (see matchSimple).
    if (/(aa|ää)$/.test(w)) {
      const weak = grade(cut(1), WEAK);
      if (weak && weak.length - 1 === 2) out.push([weak.slice(0, -1), 2]);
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

    // Returns {entry, how, form}; form is a grammar label such as "past · 1st person singular (minä)".
    function matchSimple(t) {
      if (exact.has(t)) {
        return { entry: exact.get(t), how: 'exact', form: describe({ lemma: t, exact: true }) };
      }
      if (opts.inflections === false) return null;
      for (const { w, clitic, poss } of baseForms(t)) {
        if (w !== t && exact.has(w)) {
          return { entry: exact.get(w), how: 'inflected', form: describe({ lemma: w, exact: true, clitic, poss }) };
        }
        const irr = (IRREGULAR.get(w) || []).find((x) => exact.has(x.lemma));
        if (irr) {
          // Notes describe the form's other readings, so only add one when the main reading matched.
          const note = irr === IRREGULAR.get(w)[0] ? FORM_NOTES[w] : null;
          return { entry: exact.get(irr.lemma), how: 'inflected', form: describeCode(irr.code, clitic, poss) + (note ? ' · ' + note : '') };
        }
        for (let i = w.length; i >= 2; i--) {
          const stem = w.slice(0, i), suffix = w.slice(i);
          if (i < MIN_STEM && suffix.length < 2) continue; // short stems need a real ending
          const hit = stems.get(stem);
          if (hit && isEnding(suffix, stem)) {
            return { entry: hit.entry, how: 'inflected', form: describe({ lemma: hit.entry.h, stem, suffix, clitic, poss }) };
          }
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
          if (r) return { entry: r.entry, how: 'compound', form: r.form };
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
          how: 'compound',
          form: tail.form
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
