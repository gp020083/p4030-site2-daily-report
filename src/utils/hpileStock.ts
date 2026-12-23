import type {
  CutHPileEntry,
  DailyReportState,
  DrivenSectionEntry,
  HPileStockItem,
  HistoryRecord,
  PileEntryRow,
} from '../types';
import { normalizePileId } from './pileValidator';

const GH_PAGES_STOCK_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-hpile-stock.json';
const GH_PAGES_SCHEDULES_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-schedules.json';

let cachedStockItems: HPileStockItem[] | null = null;
let cachedScheduleSections: Record<string, KnownSectionRecord[]> | null = null;

export interface KnownSectionRecord {
  sec: string;
  serial: string;
  source: string;
  date?: string;
}

export function getRowDrivenSections(row: PileEntryRow): DrivenSectionEntry[] {
  if (Array.isArray(row.drivenSections) && row.drivenSections.length > 0) {
    return row.drivenSections.map((ds, idx) => ({
      id: ds.id || `ds-${row.id}-${idx}`,
      sectionNo: ds.sectionNo || '',
      serialNo: normalizeSerial(ds.serialNo),
    }));
  }
  const legSec = row.sectionNo || '';
  const legSer = normalizeSerial(row.serialNo);
  if (legSec || legSer) {
    return [{ id: `ds-leg-${row.id}`, sectionNo: legSec, serialNo: legSer }];
  }
  return [];
}

