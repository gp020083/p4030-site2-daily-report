import type { CutHPileEntry, DailyReportState, HPileStockItem, HistoryRecord } from '../types';
import { normalizePileId } from './pileValidator';

const GH_PAGES_STOCK_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-hpile-stock.json';

let cachedStockItems: HPileStockItem[] | null = null;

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
      if (r.serialNo && r.pileNo) {
        add(r.serialNo, { pileNo: r.pileNo, source: srcLabel, date: dt, section: r.sectionNo || '' });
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

export function parseBatchSerialList(raw: string): string[] {
  const tokens = String(raw || '')
    .replace(/[•·]/g, ' ')
    .split(/[\s,，、;；\r\n\t]+/)
    .map((t) => t.replace(/^[-*]+/, '').trim().toUpperCase())
    .filter((t) => /^[A-Z][A-Z0-9-]{2,15}$/.test(t));
  return Array.from(new Set(tokens));
}
