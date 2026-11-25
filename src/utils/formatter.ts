import type { DailyReportState, MachineIdleNote, PileEntryRow } from '../types';
import { normalizePileId } from './pileValidator';

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function calcRowDelta(row: PileEntryRow): number {
  const fromVal = Number.parseFloat(row.fromDepth);
  const toVal = Number.parseFloat(row.toDepth);
  if (!Number.isFinite(fromVal) || !Number.isFinite(toVal)) return 0;
  const diff = round1(toVal - fromVal);
  return diff > 0 ? diff : 0;
}

export function sumSectionMeters(rows: PileEntryRow[]): number {
  let total = 0;
  for (const r of rows) {
    total += calcRowDelta(r);
  }
  return round1(total);
}

export function formatDepthValue(raw: string): string {
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return raw.trim() || '0';
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatDisplayDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function parseBackfillPileIds(raw: string): string[] {
  if (!raw.trim()) return [];
  const tokens = raw
    .split(/[\s,、;；\n]+/)
    .map((t) => normalizePileId(t).replace(/^S2-/, ''))
    .filter(Boolean);
  return Array.from(new Set(tokens));
}

export interface ComputedStats {
  drivenMeters: number;
  drivenPreFinalSetToday: number;
  drivenFinalSetToday: number;
  drivenFinalSetCum: number;
  preboreMeters: number;
  preboreCompletedToday: number;
  preboreCompletedCum: number;
  pipeMeters: number;
  pipeBackfillToday: number;
  pipeCompletedToday: number;
  pipeWorkedCum: number;
  predrillMeters: number;
  totalMeters: number;
}

export function computeReportStats(state: DailyReportState): ComputedStats {
  const validDriven = state.drivenRows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);
  const validPrebore = state.preboreRows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);
  const validPipe = state.pipeRows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);
  const validPredrill = state.predrillRows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);

  const drivenMeters = sumSectionMeters(validDriven);
  const drivenFinalSetToday = validDriven.filter((r) => r.status === 'final_set' || r.status === 'completed').length;
  const drivenPreFinalSetToday = validDriven.filter((r) => r.status === 'pre_final_set').length;
  const drivenFinalSetCum = state.baselines.drivenFinalSet + drivenFinalSetToday;

  const preboreMeters = sumSectionMeters(validPrebore);
  const preboreCompletedToday = validPrebore.filter((r) => r.status === 'completed').length;
  const preboreCompletedCum = state.baselines.preboreCompleted + preboreCompletedToday;

  const pipeMeters = sumSectionMeters(validPipe);
  const backfilledRowIds = new Set(
    validPipe.filter((r) => r.status === 'backfilled').map((r) => normalizePileId(r.pileNo).replace(/^S2-/, ''))
  );
  const extraBackfillIds = parseBackfillPileIds(state.pipeBackfillPiles);
  for (const id of extraBackfillIds) {
    backfilledRowIds.add(id);
  }
  const pipeBackfillToday = backfilledRowIds.size;

  const completedPipeKeys = new Set<string>();
  for (const r of validPipe) {
    if (r.status === 'completed' || r.status === 'backfilled') {
      const cleanId = normalizePileId(r.pileNo).replace(/^S2-/, '');
      completedPipeKeys.add(cleanId || `row:${r.id}`);
    }
  }
  const pipeCompletedToday = completedPipeKeys.size;
  const pipeWorkedCum = state.baselines.pipeWorked + pipeCompletedToday;

  const predrillMeters = state.includePredrill ? sumSectionMeters(validPredrill) : 0;
  const totalMeters = round1(drivenMeters + preboreMeters + pipeMeters + predrillMeters);

  return {
    drivenMeters,
    drivenPreFinalSetToday,
    drivenFinalSetToday,
    drivenFinalSetCum,
    preboreMeters,
    preboreCompletedToday,
    preboreCompletedCum,
    pipeMeters,
    pipeBackfillToday,
    pipeCompletedToday,
    pipeWorkedCum,
    predrillMeters,
    totalMeters,
  };
}

