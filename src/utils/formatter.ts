import type { DailyReportState, MachineIdleNote, PileEntryRow } from '../types';
import { getPileZone } from '../data/site2Zones';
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
  plantTotalCount: number;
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
  const pipeBackfillToday = 0;

  const completedPipeKeys = new Set<string>();
  for (const r of validPipe) {
    if (r.status === 'completed') {
      const cleanId = normalizePileId(r.pileNo).replace(/^S2-/, '');
      completedPipeKeys.add(cleanId || `row:${r.id}`);
    }
  }
  const pipeCompletedToday = completedPipeKeys.size;
  const pipeWorkedCum = state.baselines.pipeWorked + pipeCompletedToday;

  const predrillMeters = state.includePredrill ? sumSectionMeters(validPredrill) : 0;
  const totalMeters = round1(drivenMeters + preboreMeters + pipeMeters + predrillMeters);
  const plantTotalCount = (state.plantCounts || []).reduce(
    (sum, p) => sum + Math.max(Number(p.count) || 0, Array.isArray(p.codes) ? p.codes.length : 0),
    0
  );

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
    plantTotalCount,
  };
}

function formatEntryToken(
  row: PileEntryRow,
  includeStatusTag: boolean,
  showZone: boolean,
  liveZones?: Record<string, string>
): string {
  const pid = normalizePileId(row.pileNo) || '未填樁號';
  const zone = showZone && row.pileNo.trim() ? getPileZone(row.pileNo, liveZones) : undefined;
  const zoneStr = zone ? ` [Zone ${zone}]` : '';
  const f = formatDepthValue(row.fromDepth);
  const t = formatDepthValue(row.toDepth);
  const rangeStr = row.fromDepth.trim() !== '' || row.toDepth.trim() !== '' ? ` ${f}-${t}m` : '';
  if (!includeStatusTag) return `${pid}${zoneStr}${rangeStr}`;
  let tag = '';
  if (row.status === 'final_set') tag = ' [Final Set]';
  else if (row.status === 'pre_final_set') tag = ' [Pre-final Set]';
  else if (row.status === 'completed') tag = ' [完成]';
  else if (row.status === 'backfilled') tag = ' [已回填]';
  return `${pid}${zoneStr}${rangeStr}${tag}`;
}

function getStatusLabel(status: PileEntryRow['status']): string {
  if (status === 'final_set') return 'Final Set';
  if (status === 'pre_final_set') return 'Pre-final Set';
  if (status === 'completed') return '完成';
  if (status === 'backfilled') return '已回填';
  return '進行中';
}

function formatDepthRange(row: PileEntryRow): string {
  if (row.fromDepth.trim() === '' && row.toDepth.trim() === '') return '';
  const f = formatDepthValue(row.fromDepth);
  const t = formatDepthValue(row.toDepth);
  return `${f}-${t}m`;
}

function getZoneToken(row: PileEntryRow, liveZones?: Record<string, string>): string {
  if (!row.pileNo.trim()) return '';
  const zone = getPileZone(row.pileNo, liveZones);
  return zone ? `Zone ${zone}` : '';
}

function buildMachineProductionSummary(
  rows: PileEntryRow[],
  section: 'driven' | 'prebore' | 'pipe' | 'predrill'
): string {
  const meters = sumSectionMeters(rows);
  const parts: string[] = [`生產 ${meters.toFixed(1)}m`];
  if (section === 'prebore') {
    const doneCount = rows.filter((r) => r.status === 'completed').length;
    parts.push(`完成 ${doneCount}支`);
  } else if (section === 'driven') {
    const fsCount = rows.filter((r) => r.status === 'final_set' || r.status === 'completed').length;
    const pfsCount = rows.filter((r) => r.status === 'pre_final_set').length;
    if (pfsCount > 0) parts.push(`Pre-final Set ${pfsCount}支`);
    parts.push(`Final Set ${fsCount}支`);
  } else if (section === 'pipe') {
    const completedKeys = new Set<string>();
    for (const r of rows) {
      if (r.status === 'completed') {
        const cleanId = normalizePileId(r.pileNo).replace(/^S2-/, '');
        completedKeys.add(cleanId || `row:${r.id}`);
      }
    }
    parts.push(`起貨 ${completedKeys.size}支`);
  }
  return parts.join('｜');
}

