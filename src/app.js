const $ = id => document.getElementById(id);
const native = window.api;   // bridge to the local main process

// ---------- things that never change ----------
const BOARD = 100;                     // always 100 different words
const FOOTER = 'జ్ఞానప్రదాయినీ శ్లోకాభ్యాస వేదిక';     // printed under every ticket
const MODE = 'word';                                 // always single words
const STEPS = ['Upload files', 'Word sheet', 'Template', 'Tickets', 'Download'];
const LOGO = '../assets/logo.png';
const LS_KEY = 'tambola-settings-v3';

const state = {
  view: 'create', step: 0, max: 0,
  files: [], script: 'any', touched: new Set(), sample: [],
  theme: 'classic', count: 200, roman: true, equal: true,
  board: null, tickets: null, opts: null, statsHtml: '', dirty: true,
  gameId: null, createdAt: null, sourceNames: [],
  hist: { sources: [], games: [] }, tab: 'games', selected: new Set()
};

// the ticket styles are also needed for the on-screen previews
document.head.insertAdjacentHTML('beforeend', `<style>${Render.css}</style>`);

// ---------- small helpers ----------
const esc = Render.esc;
const cleanErr = e => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const fmtDate = iso => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDay = iso => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const ymd = () => new Date().toISOString().slice(0, 10);
const themeName = id => (Render.themes.find(t => t.id === id) || Render.themes[0]).name;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function toast(msg, kind) {
  const t = document.createElement('div');
  t.className = 'toast ' + (kind || '');
  t.textContent = msg;
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 3400);
  setTimeout(() => t.remove(), 3900);
}

// ---------- remember a few choices ----------
function saveSettings() {
  try { localStorage.setItem(LS_KEY, JSON.stringify({ theme: state.theme, count: state.count })); } catch (e) { /* ignore */ }
}
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    if (s.theme && Render.themes.some(t => t.id === s.theme)) state.theme = s.theme;
    if (s.count >= 1 && s.count <= 5000) state.count = s.count;
  } catch (e) { /* ignore */ }
}

// ====================================================================
//  FILES  (reading, automatic names, history of uploads)
// ====================================================================
function detectScript(text) {
  const n = re => (text.match(re) || []).length;
  const te = n(/\p{Script=Telugu}/gu), de = n(/\p{Script=Devanagari}/gu), la = n(/\p{Script=Latin}/gu);
  const total = te + de + la;
  if (!total) return 'any';
  if (te >= de && te / total >= 0.15) return 'telugu';
  if (de / total >= 0.15) return 'devanagari';
  return 'latin';
}
const itemsOf = text => Core.rankItems(text, MODE, detectScript(text));
function fileItems(file) {
  if (!file._items) file._items = itemsOf(file.text);
  return file._items;
}
function itemLists() { return state.files.map(f => f.error ? [] : fileItems(f)); }
function uniqCount() { return new Set(itemLists().flat().map(Core.key)).size; }

// names that are recognised from the file name
const KNOWN = [
  { re: /lalit/i, te: 'శ్రీ లలితా సహస్రనామ', pfx: 'LS' },
  { re: /vishnu/i, te: 'శ్రీ విష్ణు సహస్రనామ', pfx: 'VS' },
  { re: /hanuman|chalisa/i, te: 'శ్రీ హనుమాన్ చాలీసా', pfx: 'HC' },
  { re: /gita|geeta/i, te: 'శ్రీమద్భగవద్గీత', pfx: 'BG' },
  { re: /durga/i, te: 'శ్రీ దుర్గా', pfx: 'DG' },
  { re: /ganesh|ganapati|vinayaka/i, te: 'శ్రీ గణేశ', pfx: 'GN' },
  { re: /lakshmi|laxmi/i, te: 'శ్రీ లక్ష్మీ', pfx: 'LK' },
  { re: /saraswati|sarasvati/i, te: 'శ్రీ సరస్వతీ', pfx: 'SR' },
  { re: /venkat|balaji/i, te: 'శ్రీ వేంకటేశ్వర', pfx: 'VK' },
  { re: /ramayan|\brama?\b/i, te: 'శ్రీ రామ', pfx: 'RM' },
  { re: /krishna/i, te: 'శ్రీ కృష్ణ', pfx: 'KR' },
  { re: /\bsai\b/i, te: 'శ్రీ సాయి', pfx: 'SA' },
  { re: /shiva|siva/i, te: 'శ్రీ శివ', pfx: 'SH' },
  { re: /annamayya|annamacharya/i, te: 'అన్నమయ్య కీర్తనల', pfx: 'AN' }
];
const NOISE = /\b(tambola|housie|tickets?|sloka|slokas|shlokas?|text|final|copy|new|pdf|docx|xlsx|txt|csv|file|sheet|words?|updated|version)\b/ig;
const cleanName = n => n.replace(/\.[^.]+$/, '').replace(/[_\-.()+]+/g, ' ').replace(/\d+/g, ' ')
  .replace(NOISE, ' ').replace(/\s+/g, ' ').trim()
  .replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase());
const goodFiles = () => state.files.filter(f => !f.error);

function autoTitle() {
  const files = goodFiles();
  if (!files.length) return '';
  const hits = [];
  files.forEach(f => { const k = KNOWN.find(x => x.re.test(f.name)); if (k && !hits.includes(k)) hits.push(k); });
  if (hits.length && (files.length <= 2 || (hits.length === 1 && files.every(f => hits[0].re.test(f.name)))))
    return hits.slice(0, 2).map(h => h.te).join(' & ') + ' భజన తంబోలా';
  if (files.length >= 3) return 'శ్లోక భజన తంబోలా';
  const names = [...new Set(files.map(f => cleanName(f.name)))].filter(Boolean).slice(0, 2);
  if (!names.length) return 'Tambola';
  const head = names.join(' & ');
  return head + (/[\u0C00-\u0C7F]/.test(head) ? ' తంబోలా' : ' Tambola');
}
function autoPrefix() {
  const files = goodFiles();
  if (!files.length) return 'T';
  const k = KNOWN.find(x => x.re.test(files[0].name));
  if (k) return k.pfx;
  let r = cleanName(files[0].name);
  if (/[^\x00-\x7f]/.test(r)) r = Translit.toRoman(r);
  r = r.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z ]/g, ' ').trim();
  const ini = r.split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join('').slice(0, 3);
  return ini.length >= 2 ? ini : (r.slice(0, 3).toUpperCase() || 'ST');
}
function applyAuto() {
  if (!goodFiles().length) return;
  state.script = detectScript(state.files.map(f => f.text).join('\n'));
  if (!state.touched.has('title')) setTitle(autoTitle());
  if (!state.touched.has('prefix')) $('prefix').value = autoPrefix();
}
function refreshSample() {
  const seen = new Set(), flat = [];
  itemLists().forEach(l => l.forEach(w => { const k = Core.key(w); if (!seen.has(k)) { seen.add(k); flat.push(w); } }));
  state.sample = Core.shuffle(flat).slice(0, 15);
}
function afterFilesChanged() {
  state.dirty = true; state.sheetDirty = true;
  applyAuto(); refreshSample(); renderFiles(); renderRecent(); renderIdeas(); updateNav();
}

const SCRIPT_LABEL = { telugu: 'Telugu', devanagari: 'Sanskrit (Devanagari)', latin: 'English', any: 'mixed' };

function renderFiles() {
  const lists = itemLists();
  $('files').innerHTML = state.files.map((f, i) =>
    `<li><span class="fname">📄 ${esc(f.name)}</span>` +
    (f.error ? `<span class="cnt err">${esc(f.error)}</span>` : `<span class="cnt">${lists[i].length} usable words</span>`) +
    `<button class="x" data-i="${i}" title="Remove">✕</button>` +
    (f.warning ? `<div class="warnline">⚠ ${esc(f.warning)}</div>` : '') + '</li>').join('');
  const uniq = uniqCount();
  const s = $('summary');
  if (!state.files.length) { s.textContent = 'No files added yet.'; s.className = 'summary'; return; }
  s.textContent = uniq < BOARD
    ? `Only ${uniq} different words found; ${BOARD} are needed. Add another source file.`
    : `${uniq} different words found across ${state.files.length} file${state.files.length === 1 ? '' : 's'}. ${BOARD} will be selected for the word sheet.`;
  s.className = 'summary ' + (uniq < BOARD ? 'warn' : 'ok');
}

