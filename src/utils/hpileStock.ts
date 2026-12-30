import { DRIVEN_PILES, PREBORE_PILOT_PILES, PREBORE_REFUSAL_PILES } from '../data/site2Piles';
import type {
  CutHPileEntry,
  DailyReportState,
  DrivenSectionEntry,
  HPileStockItem,
  HistoryRecord,
  PileEntryRow,
} from '../types';
import { normalizePileId } from './pileValidator';
import {
  collectPileTopLevelHistory,
  isPostCutMeasurementRemark,
  normalizeDateString,
} from './pileTopLevelParser';
import { parseGlNumeric } from './settingOutParser';

const DRIVEN_SET = new Set(DRIVEN_PILES);
const REFUSAL_SET = new Set(PREBORE_REFUSAL_PILES);
const PILOT_SET = new Set(PREBORE_PILOT_PILES);

const GH_PAGES_STOCK_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-hpile-stock.json';
const GH_PAGES_SCHEDULES_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-schedules.json';

let cachedStockItems: HPileStockItem[] | null = null;
let cachedScheduleSections: Record<string, KnownSectionRecord[]> | null = null;
let cachedPileElevationMap: Record<string, PileElevationMeta> | null = null;

export interface PileElevationMeta {
  id: string;
  zone?: string;
  status?: string;
  size?: string;
  cutOff: number | null;
  tfl?: number | null;
  estLen?: number | null;
  bedrockCat?: string;
  shoe?: string;
  gl: number | null;
  actLen: number | null;
  pileTop: number | null;
  pileToe: number | null;
  drivenDepth: number | null;
  pbCat?: string;
  pbDone?: boolean;
  pbTent?: number | null;
  pbAct?: number | null;
  settingOut?: string;
  sections?: Array<{ sec: string; serial?: string; len?: number | null; date?: string }>;
  remark?: string;
  pfs: { date?: string; top?: number | null; fl?: number | null } | null;
  fs: { date?: string; top?: number | null; fl?: number | null } | null;
}

function toFiniteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface KnownSectionRecord {
  sec: string;
  serial: string;
  source: string;
  date?: string;
  lenM?: number | null;
}