export async function loadScheduleSectionsMap(force = false): Promise<Record<string, KnownSectionRecord[]>> {
  if (cachedScheduleSections && !force) return cachedScheduleSections;
  const ts = Date.now();
  const candidates = [`./site2-schedules.json?_t=${ts}`, `${GH_PAGES_SCHEDULES_URL}?_t=${ts}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        piles?: Array<{ id?: string; sections?: Array<{ sec?: string; serial?: string; date?: string }> }>;
      };
      if (json && Array.isArray(json.piles)) {
        const out: Record<string, KnownSectionRecord[]> = {};
        for (const p of json.piles) {
          const pid = normalizePileId(p.id || '').replace(/^S2-/, '');
          if (!pid || !Array.isArray(p.sections) || p.sections.length === 0) continue;
          const recs: KnownSectionRecord[] = [];
          for (const s of p.sections) {
            const secNorm = String(s.sec || '').trim().toUpperCase().replace(/^H/, 'S');
            const serNorm = normalizeSerial(s.serial);
            if (!secNorm && !serNorm) continue;
            recs.push({ sec: secNorm, serial: serNorm, source: 'Summary', date: String(s.date || '').trim() });
          }
          if (recs.length > 0) out[pid] = recs;
        }
        cachedScheduleSections = out;
        return out;
      }
    } catch {
      // try fallback
    }
  }
  return cachedScheduleSections || {};
}

export function buildPileKnownSectionsMap(
  scheduleSections: Record<string, KnownSectionRecord[]>,
  history: HistoryRecord[],
  currentDraft: DailyReportState
): Record<string, KnownSectionRecord[]> {
  const map = new Map<string, Map<string, KnownSectionRecord>>();

  const upsert = (pileRaw: string, rec: KnownSectionRecord) => {
    const pid = normalizePileId(pileRaw).replace(/^S2-/, '');
    const sec = String(rec.sec || '').trim().toUpperCase().replace(/^H/, 'S');
    const ser = normalizeSerial(rec.serial);
    if (!pid || (!sec && !ser)) return;
    const key = sec || ser;
    if (!map.has(pid)) map.set(pid, new Map());
    const inner = map.get(pid)!;
    const prev = inner.get(key);
    if (!prev || (!prev.serial && ser)) {
      inner.set(key, { sec, serial: ser, source: rec.source, date: rec.date });
    }
  };

  for (const [pid, list] of Object.entries(scheduleSections || {})) {
    for (const r of list) upsert(pid, r);
  }

  const ingestDaily = (rep: DailyReportState | undefined, srcLabel: string) => {
    if (!rep) return;
    const dt = String(rep.date || '').trim();
    for (const r of rep.drivenRows || []) {
      if (!r.pileNo) continue;
      for (const ds of getRowDrivenSections(r)) {
        if (ds.sectionNo || ds.serialNo) {
          upsert(r.pileNo, { sec: ds.sectionNo, serial: ds.serialNo, source: srcLabel, date: dt });
        }
      }
    }
    for (const s of rep.splicingNdtRows || []) {
      if (!s.pileNo || !s.serialNo) continue;
      const mappedSec = s.joint === 'J1' ? 'S2' : s.joint === 'J2' ? 'S3' : 'S4';
      upsert(s.pileNo, { sec: mappedSec, serial: s.serialNo, source: srcLabel, date: dt });
    }
  };

  for (const h of [...(history || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    if (h.date && currentDraft.date && h.date >= currentDraft.date) continue;
    ingestDaily(h.state, '歷史日報');
  }

  // Also include today's splicing rows so a section spliced today can be referenced in driving
  for (const s of currentDraft.splicingNdtRows || []) {
    if (!s.pileNo || !s.serialNo) continue;
    const mappedSec = s.joint === 'J1' ? 'S2' : s.joint === 'J2' ? 'S3' : 'S4';
    upsert(s.pileNo, { sec: mappedSec, serial: s.serialNo, source: '今日駁樁', date: currentDraft.date });
  }

  const out: Record<string, KnownSectionRecord[]> = {};
  for (const [pid, inner] of map.entries()) {
    out[pid] = Array.from(inner.values()).sort((a, b) => a.sec.localeCompare(b.sec));
  }
  return out;
}

export interface SerialUsageRecord {
  pileNo: string;
  source: string;
  date?: string;
  section?: string;
}

export function normalizeSerial(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export async function loadHPileStock(force = false): Promise<HPileStockItem[]> {
  if (cachedStockItems && !force) return cachedStockItems;
  const ts = Date.now();
  const candidates = [`./site2-hpile-stock.json?_t=${ts}`, `${GH_PAGES_STOCK_URL}?_t=${ts}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as { items?: HPileStockItem[] };
      if (json && Array.isArray(json.items) && json.items.length > 0) {
        cachedStockItems = json.items.map((it) => ({
          serial: normalizeSerial(it.serial),
          heat: String(it.heat || '').trim(),
          lenM: typeof it.lenM === 'number' && Number.isFinite(it.lenM) ? it.lenM : null,
          remark: String(it.remark || '').trim(),
          pileNo: it.pileNo ? normalizePileId(it.pileNo).replace(/^S2-/, '') : '',
          shoe: String(it.shoe || '').trim(),
          bitumenDate: String(it.bitumenDate || '').trim(),
          shoeWeldDate: String(it.shoeWeldDate || '').trim(),
        }));
        return cachedStockItems;
      }
    } catch {
      // try fallback
    }
  }
  return cachedStockItems || [];
}

export function findStockItem(serial: string, stockItems: HPileStockItem[]): HPileStockItem | undefined {
  const norm = normalizeSerial(serial);
  if (!norm) return undefined;
  return stockItems.find((it) => normalizeSerial(it.serial) === norm);
}

export function filterSerialCandidates(
  rawQuery: string,
  stockItems: HPileStockItem[],
  limit = 12
): HPileStockItem[] {
  const q = normalizeSerial(rawQuery);
  if (!q) return stockItems.slice(0, limit);
  const starts: HPileStockItem[] = [];
  const contains: HPileStockItem[] = [];
  for (const it of stockItems) {
    const s = normalizeSerial(it.serial);
    if (s.startsWith(q)) starts.push(it);
    else if (s.includes(q) || it.heat.toUpperCase().includes(q) || it.pileNo.toUpperCase().includes(q)) {
      contains.push(it);
    }
  }
  return [...starts, ...contains].slice(0, limit);
}

