import type { DailyReportState, HistoryRecord, PileTopLevelEntry, PileTopLevelType } from '../types';
import { normalizePileId } from './pileValidator';

export interface ParsedPileTopLevelBatch {
  entries: PileTopLevelEntry[];
  invalidLines: string[];
  duplicateCount: number;
  warnings: string[];
}

export interface PileTopLevelHistoryItem {
  type: PileTopLevelType;
  pileNo: string;
  topLevel: number;
  topLevelText: string;
  date: string;
  remark?: string;
  source: 'Today Draft' | 'History';
  orderKey: string;
}

const PILE_TOKEN_RE = /^(?:S2-)?([A-Z]{1,4}\d+(?:-[A-Z0-9]+)?|PRE-P\d+)/i;
const DATE_ISO_RE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const DATE_DMY_RE = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/;
const DATE_DM_RE = /^(\d{1,2})[-/.](\d{1,2})$/;

export function parseTopLevelNumeric(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .trim()
    .replace(/mPD/gi, '')
    .replace(/m$/i, '')
    .replace(/^[+＋]\s*/, '')
    .replace(/^[−–—]/, '-')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) ? val : null;
}

export function formatTopLevelDisplay(raw: string | number | null | undefined): string {
  const n = parseTopLevelNumeric(raw);
  if (n === null) return '';
  const sign = n >= 0 ? '+' : '';
  return `${sign}${n.toFixed(3)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeDateString(raw: string | null | undefined, fallbackDate = ''): string {
  const fb = String(fallbackDate || '').trim().slice(0, 10);
  const s = String(raw || '').trim();
  if (!s) return fb;

  const iso = DATE_ISO_RE.exec(s);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const dmy = DATE_DMY_RE.exec(s);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const dm = DATE_DM_RE.exec(s);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    const fbYear = /^\d{4}/.test(fb) ? Number(fb.slice(0, 4)) : new Date().getFullYear();
    if (isValidYmd(fbYear, m, d)) return `${fbYear}-${pad2(m)}-${pad2(d)}`;
  }

  return fb;
}

export function makePileTopLevelId(): string {
  return `ptl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeTopLevelPile(raw: string): string {
  return normalizePileId(raw).replace(/^S2-/, '').replace(/\s+/g, '');
}

function parseSingleLine(
  line: string,
  defaultDate: string
): { pileNo: string; topLevel: string; date: string; remark: string } | null {
  const clean = line
    .trim()
    .replace(/^[•·\-*]+\s*/, '')
    .replace(/^\d+[.)、]\s+/, '')
    .trim();
  if (!clean) return null;

  const pm = PILE_TOKEN_RE.exec(clean);
  if (!pm) return null;
  const pileNo = normalizeTopLevelPile(pm[1]);
  if (!pileNo) return null;

  const restRaw = clean.slice(pm[0].length).trim();
  if (!restRaw) return null;

  const restStripped = restRaw
    .replace(/^[,;，；\t\s]+/, '')
    .replace(
      /^(?:casing\s*top(?:\s*level)?|pile\s*top(?:\s*level)?|top\s*level|c\.?\s*t\.?\s*l\.?|p\.?\s*t\.?\s*l\.?|t\.?\s*l\.?|t\/l|top|樁頂標高|樁頂平水|樁頂|平水|頂)(?=[:：=\s,，;；\t+＋−–—\-\d]|$)/i,
      ''
    )
    .replace(/^[:：=\s,，;；\t]+/, '')
    .trim();

  const numMatch = /^([+＋−–—-]?\s*\d+(?:\.\d+)?)\s*(?:mPD|m)?(?=[\s,;，；\t]|$)/i.exec(restStripped);
  if (!numMatch) return null;

  const topLevel = formatTopLevelDisplay(numMatch[1]);
  if (!topLevel) return null;

  let tail = restStripped.slice(numMatch[0].length).replace(/^[\s,;，；\t:：·|-]+/, '').trim();
  let date = normalizeDateString('', defaultDate);
  let remark = '';

  if (tail) {
    const tokens = tail.split(/[\s,;，；\t]+/).filter(Boolean);
    const firstTok = tokens[0] || '';
    const parsedDate = normalizeDateString(firstTok, '');
    if (parsedDate && (DATE_ISO_RE.test(firstTok) || DATE_DMY_RE.test(firstTok) || DATE_DM_RE.test(firstTok))) {
      date = parsedDate;
      remark = tail.slice(firstTok.length).replace(/^[\s,;，；\t:：·|-]+/, '').trim();
    } else {
      remark = tail;
    }
  }

  return { pileNo, topLevel, date, remark };
}

export function parseBatchPileTopLevel(
  rawText: string,
  type: PileTopLevelType,
  defaultDate: string
): ParsedPileTopLevelBatch {
  const lines = String(rawText || '').split(/\r?\n/);
  const entries: PileTopLevelEntry[] = [];
  const invalidLines: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set<string>();
  let duplicateCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const parsed = parseSingleLine(trimmed, defaultDate);
    if (!parsed) {
      invalidLines.push(trimmed);
      continue;
    }

    const dedupeKey = `${type}|${parsed.pileNo}|${parsed.date}|${parsed.topLevel}`;
    if (seenKeys.has(dedupeKey)) {
      duplicateCount += 1;
      continue;
    }
    seenKeys.add(dedupeKey);

    if (type === 'pipe' && !parsed.pileNo.startsWith('PP')) {
      warnings.push(`${parsed.pileNo} 唔似管樁編號，請核對`);
    } else if (type === 'driven' && parsed.pileNo.startsWith('PP')) {
      warnings.push(`${parsed.pileNo} 似管樁編號，建議改去 Pipe Pile 區輸入`);
    }

    entries.push({
      id: makePileTopLevelId(),
      type,
      pileNo: parsed.pileNo,
      topLevel: parsed.topLevel,
      date: parsed.date,
      remark: parsed.remark || undefined,
    });
  }

  return { entries, invalidLines, duplicateCount, warnings };
}

