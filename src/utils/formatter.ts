import type {
  CutHPileEntry,
  DailyReportState,
  MachineIdleNote,
  PileEntryRow,
  SettingOutEntry,
  SplicingNdtEntry,
} from '../types';
import { getPileZone } from '../data/site2Zones';
import { getRowDrivenSections } from './hpileStock';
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
  settingOutPreboreToday: number;
  settingOutDrivenToday: number;
  settingOutTotalToday: number;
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
  const backfillPipeKeys = new Set<string>(parseBackfillPileIds(state.pipeBackfillPiles || ''));
  const completedPipeKeys = new Set<string>();
  for (const r of validPipe) {
    const cleanId = normalizePileId(r.pileNo).replace(/^S2-/, '');
    const key = cleanId || `row:${r.id}`;
    if (r.status === 'backfilled') {
      backfillPipeKeys.add(key);
      if (calcRowDelta(r) > 0) completedPipeKeys.add(key);
    } else if (r.status === 'completed') {
      completedPipeKeys.add(key);
    }
  }
  const pipeBackfillToday = backfillPipeKeys.size;
  const pipeCompletedToday = completedPipeKeys.size;
  const pipeWorkedCum = state.baselines.pipeWorked + pipeCompletedToday;

  const predrillMeters = state.includePredrill ? sumSectionMeters(validPredrill) : 0;
  const validSettingOut = (state.settingOutRows || []).filter((r) => r.pileNo.trim());
  const settingOutPreboreToday = validSettingOut.filter((r) => r.type === 'prebore').length;
  const settingOutDrivenToday = validSettingOut.filter((r) => r.type === 'driven').length;
  const settingOutTotalToday = validSettingOut.length;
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
    settingOutPreboreToday,
    settingOutDrivenToday,
    settingOutTotalToday,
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
  if (row.toDepth.trim() === '' && row.status === 'backfilled') return '—';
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
    const backfillKeys = new Set<string>();
    for (const r of rows) {
      const cleanId = normalizePileId(r.pileNo).replace(/^S2-/, '');
      const key = cleanId || `row:${r.id}`;
      if (r.status === 'backfilled') {
        backfillKeys.add(key);
        if (calcRowDelta(r) > 0) completedKeys.add(key);
      } else if (r.status === 'completed') {
        completedKeys.add(key);
      }
    }
    parts.push(`起貨 ${completedKeys.size}支`);
    if (backfillKeys.size > 0) parts.push(`已回填 ${backfillKeys.size}支`);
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
  const getFilledDrivenSections = (r: PileEntryRow): string[] => {
    if (section !== 'driven') return [];
    return getRowDrivenSections(r)
      .map((s) => [s.sectionNo || '', (s.serialNo || '').trim().toUpperCase()].filter(Boolean).join(' '))
      .filter(Boolean);
  };
  const singleSecSerialColWidth =
    section === 'driven'
      ? Math.max(
          0,
          ...valid.map((r) => {
            const list = getFilledDrivenSections(r);
            return list.length === 1 ? list[0].length : 0;
          })
        )
      : 0;

  const out: string[] = [];
  machinesOrder.forEach((m, idx) => {
    const rawList = byMachine.get(m) || [];
    const doneItems = rawList.filter((r) => r.status !== 'progress');
    const progItems = rawList.filter((r) => r.status === 'progress');
    const orderedRows = [...doneItems, ...progItems];
    const mNotes = notesByMachine.get(m) || [];

    if (idx > 0) out.push('');
    const baseHeader = `*${m}*`;
    if (orderedRows.length > 0) {
      const prodSummary = buildMachineProductionSummary(orderedRows, section);
      out.push(`${baseHeader}｜${prodSummary}`);
    } else {
      out.push(baseHeader);
    }

    if (orderedRows.length > 0) {
      const showZoneInLine = showZone && orderedRows.some((r) => Boolean(getZoneToken(r, liveZones)));
      const showInlineSecCol =
        section === 'driven' &&
        singleSecSerialColWidth > 0 &&
        orderedRows.some((r) => getFilledDrivenSections(r).length === 1);
      out.push('```');
      for (const r of orderedRows) {
        const pid = (normalizePileId(r.pileNo) || '未填樁號').padEnd(pileColWidth);
        const rangeStr = formatDepthRange(r).padEnd(rangeColWidth);
        const statusStr = getStatusLabel(r.status);
        const secList = getFilledDrivenSections(r);
        const cols: string[] = [pid];
        if (showZoneInLine) cols.push(getZoneToken(r, liveZones).padEnd(zoneColWidth));
        cols.push(rangeStr);
        if (showInlineSecCol) {
          cols.push((secList.length === 1 ? secList[0] : '').padEnd(singleSecSerialColWidth));
        }
        cols.push(statusStr);
        out.push(cols.join(' | '));
        if (secList.length >= 2) {
          out.push(`  ↳ ${secList.join(' · ')}`);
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

function getSplicingActionLabel(action: SplicingNdtEntry['action']): string {
  if (action === 'spliced_and_ndt_pass') return '駁樁及驗焊';
  if (action === 'ndt_pass') return '驗焊合格';
  return '駁樁完成';
}

function formatSplicingBlock(
  rows: SplicingNdtEntry[],
  showZone: boolean,
  liveZones?: Record<string, string>
): string[] {
  const valid = rows.filter((r) => r.pileNo.trim() || r.serialNo.trim());
  if (valid.length === 0) return [];
  const pWidth = Math.max(5, ...valid.map((r) => (normalizePileId(r.pileNo) || '-').length));
  const sWidth = Math.max(5, ...valid.map((r) => (r.serialNo.trim().toUpperCase() || '-').length));
  const hasWelder = valid.some((r) => Boolean(r.welderNo && r.welderNo.trim()));
  const wWidth = hasWelder ? Math.max(4, ...valid.map((r) => (r.welderNo.trim().toUpperCase() || '-').length)) : 0;
  const showZ = showZone && valid.some((r) => Boolean(getPileZone(r.pileNo, liveZones)));
  const zWidth = showZ ? Math.max(7, ...valid.map((r) => { const z = getPileZone(r.pileNo, liveZones); return z ? `Zone ${z}`.length : 0; })) : 0;
  const lines = ['```'];
  for (const r of valid) {
    const pid = (normalizePileId(r.pileNo) || '-').padEnd(pWidth);
    const cols: string[] = [pid];
    if (showZ) {
      const z = getPileZone(r.pileNo, liveZones);
      cols.push((z ? `Zone ${z}` : '').padEnd(zWidth));
    }
    cols.push(r.joint);
    cols.push((r.serialNo.trim().toUpperCase() || '-').padEnd(sWidth));
    if (hasWelder) cols.push((r.welderNo.trim().toUpperCase() || '-').padEnd(wWidth));
    cols.push(getSplicingActionLabel(r.action));
    lines.push(cols.join(' | '));
  }
  lines.push('```');
  return lines;
}

export interface FormattedCutParts {
  parentSerial: string;
  newSerial: string;
  origLen: string;
  cutLen: string;
  remainLen: string;
  sourcePile: string;
  sourceSection: string;
  isFromPile: boolean;
  remainLabel: '樁內淨餘' | '原支淨餘';
  dest: string;
  isShortScrap: boolean;
  remark: string;
}

export function resolveCutDestination(row: CutHPileEntry): { dest: string; isShortScrap: boolean } {
  const custom = String(row.targetPileNo || '').trim();
  if (custom) {
    return { dest: custom, isShortScrap: false };
  }
  const cutNum = Number.parseFloat(String(row.cutLenM || '').trim());
  if (Number.isFinite(cutNum) && cutNum > 0 && cutNum < 2) {
    return { dest: '短料不足 2m', isShortScrap: true };
  }
  return { dest: '留用庫存', isShortScrap: false };
}

export function formatCutEntryParts(row: CutHPileEntry): FormattedCutParts {
  const parentSerial = String(row.parentSerial || '').trim().toUpperCase() || '-';
  const newSerial = String(row.newSerial || '').trim().toUpperCase() || '-';
  const origLen = String(row.origLenM || '').trim();
  const cutLen = String(row.cutLenM || '').trim();
  const remainLen = String(row.remainLenM || '').trim();
  const sourcePile = String(row.sourcePileNo || '').trim()
    ? normalizePileId(row.sourcePileNo || '').replace(/^S2-/, '')
    : '';
  const sourceSection = String(row.sourceSection || '').trim().toUpperCase();
  const isFromPile = row.sourceType === 'pile' || Boolean(sourcePile);
  const remainLabel = isFromPile ? '樁內淨餘' : '原支淨餘';
  const { dest, isShortScrap } = resolveCutDestination(row);
  const remark = String(row.remark || '').trim();
  return {
    parentSerial,
    newSerial,
    origLen,
    cutLen,
    remainLen,
    sourcePile,
    sourceSection,
    isFromPile,
    remainLabel,
    dest,
    isShortScrap,
    remark,
  };
}

function formatCutBlock(rows: CutHPileEntry[]): string[] {
  const valid = rows.filter((r) => r.parentSerial.trim() || r.newSerial.trim());
  if (valid.length === 0) return [];
  const lines: string[] = [];
  for (const r of valid) {
    const p = formatCutEntryParts(r);
    const origPart = p.origLen ? ` 原長 ${p.origLen}m` : '';
    const srcPart = p.sourcePile
      ? `由 ${p.sourcePile}${p.sourceSection ? ` ${p.sourceSection}` : ''} 斬`
      : p.isFromPile
        ? '由樁身斬'
        : '庫存斬料';
    lines.push(`• *${p.parentSerial}*${origPart} ｜ ${srcPart}`);

    const detailParts: string[] = [];
    if (p.remainLen) {
      detailParts.push(`${p.remainLabel} *${p.parentSerial}* ${p.remainLen}m`);
    }
    const cutLenPart = p.cutLen ? ` ${p.cutLen}m` : '';
    detailParts.push(`斬出 *${p.newSerial}*${cutLenPart} → ${p.dest}`);
    if (p.remark) {
      detailParts.push(`備註 ${p.remark}`);
    }
    lines.push(`  ↳ ${detailParts.join(' ｜ ')}`);
  }
  return lines;
}

function formatSettingOutBlock(
  rows: SettingOutEntry[],
  showZone: boolean,
  liveZones?: Record<string, string>
): string[] {
  const valid = rows.filter((r) => r.pileNo.trim());
  if (valid.length === 0) return [];
  const pileWidth = Math.max(5, ...valid.map((r) => normalizePileId(r.pileNo).replace(/^S2-/, '').length));
  const showZoneInBlock = showZone && valid.some((r) => Boolean(getPileZone(r.pileNo, liveZones)));

  const lines: string[] = ['```'];
  for (const r of valid) {
    const pid = normalizePileId(r.pileNo).replace(/^S2-/, '').padEnd(showZoneInBlock ? pileWidth : 0);
    if (showZoneInBlock) {
      const z = getPileZone(r.pileNo, liveZones);
      lines.push(z ? `${pid} | Zone ${z}` : pid.trimEnd());
    } else {
      lines.push(pid);
    }
  }
  lines.push('```');
  return lines;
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
      for (const r of list) {
        const secList = getRowDrivenSections(r)
          .map((s) => [s.sectionNo || '', (s.serialNo || '').trim().toUpperCase()].filter(Boolean).join(' '))
          .filter(Boolean);
        out.push(`${formatEntryToken(r, false, showZone, liveZones)}${secList.length ? ' ' + secList.join('、') : ''}`);
      }
    }
    const validSpClassic = (state.splicingNdtRows || []).filter((r) => r.pileNo.trim() || r.serialNo.trim());
    if (validSpClassic.length > 0) {
      out.push('');
      out.push(`駁樁及驗焊 — ${validSpClassic.length}筆：`);
      for (const r of validSpClassic) {
        out.push(`${normalizePileId(r.pileNo)} ${r.joint} ${r.serialNo} ${r.welderNo} ${getSplicingActionLabel(r.action)}`.trim());
      }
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
      for (const r of list) out.push(formatEntryToken(r, r.status === 'backfilled', showZone, liveZones));
      out.push('');
    }
    const validSettingOutClassic = (state.settingOutRows || []).filter((r) => r.pileNo.trim());
    const pbSoClassic = validSettingOutClassic.filter((r) => r.type === 'prebore');
    const dhSoClassic = validSettingOutClassic.filter((r) => r.type === 'driven');
    if (pbSoClassic.length > 0) {
      out.push(`Pre-boring Setting Out — ${pbSoClassic.length}支：`);
      for (const r of pbSoClassic) {
        const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
        out.push(pid);
      }
      out.push('');
    }
    if (dhSoClassic.length > 0) {
      out.push(`Driven H Setting Out — ${dhSoClassic.length}支：`);
      for (const r of dhSoClassic) {
        const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
        out.push(pid);
      }
      out.push('');
    }
    const validShoesClassic =
      state.showQcInWhatsApp !== false
        ? (state.pileShoeRows || []).filter((r) => r.serialNo.trim())
        : [];
    if (validShoesClassic.length > 0) {
      out.push(`收樁咀 — ${validShoesClassic.length}支：${validShoesClassic.map((r) => r.serialNo.trim().toUpperCase()).join('、')}`);
      out.push('');
    }
    const validTopLevelsClassic =
      state.showTopLevelInWhatsApp === true
        ? (state.pileTopLevelRows || []).filter((r) => r.pileNo.trim() && r.topLevel.trim())
        : [];
    if (validTopLevelsClassic.length > 0) {
      const drvTl = validTopLevelsClassic.filter((r) => r.type !== 'pipe');
      const ppTl = validTopLevelsClassic.filter((r) => r.type === 'pipe');
      out.push('Pile Top Level 樁頂標高：');
      if (drvTl.length > 0) {
        out.push('Driven H-Pile：');
        for (const r of drvTl) {
          const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
          const dtLbl = r.date ? ` · ${formatDisplayDate(r.date)}` : '';
          const rmLbl = r.remark?.trim() ? ` · ${r.remark.trim()}` : '';
          out.push(`- ${pid}：${r.topLevel.trim()} mPD${dtLbl}${rmLbl}`);
        }
      }
      if (ppTl.length > 0) {
        out.push('Pipe Pile：');
        for (const r of ppTl) {
          const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
          const dtLbl = r.date ? ` · ${formatDisplayDate(r.date)}` : '';
          const rmLbl = r.remark?.trim() ? ` · ${r.remark.trim()}` : '';
          out.push(`- ${pid}：${r.topLevel.trim()} mPD${dtLbl}${rmLbl}`);
        }
      }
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

  const showQc = state.showQcInWhatsApp !== false;
  let nextSec = 2;

  // Optional Splicing & NDT right after Driven H-Pile
  const validSplicing = (state.splicingNdtRows || []).filter((r) => r.pileNo.trim() || r.serialNo.trim());
  if (validSplicing.length > 0) {
    const spCnt = validSplicing.filter((r) => r.action === 'spliced' || r.action === 'spliced_and_ndt_pass').length;
    const ndtCnt = validSplicing.filter((r) => r.action === 'ndt_pass' || r.action === 'spliced_and_ndt_pass').length;
    lines.push(`*${nextSec}. 駁樁及驗焊*`);
    lines.push(`今日駁樁：${spCnt}口｜驗焊合格：${ndtCnt}口`);
    lines.push(...formatSplicingBlock(validSplicing, showZone, liveZones));
    lines.push('');
    nextSec += 1;
  }

  // Pre-boring
  lines.push(`*${nextSec}. Pre-boring 預鑽孔*`);
  lines.push(
    `今日生產：${stats.preboreMeters.toFixed(1)}m｜完成：${stats.preboreCompletedToday}支｜累計完成：${stats.preboreCompletedCum} / ${state.baselines.preboreTotal}`
  );
  const pbLines = groupRowsOptimized(state.preboreRows, state.machineNotes, 'prebore', showZone, liveZones);
  if (pbLines.length > 0) {
    lines.push(...pbLines);
  }
  lines.push('');
  nextSec += 1;

  // Pipe Pile
  lines.push(`*${nextSec}. Pipe Pile 管樁牆*`);
  const pipeSummaryLine =
    stats.pipeBackfillToday > 0
      ? `今日生產：${stats.pipeMeters.toFixed(1)}m｜起貨：${stats.pipeCompletedToday}支｜已回填：${stats.pipeBackfillToday}支｜累計完成：${stats.pipeWorkedCum} / ${state.baselines.pipeTotal}`
      : `今日生產：${stats.pipeMeters.toFixed(1)}m｜起貨：${stats.pipeCompletedToday}支｜累計完成：${stats.pipeWorkedCum} / ${state.baselines.pipeTotal}`;
  lines.push(pipeSummaryLine);
  const ppLines = groupRowsOptimized(state.pipeRows, state.machineNotes, 'pipe', showZone, liveZones);
  if (ppLines.length > 0) {
    lines.push(...ppLines);
  }
  lines.push('');
  nextSec += 1;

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

  // Setting Out received & measured GL
  const validSettingOut = (state.settingOutRows || []).filter((r) => r.pileNo.trim());
  if (validSettingOut.length > 0) {
    const pbSo = validSettingOut.filter((r) => r.type === 'prebore');
    const dhSo = validSettingOut.filter((r) => r.type === 'driven');
    const sumParts: string[] = [];
    if (pbSo.length > 0) sumParts.push(`Pre-boring ${pbSo.length}支`);
    if (dhSo.length > 0) sumParts.push(`Driven H ${dhSo.length}支`);
    lines.push(`*${nextSec}. Setting Out 收點*`);
    lines.push(`今日收點：${sumParts.join('｜')}`);
    if (pbSo.length > 0) {
      lines.push('*Pre-boring Setting Out*');
      lines.push(...formatSettingOutBlock(pbSo, showZone, liveZones));
    }
    if (dhSo.length > 0) {
      if (pbSo.length > 0) lines.push('');
      lines.push('*Driven H-Pile Setting Out*');
      lines.push(...formatSettingOutBlock(dhSo, showZone, liveZones));
    }
    lines.push('');
    nextSec += 1;
  }

  // QC Bitumen/Bevel & Cut H-Pile (controlled by showQcInWhatsApp toggle)
  if (showQc) {
    const validBitumen = (state.bitumenBevelRows || []).filter((r) => r.serialNo.trim());
    if (validBitumen.length > 0) {
      lines.push(`*${nextSec}. 收黑油及斜口*`);
      lines.push(`今日驗收：${validBitumen.length}支`);
      lines.push(`• 黑油及斜口 ${validBitumen.length}支：${validBitumen.map((r) => r.serialNo.trim().toUpperCase()).join('、')}`);
      lines.push('');
      nextSec += 1;
    }

    const validShoes = (state.pileShoeRows || []).filter((r) => r.serialNo.trim());
    if (validShoes.length > 0) {
      lines.push(`*${nextSec}. 收樁咀 Pile Shoe*`);
      lines.push(`今日驗收：${validShoes.length}支`);
      lines.push(`• 樁咀驗收 ${validShoes.length}支：${validShoes.map((r) => r.serialNo.trim().toUpperCase()).join('、')}`);
      lines.push('');
      nextSec += 1;
    }

    const validCuts = (state.cutHPileRows || []).filter((r) => r.parentSerial.trim() || r.newSerial.trim());
    if (validCuts.length > 0) {
      lines.push(`*${nextSec}. 斬工字紀錄*`);
      lines.push(`今日斬工字：${validCuts.length}筆`);
      lines.push(...formatCutBlock(validCuts));
      lines.push('');
      nextSec += 1;
    }
  }

  const validTopLevels =
    state.showTopLevelInWhatsApp === true
      ? (state.pileTopLevelRows || []).filter((r) => r.pileNo.trim() && r.topLevel.trim())
      : [];
  if (validTopLevels.length > 0) {
    const drvTl = validTopLevels.filter((r) => r.type !== 'pipe');
    const ppTl = validTopLevels.filter((r) => r.type === 'pipe');
    lines.push(`*${nextSec}. Pile Top Level 樁頂標高*`);
    if (drvTl.length > 0) {
      lines.push('*Driven H-Pile*');
      for (const r of drvTl) {
        const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
        const dtLbl = r.date ? ` · ${formatDisplayDate(r.date)}` : '';
        const rmLbl = r.remark?.trim() ? ` · ${r.remark.trim()}` : '';
        lines.push(`• ${pid}：${r.topLevel.trim()} mPD${dtLbl}${rmLbl}`);
      }
    }
    if (ppTl.length > 0) {
      if (drvTl.length > 0) lines.push('');
      lines.push('*Pipe Pile*');
      for (const r of ppTl) {
        const pid = normalizePileId(r.pileNo).replace(/^S2-/, '');
        const dtLbl = r.date ? ` · ${formatDisplayDate(r.date)}` : '';
        const rmLbl = r.remark?.trim() ? ` · ${r.remark.trim()}` : '';
        lines.push(`• ${pid}：${r.topLevel.trim()} mPD${dtLbl}${rmLbl}`);
      }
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