async function addFiles(res) {
  res.forEach(f => { if (!state.files.some(x => x.name === f.name && x.text === f.text)) state.files.push(f); });
  const fresh = state.files.filter(f => !f.error && f.text && !f.srcId);
  if (fresh.length) {
    try {
      const saved = await native.histAddSources(fresh.map(f => ({ name: f.name, text: f.text, warning: f.warning || '', words: fileItems(f).length })));
      fresh.forEach((f, i) => { f.srcId = saved[i].id; });
    } catch (e) { toast('Could not save to history: ' + cleanErr(e), 'err'); }
  }
  afterFilesChanged();
  await loadHistory();
  renderRecent();
}
async function addPaths(paths) {
  if (!paths || !paths.length) return;
  $('summary').textContent = 'Reading files…';
  await addFiles(await native.readFiles(paths));
}
let fileReadBusy = false;
function updateReadProgress(p) {
  const total = Math.max(1, p.total || 1);
  const completed = p.completed || 0;
  const bar = $('readProgressBar');
  let label = '';
  let value = completed / total * 100;
  if (p.phase === 'start') {
    label = `Starting to read ${p.total} file${p.total === 1 ? '' : 's'}…`;
  } else if (p.phase === 'file-start') {
    label = `Reading file ${p.fileIndex + 1} of ${p.total}: ${p.name}`;
  } else if (p.phase === 'detail') {
    if (p.stage === 'pdf-text') label = `Extracting PDF text: ${p.name}`;
    if (p.stage === 'ocr-loading') label = `Preparing Telugu OCR for ${p.name}…`;
    if (p.stage === 'ocr-ready') label = `Reading ${p.totalPages} PDF page${p.totalPages === 1 ? '' : 's'} with Telugu OCR: ${p.name}`;
    if (p.stage === 'ocr-page') {
      label = `Reading PDF page ${p.pageNumber} of ${p.totalPages}: ${p.name}`;
      value = (completed + p.pageNumber / p.totalPages) / total * 100;
    }
  } else if (p.phase === 'file-done') {
    label = `${p.error ? 'Could not read' : 'Read'} ${p.name} (${completed} of ${p.total})`;
  } else if (p.phase === 'done') {
    label = 'Preparing extracted words and saving files…';
    value = 100;
  }
  $('readProgressText').textContent = label;
  bar.value = Math.max(0, Math.min(100, value));
}
native.onReadProgress(updateReadProgress);

function setFileReadBusy(busy) {
  fileReadBusy = busy;
  $('upload').disabled = busy;
  $('upload').textContent = busy ? 'Reading files…' : 'Choose files…';
  drop.setAttribute('aria-busy', String(busy));
  $('readProgress').classList.toggle('hidden', !busy);
}
async function processPaths(getPaths) {
  if (fileReadBusy) {
    toast('Please wait for the current files to finish reading.', 'err');
    return;
  }
  setFileReadBusy(true);
  try {
    const paths = await getPaths();
    if (!paths || !paths.length) return;
    $('readProgress').classList.remove('hidden');
    await addPaths(paths);
  } catch (e) {
    toast('Could not read files: ' + cleanErr(e), 'err');
  } finally {
    setFileReadBusy(false);
  }
}
$('upload').onclick = () => processPaths(() => native.pickFiles());
$('files').onclick = e => {
  const b = e.target.closest('.x');
  if (!b) return;
  state.files.splice(+b.dataset.i, 1);
  afterFilesChanged();
};
const drop = $('drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => processPaths(() => Promise.resolve(Array.from(e.dataTransfer.files).map(f => native.pathForFile(f)).filter(Boolean))));
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

// ---- files used before (shown right under the upload box) ----
async function loadHistory() {
  try { state.hist = await native.histIndex(); } catch (e) { /* ignore */ }
}
function renderRecent() {
  const inUse = new Set(state.files.map(f => f.srcId));
  const list = [...state.hist.sources].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt)).filter(s => !inUse.has(s.id)).slice(0, 6);
  $('recentBox').classList.toggle('hidden', !list.length);
  $('recent').innerHTML = list.map(s =>
    `<button class="rc" data-id="${s.id}"><span class="rc-i">${s.ext === 'pdf' ? '📕' : s.ext === 'xlsx' ? '📗' : s.ext === 'docx' ? '📘' : '📄'}</span>` +
    `<b>${esc(s.name)}</b><small>${s.words} words · added ${fmtDay(s.addedAt)}</small><span class="rc-use">＋ Use</span></button>`).join('');
}
$('recent').onclick = async e => {
  const b = e.target.closest('.rc');
  if (b) await useSources([b.dataset.id]);
};
$('seeAll').onclick = () => { showView('history'); setTab('sources'); };

// bring saved files back into the current game
async function useSources(ids, { replace = false } = {}) {
  if (replace) state.files = [];
  let missing = 0;
  for (const id of ids) {
    if (state.files.some(f => f.srcId === id)) continue;
    try {
      const f = await native.histGetSource(id);
      const splitTeluguMarks = /\.pdf$/i.test(f.name) && /[\p{Script=Telugu}]\s*\n\s*\p{M}/u.test(f.text);
      state.files.push({
        name: f.name,
        text: f.text,
        warning: [
          f.warning,
          splitTeluguMarks ? 'This is older saved PDF text; Telugu extraction may be inaccurate. Upload the original PDF again for improved extraction.' : ''
        ].filter(Boolean).join(' '),
        srcId: id
      });
    }
    catch (e) { missing++; }
  }
  if (missing) toast(`${missing} saved file(s) could not be found.`, 'err');
  afterFilesChanged();
}

// ====================================================================
//  TICKET TITLE  (type in English, see Telugu, with suggestions)
// ====================================================================
const TI = { on: true, committed: '', raw: '', sug: [], sel: -1 };
const titleEl = $('title');
const curWord = () => (TI.raw ? (TeluguInput.lookup(TI.raw) || TeluguInput.toTelugu(TI.raw)) : '');

function renderSug() {
  TI.sug = TI.raw ? TeluguInput.suggest(TI.raw) : [];
  const box = $('tSug');
  box.classList.toggle('hidden', !TI.sug.length);
  box.innerHTML = TI.sug.map((t, i) => `<button type="button" class="${i === TI.sel ? 'on' : ''}" data-i="${i}">${esc(t)}</button>`).join('');
}
function titleShow() {
  titleEl.value = TI.committed + curWord();
  titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length);
  state.touched.add('title'); renderSug(); renderIdeas(); updateNav();
}
function setTitle(v) { TI.committed = v; TI.raw = ''; TI.sel = -1; titleEl.value = v; renderSug(); renderIdeas(); }
function commitRaw(extra) { TI.committed += curWord() + (extra || ''); TI.raw = ''; TI.sel = -1; }
function pickSug(i) { TI.committed += TI.sug[i] + ' '; TI.raw = ''; TI.sel = -1; titleShow(); }

titleEl.addEventListener('keydown', e => {
  if (!TI.on || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!TI.raw) TI.committed = titleEl.value;
  const atEnd = titleEl.selectionStart === titleEl.value.length && titleEl.selectionEnd === titleEl.value.length;
  if (!atEnd) return;                                   // editing in the middle: normal typing
  const k = e.key;
  if (/^[A-Za-z]$/.test(k)) { e.preventDefault(); TI.raw += k; TI.sel = -1; return titleShow(); }
  if (!TI.raw) return;
  if (k === 'Backspace') { e.preventDefault(); TI.raw = TI.raw.slice(0, -1); TI.sel = -1; return titleShow(); }
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    e.preventDefault(); const n = TI.sug.length;
    TI.sel = k === 'ArrowDown' ? (TI.sel + 1) % n : (TI.sel <= 0 ? n - 1 : TI.sel - 1); return renderSug();
  }
  if (k === 'Escape') { TI.sel = -1; return $('tSug').classList.add('hidden'); }
  if (k === 'Enter' || k === ' ') {
    e.preventDefault();
    if (TI.sel >= 0) return pickSug(TI.sel);
    commitRaw(' '); return titleShow();
  }
  if (k === 'Tab') { commitRaw(); titleEl.value = TI.committed; return renderSug(); }
  if (k.length === 1) { commitRaw(); titleEl.value = TI.committed; renderSug(); }   // digits / punctuation finish the word first
});
titleEl.addEventListener('input', () => {              // Telugu typed directly, or edited in the middle
  TI.committed = titleEl.value; TI.raw = ''; state.touched.add('title'); renderSug(); renderIdeas(); updateNav();
});
titleEl.addEventListener('paste', e => {
  const t = (e.clipboardData || window.clipboardData).getData('text');
  if (!TI.on || !/[A-Za-z]/.test(t)) return;
  e.preventDefault(); commitRaw();
  TI.committed = titleEl.value + TeluguInput.transliterateText(t); TI.raw = ''; titleShow();
});
titleEl.addEventListener('blur', () => { if (TI.raw) { commitRaw(); titleEl.value = TI.committed; renderSug(); } });
$('tSug').addEventListener('mousedown', e => { e.preventDefault(); const b = e.target.closest('button'); if (b) { pickSug(+b.dataset.i); titleEl.focus(); } });
$('tMode').onclick = () => {
  TI.on = !TI.on; $('tMode').classList.toggle('on', TI.on);
  $('tMode').textContent = 'తెలుగు typing: ' + (TI.on ? 'ON' : 'OFF'); titleEl.focus();
};

