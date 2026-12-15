(function (root) {
  const PER_TICKET = 15; // 3 rows x 5 columns

  const SCRIPT_RE = {
    any: null,
    telugu: /\p{Script=Telugu}/u,
    devanagari: /\p{Script=Devanagari}/u,
    latin: /\p{Script=Latin}/u
  };
  const SHORT_WORDS = new Set([
    'శ్రీ', 'ఓం', 'ఓమ్', 'నమః', 'నమో', 'హరి', 'శివ', 'రామ', 'గురు', 'దేవి',
    'श्री', 'ॐ', 'ओम्', 'नमः', 'नमो', 'हरि', 'शिव', 'राम', 'गुरु', 'देवी',
    'sri', 'shri', 'om', 'aum', 'namah', 'namo', 'hari', 'shiva', 'rama', 'guru', 'devi'
  ]);
  const FILLER_WORDS = new Set([
    'మరియు', 'యొక్క', 'నుండి', 'కోసం', 'లోని', 'కూడా', 'అయితే', 'అది', 'ఇది', 'వారు',
    'నేను', 'మేము', 'మీరు', 'అతను', 'ఆమె', 'ఉంది', 'ఉన్నారు', 'కాని', 'కానీ',
    'का', 'की', 'के', 'को', 'से', 'में', 'पर', 'और', 'यह', 'वह', 'है', 'हैं',
    'the', 'and', 'for', 'with', 'from', 'this', 'that', 'these', 'those',
    'are', 'was', 'were', 'has', 'have', 'had', 'not', 'but', 'you', 'your',
    // small Sanskrit particles that appear in every sloka but are not words worth calling out
    'అపి', 'ఏవ', 'ఇతి', 'ఇవ', 'తథా', 'యథా', 'సః', 'యః', 'తత్', 'యత్', 'కిం', 'చైవ', 'వై',
    'ఏవం', 'అథ', 'తదా', 'యదా', 'అత్ర', 'తత్ర', 'యత్ర', 'ఇదం', 'ఏతత్', 'ఇహ'
  ]);

  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Key used to detect repeats (ignores case and invisible joiners)
  function key(w) {
    return w.normalize('NFC').replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
  }

  // ---- Telugu word structure check ----
  // A real Telugu word never starts with a vowel sign / virama / anusvara, never ends with a virama,
  // and every vowel sign or virama must sit right after a consonant. OCR and broken PDF text often
  // break these rules, so such words are rejected instead of reaching the word sheet.
  function teluguKind(c) {
    if ((c >= 0x0C15 && c <= 0x0C39) || (c >= 0x0C58 && c <= 0x0C5A)) return 'C';          // consonant
    if ((c >= 0x0C3E && c <= 0x0C44) || (c >= 0x0C46 && c <= 0x0C48) ||
        (c >= 0x0C4A && c <= 0x0C4C) || c === 0x0C55 || c === 0x0C56 ||
        c === 0x0C62 || c === 0x0C63) return 'S';                                          // vowel sign
    if (c === 0x0C4D) return 'V';                                                          // virama
    if (c >= 0x0C00 && c <= 0x0C04) return 'M';                                            // anusvara, visarga ...
    if ((c >= 0x0C05 && c <= 0x0C14) || c === 0x0C60 || c === 0x0C61 || c === 0x0C3D) return 'I'; // independent vowel, avagraha
    return '?';
  }

  // Sanskrit words such as శ్రీమత్ జగత్ భగవాన్ మనస్ పునర్ అహమ్ really do end with a virama (halant).
  // A final virama is accepted after these consonants, or when the writer marked it with a joiner (త్‌).
  const HAL_FINAL = new Set([0x0C15, 0x0C17, 0x0C1F, 0x0C24, 0x0C26, 0x0C28, 0x0C2A, 0x0C2E, 0x0C30, 0x0C32, 0x0C37, 0x0C38]);

  // Returns '' when the word is well formed, otherwise a short reason.
  function teluguProblem(word) {
    const nfc = String(word).normalize('NFC');
    const markedHalant = /\u0C4D[\u200c\u200d]+$/u.test(nfc);
    const cps = Array.from(nfc.replace(/[\u200c\u200d]/g, ''), ch => ch.codePointAt(0));
    if (!cps.length) return 'empty word';
    if (cps.length > 30) return 'too long to be one word';
    const k = cps.map(teluguKind);
    if (k.includes('?')) return 'has a letter that is not Telugu';
    if (k[0] === 'S' || k[0] === 'V' || k[0] === 'M') return 'starts with a vowel sign, virama or anusvara';
    if (k[k.length - 1] === 'V' && !markedHalant && !HAL_FINAL.has(cps[cps.length - 2])) return 'ends with a virama';
    let stacked = 0;
    for (let i = 1; i < k.length; i++) {
      const prev = k[i - 1], cur = k[i];
      if (cur === 'I' && cps[i] !== 0x0C3D) return 'a vowel letter inside a word';
      stacked = (cur === 'C' && prev === 'V') ? stacked + 1 : (cur === 'V' ? stacked : 0);
      if (stacked >= 3) return 'four or more joined consonants';
      if (cur === 'S' && prev !== 'C') return 'vowel sign is not after a consonant';
      if (cur === 'V' && prev !== 'C') return 'virama is not after a consonant';
      if (prev === 'V' && cur !== 'C') return 'virama is not followed by a consonant';
      if (cur === 'M' && prev !== 'C' && prev !== 'S' && prev !== 'I') return 'anusvara/visarga is misplaced';
    }
    return '';
  }

  // mode: 'word' = every word is an item, 'line' = every line / nama is an item
  // script: 'any' | 'telugu' | 'devanagari' | 'latin'
  // Returns unique items of ONE file.
  function extractWithRejects(text, mode = 'word', script = 'any') {
    const clean = (text || '').normalize('NFC');
    let items;
    if (mode === 'line') {
      items = clean
        .split(/[\n\r।॥|;]+/)
        .map(s => s.replace(/[\p{N}\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim());
    } else {
      items = (clean.match(/[\p{L}\p{M}\u200c\u200d]+/gu) || [])
        .map(s => s.replace(/^[\u200c\u200d]+|[\u200c\u200d]+$/g, ''));
    }
    const need = SCRIPT_RE[script] || null;
    const seen = new Set();
    const rejected = [];
    const rejectedWords = new Set();
    const kept = items.filter(w => {
      if (mode === 'line' && Array.from(w).length < 3) return false;
      if (need && !need.test(w)) return false;
      if (mode === 'word' && SCRIPT_RE.telugu.test(w)) {
        const why = teluguProblem(w);
        if (why) {
          if (!rejectedWords.has(w)) {
            rejectedWords.add(w);
            rejected.push({ word: w, why });
          }
          return false;
        }
      }
      const k = key(w);
      if (mode === 'word') {
        const letters = (w.match(/\p{L}/gu) || []).length;
        if (letters < 2 && !SHORT_WORDS.has(k)) return false;
        if (FILLER_WORDS.has(k)) return false;
      }
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { items: kept, rejected };
  }

  function rankItems(text, mode = 'word', script = 'any') {
    const items = extractItems(text, mode, script);
    if (mode !== 'word' || items.length < 2) return items;

    const counts = new Map();
    const tokens = String(text || '').normalize('NFC').match(/[\p{L}\p{M}\u200c\u200d]+/gu) || [];
    for (const token of tokens) {
      const k = key(token);
      counts.set(k, (counts.get(k) || 0) + 1);
    }

    // a word that is only the beginning of a longer word (కనక -> కనకధారా) is probably a cut-off piece
    const sortedKeys = items.map(key).sort();
    const fragments = new Set();
    for (let i = 0; i < sortedKeys.length - 1; i++) {
      const a = sortedKeys[i], b = sortedKeys[i + 1];
      if (b.length - a.length >= 2 && b.startsWith(a)) fragments.add(a);
    }

    // Best tambola words are 4 to 7 letters long. Very long words are usually joined compounds or
    // lines glued together by OCR, so they are ranked lower (index = number of letters).
    const LENGTH_SCORE = [0, 0, 3, 6, 7.5, 8.5, 8.5, 7, 5.5, 4, 3, 2];
    const score = word => {
      const k = key(word);
      const n = counts.get(k) || 1;
      const letters = (word.match(/\p{L}/gu) || []).length;
      let s = (letters < LENGTH_SCORE.length ? LENGTH_SCORE[letters] : 1) + Math.min(3, Math.log2(n + 1)) * 1.5;
      if (/[\u0C3E\u0C40\u0C42\u0C02\u0C03]$/u.test(k)) s += 1;   // typical nama endings: ా ీ ూ ం ః
      if (fragments.has(k)) s -= 2.5;                                  // cut-off piece of a longer word
      if (n >= 8 && n / tokens.length > 0.02) s -= 4;                  // refrain, header or filler
      return s;
    };
    return items
      .map((word, index) => ({ word, index, score: score(word) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map(entry => entry.word);
  }

  // Same as before: returns the unique, valid items of ONE file.
  function extractItems(text, mode = 'word', script = 'any') {
    return extractWithRejects(text, mode, script).items;
  }

  // lists = one array of items per uploaded file.
  // equalShare = true  -> take words from every file in turn (fair to small files)
  // equalShare = false -> mix everything together and pick at random
  // Returns [{ w, f }]  (f = index of the file the word came from), in random order.
  function pickBoard(lists, size, equalShare = true) {
    const pools = lists.map((list, f) => {
      const last = Math.max(1, list.length - 1);
      return list.map((w, index) => ({
        w, f,
        priority: Math.pow(Math.random(), 1 / (1 + 4 * (1 - index / last)))
      })).sort((a, b) => a.priority - b.priority);
    });
    const seen = new Set();
    const board = [];
    const take = pool => {
      while (pool.length) {
        const p = pool.pop();
        const k = key(p.w);
        if (!seen.has(k)) { seen.add(k); board.push(p); return true; }
      }
      return false;
    };
    if (equalShare) {
      while (board.length < size && pools.some(p => p.length)) {
        for (const pool of pools) {
          if (board.length >= size) break;
          take(pool);
        }
      }
    } else {
      const all = pools.flat().sort((a, b) => a.priority - b.priority);
      while (board.length < size && all.length) take(all);
    }
    if (board.length < size)
      throw new Error(`Only ${board.length} unique words are available but ${size} are needed. Add more files or change the filters.`);
    return shuffle(board);
  }

  // Returns { tickets, usage }. Each ticket = 15 DIFFERENT board indexes (0-based).
  // - no ticket is repeated
  // - every word is used about the same number of times
  function generateTickets(count, boardSize) {
    if (boardSize < PER_TICKET * 2) throw new Error('The board needs at least 30 words.');
    const usage = new Array(boardSize).fill(0);
    const seen = new Set();
    const tickets = [];
    let guard = 0;
    while (tickets.length < count) {
      if (++guard > count * 200 + 2000)
        throw new Error('Could not create that many different tickets. Increase the number of words on the board.');
      const idx = Array.from({ length: boardSize }, (_, i) => [usage[i] + Math.random() * 2.5, i])
        .sort((a, b) => a[0] - b[0])
        .slice(0, PER_TICKET)
        .map(x => x[1]);
      const sig = idx.slice().sort((a, b) => a - b).join(',');
      if (seen.has(sig)) continue;
      seen.add(sig);
      idx.forEach(i => usage[i]++);
      tickets.push(shuffle(idx));
    }
    return { tickets, usage };
  }

  // pages = array with the text of each PDF page. A line that appears on most pages (page header or
  // footer, with or without a page number) is removed so it cannot become a "word" on the tickets.
  function stripPageHeaders(pages) {
    const list = (pages || []).map(p => String(p || ''));
    if (list.length < 4) return list.join('\n');
    const norm = line => line.replace(/[\p{N}\s]+/gu, ' ').trim();
    const seenOn = new Map();
    list.forEach((page, p) => {
      for (const k of new Set(page.split(/\r?\n/).map(norm).filter(Boolean))) {
        let s = seenOn.get(k);
        if (!s) seenOn.set(k, s = new Set());
        s.add(p);
      }
    });
    const need = Math.max(3, Math.ceil(list.length * 0.6));
    const common = new Set([...seenOn].filter(([, s]) => s.size >= need).map(([k]) => k));
    return list.map(page => page.split(/\r?\n/).filter(line => !common.has(norm(line))).join('\n')).join('\n');
  }

  const api = { PER_TICKET, shuffle, key, teluguProblem, extractWithRejects, extractItems, rankItems, stripPageHeaders, pickBoard, generateTickets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
