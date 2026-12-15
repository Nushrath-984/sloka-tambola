const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createReader } = require('./src/core/read-file');

const LOGO = path.join(__dirname, 'assets', 'logo.png');
const { readOne } = createReader({ tessdataDir: path.join(__dirname, 'assets', 'tessdata') });

function revealSavedFile(filePath) {
  try {
    shell.showItemInFolder(filePath);
    return '';
  } catch (e) {
    return `The file was saved, but its folder could not be opened: ${e.message}`;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 980, minHeight: 680,
    title: 'Gnanapradayini Slokabhyasa Vedika - Tambola',
    icon: fs.existsSync(LOGO) ? LOGO : undefined,
    backgroundColor: '#fbf4e8',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
}

// ---------- reading uploaded files (the reading code is in src/core/read-file.js) ----------

ipcMain.handle('pick-files', async () => {
  const r = await dialog.showOpenDialog({
    title: 'Choose your files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'files', extensions: ['txt', 'pdf', 'docx', 'xlsx', 'csv', 'md'] },
      { name: 'All files', extensions: ['*'] }
    ]
  });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.handle('read-files', async (event, paths) => {
  const out = new Array(paths.length);
  const total = paths.length;
  let nextIndex = 0;
  let completed = 0;
  const report = progress => {
    if (!event.sender.isDestroyed()) event.sender.send('read-files-progress', progress);
  };
  report({ phase: 'start', total });
  async function readNext() {
    const i = nextIndex++;
    if (i >= total) return;
    const p = paths[i];
    const name = path.basename(p);
    report({ phase: 'file-start', completed, fileIndex: i, total, name });
    try {
      const r = await readOne(p, detail => report({ phase: 'detail', completed, total, name, ...detail }));
      out[i] = typeof r === 'string' ? { name, text: r } : { name, text: r.text, warning: r.warning };
    }
    catch (e) {
      out[i] = { name, text: '', error: e.message };
    }
    completed++;
    report({ phase: 'file-done', completed, total, name, error: Boolean(out[i].error) });
    await readNext();
  }
  await Promise.all(Array.from({ length: Math.min(total, 2) }, readNext));
  report({ phase: 'done', completed: total, total });
  return out;
});

// ---------- PDF export (same Chromium engine that made your sample PDF) ----------
ipcMain.handle('export-pdf', async (_e, { html, defaultName }) => {
  const r = await dialog.showSaveDialog({
    title: 'Save PDF', defaultPath: defaultName,
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePath) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tambola-'));
  if (fs.existsSync(LOGO)) fs.copyFileSync(LOGO, path.join(dir, 'logo.png'));
  fs.cpSync(path.join(__dirname, 'src', 'fonts'), path.join(dir, 'fonts'), { recursive: true });
  const file = path.join(dir, 'print.html');
  fs.writeFileSync(file, html, 'utf8');

  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  const warnings = [];
  try {
    await win.loadFile(file);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    const data = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
    fs.writeFileSync(r.filePath, data);
  } finally {
    try { win.destroy(); } catch (e) { warnings.push(`Could not close the temporary PDF window: ${e.message}`); }
    try { fs.rmSync(dir, { recursive: true, force: true }); }
    catch (e) { warnings.push(`Could not clean up temporary PDF files: ${e.message}`); }
  }
  const revealWarning = revealSavedFile(r.filePath);
  if (revealWarning) warnings.push(revealWarning);
  return { path: r.filePath, warning: warnings.join(' ') };
});

// ---------- Excel export ----------
ipcMain.handle('export-xlsx', async (_e, { title, footer, tickets, board, defaultName, color = '7A1030', info = [] }) => {
  const r = await dialog.showSaveDialog({
    title: 'Save Excel file', defaultPath: defaultName,
    filters: [{ name: 'Excel', extensions: ['xlsx'] }]
  });
  if (r.canceled || !r.filePath) return null;

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const FONT = 'Nirmala UI';
  const thin = { style: 'thin', color: { argb: 'FF' + color } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };

  const ws = wb.addWorksheet('Tickets', {
    pageSetup: {
      paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 }
    }
  });
  ws.columns = Array.from({ length: 5 }, () => ({ width: 26 }));

  let row = 1;
  tickets.forEach((t, i) => {
    ws.mergeCells(row, 1, row, 5);
    const h = ws.getCell(row, 1);
    h.value = `${title} — Ticket No: ${t.no}`;
    h.font = { name: FONT, bold: true, size: 14, color: { argb: 'FF' + color } };
    h.alignment = { horizontal: 'center', vertical: 'middle' };
    h.border = { bottom: thin };
    ws.getRow(row).height = 30;

    t.cells.forEach((cells, ri) => {
      const rr = row + 1 + ri;
      ws.getRow(rr).height = 50;
      cells.forEach((c, ci) => {
        const cell = ws.getCell(rr, ci + 1);
        cell.value = c.r
          ? { richText: [
              { text: c.w, font: { name: FONT, bold: true, size: 14 } },
              { text: '\n' + c.r, font: { name: FONT, size: 10, color: { argb: 'FF666666' } } }
            ] }
          : c.w;
        if (!c.r) cell.font = { name: FONT, bold: true, size: 14 };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = box;
      });
    });

    ws.mergeCells(row + 4, 1, row + 4, 5);
    const f = ws.getCell(row + 4, 1);
    f.value = footer;
    f.font = { name: FONT, bold: true, size: 10, color: { argb: 'FF' + color } };
    f.alignment = { horizontal: 'center' };

    row += 6; // 1 title + 3 rows + 1 footer + 1 gap
    if ((i + 1) % 2 === 0) ws.getRow(row - 1).addPageBreak(); // 2 tickets per page
  });

  const cs = wb.addWorksheet('Word Sheet');
  cs.columns = [{ header: 'No.', width: 7 }, { header: 'Word', width: 34 }, { header: 'Roman', width: 34 }];
  cs.getRow(1).font = { bold: true };
  board.forEach(b => cs.addRow([b.n, b.w, b.r || '']));
  cs.eachRow((rw, n) => { if (n > 1) rw.font = { name: FONT, size: 12 }; });

  if (info.length) {
    const ds = wb.addWorksheet('Details');
    ds.columns = [{ width: 22 }, { width: 70 }];
    info.forEach(([k, v]) => {
      const rw = ds.addRow([k, String(v)]);
      rw.getCell(1).font = { name: FONT, bold: true, color: { argb: 'FF' + color } };
      rw.getCell(2).font = { name: FONT };
      rw.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    });
  }

  await wb.xlsx.writeFile(r.filePath);
  return { path: r.filePath, warning: revealSavedFile(r.filePath) };
});

// ---------- history: kept on this computer ----------
const hdir = () => {
  const d = path.join(app.getPath('userData'), 'history');
  fs.mkdirSync(path.join(d, 'sources'), { recursive: true });
  fs.mkdirSync(path.join(d, 'games'), { recursive: true });
  return d;
};
function readIndex() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(hdir(), 'index.json'), 'utf8'));
    return { sources: j.sources || [], games: j.games || [] };
  } catch (e) { return { sources: [], games: [] }; }
}
function writeIndex(ix) {
  const f = path.join(hdir(), 'index.json');
  fs.writeFileSync(f + '.tmp', JSON.stringify(ix));
  fs.renameSync(f + '.tmp', f);
}
const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const sha = t => crypto.createHash('sha1').update(t).digest('hex');
const rmQuiet = f => { try { fs.rmSync(f, { force: true }); } catch (e) { /* ignore */ } };

