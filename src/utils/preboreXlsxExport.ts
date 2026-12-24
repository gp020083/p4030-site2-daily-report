export interface PreboreCalcRow {
  id: string;
  pileNo: string;
  zone: string;
  isValidSite2: boolean;
  typeLabel: string;
  bedrockCategory: string;
  pileShoe: string;
  cutOff: number | null;
  tfl: number | null;
  officialToe: number | null;
  manualToe: string;
  measuredGl: string;
  stickUp: string;
  remark: string;
}

export interface PreboreCalcComputed {
  effectiveToe: number | null;
  isManualTrial: boolean;
  isUnlisted: boolean;
  glNum: number | null;
  groundDepthM: number | null;
  stickUpNum: number | null;
  casingTopDepthM: number | null;
}

export function computePreboreRow(row: PreboreCalcRow): PreboreCalcComputed {
  const manualNum = row.manualToe.trim() !== '' ? Number.parseFloat(row.manualToe) : NaN;
  const hasManual = Number.isFinite(manualNum);
  const officialOk = row.officialToe !== null && Number.isFinite(row.officialToe);
  const effectiveToe = hasManual ? manualNum : officialOk ? row.officialToe : null;
  const isManualTrial = hasManual && (!officialOk || Math.abs(manualNum - (row.officialToe as number)) > 1e-6);
  const isUnlisted = row.isValidSite2 && !officialOk;

  const glParsed = row.measuredGl.trim() !== '' ? Number.parseFloat(row.measuredGl) : NaN;
  const glNum = Number.isFinite(glParsed) ? glParsed : null;
  const groundDepthM =
    effectiveToe !== null && glNum !== null ? Math.round((glNum - effectiveToe) * 100) / 100 : null;

  const suParsed = row.stickUp.trim() !== '' ? Number.parseFloat(row.stickUp) : NaN;
  const stickUpNum = Number.isFinite(suParsed) ? suParsed : null;
  const casingTopDepthM =
    groundDepthM !== null && stickUpNum !== null
      ? Math.round((groundDepthM + stickUpNum) * 100) / 100
      : null;

  return {
    effectiveToe,
    isManualTrial,
    isUnlisted,
    glNum,
    groundDepthM,
    stickUpNum,
    casingTopDepthM,
  };
}

function xmlEscape(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx0: number): string {
  let n = idx0 + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

// Style indices matching STYLES_XML below:
// 0: default
// 1: title (merged A1:N1, bold 14pt navy text)
// 2: subtitle (merged A2:N2, 9.5pt slate)
// 3: header (navy #1F3864 fill, white bold 10pt, thin border, wrap, center)
// 4: text center thin border
// 5: text bold center thin border (Pile No.)
// 6: text left thin border (Remark)
// 7: level +0.000;-0.000;0.000 center thin border
// 8: GL blue bold 0.00 light-blue fill #E8F1FD thin border
// 9: ground depth bold 0.00 center thin border
// 10: warning orange fill #FDE68A bold center thin border
// 11: warning orange fill #FDE68A level +0.000;-0.000;0.000 center thin border
// 12: manual trial amber fill #FEF3C7 level +0.000;-0.000;0.000 center thin border
// 13: manual trial amber fill #FEF3C7 bold 0.00 center thin border
// 14: stick-up 0.00 center thin border

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="+0.000;-0.000;0.000"/>
    <numFmt numFmtId="165" formatCode="0.00"/>
    <numFmt numFmtId="166" formatCode="0.000"/>
  </numFmts>
  <fonts count="7">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF1F3864"/><name val="Calibri"/></font>
    <font><sz val="9.5"/><color rgb="FF475569"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF92400E"/><name val="Calibri"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FD"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDE68A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="15">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="5" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="6" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const HEADERS_14 = [
  'No.',
  'Pile No.',
  'Zone',
  'N200 / Refusal',
  'Bedrock Category',
  'Pile Shoe',
  'Cut-off Level mPD',
  'Tent. Founding Level mPD',
  'Tent. Pre-bore Toe mPD',
  'Measured GL mPD',
  '地面數 m',
  'Casing Stick-up Above GL m',
  'Depth from Casing Top m',
  'Remark',
];

const COL_WIDTHS = [6, 13, 8, 15, 16, 12, 16, 18, 18, 16, 13, 18, 18, 28];

function cellStr(ref: string, val: string, style: number): string {
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(val)}</t></is></c>`;
}

function cellNum(ref: string, val: number, style: number): string {
  return `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
}