export function buildSerialUsageMap(
  stockItems: HPileStockItem[],
  history: HistoryRecord[],
  currentDraft: DailyReportState
): Map<string, SerialUsageRecord[]> {
  const map = new Map<string, SerialUsageRecord[]>();

  const add = (serialRaw: string | undefined, rec: SerialUsageRecord) => {
    const serial = normalizeSerial(serialRaw);
    const pileNo = normalizePileId(rec.pileNo).replace(/^S2-/, '');
    if (!serial || !pileNo) return;
    const list = map.get(serial) || [];
    const existsSame = list.some((e) => e.pileNo === pileNo && e.source === rec.source && e.date === rec.date);
    if (!existsSame) {
      list.push({ ...rec, pileNo });
      map.set(serial, list);
    }
  };

  for (const it of stockItems) {
    if (it.pileNo) {
      add(it.serial, { pileNo: it.pileNo, source: 'Summary', section: it.remark || '' });
    }
  }

  const ingestReport = (rep: DailyReportState | undefined, srcLabel: string) => {
    if (!rep) return;
    const dt = String(rep.date || '').trim();
    for (const r of rep.drivenRows || []) {
      if (!r.pileNo) continue;
      for (const ds of getRowDrivenSections(r)) {
        if (ds.serialNo) {
          add(ds.serialNo, { pileNo: r.pileNo, source: srcLabel, date: dt, section: ds.sectionNo || '' });
        }
      }
    }
    for (const s of rep.splicingNdtRows || []) {
      if (s.serialNo && s.pileNo) {
        const mappedSec = s.joint === 'J1' ? 'S2' : s.joint === 'J2' ? 'S3' : 'S4';
        add(s.serialNo, { pileNo: s.pileNo, source: srcLabel, date: dt, section: mappedSec });
      }
    }
  };

  for (const h of history || []) {
    ingestReport(h.state, '歷史日報');
  }
  ingestReport(currentDraft, '今日草稿');

  return map;
}

export function findSerialConflicts(
  serialRaw: string | undefined,
  currentPileRaw: string | undefined,
  usageMap?: Map<string, SerialUsageRecord[]>
): SerialUsageRecord[] {
  if (!usageMap) return [];
  const serial = normalizeSerial(serialRaw);
  const curPile = normalizePileId(currentPileRaw || '').replace(/^S2-/, '');
  if (!serial) return [];
  const all = usageMap.get(serial) || [];
  const uniqueOther = new Map<string, SerialUsageRecord>();
  for (const rec of all) {
    if (curPile && rec.pileNo === curPile) continue;
    if (!uniqueOther.has(rec.pileNo)) uniqueOther.set(rec.pileNo, rec);
  }
  return Array.from(uniqueOther.values());
}

export function suggestNextOffcutSerial(
  parentSerialRaw: string,
  stockItems: HPileStockItem[],
  existingCuts: CutHPileEntry[]
): string {
  const parent = normalizeSerial(parentSerialRaw);
  if (!parent) return '';
  const m = /^([A-Z]+\d+)(?:-([A-Z]))?$/.exec(parent);
  const stem = m ? m[1] : parent;
  const usedSuffix = new Set<string>();
  const re = new RegExp(`^${stem}-([A-Z])$`);

  for (const it of stockItems) {
    const mm = re.exec(normalizeSerial(it.serial));
    if (mm) usedSuffix.add(mm[1]);
  }
  for (const c of existingCuts) {
    const mm = re.exec(normalizeSerial(c.newSerial));
    if (mm) usedSuffix.add(mm[1]);
  }
  if (m && m[2]) usedSuffix.add(m[2]);

  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!usedSuffix.has(ch)) return `${stem}-${ch}`;
  }
  return `${stem}-X`;
}

export interface QcStatusRecord {
  bitumenSources: string[];
  shoeSources: string[];
}

export interface QcConflictSummary {
  serialNo: string;
  bitumenSources: string[];
  shoeSources: string[];
}

function pushUniqueSource(list: string[], label: string): void {
  if (label && !list.includes(label)) {
    list.push(label);
  }
}