function groupRowsOptimized(
  rows: PileEntryRow[],
  notes: MachineIdleNote[],
  section: 'driven' | 'prebore' | 'pipe' | 'predrill',
  showZone: boolean,
  liveZones?: Record<string, string>
): string[] {
  const valid = rows.filter((r) => r.pileNo.trim() || calcRowDelta(r) > 0);
  const secNotes =
    section === 'predrill'
      ? []
      : notes.filter((n) => n.section === section && (n.machine.trim() || n.note.trim()));

  if (valid.length === 0 && secNotes.length === 0) return [];

  const machinesOrder: string[] = [];
  const byMachine = new Map<string, PileEntryRow[]>();
  const notesByMachine = new Map<string, MachineIdleNote[]>();

  for (const r of valid) {
    const m = r.machine.trim().toUpperCase() || '未指定機組';
    if (!byMachine.has(m)) {
      machinesOrder.push(m);
      byMachine.set(m, []);
      notesByMachine.set(m, []);
    }
    byMachine.get(m)!.push(r);
  }

  for (const n of secNotes) {
    const m = n.machine.trim().toUpperCase() || '未指定機組';
    if (!notesByMachine.has(m)) {
      machinesOrder.push(m);
      byMachine.set(m, []);
      notesByMachine.set(m, []);
    }
    notesByMachine.get(m)!.push(n);
  }

  // Compute uniform column widths across the entire section so APXXX, |, and status align vertically
  const pileColWidth = Math.max(
    5,
    ...valid.map((r) => (normalizePileId(r.pileNo) || '未填樁號').length)
  );
  const rangeColWidth = Math.max(
    9,
    ...valid.map((r) => formatDepthRange(r).length)
  );
  const zoneColWidth = Math.max(
    7,
    ...valid.map((r) => getZoneToken(r, liveZones).length)
  );

  const out: string[] = [];
  machinesOrder.forEach((m, idx) => {
    const rawList = byMachine.get(m) || [];
    const doneItems = rawList.filter((r) => r.status !== 'progress');
    const progItems = rawList.filter((r) => r.status === 'progress');
    const orderedRows = [...doneItems, ...progItems];
    const mNotes = notesByMachine.get(m) || [];

    let uniformZone: string | undefined;
    if (showZone && orderedRows.length > 0) {
      const zones = new Set<string>();
      let allHaveZone = true;
      for (const r of orderedRows) {
        const z = r.pileNo.trim() ? getPileZone(r.pileNo, liveZones) : undefined;
        if (!z) {
          allHaveZone = false;
          break;
        }
        zones.add(z);
      }
      if (allHaveZone && zones.size === 1) {
        uniformZone = Array.from(zones)[0];
      }
    }

    if (idx > 0) out.push('');
    const baseHeader = uniformZone ? `*${m}* — Zone ${uniformZone}` : `*${m}*`;
    if (orderedRows.length > 0) {
      const prodSummary = buildMachineProductionSummary(orderedRows, section);
      out.push(`${baseHeader}｜${prodSummary}`);
    } else {
      out.push(baseHeader);
    }

    if (orderedRows.length > 0) {
      const showZoneInLine = showZone && !uniformZone;
      out.push('```');
      for (const r of orderedRows) {
        const pid = (normalizePileId(r.pileNo) || '未填樁號').padEnd(pileColWidth);
        const rangeStr = formatDepthRange(r).padEnd(rangeColWidth);
        const statusStr = getStatusLabel(r.status);
        if (showZoneInLine) {
          const zStr = getZoneToken(r, liveZones).padEnd(zoneColWidth);
          out.push(`${pid} | ${zStr} | ${rangeStr} | ${statusStr}`);
        } else {
          out.push(`${pid} | ${rangeStr} | ${statusStr}`);
        }
      }
      out.push('```');
    }
    for (const n of mNotes) {
      out.push(`• 動態：${n.note.trim() || '全日待命／執場'}`);
    }
  });

  return out;
}