function cellEmpty(ref: string, style: number): string {
  return `<c r="${ref}" s="${style}"/>`;
}

function cellFormula(ref: string, formula: string, cached: number | null, style: number): string {
  const vTag = cached !== null ? `<v>${cached}</v>` : '';
  return `<c r="${ref}" s="${style}"><f>${xmlEscape(formula)}</f>${vTag}</c>`;
}

function buildSheetXml(rows: PreboreCalcRow[], dateIso: string, sourceLabel: string): string {
  const colsXml = COL_WIDTHS.map(
    (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
  ).join('');

  const sheetRows: string[] = [];
  sheetRows.push(`<row r="1" ht="26" customHeight="1">${cellStr('A1', `P4030 Site 2 Pre-bore Depth Calculation — ${dateIso}`, 1)}</row>`);
  sheetRows.push(`<row r="2" ht="18" customHeight="1">${cellStr('A2', `Source: ${sourceLabel} · Formula K = J - I · M = K + L`, 2)}</row>`);
  sheetRows.push(`<row r="3" ht="8" customHeight="1"/>`);
  sheetRows.push(
    `<row r="4" ht="30" customHeight="1">${HEADERS_14.map((h, i) => cellStr(`${colLetter(i)}4`, h, 3)).join('')}</row>`
  );

  rows.forEach((row, idx) => {
    const r = idx + 5;
    const calc = computePreboreRow(row);
    const remarkParts: string[] = [];
    if (!row.isValidSite2) remarkParts.push('Not in Site 2 H-Pile List');
    else if (calc.isUnlisted && !calc.isManualTrial) remarkParts.push('Not in Pre-bore Schedule');
    if (calc.isManualTrial) remarkParts.push('Manual Trial Toe');
    if (row.remark.trim()) remarkParts.push(row.remark.trim());
    const remarkText = remarkParts.join(' · ');

    const toeStyle =
      calc.effectiveToe === null ? 10 : calc.isManualTrial ? 12 : 7;
    const groundStyle =
      calc.effectiveToe === null ? 10 : calc.isManualTrial ? 13 : 9;

    const cells = [
      cellNum(`A${r}`, idx + 1, 4),
      cellStr(`B${r}`, row.pileNo, row.isValidSite2 ? 5 : 10),
      cellStr(`C${r}`, row.zone || '-', 4),
      cellStr(`D${r}`, row.typeLabel || '-', 4),
      cellStr(`E${r}`, row.bedrockCategory || '-', 4),
      cellStr(`F${r}`, row.pileShoe || '-', 4),
      row.cutOff !== null ? cellNum(`G${r}`, row.cutOff, 7) : cellEmpty(`G${r}`, 4),
      row.tfl !== null ? cellNum(`H${r}`, row.tfl, 7) : cellEmpty(`H${r}`, 4),
      calc.effectiveToe !== null ? cellNum(`I${r}`, calc.effectiveToe, toeStyle) : cellEmpty(`I${r}`, 10),
      calc.glNum !== null ? cellNum(`J${r}`, calc.glNum, 8) : cellEmpty(`J${r}`, 8),
      cellFormula(`K${r}`, `IF(OR(I${r}="",J${r}=""),"",ROUND(J${r}-I${r},2))`, calc.groundDepthM, groundStyle),
      calc.stickUpNum !== null ? cellNum(`L${r}`, calc.stickUpNum, 14) : cellEmpty(`L${r}`, 14),
      cellFormula(`M${r}`, `IF(OR(K${r}="",L${r}=""),"",ROUND(K${r}+L${r},2))`, calc.casingTopDepthM, 9),
      cellStr(`N${r}`, remarkText, 6),
    ];
    sheetRows.push(`<row r="${r}" ht="22" customHeight="1">${cells.join('')}</row>`);
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${sheetRows.join('')}</sheetData>
  <mergeCells count="2"><mergeCell ref="A1:N1"/><mergeCell ref="A2:N2"/></mergeCells>
  <pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
</worksheet>`;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16(arr: number[], v: number): void {
  arr.push(v & 0xff, (v >>> 8) & 0xff);
}
function writeU32(arr: number[], v: number): void {
  arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}

function makeZipBlob(files: Array<{ name: string; content: string }>): Blob {
  const enc = new TextEncoder();
  const chunks: number[] = [];
  const cd: number[] = [];

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const dataBytes = enc.encode(f.content);
    const crc = crc32(dataBytes);
    const offset = chunks.length;

    // Local file header (store method 0, UTF-8 flag 0x0800)
    writeU32(chunks, 0x04034b50);
    writeU16(chunks, 20);
    writeU16(chunks, 0x0800);
    writeU16(chunks, 0);
    writeU16(chunks, 0);
    writeU16(chunks, 0);
    writeU32(chunks, crc);
    writeU32(chunks, dataBytes.length);
    writeU32(chunks, dataBytes.length);
    writeU16(chunks, nameBytes.length);
    writeU16(chunks, 0);
    for (let i = 0; i < nameBytes.length; i++) chunks.push(nameBytes[i]);
    for (let i = 0; i < dataBytes.length; i++) chunks.push(dataBytes[i]);

    // Central directory header
    writeU32(cd, 0x02014b50);
    writeU16(cd, 20);
    writeU16(cd, 20);
    writeU16(cd, 0x0800);
    writeU16(cd, 0);
    writeU16(cd, 0);
    writeU16(cd, 0);
    writeU32(cd, crc);
    writeU32(cd, dataBytes.length);
    writeU32(cd, dataBytes.length);
    writeU16(cd, nameBytes.length);
    writeU16(cd, 0);
    writeU16(cd, 0);
    writeU16(cd, 0);
    writeU16(cd, 0);
    writeU32(cd, 0);
    writeU32(cd, offset);
    for (let i = 0; i < nameBytes.length; i++) cd.push(nameBytes[i]);
  }

  const cdOffset = chunks.length;
  for (let i = 0; i < cd.length; i++) chunks.push(cd[i]);

  // End of central directory
  writeU32(chunks, 0x06054b50);
  writeU16(chunks, 0);
  writeU16(chunks, 0);
  writeU16(chunks, files.length);
  writeU16(chunks, files.length);
  writeU32(chunks, cd.length);
  writeU32(chunks, cdOffset);
  writeU16(chunks, 0);

  return new Blob([new Uint8Array(chunks)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildPreboreDepthXlsxBlob(
  rows: PreboreCalcRow[],
  meta: { dateIso: string; sourceLabel: string }
): Blob {
  const files = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Pre-bore Depth Calc" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: 'xl/styles.xml', content: STYLES_XML },
    { name: 'xl/worksheets/sheet1.xml', content: buildSheetXml(rows, meta.dateIso, meta.sourceLabel) },
  ];
  return makeZipBlob(files);
}

export function exportPreboreDepthXlsx(
  rows: PreboreCalcRow[],
  meta: { dateIso: string; sourceLabel: string }
): string {
  const blob = buildPreboreDepthXlsxBlob(rows, meta);
  const dateCompact = meta.dateIso.replace(/-/g, '.');
  const filename = `${dateCompact}_P4030_Site2_Prebore_Depth_Calc.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}
