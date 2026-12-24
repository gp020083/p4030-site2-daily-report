import { computePreboreRow, type PreboreCalcRow } from './preboreXlsxExport';

function fmtSigned3(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '-';
  const s = val.toFixed(3);
  return val > 0 ? `+${s}` : s;
}

function fmt2(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '-';
  return val.toFixed(2);
}

export async function renderPreboreTablePng(
  rows: PreboreCalcRow[],
  opts: { showStickUp: boolean; dateIso: string; isEn?: boolean }
): Promise<Blob> {
  const cols: Array<{
    key: string;
    label: string;
    width: number;
    align: 'center' | 'right';
    padR?: number;
  }> = [
    { key: 'pileNo', label: 'Pile No.', width: 108, align: 'center' },
    { key: 'type', label: 'N200 / Refusal', width: 136, align: 'center' },
    { key: 'shoe', label: 'Pile Shoe', width: 106, align: 'center' },
    { key: 'cutOff', label: 'Cut-off Level mPD', width: 162, align: 'right', padR: 16 },
    { key: 'tfl', label: 'Tent. Founding Level mPD', width: 204, align: 'right', padR: 16 },
    { key: 'toe', label: 'Tent. Pre-bore Toe mPD', width: 194, align: 'right', padR: 16 },
    { key: 'gl', label: 'Measured GL mPD', width: 166, align: 'right', padR: 18 },
    { key: 'ground', label: opts.isEn ? 'Ground Depth m' : '地面數 m', width: 140, align: 'right', padR: 18 },
  ];

  if (opts.showStickUp) {
    cols.push(
      { key: 'stickUp', label: 'Stick-up m', width: 112, align: 'right', padR: 14 },
      { key: 'casingTop', label: 'Depth from Casing Top m', width: 200, align: 'right', padR: 16 }
    );
  }

  const totalW = cols.reduce((s, c) => s + c.width, 0);
  const headerH = 44;
  const rowH = 38;
  const totalH = headerH + Math.max(1, rows.length) * rowH;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = totalW * dpr;
  canvas.height = totalH * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.scale(dpr, dpr);
  const fontBase = '"Segoe UI", "Microsoft JhengHei", "PingFang TC", system-ui, sans-serif';

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalW, totalH);

  // Header band (#1F3864 navy matching Figure 2)
  ctx.fillStyle = '#1F3864';
  ctx.fillRect(0, 0, totalW, headerH);

  let x = 0;
  ctx.font = `700 13.5px ${fontBase}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const col of cols) {
    ctx.fillText(col.label, x + col.width / 2, headerH / 2 + 0.5);
    x += col.width;
  }

  // Body rows
  rows.forEach((row, idx) => {
    const y = headerH + idx * rowH;
    const calc = computePreboreRow(row);
    const isRowWarn = !row.isValidSite2;

    // Base row bg
    ctx.fillStyle = isRowWarn ? '#FFF1F2' : '#FFFFFF';
    ctx.fillRect(0, y, totalW, rowH);

    // Highlight Measured GL column in light blue (#E6F0FC)
    let cx = 0;
    for (const col of cols) {
      if (col.key === 'gl') {
        ctx.fillStyle = '#E6F0FC';
        ctx.fillRect(cx, y, col.width, rowH);
      } else if ((col.key === 'toe' || col.key === 'ground') && calc.effectiveToe === null) {
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(cx, y, col.width, rowH);
      } else if ((col.key === 'toe' || col.key === 'ground') && calc.isManualTrial) {
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(cx, y, col.width, rowH);
      }

      // Draw text
      let text = '-';
      let font = `500 13.5px ${fontBase}`;
      let color = '#1E293B';

      if (col.key === 'pileNo') {
        text = row.pileNo;
        font = `800 14px ${fontBase}`;
        color = row.isValidSite2 ? '#0F172A' : '#9F1239';
      } else if (col.key === 'type') {
        text = row.typeLabel || '-';
        color = row.typeLabel === 'Refusal' ? '#065F46' : '#1E293B';
        font = row.typeLabel === 'Refusal' ? `700 13.5px ${fontBase}` : `500 13.5px ${fontBase}`;
      } else if (col.key === 'shoe') {
        text = row.pileShoe || '-';
        color = '#1E293B';
      } else if (col.key === 'cutOff') {
        text = fmtSigned3(row.cutOff);
      } else if (col.key === 'tfl') {
        text = fmtSigned3(row.tfl);
      } else if (col.key === 'toe') {
        text = calc.effectiveToe !== null ? fmtSigned3(calc.effectiveToe) : opts.isEn ? 'Unlisted' : '未入表';
        if (calc.effectiveToe === null || calc.isManualTrial) {
          color = '#92400E';
          font = `700 13.5px ${fontBase}`;
        }
      } else if (col.key === 'gl') {
        text = fmt2(calc.glNum);
        color = '#1D4ED8';
        font = `700 14px ${fontBase}`;
      } else if (col.key === 'ground') {
        text = calc.groundDepthM !== null ? fmt2(calc.groundDepthM) : '-';
        color = calc.effectiveToe === null || calc.isManualTrial ? '#92400E' : '#0F172A';
        font = `800 14px ${fontBase}`;
      } else if (col.key === 'stickUp') {
        text = fmt2(calc.stickUpNum);
      } else if (col.key === 'casingTop') {
        text = fmt2(calc.casingTopDepthM);
        font = `700 13.5px ${fontBase}`;
        color = '#0F172A';
      }

      ctx.font = font;
      ctx.fillStyle = color;
      if (col.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(text, cx + col.width / 2, y + rowH / 2 + 0.5);
      } else {
        ctx.textAlign = 'right';
        ctx.fillText(text, cx + col.width - (col.padR ?? 14), y + rowH / 2 + 0.5);
      }

      cx += col.width;
    }

    // Horizontal hairline
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + rowH - 0.5);
    ctx.lineTo(totalW, y + rowH - 0.5);
    ctx.stroke();
  });

  // Outer border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, totalW - 1.5, totalH - 1.5);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG encode failed'));
    }, 'image/png');
  });
}

export async function downloadPreborePng(
  rows: PreboreCalcRow[],
  opts: { showStickUp: boolean; dateIso: string; isEn?: boolean }
): Promise<string> {
  const blob = await renderPreboreTablePng(rows, opts);
  const dateCompact = opts.dateIso.replace(/-/g, '.');
  const filename = `${dateCompact}_P4030_Site2_Prebore_Depth.png`;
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

export async function copyPreborePngToClipboard(
  rows: PreboreCalcRow[],
  opts: { showStickUp: boolean; dateIso: string; isEn?: boolean }
): Promise<'copied' | 'downloaded'> {
  const blob = await renderPreboreTablePng(rows, opts);
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    }
  } catch {
    // Fallback to download below
  }
  const dateCompact = opts.dateIso.replace(/-/g, '.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${dateCompact}_P4030_Site2_Prebore_Depth.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