function formatEntryToken(row: PileEntryRow, includeStatusTag: boolean): string {
  const pid = normalizePileId(row.pileNo) || '未填樁號';
  const f = formatDepthValue(row.fromDepth);
  const t = formatDepthValue(row.toDepth);
  const rangeStr = row.fromDepth.trim() !== '' || row.toDepth.trim() !== '' ? ` ${f}-${t}m` : '';
  if (!includeStatusTag) return `${pid}${rangeStr}`;
  let tag = '';
  if (row.status === 'final_set') tag = ' [Final Set]';
  else if (row.status === 'pre_final_set') tag = ' [Pre-final Set]';
  else if (row.status === 'completed') tag = ' [完成]';
  else if (row.status === 'backfilled') tag = ' [已回填]';
  return `${pid}${rangeStr}${tag}`;
}

function groupRowsOptimized(rows: PileEntryRow[]): string[] {
  const valid = rows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);
  if (valid.length === 0) return [];

  const machinesOrder: string[] = [];
  const byMachine = new Map<string, PileEntryRow[]>();
  for (const r of valid) {
    const m = r.machine.trim().toUpperCase() || '未指定機組';
    if (!byMachine.has(m)) {
      machinesOrder.push(m);
      byMachine.set(m, []);
    }
    byMachine.get(m)!.push(r);
  }

  const lines: string[] = [];
  for (const m of machinesOrder) {
    const list = byMachine.get(m)!;
    const doneItems = list.filter((r) => r.status !== 'progress');
    const progItems = list.filter((r) => r.status === 'progress');
    if (doneItems.length > 0 && progItems.length > 0) {
      lines.push(`• ${m}：${doneItems.map((r) => formatEntryToken(r, true)).join('、')}`);
      lines.push(`• ${m}：${progItems.map((r) => formatEntryToken(r, true)).join('、')}`);
    } else {
      lines.push(`• ${m}：${list.map((r) => formatEntryToken(r, true)).join('、')}`);
    }
  }
  return lines;
}

function formatIdleSummary(notes: MachineIdleNote[], section: 'driven' | 'prebore' | 'pipe', emptyPrefix = false): string[] {
  const list = notes.filter((n) => n.section === section && (n.machine.trim() || n.note.trim()));
  if (list.length === 0) {
    return emptyPrefix ? ['• 今日無進尺'] : [];
  }
  if (emptyPrefix) {
    const joined = list.map((n) => `${n.machine.trim()}${n.note.trim() ? ` ${n.note.trim()}` : ''}`.trim()).join('、');
    return [`• 今日無進尺 — ${joined}`];
  }
  return list.map((n) => `• ${n.machine.trim() || '機組'}：${n.note.trim() || '全日待命／執場'}`);
}