ipcMain.handle('hist-index', () => readIndex());

ipcMain.handle('hist-add-sources', async (_e, files) => {
  const ix = readIndex(), now = new Date().toISOString();
  const out = await Promise.all(files.map(async f => {
    const h = sha(f.name + '\n' + f.text);
    let s = ix.sources.find(x => x.hash === h);
    if (!s) {
      s = { id: newId(), hash: h, name: f.name, ext: path.extname(f.name).slice(1).toLowerCase(),
        addedAt: now, lastUsedAt: now, usedCount: 0, chars: f.text.length, words: f.words || 0, warning: f.warning || '' };
      ix.sources.push(s);
      await fs.promises.writeFile(
        path.join(hdir(), 'sources', s.id + '.json'),
        JSON.stringify({ name: f.name, text: f.text, warning: f.warning || '' })
      );
    } else s.lastUsedAt = now;
    return s;
  }));
  writeIndex(ix);
  return out;
});

ipcMain.handle('hist-get-source', (_e, id) => {
  const j = JSON.parse(fs.readFileSync(path.join(hdir(), 'sources', id + '.json'), 'utf8'));
  return { id, ...j };
});

ipcMain.handle('hist-del-source', (_e, id) => {
  const ix = readIndex();
  ix.sources = ix.sources.filter(x => x.id !== id);
  rmQuiet(path.join(hdir(), 'sources', id + '.json'));
  writeIndex(ix);
  return true;
});

ipcMain.handle('hist-save-game', (_e, g) => {
  const ix = readIndex(), id = newId(), now = new Date().toISOString();
  const sum = { id, createdAt: now, title: g.title, prefix: g.prefix, theme: g.theme,
    tickets: g.tickets.length, words: g.board.length, sheetVersion: g.sheetVersion || 1, themeName: g.themeName || '',
    sourceIds: g.sourceIds || [], sourceNames: g.sourceNames || [], exports: [] };
  fs.writeFileSync(path.join(hdir(), 'games', id + '.json'),
    JSON.stringify({ ...sum, opts: g.opts, board: g.board, tickets: g.tickets }));
  ix.games.push(sum);
  (g.sourceIds || []).forEach(sid => {
    const s = ix.sources.find(x => x.id === sid);
    if (s) { s.usedCount = (s.usedCount || 0) + 1; s.lastUsedAt = now; }
  });
  writeIndex(ix);
  return id;
});

ipcMain.handle('hist-get-game', (_e, id) => {
  const j = JSON.parse(fs.readFileSync(path.join(hdir(), 'games', id + '.json'), 'utf8'));
  const sum = readIndex().games.find(x => x.id === id);
  return { ...j, exports: sum ? sum.exports : [] };
});

ipcMain.handle('hist-del-game', (_e, id) => {
  const ix = readIndex();
  ix.games = ix.games.filter(x => x.id !== id);
  rmQuiet(path.join(hdir(), 'games', id + '.json'));
  writeIndex(ix);
  return true;
});

ipcMain.handle('hist-log-export', (_e, { id, type, path: p }) => {
  const ix = readIndex();
  const g = ix.games.find(x => x.id === id);
  if (g) { g.exports.push({ type, path: p, at: new Date().toISOString() }); writeIndex(ix); }
  return true;
});

ipcMain.handle('show-in-folder', (_e, p) => {
  if (p && fs.existsSync(p)) shell.showItemInFolder(p); else shell.openPath(path.dirname(p || '.'));
  return fs.existsSync(p || '');
});

// Exit button on the last step
ipcMain.handle('quit-app', () => { app.quit(); return true; });

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