export function collectPileTopLevelHistory(
  currentDraft: DailyReportState,
  history: HistoryRecord[]
): Record<string, PileTopLevelHistoryItem[]> {
  const byPile = new Map<string, Map<string, PileTopLevelHistoryItem>>();

  const ingestReport = (
    rep: DailyReportState | undefined | null,
    reportDate: string,
    source: 'Today Draft' | 'History'
  ) => {
    if (!rep || !Array.isArray(rep.pileTopLevelRows)) return;
    const srcRank = source === 'Today Draft' ? 2 : 1;
    const fallbackDate = normalizeDateString(reportDate || rep.date, '');

    rep.pileTopLevelRows.forEach((row, idx) => {
      if (!row || typeof row !== 'object') return;
      const pileNo = normalizeTopLevelPile(row.pileNo || '');
      if (!pileNo) return;
      const num = parseTopLevelNumeric(row.topLevel);
      if (num === null) return;
      const topLevelText = formatTopLevelDisplay(num);
      const effDate = normalizeDateString(row.date, fallbackDate) || fallbackDate;
      const type: PileTopLevelType = row.type === 'pipe' || pileNo.startsWith('PP') ? 'pipe' : 'driven';
      const dedupeKey = `${type}|${pileNo}|${effDate}|${num.toFixed(3)}`;
      const orderKey = `${effDate}|${srcRank}|${String(idx).padStart(4, '0')}`;

      if (!byPile.has(pileNo)) {
        byPile.set(pileNo, new Map());
      }
      const pMap = byPile.get(pileNo)!;
      const existing = pMap.get(dedupeKey);
      if (!existing || orderKey >= existing.orderKey) {
        pMap.set(dedupeKey, {
          type,
          pileNo,
          topLevel: Number(num.toFixed(3)),
          topLevelText,
          date: effDate,
          remark: String(row.remark || '').trim() || undefined,
          source,
          orderKey,
        });
      }
    });
  };

  const sortedHist = [...(history || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  for (const h of sortedHist) {
    ingestReport(h.state, h.date, 'History');
  }
  ingestReport(currentDraft, currentDraft.date, 'Today Draft');

  const out: Record<string, PileTopLevelHistoryItem[]> = {};
  byPile.forEach((itemMap, pileNo) => {
    const arr = Array.from(itemMap.values());
    arr.sort((a, b) => {
      const dc = b.date.localeCompare(a.date);
      if (dc !== 0) return dc;
      return b.orderKey.localeCompare(a.orderKey);
    });
    out[pileNo] = arr;
  });
  return out;
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const POST_CUT_REMARK_RE = /(斬後|斬完|斬頭後|斬樁後|斬工字後|cut\s*後|after\s*cut|post[-\s]*cut|覆測)/i;

export function isPostCutMeasurementRemark(remark?: string | null): boolean {
  return POST_CUT_REMARK_RE.test(String(remark || '').trim());
}

export function sumPostMeasureCutM(
  cuts: Array<{ cutLenM: number; date: string; parentSerial?: string; newSerial?: string }> | undefined | null,
  measureDate: string,
  measureRemark?: string | null
): number {
  if (!Array.isArray(cuts) || cuts.length === 0) return 0;
  const mDate = normalizeDateString(measureDate, '');
  const isPostCut = isPostCutMeasurementRemark(measureRemark);
  const seen = new Set<string>();
  let total = 0;

  for (const c of cuts) {
    const cl = Number(c?.cutLenM);
    if (!Number.isFinite(cl) || cl <= 0) continue;
    const cDate = normalizeDateString(c?.date, '');
    const dk = `${cDate}|${String(c?.parentSerial || '').trim().toUpperCase()}|${String(c?.newSerial || '').trim().toUpperCase()}|${cl.toFixed(2)}`;
    if (seen.has(dk)) continue;
    seen.add(dk);

    if (mDate && cDate) {
      if (cDate > mDate) {
        total += cl;
      } else if (cDate === mDate && !isPostCut) {
        total += cl;
      }
    } else if (!isPostCut) {
      total += cl;
    }
  }
  return Number(total.toFixed(2));
}

export function buildPileTopLevelCsv(
  historyMap: Record<string, PileTopLevelHistoryItem[]>,
  filterType: PileTopLevelType | 'all' = 'all'
): string {
  const rows: string[] = ['Type,Pile No.,Date,Pile Top Level mPD,Is Latest,Remark,Source'];
  const pileIds = Object.keys(historyMap || {}).sort();
  for (const pid of pileIds) {
    const items = (historyMap[pid] || []).filter(
      (it) => filterType === 'all' || it.type === filterType
    );
    items.forEach((it, idx) => {
      rows.push(
        [
          csvCell(it.type === 'pipe' ? 'Pipe Pile' : 'Driven H-Pile'),
          csvCell(it.pileNo),
          csvCell(it.date),
          csvCell(it.topLevelText),
          csvCell(idx === 0 ? 'Y' : 'N'),
          csvCell(it.remark || ''),
          csvCell(it.source),
        ].join(',')
      );
    });
  }
  return '\uFEFF' + rows.join('\r\n');
}