export function formatWhatsAppReport(state: DailyReportState): string {
  const stats = computeReportStats(state);
  const dateStr = formatDisplayDate(state.date);

  if (state.formatMode === 'classic') {
    const out: string[] = [dateStr, state.site || 'Site 2', ''];

    // Driven H
    const drivenTagSummary =
      stats.drivenPreFinalSetToday > 0
        ? `Final Set ${stats.drivenFinalSetToday}支, Pre-final Set ${stats.drivenPreFinalSetToday}支`
        : `Final Set ${stats.drivenFinalSetToday}支`;
    out.push(`Driven H 總生產${stats.drivenMeters}m, ${drivenTagSummary}`);
    const drivenByM = new Map<string, PileEntryRow[]>();
    for (const r of state.drivenRows.filter((x) => x.pileNo.trim() || calcRowDelta(x) > 0)) {
      const m = r.machine.trim().toUpperCase() || 'EX05';
      if (!drivenByM.has(m)) drivenByM.set(m, []);
      drivenByM.get(m)!.push(r);
    }
    for (const [m, list] of drivenByM) {
      out.push(`${m}：`);
      for (const r of list) out.push(formatEntryToken(r, false));
    }
    out.push('');

    // Prebore
    out.push(`Prebore 總生產${stats.preboreMeters}m`);
    const pbByM = new Map<string, PileEntryRow[]>();
    for (const r of state.preboreRows.filter((x) => x.pileNo.trim() || calcRowDelta(x) > 0)) {
      const m = r.machine.trim().toUpperCase() || 'SC10';
      if (!pbByM.has(m)) pbByM.set(m, []);
      pbByM.get(m)!.push(r);
    }
    for (const [m, list] of pbByM) {
      out.push(`${m}：`);
      for (const r of list) out.push(formatEntryToken(r, false));
    }
    out.push('');

    // Pipe Pile
    out.push(`Pipe Pile 總生產 ${stats.pipeMeters}m`);
    const ppByM = new Map<string, PileEntryRow[]>();
    for (const r of state.pipeRows.filter((x) => x.pileNo.trim() || calcRowDelta(x) > 0)) {
      const m = r.machine.trim().toUpperCase() || 'P15';
      if (!ppByM.has(m)) ppByM.set(m, []);
      ppByM.get(m)!.push(r);
    }
    for (const [m, list] of ppByM) {
      out.push(m);
      for (const r of list) out.push(formatEntryToken(r, false));
      out.push('');
    }
    const remarkClean = state.remarks
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ; ');
    if (remarkClean) {
      out.push(`Remark: ${remarkClean}`);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // Approved Optimized Format
  const lines: string[] = [`*P4030 ${state.site || 'Site 2'} Daily Report — ${dateStr}*`, ''];

  // 1. Driven H-Pile
  lines.push('*1. Driven H-Pile 工字樁*');
  const drivenSummary =
    stats.drivenPreFinalSetToday > 0
      ? `今日進尺：${stats.drivenMeters.toFixed(1)}m｜Pre-final Set：${stats.drivenPreFinalSetToday}支｜Final Set：${stats.drivenFinalSetToday}支｜累計 Final Set：${stats.drivenFinalSetCum} / ${state.baselines.drivenTotal}`
      : `今日進尺：${stats.drivenMeters.toFixed(1)}m｜Final Set：${stats.drivenFinalSetToday}支｜累計 Final Set：${stats.drivenFinalSetCum} / ${state.baselines.drivenTotal}`;
  lines.push(drivenSummary);
  const drivenLines = groupRowsOptimized(state.drivenRows);
  if (drivenLines.length > 0) {
    lines.push(...drivenLines);
    lines.push(...formatIdleSummary(state.machineNotes, 'driven', false));
  } else {
    lines.push(...formatIdleSummary(state.machineNotes, 'driven', true));
  }
  lines.push('');

  // 2. Pre-boring
  lines.push('*2. Pre-boring 預鑽孔*');
  lines.push(
    `今日進尺：${stats.preboreMeters.toFixed(1)}m｜完成：${stats.preboreCompletedToday}支｜累計完成：${stats.preboreCompletedCum} / ${state.baselines.preboreTotal}`
  );
  const pbLines = groupRowsOptimized(state.preboreRows);
  if (pbLines.length > 0) {
    lines.push(...pbLines);
    lines.push(...formatIdleSummary(state.machineNotes, 'prebore', false));
  } else {
    lines.push(...formatIdleSummary(state.machineNotes, 'prebore', true));
  }
  lines.push('');

  // 3. Pipe Pile
  lines.push('*3. Pipe Pile 610mm 管樁牆*');
  lines.push(
    `今日進尺：${stats.pipeMeters.toFixed(1)}m｜收FL回填：${stats.pipeBackfillToday}支｜累計完成：${stats.pipeWorkedCum} / ${state.baselines.pipeTotal}`
  );
  const ppLines = groupRowsOptimized(state.pipeRows);
  if (ppLines.length > 0) {
    lines.push(...ppLines);
  }
  const extraBackfill = parseBackfillPileIds(state.pipeBackfillPiles);
  if (extraBackfill.length > 0) {
    lines.push(`• 收FL回填完成：${extraBackfill.join('、')}`);
  }
  if (ppLines.length > 0) {
    lines.push(...formatIdleSummary(state.machineNotes, 'pipe', false));
  } else if (extraBackfill.length === 0) {
    lines.push(...formatIdleSummary(state.machineNotes, 'pipe', true));
  }
  lines.push('');

  let nextSec = 4;

  // Optional Pre-drill
  if (state.includePredrill) {
    const pdLines = groupRowsOptimized(state.predrillRows);
    lines.push(`*${nextSec}. Pre-drill 預鑽*`);
    lines.push(`今日進尺：${stats.predrillMeters.toFixed(1)}m`);
    if (pdLines.length > 0) {
      lines.push(...pdLines);
    } else {
      lines.push('• 今日無進尺');
    }
    lines.push('');
    nextSec += 1;
  }

  // Remarks
  const remarkItems = state.remarks
    .split(/[\n;；]+/)
    .map((s) => s.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
  if (remarkItems.length > 0) {
    lines.push(`*${nextSec}. 備註及機械動態*`);
    for (const item of remarkItems) {
      lines.push(`• ${item}`);
    }
  }

  return lines.join('\n').trim();
}
