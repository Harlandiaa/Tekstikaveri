// Turns the ending the matcher split off (kaupa|ssa, tiedä|n, otti|in) into a grammar label
// for the hover tooltip: "inessive (in)", "past · 1st person singular (minä)", ...
// Finnish endings are often ambiguous (-n is genitive on nouns but "minä" on verbs), so the
// part of speech is guessed from the dictionary form, and the most likely reading is shown.
(function (root) {
  const CASE = {
    nom: 'nominative',
    gen: 'genitive (of, ’s)',
    par: 'partitive',
    acc: 'accusative (object)',
    ine: 'inessive (in)',
    ela: 'elative (out of, about)',
    ill: 'illative (into)',
    ade: 'adessive (on, at, has)',
    abl: 'ablative (from, off)',
    all: 'allative (to, onto)',
    ess: 'essive (as)',
    tra: 'translative (becoming)',
    com: 'comitative (with)',
    pro: 'prolative (via)'
  };
  const PERSON = {
    '1s': '1st person singular (minä)', '2s': '2nd person singular (sinä)', '3s': '3rd person singular (hän)',
    '1p': '1st person plural (me)', '2p': '2nd person plural (te)', '3p': '3rd person plural (he)'
  };
  const TENSE = { '': 'present', p: 'past', c: 'conditional', pot: 'potential' };
  const VERB_LABEL = {
    inf: 'infinitive (basic form)',
    neg: 'stem: negative (en …) or command (…!)',
    ptc: 'past participle (perfect / negative past: olen …, en …)',
    ptcp: 'past participle, plural (olemme …, emme …)',
    pas: 'passive present (one does / let’s …)',
    pasp: 'passive past (was done)',
    pasptc: 'passive past participle (done)',
    pasprs: 'passive present participle (to be done)',
    prsptc: 'present participle (…ing, which does)',
    agt: 'agent participle (done by)',
    i2p: 'imperative · plural (you all, do!)',
    i3: 'imperative · 3rd person (let him/her/them)',
    i1p: 'imperative · 1st person plural (let’s)',
    inf3ill: '3rd infinitive, illative (going to …)',
    inf3ine: '3rd infinitive, inessive (in the middle of …ing)',
    inf3ela: '3rd infinitive, elative (from …ing)',
    inf3ade: '3rd infinitive, adessive (by …ing)',
    inf3abe: '3rd infinitive, abessive (without …ing)',
    inf2ine: '2nd infinitive, inessive (while …ing)',
    inf2ins: '2nd infinitive, instructive (by …ing)',
    minen: '-minen noun (the act of …ing)',
    pot: 'potential mood (probably)',
    cmp: 'comparative (more …)',
    sup: 'superlative (most …)',
    cmpadv: 'comparative adverb (more …ly)',
    neg_verb: 'negative verb'
  };
  const POSS = { ni: 'my', si: 'your', mme: 'our', nne: 'your (plural)', nsa: 'his / her / their', 'nsä': 'his / her / their' };
  const CLITIC = {
    kin: '+kin (also)', kaan: '+kaan (… either / not even)', 'kään': '+kään (… either / not even)',
    han: '+han (you know)', 'hän': '+hän (you know)', pa: '+pa (emphasis)', 'pä': '+pä (emphasis)',
    ko: 'question (-ko)', 'kö': 'question (-kö)'
  };

  function fromList(spec) {
    const out = {};
    for (const pair of spec.split(' ')) { const [k, v] = pair.split(':'); for (const e of k.split('/')) out[e] = v; }
    return out;
  }

  const VERB_ENDINGS = fromList(
    'n:1s t:2s mme:1p tte:2p vat/vät:3p ' +
    'i:p3s in:p1s it:p2s imme:p1p itte:p2p ivat/ivät:p3p ' +
    'isi:c3s isin:c1s isit:c2s isimme:c1p isitte:c2p isivat/isivät:c3p ' +
    'nut/nyt/lut/lyt/rut/ryt/sut/syt:ptc neet/leet/reet/seet:ptcp ttu/tty/tu/ty:pasptc ' +
    'taan/tään/ttaan/ttään/daan/dään/laan/lään/naan/nään/raan/rään:pas ttiin/tiin:pasp ' +
    'ttava/ttävä:pasprs va/vä/vaa/vää/van/vän:prsptc ma/mä:agt ' +
    'maan/mään:inf3ill massa/mässä:inf3ine masta/mästä:inf3ela malla/mällä:inf3ade matta/mättä:inf3abe ' +
    'minen/misen/mista/mistä:minen kaa/kää:i2p koon/köön:i3 kaamme/käämme:i1p ' +
    'nen:pot1s net:pot2s nee:pot3s nemme:pot1p nette:pot2p nevat/nevät:pot3p ne:pot ' +
    'en:inf2ins essa/essä:inf2ine da/dä/la/lä/ra/rä/ta/tä/a/ä:inf'
  );

  const NOUN_ENDINGS = fromList(
    'n:gen a/ä/ta/tä/tta/ttä:par ssa/ssä:ine sta/stä:ela lla/llä:ade lta/ltä:abl lle:all ' +
    'na/nä:ess ksi:tra t:pnom ne/neen:com tse:pro den/tten/ten:pgen ' +
    'hin/han/hen/hon/hun/hyn/hän/hön/seen/siin:ill'
  );
  const PLURAL_REST = fromList(
    'a/ä/ta/tä:par n/den/tten/en:gen ssa/ssä:ine sta/stä:ela lla/llä:ade lta/ltä:abl lle:all ' +
    'na/nä:ess ksi:tra ne/neen:com hin/in:ill tta/ttä:par'
  );
  const PLURAL_MARKERS = ['oi', 'öi', 'ei', 'oj', 'öj', 'ii', 'it', 'i', 'j'];
  const VOWEL = /[aeiouyäöå]/;

  // Rough part-of-speech guess from the dictionary form.
  function isVerb(lemma) {
    return /[aeiouyäö](da|dä)$/.test(lemma) ||
      /(lla|llä|nna|nnä|rra|rrä|sta|stä)$/.test(lemma) ||
      (lemma.length >= 5 && /[^aeiouyäö][aeiouyäö](ta|tä)$/.test(lemma)) ||
      /(ua|uu|ia|iä|ea|eä|oa|yä|öä|aa|ää)$/.test(lemma) && lemma.length > 3 && !/(ea|eä)$/.test(lemma);
  }

  function label(code) {
    if (!code) return '';
    if (code.startsWith('sp')) return label(code.slice(2)) + ' · spoken form';
    if (code[0] === 'p' && code.length > 1 && CASE[code.slice(1)]) return 'plural ' + CASE[code.slice(1)];
    if (CASE[code]) return CASE[code];
    const m = code.match(/^(p|c|pot)?([123][sp])$/);
    if (m) return TENSE[m[1] || ''] + ' · ' + PERSON[m[2]];
    return VERB_LABEL[code] || '';
  }

  function nounCode(suffix, stemLast) {
    if (suffix === '') return 'nom';
    if (POSS[suffix]) return 'nom';
    if (NOUN_ENDINGS[suffix]) return NOUN_ENDINGS[suffix];
    if (suffix.length === 2 && suffix[1] === 'n' && VOWEL.test(suffix[0])) return suffix[0] === stemLast ? 'ill' : 'gen';
    for (const mk of PLURAL_MARKERS) {
      if (suffix.startsWith(mk) && PLURAL_REST[suffix.slice(mk.length)]) return 'p' + PLURAL_REST[suffix.slice(mk.length)];
    }
    return '';
  }

  function verbCode(suffix, stemLast) {
    if (suffix === '') return 'neg';
    if (VERB_ENDINGS[suffix]) return VERB_ENDINGS[suffix];
    if (suffix === stemLast && VOWEL.test(stemLast)) return '3s';                 // puhu|u
    if (suffix[0] === stemLast && VERB_ENDINGS[suffix.slice(1)]) return VERB_ENDINGS[suffix.slice(1)];
    return '';
  }

  function extras(clitic, poss) {
    const out = [];
    if (poss) out.push('possessive: ' + POSS[poss]);
    if (clitic) out.push(CLITIC[clitic]);
    return out;
  }

  // lemma: dictionary word; suffix: ending after the stem ('' if none); exact: token is the lemma itself.
  function describe({ lemma, suffix = '', stem = '', exact = false, clitic = null, poss = null }) {
    const verb = isVerb(lemma);
    let main;
    if (exact) {
      main = verb ? VERB_LABEL.inf : 'basic form';
    } else {
      const last = stem[stem.length - 1];
      // kieli+ä / vuosi+a is plural (native words), but paperi+a is singular (loanwords).
      if (!verb && stem === lemma && /[^aeiouyäö]i$/.test(lemma) && /^[aä]$/.test(suffix)) {
        return ['plural partitive (or singular, for loanwords like paperia)', ...extras(clitic, poss)].join(' · ');
      }
      let code = verb ? verbCode(suffix, last) : nounCode(suffix, last);
      if (!code) code = verb ? nounCode(suffix, last) : verbCode(suffix, last);
      main = label(code);
      if (!verb && POSS[suffix] && !poss) poss = suffix;
    }
    return [main, ...extras(clitic, poss)].filter(Boolean).join(' · ');
  }

  function describeCode(code, clitic, poss) {
    return [label(code), ...extras(clitic, poss)].filter(Boolean).join(' · ');
  }

  const api = { describe, describeCode, label, isVerb };
  root.FiForms = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
