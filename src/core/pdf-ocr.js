const path = require('path');
const os = require('os');
const { createCanvas } = require('@napi-rs/canvas');
const { createWorker } = require('tesseract.js');
const pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
const Core = require('./tambola');

const WORD_CONFIDENCE = 65;
const MAX_PIXELS = 18000000;
const SHORT_TELUGU_WORDS = new Set([
  'ఓం', 'శ్రీ', 'నమః', 'నమో', 'శివ', 'హరి', 'గురు', 'దేవి', 'రామ', 'అమ్మ', 'అంబా', 'సాయి', 'జయ', 'ఉమ'
]);

function normalizeOcrWord(value) {
  return String(value || '').replace(/[^\u0C00-\u0C7F\u200C\u200D]/gu, '').normalize('NFC');
}

function isCompleteTeluguWord(word) {
  if (!word || !/^[\u0C00-\u0C7F\u200C\u200D]+$/u.test(word)) return false;
  if (Core.teluguProblem(word)) return false;
  const letters = (word.match(/\p{L}/gu) || []).length;
  return letters >= 4 || SHORT_TELUGU_WORDS.has(word);
}

function parseOcrTsv(tsv, minConfidence = WORD_CONFIDENCE) {
  const lines = new Map();
  const words = new Map();
  let skippedWords = 0;

  // A hyphen between parts of a compound (ఉద్యద్భాను-సహస్రాభా) separates different words. Joining them made
  // very long fake words, so each part becomes its own word and gets its share of the box.
  const rows = [];
  for (const row of String(tsv || '').split(/\r?\n/).slice(1)) {
    const c = row.split('\t');
    if (c[0] !== '5' || !c[11]) continue;
    const parts = String(c[11]).split(/[-\u2010-\u2015\u2212]+/u).filter(part => /[\u0C00-\u0C7F]/u.test(part));
    if (parts.length <= 1) { rows.push(c); continue; }
    const left = Number(c[6]), width = Number(c[8]);
    const total = parts.reduce((n, part) => n + part.length, 0);
    let x = left;
    for (const part of parts) {
      const w = Math.round(width * part.length / total);
      const copy = c.slice(); copy[11] = part; copy[6] = String(x); copy[8] = String(w);
      rows.push(copy); x += w;
    }
  }
  for (const columns of rows) {

    const word = normalizeOcrWord(columns[11]);
    const confidence = Number(columns[10]);
    if (!word) continue;
    if (!Number.isFinite(confidence) || confidence < minConfidence) {
      skippedWords++;
      continue;
    }
    if (!isCompleteTeluguWord(word)) {
      skippedWords++;
      continue;
    }
    const lineKey = columns.slice(2, 5).join(':');
    if (!lines.has(lineKey)) lines.set(lineKey, []);
    lines.get(lineKey).push(word);
    const key = word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
    const candidate = words.get(key);
    if (candidate) {
      candidate.occurrences++;
      candidate.totalConfidence += confidence;
      candidate.regions.push({
        left: Number(columns[6]),
        top: Number(columns[7]),
        width: Number(columns[8]),
        height: Number(columns[9])
      });
    } else {
      words.set(key, {
        word,
        totalConfidence: confidence,
        occurrences: 1,
        regions: [{
          left: Number(columns[6]),
          top: Number(columns[7]),
          width: Number(columns[8]),
          height: Number(columns[9])
        }]
      });
    }
  }

  return {
    text: Array.from(lines.values(), words => words.join(' ')).join('\n'),
    skippedWords,
    rankedWords: Array.from(words.values(), candidate => ({
      word: candidate.word,
      confidence: candidate.totalConfidence / candidate.occurrences,
      occurrences: candidate.occurrences,
      regions: candidate.regions
    }))
  };
}

function shouldRunSecondOcrPass(parsed) {
  const candidates = parsed.rankedWords || [];
  const wordCount = candidates.reduce((total, candidate) => total + candidate.occurrences, 0);
  if (wordCount < 20 || candidates.length < 12) return true;

  const confidence = candidates.reduce(
    (total, candidate) => total + candidate.confidence * candidate.occurrences, 0
  ) / wordCount;
  return confidence < 88 || parsed.skippedWords > wordCount * 0.2;
}

