import type { DailyReportState, HistoryRecord, PileEntryRow, PileStatus, SectionKey } from '../types';
import { formatDepthValue } from './formatter';
import { normalizePileId } from './pileValidator';

export type PileDepthSource = 'same_day' | 'history';

export interface PileDepthRecord {
  pileKey: string;
  section: SectionKey;
  source: PileDepthSource;
  fromDepth: string;
  toDepth: string;
  toValue: number;
  machine: string;
  date: string;
  status: PileStatus;
}

export function canonicalPileKey(raw: string, section: SectionKey): string {
  const norm = normalizePileId(raw);
  if (!norm) return '';
  return section === 'pipe' ? norm.replace(/^S2-/, '') : norm;
}

export function getSectionRows(state: DailyReportState, section: SectionKey): PileEntryRow[] {
  switch (section) {
    case 'driven':
      return state.drivenRows || [];
    case 'prebore':
      return state.preboreRows || [];
    case 'pipe':
      return state.pipeRows || [];
    case 'predrill':
      return state.predrillRows || [];
  }
}

export function formatShortDisplayDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}`;
}

export function extractValidDepth(row: PileEntryRow): { fromStr: string; toStr: string; toVal: number } | null {
  const toVal = Number.parseFloat(row.toDepth);
  if (!Number.isFinite(toVal) || toVal <= 0) return null;
  if (row.fromDepth.trim() !== '') {
    const fromVal = Number.parseFloat(row.fromDepth);
    if (Number.isFinite(fromVal) && toVal < fromVal) return null;
  }
  const fromStr = row.fromDepth.trim() !== '' ? formatDepthValue(row.fromDepth) : '0';
  const toStr = formatDepthValue(row.toDepth);
  return { fromStr, toStr, toVal };
}

export function buildHistoricalDepthMap(
  history: HistoryRecord[],
  currentDate: string,
  section: SectionKey
): Record<string, PileDepthRecord> {
  const map: Record<string, PileDepthRecord> = {};
  const priorRecords = history
    .filter((h) => h && typeof h.date === 'string' && h.date < currentDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const rec of priorRecords) {
    if (!rec.state) continue;
    const rows = getSectionRows(rec.state, section);
    for (const r of rows) {
      const pileKey = canonicalPileKey(r.pileNo, section);
      if (!pileKey) continue;
      const valid = extractValidDepth(r);
      if (!valid) continue;
      map[pileKey] = {
        pileKey,
        section,
        source: 'history',
        fromDepth: valid.fromStr,
        toDepth: valid.toStr,
        toValue: valid.toVal,
        machine: r.machine.trim().toUpperCase(),
        date: rec.date,
        status: r.status,
      };
    }
  }
  return map;
}

export function resolvePreviousPileDepth(
  pileNo: string,
  section: SectionKey,
  rowIndex: number,
  currentRows: PileEntryRow[],
  historicalMap: Record<string, PileDepthRecord> | undefined,
  currentDate: string
): PileDepthRecord | null {
  const key = canonicalPileKey(pileNo, section);
  if (!key) return null;

  const limit = Math.min(rowIndex, currentRows.length);
  for (let i = limit - 1; i >= 0; i -= 1) {
    const r = currentRows[i];
    if (canonicalPileKey(r.pileNo, section) !== key) continue;
    const valid = extractValidDepth(r);
    if (!valid) continue;
    return {
      pileKey: key,
      section,
      source: 'same_day',
      fromDepth: valid.fromStr,
      toDepth: valid.toStr,
      toValue: valid.toVal,
      machine: r.machine.trim().toUpperCase(),
      date: currentDate,
      status: r.status,
    };
  }

  return historicalMap?.[key] ?? null;
}

export function canAutoOverwriteFrom(row: PileEntryRow): boolean {
  if (row.fromAutoFilled === true) return true;
  if (row.fromDepth.trim() === '') return true;
  return row.fromAutoFilled !== false && row.fromDepth.trim() === '0' && row.toDepth.trim() === '';
}

export function reconcileSectionCarryover(
  rows: PileEntryRow[],
  section: SectionKey,
  historicalMap: Record<string, PileDepthRecord> | undefined,
  currentDate: string,
  editedPileRowId?: string
): PileEntryRow[] {
  const updated: PileEntryRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const shouldReconcile = row.id === editedPileRowId || row.fromAutoFilled === true;

    if (!shouldReconcile || !canAutoOverwriteFrom(row)) {
      updated.push(row);
      continue;
    }

    const key = canonicalPileKey(row.pileNo, section);
    if (!key) {
      if (row.fromAutoFilled === true && row.fromDepth !== '0') {
        updated.push({ ...row, fromDepth: '0', fromAutoFilled: true });
      } else {
        updated.push(row);
      }
      continue;
    }

    const prev = resolvePreviousPileDepth(row.pileNo, section, i, updated, historicalMap, currentDate);
    if (prev) {
      if (row.fromDepth !== prev.toDepth || row.fromAutoFilled !== true) {
        updated.push({ ...row, fromDepth: prev.toDepth, fromAutoFilled: true });
      } else {
        updated.push(row);
      }
    } else if (row.fromAutoFilled === true) {
      if (row.fromDepth !== '0') {
        updated.push({ ...row, fromDepth: '0', fromAutoFilled: true });
      } else {
        updated.push(row);
      }
    } else {
      updated.push(row);
    }
  }

  return updated;
}