// ready-made title ideas, based on the uploaded files
function titleIdeas() {
  const out = [], a = autoTitle();
  if (a) out.push(a);
  goodFiles().forEach(f => {
    const k = KNOWN.find(x => x.re.test(f.name));
    if (k) out.push(k.te + ' భజన తంబోలా', k.te + ' శ్లోకాభ్యాస తంబోలా', k.te + ' నామావళి తంబోలా');
  });
  ['శ్రీ లలితా సహస్రనామ భజన తంబోలా', 'శ్రీ విష్ణు సహస్రనామ భజన తంబోలా', 'శ్రీ హనుమాన్ చాలీసా భజన తంబోలా', 'శ్లోక భజన తంబోలా'].forEach(t => out.push(t));
  return [...new Set(out)];
}
function renderIdeas() {
  const typed = (TI.committed + curWord()).trim();
  let list = titleIdeas();
  const hit = typed ? list.filter(t => t.includes(typed) && t !== typed) : [];
  list = (hit.length ? hit : list.filter(t => t !== typed)).slice(0, 5);
  $('tIdeas').innerHTML = list.map(t => `<button type="button" class="tidea">${esc(t)}</button>`).join('');
}
$('tIdeas').onclick = e => { const b = e.target.closest('.tidea'); if (b) { setTitle(b.textContent); state.touched.add('title'); updateNav(); } };

// ====================================================================
//  WORD SHEET  (100 words: check, correct, replace)
// ====================================================================
const ws = { editing: -1, busy: false };
state.marked = new Set(); state.flags = new Map(); state.edited = new Set(); state.sheetVer = 1; state.sheetDirty = true; state.checkRan = false;

const hasLatin = s => /\p{Script=Latin}/u.test(s);
const toTelugu = s => TeluguInput.transliterateText(String(s).trim());   // English letters become Telugu; Telugu stays as it is
const isSingleWord = s => /^(?=.*\p{L})[\p{L}\p{M}\u200c\u200d]+$/u.test(s);
const exportResult = value => typeof value === 'string' ? { path: value, warning: '' } : (value || { path: '', warning: '' });

// ---- built-in spell check (works without internet) ----
function localProblem(b) {
  const w = b.w;
  if (/[\u0000\uFFFD]/.test(w)) return 'has a damaged letter';

  if (/\p{Script=Telugu}/u.test(w) && /[A-Za-z0-9]/.test(w)) return 'mixes Telugu and English letters';
  if (/\p{Script=Telugu}/u.test(w) && /\p{Script=Devanagari}/u.test(w)) return 'mixes two scripts';
  if (/\d/.test(w)) return 'contains a number';

 
  return '';
}

// your own files are the dictionary: a word that appears once or twice, while a nearly identical word
// appears many times, is probably a typing mistake in the file
const wordsOf = text => (text.normalize('NFC').match(/[\p{L}\p{M}\u200c\u200d]+/gu) || []).map(s => s.replace(/^[\u200c\u200d]+|[\u200c\u200d]+$/g, ''));
let freqCache = { sig: '' };
function freqMap() {
  const sig = state.files.map(f => f.name + ':' + f.text).join('\u0000') + '|' + state.script;
  if (freqCache.sig === sig) return freqCache;
  const need = { telugu: /\p{Script=Telugu}/u, devanagari: /\p{Script=Devanagari}/u, latin: /\p{Script=Latin}/u }[state.script] || null;
  const map = new Map(), byLen = new Map();
  state.files.filter(f => !f.error).forEach(f => wordsOf(f.text).forEach(w => {
    if (Array.from(w).length < 3 || (need && !need.test(w))) return;
    const k = Core.key(w), e = map.get(k);
    if (e) e.n++;
    else { const o = { w, n: 1, len: Array.from(w).length }; map.set(k, o); if (!byLen.has(o.len)) byLen.set(o.len, []); byLen.get(o.len).push(o); }
  }));
  return (freqCache = { sig, map, byLen });
}
function oneEdit(a, b) {                                   // exactly one letter different, added or missing
  a = Array.from(Core.key(a));
  b = Array.from(Core.key(b));
  if (a.join('') === b.join('')) return false;
  const x = a, y = b;
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (x.length === y.length) return x.slice(i + 1).join('') === y.slice(i + 1).join('');
  return x.length > y.length ? x.slice(i + 1).join('') === y.slice(i).join('') : y.slice(i + 1).join('') === x.slice(i).join('');
}
function dictFix(w) {
  const { map, byLen } = freqMap(), me = map.get(Core.key(w));
  if (!me || me.n > 2) return null;
  let best = null;
  for (let L = me.len - 1; L <= me.len + 1; L++)
    (byLen.get(L) || []).forEach(c => { if (c.n >= 4 && c.n >= me.n * 3 && oneEdit(w, c.w) && (!best || c.n > best.n)) best = c; });
  return best;
}
function recheck(i, dict) {
  state.flags.delete(i);
  const b = state.board[i], p = localProblem(b);
  if (p) return state.flags.set(i, { why: p });
  if (dict) { const c = dictFix(b.w); if (c) state.flags.set(i, { why: `may be a typing mistake: “${c.w}” appears ${c.n} times in your files`, fix: c.w }); }
}
function runLocalCheck() { state.flags = new Map(); state.board.forEach((b, i) => recheck(i, true)); state.checkRan = true; }
function sampleFromBoard() { state.sample = Core.shuffle(state.board.map(b => b.w)).slice(0, 15); }

function makeSheet(version) {
  const picked = Core.pickBoard(itemLists(), BOARD, true);
  state.board = picked.map((p, i) => ({ n: i + 1, w: p.w, f: p.f, r: Translit.toRoman(p.w) }));
  Object.assign(state, { sheetVer: version || 1, sheetDirty: false, dirty: true, tickets: null });
  state.marked.clear(); state.edited.clear(); ws.editing = -1;
  state.flags = new Map(); state.checkRan = false; sampleFromBoard();
}
function ensureSheet() {
  if (!state.sheetDirty && state.board) return true;
  try { makeSheet(1); return true; } catch (e) { toast(cleanErr(e), 'err'); return false; }
}
function sheetChanged(newVersion) {
  if (newVersion) state.sheetVer++;
  state.dirty = true; state.tickets = null; state.checkRan = false; sampleFromBoard(); updateNav();
}

