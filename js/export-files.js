// ---------- exportação: gravação de arquivos ----------
// Escritores mínimos para PDF (uma imagem JPEG por página) e ZIP (sem compressão: PNG já é comprimido).
// Evitam dependências extras: jsPDF e JSZip pesam muito mais do que este código inteiro.
const ExportFiles = (() => {
  const enc = new TextEncoder();

  // ---------- CRC32 ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ---------- ZIP ----------
  // files: [{ name, data: Uint8Array }]
  function zip(files) {
    const chunks = [], central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const file of files) {
      const name = enc.encode(file.name);
      const crc = crc32(file.data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // nomes em UTF-8
      local.setUint16(8, 0, true);      // sem compressão
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, file.data.length, true);
      local.setUint32(22, file.data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      chunks.push(new Uint8Array(local.buffer), name, file.data);

      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true);
      cd.setUint16(12, dosTime, true);
      cd.setUint16(14, dosDate, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, file.data.length, true);
      cd.setUint32(24, file.data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + file.data.length;
    }
    const cdSize = central.reduce((n, c) => n + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  // ---------- PDF ----------
  // pages: [{ jpeg: Uint8Array, width, height (px da imagem), pw, ph (pontos da página) }]
  function pdf(pages, { title = 'Roteiro' } = {}) {
    const parts = [];
    const offsets = [];
    let size = 0;
    const push = (data) => { const b = typeof data === 'string' ? enc.encode(data) : data; parts.push(b); size += b.length; };
    const object = (num, body) => { offsets[num] = size; push(`${num} 0 obj\n${body}\nendobj\n`); };
    const hex16 = (text) => `<FEFF${[...String(text)].map((ch) => ch.codePointAt(0).toString(16).padStart(4, '0')).join('').toUpperCase()}>`;
    const utf16 = (text) => {
      // codePoints acima de 0xFFFF viram pares substitutos
      let out = '';
      for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).padStart(4, '0');
      return `<FEFF${out.toUpperCase()}>`;
    };
    const f = (n) => (Math.round(n * 100) / 100).toString();

    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
    object(3, `<< /Title ${utf16(title)} /Producer (Mundo Afora) /Creator (Mundo Afora) /CreationDate (${stamp}) >>`);
    pages.forEach((p, i) => {
      const pageNum = 4 + i * 3, contentNum = pageNum + 1, imageNum = pageNum + 2;
      object(pageNum, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.pw)} ${f(p.ph)}] /Resources << /XObject << /Im0 ${imageNum} 0 R >> >> /Contents ${contentNum} 0 R >>`);
      const content = `q ${f(p.pw)} 0 0 ${f(p.ph)} 0 0 cm /Im0 Do Q`;
      object(contentNum, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      offsets[imageNum] = size;
      push(`${imageNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push('\nendstream\nendobj\n');
    });
    const total = 4 + pages.length * 3;
    const xref = size;
    let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let n = 1; n < total; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
    push(table);
    push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }


  // ---------- PDF textual (Helvetica / WinAnsi, texto selecionável e pesquisável) ----------
  const CP1252_SPECIAL = new Map([
    ['€', 0x80], ['‚', 0x82], ['ƒ', 0x83], ['„', 0x84], ['…', 0x85], ['†', 0x86], ['‡', 0x87],
    ['ˆ', 0x88], ['‰', 0x89], ['Š', 0x8a], ['‹', 0x8b], ['Œ', 0x8c], ['Ž', 0x8e], ['‘', 0x91],
    ['’', 0x92], ['“', 0x93], ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97], ['˜', 0x98],
    ['™', 0x99], ['š', 0x9a], ['›', 0x9b], ['œ', 0x9c], ['ž', 0x9e], ['Ÿ', 0x9f],
  ]);
  const HELVETICA_REGULAR = [278,278,355,556,556,889,667,222,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,222,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const HELVETICA_BOLD = [278,333,474,556,556,889,722,278,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,278,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  const WIN_1252_UNICODE = (() => {
    const values = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 0; i < 0x20; i++) values[i] = null;
    [0x81,0x8d,0x8f,0x90,0x9d].forEach((i) => { values[i] = null; });
    for (const [ch, code] of CP1252_SPECIAL) values[code] = ch.codePointAt(0);
    return values;
  })();
  function winAnsiCode(ch) {
    if (CP1252_SPECIAL.has(ch)) return CP1252_SPECIAL.get(ch);
    const code = ch.codePointAt(0);
    if (code >= 0x20 && code <= 0x7e) return code;
    if (code >= 0xa0 && code <= 0xff) return code;
    return null;
  }
  function cleanPdfText(value) {
    return String(value ?? '').normalize('NFC').replace(/[\u200d\ufe0e\ufe0f]/g, '')
      .replace(/[^\x20-\x7e\u00a0-\u00ff\u20ac\u2013\u2014\u2018\u2019\u201a-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2122]/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function encodeWinAnsi(value) {
    const bytes = [];
    for (const ch of cleanPdfText(value)) {
      const code = winAnsiCode(ch);
      if (code != null) bytes.push(code);
      else if (/\s/.test(ch)) bytes.push(0x20);
    }
    return new Uint8Array(bytes);
  }
  function hexBytes(bytes) { return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(); }
  function toUtf16Hex(codePoint) {
    if (codePoint <= 0xffff) return codePoint.toString(16).padStart(4, '0').toUpperCase();
    const n = codePoint - 0x10000;
    return `${(0xd800 + (n >> 10)).toString(16)}${(0xdc00 + (n & 0x3ff)).toString(16)}`.toUpperCase();
  }
  function makeToUnicodeCMap() {
    const entries = WIN_1252_UNICODE.map((cp, code) => cp == null ? null : `<${code.toString(16).padStart(2, '0').toUpperCase()}> <${toUtf16Hex(cp)}>`).filter(Boolean);
    const chunks = [];
    for (let i = 0; i < entries.length; i += 100) chunks.push(`${Math.min(100, entries.length - i)} beginbfchar\n${entries.slice(i, i + 100).join('\n')}\nendbfchar`);
    return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /MundoAfora-WinAnsi def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${chunks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
  }
  function pdfCharWidth(ch, bold = false) {
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')[0] || ch;
    const code = base.codePointAt(0);
    if (code >= 32 && code <= 126) return (bold ? HELVETICA_BOLD : HELVETICA_REGULAR)[code - 32] || 500;
    if (ch === '•') return 350;
    if (ch === '–' || ch === '—') return ch === '–' ? 556 : 1000;
    if (ch === '€') return 556;
    if (ch === ' ') return 278;
    return 500;
  }
  function textWidth(text, size, bold = false) {
    return [...cleanPdfText(text)].reduce((total, ch) => total + pdfCharWidth(ch, bold), 0) * size / 1000;
  }
  function wrapPdfText(text, maxWidth, size, bold = false) {
    const words = cleanPdfText(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && textWidth(candidate, size, bold) > maxWidth) { lines.push(line); line = word; }
      else line = candidate;
      if (textWidth(line, size, bold) > maxWidth) {
        let part = '';
        for (const ch of line) {
          if (part && textWidth(part + ch, size, bold) > maxWidth) { lines.push(part); part = ch; }
          else part += ch;
        }
        line = part;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function textPdf(blocks, { title = 'Roteiro', paper = 'a4', fontSize = 10, color = '#2f5d8a' } = {}) {
    const dims = paper === 'letter' ? [612, 792] : [595.28, 841.89];
    const [pw, ph] = dims;
    const marginX = 42, marginTop = 46, marginBottom = 42;
    const contentW = pw - marginX * 2;
    const accent = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(color)) ? String(color) : '#2f5d8a';
    const pageContents = [];
    let commands = [], y = ph - marginTop;
    const f = (n) => (Math.round(n * 100) / 100).toString();
    const rgb = (hex) => {
      const h = String(hex || '#24323f').replace('#', '');
      const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16) || 0;
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(f).join(' ');
    };
    const pushPage = () => {
      if (commands.length) pageContents.push(commands.join(''));
      commands = [];
      y = ph - marginTop;
    };
    const ensure = (height) => { if (y - height < marginBottom) pushPage(); };
    const drawLine = (text, x, baseline, size, color, bold = false) => {
      const bytes = encodeWinAnsi(text);
      commands.push(`${rgb(color)} rg\n/F${bold ? 2 : 1} ${f(size)} Tf\n1 0 0 1 ${f(x)} ${f(baseline)} Tm\n<${hexBytes(bytes)}> Tj\n`);
    };
    const paragraph = (text, { x = marginX, width = contentW, size = fontSize, color = '#263544', bold = false, lineHeight = size * 1.42, before = 0, after = 4 } = {}) => {
      const lines = wrapPdfText(text, width, size, bold);
      y -= before;
      lines.forEach((line) => {
        ensure(lineHeight);
        drawLine(line, x, y - size, size, color, bold);
        y -= lineHeight;
      });
      y -= after;
    };
    const drawCover = (block) => {
      pushPage();
      const titleText = cleanPdfText(block.title || title);
      const titleSize = Math.min(28, Math.max(22, fontSize * 2.4));
      const titleLines = wrapPdfText(titleText, contentW, titleSize, true);
      const centerY = ph * 0.57;
      drawLine('MUNDO AFORA  ·  ROTEIRO DE VIAGEM', marginX, centerY + 90, 9, accent, true);
      let ty = centerY + 46;
      titleLines.forEach((line) => { drawLine(line, marginX, ty - titleSize, titleSize, accent, true); ty -= titleSize * 1.28; });
      if (block.subtitle) drawLine(block.subtitle, marginX, ty - 12, 12, '#66727d', false);
      commands.push(`${rgb(accent)} RG\n1 w\n${f(marginX)} ${f(ty - 28)} m ${f(pw - marginX)} ${f(ty - 28)} l S\n`);
      pushPage();
    };

    for (const block of blocks || []) {
      if (!block) continue;
      if (block.type === 'cover') { drawCover(block); continue; }
      if (block.newPage) pushPage();
      if (block.type === 'rule') {
        ensure(12);
        y -= 4;
        commands.push(`${rgb(accent)} RG\n0.7 w\n${f(marginX)} ${f(y)} m ${f(pw - marginX)} ${f(y)} l S\n`);
        y -= 9;
        continue;
      }
      if (block.type === 'heading') {
        paragraph(block.text, { size: Math.max(14, fontSize + 4), color: accent, bold: true, before: 12, after: 7, lineHeight: Math.max(14, fontSize + 4) * 1.2 });
        continue;
      }
      if (block.type === 'subheading') {
        paragraph(block.text, { size: fontSize + 1, color: accent, bold: true, before: 8, after: 3 });
        continue;
      }
      if (block.type === 'stop') {
        const titleSize = fontSize + 0.5;
        const leftCol = 62;
        const indent = marginX + 72;
        const title = block.text || '';
        const lines = wrapPdfText(title, contentW - leftCol - 4, titleSize, true);
        const details = (block.details || []).filter(Boolean);
        const detailLines = details.flatMap((d) => wrapPdfText(d, contentW - leftCol - 14, fontSize - 0.6, false));
        const estimatedHeight = 11 + Math.max(fontSize * 1.5, lines.length * fontSize * 1.32)
          + detailLines.length * fontSize * 1.26;
        ensure(estimatedHeight);
        y -= 5;
        if (block.time) drawLine(block.time, marginX, y - fontSize, fontSize - 0.5, accent, true);
        commands.push(`${rgb(accent)} RG\n0.8 w\n${f(marginX + 58)} ${f(y + 3)} m ${f(marginX + 58)} ${f(y - fontSize * 1.5)} l S\n`);
        lines.forEach((line) => {
          ensure(fontSize * 1.32);
          drawLine(line, indent, y - titleSize, titleSize, accent, true);
          y -= fontSize * 1.32;
        });
        detailLines.forEach((line) => {
          ensure(fontSize * 1.26);
          drawLine(line, indent + 4, y - (fontSize - 0.6), fontSize - 0.6, '#66727d', false);
          y -= fontSize * 1.26;
        });
        y -= 6;
        continue;
      }
      if (block.type === 'meta') {
        paragraph(block.text, { size: fontSize - 0.7, color: '#66727d', before: 0, after: 5, x: marginX + 2, width: contentW - 2 });
        continue;
      }
      if (block.type === 'spacer') { y -= Math.max(3, Number(block.size) || 7); continue; }
      paragraph(block.text, { size: fontSize, color: block.color || '#263544', before: 0, after: 5, x: marginX + (block.indent || 0), width: contentW - (block.indent || 0) });
    }
    if (commands.length || !pageContents.length) pushPage();

    const toUnicode = makeToUnicodeCMap();
    const cmapBytes = enc.encode(toUnicode);
    const parts = [], offsets = [];
    let size = 0;
    const push = (data) => { const b = typeof data === 'string' ? enc.encode(data) : data; parts.push(b); size += b.length; };
    const object = (num, body) => { offsets[num] = size; push(`${num} 0 obj\n${body}\nendobj\n`); };
    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pageContents.map((_, i) => `${7 + i * 2} 0 R`).join(' ');
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pageContents.length} >>`);
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const stamp = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
    object(3, `<< /Title <${hexBytes(encodeWinAnsi(title))}> /Producer (Mundo Afora) /Creator (Mundo Afora) /CreationDate (${stamp}) >>`);
    offsets[4] = size; push(`4 0 obj\n<< /Length ${cmapBytes.length} >>\nstream\n`); push(cmapBytes); push('\nendstream\nendobj\n');
    object(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode 4 0 R >>');
    object(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding /ToUnicode 4 0 R >>');
    pageContents.forEach((content, i) => {
      const pageNum = 7 + i * 2, streamNum = pageNum + 1, bytes = enc.encode(content);
      object(pageNum, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pw)} ${f(ph)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents ${streamNum} 0 R >>`);
      offsets[streamNum] = size; push(`${streamNum} 0 obj\n<< /Length ${bytes.length} >>\nstream\n`); push(bytes); push('\nendstream\nendobj\n');
    });
    const total = 7 + pageContents.length * 2;
    const xref = size;
    let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let n = 1; n < total; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
    push(table);
    push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return { blob: new Blob(parts, { type: 'application/pdf' }), pageCount: pageContents.length };
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  return { zip, pdf, textPdf, download, crc32 };
})();