export function buildQcMutualExclusionMap(
  stockItems: HPileStockItem[],
  history: HistoryRecord[],
  currentDraft: DailyReportState
): Map<string, QcStatusRecord> {
  const map = new Map<string, QcStatusRecord>();

  const ensure = (serialRaw: string | undefined): QcStatusRecord | null => {
    const ser = normalizeSerial(serialRaw);
    if (!ser) return null;
    let rec = map.get(ser);
    if (!rec) {
      rec = { bitumenSources: [], shoeSources: [] };
      map.set(ser, rec);
    }
    return rec;
  };

  for (const it of stockItems || []) {
    const rec = ensure(it.serial);
    if (!rec) continue;
    const bbDate = String(it.bitumenDate || '').trim();
    if (bbDate) {
      pushUniqueSource(rec.bitumenSources, `總表黑油 ${bbDate}`);
    }
    const shoeFlag = String(it.shoe || '').trim().toUpperCase();
    const shoeDate = String(it.shoeWeldDate || '').trim();
    if (shoeFlag === 'Y' || shoeDate) {
      pushUniqueSource(rec.shoeSources, shoeDate ? `總表樁咀 ${shoeDate}` : '總表樁咀 Y');
    }
  }

  for (const h of history || []) {
    if (!h?.state || (currentDraft.date && h.date === currentDraft.date)) continue;
    const dt = String(h.date || h.state.date || '').trim();
    const label = dt ? `歷史日報 ${dt}` : '歷史日報';
    for (const r of h.state.bitumenBevelRows || []) {
      const rec = ensure(r.serialNo);
      if (rec) pushUniqueSource(rec.bitumenSources, label);
    }
    for (const r of h.state.pileShoeRows || []) {
      const rec = ensure(r.serialNo);
      if (rec) pushUniqueSource(rec.shoeSources, label);
    }
  }

  for (const r of currentDraft.bitumenBevelRows || []) {
    const rec = ensure(r.serialNo);
    if (rec) pushUniqueSource(rec.bitumenSources, '今日黑油斜口');
  }
  for (const r of currentDraft.pileShoeRows || []) {
    const rec = ensure(r.serialNo);
    if (rec) pushUniqueSource(rec.shoeSources, '今日收樁咀');
  }

  return map;
}

export function getBitumenConflicts(
  serialRaw: string,
  qcMap?: Map<string, QcStatusRecord>
): string[] {
  if (!qcMap) return [];
  const rec = qcMap.get(normalizeSerial(serialRaw));
  return rec && rec.shoeSources.length > 0 ? rec.shoeSources : [];
}

export function getShoeConflicts(
  serialRaw: string,
  qcMap?: Map<string, QcStatusRecord>
): string[] {
  if (!qcMap) return [];
  const rec = qcMap.get(normalizeSerial(serialRaw));
  return rec && rec.bitumenSources.length > 0 ? rec.bitumenSources : [];
}

export function listDraftQcConflicts(
  currentDraft: DailyReportState,
  qcMap: Map<string, QcStatusRecord>
): QcConflictSummary[] {
  const seen = new Set<string>();
  const out: QcConflictSummary[] = [];

  const check = (serialRaw: string | undefined) => {
    const ser = normalizeSerial(serialRaw);
    if (!ser || seen.has(ser)) return;
    seen.add(ser);
    const rec = qcMap.get(ser);
    if (rec && rec.bitumenSources.length > 0 && rec.shoeSources.length > 0) {
      out.push({
        serialNo: ser,
        bitumenSources: [...rec.bitumenSources],
        shoeSources: [...rec.shoeSources],
      });
    }
  };

  for (const r of currentDraft.bitumenBevelRows || []) check(r.serialNo);
  for (const r of currentDraft.pileShoeRows || []) check(r.serialNo);
  return out;
}

export function parseBatchSerialList(raw: string): string[] {
  const tokens = String(raw || '')
    .replace(/[•·]/g, ' ')
    .split(/[\s,，、;；\r\n\t]+/)
    .map((t) => t.replace(/^[-*]+/, '').trim().toUpperCase())
    .filter((t) => /^[A-Z][A-Z0-9-]{2,15}$/.test(t));
  return Array.from(new Set(tokens));
}