function selectTopOcrWords(candidates, limit = Infinity) {
  const unique = new Map();
  for (const candidate of candidates) {
    const key = candidate.word.normalize('NFC').replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
    const existing = unique.get(key);
    if (existing) {
      existing.occurrences += candidate.occurrences;
      existing.totalConfidence += candidate.confidence * candidate.occurrences;
    } else {
      unique.set(key, {
        ...candidate,
        totalConfidence: candidate.confidence * candidate.occurrences
      });
    }
  }
  return Array.from(unique.values(), candidate => ({
    ...candidate,
    confidence: candidate.totalConfidence / candidate.occurrences
  }))
    .sort((a, b) =>
      (b.confidence + Math.min(8, Math.log2(b.occurrences + 1) * 2)) -
      (a.confidence + Math.min(8, Math.log2(a.occurrences + 1) * 2))
    )
    .slice(0, limit)
    .map(candidate => candidate.word);
}

function matchOcrPasses(firstPass, secondPass) {
  const secondByWord = new Map(secondPass.map(candidate => [
    candidate.word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase(),
    candidate
  ]));
  const matched = firstPass.flatMap(candidate => {
    const match = secondByWord.get(candidate.word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase());
    if (!match) return [];
    return [{
      word: candidate.word,
      confidence: (candidate.confidence + match.confidence) / 2,
      occurrences: Math.min(candidate.occurrences, match.occurrences),
      regions: candidate.regions || []
    }];
  });
  const incomplete = new Set();
  const corrected = [];
  for (const first of firstPass) {
    for (const second of secondPass) {
      if (first.word === second.word || !hasSameRegion(first, second)) continue;
      const a = first.word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
      const b = second.word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
      if (a.startsWith(b) && a.length > b.length) {
        incomplete.add(b);
        corrected.push({ word: first.word, confidence: (first.confidence + second.confidence) / 2, occurrences: 1 });
      } else if (b.startsWith(a) && b.length > a.length) {
        incomplete.add(a);
        corrected.push({ word: second.word, confidence: (first.confidence + second.confidence) / 2, occurrences: 1 });
      }
    }
  }
  const filteredMatches = matched.filter(candidate =>
    !incomplete.has(candidate.word.replace(/[\u200c\u200d]/g, '').toLocaleLowerCase())
  );
  return [...filteredMatches, ...corrected];
}

function hasSameRegion(a, b) {
  if (!a.regions?.length || !b.regions?.length) return false;
  return a.regions.some(left => b.regions.some(right => {
    const width = Math.max(0, Math.min(left.left + left.width, right.left + right.width) - Math.max(left.left, right.left));
    const height = Math.max(0, Math.min(left.top + left.height, right.top + right.height) - Math.max(left.top, right.top));
    const intersection = width * height;
    const smaller = Math.min(left.width * left.height, right.width * right.height);
    return smaller > 0 && intersection / smaller >= 0.6;
  }));
}

// ---- how the pages are read (settings measured on test pages, see notes in the chat) ----
// Scale 3 = about 216 DPI. Scale 2 missed words on 150 DPI scans; scale 4 was slower with no gain.
const OCR_SCALE = 3;
const OCR_WORKERS = Math.max(1, Math.min(3, Math.floor(os.cpus().length / 2)));
const TARGET_WORDS = 400;   // stop reading pages once this many different words have been found
const MAX_PAGES = 60;       // never read more pages than this from one PDF

// Page order that spreads over the whole book (page 1, then far apart pages) so the words
// are not all taken from the first few pages.
function spreadOrder(n) {
  const seen = new Set();
  const order = [];
  for (let i = 0; order.length < n && i < n * 50; i++) {
    const page = Math.floor(((i * 0.6180339887498949) % 1) * n) + 1;
    if (!seen.has(page)) { seen.add(page); order.push(page); }
  }
  for (let page = 1; page <= n; page++) if (!seen.has(page)) order.push(page);
  return order;
}

