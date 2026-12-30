// Pure client-side Microsoft Word (.docx / Office Open XML) generator for SuaraTeks
// Zero external dependencies. Produces a valid PKZIP OOXML archive with styled tables.

import { formatTime, formatRelativeDate, computeStats, buildTxt } from './utils.js';

function sanitizeXmlText(input) {
  return String(input ?? '')
    // Strip control chars illegal in XML 1.0 (keeps \t, \n, \r)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// =========================================================
// Minimal PKZIP Builder (Method 0 / STORE + CRC-32)
// =========================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipBlob(files, mimeType) {
  const encoder = new TextEncoder();
  const entries = files.map((f) => {
    const nameBytes = encoder.encode(f.name);
    const dataBytes = typeof f.content === 'string' ? encoder.encode(f.content) : f.content;
    return {
      nameBytes,
      dataBytes,
      crc: crc32(dataBytes),
      offset: 0,
    };
  });

  let localTotal = 0;
  let centralTotal = 0;
  for (const e of entries) {
    e.offset = localTotal;
    localTotal += 30 + e.nameBytes.length + e.dataBytes.length;
    centralTotal += 46 + e.nameBytes.length;
  }

  const totalSize = localTotal + centralTotal + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // MS-DOS timestamp (valid fixed date so Word never complains about zeroed date)
  const dosTime = (12 << 11) | (0 << 5) | 0; // 12:00:00
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 30;

  let pos = 0;
  for (const e of entries) {
    view.setUint32(pos, 0x04034b50, true); // Local file header signature
    view.setUint16(pos + 4, 20, true); // Version needed (2.0)
    view.setUint16(pos + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(pos + 8, 0, true); // Compression: 0 (STORE)
    view.setUint16(pos + 10, dosTime, true);
    view.setUint16(pos + 12, dosDate, true);
    view.setUint32(pos + 14, e.crc, true);
    view.setUint32(pos + 18, e.dataBytes.length, true);
    view.setUint32(pos + 22, e.dataBytes.length, true);
    view.setUint16(pos + 26, e.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true); // Extra field length
    pos += 30;

    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;

    out.set(e.dataBytes, pos);
    pos += e.dataBytes.length;
  }

  const centralStart = pos;
  for (const e of entries) {
    view.setUint32(pos, 0x02014b50, true); // Central directory signature
    view.setUint16(pos + 4, 20, true); // Version made by
    view.setUint16(pos + 6, 20, true); // Version needed
    view.setUint16(pos + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(pos + 10, 0, true); // Compression: STORE
    view.setUint16(pos + 12, dosTime, true);
    view.setUint16(pos + 14, dosDate, true);
    view.setUint32(pos + 16, e.crc, true);
    view.setUint32(pos + 20, e.dataBytes.length, true);
    view.setUint32(pos + 24, e.dataBytes.length, true);
    view.setUint16(pos + 28, e.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true); // Extra len
    view.setUint16(pos + 32, 0, true); // Comment len
    view.setUint16(pos + 34, 0, true); // Disk number
    view.setUint16(pos + 36, 0, true); // Internal attrs
    view.setUint32(pos + 38, 0, true); // External attrs
    view.setUint32(pos + 42, e.offset, true); // Relative offset
    pos += 46;

    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;
  }

  // End of Central Directory Record (EOCD)
  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true); // Disk number
  view.setUint16(pos + 6, 0, true); // Central dir start disk
  view.setUint16(pos + 8, entries.length, true);
  view.setUint16(pos + 10, entries.length, true);
  view.setUint32(pos + 12, centralTotal, true);
  view.setUint32(pos + 16, centralStart, true);
  view.setUint16(pos + 20, 0, true); // Comment length

  return new Blob([out], { type: mimeType });
}

// =========================================================
// WordprocessingML Helpers
// =========================================================
function wRun(text, opts = {}) {
  const { bold = false, italic = false, color = '0F172A', sizeHalfPt = 21, mono = false } = opts;
  const font = mono ? 'Consolas' : 'Calibri';
  const lines = String(text ?? '').split(/\r?\n/);
  const inner = lines
    .map((line, idx) => {
      const t = `<w:t xml:space="preserve">${sanitizeXmlText(line)}</w:t>`;
      return idx === 0 ? t : `<w:br/>${t}`;
    })
    .join('');

  return (
    `<w:r>` +
    `<w:rPr>` +
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` +
    (bold ? '<w:b/>' : '') +
    (italic ? '<w:i/>' : '') +
    `<w:color w:val="${color}"/>` +
    `<w:sz w:val="${sizeHalfPt}"/>` +
    `<w:szCs w:val="${sizeHalfPt}"/>` +
    `</w:rPr>` +
    inner +
    `</w:r>`
  );
}

function wParagraph(runsXml, opts = {}) {
  const {
    align = 'left',
    spaceBefore = 0,
    spaceAfter = 120,
    line = 276,
    shadingFill = '',
    leftBorderColor = '',
  } = opts;

  const borders = leftBorderColor
    ? `<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="${leftBorderColor}"/></w:pBdr>`
    : '';
  const shd = shadingFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${shadingFill}"/>` : '';

  return (
    `<w:p>` +
    `<w:pPr>` +
    `<w:jc w:val="${align}"/>` +
    borders +
    shd +
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/>` +
    `</w:pPr>` +
    runsXml +
    `</w:p>`
  );
}

function wSectionHeading(title) {
  return wParagraph(wRun(title, { bold: true, sizeHalfPt: 26, color: '0F766E' }), {
    spaceBefore: 260,
    spaceAfter: 110,
  });
}

function wCell(paragraphsXml, opts = {}) {
  const { widthDxa = 2000, fill = '', vAlign = 'top' } = opts;
  const shd = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '';
  return (
    `<w:tc>` +
    `<w:tcPr>` +
    `<w:tcW w:w="${widthDxa}" w:type="dxa"/>` +
    `<w:vAlign w:val="${vAlign}"/>` +
    shd +
    `<w:tcMar>` +
    `<w:top w:w="110" w:type="dxa"/>` +
    `<w:bottom w:w="110" w:type="dxa"/>` +
    `<w:left w:w="140" w:type="dxa"/>` +
    `<w:right w:w="140" w:type="dxa"/>` +
    `</w:tcMar>` +
    `</w:tcPr>` +
    paragraphsXml +
    `</w:tc>`
  );
}

function wTable(colWidths, rowsXml) {
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);
  const gridCols = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  return (
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="${totalWidth}" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>` +
    `<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>` +
    `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>` +
    `<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/>` +
    `</w:tblPr>` +
    `<w:tblGrid>${gridCols}</w:tblGrid>` +
    rowsXml +
    `</w:tbl>`
  );
}

// =========================================================
// Main DOCX Builder
// =========================================================
export function buildTranscriptDocxBlob(meta = {}, segments = [], insights = null) {
  const title = meta.title || 'Transkrip Audio';
  const fullText =
    meta.paragraphDirty && meta.paragraphText
      ? meta.paragraphText
      : buildTxt(segments, false, meta.paragraphText || '');
  const stats = computeStats(fullText, segments.length);
  const createdStr = formatRelativeDate(meta.createdAt || new Date().toISOString()) || '-';
  const durationStr = formatTime(meta.duration || segments.at(-1)?.end || 0);

  const bodyParts = [];

  // 1. Document Title & Subtitle
  bodyParts.push(
    wParagraph(wRun(title, { bold: true, sizeHalfPt: 36, color: '0F172A' }), {
      spaceBefore: 0,
      spaceAfter: 60,
    })
  );
  bodyParts.push(
    wParagraph(
      wRun('Laporan Transkripsi & Pelacakan Isi Audio — SuaraTeks', {
        italic: true,
        sizeHalfPt: 19,
        color: '64748B',
      }),
      { spaceAfter: 180 }
    )
  );

  // 2. Metadata Summary Table (2 pairs of key-value columns, total 9638 dxa)
  const metaWidths = [1800, 3019, 1800, 3019];
  const metaRows = [
    [
      ['Durasi Audio', durationStr],
      ['Tanggal', createdStr],
    ],
    [
      ['Bahasa', meta.language || 'Otomatis'],
      ['Mesin AI', meta.engine || 'SuaraTeks'],
    ],
    [
      ['Jumlah Kata', `${stats.words} kata (${stats.segments} segmen)`],
      ['Suasana / Kategori', insights?.tone || '-'],
    ],
  ]
    .map((pair) => {
      const cells = pair
        .flatMap(([k, v]) => [
          wCell(
            wParagraph(wRun(k, { bold: true, sizeHalfPt: 19, color: '475569' }), {
              spaceAfter: 0,
            }),
            { widthDxa: 1800, fill: 'F1F5F9', vAlign: 'center' }
          ),
          wCell(
            wParagraph(wRun(v, { sizeHalfPt: 19, color: '0F172A' }), { spaceAfter: 0 }),
            { widthDxa: 3019, fill: 'FFFFFF', vAlign: 'center' }
          ),
        ])
        .join('');
      return `<w:tr>${cells}</w:tr>`;
    })
    .join('');

  bodyParts.push(wTable(metaWidths, metaRows));

  // 3. Executive Summary (if available)
  if (insights?.summary) {
    bodyParts.push(wSectionHeading('Ringkasan Isi Audio'));
    bodyParts.push(
      wParagraph(wRun(insights.summary, { sizeHalfPt: 21, color: '0F172A' }), {
        shadingFill: 'F0FDFA',
        leftBorderColor: '0F766E',
        spaceBefore: 40,
        spaceAfter: 140,
      })
    );
  }

  // 4. Chapters Table (if available)
  if (Array.isArray(insights?.chapters) && insights.chapters.length > 0) {
    bodyParts.push(wSectionHeading('Peta Bab & Alur Waktu'));
    const chWidths = [700, 1850, 7088];
    const chHeader =
      `<w:tr><w:trPr><w:tblHeader/></w:trPr>` +
      wCell(
        wParagraph(wRun('Bab', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          align: 'center',
          spaceAfter: 0,
        }),
        { widthDxa: chWidths[0], fill: '0F766E', vAlign: 'center' }
      ) +
      wCell(
        wParagraph(wRun('Rentang Waktu', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          align: 'center',
          spaceAfter: 0,
        }),
        { widthDxa: chWidths[1], fill: '0F766E', vAlign: 'center' }
      ) +
      wCell(
        wParagraph(wRun('Topik & Ringkasan Bab', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          spaceAfter: 0,
        }),
        { widthDxa: chWidths[2], fill: '0F766E', vAlign: 'center' }
      ) +
      `</w:tr>`;

    const chBody = insights.chapters
      .map((ch, i) => {
        const bg = i % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        const descXml =
          wParagraph(wRun(ch.title || `Bab ${i + 1}`, { bold: true, sizeHalfPt: 20 }), {
            spaceAfter: ch.summary ? 40 : 0,
          }) +
          (ch.summary
            ? wParagraph(wRun(ch.summary, { sizeHalfPt: 19, color: '475569' }), {
                spaceAfter: 0,
              })
            : '');

        return (
          `<w:tr>` +
          wCell(
            wParagraph(wRun(String(i + 1), { bold: true, sizeHalfPt: 19 }), {
              align: 'center',
              spaceAfter: 0,
            }),
            { widthDxa: chWidths[0], fill: bg }
          ) +
          wCell(
            wParagraph(
              wRun(`${formatTime(ch.start)} - ${formatTime(ch.end)}`, {
                mono: true,
                sizeHalfPt: 18,
                color: '0F766E',
              }),
              { align: 'center', spaceAfter: 0 }
            ),
            { widthDxa: chWidths[1], fill: bg }
          ) +
          wCell(descXml, { widthDxa: chWidths[2], fill: bg }) +
          `</w:tr>`
        );
      })
      .join('');

    bodyParts.push(wTable(chWidths, chHeader + chBody));
  }

  // 5. Key Points & Action Items Table (if available)
  const hasKp = Array.isArray(insights?.keyPoints) && insights.keyPoints.length > 0;
  const hasAct = Array.isArray(insights?.actionItems) && insights.actionItems.length > 0;
  if (hasKp || hasAct) {
    bodyParts.push(wSectionHeading('Poin Penting & Tindak Lanjut'));
    const hlWidths = [1500, 1250, 6888];
    const hlHeader =
      `<w:tr><w:trPr><w:tblHeader/></w:trPr>` +
      wCell(
        wParagraph(wRun('Kategori', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          spaceAfter: 0,
        }),
        { widthDxa: hlWidths[0], fill: '0F766E', vAlign: 'center' }
      ) +
      wCell(
        wParagraph(wRun('Waktu', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          align: 'center',
          spaceAfter: 0,
        }),
        { widthDxa: hlWidths[1], fill: '0F766E', vAlign: 'center' }
      ) +
      wCell(
        wParagraph(wRun('Keterangan', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
          spaceAfter: 0,
        }),
        { widthDxa: hlWidths[2], fill: '0F766E', vAlign: 'center' }
      ) +
      `</w:tr>`;

    const combined = [
      ...(insights.keyPoints || []).map((k) => ({
        kind: 'Poin Penting',
        time: k.time,
        text: k.text,
      })),
      ...(insights.actionItems || []).map((a) => ({
        kind: a.done ? 'Tugas (Selesai)' : 'Tindak Lanjut',
        time: a.time,
        text: a.assignee ? `[${a.assignee}] ${a.text}` : a.text,
      })),
    ];

    const hlRows = combined
      .map((row, idx) => {
        const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        return (
          `<w:tr>` +
          wCell(
            wParagraph(wRun(row.kind, { bold: true, sizeHalfPt: 19, color: '0F766E' }), {
              spaceAfter: 0,
            }),
            { widthDxa: hlWidths[0], fill: bg }
          ) +
          wCell(
            wParagraph(
              wRun(formatTime(row.time), { mono: true, sizeHalfPt: 18, color: '334155' }),
              { align: 'center', spaceAfter: 0 }
            ),
            { widthDxa: hlWidths[1], fill: bg }
          ) +
          wCell(
            wParagraph(wRun(row.text, { sizeHalfPt: 20 }), { spaceAfter: 0 }),
            { widthDxa: hlWidths[2], fill: bg }
          ) +
          `</w:tr>`
        );
      })
      .join('');

    bodyParts.push(wTable(hlWidths, hlHeader + hlRows));
  }

  // 6. Main Transcript Table (No | Waktu | Pembicara | Isi Transkripsi)
  bodyParts.push(wSectionHeading('Tabel Transkripsi Lengkap'));

  const effectiveSegments =
    segments.length > 0
      ? segments
      : [
          {
            start: 0,
            end: meta.duration || 0,
            speaker: '-',
            text: fullText || '(Kosong)',
          },
        ];

  const trWidths = [640, 1650, 1750, 5598]; // Total = 9638 dxa
  const trHeader =
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>` +
    wCell(
      wParagraph(wRun('No', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
        align: 'center',
        spaceAfter: 0,
      }),
      { widthDxa: trWidths[0], fill: '0F766E', vAlign: 'center' }
    ) +
    wCell(
      wParagraph(wRun('Waktu', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
        align: 'center',
        spaceAfter: 0,
      }),
      { widthDxa: trWidths[1], fill: '0F766E', vAlign: 'center' }
    ) +
    wCell(
      wParagraph(wRun('Pembicara', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
        spaceAfter: 0,
      }),
      { widthDxa: trWidths[2], fill: '0F766E', vAlign: 'center' }
    ) +
    wCell(
      wParagraph(wRun('Isi Transkripsi', { bold: true, sizeHalfPt: 19, color: 'FFFFFF' }), {
        spaceAfter: 0,
      }),
      { widthDxa: trWidths[3], fill: '0F766E', vAlign: 'center' }
    ) +
    `</w:tr>`;

  const trRows = effectiveSegments
    .map((seg, i) => {
      const bg = i % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const timeRange =
        seg.end > seg.start
          ? `${formatTime(seg.start)} - ${formatTime(seg.end)}`
          : formatTime(seg.start);
      const speakerLabel = seg.speaker && seg.speaker.trim() ? seg.speaker.trim() : '-';

      return (
        `<w:tr>` +
        wCell(
          wParagraph(wRun(String(i + 1), { sizeHalfPt: 19, color: '64748B' }), {
            align: 'center',
            spaceAfter: 0,
          }),
          { widthDxa: trWidths[0], fill: bg }
        ) +
        wCell(
          wParagraph(
            wRun(timeRange, { mono: true, sizeHalfPt: 18, color: '0F766E', bold: true }),
            { align: 'center', spaceAfter: 0 }
          ),
          { widthDxa: trWidths[1], fill: bg }
        ) +
        wCell(
          wParagraph(
            wRun(speakerLabel, {
              bold: speakerLabel !== '-',
              sizeHalfPt: 19,
              color: speakerLabel !== '-' ? '0F172A' : '94A3B8',
            }),
            { spaceAfter: 0 }
          ),
          { widthDxa: trWidths[2], fill: bg }
        ) +
        wCell(
          wParagraph(wRun(seg.text || '', { sizeHalfPt: 21, color: '0F172A' }), {
            spaceAfter: 0,
            line: 288,
          }),
          { widthDxa: trWidths[3], fill: bg }
        ) +
        `</w:tr>`
      );
    })
    .join('');

  bodyParts.push(wTable(trWidths, trHeader + trRows));
  bodyParts.push(wParagraph('', { spaceAfter: 0 }));

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>` +
    bodyParts.join('') +
    `<w:sectPr>` +
    `<w:pgSz w:w="11906" w:h="16838"/>` +
    `<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>` +
    `</w:sectPr>` +
    `</w:body>` +
    `</w:document>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults>` +
    `<w:rPrDefault><w:rPr>` +
    `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>` +
    `<w:sz w:val="21"/><w:szCs w:val="21"/>` +
    `<w:lang w:val="id-ID" w:eastAsia="en-US" w:bidi="ar-SA"/>` +
    `</w:rPr></w:rPrDefault>` +
    `</w:docDefaults>` +
    `</w:styles>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  return createZipBlob(
    [
      { name: '[Content_Types].xml', content: contentTypesXml },
      { name: '_rels/.rels', content: rootRelsXml },
      { name: 'word/_rels/document.xml.rels', content: docRelsXml },
      { name: 'word/styles.xml', content: stylesXml },
      { name: 'word/document.xml', content: documentXml },
    ],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}
