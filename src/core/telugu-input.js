(function (root) {
  // Type in English letters -> Telugu. A small dictionary of devotional words gives exact spellings;
  // everything else goes through phonetic rules (aa = ా, ee = ీ, T/D/N = ట/డ/ణ, sh = శ, S = ష ...).
  const WORDS = [
    ['sri shri sree shree', 'శ్రీ'], ['lalitha lalita lalithaa', 'లలితా'], ['sahasranama sahasranaama', 'సహస్రనామ'],
    ['sahasranamam sahasranaamam', 'సహస్రనామం'], ['sahasra', 'సహస్ర'], ['nama naama', 'నామ'], ['namavali naamavali', 'నామావళి'],
    ['bhajana bhajan', 'భజన'], ['bhajanalu', 'భజనలు'], ['tambola tombola', 'తంబోలా'], ['vishnu', 'విష్ణు'],
    ['hanuman', 'హనుమాన్'], ['chalisa', 'చాలీసా'], ['bhagavadgita bhagavadgeeta', 'భగవద్గీత'], ['gita geeta', 'గీత'],
    ['ganesha ganesh', 'గణేశ'], ['ganapati', 'గణపతి'], ['vinayaka', 'వినాయక'], ['lakshmi laxmi', 'లక్ష్మీ'],
    ['saraswati sarasvati', 'సరస్వతీ'], ['durga', 'దుర్గా'], ['shiva siva', 'శివ'], ['rama raama', 'రామ'], ['krishna', 'కృష్ణ'],
    ['sai', 'సాయి'], ['venkateswara venkateshwara venkatesa', 'వేంకటేశ్వర'], ['balaji', 'బాలాజీ'], ['annamayya', 'అన్నమయ్య'],
    ['annamacharya', 'అన్నమాచార్య'], ['keertana kirtana', 'కీర్తన'], ['keertanalu kirtanalu', 'కీర్తనలు'], ['stotram stotra', 'స్తోత్రం'],
    ['ashtottara ashtottaram', 'అష్టోత్తర'], ['shatanamavali satanamavali', 'శతనామావళి'], ['suprabhatam', 'సుప్రభాతం'],
    ['mantra mantram', 'మంత్రం'], ['parayana parayanam', 'పారాయణం'], ['sloka shloka', 'శ్లోక'], ['slokam shlokam', 'శ్లోకం'],
    ['slokalu shlokalu', 'శ్లోకాలు'], ['abhyasa abhyasam', 'అభ్యాస'], ['vedika', 'వేదిక'], ['gnanapradayini jnanapradayini', 'జ్ఞానప్రదాయినీ'],
    ['amma', 'అమ్మ'], ['ammavaru', 'అమ్మవారు'], ['bhakti', 'భక్తి'], ['harati aarti', 'హారతి'], ['puja pooja', 'పూజ'],
    ['navaratri', 'నవరాత్రి'], ['devi', 'దేవి'], ['swami svami swamy', 'స్వామి'], ['sankara shankara', 'శంకర'], ['govinda', 'గోవింద'],
    ['narayana', 'నారాయణ'], ['veda', 'వేద'], ['vedam', 'వేదం'], ['kavacham', 'కవచం'], ['ashtakam', 'అష్టకం'],
    ['soundarya saundarya', 'సౌందర్య'], ['lahari', 'లహరి'], ['trishati', 'త్రిశతి'], ['chandi', 'చండీ'], ['saptashati', 'సప్తశతి'],
    ['maha', 'మహా'], ['dasara dussehra', 'దసరా'], ['karthika kartika', 'కార్తీక'], ['ayyappa', 'అయ్యప్ప'],
    ['subrahmanya subramanya', 'సుబ్రహ్మణ్య'], ['gayatri', 'గాయత్రీ'], ['satyanarayana', 'సత్యనారాయణ'], ['vratam', 'వ్రతం'],
    ['dattatreya', 'దత్తాత్రేయ'], ['sita seeta', 'సీతా'], ['radha', 'రాధా'], ['parvati', 'పార్వతి'], ['mahalakshmi', 'మహాలక్ష్మీ']
  ];

  // spelling-insensitive key: lalitha / lalita / lalithaa all give "lalita"
  const norm = s => s.toLowerCase().replace(/[^a-z]/g, '')
    .replace(/sh/g, 's').replace(/ch/g, 'c').replace(/([bdgkpjt])h/g, '$1')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u')
    .replace(/(.)\1+/g, '$1');

  const DICT = new Map(), LIST = [];
  WORDS.forEach(([romans, te]) => {
    romans.split(' ').forEach(r => { const k = norm(r); if (!DICT.has(k)) DICT.set(k, te); });
    LIST.push({ key: norm(romans.split(' ')[0]), te });
  });

  // ---- phonetic rules ----
  const V = { a: ['అ', ''], aa: ['ఆ', 'ా'], i: ['ఇ', 'ి'], ee: ['ఈ', 'ీ'], u: ['ఉ', 'ు'], oo: ['ఊ', 'ూ'],
    e: ['ఏ', 'ే'], o: ['ఓ', 'ో'], ai: ['ఐ', 'ై'], au: ['ఔ', 'ౌ'] };
  const VOW = { a: 'a', aa: 'aa', A: 'aa', i: 'i', ii: 'ee', ee: 'ee', I: 'ee', u: 'u', uu: 'oo', oo: 'oo', U: 'oo',
    e: 'e', E: 'e', o: 'o', O: 'o', ai: 'ai', au: 'au' };
  const C2 = { kh: 'ఖ', gh: 'ఘ', ch: 'చ', jh: 'ఝ', Th: 'ఠ', Dh: 'ఢ', th: 'థ', dh: 'ధ', ph: 'ఫ', bh: 'భ', sh: 'శ', Sh: 'ష', ny: 'ఞ', jn: 'జ్ఞ' };
  const C1 = { k: 'క', g: 'గ', c: 'చ', j: 'జ', T: 'ట', D: 'డ', N: 'ణ', t: 'త', d: 'ద', n: 'న', p: 'ప', b: 'బ', m: 'మ', y: 'య',
    r: 'ర', l: 'ల', v: 'వ', w: 'వ', s: 'స', h: 'హ', L: 'ళ', S: 'ష', f: 'ఫ', q: 'క', z: 'జ', R: 'ర' };
  const STOP = new Set(['k', 'kh', 'g', 'gh', 'c', 'ch', 'chh', 'j', 'jh', 'T', 'Th', 'D', 'Dh', 't', 'th', 'd', 'dh', 'p', 'ph', 'b', 'bh', 's', 'sh', 'S', 'Sh', 'h']);

  function tokenize(s) {
    const out = [];
    for (let i = 0; i < s.length;) {
      const t3 = s.substr(i, 3), t2 = s.substr(i, 2), c = s[i];
      if (t3 === 'ksh') { out.push({ c: 'క్ష', lat: 'k' }); i += 3; }
      else if (t3 === 'chh') { out.push({ c: 'ఛ', lat: 'chh' }); i += 3; }
      else if (VOW[t2] && t2.length === 2) { out.push({ v: VOW[t2] }); i += 2; }
      else if (C2[t2]) { out.push({ c: C2[t2], lat: t2 }); i += 2; }
      else if (VOW[c]) { out.push({ v: VOW[c], short: c === 'a', raw: c }); i++; }
      else if (C1[c]) { out.push({ c: C1[c], lat: c, nas: c === 'n' || c === 'm', m: c === 'm' }); i++; }
      else if (c === 'M') { out.push({ x: 'ం' }); i++; }
      else if (c === 'H') { out.push({ x: 'ః' }); i++; }
      else { out.push({ x: c }); i++; }
    }
    return out;
  }

  function toTelugu(raw, opt = {}) {
    if (!raw) return '';
    let s = raw;
    if (s === s.toUpperCase() || /^[A-Z][a-z]*$/.test(s)) s = s.toLowerCase();   // "Sri", "SRI" -> sri
    const toks = tokenize(s);
    let out = '', pc = false;
    toks.forEach((t, k) => {
      if (t.c) {
        const next = toks[k + 1], prev = toks[k - 1];
        if (t.nas && !pc && k > 0 && next && next.c && STOP.has(next.lat)) { out += 'ం'; return; }   // tambola -> తంబోలా
        if (t.m && !pc && k === toks.length - 1 && prev && (prev.v || prev.x)) { out += 'ం'; return; } // ...nama[m] -> ం
        if (pc) out += '్';
        out += t.c; pc = true;
      } else if (t.v) {
        let key = t.v;
        const pair = (opt.short && key === 'e') ? ['ఎ', 'ె'] : (opt.short && key === 'o') ? ['ఒ', 'ొ'] : V[key];
        out += pc ? pair[1] : pair[0]; pc = false;
      } else { out += t.x; pc = false; }
    });
    if (pc) out += '్';
    const last = toks[toks.length - 1], before = toks[toks.length - 2];
    if (opt.longA && last && last.v === 'a' && before && before.c) out += 'ా';
    return out;
  }

  const lookup = raw => DICT.get(norm(raw));

  // candidate Telugu spellings for the word being typed
  function suggest(raw) {
    if (!raw) return [];
    const res = [], add = t => { if (t && !res.includes(t)) res.push(t); };
    add(lookup(raw));
    add(toTelugu(raw)); add(toTelugu(raw, { longA: true })); add(toTelugu(raw, { short: true }));
    const k = norm(raw);
    LIST.filter(w => w.key.startsWith(k) && w.key !== k).sort((a, b) => a.key.length - b.key.length).slice(0, 4).forEach(w => add(w.te));
    return res.slice(0, 6);
  }

  // whole text, word by word (used when pasting English text)
  function transliterateText(text) {
    return text.replace(/[A-Za-z]+/g, w => lookup(w) || toTelugu(w));
  }

  const api = { norm, toTelugu, lookup, suggest, transliterateText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TeluguInput = api;
})(typeof window !== 'undefined' ? window : globalThis);