function wcHtml(b, i) {
  if (ws.editing === i)
    return `<div class="wc edit" data-i="${i}"><span class="n">${b.n}</span><select class="e-mode" aria-label="Typing mode"><option value="phonetic">English typing → Telugu</option><option value="exact">Keep text as typed</option></select><input class="e-w" value="${esc(b.w)}" aria-label="Word" spellcheck="false" lang="te" placeholder="Type or paste the corrected word"><small class="e-hint"></small><input class="e-r" value="${esc(b.r)}" aria-label="English spelling"><div class="e-b"><button data-save title="Save">✓ Save</button><button data-cancel title="Cancel">✕</button></div></div>`;
  const f = state.flags.get(i);
  return `<div class="wc${state.marked.has(i) ? ' bad' : ''}${f ? ' warn' : ''}${state.edited.has(i) ? ' ed' : ''}" data-i="${i}"${f ? ` title="${esc(f.why)}"` : ''}>` +
    `<span class="n">${b.n}</span><b>${esc(b.w)}</b><small>${esc(b.r)}</small><button class="wc-e" data-edit title="Edit this word">✎</button></div>`;
}
function renderSheet() {
  $('wsTitle').textContent = $('title').value.trim() || 'Your title';
  $('wsVer').textContent = 'Version ' + state.sheetVer;
  $('wsGrid').innerHTML = state.board.map(wcHtml).join('');
  const n = state.flags.size, m = state.marked.size;
  $('wsBanner').innerHTML =
    (n ? `<div class="warnbox">⚠ ${n} word${n === 1 ? '' : 's'} may have a spelling problem (shown in orange).</div>`
       : state.checkRan
      ? '<div class="okbox">Quick check complete. Review the sheet against your source before continuing.</div>'
      : '<div class="okbox">Review the words below and correct any that do not match your source.</div>') +
    (m ? `<div class="markbox">${m} word${m === 1 ? '' : 's'} marked as wrong. <button id="replMarked" class="btn small">Replace the marked word${m === 1 ? '' : 's'} with new ones</button></div>` : '');
  $('wsIssues').innerHTML = [...state.flags].map(([i, f]) =>
    `<div class="iss"><b>${i + 1}. ${esc(state.board[i].w)}</b> <span>${esc(f.why)}</span>` +
    (f.fix ? `<button data-fixuse="${i}">Use “${esc(f.fix)}”</button>` : '') + `<button data-repl="${i}">Replace with a new word</button></div>`).join('');
  updateNav();
}

function replaceWords(idx) {
  const used = new Set(state.board.map(b => Core.key(b.w)));
  const pool = [];
  itemLists().forEach((l, f) => l.forEach(w => { if (!used.has(Core.key(w))) pool.push({ w, f }); }));
  if (pool.length < idx.length) throw new Error('There are not enough other words in your files to replace them.');
  Core.shuffle(pool).slice(0, idx.length).forEach((p, k) => {
    const i = idx[k];
    state.board[i] = { n: i + 1, w: p.w, f: p.f, r: Translit.toRoman(p.w) };
    state.marked.delete(i); state.edited.delete(i); recheck(i, true);
  });
}
function doReplace(idx, msg) {
  try { replaceWords(idx); sheetChanged(true); state.verified = false; renderSheet(); toast(msg || 'New word sheet ready. Please check it again.', 'ok'); }
  catch (e) { toast(cleanErr(e), 'err'); }
}