export function formatWhatsAppReport(state: DailyReportState, liveZones?: Record<string, string>): string {
  const stats = computeReportStats(state);
  const dateStr = formatDisplayDate(state.date);
  const showZone = state.showZone !== false;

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
      out.push(`${m}：${sumSectionMeters(list).toFixed(1)}m`);
      for (const r of list) out.push(formatEntryToken(r, false, showZone, liveZones));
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
      out.push(`${m}：${sumSectionMeters(list).toFixed(1)}m`);
      for (const r of list) out.push(formatEntryToken(r, false, showZone, liveZones));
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
      out.push(`${m}：${sumSectionMeters(list).toFixed(1)}m`);
      for (const r of list) out.push(formatEntryToken(r, false, showZone, liveZones));
      out.push('');
    }
    const activePlantsClassic = (state.plantCounts || [])
      .map((p) => {
        const cleanCodes = (p.codes || []).map((c) => c.trim()).filter(Boolean);
        const count = Math.max(Number(p.count) || 0, cleanCodes.length);
        return { category: p.category.trim(), count, codes: cleanCodes };
      })
      .filter((p) => p.category && p.count > 0);
    if (activePlantsClassic.length > 0) {
      const plantTotal = activePlantsClassic.reduce((sum, p) => sum + p.count, 0);
      const parts = activePlantsClassic.map((p) =>
        p.codes.length > 0 ? `${p.category}${p.count}台 ${p.codes.join('/')}` : `${p.category}${p.count}台`
      );
      out.push(`今日機械共${plantTotal}台：${parts.join('、')}`);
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
      ? `今日生產：${stats.drivenMeters.toFixed(1)}m｜Pre-final Set：${stats.drivenPreFinalSetToday}支｜Final Set：${stats.drivenFinalSetToday}支｜累計 Final Set：${stats.drivenFinalSetCum} / ${state.baselines.drivenTotal}`
      : `今日生產：${stats.drivenMeters.toFixed(1)}m｜Final Set：${stats.drivenFinalSetToday}支｜累計 Final Set：${stats.drivenFinalSetCum} / ${state.baselines.drivenTotal}`;
  lines.push(drivenSummary);
  const drivenLines = groupRowsOptimized(state.drivenRows, state.machineNotes, 'driven', showZone, liveZones);
  if (drivenLines.length > 0) {
    lines.push(...drivenLines);
  }
  lines.push('');

  // 2. Pre-boring
  lines.push('*2. Pre-boring 預鑽孔*');
  lines.push(
    `今日生產：${stats.preboreMeters.toFixed(1)}m｜完成：${stats.preboreCompletedToday}支｜累計完成：${stats.preboreCompletedCum} / ${state.baselines.preboreTotal}`
  );
  const pbLines = groupRowsOptimized(state.preboreRows, state.machineNotes, 'prebore', showZone, liveZones);
  if (pbLines.length > 0) {
    lines.push(...pbLines);
  }
  lines.push('');

  // 3. Pipe Pile
  lines.push('*3. Pipe Pile 管樁牆*');
  lines.push(
    `今日生產：${stats.pipeMeters.toFixed(1)}m｜起貨：${stats.pipeCompletedToday}支`
  );
  const ppLines = groupRowsOptimized(state.pipeRows, state.machineNotes, 'pipe', showZone, liveZones);
  if (ppLines.length > 0) {
    lines.push(...ppLines);
  }
  lines.push('');

  let nextSec = 4;

  // Optional Pre-drill
  if (state.includePredrill) {
    const pdLines = groupRowsOptimized(state.predrillRows, state.machineNotes, 'predrill', showZone, liveZones);
    lines.push(`*${nextSec}. Pre-drill 預鑽*`);
    lines.push(`今日生產：${stats.predrillMeters.toFixed(1)}m`);
    if (pdLines.length > 0) {
      lines.push(...pdLines);
    }
    lines.push('');
    nextSec += 1;
  }

  // Plant counts (only emitted when at least one category has >0 count or codes)
  const activePlants = (state.plantCounts || [])
    .map((p) => {
      const cleanCodes = (p.codes || []).map((c) => c.trim()).filter(Boolean);
      const count = Math.max(Number(p.count) || 0, cleanCodes.length);
      return { category: p.category.trim(), count, codes: cleanCodes };
    })
    .filter((p) => p.category && p.count > 0);
  if (activePlants.length > 0) {
    const totalPlants = activePlants.reduce((sum, p) => sum + p.count, 0);
    lines.push(`*${nextSec}. 今日機械數量*`);
    lines.push(`今日總機數：${totalPlants}台`);
    for (const p of activePlants) {
      const codePart = p.codes.length > 0 ? ` — ${p.codes.join('、')}` : '';
      lines.push(`• ${p.category}：${p.count}台${codePart}`);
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
