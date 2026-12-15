// Many PDFs keep a hidden text layer that is scrambled (vowel signs and conjunct pieces out of order) but still
// contains the right CONSONANTS in the right order. OCR reads the page picture. When both agree on a word's
// consonants, the word is very probably spelled correctly; when they disagree, OCR probably misread it.
// Measured on two real Word-exported PDFs: caught 8 of 10 known misreads and kept 73% of the words.
// The letter ర is ignored on both sides because the scrambled layer often loses the ్ర piece.
function skeleton(text) {
  return Array.from(String(text || '').normalize('NFC')).filter(ch => {
    const c = ch.codePointAt(0);
    return ((c >= 0x0C15 && c <= 0x0C39) || (c >= 0x0C58 && c <= 0x0C5A)) && c !== 0x0C30;
  }).join('');
}

// ocrText = words separated by spaces. layerText = the PDF's own text. Returns { text, checked, kept, total }.
// If fewer than minKeep words are confirmed, nothing is dropped (checked = false).
function confirmWithLayer(ocrText, layerText, minKeep = 100) {
  const stream = String(layerText || '').split(/\r?\n/).map(skeleton).join('|');
  const words = String(ocrText || '').split(/\s+/).filter(Boolean);
  const kept = words.filter(word => {
    const s = skeleton(word);
    return s.length < 3 || stream.includes(s);
  });
  const use = kept.length >= minKeep;
  return { text: (use ? kept : words).join(' '), checked: use, kept: kept.length, total: words.length };
}

module.exports = { skeleton, confirmWithLayer };
