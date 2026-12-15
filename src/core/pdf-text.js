function renderPdfPage(pageData) {
  return pageData.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false
  }).then(content => {
    const lines = [''];
    let lineY = null;
    let forceNewLine = false;
    let prevEnd = null;
    let prevStr = '';

    for (const item of content.items) {
      if (!item.str) continue;

      const y = item.transform && item.transform[5];
      const height = Number(item.height) || 0;
      const tolerance = Math.max(2, Math.min(5, height * 0.5));
      const newLine = forceNewLine ||
        (Number.isFinite(y) && lineY !== null && Math.abs(y - lineY) > tolerance);

      if (newLine) {
        lines.push('');
        lineY = Number.isFinite(y) ? y : null;
      } else if (lineY === null && Number.isFinite(y)) {
        lineY = y;
      }

      // add a space only when there is a clear visible gap and no space exists already
      const x = item.transform && item.transform[4];
      const width = Number(item.width) || 0;
      if (!newLine && prevEnd !== null && Number.isFinite(x) &&
          x - prevEnd > Math.max(1, height * 0.25) &&
          !/[\s\u0C4D\u200c\u200d]$/u.test(prevStr) &&
          !/^[\s\p{M}\u200c\u200d]/u.test(item.str)) {
        lines[lines.length - 1] += ' ';
      }
      lines[lines.length - 1] += item.str;
      prevEnd = Number.isFinite(x) && width > 0 ? x + width : null;
      prevStr = item.str;
      forceNewLine = Boolean(item.hasEOL);
    }

    return lines.join('\n');
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = renderPdfPage;
