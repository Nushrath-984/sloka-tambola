// Reads one uploaded file and returns its text. Used by the app (main.js) AND by tools/debug-extract.js,
// so the debug report always shows exactly what the app does.
const fs = require('fs');
const path = require('path');
const renderPdfPage = require('./pdf-text');
const { pdfOcrReason } = require('./pdf-source');
const { extractPdfText } = require('./pdf-ocr');
const Core = require('./tambola');
const { confirmWithLayer } = require('./layer-check');

function cellText(v) {
  if (v == null || v instanceof Date) return '';
  if (typeof v !== 'object') return String(v);
  if (v.richText) return v.richText.map(t => t.text).join('');
  if (v.text != null) return String(v.text);
  if (v.result != null) return String(v.result);
  return '';
}

// Reads a text file. Handles UTF-8 and UTF-16 (Notepad "Unicode") files.
async function readTextFile(p) {
  const buf = await fs.promises.readFile(p);
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE)
    return buf.subarray(2, 2 + ((buf.length - 2) & ~1)).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
    const swapped = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1)));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

function createReader({ tessdataDir }) {
  let pdfOcrQueue = Promise.resolve();

  // OCR is heavy, so only one PDF is OCR-ed at a time (the page workers inside it already run in parallel)
  function runPdfOcr(data, onProgress) {
    const task = pdfOcrQueue.then(() => extractPdfText(data, tessdataDir, onProgress));
    pdfOcrQueue = task.catch(() => {});
    return task;
  }

  async function readOne(p, onProgress = () => {}) {
    const ext = path.extname(p).toLowerCase();
    if (['.txt', '.csv', '.md', '.text'].includes(ext))
      return await readTextFile(p);
    if (ext === '.pdf') {
      const pdf = require('pdf-parse/lib/pdf-parse.js');
      const data = await fs.promises.readFile(p);
      onProgress({ stage: 'pdf-text' });
      const started = Date.now();
      const pages = [];
      const parsed = await pdf(data, {
        pagerender: pageData => renderPdfPage(pageData).then(t => { pages.push(t); return t; })
      });
      let text = parsed.text || '';
      const reason = pdfOcrReason(text);
      const info = { pages: parsed.numpages, reason };
      let warning = '';
      if (reason) {
        const ocr = await runPdfOcr(data, onProgress);
        text = ocr.text;
        let usable = ocr.candidateCount;
        Object.assign(info, { mode: 'OCR', ocrPagesRead: ocr.pagesRead, ocrWords: ocr.candidateCount });
        // the scrambled text layer still has the right consonants: keep only OCR words that it confirms
        if (/scrambled/.test(reason)) {
          const checked = confirmWithLayer(text, parsed.text);
          Object.assign(info, { layerChecked: checked.checked, layerConfirmed: checked.kept });
          if (checked.checked) { text = checked.text; usable = checked.kept; }
        }
        if (usable < 100) {
          warning = `This PDF provided ${usable} usable words; words from other uploaded files will be combined.`;
        } else {
          warning = 'Words were read from the visible PDF pages using offline OCR' +
            (info.layerChecked ? ' and confirmed against the PDF text' : '') + '. Review the sheet against the source.';
        }
      } else {
        // the text layer is trustworthy: remove page headers/footers that repeat on every page
        if (pages.length) text = Core.stripPageHeaders(pages);
        info.mode = 'text layer';
        warning = 'Words were extracted from the PDF text layer without OCR. Review the sheet against the source.';
      }
      if (!/[\p{L}\p{M}]/u.test(text)) {
        warning += ' No readable words were found. Use a clear PDF scan or a text-based PDF/TXT/DOCX source.';
      }
      info.seconds = (Date.now() - started) / 1000;
      return { text, warning, info };
    }
    if (ext === '.docx') {
      const mammoth = require('mammoth');
      return (await mammoth.extractRawText({ path: p })).value;
    }
    if (ext === '.xlsx') {
      const ExcelJS = require('exceljs');
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(p);
      const out = [];
      wb.eachSheet(ws => ws.eachRow(row => row.eachCell(c => {
        const t = cellText(c.value).trim();
        if (t) out.push(t);
      })));
      return out.join('\n');
    }
    throw new Error('Unsupported file type (' + (ext || 'none') + ')');
  }

  return { readOne };
}

module.exports = { createReader };
