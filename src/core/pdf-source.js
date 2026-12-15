const Core = require('./tambola');

// Returns '' when the PDF's own text can be trusted, otherwise the reason OCR is needed.
function pdfOcrReason(text) {
  const source = String(text || '');
  if (!/[\p{L}\p{M}]/u.test(source)) return 'the PDF has no readable text (scanned pages)';
  if (/[\u0000\uFFFD\uE000-\uF8FF]/u.test(source)) return 'the text layer has damaged characters';
  if (looksLikeLegacyFontText(source)) return 'the PDF uses an old non-Unicode Telugu font';
  if (looksLikeScrambledTeluguLayer(source)) return 'the text layer is scrambled (glyph order from a Word export)';
  return '';
}

function needsPdfOcr(text) {
  return Boolean(pdfOcrReason(text));
}

// Old non-Unicode Telugu fonts give "letters" such as Þ Û à, or Telugu words with Latin letters inside.
// Such text looks readable but is wrong, so the PDF must be read with OCR instead.
function looksLikeLegacyFontText(source) {
  const letters = (source.match(/\p{L}/gu) || []).length;
  if (!letters) return false;
  const accented = (source.match(/[\u00C0-\u00FF]/g) || []).length;
  if (accented / letters >= 0.15) return true;
  const tokens = source.split(/\s+/).filter(Boolean);
  const mixed = tokens.filter(t => /\p{Script=Telugu}/u.test(t) && /\p{Script=Latin}/u.test(t)).length;
  return tokens.length > 0 && mixed / tokens.length >= 0.05;
}

// Many Telugu PDFs (for example Word exports) keep a hidden text layer in glyph order, so vowel signs and
// conjunct pieces are scrambled even though every character is real Telugu. Clean Telugu text has about
// 0-3% malformed words; scrambled layers have 25-35%. The limit sits at 10% so a half-scrambled file is
// never trusted: a wrong "yes" only costs a few seconds of OCR, a wrong "no" puts garbage words on tickets.
const SCRAMBLED_LIMIT = 0.10;
function looksLikeScrambledTeluguLayer(source) {
  const { items, rejected } = Core.extractWithRejects(source, 'word', 'telugu');
  const total = items.length + rejected.length;
  return total >= 6 && rejected.length >= 2 && rejected.length / total >= SCRAMBLED_LIMIT;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { needsPdfOcr, pdfOcrReason, looksLikeScrambledTeluguLayer };