async function extractPdfText(buffer, modelDirectory, onProgress = () => {}, options = {}) {
  const targetWords = options.targetWords || TARGET_WORDS;
  const workerCount = options.workers || OCR_WORKERS;
  const pdfjs = await pdfjsPromise;
  const document = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true
  }).promise;
  const pagesInFile = document.numPages;
  const pageList = spreadOrder(pagesInFile).slice(0, options.maxPages || MAX_PAGES);
  const totalPages = pageList.length;
  const keyOf = word => word.normalize('NFC').replace(/[\u200c\u200d]/g, '').toLocaleLowerCase();
  const workers = [];
  const candidates = [];
  const found = new Set();
  const pageHits = new Map();   // word -> the pages it was seen on
  let skippedWords = 0;
  let nextIndex = 0;
  let donePages = 0;
  let failedPages = 0;
  let lastError = null;

  async function readPage(worker, pageNumber) {
    const page = await document.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(OCR_SCALE, Math.sqrt(
      MAX_PIXELS / (baseViewport.width * baseViewport.height)
    ));
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const canvasFactory = {
      create(width, height) {
        const internalCanvas = createCanvas(width, height);
        return { canvas: internalCanvas, context: internalCanvas.getContext('2d') };
      },
      reset(entry, width, height) {
        entry.canvas.width = width;
        entry.canvas.height = height;
        entry.context = entry.canvas.getContext('2d');
      },
      destroy(entry) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
        entry.canvas = null;
        entry.context = null;
      }
    };

    try {
      await page.render({
        canvasContext: canvas.getContext('2d'),
        viewport,
        canvasFactory
      }).promise;
      const image = canvas.toBuffer('image/png');
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      const firstResult = await worker.recognize(image, {}, { tsv: true });
      const firstPass = parseOcrTsv(firstResult.data.tsv);
      skippedWords += firstPass.skippedWords;

      let pageWords;
      if (shouldRunSecondOcrPass(firstPass)) {
        await worker.setParameters({ tessedit_pageseg_mode: '3' });
        const secondResult = await worker.recognize(image, {}, { tsv: true });
        const secondPass = parseOcrTsv(secondResult.data.tsv);
        skippedWords += secondPass.skippedWords;
        pageWords = matchOcrPasses(firstPass.rankedWords, secondPass.rankedWords);
      } else {
        pageWords = firstPass.rankedWords.filter(candidate => candidate.confidence >= 88);
      }
      for (const candidate of pageWords) {
        const key = keyOf(candidate.word);
        found.add(key);
        let pages = pageHits.get(key);
        if (!pages) pageHits.set(key, pages = new Set());
        pages.add(pageNumber);
      }
      candidates.push(...pageWords);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
  }

  try {
    onProgress({ stage: 'ocr-loading', totalPages });
    for (let i = 0; i < Math.min(workerCount, totalPages); i++) {
      workers.push(await createWorker('tel', 1, {
        langPath: modelDirectory,
        gzip: false,
        cacheMethod: 'none'
      }));
    }
    onProgress({ stage: 'ocr-ready', totalPages });

    await Promise.all(workers.map(async worker => {
      while (found.size < targetWords && nextIndex < totalPages) {
        const pageNumber = pageList[nextIndex++];
        try {
          await readPage(worker, pageNumber);
        } catch (error) {
          failedPages++;     // one bad page must not stop the whole file
          lastError = error;
        }
        donePages++;
        onProgress({ stage: 'ocr-page', pageNumber: donePages, totalPages });
      }
    }));
    if (failedPages && failedPages === donePages) throw lastError;
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
    await document.destroy();
  }

  // a word seen on most pages is a page header or footer, not part of the sloka text
  let kept = candidates;
  if (donePages - failedPages >= 4) {
    const limit = Math.ceil((donePages - failedPages) * 0.7);
    kept = candidates.filter(candidate => (pageHits.get(keyOf(candidate.word))?.size || 0) < limit);
  }

  const words = selectTopOcrWords(kept);
  return {
    text: words.join(' '),
    candidateCount: words.length,
    skippedWords,
    pagesRead: donePages,
    pagesInFile
  };
}

module.exports = {
  extractPdfText, parseOcrTsv, shouldRunSecondOcrPass, selectTopOcrWords, matchOcrPasses, hasSameRegion
};
