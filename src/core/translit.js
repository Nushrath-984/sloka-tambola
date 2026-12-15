(function (root) {
  const TELUGU = {
    virama: '్',
    vowels: { 'అ': 'a', 'ఆ': 'ā', 'ఇ': 'i', 'ఈ': 'ī', 'ఉ': 'u', 'ఊ': 'ū', 'ఋ': 'ṛ', 'ౠ': 'ṝ', 'ఎ': 'e', 'ఏ': 'e', 'ఐ': 'ai', 'ఒ': 'o', 'ఓ': 'o', 'ఔ': 'au' },
    matras: { 'ా': 'ā', 'ి': 'i', 'ీ': 'ī', 'ు': 'u', 'ూ': 'ū', 'ృ': 'ṛ', 'ౄ': 'ṝ', 'ె': 'e', 'ే': 'e', 'ై': 'ai', 'ొ': 'o', 'ో': 'o', 'ౌ': 'au' },
    cons: { 'క': 'k', 'ఖ': 'kh', 'గ': 'g', 'ఘ': 'gh', 'ఙ': 'ṅ', 'చ': 'c', 'ఛ': 'ch', 'జ': 'j', 'ఝ': 'jh', 'ఞ': 'ñ', 'ట': 'ṭ', 'ఠ': 'ṭh', 'డ': 'ḍ', 'ఢ': 'ḍh', 'ణ': 'ṇ', 'త': 't', 'థ': 'th', 'ద': 'd', 'ధ': 'dh', 'న': 'n', 'ప': 'p', 'ఫ': 'ph', 'బ': 'b', 'భ': 'bh', 'మ': 'm', 'య': 'y', 'ర': 'r', 'ఱ': 'ṟ', 'ల': 'l', 'వ': 'v', 'శ': 'ś', 'ష': 'ṣ', 'స': 's', 'హ': 'h', 'ళ': 'ḷ' },
    signs: { 'ం': 'ṃ', 'ః': 'ḥ', 'ఁ': 'm̐' }
  };

  const DEVANAGARI = {
    virama: '्',
    vowels: { 'अ': 'a', 'आ': 'ā', 'इ': 'i', 'ई': 'ī', 'उ': 'u', 'ऊ': 'ū', 'ऋ': 'ṛ', 'ॠ': 'ṝ', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' },
    matras: { 'ा': 'ā', 'ि': 'i', 'ी': 'ī', 'ु': 'u', 'ू': 'ū', 'ृ': 'ṛ', 'ॄ': 'ṝ', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' },
    cons: { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ṅ', 'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ñ', 'ट': 'ṭ', 'ठ': 'ṭh', 'ड': 'ḍ', 'ढ': 'ḍh', 'ण': 'ṇ', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'ś', 'ष': 'ṣ', 'स': 's', 'ह': 'h', 'ळ': 'ḷ' },
    signs: { 'ं': 'ṃ', 'ः': 'ḥ', 'ँ': 'm̐' }
  };

  // first letter of the next consonant -> nasal that precedes it
  const NASAL = { k: 'ṅ', g: 'ṅ', c: 'ñ', j: 'ñ', 'ṭ': 'ṇ', 'ḍ': 'ṇ', t: 'n', d: 'n', p: 'm', b: 'm' };

  function table(text) {
    if (/[\u0C00-\u0C7F]/.test(text)) return TELUGU;
    if (/[\u0900-\u097F]/.test(text)) return DEVANAGARI;
    return null;
  }

  // Telugu / Devanagari -> roman letters with diacritics. Other text returns ''.
  function toRoman(text) {
    const t = table(text);
    if (!t) return '';
    const chars = Array.from(text.normalize('NFC'));
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === '\u200c' || ch === '\u200d') continue;
      if (t.cons[ch] !== undefined) {
        out += t.cons[ch];
        const nx = chars[i + 1];
        if (nx === t.virama) i++;
        else if (t.matras[nx] !== undefined) { out += t.matras[nx]; i++; }
        else out += 'a';
      } else if (t.vowels[ch] !== undefined) out += t.vowels[ch];
      else if (t.signs[ch] !== undefined) {
        // anusvara before a consonant group takes that group's nasal (kuṇḍalinī, kadamba)
        const nxt = t.cons[chars[i + 1]];
        out += ((ch === 'ం' || ch === 'ं') && nxt && NASAL[nxt[0]]) || t.signs[ch];
      }
      else if (ch === t.virama) continue;
      else if (/[\p{L}\p{M}]/u.test(ch)) continue;
      else out += ch;
    }
    return out.replace(/\s+/g, ' ').trim().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
  }

  const api = { toRoman };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Translit = api;
})(typeof window !== 'undefined' ? window : globalThis);