export interface InferredDrivenSection {
  sectionNo: 'S1' | 'S2' | 'S3' | 'S4';
  serialNo: string;
  lenM: number;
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

export async function loadScheduleMetaAndSections(
  force = false
): Promise<{
  sectionsMap: Record<string, KnownSectionRecord[]>;
  elevationMap: Record<string, PileElevationMeta>;
}> {
  if (cachedScheduleSections && cachedPileElevationMap && !force) {
    return { sectionsMap: cachedScheduleSections, elevationMap: cachedPileElevationMap };
  }
  const ts = Date.now();
  const candidates = [`./site2-schedules.json?_t=${ts}`, `${GH_PAGES_SCHEDULES_URL}?_t=${ts}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        piles?: Array<{
          id?: string;
          zone?: string;
          status?: string;
          size?: string;
          cutOff?: number | null;
          tfl?: number | null;
          estLen?: number | null;
          bedrockCat?: string;
          shoe?: string;
          gl?: number | null;
          actLen?: number | null;
          pileTop?: number | null;
          pileToe?: number | null;
          drivenDepth?: number | null;
          pbCat?: string;
          pbDone?: boolean;
          pbTent?: number | null;
          pbAct?: number | null;
          settingOut?: string;
          remark?: string;
          pfs?: { date?: string; top?: number | null; fl?: number | null } | null;
          fs?: { date?: string; top?: number | null; fl?: number | null } | null;
          sections?: Array<{ sec?: string; serial?: string; date?: string; len?: number }>;
        }>;
      };
      if (json && Array.isArray(json.piles)) {
        const outSec: Record<string, KnownSectionRecord[]> = {};
        const outElev: Record<string, PileElevationMeta> = {};
        for (const p of json.piles) {
          const pid = normalizePileId(p.id || '').replace(/^S2-/, '');
          if (!pid) continue;
          const rawSecs = Array.isArray(p.sections) ? p.sections : [];
          outElev[pid] = {
            id: pid,
            zone: p.zone ? String(p.zone).trim() : undefined,
            status: p.status ? String(p.status).trim() : undefined,
            size: p.size ? String(p.size).trim() : undefined,
            cutOff: toFiniteNum(p.cutOff),
            tfl: toFiniteNum(p.tfl),
            estLen: toFiniteNum(p.estLen),
            bedrockCat: p.bedrockCat ? String(p.bedrockCat).trim() : undefined,
            shoe: p.shoe ? String(p.shoe).trim() : undefined,
            gl: toFiniteNum(p.gl),
            actLen: toFiniteNum(p.actLen),
            pileTop: toFiniteNum(p.pileTop),
            pileToe: toFiniteNum(p.pileToe),
            drivenDepth: toFiniteNum(p.drivenDepth),
            pbCat: p.pbCat ? String(p.pbCat).trim() : undefined,
            pbDone: Boolean(p.pbDone),
            pbTent: toFiniteNum(p.pbTent),
            pbAct: toFiniteNum(p.pbAct),
            settingOut: p.settingOut ? String(p.settingOut).trim() : undefined,
            remark: p.remark ? String(p.remark).trim() : undefined,
            sections: rawSecs.map((s) => ({
              sec: String(s.sec || '').trim().toUpperCase().replace(/^H/, 'S'),
              serial: normalizeSerial(s.serial),
              len: typeof s.len === 'number' && Number.isFinite(s.len) && s.len > 0 ? s.len : null,
              date: String(s.date || '').trim(),
            })),
            pfs: p.pfs
              ? {
                  date: p.pfs.date ? String(p.pfs.date).trim() : undefined,
                  top: toFiniteNum(p.pfs.top),
                  fl: toFiniteNum(p.pfs.fl),
                }
              : null,
            fs: p.fs
              ? {
                  date: p.fs.date ? String(p.fs.date).trim() : undefined,
                  top: toFiniteNum(p.fs.top),
                  fl: toFiniteNum(p.fs.fl),
                }
              : null,
          };
          if (!Array.isArray(p.sections) || p.sections.length === 0) continue;
          const recs: KnownSectionRecord[] = [];
          for (const s of p.sections) {
            const secNorm = String(s.sec || '').trim().toUpperCase().replace(/^H/, 'S');
            const serNorm = normalizeSerial(s.serial);
            if (!secNorm && !serNorm) continue;
            const lenM = typeof s.len === 'number' && Number.isFinite(s.len) && s.len > 0 ? s.len : null;
            recs.push({ sec: secNorm, serial: serNorm, source: 'Summary', date: String(s.date || '').trim(), lenM });
          }
          if (recs.length > 0) outSec[pid] = recs;
        }
        cachedScheduleSections = outSec;
        cachedPileElevationMap = outElev;
        return { sectionsMap: outSec, elevationMap: outElev };
      }
    } catch {
      // try fallback
    }
  }
  return {
    sectionsMap: cachedScheduleSections || {},
    elevationMap: cachedPileElevationMap || {},
  };
}

export async function loadScheduleSectionsMap(force = false): Promise<Record<string, KnownSectionRecord[]>> {
  const res = await loadScheduleMetaAndSections(force);
  return res.sectionsMap;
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
    const incomingLen = typeof rec.lenM === 'number' && Number.isFinite(rec.lenM) && rec.lenM > 0 ? rec.lenM : null;
    if (!prev || (!prev.serial && ser)) {
      inner.set(key, {
        sec,
        serial: ser,
        source: rec.source,
        date: rec.date,
        lenM: incomingLen ?? prev?.lenM ?? null,
      });
    } else if (prev.lenM == null && incomingLen != null) {
      inner.set(key, { ...prev, lenM: incomingLen });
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

export function resolveKnownSectionLengthM(
  rec: KnownSectionRecord | undefined,
  stockItems: HPileStockItem[]
): number | null {
  if (typeof rec?.lenM === 'number' && Number.isFinite(rec.lenM) && rec.lenM > 0) {
    return rec.lenM;
  }
  if (rec?.serial) {
    const st = findStockItem(rec.serial, stockItems);
    if (st && typeof st.lenM === 'number' && Number.isFinite(st.lenM) && st.lenM > 0) {
      return st.lenM;
    }
  }
  return null;
}

export interface DrivenDepthCoverage {
  missingSections: ('S1' | 'S2' | 'S3' | 'S4')[];
  knownTotalLenM: number | null;
  toDepthM: number | null;
  coveredEndM: number | null;
  exceedsKnownLen: boolean;
}

export function inferDrivenSectionsForDepth(
  pileNo: string,
  fromDepthRaw: string,
  toDepthRaw: string,
  pileKnownSections: Record<string, KnownSectionRecord[]>,
  stockItems: HPileStockItem[],
  currentRowSlots?: DrivenSectionEntry[]
): InferredDrivenSection[] {
  const SECTIONS = ['S1', 'S2', 'S3', 'S4'] as const;
  const DEFAULT_SECTION_LEN = 12.0;
  const STICKUP_TOL = 0.8;
  const UNRECORDED_NEXT_EXTRA_TOL = 0.5;
  const RECORDED_NEXT_EXTRA_TOL = 0.05;
  const KNOWN_LEN_EXTRA_TOL = 0.35;

  const fromStr = String(fromDepthRaw || '').trim();
  const toStr = String(toDepthRaw || '').trim();
  const fromNum = fromStr === '' ? NaN : Number.parseFloat(fromStr);
  const toNum = toStr === '' ? NaN : Number.parseFloat(toStr);

  if (!String(pileNo || '').trim() && !Number.isFinite(toNum) && (!Number.isFinite(fromNum) || fromNum <= 0)) {
    return [];
  }

  const fromVal = Number.isFinite(fromNum) ? Math.max(0, fromNum) : 0;
  const normPileKey = normalizePileId(pileNo).replace(/^S2-/, '');
  const knownList = normPileKey ? pileKnownSections[normPileKey] || [] : [];
  const knownBySec = new Map<string, KnownSectionRecord>();
  for (const k of knownList) {
    const secKey = String(k.sec || '').trim().toUpperCase().replace(/^H/, 'S');
    if (secKey === 'S1' || secKey === 'S2' || secKey === 'S3' || secKey === 'S4') {
      knownBySec.set(secKey, k);
    }
  }

  const rowSlotBySec = new Map<string, DrivenSectionEntry>();
  if (Array.isArray(currentRowSlots)) {
    for (const s of currentRowSlots) {
      const secKey = String(s.sectionNo || '').trim().toUpperCase().replace(/^H/, 'S');
      if (secKey === 'S1' || secKey === 'S2' || secKey === 'S3' || secKey === 'S4') {
        rowSlotBySec.set(secKey, { ...s, serialNo: normalizeSerial(s.serialNo) });
      }
    }
  }

  const lens: number[] = [];
  const hasKnownLen: boolean[] = [];
  const cum: number[] = [];
  let running = 0;
  for (const sec of SECTIONS) {
    const slotRec = rowSlotBySec.get(sec);
    const slotStock = slotRec?.serialNo ? findStockItem(slotRec.serialNo, stockItems) : undefined;
    const slotLen =
      slotStock && typeof slotStock.lenM === 'number' && Number.isFinite(slotStock.lenM) && slotStock.lenM > 0
        ? slotStock.lenM
        : null;
    const knownLen = resolveKnownSectionLengthM(knownBySec.get(sec), stockItems);
    const actualLen = slotLen ?? knownLen;
    const len = actualLen ?? DEFAULT_SECTION_LEN;
    lens.push(len);
    hasKnownLen.push(actualLen !== null);
    running += len;
    cum.push(running);
  }

  let startIdx = 3;
  for (let i = 0; i < 4; i += 1) {
    if (fromVal < cum[i] - STICKUP_TOL) {
      startIdx = i;
      break;
    }
  }

  let endIdx = startIdx;
  if (Number.isFinite(toNum) && toNum > fromVal) {
    for (let i = startIdx; i <= 2; i += 1) {
      const nextSec = SECTIONS[i + 1];
      const nextKnown = knownBySec.has(nextSec) || Boolean(rowSlotBySec.get(nextSec)?.serialNo);
      const tol = nextKnown
        ? RECORDED_NEXT_EXTRA_TOL
        : hasKnownLen[i]
          ? KNOWN_LEN_EXTRA_TOL
          : UNRECORDED_NEXT_EXTRA_TOL;
      const threshold = cum[i] + tol;
      if (toNum > threshold) {
        endIdx = i + 1;
      } else {
        break;
      }
    }
  }

  const out: InferredDrivenSection[] = [];
  for (let i = startIdx; i <= endIdx; i += 1) {
    const sec = SECTIONS[i];
    out.push({
      sectionNo: sec,
      serialNo: rowSlotBySec.get(sec)?.serialNo || normalizeSerial(knownBySec.get(sec)?.serial),
      lenM: lens[i],
    });
  }
  return out;
}

export function evaluateDrivenDepthCoverage(
  pileNo: string,
  fromDepthRaw: string,
  toDepthRaw: string,
  rowSlots: DrivenSectionEntry[],
  pileKnownSections: Record<string, KnownSectionRecord[]>,
  stockItems: HPileStockItem[]
): DrivenDepthCoverage {
  const SECTIONS = ['S1', 'S2', 'S3', 'S4'] as const;
  const toStr = String(toDepthRaw || '').trim();
  const toNum = toStr === '' ? NaN : Number.parseFloat(toStr);
  if (!Number.isFinite(toNum) || toNum <= 0) {
    return {
      missingSections: [],
      knownTotalLenM: null,
      toDepthM: null,
      coveredEndM: null,
      exceedsKnownLen: false,
    };
  }

  const suggested = inferDrivenSectionsForDepth(
    pileNo,
    fromDepthRaw,
    toDepthRaw,
    pileKnownSections,
    stockItems,
    rowSlots
  );
  const presentSecs = new Set(
    rowSlots
      .map((s) => String(s.sectionNo || '').trim().toUpperCase().replace(/^H/, 'S'))
      .filter((s) => s === 'S1' || s === 'S2' || s === 'S3' || s === 'S4')
  );
  const missingSections = suggested
    .map((inf) => inf.sectionNo)
    .filter((sec) => !presentSecs.has(sec));

  const normPileKey = normalizePileId(pileNo).replace(/^S2-/, '');
  const knownList = normPileKey ? pileKnownSections[normPileKey] || [] : [];
  const knownBySec = new Map<string, KnownSectionRecord>();
  for (const k of knownList) {
    const secKey = String(k.sec || '').trim().toUpperCase().replace(/^H/, 'S');
    if (secKey === 'S1' || secKey === 'S2' || secKey === 'S3' || secKey === 'S4') {
      knownBySec.set(secKey, k);
    }
  }
  const slotBySec = new Map<string, DrivenSectionEntry>();
  for (const s of rowSlots) {
    const secKey = String(s.sectionNo || '').trim().toUpperCase().replace(/^H/, 'S');
    if (secKey === 'S1' || secKey === 'S2' || secKey === 'S3' || secKey === 'S4') {
      slotBySec.set(secKey, { ...s, serialNo: normalizeSerial(s.serialNo) });
    }
  }

  let maxFilledIdx = -1;
  for (let i = 0; i < SECTIONS.length; i += 1) {
    if (slotBySec.has(SECTIONS[i])) maxFilledIdx = i;
  }

  if (maxFilledIdx < 0) {
    return {
      missingSections: [],
      knownTotalLenM: null,
      toDepthM: toNum,
      coveredEndM: null,
      exceedsKnownLen: false,
    };
  }

  let cumLen = 0;
  let allUpToFilledKnown = true;
  let rowKnownSum = 0;
  let rowKnownCount = 0;
  for (let i = 0; i <= maxFilledIdx; i += 1) {
    const sec = SECTIONS[i];
    const slotRec = slotBySec.get(sec);
    const slotStock = slotRec?.serialNo ? findStockItem(slotRec.serialNo, stockItems) : undefined;
    const slotLen =
      slotStock && typeof slotStock.lenM === 'number' && Number.isFinite(slotStock.lenM) && slotStock.lenM > 0
        ? slotStock.lenM
        : null;
    const knownLen = resolveKnownSectionLengthM(knownBySec.get(sec), stockItems);
    const actualLen = slotLen ?? knownLen;
    if (slotRec && actualLen !== null) {
      rowKnownSum += actualLen;
      rowKnownCount += 1;
    }
    if (actualLen === null) {
      allUpToFilledKnown = false;
      cumLen += 12.0;
    } else {
      cumLen += actualLen;
    }
  }

  const exceedsKnownLen =
    allUpToFilledKnown && toNum > cumLen + 0.35 && missingSections.length > 0;

  return {
    missingSections,
    knownTotalLenM: rowKnownCount > 0 ? rowKnownSum : null,
    toDepthM: toNum,
    coveredEndM: allUpToFilledKnown ? cumLen : null,
    exceedsKnownLen,
  };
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

export function isSampleStockItem(it?: HPileStockItem | null): boolean {
  if (!it) return false;
  if (it.isSample) return true;
  const rem = String(it.remark || '').toLowerCase();
  return rem.includes('selected for testing') || rem.includes('sample');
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
        cachedStockItems = json.items.map((it) => {
          const remStr = String(it.remark || '').trim();
          const lenVal = typeof it.lenM === 'number' && Number.isFinite(it.lenM) ? it.lenM : null;
          const isSamp =
            Boolean(it.isSample) ||
            remStr.toLowerCase().includes('selected for testing') ||
            remStr.toLowerCase().includes('sample');
          return {
            serial: normalizeSerial(it.serial),
            heat: String(it.heat || '').trim(),
            lenM: lenVal,
            remark: remStr,
            pileNo: it.pileNo ? normalizePileId(it.pileNo).replace(/^S2-/, '') : '',
            shoe: String(it.shoe || '').trim(),
            bitumenDate: String(it.bitumenDate || '').trim(),
            shoeWeldDate: String(it.shoeWeldDate || '').trim(),
            isSample: isSamp,
            sampleCutM: isSamp ? (typeof it.sampleCutM === 'number' ? it.sampleCutM : 2) : 0,
            origLenM:
              typeof it.origLenM === 'number' && Number.isFinite(it.origLenM)
                ? it.origLenM
                : isSamp && lenVal !== null
                  ? Number((lenVal + 2).toFixed(2))
                  : lenVal,
          };
        });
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
  const curPile = parsePileSectionRef(currentPileRaw).pileNo;
  if (!serial) return [];
  const all = usageMap.get(serial) || [];
  const uniqueOther = new Map<string, SerialUsageRecord>();
  for (const rec of all) {
    const recPile = parsePileSectionRef(rec.pileNo).pileNo;
    if (!recPile) continue;
    if (curPile && recPile === curPile) continue;
    if (!uniqueOther.has(recPile)) uniqueOther.set(recPile, rec);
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

export type PileShoeCategory = 'refusal' | 'n200' | 'driven_only' | 'unknown';
export type ExpectedShoeMode = 'required' | 'forbidden' | 'unknown';

export interface PileShoeComplianceResult {
  severity: 'ok' | 'warning' | 'error' | 'info' | 'none';
  message: string;
  expectedShoe: ExpectedShoeMode;
  pileCategory: PileShoeCategory;
}

export interface DraftShoeComplianceIssue {
  id: string;
  source: 'driven' | 'splicing';
  pileNo: string;
  positionLabel: string;
  serialNo: string;
  severity: 'error' | 'warning';
  message: string;
}

export function getPileShoeCategory(pileNoRaw: string): PileShoeCategory {
  const pid = normalizePileId(pileNoRaw).replace(/^S2-/, '');
  if (!pid) return 'unknown';
  if (REFUSAL_SET.has(pid)) return 'refusal';
  if (PILOT_SET.has(pid)) return 'n200';
  if (DRIVEN_SET.has(pid)) return 'driven_only';
  return 'unknown';
}

export function resolveExpectedShoeMode(pileNoRaw: string, sectionNo?: string): ExpectedShoeMode {
  const cat = getPileShoeCategory(pileNoRaw);
  const sec = String(sectionNo || '').trim().toUpperCase();
  if (cat === 'refusal') {
    if (sec === 'S1') return 'required';
    if (sec === 'S2' || sec === 'S3' || sec === 'S4') return 'forbidden';
    return 'unknown';
  }
  if (cat === 'n200' || cat === 'driven_only') {
    return 'forbidden';
  }
  return 'unknown';
}

export function checkPileShoeCompliance(
  pileNoRaw: string,
  sectionNo: string | undefined,
  serialRaw: string | undefined,
  qcMap?: Map<string, QcStatusRecord>,
  customPositionLabel?: string
): PileShoeComplianceResult {
  const serial = normalizeSerial(serialRaw);
  const cat = getPileShoeCategory(pileNoRaw);
  const sec = String(sectionNo || '').trim().toUpperCase();
  const expectedShoe = resolveExpectedShoeMode(pileNoRaw, sec);

  if (!serial || cat === 'unknown') {
    return { severity: 'none', message: '', expectedShoe, pileCategory: cat };
  }

  if (cat === 'refusal' && !sec) {
    return {
      severity: 'info',
      message: 'Refusal 樁請點選節數 S1 至 S4 以便驗收樁咀',
      expectedShoe,
      pileCategory: cat,
    };
  }

  const qcRec = qcMap?.get(serial);
  const hasShoe = Boolean(qcRec && qcRec.shoeSources.length > 0);
  const hasBitumen = Boolean(qcRec && qcRec.bitumenSources.length > 0);

  if (expectedShoe === 'required') {
    if (hasShoe && hasBitumen) {
      return {
        severity: 'error',
        message: '違規：此編號同時錄有樁咀與黑油斜口，請先於 QC 卡片核對',
        expectedShoe,
        pileCategory: cat,
      };
    }
    if (hasShoe) {
      return {
        severity: 'ok',
        message: `已驗有樁咀 ✓ · ${qcRec!.shoeSources[0]}`,
        expectedShoe,
        pileCategory: cat,
      };
    }
    if (hasBitumen) {
      return {
        severity: 'error',
        message: `違規：Refusal 底節 S1 必用有樁咀工字，此支屬黑油斜口料 · ${qcRec!.bitumenSources[0]}`,
        expectedShoe,
        pileCategory: cat,
      };
    }
    return {
      severity: 'warning',
      message: '未見收樁咀紀錄：Refusal 底節 S1 必用有樁咀工字，請確認已裝並於收樁咀補登',
      expectedShoe,
      pileCategory: cat,
    };
  }

  if (expectedShoe === 'forbidden') {
    const posLabel =
      customPositionLabel ||
      (cat === 'refusal' ? `Refusal 上節 ${sec}` : cat === 'n200' ? 'N-200 樁' : '無預鑽純打樁');
    if (hasShoe) {
      return {
        severity: 'error',
        message: `違規：${posLabel}必用無樁咀工字，此支已有樁咀紀錄 · ${qcRec!.shoeSources[0]}`,
        expectedShoe,
        pileCategory: cat,
      };
    }
    return { severity: 'ok', message: '', expectedShoe, pileCategory: cat };
  }

  return { severity: 'none', message: '', expectedShoe, pileCategory: cat };
}

export function listDraftShoeComplianceIssues(
  currentDraft: DailyReportState,
  qcMap?: Map<string, QcStatusRecord>
): DraftShoeComplianceIssue[] {
  const issues: DraftShoeComplianceIssue[] = [];

  for (const row of currentDraft.drivenRows || []) {
    const pileNo = normalizePileId(row.pileNo || '').replace(/^S2-/, '');
    if (!pileNo) continue;
    for (const ds of getRowDrivenSections(row)) {
      const serialNo = normalizeSerial(ds.serialNo);
      if (!serialNo) continue;
      const res = checkPileShoeCompliance(pileNo, ds.sectionNo, serialNo, qcMap);
      if (res.severity === 'error' || res.severity === 'warning') {
        issues.push({
          id: `drv-${row.id}-${ds.id}`,
          source: 'driven',
          pileNo,
          positionLabel: ds.sectionNo || '未選節數',
          serialNo,
          severity: res.severity,
          message: res.message,
        });
      }
    }
  }

  for (const sp of currentDraft.splicingNdtRows || []) {
    const pileNo = normalizePileId(sp.pileNo || '').replace(/^S2-/, '');
    const serialNo = normalizeSerial(sp.serialNo);
    if (!pileNo || !serialNo) continue;
    const mappedSec = sp.joint === 'J1' ? 'S2' : sp.joint === 'J2' ? 'S3' : 'S4';
    const posLabel = `駁樁 ${sp.joint} 上節`;
    const res = checkPileShoeCompliance(pileNo, mappedSec, serialNo, qcMap, posLabel);
    if (res.severity === 'error' || res.severity === 'warning') {
      issues.push({
        id: `sp-${sp.id}`,
        source: 'splicing',
        pileNo,
        positionLabel: posLabel,
        serialNo,
        severity: res.severity,
        message: res.message,
      });
    }
  }

  return issues;
}

export function filterSerialCandidatesForPile(
  rawQuery: string,
  stockItems: HPileStockItem[],
  qcMap?: Map<string, QcStatusRecord>,
  expectedShoe: ExpectedShoeMode = 'unknown',
  limit = 12
): HPileStockItem[] {
  const q = normalizeSerial(rawQuery);
  const scored: Array<{ item: HPileStockItem; matchRank: number; qcRank: number; serial: string }> = [];

  for (const it of stockItems || []) {
    const s = normalizeSerial(it.serial);
    let matchRank = 0;
    if (q) {
      if (s.startsWith(q)) matchRank = 0;
      else if (s.includes(q) || it.heat.toUpperCase().includes(q) || it.pileNo.toUpperCase().includes(q)) matchRank = 1;
      else continue;
    }

    const qc = qcMap?.get(s);
    const hasShoe = Boolean(qc && qc.shoeSources.length > 0);
    const hasBitumen = Boolean(qc && qc.bitumenSources.length > 0);
    let qcRank = 1;
    if (expectedShoe === 'required') {
      qcRank = hasShoe && !hasBitumen ? 0 : hasBitumen ? 2 : 1;
    } else if (expectedShoe === 'forbidden') {
      qcRank = hasShoe ? 2 : 0;
    }

    scored.push({ item: it, matchRank, qcRank, serial: s });
  }

  scored.sort((a, b) => {
    if (!q && a.qcRank !== b.qcRank) return a.qcRank - b.qcRank;
    if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank;
    if (a.qcRank !== b.qcRank) return a.qcRank - b.qcRank;
    return a.serial.localeCompare(b.serial);
  });

  return scored.slice(0, limit).map((x) => x.item);
}

export function parseBatchSerialList(raw: string): string[] {
  const tokens = String(raw || '')
    .replace(/[•·]/g, ' ')
    .split(/[\s,，、;；\r\n\t]+/)
    .map((t) => t.replace(/^[-*]+/, '').trim().toUpperCase())
    .filter((t) => /^[A-Z][A-Z0-9-]{2,15}$/.test(t));
  return Array.from(new Set(tokens));
}

export interface SerialPileMatch {
  pileNo: string;
  section: string;
  source: string;
}

function normalizeSectionToken(raw: string | undefined): string {
  const s = String(raw || '').trim().toUpperCase().replace(/^H([1-4])$/, 'S$1');
  return /^S[1-4]$/.test(s) ? s : '';
}

export function parsePileSectionRef(raw: string | undefined): { pileNo: string; section: string } {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^[*#]+/, '')
    .replace(/^S2-/, '');
  if (!cleaned) return { pileNo: '', section: '' };
  const m = /^([A-Z0-9-]+?)(?:\s+([SH][1-4]))?$/i.exec(cleaned);
  if (m) {
    const pileNo = normalizePileId(m[1]).replace(/^S2-/, '');
    const section = normalizeSectionToken(m[2]);
    return { pileNo, section };
  }
  return { pileNo: normalizePileId(cleaned).replace(/^S2-/, ''), section: '' };
}

export function buildSerialToPileMap(
  pileKnownSections: Record<string, KnownSectionRecord[]>,
  stockItems: HPileStockItem[],
  serialUsageMap?: Map<string, SerialUsageRecord[]>
): Map<string, SerialPileMatch> {
  const map = new Map<string, SerialPileMatch>();

  const upsert = (serialRaw: string | undefined, pileRaw: string | undefined, secRaw: string | undefined, source: string) => {
    const ser = normalizeSerial(serialRaw);
    if (!ser) return;
    const parsed = parsePileSectionRef(pileRaw);
    if (!parsed.pileNo) return;
    const section = normalizeSectionToken(secRaw) || parsed.section;
    const prev = map.get(ser);
    if (!prev || (!prev.section && section)) {
      map.set(ser, {
        pileNo: prev ? prev.pileNo : parsed.pileNo,
        section: section || prev?.section || '',
        source: prev && !prev.section && section ? source : prev?.source || source,
      });
    }
  };

  // Pass 1: pileKnownSections (Summary + history + today's splicing)
  for (const [pileNo, list] of Object.entries(pileKnownSections || {})) {
    for (const rec of list || []) {
      if (rec?.serial) {
        upsert(rec.serial, pileNo, rec.sec, rec.source || 'Summary');
      }
    }
  }

  // Pass 2: serialUsageMap (also catches today's drivenRows draft)
  if (serialUsageMap) {
    for (const [ser, recs] of serialUsageMap.entries()) {
      for (const rec of recs || []) {
        upsert(ser, rec.pileNo, rec.section, rec.source || 'Daily');
      }
    }
  }

  // Pass 3: stockItems fallback
  for (const it of stockItems || []) {
    if (it?.pileNo) {
      upsert(it.serial, it.pileNo, '', 'Summary');
    }
  }

  return map;
}

export type CutCutoffStatus = 'ok' | 'below_cutoff' | 'already_below_cutoff' | 'no_top' | 'no_cutoff';

export interface CutPileCutoffCheck {
  rowId: string;
  pileNo: string;
  cutOff: number | null;
  preCutTop: number | null;
  postCutTop: number | null;
  levelSource: 'Final Set' | 'Pre-Set' | '推算' | '實測' | '';
  curCutLenM: number | null;
  otherDailyCutM: number;
  maxSafeCutM: number | null;
  marginM: number | null;
  shortfallM: number;
  alreadyBelowBeforeCut: boolean;
  alreadyInSummary: boolean;
  status: CutCutoffStatus;
}

export function parseEffectiveCutLenM(row: CutHPileEntry): number | null {
  const c = Number.parseFloat(String(row.cutLenM ?? ''));
  if (Number.isFinite(c) && c > 0) return c;
  const o = Number.parseFloat(String(row.origLenM ?? ''));
  const r = Number.parseFloat(String(row.remainLenM ?? ''));
  if (Number.isFinite(o) && Number.isFinite(r) && o > r && r >= 0) {
    return Number((o - r).toFixed(2));
  }
  return null;
}

export function evaluateCutPileTopCutoff(
  row: CutHPileEntry,
  elevationMap: Record<string, PileElevationMeta>,
  stockItems: HPileStockItem[],
  history: HistoryRecord[],
  currentDraft: DailyReportState,
  pileKnownSections?: Record<string, KnownSectionRecord[]>
): CutPileCutoffCheck | null {
  if (row.sourceType !== 'pile' && !row.sourcePileNo?.trim()) return null;
  const pid = normalizePileId(row.sourcePileNo || '').replace(/^S2-/, '');
  if (!pid) return null;
  const meta = elevationMap[pid];
  if (!meta) return null;

  const cutOff = meta.cutOff;
  if (cutOff === null || !Number.isFinite(cutOff)) {
    return {
      rowId: row.id,
      pileNo: pid,
      cutOff: null,
      preCutTop: null,
      postCutTop: null,
      levelSource: '',
      curCutLenM: parseEffectiveCutLenM(row),
      otherDailyCutM: 0,
      maxSafeCutM: null,
      marginM: null,
      shortfallM: 0,
      alreadyBelowBeforeCut: false,
      alreadyInSummary: false,
      status: 'no_cutoff',
    };
  }

  const summaryCutSerialSet = new Set<string>();
  for (const it of stockItems || []) {
    const s = normalizeSerial(it.serial);
    if (s.includes('-')) summaryCutSerialSet.add(s);
  }

  const measuredList = (collectPileTopLevelHistory(currentDraft, history)[pid] || []).filter(
    (it) => it.type !== 'pipe'
  );
  const draftDateStr = normalizeDateString(currentDraft.date, '') || '9999-12-31';
  const latestMeas = measuredList.find((it) => !it.date || it.date <= draftDateStr) || null;
  const measIsSameDayPostCut = Boolean(
    latestMeas && latestMeas.date === draftDateStr && isPostCutMeasurementRemark(latestMeas.remark)
  );

  let measuredGl: number | null = null;
  let measuredGlKey = '';
  let dailyMaxDrivenDepth: number | null = null;
  let otherDailyCutM = 0;
  let otherPostMeasCutM = 0;
  const seenOtherCuts = new Set<string>();
  const selfNormNew = normalizeSerial(row.newSerial);
  const selfCutLen = parseEffectiveCutLenM(row);
  if (selfNormNew && selfCutLen !== null && selfCutLen > 0) {
    const selfDate = String(currentDraft.date || '').trim();
    seenOtherCuts.add(`${selfDate}|${normalizeSerial(row.parentSerial)}|${selfNormNew}|${selfCutLen.toFixed(2)}`);
  }

  const scanReport = (rep: DailyReportState | undefined, srcRank: number, isCurrent: boolean) => {
    if (!rep) return;
    const reportDate = String(rep.date || '').trim();
    const glKey = `${reportDate}|${srcRank}`;

    for (const so of rep.settingOutRows || []) {
      const soPid = normalizePileId(so?.pileNo || '').replace(/^S2-/, '');
      if (soPid !== pid) continue;
      const glNum = parseGlNumeric(so.gl);
      if (glNum !== null && (!measuredGlKey || glKey >= measuredGlKey)) {
        measuredGl = glNum;
        measuredGlKey = glKey;
      }
    }

    for (const dr of rep.drivenRows || []) {
      const drPid = normalizePileId(dr?.pileNo || '').replace(/^S2-/, '');
      if (drPid !== pid) continue;
      const toNum = Number.parseFloat(String(dr.toDepth ?? ''));
      if (Number.isFinite(toNum) && toNum > 0) {
        dailyMaxDrivenDepth = dailyMaxDrivenDepth !== null ? Math.max(dailyMaxDrivenDepth, toNum) : toNum;
      }
    }

    for (const c of rep.cutHPileRows || []) {
      if (isCurrent && c.id === row.id) continue;
      if (c.sourceType !== 'pile' && !c.sourcePileNo?.trim()) continue;
      const cPid = normalizePileId(c.sourcePileNo || '').replace(/^S2-/, '');
      if (cPid !== pid) continue;
      const normNew = normalizeSerial(c.newSerial);
      const cl = parseEffectiveCutLenM(c);
      if (cl === null || cl <= 0) continue;
      const dedupeKey = `${reportDate}|${normalizeSerial(c.parentSerial)}|${normNew}|${cl.toFixed(2)}`;
      if (seenOtherCuts.has(dedupeKey)) continue;
      seenOtherCuts.add(dedupeKey);

      const inSummary = Boolean(normNew && summaryCutSerialSet.has(normNew));
      if (!inSummary) {
        otherDailyCutM += cl;
      }

      if (latestMeas) {
        const cDate = normalizeDateString(reportDate, '');
        const mDate = normalizeDateString(latestMeas.date, '');
        const mIsPost = isPostCutMeasurementRemark(latestMeas.remark);
        if ((cDate && mDate && cDate > mDate) || (cDate === mDate && !mIsPost)) {
          otherPostMeasCutM += cl;
        }
      }
    }
  };

  for (const h of history || []) {
    if (!h?.state) continue;
    if (currentDraft.date && h.date === currentDraft.date) continue;
    scanReport(h.state, 1, false);
  }
  scanReport(currentDraft, 2, true);
  otherDailyCutM = Number(otherDailyCutM.toFixed(2));
  otherPostMeasCutM = Number(otherPostMeasCutM.toFixed(2));

  const effectiveGl = measuredGl !== null && Number.isFinite(measuredGl) ? measuredGl : meta.gl;
  const dhDepth = meta.drivenDepth;
  const latestDepth =
    dhDepth !== null && dailyMaxDrivenDepth !== null
      ? Math.max(dhDepth, dailyMaxDrivenDepth)
      : dailyMaxDrivenDepth !== null
        ? dailyMaxDrivenDepth
        : dhDepth;

  let toeLevel: number | null = null;
  let levelSource: 'Final Set' | 'Pre-Set' | '推算' | '實測' | '' = '';
  if (meta.pileToe !== null && Number.isFinite(meta.pileToe)) {
    toeLevel = meta.pileToe;
    levelSource = 'Final Set';
  } else if (meta.fs?.fl !== null && meta.fs?.fl !== undefined && Number.isFinite(meta.fs.fl)) {
    toeLevel = meta.fs.fl;
    levelSource = 'Final Set';
  } else if (meta.pfs?.fl !== null && meta.pfs?.fl !== undefined && Number.isFinite(meta.pfs.fl)) {
    toeLevel = meta.pfs.fl;
    levelSource = 'Pre-Set';
  } else if (effectiveGl !== null && latestDepth !== null && latestDepth > 0) {
    toeLevel = Number((effectiveGl - latestDepth).toFixed(3));
    levelSource = '推算';
  }

  let baseActLen: number | null = meta.actLen !== null && meta.actLen > 0 ? meta.actLen : null;
  if (baseActLen === null && toeLevel !== null && latestDepth !== null && latestDepth > 0) {
    const secMap = new Map<string, KnownSectionRecord>();
    for (const k of pileKnownSections?.[pid] || []) {
      const sk = String(k.sec || '').trim().toUpperCase().replace(/^H/, 'S');
      if (sk === 'S1' || sk === 'S2' || sk === 'S3' || sk === 'S4') secMap.set(sk, k);
    }
    for (const dr of currentDraft.drivenRows || []) {
      const drPid = normalizePileId(dr?.pileNo || '').replace(/^S2-/, '');
      if (drPid !== pid) continue;
      for (const ds of getRowDrivenSections(dr)) {
        const sk = String(ds.sectionNo || '').trim().toUpperCase().replace(/^H/, 'S');
        if (sk === 'S1' || sk === 'S2' || sk === 'S3' || sk === 'S4') {
          const prev = secMap.get(sk);
          if (!prev || (!prev.serial && ds.serialNo)) {
            secMap.set(sk, { sec: sk, serial: normalizeSerial(ds.serialNo), source: 'Daily', lenM: prev?.lenM ?? null });
          }
        }
      }
    }
    const order = ['S1', 'S2', 'S3', 'S4'] as const;
    let inferredLen = 0;
    let hasContiguous = false;
    let validContiguous = true;
    for (const sk of order) {
      const rec = secMap.get(sk);
      if (!rec) break;
      const len = resolveKnownSectionLengthM(rec, stockItems);
      if (len === null || len <= 0) {
        validContiguous = false;
        break;
      }
      hasContiguous = true;
      inferredLen += len;
    }
    if (hasContiguous && validContiguous && inferredLen >= latestDepth - 0.5) {
      baseActLen = Number(inferredLen.toFixed(2));
      levelSource = '推算';
    }
  }

  let baseTop: number | null = null;
  if (toeLevel !== null && baseActLen !== null && baseActLen > 0) {
    baseTop = Number((toeLevel + baseActLen).toFixed(3));
  } else if (meta.pileTop !== null && Number.isFinite(meta.pileTop)) {
    baseTop = meta.pileTop;
    levelSource = levelSource || 'Final Set';
  } else if (meta.fs?.top !== null && meta.fs?.top !== undefined && Number.isFinite(meta.fs.top)) {
    baseTop = meta.fs.top;
    levelSource = 'Final Set';
  } else if (meta.pfs?.top !== null && meta.pfs?.top !== undefined && Number.isFinite(meta.pfs.top)) {
    baseTop = meta.pfs.top;
    levelSource = 'Pre-Set';
  }

  const curCutLenM = parseEffectiveCutLenM(row);
  if (latestMeas) {
    baseTop = latestMeas.topLevel;
    levelSource = '實測';
  }
  if (baseTop === null) {
    return {
      rowId: row.id,
      pileNo: pid,
      cutOff,
      preCutTop: null,
      postCutTop: null,
      levelSource: '',
      curCutLenM,
      otherDailyCutM: latestMeas ? otherPostMeasCutM : otherDailyCutM,
      maxSafeCutM: null,
      marginM: null,
      shortfallM: 0,
      alreadyBelowBeforeCut: false,
      alreadyInSummary: false,
      status: 'no_top',
    };
  }

  const normNew = normalizeSerial(row.newSerial);
  const alreadyInSummary = latestMeas ? false : Boolean(normNew && summaryCutSerialSet.has(normNew));
  const effOtherCutM = latestMeas ? otherPostMeasCutM : otherDailyCutM;
  let preCutTop: number;
  let postCutTop: number;
  if (measIsSameDayPostCut && curCutLenM !== null) {
    postCutTop = Number((baseTop - effOtherCutM).toFixed(3));
    preCutTop = Number((postCutTop + curCutLenM).toFixed(3));
  } else if (alreadyInSummary && curCutLenM !== null) {
    postCutTop = Number((baseTop - effOtherCutM).toFixed(3));
    preCutTop = Number((postCutTop + curCutLenM).toFixed(3));
  } else {
    preCutTop = Number((baseTop - effOtherCutM).toFixed(3));
    postCutTop = curCutLenM !== null ? Number((preCutTop - curCutLenM).toFixed(3)) : preCutTop;
  }

  const TOL = 0.0005;
  const alreadyBelowBeforeCut = preCutTop < cutOff - TOL;
  const maxSafeCutM = alreadyBelowBeforeCut
    ? 0
    : Math.floor(Math.max(0, preCutTop - cutOff) * 100 + 1e-6) / 100;
  const marginM = Number((postCutTop - cutOff).toFixed(3));
  const isBelowAfterCut = postCutTop < cutOff - TOL;
  const shortfallM = isBelowAfterCut ? Number((cutOff - postCutTop).toFixed(2)) : 0;

  let status: CutCutoffStatus = 'ok';
  if (curCutLenM !== null && isBelowAfterCut) {
    status = 'below_cutoff';
  } else if (curCutLenM === null && alreadyBelowBeforeCut) {
    status = 'already_below_cutoff';
  }

  return {
    rowId: row.id,
    pileNo: pid,
    cutOff,
    preCutTop,
    postCutTop,
    levelSource,
    curCutLenM,
    otherDailyCutM,
    maxSafeCutM,
    marginM,
    shortfallM,
    alreadyBelowBeforeCut,
    alreadyInSummary,
    status,
  };
}

export function listDraftCutCutoffIssues(
  currentDraft: DailyReportState,
  elevationMap: Record<string, PileElevationMeta>,
  stockItems: HPileStockItem[],
  history: HistoryRecord[],
  pileKnownSections?: Record<string, KnownSectionRecord[]>
): CutPileCutoffCheck[] {
  const out: CutPileCutoffCheck[] = [];
  for (const row of currentDraft.cutHPileRows || []) {
    const res = evaluateCutPileTopCutoff(row, elevationMap, stockItems, history, currentDraft, pileKnownSections);
    if (res && (res.status === 'below_cutoff' || res.status === 'already_below_cutoff')) {
      out.push(res);
    }
  }
  return out;
}