$('wsGrid').onclick = e => {
  const card = e.target.closest('.wc'); if (!card) return;
  const i = +card.dataset.i, b = state.board[i];
  if (e.target.closest('[data-edit]')) { ws.editing = i; renderSheet(); const inp = $('wsGrid').querySelector('.e-w'); if (inp) { inp.focus(); inp.select(); } return; }
  if (e.target.closest('[data-cancel]')) { ws.editing = -1; return renderSheet(); }
  if (e.target.closest('[data-save]')) {
    let w = card.querySelector('.e-w').value.trim();
    const r = card.querySelector('.e-r').value.trim();
    if (hasLatin(w) && /[\p{Script=Telugu}\p{Script=Devanagari}]/u.test(w)) return toast('Please use either Telugu or English letters, not both.', 'err');
    if (hasLatin(w) && card.querySelector('.e-mode').value === 'phonetic') w = toTelugu(w);
    if (!isSingleWord(w)) return toast('Enter one word only, using letters from a single language/script.', 'err');
    if (state.board.some((x, k) => k !== i && Core.key(x.w) === Core.key(w))) return toast('That word is already on the sheet.', 'err');
    state.board[i] = { ...b, w, r: r || (hasLatin(w) ? w : Translit.toRoman(w)) };
    state.edited.add(i); state.marked.delete(i); recheck(i, true); ws.editing = -1; sheetChanged(true); return renderSheet();
  }
  if (card.classList.contains('edit')) return;
  state.marked.has(i) ? state.marked.delete(i) : state.marked.add(i);
  renderSheet();
};
$('wsGrid').addEventListener('input', e => {              // while editing: show the Telugu and the English spelling live
  if (!e.target.classList.contains('e-w')) return;
  const card = e.target.closest('.wc'), v = e.target.value.trim();
  const converted = hasLatin(v) && card.querySelector('.e-mode').value === 'phonetic';
  const te = converted ? toTelugu(v) : v;
  card.querySelector('.e-hint').textContent = converted ? 'Will be saved as: ' + te : '';
  card.querySelector('.e-r').value = hasLatin(te) ? te : Translit.toRoman(te);
});
$('wsGrid').addEventListener('change', e => {
  if (!e.target.classList.contains('e-mode')) return;
  const input = e.target.closest('.wc').querySelector('.e-w');
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
$('wsGrid').addEventListener('keydown', e => {
  const card = e.target.closest('.wc.edit'); if (!card) return;
  if (e.key === 'Enter') card.querySelector('[data-save]').click();
  if (e.key === 'Escape') card.querySelector('[data-cancel]').click();
});
$('wsBanner').onclick = e => { if (e.target.closest('#replMarked')) doReplace([...state.marked].sort((a, b) => a - b)); };
$('wsIssues').onclick = e => {
  const u = e.target.closest('[data-fixuse]'), r = e.target.closest('[data-repl]');
  if (u) {
    const i = +u.dataset.fixuse, f = state.flags.get(i);
    state.board[i] = { ...state.board[i], w: f.fix, r: Translit.toRoman(f.fix) };
    state.edited.add(i); recheck(i, true); sheetChanged(true); renderSheet();
  }
  if (r) doReplace([+r.dataset.repl], 'Word replaced. Please check the new word sheet.');
};
$('wsPdf').onclick = async () => {                      // word sheet PDF, right here after checking
  try {
    const o = { ...previewOpts(), date: fmtDate(new Date().toISOString()) };
    const saved = exportResult(await native.exportPdf({ html: Render.callerDoc(state.board, o), defaultName: `${o.prefix}-WordSheet-${ymd()}.pdf` }));
    if (saved.path) toast(`Word sheet saved: ${saved.path}${saved.warning ? ` — ${saved.warning}` : ''}`, 'ok');
  } catch (e) { toast(cleanErr(e), 'err'); }
};
$('wsCheck').onclick = () => {
  runLocalCheck(); renderSheet();
  toast(state.flags.size ? `${state.flags.size} word(s) need a look.` : 'Quick check complete. Please review the sheet against your source.', state.flags.size ? '' : 'ok');
};

// ---- built-in corrector: understands simple written requests without internet ----
//   replace 5 and 12 · replace 10 to 15 · 7 is wrong · 7 -> hanuman · spelling of word 7 should be hanumaan
//   english spelling of 7 should be Hanuman
function parseRequest(q) {
  q = q.trim();
  const out = { replace: new Set(), edits: [], unknown: [] };
  const ok = n => n >= 1 && n <= BOARD, clean = s => s.trim().replace(/^["“”'‘’(]+|["“”'‘’).]+$/g, '');
  q.split(/[\n;]+|\.\s+/).map(s => s.trim()).filter(Boolean).forEach(seg => {
    const nm = seg.match(/(\d{1,3})/);
    if (!nm || !ok(+nm[1])) { out.unknown.push(seg); return; }
    const n = +nm[1], rest = seg.slice(nm.index + nm[1].length);
    const sep = rest.match(/^\s*(?:,?\s*(?:it\s+)?(?:should|must)\s+be\b|is\b|to\b|as\b|=>|->|→|=|:)\s*(.+)$/i);
    const rhs = sep ? clean(sep[1]) : '';
    if (/\b(english|roman|latin)\b/i.test(seg) && rhs && !/^\d+$/.test(rhs)) { out.edits.push({ n, r: rhs }); return; }
    if (rhs && !/^\d/.test(rhs) && !/^(wrong|incorrect|a mistake|mistake|mistaken|bad|not correct|misspelled|misspelt)\b/i.test(rhs)) { out.edits.push({ n, w: rhs }); return; }
    if (!sep && /^\s*\d{1,3}\s+[^\d\s,]+\s*$/.test(seg) && !/\b(replace|change|remove|delete|swap|new|wrong|fix|mistake|incorrect|misspelled|and)\b/i.test(seg)) { out.edits.push({ n, w: clean(rest) }); return; }
    const t = seg.replace(/(\d{1,3})\s*(?:-|–|to|till|until)\s*(\d{1,3})/gi, (_, a, b) => { for (let k = +a; k <= +b && k - +a < 100; k++) if (ok(k)) out.replace.add(k - 1); return ' '; });
    (t.match(/\d{1,3}/g) || []).map(Number).filter(ok).forEach(k => out.replace.add(k - 1));
  });
  return out;
}
const HELP =
'Examples:\n' +
'5 -> హనుమాన్\n' +
'Replace 7\n' +
'Change 12 to శ్రీరామ\n' +
'Correct word 8\n' +
'Word 10 is wrong';
$('fixApply').onclick = async () => {
  const q = $('fixText').value.trim(), msg = t => { $('fixMsg').textContent = t; };
  if (!q && !state.marked.size) return msg('Tap the wrong words above, or write what should change.');
  msg('');
  const btn = $('fixApply'), old = btn.textContent; btn.disabled = true; btn.textContent = '⏳ Working on it…';
  try {
    const local = parseRequest(q);
    const plan = { replace: new Set(state.marked), edits: [] };
    local.replace.forEach(i => plan.replace.add(i)); local.edits.forEach(x => plan.edits.push(x));
    if (!plan.replace.size && !plan.edits.length) { msg(local.unknown.length ? `I could not understand “${local.unknown[0]}”. ${HELP}` : HELP); return; }
    let edited = 0; const skipped = [];
    plan.edits.forEach(x => {
      const i = x.n - 1, b = state.board[i];
      const rawWord = x.w ? String(x.w).trim() : '';
      const w = x.w ? (hasLatin(rawWord) ? toTelugu(rawWord) : rawWord) : b.w;
      if (x.w && hasLatin(rawWord) && /[\p{Script=Telugu}\p{Script=Devanagari}]/u.test(rawWord)) return skipped.push(`${x.n} (use one script only)`);
      if (x.w && !isSingleWord(w)) return skipped.push(`${x.n} (one word only)`);
      if (x.w && state.board.some((o, k) => k !== i && Core.key(o.w) === Core.key(w))) return skipped.push(`${x.n} (already on the sheet)`);
      state.board[i] = { ...b, w, r: x.r ? String(x.r) : (x.w ? Translit.toRoman(w) : b.r) };
      state.edited.add(i); plan.replace.delete(i); state.marked.delete(i); recheck(i, true); edited++;
    });
    const repl = [...plan.replace].sort((a, b) => a - b);
    if (repl.length) replaceWords(repl);
    if (!edited && !repl.length) { msg('Nothing was changed' + (skipped.length ? ': ' + skipped.join(', ') : '') + '. ' + HELP); return; }
    sheetChanged(true); state.verified = false; $('fixText').value = ''; renderSheet();
    msg(`New word sheet ready (version ${state.sheetVer}): ${edited} corrected, ${repl.length} replaced. Please check it again. ` +
      '(Done offline.) ' + (skipped.length ? 'Skipped: ' + skipped.join(', ') + '.' : ''));
  } catch (e) { msg(cleanErr(e)); }
  finally { btn.disabled = false; btn.textContent = old; }
};

// ====================================================================
//  PREVIEWS + TEMPLATES (ready-made, custom, from an image)
// ====================================================================
function previewOpts() {
  return {
    title: $('title').value.trim() || 'Ticket title', footer: FOOTER,
    prefix: ($('prefix').value.trim() || 'T').replace(/\s+/g, ''), roman: state.roman, theme: state.theme
  };
}
function sampleTicket(o) {
  const c = state.sample.map(w => ({ w, r: o.roman ? Translit.toRoman(w) : '' }));
  return { no: o.prefix + '-001', cells: [0, 1, 2].map(r => c.slice(r * 5, r * 5 + 5)) };
}
function updateLive() {
  const o = previewOpts();
  $('live').style.cssText = Render.themeVars(state.theme);
  $('live').innerHTML = Render.ticketsInner([sampleTicket(o)], o, LOGO);
}

const TPL_KEY = 'tambola-templates-v1';
const ED = { id: null, img: null };
function loadCustom() { try { JSON.parse(localStorage.getItem(TPL_KEY) || '[]').forEach(t => Render.registerTheme(t)); } catch (e) { /* ignore */ } }
function saveCustom() {
  try { localStorage.setItem(TPL_KEY, JSON.stringify(Render.themes.filter(t => t.custom && !t.hist))); return true; }
  catch (e) { toast('Could not save this template (the image may be too large).', 'err'); return false; }
}

function renderTemplates() {
  const o = previewOpts();
  const tk = Render.ticketsInner([sampleTicket(o)], o, LOGO);
  $('tplGrid').innerHTML = Render.themes.filter(t => !t.hist).map(t =>
    `<button class="tpl ${t.id === state.theme ? 'sel' : ''}" data-id="${t.id}"><span class="tick">✓</span>` +
    (t.custom ? '<span class="tpl-acts"><span role="button" data-edit title="Edit">✎</span><span role="button" data-del title="Delete">🗑</span></span>' : '') +
    `<div class="tpl-view" style="${Render.themeVars(t.id)}"><div class="tk-root tpl-scale">${tk}</div></div>` +
    `<div class="tpl-name">${esc(t.name)}<small>${esc(t.note)}</small></div></button>`).join('') +
    '<button class="tpl add" data-add="new"><span class="plus">＋</span><b>Create your own</b><small>Choose colours, corners and a title band</small></button>' +
    '<button class="tpl add" data-add="img"><span class="plus">🖼</span><b>Use an image</b><small>Upload a picture: tickets copy its colours or use it as the background</small></button>';
}
$('tplGrid').onclick = e => {
  const b = e.target.closest('.tpl'); if (!b) return;
  if (b.dataset.add === 'new') return openEditor();
  if (b.dataset.add === 'img') return $('tplFile').click();
  const id = b.dataset.id;
  if (e.target.closest('[data-edit]')) return openEditor(id);
  if (e.target.closest('[data-del]')) {
    if (!confirm('Delete this template?')) return;
    Render.removeTheme(id); if (state.theme === id) state.theme = 'classic';
    saveCustom(); saveSettings(); return renderTemplates();
  }
  state.theme = id; state.dirty = true; saveSettings();
  document.querySelectorAll('.tpl[data-id]').forEach(x => x.classList.toggle('sel', x === b));
};

// ---- custom template editor ----
const rgb2hsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
};
const hsl2hex = (h, s, l) => {
  const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
};
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

function paletteOf(g, w, h) {
  const px = g.getImageData(0, 0, w, h).data, step = Math.max(1, Math.floor(px.length / 4 / 3000)) * 4;
  const bk = Array.from({ length: 24 }, () => ({ w: 0, hs: 0 }));
  for (let i = 0; i < px.length; i += step) {
    const [hh, ss, ll] = rgb2hsl(px[i], px[i + 1], px[i + 2]);
    if (ll > 0.93 || ll < 0.1 || ss < 0.2) continue;
    const b = bk[Math.floor(hh / 15) % 24]; b.w += ss; b.hs += ss * hh;
  }
  const top = bk.reduce((a, b) => (b.w > a.w ? b : a), bk[0]);
  if (top.w < 0.5) return { main: '#333333', border: '#777777', bg: '#ffffff', text: '#111111' };
  const hue = top.hs / top.w;
  return { main: hsl2hex(hue, 0.62, 0.3), border: hsl2hex(hue, 0.62, 0.58), bg: hsl2hex(hue, 0.55, 0.97), text: hsl2hex(hue, 0.62, 0.18) };
}
function readImage(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('Could not read that file.'));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error('That file is not a picture we can open.'));
      im.onload = () => {
        const sc = Math.min(1, 1100 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * sc)); c.height = Math.max(1, Math.round(im.height * sc));
        const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height);
        res({ dataUrl: c.toDataURL('image/jpeg', 0.78), palette: paletteOf(g, c.width, c.height) });
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

function edTheme() {
  const main = $('edMain').value, band = $('edBand').checked, useImg = !!(ED.img && $('edUseImg').checked);
  return {
    id: ED.id || ('c' + Date.now().toString(36)), name: $('edName').value.trim() || 'My template',
    note: useImg ? 'Your image' : 'Your own template', custom: true, img: useImg ? ED.img : null,
    v: { border: $('edBorder').value, bg: $('edBg').value, main, text: $('edText').value, word: $('edText').value,
      cell: useImg ? 'rgba(255,255,255,.88)' : '#ffffff', radius: $('edRadius').value,
      'head-bg': band ? main : 'transparent', 'head-fg': band ? (lum(main) > 0.6 ? '#2b1a00' : '#ffffff') : main, 'logo-bg': band ? '#ffffff' : 'transparent' }
  };
}
function edPreview() {
  const t = edTheme(), o = { ...previewOpts(), theme: t.id };
  Render.registerTheme({ ...t, id: '__ed', hist: true });          // temporary, never saved
  $('edLive').style.cssText = Render.themeVars('__ed');
  $('edLive').innerHTML = Render.ticketsInner([sampleTicket(o)], o, LOGO);
  $('edImgUse').classList.toggle('hidden', !ED.img); $('edImgX').classList.toggle('hidden', !ED.img);
}
function setEdColors(c) { $('edMain').value = c.main; $('edBorder').value = c.border; $('edBg').value = c.bg; $('edText').value = c.text; }
function openEditor(id, fromImg) {
  const t = id && Render.themes.find(x => x.id === id);
  ED.id = t ? t.id : null; ED.img = t ? t.img : (fromImg ? fromImg.dataUrl : null);
  $('edHead').textContent = t ? 'Edit your template' : (fromImg ? 'Template from your image' : 'Create your own template');
  $('edName').value = t ? t.name : '';
  if (t) { setEdColors({ main: t.v.main, border: t.v.border, bg: t.v.bg, text: t.v.text }); $('edRadius').value = t.v.radius; $('edBand').checked = t.v['head-bg'] !== 'transparent'; }
  else { setEdColors(fromImg ? fromImg.palette : { main: '#7a1030', border: '#c46a80', bg: '#fffafa', text: '#5a1030' }); $('edRadius').value = '4mm'; $('edBand').checked = !!fromImg; }
  $('edUseImg').checked = true;
  $('tplEd').classList.remove('hidden'); edPreview();
  $('tplEd').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function pickImage(file, inEditor) {
  if (!file) return;
  try {
    const r = await readImage(file);
    if (inEditor) { ED.img = r.dataUrl; setEdColors(r.palette); $('edUseImg').checked = true; edPreview(); }
    else openEditor(null, r);
    toast('Colours were picked from your image. Change them if you like.', 'ok');
  } catch (e) { toast(cleanErr(e), 'err'); }
}
$('tplFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; pickImage(f, !$('tplEd').classList.contains('hidden')); };
$('edImgBtn').onclick = () => $('tplFile').click();
$('edImgX').onclick = () => { ED.img = null; edPreview(); };
['edName', 'edMain', 'edBorder', 'edBg', 'edText', 'edRadius', 'edBand', 'edUseImg'].forEach(id => $(id).addEventListener('input', edPreview));
$('edCancel').onclick = () => { Render.removeTheme('__ed'); $('tplEd').classList.add('hidden'); };
$('edSave').onclick = () => {
  const t = edTheme(); Render.removeTheme('__ed'); Render.registerTheme(t);
  if (!saveCustom()) return;
  state.theme = t.id; state.dirty = true; saveSettings();
  $('tplEd').classList.add('hidden'); renderTemplates(); toast('Template saved and selected.', 'ok');
};

// ====================================================================
//  TICKETS PREVIEW  (number of tickets + ticket code)
// ====================================================================
function syncControls() {
  $('count').value = state.count;
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', +c.dataset.n === state.count));
}
function setCount(n) {
  state.count = Math.max(1, Math.min(5000, Math.floor(+n) || 1));
  state.dirty = true; syncControls(); saveSettings(); updateNav();
}
document.querySelectorAll('.chip').forEach(c => c.onclick = () => setCount(c.dataset.n));
$('cMinus').onclick = () => setCount(state.count - 10);
$('cPlus').onclick = () => setCount(state.count + 10);
$('count').addEventListener('input', () => { state.count = Math.floor(+$('count').value) || 0; state.dirty = true; syncControls(); updateNav(); });
$('count').addEventListener('change', () => setCount($('count').value));
$('prefix').addEventListener('input', () => { state.touched.add('prefix'); state.dirty = true; updateLive(); updateNav(); });

// ====================================================================
//  GENERATE TICKETS  +  DOWNLOAD
// ====================================================================
function readOpts() {
  if (!(state.count >= 1 && state.count <= 5000)) throw new Error('Number of tickets must be between 1 and 5000.');
  return {
    count: state.count, boardSize: BOARD,
    title: $('title').value.trim() || 'Tambola', footer: FOOTER,
    prefix: ($('prefix').value.trim() || 'T').replace(/\s+/g, ''),
    equal: state.equal, roman: state.roman, theme: state.theme
  };
}
function setStatus(msg, cls) { const s = $('status'); s.textContent = msg; s.className = 'status ' + (cls || ''); }

function buildTickets(o, board, idxs) {
  const pad = Math.max(3, String(idxs.length).length);
  return idxs.map((idx, i) => ({
    no: `${o.prefix}-${String(i + 1).padStart(pad, '0')}`,
    cells: [0, 1, 2].map(r => idx.slice(r * 5, r * 5 + 5).map(k => board[k]))
  }));
}
function buildStats(o, board, idxs, names, createdAt, ver) {
  const usage = new Array(board.length).fill(0);
  idxs.forEach(t => t.forEach(k => usage[k]++));
  const perFile = names.map((n, i) => `${esc(n)}: ${board.filter(b => b.f === i).length}`).join(' &nbsp;·&nbsp; ');
  return `<b>${idxs.length}</b> different tickets &nbsp;·&nbsp; <b>${board.length}</b> unique words, no repeats &nbsp;·&nbsp; word sheet version ${ver || 1}<br>` +
    `Each word appears on ${Math.min(...usage)} to ${Math.max(...usage)} tickets<br>` +
    (perFile ? `Words taken from each file — ${perFile}<br>` : '') +
    `<span style="color:#1f6b43">✓ Saved in History · ${fmtDate(createdAt)}</span>`;
}

async function generate() {
  try {
    if (!state.board) throw new Error('Create the word sheet first.');
    const o = readOpts();
    const th = Render.themes.find(t => t.id === o.theme);
    if (th && th.custom) o.themeData = th;
    $('dlTitle').textContent = 'Creating your tickets…'; $('result').classList.add('hidden'); setStatus('');
    await sleep(30);
    const board = state.board.map(b => ({ ...b }));
    const { tickets: idxs } = Core.generateTickets(o.count, BOARD);
    const names = goodFiles().map(f => f.name);
    const id = await native.histSaveGame({
      title: o.title, prefix: o.prefix, theme: o.theme, themeName: themeName(o.theme), sheetVersion: state.sheetVer, opts: o, board, tickets: idxs,
      sourceIds: goodFiles().map(f => f.srcId).filter(Boolean), sourceNames: names
    });
    const createdAt = new Date().toISOString();
    Object.assign(state, { opts: o, tickets: buildTickets(o, board, idxs), gameId: id, createdAt,
      sourceNames: names, dirty: false, statsHtml: buildStats(o, board, idxs, names, createdAt, state.sheetVer) });
    await loadHistory();
    $('dlTitle').textContent = 'Your tickets are ready 🎉';
    showResult();
    return true;
  } catch (e) {
    $('dlTitle').textContent = 'Could not create the tickets';
    $('result').classList.add('hidden');
    setStatus(cleanErr(e) + ' Go back to change it.', 'err');
    return false;
  }
}
function showResult() {
  if (!state.tickets) return;
  state.opts.theme = state.theme;
  $('dlTitle').textContent = 'Your tickets are ready 🎉'; setStatus('');
  $('stats').innerHTML = state.statsHtml;
  $('preview').style.cssText = Render.themeVars(state.theme);
  $('preview').innerHTML = Render.ticketsInner(state.tickets.slice(0, 2), state.opts, LOGO);
  $('result').classList.remove('hidden');
  $('exportMsg').textContent = '';
}

// one export routine, used by the Download page and by History
async function exportGame(kind, g) {
  const o = g.opts, n = g.tickets.length, day = ymd();
  let saved;
  if (kind === 'pdf') {
    saved = exportResult(await native.exportPdf({ html: Render.ticketsDoc(g.tickets, o, 'logo.png'), defaultName: `${o.prefix}-Tickets-${n}-${day}.pdf` }));
  } else if (kind === 'words') {
    saved = exportResult(await native.exportPdf({ html: Render.callerDoc(g.board, { ...o, date: fmtDate(g.createdAt) }), defaultName: `${o.prefix}-WordSheet-${day}.pdf` }));
  } else {
    saved = exportResult(await native.exportXlsx({
      title: o.title, footer: o.footer, color: Render.themeMain(o.theme),
      tickets: g.tickets.map(t => ({ no: t.no, cells: t.cells.map(r => r.map(c => ({ w: c.w, r: c.r }))) })),
      board: g.board.map(b => ({ n: b.n, w: b.w, r: b.r })),
      info: [['Ticket title', o.title], ['Created', fmtDate(g.createdAt)], ['Tickets', n], ['Words on the board', g.board.length],
        ['Ticket numbers', g.tickets[0].no + ' to ' + g.tickets[n - 1].no], ['Template', themeName(o.theme)],
        ['Source files', (g.sourceNames || []).join(', ')], ['Saved on', fmtDate(new Date().toISOString())]],
      defaultName: `${o.prefix}-Tickets-${n}-${day}.xlsx`
    }));
  }
  if (saved.path && g.id) {
    try { await native.histLogExport({ id: g.id, type: kind, path: saved.path }); }
    catch (e) { saved.warning = [saved.warning, `The file was saved, but History could not record it: ${cleanErr(e)}`].filter(Boolean).join(' '); }
  }
  return saved;
}
const curGame = () => ({ id: state.gameId, opts: state.opts, board: state.board, tickets: state.tickets, createdAt: state.createdAt, sourceNames: state.sourceNames });

async function runExport(btn, kind) {
  const old = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="ti">⏳</span><b>Please wait…</b>';
  try {
    const saved = await exportGame(kind, curGame());
    if (saved.path) {
      try { await loadHistory(); }
      catch (e) { saved.warning = [saved.warning, `The file was saved, but History could not refresh: ${cleanErr(e)}`].filter(Boolean).join(' '); }
    }
    $('exportMsg').textContent = saved.path ? `Saved: ${saved.path}${saved.warning ? ` — ${saved.warning}` : ''}` : '';
    $('exportMsg').className = 'status ok';
    if (saved.path) toast(saved.warning || 'Saved and noted in History.', 'ok');
  } catch (e) {
    $('exportMsg').textContent = 'Could not save: ' + cleanErr(e);
    $('exportMsg').className = 'status err';
  } finally { btn.disabled = false; btn.innerHTML = old; }
}
$('pdfTickets').onclick = () => runExport($('pdfTickets'), 'pdf');
$('xlsx').onclick = () => runExport($('xlsx'), 'xlsx');


// ====================================================================
//  CREATE WIZARD NAVIGATION
// ====================================================================
const NEXT_LABEL = ['Create word sheet →', '✓ All correct — choose template →', 'Use this template →', 'Generate tickets →'];

function canProceed(step) {
  if (step === 0) {
    if (!goodFiles().length) return 'Add at least one file to continue.';
    const u = uniqCount();
    if (u < BOARD) return `Only ${u} different words found; ${BOARD} are needed. Add another source file.`;
  }
  if (step === 1 && state.marked.size) return `Replace or unmark the ${state.marked.size} word${state.marked.size === 1 ? '' : 's'} you marked.`;
  if (step === 3) { try { readOpts(); } catch (e) { return e.message; } }
  return '';
}
function updateNav() {
  const s = state.step, last = STEPS.length - 1;
  $('stepper').innerHTML = STEPS.map((t, i) =>
    `<button class="stp ${i === s ? 'on' : i <= state.max ? 'done' : ''}" data-i="${i}" ${i <= state.max ? '' : 'disabled'}>` +
    `<span class="dot">${i < s ? '✓' : i + 1}</span>${t}</button>`).join('');
  const msg = s < last ? canProceed(s) : '';
  $('back').style.visibility = s ? 'visible' : 'hidden';
  $('next').style.display = s < last ? '' : 'none';
  $('next').disabled = !!msg;
  $('next').textContent = NEXT_LABEL[s] || 'Next →';
  $('navHint').textContent = msg;
}
function setStep(n, fwd) {
  if (n === 1 && !ensureSheet()) return false;
  state.step = n; state.max = Math.max(state.max, n);
  document.querySelectorAll('.pane').forEach(p => { p.classList.toggle('active', +p.dataset.step === n); p.classList.toggle('back', !fwd); });
  $('stage').scrollTop = 0;
  if (n === 0) renderIdeas();
  if (n === 1) renderSheet();
  if (n === 2) { renderTemplates(); if (!$('tplEd').classList.contains('hidden')) $('edCancel').click(); }
  if (n === 3) { syncControls(); updateLive(); }
  if (n === 4) { if (state.dirty || !state.tickets) generate(); else showResult(); }
  updateNav();
  return true;
}
function go(n) {
  n = Math.max(0, Math.min(STEPS.length - 1, n));
  if (n === state.step) return;
  if (n > state.step) {
    if (canProceed(state.step)) return updateNav();
    if (state.step === 1 && state.flags.size && !confirm(`${state.flags.size} word(s) may still have a spelling problem.\nContinue anyway?`)) return;
  }
  setStep(n, n > state.step);
}
$('next').onclick = () => go(state.step + 1);
$('back').onclick = () => go(state.step - 1);
$('stepper').onclick = e => { const b = e.target.closest('.stp'); if (b && !b.disabled) go(+b.dataset.i); };

// ====================================================================
//  LEFT MENU
// ====================================================================
function showView(v) {
  state.view = v;

  document.querySelectorAll('.nav-i').forEach(b =>
    b.classList.toggle('on', b.dataset.view === v)
  );

  document.querySelectorAll('.view').forEach(x =>
    x.classList.toggle('on', x.id === 'view-' + v)
  );

  if (v === 'history') renderHistory();
}
$('side').onclick = e => { const b = e.target.closest('.nav-i'); if (b) showView(b.dataset.view); };

// ====================================================================
//  HISTORY
// ====================================================================
function setTab(t) {
  state.tab = t;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('hGames').classList.toggle('hidden', t !== 'games');
  $('hSources').classList.toggle('hidden', t !== 'sources');
  updateUseBar();
}
document.querySelectorAll('.tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('hSearch').addEventListener('input', () => renderHistory(true));

const EXP_LABEL = { pdf: '🖨️ Tickets (PDF)', words: '📋 Word sheet (PDF)', xlsx: '📊 Tickets (Excel)' };
const gameCache = new Map();

async function renderHistory(keepData) {
  if (!keepData) await loadHistory();
  const q = $('hSearch').value.trim().toLowerCase();
  const games = [...state.hist.games].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter(g => !q || (g.title + ' ' + g.sourceNames.join(' ')).toLowerCase().includes(q));
  const srcs = [...state.hist.sources].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
    .filter(s => !q || s.name.toLowerCase().includes(q));
  $('gCount').textContent = state.hist.games.length;
  $('sCount').textContent = state.hist.sources.length;

  $('hGames').innerHTML = games.length ? games.map(g => {
    const have = g.sourceIds.length;
    const exps = g.exports.length
      ? g.exports.slice().reverse().map(x => `<button class="exp" data-path="${esc(x.path)}" title="${esc(x.path)}">${EXP_LABEL[x.type] || x.type} · saved ${fmtDate(x.at)}</button>`).join('')
      : '<span class="h-none">Nothing downloaded yet. Use “Download” below whenever you need a file.</span>';
    return `<article class="hcard" data-id="${g.id}">
      <div class="h-top"><div><h4>${esc(g.title)}</h4><span class="h-date">📅 Created ${fmtDate(g.createdAt)}</span></div><span class="badge">🎨 ${esc(g.themeName || themeName(g.theme))}</span></div>
      <div class="h-chips"><span>🎟 ${g.tickets} tickets</span><span>🔤 ${g.words} words · word sheet v${g.sheetVersion || 1}</span><span>🏷 ${esc(g.prefix)}-001 …</span><span>📄 ${g.sourceNames.map(esc).join(', ') || 'files'}</span></div>
      <div class="h-exports">${exps}</div>
      <div class="h-actions">
        <button class="pri" data-act="vwords">👁 View word sheet</button>
        <button class="pri" data-act="vtickets">👁 View tickets</button>
        <button data-act="dl">⬇ Download…</button>
        <button data-act="again" ${have ? '' : 'disabled title="The original files were deleted from History"'}>🔀 New set of words</button>
        <button class="danger" data-act="del">🗑 Delete</button>
      </div>
      <div class="h-dl hidden"><button data-act="xlsx">⬇ Tickets (Excel)</button><button data-act="pdf">⬇ Tickets (PDF)</button><button data-act="words">⬇ Word sheet (PDF)</button></div>
      <div class="vpanel hidden" data-p="words"></div>
      <div class="vpanel hidden" data-p="tickets"></div>
    </article>`;
  }).join('') : '<div class="empty">Nothing here yet.<br>Create your first tickets and they will be kept here with their word sheet, date and details.</div>';

  $('hSources').innerHTML = srcs.length ? srcs.map(s =>
    `<div class="scard"><input type="checkbox" data-id="${s.id}" ${state.selected.has(s.id) ? 'checked' : ''}>` +
    `<span class="s-ic">${s.ext === 'pdf' ? '📕' : s.ext === 'xlsx' ? '📗' : s.ext === 'docx' ? '📘' : '📄'}</span>` +
    `<div class="s-main"><b>${esc(s.name)}</b><small>Added ${fmtDate(s.addedAt)} · last used ${fmtDay(s.lastUsedAt)} · ${s.words} words · used in ${s.usedCount || 0} game(s)</small></div>` +
    `<button class="btn ghost small" data-act="use" data-id="${s.id}">Use again →</button>` +
    `<button class="x" data-act="delsrc" data-id="${s.id}" title="Delete">🗑</button></div>`).join('')
    : '<div class="empty">No uploaded files yet.<br>Files you add on the first page are saved here automatically.</div>';
  setTab(state.tab);
}

async function loadGameForUse(id) {
  if (gameCache.has(id)) return gameCache.get(id);
  const g = await native.histGetGame(id);
  const o = g.opts;
  if (o.themeData && !Render.themes.some(t => t.id === o.theme)) Render.registerTheme({ ...o.themeData, hist: true });
  const out = { id: g.id, opts: o, board: g.board, idxs: g.tickets, tickets: buildTickets(o, g.board, g.tickets),
    createdAt: g.createdAt, sourceNames: g.sourceNames, sourceIds: g.sourceIds, theme: g.theme };
  gameCache.set(id, out);
  return out;
}

// ---- view a word sheet / the tickets inside a history card ----
function ticketPage(card, g, p) {
  const n = g.tickets.length, pages = Math.ceil(n / 2);
  p = Math.max(0, Math.min(pages - 1, p));
  const panel = card.querySelector('[data-p="tickets"]');
  panel.dataset.page = p;
  panel.querySelector('.pv-body').style.cssText = Render.themeVars(g.theme);
  panel.querySelector('.pv-body').innerHTML = Render.ticketsInner(g.tickets.slice(p * 2, p * 2 + 2), g.opts, LOGO);
  panel.querySelector('.pg-info').textContent = `Tickets ${p * 2 + 1}–${Math.min(p * 2 + 2, n)} of ${n}`;
}
async function toggleView(card, kind) {
  const panel = card.querySelector(`[data-p="${kind}"]`);
  card.querySelectorAll('.vpanel').forEach(x => { if (x !== panel) x.classList.add('hidden'); });
  const open = panel.classList.toggle('hidden') === false;
  if (!open || panel.dataset.ready) return;
  const g = await loadGameForUse(card.dataset.id);
  panel.dataset.ready = '1';
  if (kind === 'words') {
    panel.innerHTML = `<h5>Word sheet · ${g.board.length} words</h5><div class="wchips">${g.board.map(b => `<span>${b.n}. ${esc(b.w)}${b.r ? `<small>${esc(b.r)}</small>` : ''}</span>`).join('')}</div>`;
  } else {
    panel.innerHTML = '<div class="pager"><button data-pg="prev">‹ Previous</button><span class="pg-info"></span><button data-pg="next">Next ›</button>' +
      '<input class="pg-go" type="number" min="1" placeholder="Ticket no.  e.g. 45"><button data-pg="go">Go</button></div><div class="tk-root preview pv-body"></div>';
    ticketPage(card, g, 0);
  }
}

$('hGames').onclick = async e => {
  const exp = e.target.closest('.exp');
  if (exp) { const ok = await native.showInFolder(exp.dataset.path); if (!ok) toast('That file has been moved or deleted. You can download it again with “Download”.', 'err'); return; }
  const pg = e.target.closest('[data-pg]');
  if (pg) {
    const card = pg.closest('.hcard'), g = await loadGameForUse(card.dataset.id), panel = pg.closest('.vpanel');
    let p = +panel.dataset.page || 0;
    if (pg.dataset.pg === 'prev') p--; else if (pg.dataset.pg === 'next') p++;
    else { const v = Math.floor(+panel.querySelector('.pg-go').value); if (v >= 1) p = Math.floor((v - 1) / 2); }
    return ticketPage(card, g, p);
  }
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const card = b.closest('.hcard'), id = card.dataset.id, act = b.dataset.act;
  try {
    if (act === 'dl') { card.querySelector('.h-dl').classList.toggle('hidden'); return; }
    if (act === 'vwords' || act === 'vtickets') { await toggleView(card, act === 'vwords' ? 'words' : 'tickets'); return; }
    if (act === 'del') {
      if (!confirm('Delete these tickets and their word sheet from History?\n(Files you already saved on your computer are not touched.)')) return;
      gameCache.delete(id); await native.histDelGame(id); toast('Deleted.'); renderHistory(); return;
    }
    if (act === 'again') {
      // same files, a brand-new set of words: jump straight to the word sheet
      const g = await loadGameForUse(id);
      await useSources(g.sourceIds, { replace: true });
      if (!goodFiles().length) { toast('The original files are not in History any more.', 'err'); return; }
      state.touched.add('title'); state.touched.add('prefix');
      setTitle(g.opts.title); $('prefix').value = g.opts.prefix;
      if (Render.themes.some(t => t.id === g.theme && !t.hist)) state.theme = g.theme;
      state.count = g.opts.count; state.tickets = null; state.dirty = true; state.sheetDirty = true; state.max = 0;
      saveSettings(); syncControls(); showView('create');
      if (setStep(1, true)) toast('New set of words ready. Please check the spellings.', 'ok'); else setStep(0, true);
      return;
    }
    // downloads again from an old game
    b.disabled = true;
    const g = await loadGameForUse(id);
    const saved = await exportGame(act, g);
    if (saved.path) {
      toast(saved.warning || 'Saved and noted in History.', 'ok');
      try { await renderHistory(); }
      catch (e) { toast(`The file was saved, but History could not refresh: ${cleanErr(e)}`, 'err'); }
    }
    else b.disabled = false;
  } catch (err) { toast(cleanErr(err), 'err'); renderHistory(true); }
};

function updateUseBar() {
  const n = state.selected.size;
  $('useBar').classList.toggle('hidden', !(state.tab === 'sources' && n));
  $('useTxt').textContent = n + ' file(s) selected';
}
$('hSources').onclick = async e => {
  const cb = e.target.closest('input[type=checkbox]');
  if (cb) { cb.checked ? state.selected.add(cb.dataset.id) : state.selected.delete(cb.dataset.id); updateUseBar(); return; }
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  if (b.dataset.act === 'use') await startWithSources([b.dataset.id]);
  if (b.dataset.act === 'delsrc') {
    if (!confirm('Delete this file from History?\n(Games already made from it are kept.)')) return;
    await native.histDelSource(b.dataset.id); state.selected.delete(b.dataset.id); renderHistory();
  }
};
$('useSel').onclick = () => startWithSources([...state.selected]);
async function startWithSources(ids) {
  await useSources(ids, { replace: true });
  state.touched.clear(); applyAuto();
  state.tickets = null; state.dirty = true; state.selected.clear();
  state.max = 0; showView('create'); setStep(0, true);
  toast('Files loaded. Add a title if you like, then create the word sheet.', 'ok');
}


// ====================================================================
//  START
// ====================================================================
loadCustom();
loadSettings();
syncControls();
renderFiles();
renderIdeas();
updateNav();
loadHistory().then(renderRecent);
window.addEventListener('online', () => {
   toast('Back online.', 'ok');
});

window.addEventListener('offline', () => {
   toast('Offline mode.');
});