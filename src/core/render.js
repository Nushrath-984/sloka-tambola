(function (root) {
  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const css = `
@font-face { font-family: 'Noto Sans Telugu'; font-weight: 400; src: url('fonts/NotoSansTelugu-400.woff2') format('woff2'); }
@font-face { font-family: 'Noto Sans Telugu'; font-weight: 700; src: url('fonts/NotoSansTelugu-700.woff2') format('woff2'); }
@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; }
.tk-root, .tk-root * { font-family: 'Noto Sans Telugu','Nirmala UI','Gautami','Mangal','Segoe UI','Liberation Sans',Arial,sans-serif; }
.page { height: 276mm; page-break-after: always; break-after: page; display: flex; flex-direction: column; gap: 14mm; padding-top: 4mm; }
.page:last-child { page-break-after: auto; break-after: auto; }
.ticket { border: 0.6mm solid var(--tk-border,#c46a80); border-radius: var(--tk-radius,4mm); background: var(--tk-bg,#fffafa); padding: 4mm 5mm 3mm; color: var(--tk-text,#5a1030); }
.t-head { display: flex; align-items: center; justify-content: center; gap: 3mm; padding-bottom: 2.5mm; margin-bottom: 3mm; border-bottom: 0.5mm solid var(--tk-main,#7a1030); }
.t-head .logo { width: 14mm; height: 14mm; object-fit: contain; }
.t-title { font-size: 15pt; font-weight: 700; color: var(--tk-main,#7a1030); }
.ticket table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.ticket td { border: 0.5mm solid var(--tk-main,#7a1030); height: 26mm; text-align: center; vertical-align: middle; padding: 1.5mm; background: var(--tk-cell,#fff); }
.w { font-weight: 700; line-height: 1.35; color: var(--tk-word,#3b0a18); overflow-wrap: anywhere; }
.r { font-size: 8.5pt; color: #555; margin-top: 1mm; overflow-wrap: anywhere; }
.t-foot { text-align: center; font-weight: 700; font-size: 9pt; color: var(--tk-main,#7a1030); margin-top: 2.5mm; }
.caller-head { text-align: center; color: var(--tk-main,#7a1030); border-bottom: 0.5mm solid var(--tk-main,#7a1030); margin-bottom: 4mm; padding-bottom: 2mm; }
.caller-head h1 { font-size: 16pt; margin: 0 0 1mm; }
.caller-head p { font-size: 10pt; margin: 0; color: #555; }
.caller { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 0.3mm solid #b9a; border-left: 0.3mm solid #b9a; }
.c-item { border-right: 0.3mm solid #b9a; border-bottom: 0.3mm solid #b9a; padding: 1.5mm 2mm; min-height: 12mm; break-inside: avoid; display: flex; gap: 2mm; align-items: flex-start; }
.c-no { font-size: 8pt; color: #888; min-width: 6mm; padding-top: 1mm; }
.c-w { font-weight: 700; font-size: 10.5pt; color: var(--tk-word,#3b0a18); overflow-wrap: anywhere; }
.c-r { font-size: 7.5pt; color: #666; }
.t-head { background: var(--tk-head-bg, transparent); border-radius: 2mm; padding-left: 3mm; padding-right: 3mm; }
.t-head .t-title { color: var(--tk-head-fg, var(--tk-main,#7a1030)); }
.t-head .logo { background: var(--tk-logo-bg, transparent); border-radius: 50%; }
.ticket { background-image: var(--tk-img, none); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; }
`;


  // ---- ticket templates (colours + shape) ----
  const T = (id, name, note, border, bg, main, text, word, cell, radius, headBg, headFg, logoBg) =>
    ({ id, name, note, v: { border, bg, main, text, word, cell, radius, 'head-bg': headBg, 'head-fg': headFg, 'logo-bg': logoBg } });
  const themes = [
    T('classic', 'Classic Maroon', 'The original look', '#c46a80', '#fffafa', '#7a1030', '#5a1030', '#3b0a18', '#ffffff', '4mm', 'transparent', '#7a1030', 'transparent'),
    T('gold', 'Temple Gold', 'Rich header band', '#c9962b', '#fffbee', '#8a5a00', '#5b3d00', '#3b2600', '#fffdf6', '3mm', '#8a5a00', '#fff3cf', '#ffffff'),
    T('lotus', 'Lotus Pink', 'Soft and rounded', '#e58bb0', '#fff5f9', '#b0235f', '#7c1744', '#4a0d29', '#ffffff', '6mm', 'transparent', '#b0235f', 'transparent'),
    T('peacock', 'Peacock Teal', 'Cool and fresh', '#3aa6a0', '#f2fbfa', '#0b5d66', '#0b4a52', '#05343a', '#ffffff', '4mm', '#0b5d66', '#e6fffb', '#ffffff'),
    T('saffron', 'Saffron Glow', 'Warm and festive', '#f0a04b', '#fff8ef', '#c2500a', '#8a3a06', '#4a1f02', '#fffdf9', '4mm', 'transparent', '#c2500a', 'transparent'),
    T('royal', 'Royal Purple', 'Bold header band', '#8f6bb8', '#fbf8ff', '#4b1d6b', '#3d1658', '#25083a', '#ffffff', '2mm', '#4b1d6b', '#f1e4ff', '#ffffff'),
    T('mono', 'Black & White', 'Saves printer ink', '#333333', '#ffffff', '#000000', '#111111', '#000000', '#ffffff', '1mm', 'transparent', '#000000', 'transparent')
  ];
  const find = id => themes.find(t => t.id === id) || themes[0];
  const themeVars = id => {
    const t = find(id);
    return Object.entries(t.v).map(([k, v]) => `--tk-${k}:${v};`).join('') + (t.img ? `--tk-img:url("${t.img}");` : '');
  };
  // custom templates (made by the user, or from an uploaded image) are added at run time
  const registerTheme = t => { const i = themes.findIndex(x => x.id === t.id); if (i >= 0) themes[i] = t; else themes.push(t); return t; };
  const removeTheme = id => { const i = themes.findIndex(x => x.id === id && x.custom); if (i >= 0) themes.splice(i, 1); };
  const themeMain = id => find(id).v.main.replace('#', '').toUpperCase();

  function fontPt(text) {
    const n = Array.from(text).length;
    return n <= 9 ? 15 : n <= 13 ? 13 : n <= 17 ? 11.5 : n <= 24 ? 10 : 8.5;
  }

  // t = { no, cells: [[{w,r} x5] x3] }
  function ticketHtml(t, o, logoSrc) {
    const rows = t.cells.map(row =>
      '<tr>' + row.map(c =>
        `<td><div class="w" style="font-size:${fontPt(c.w)}pt">${esc(c.w)}</div>` +
        (o.roman && c.r ? `<div class="r">${esc(c.r)}</div>` : '') + '</td>'
      ).join('') + '</tr>'
    ).join('');
    return `<div class="ticket"><div class="t-head"><img class="logo" src="${esc(logoSrc)}" alt="">` +
      `<div class="t-title">${esc(o.title)} — Ticket No: ${esc(t.no)}</div></div>` +
      `<table>${rows}</table><div class="t-foot">${esc(o.footer)}</div></div>`;
  }

  // Preview: tickets one after another
  function ticketsInner(tickets, o, logoSrc) {
    return tickets.map(t => ticketHtml(t, o, logoSrc)).join('');
  }

  // Print document: 2 tickets per A4 page
  function ticketsDoc(tickets, o, logoSrc) {
    let pages = '';
    for (let i = 0; i < tickets.length; i += 2)
      pages += '<div class="page">' + tickets.slice(i, i + 2).map(t => ticketHtml(t, o, logoSrc)).join('') + '</div>';
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(o.title)}</title><style>${css}</style></head>` +
      `<body class="tk-root" style="margin:0;${themeVars(o.theme)}">${pages}</body></html>`;
  }

  // Caller sheet: the host ticks words as they are called
  function callerDoc(board, o) {
    const items = board.map(b =>
      `<div class="c-item"><span class="c-no">${b.n}</span><div><div class="c-w">${esc(b.w)}</div>` +
      (o.roman && b.r ? `<div class="c-r">${esc(b.r)}</div>` : '') + '</div></div>').join('');
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Word Sheet</title><style>${css}</style></head>` +
      `<body class="tk-root" style="margin:0;${themeVars(o.theme)}"><div class="caller-head"><h1>${esc(o.title)} — Word Sheet</h1>` +
      `<p>${esc(o.footer)} · ${board.length} words${o.date ? ' · ' + esc(o.date) : ''}</p></div><div class="caller">${items}</div></body></html>`;
  }

  const api = { esc, css, themes, themeVars, themeMain, registerTheme, removeTheme, ticketsInner, ticketsDoc, callerDoc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Render = api;
})(typeof window !== 'undefined' ? window : globalThis);
