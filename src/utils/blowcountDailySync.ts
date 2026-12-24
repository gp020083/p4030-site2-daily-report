import type {
  DailyReportState,
  DrivenSectionEntry,
  HPileStockItem,
  HistoryRecord,
  PileEntryRow,
  PileStatus,
} from '../types';
import type {
  BcDailySyncSession,
  BcMaterialInfo,
  BcPileDailyEntry,
  BcPileReference,
  BcPileSectionRef,
  PileRecord,
} from '../types/blowcount';
import type { PileRecordsLinksPayload } from './docsManifest';
import {
  getRowDrivenSections,
  inferDrivenSectionsForDepth,
  isSampleStockItem,
  normalizeSerial,
  type KnownSectionRecord,
  type PileElevationMeta,
  type QcStatusRecord,
  type SerialUsageRecord,
} from './hpileStock';
import { normalizePileId } from './pileValidator';
import { parseGlNumeric } from './settingOutParser';
import { getEffectiveDepthNum, inferBlockFromPileNo, normalizePileSizeLabel } from './blowcountStorage';

const MACHINE_SHORT_RE = /^([A-Z]{1,4}\d{1,3}[A-Z]?)/;

export function toDailyMachineCode(plant: string): string {
  const clean = String(plant || '').trim().toUpperCase();
  if (!clean) return 'PR06';
  if (clean.startsWith('PR06')) return 'PR06';
  if (clean.startsWith('EX05')) return 'EX05';
  if (clean.startsWith('DH01')) return 'DH01';
  if (clean.startsWith('DH02')) return 'DH02';
  const head = clean.split(/[/+\s-]/)[0]?.trim() || clean;
  const m = MACHINE_SHORT_RE.exec(head);
  return m ? m[1] : head.slice(0, 12);
}

export function toBlowcountPlantName(shortCode: string, machines: string[]): string {
  const code = String(shortCode || '').trim().toUpperCase();
  if (!code) return machines[0] || 'PR06 / HH-05A';
  const exact = machines.find((m) => m.toUpperCase() === code);
  if (exact) return exact;
  const prefix = machines.find((m) => toDailyMachineCode(m) === code);
  return prefix || code;
}

function fmtDepthStr(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function statusRank(st: PileStatus): number {
  if (st === 'final_set') return 4;
  if (st === 'completed') return 4;
  if (st === 'pre_final_set') return 3;
  if (st === 'backfilled') return 3;
  return 1;
}

export function buildBlowcountMaterialMap(
  stockItems: HPileStockItem[],
  history: HistoryRecord[],
  currentDraft: DailyReportState,
  qcMap?: Map<string, QcStatusRecord>,
  serialUsageMap?: Map<string, SerialUsageRecord[]>
): Record<string, BcMaterialInfo> {
  const map: Record<string, BcMaterialInfo> = {};

  for (const it of stockItems || []) {
    const ser = normalizeSerial(it.serial);
    if (!ser) continue;
    const qc = qcMap?.get(ser);
    const usages = serialUsageMap?.get(ser) || [];
    const usedPile = it.pileNo || usages[0]?.pileNo || '';
    const isSamp = isSampleStockItem(it);
    const isOff = ser.includes('-') || String(it.remark || '').toLowerCase().includes('cut');
    map[ser] = {
      serial: ser,
      lenM: it.lenM !== null && Number.isFinite(it.lenM) ? it.lenM : null,
      origLenM: it.origLenM ?? it.lenM ?? null,
      isSample: isSamp,
      isOffcut: isOff,
      isCutParent: false,
      heat: it.heat || '',
      usedPile,
      hasShoe: Boolean((qc && qc.shoeSources.length > 0) || it.shoe.toUpperCase() === 'Y' || it.shoeWeldDate),
      hasBitumen: Boolean((qc && qc.bitumenSources.length > 0) || it.bitumenDate),
      note: isSamp ? 'Sample -2m' : it.remark || '',
    };
  }

  // Merge Daily cut records (history excluding same date as draft + currentDraft)
  const sortedHist = [...(history || [])]
    .filter((h) => h?.state && (!currentDraft.date || h.date !== currentDraft.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const applyCuts = (rep: DailyReportState | undefined) => {
    if (!rep) return;
    const dt = String(rep.date || '').trim();
    for (const c of rep.cutHPileRows || []) {
      const parentSer = normalizeSerial(c.parentSerial);
      const newSer = normalizeSerial(c.newSerial);
      const cutLen = Number.parseFloat(String(c.cutLenM ?? ''));
      const remainLen = Number.parseFloat(String(c.remainLenM ?? ''));
      const origLen = Number.parseFloat(String(c.origLenM ?? ''));

      if (newSer && Number.isFinite(cutLen) && cutLen > 0) {
        const prev = map[newSer];
        const parentInfo = parentSer ? map[parentSer] : undefined;
        map[newSer] = {
          serial: newSer,
          lenM: Number(cutLen.toFixed(2)),
          origLenM: Number.isFinite(origLen) ? origLen : prev?.origLenM ?? null,
          isSample: prev?.isSample || false,
          isOffcut: true,
          isCutParent: false,
          heat: prev?.heat || parentInfo?.heat || '',
          usedPile: prev?.usedPile || (c.targetPileNo ? normalizePileId(c.targetPileNo).replace(/^S2-/, '') : ''),
          hasShoe: prev?.hasShoe || false,
          hasBitumen: prev?.hasBitumen || false,
          note: `斬工字餘料 · 原支 ${parentSer || '-'} ${dt}`.trim(),
        };
      }

      if (parentSer && Number.isFinite(remainLen) && remainLen > 0) {
        const prev = map[parentSer];
        map[parentSer] = {
          serial: parentSer,
          lenM: Number(remainLen.toFixed(2)),
          origLenM: Number.isFinite(origLen) ? origLen : prev?.origLenM ?? prev?.lenM ?? null,
          isSample: prev?.isSample || false,
          isOffcut: prev?.isOffcut || false,
          isCutParent: true,
          heat: prev?.heat || '',
          usedPile: prev?.usedPile || (c.sourcePileNo ? normalizePileId(c.sourcePileNo).replace(/^S2-/, '') : ''),
          hasShoe: prev?.hasShoe || false,
          hasBitumen: prev?.hasBitumen || false,
          note: `已斬淨長 · ${dt}`.trim(),
        };
      }
    }
  };

  for (const h of sortedHist) applyCuts(h.state);
  applyCuts(currentDraft);

  return map;
}

export function buildBlowcountReferenceMap(
  pileElevationMap: Record<string, PileElevationMeta>,
  pileKnownSections: Record<string, KnownSectionRecord[]>,
  materialMap: Record<string, BcMaterialInfo>,
  history: HistoryRecord[],
  currentDraft: DailyReportState,
  pileRecordsLinks?: PileRecordsLinksPayload | null
): Record<string, BcPileReference> {
  const glByPile = new Map<string, { gl: number; key: string }>();
  const dailyEntriesByPile = new Map<string, BcPileDailyEntry[]>();
  const dailyCommByPile = new Map<string, string>();

  const scanReport = (rep: DailyReportState | undefined, source: '今日草稿' | '歷史日報', rank: number) => {
    if (!rep) return;
    const dt = String(rep.date || '').trim();
    const glKey = `${dt}|${rank}`;
    for (const so of rep.settingOutRows || []) {
      const pid = normalizePileId(so?.pileNo || '').replace(/^S2-/, '');
      if (!pid) continue;
      const g = parseGlNumeric(so.gl);
      if (g !== null) {
        const prev = glByPile.get(pid);
        if (!prev || glKey >= prev.key) glByPile.set(pid, { gl: g, key: glKey });
      }
    }
    for (const dr of rep.drivenRows || []) {
      const pid = normalizePileId(dr?.pileNo || '').replace(/^S2-/, '');
      if (!pid) continue;
      if (dt) {
        const prevComm = dailyCommByPile.get(pid);
        if (!prevComm || dt < prevComm) dailyCommByPile.set(pid, dt);
      }
      const list = dailyEntriesByPile.get(pid) || [];
      list.push({
        date: dt,
        machine: String(dr.machine || '').trim(),
        fromDepth: String(dr.fromDepth ?? '').trim(),
        toDepth: String(dr.toDepth ?? '').trim(),
        status: String(dr.status || 'progress'),
        source,
      });
      dailyEntriesByPile.set(pid, list);
    }
  };

  for (const h of [...(history || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!h?.state) continue;
    if (currentDraft.date && h.date === currentDraft.date) continue;
    scanReport(h.state, '歷史日報', 1);
  }
  scanReport(currentDraft, '今日草稿', 2);

  const allIds = new Set<string>([
    ...Object.keys(pileElevationMap || {}),
    ...Object.keys(pileKnownSections || {}),
    ...Array.from(dailyEntriesByPile.keys()),
  ]);

  const out: Record<string, BcPileReference> = {};

  for (const pid of allIds) {
    const meta = pileElevationMap?.[pid];
    const block = inferBlockFromPileNo(pid);
    const glRec = glByPile.get(pid);
    const groundLevel = glRec ? glRec.gl : meta?.gl ?? null;
    const glSource: 'Daily' | 'Summary' | '' = glRec
      ? 'Daily'
      : meta?.gl !== null && meta?.gl !== undefined
        ? 'Summary'
        : '';

    const secMap = new Map<number, BcPileSectionRef>();
    for (const ks of pileKnownSections?.[pid] || []) {
      const m = /^[SH]([1-6])$/.exec(String(ks.sec || '').trim().toUpperCase());
      if (!m) continue;
      const idx = Number(m[1]);
      const ser = normalizeSerial(ks.serial);
      const matLen = ser ? materialMap[ser]?.lenM : null;
      const resolvedLen = matLen != null && Number.isFinite(matLen) ? matLen : ks.lenM ?? null;
      secMap.set(idx, {
        idx,
        serial: ser,
        lenM: resolvedLen,
        source: ks.source || 'Summary',
        date: ks.date,
      });
    }
    // Also check today's drivenRows sections so live edits appear immediately in Blow Count
    for (const dr of currentDraft.drivenRows || []) {
      const dpid = normalizePileId(dr?.pileNo || '').replace(/^S2-/, '');
      if (dpid !== pid) continue;
      for (const ds of getRowDrivenSections(dr)) {
        const m = /^S([1-6])$/.exec(String(ds.sectionNo || '').trim().toUpperCase());
        if (!m) continue;
        const idx = Number(m[1]);
        const ser = normalizeSerial(ds.serialNo);
        const prev = secMap.get(idx);
        if (!prev || (!prev.serial && ser)) {
          const matLen = ser ? materialMap[ser]?.lenM : null;
          secMap.set(idx, {
            idx,
            serial: ser,
            lenM: matLen ?? prev?.lenM ?? null,
            source: '今日草稿',
            date: currentDraft.date,
          });
        }
      }
    }

    const bcLinksRaw = pileRecordsLinks?.piles?.[pid]?.bc || [];
    const archivedPdfLinks = bcLinksRaw.map((item) => ({
      name: item.name,
      label: item.label || item.name,
      url: item.url,
    }));

    const summaryDates = (meta?.sections || [])
      .map((s) => String(s.date || '').trim())
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const dailyComm = dailyCommByPile.get(pid) || '';
    const commencementDate =
      summaryDates[0] && dailyComm
        ? summaryDates[0] < dailyComm
          ? summaryDates[0]
          : dailyComm
        : summaryDates[0] || dailyComm || '';

    const entries = (dailyEntriesByPile.get(pid) || []).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return a.source === '今日草稿' ? -1 : b.source === '今日草稿' ? 1 : 0;
    });

    out[pid] = {
      pileNo: pid,
      block,
      zone: meta?.zone || '',
      status: meta?.status || '',
      pileSize: normalizePileSizeLabel(meta?.size, block),
      cutOffLevel: meta?.cutOff ?? null,
      tfl: meta?.tfl ?? null,
      groundLevel,
      glSource,
      pbCat: meta?.pbCat || '',
      pbDone: Boolean(meta?.pbDone),
      pbTent: meta?.pbTent ?? null,
      pbAct: meta?.pbAct ?? null,
      drivenDepth: meta?.drivenDepth ?? null,
      actLen: meta?.actLen ?? null,
      shoe: meta?.shoe || '',
      commencementDate,
      sections: Array.from(secMap.values()).sort((a, b) => a.idx - b.idx),
      dailyEntries: entries,
      archivedPdfLinks,
    };
  }

  return out;
}

export function extractDailySessionsFromPileRecord(
  record: PileRecord,
  targetDate: string,
  materialMap: Record<string, BcMaterialInfo>,
  pileKnownSections: Record<string, KnownSectionRecord[]>,
  stockItems: HPileStockItem[]
): BcDailySyncSession[] {
  const cleanDate = String(targetDate || '').trim().slice(0, 10);
  const pileNo = normalizePileId(record.pileNo).replace(/^S2-/, '');
  if (!pileNo || !cleanDate) return [];

  const activeRows = Object.entries(record.rows || {})
    .filter(([, r]) => Boolean(r && (r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || r.date)))
    .map(([slotKey, r]) => ({
      slotKey,
      row: r,
      depthNum: getEffectiveDepthNum(r, slotKey),
      date: String(r.date || '').trim().slice(0, 10),
    }))
    .sort((a, b) => a.depthNum - b.depthNum);

  let prevMaxDepth = 0;
  for (const it of activeRows) {
    if (it.date && it.date < cleanDate && it.depthNum > prevMaxDepth) {
      prevMaxDepth = it.depthNum;
    }
  }

  const todayRows = activeRows.filter((it) => it.date === cleanDate);

  // Build combined known sections favoring Blow Count record sections
  const mergedKnown: Record<string, KnownSectionRecord[]> = { ...pileKnownSections };
  const pileSecMap = new Map<string, KnownSectionRecord>();
  for (const ks of pileKnownSections[pileNo] || []) {
    const sk = String(ks.sec || '').trim().toUpperCase().replace(/^H/, 'S');
    if (sk) pileSecMap.set(sk, { ...ks, sec: sk });
  }
  for (const s of record.sections || []) {
    if (s.idx < 1 || s.idx > 4) continue;
    const ser = normalizeSerial(s.serialNo);
    const lenNum = Number.parseFloat(String(s.length ?? ''));
    const matLen = ser ? materialMap[ser]?.lenM : null;
    const finalLen =
      Number.isFinite(lenNum) && lenNum > 0 ? lenNum : matLen != null && Number.isFinite(matLen) ? matLen : null;
    if (!ser && finalLen === null) continue;
    const sk = `S${s.idx}`;
    const prev = pileSecMap.get(sk);
    pileSecMap.set(sk, {
      sec: sk,
      serial: ser || prev?.serial || '',
      source: 'Blow Count',
      date: cleanDate,
      lenM: finalLen ?? prev?.lenM ?? null,
    });
  }
  mergedKnown[pileNo] = Array.from(pileSecMap.values()).sort((a, b) => a.sec.localeCompare(b.sec));

  const setMemoStage = record.setMemo?.stage || '';
  const setMemoDate = String(record.setMemo?.date || '').trim().slice(0, 10);
  const setMatchesDate = Boolean(
    setMemoStage && (setMemoDate === cleanDate || (!setMemoDate && todayRows.length > 0))
  );
  const setStatus: PileStatus =
    setMemoStage === 'Final Set'
      ? 'final_set'
      : setMemoStage === 'Pre-Final Set'
        ? 'pre_final_set'
        : 'progress';

  if (todayRows.length === 0) {
    if (!setMatchesDate) return [];
    const latestDepth = activeRows.length > 0 ? activeRows[activeRows.length - 1].depthNum : 0;
    const latestPlant = activeRows.length > 0 ? activeRows[activeRows.length - 1].row.plant : 'PR06 / HH-05A';
    const shortM = toDailyMachineCode(latestPlant);
    const fromStr = fmtDepthStr(prevMaxDepth);
    const toStr = fmtDepthStr(latestDepth);
    const inferred = inferDrivenSectionsForDepth(pileNo, fromStr, toStr, mergedKnown, stockItems);
    const sections: DrivenSectionEntry[] = inferred.map((inf, idx) => ({
      id: `bc-sec-${pileNo}-${idx}-${inf.sectionNo}`,
      sectionNo: inf.sectionNo,
      serialNo: inf.serialNo,
    }));
    return [
      {
        pileNo,
        date: cleanDate,
        machine: shortM,
        fullPlant: latestPlant,
        fromDepth: fromStr,
        toDepth: toStr,
        totalBlows: 0,
        hasVib: false,
        status: setStatus,
        sections,
      },
    ];
  }

  // Group consecutive rows by short machine code
  interface RawSeg {
    machine: string;
    fullPlant: string;
    minDepth: number;
    maxDepth: number;
    totalBlows: number;
    hasVib: boolean;
  }
  const segs: RawSeg[] = [];
  for (const it of todayRows) {
    const shortM = toDailyMachineCode(it.row.plant);
    const last = segs[segs.length - 1];
    if (!last || last.machine !== shortM) {
      segs.push({
        machine: shortM,
        fullPlant: it.row.plant || shortM,
        minDepth: it.depthNum,
        maxDepth: it.depthNum,
        totalBlows: it.row.blows || 0,
        hasVib: it.row.mode === 'vibratory',
      });
    } else {
      last.maxDepth = Math.max(last.maxDepth, it.depthNum);
      last.totalBlows += it.row.blows || 0;
      if (it.row.mode === 'vibratory') last.hasVib = true;
    }
  }

  const out: BcDailySyncSession[] = [];
  let runningFrom = prevMaxDepth;
  for (let i = 0; i < segs.length; i += 1) {
    const seg = segs[i];
    let fromVal: number;
    if (i === 0) {
      if (prevMaxDepth > 0 && prevMaxDepth < seg.minDepth) {
        fromVal = prevMaxDepth;
      } else if (seg.minDepth <= 0.5) {
        fromVal = 0;
      } else {
        fromVal = Math.max(0, Number((seg.minDepth - 0.5).toFixed(1)));
      }
    } else {
      fromVal = runningFrom;
    }
    const toVal = seg.maxDepth;
    runningFrom = toVal;

    const fromStr = fmtDepthStr(fromVal);
    const toStr = fmtDepthStr(toVal);
    const inferred = inferDrivenSectionsForDepth(pileNo, fromStr, toStr, mergedKnown, stockItems);
    const sections: DrivenSectionEntry[] = inferred.map((inf, idx) => ({
      id: `bc-sec-${pileNo}-${seg.machine}-${idx}-${inf.sectionNo}`,
      sectionNo: inf.sectionNo,
      serialNo: inf.serialNo,
    }));

    const isLast = i === segs.length - 1;
    out.push({
      pileNo,
      date: cleanDate,
      machine: seg.machine,
      fullPlant: seg.fullPlant,
      fromDepth: fromStr,
      toDepth: toStr,
      totalBlows: seg.totalBlows,
      hasVib: seg.hasVib,
      status: isLast && setMatchesDate ? setStatus : 'progress',
      sections,
    });
  }

  return out;
}

export function mergeBlowcountSessionsIntoDrivenRows(
  existingRows: PileEntryRow[],
  sessions: BcDailySyncSession[]
): {
  nextRows: PileEntryRow[];
  addedCount: number;
  updatedCount: number;
  filledSectionsCount: number;
  machinesToRegister: string[];
} {
  const nextRows: PileEntryRow[] = existingRows.map((r) => ({
    ...r,
    drivenSections: r.drivenSections ? r.drivenSections.map((ds) => ({ ...ds })) : undefined,
  }));

  let addedCount = 0;
  let updatedCount = 0;
  let filledSectionsCount = 0;
  const machineSet = new Set<string>();

  for (const s of sessions) {
    const pid = normalizePileId(s.pileNo).replace(/^S2-/, '');
    const mach = String(s.machine || '').trim().toUpperCase();
    if (!pid || !mach) continue;
    machineSet.add(mach);

    const matchIdx = nextRows.findIndex(
      (r) =>
        normalizePileId(r.pileNo).replace(/^S2-/, '') === pid &&
        String(r.machine || '').trim().toUpperCase() === mach
    );

    if (matchIdx >= 0) {
      const cur = nextRows[matchIdx];
      const curFrom = cur.fromDepth.trim();
      const curFromNum = Number.parseFloat(curFrom);
      const newFromNum = Number.parseFloat(s.fromDepth);
      const nextFrom =
        !curFrom
          ? s.fromDepth
          : Number.isFinite(curFromNum) && Number.isFinite(newFromNum) && newFromNum < curFromNum
            ? s.fromDepth
            : curFrom;

      const curTo = cur.toDepth.trim();
      const curToNum = Number.parseFloat(curTo);
      const newToNum = Number.parseFloat(s.toDepth);
      const nextTo =
        !curTo
          ? s.toDepth
          : Number.isFinite(newToNum) && (!Number.isFinite(curToNum) || newToNum >= curToNum)
            ? s.toDepth
            : curTo;

      const nextStatus = statusRank(s.status) > statusRank(cur.status) ? s.status : cur.status;

      // Smart merge drivenSections: preserve manually filled serials, fill blanks & missing sections
      const existingSecs = getRowDrivenSections(cur);
      const bySec = new Map<string, DrivenSectionEntry>();
      for (const ds of existingSecs) {
        const key = String(ds.sectionNo || '').trim().toUpperCase();
        if (key) bySec.set(key, { ...ds });
      }
      for (const inc of s.sections) {
        const key = String(inc.sectionNo || '').trim().toUpperCase();
        if (!key) continue;
        const prev = bySec.get(key);
        if (!prev) {
          bySec.set(key, {
            id: `ds-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            sectionNo: inc.sectionNo,
            serialNo: normalizeSerial(inc.serialNo),
          });
          if (inc.serialNo) filledSectionsCount += 1;
        } else if (!normalizeSerial(prev.serialNo) && normalizeSerial(inc.serialNo)) {
          bySec.set(key, { ...prev, serialNo: normalizeSerial(inc.serialNo) });
          filledSectionsCount += 1;
        }
      }
      const mergedSecs = Array.from(bySec.values()).sort((a, b) => a.sectionNo.localeCompare(b.sectionNo));
      const finalSecs = mergedSecs.length > 0 ? mergedSecs : existingSecs;
      const firstSec = finalSecs[0];

      nextRows[matchIdx] = {
        ...cur,
        machine: mach,
        pileNo: pid,
        fromDepth: nextFrom,
        toDepth: nextTo,
        status: nextStatus,
        drivenSections: finalSecs,
        sectionNo: firstSec?.sectionNo || cur.sectionNo || '',
        serialNo: firstSec?.serialNo || cur.serialNo || '',
      };
      updatedCount += 1;
    } else {
      const cleanSecs: DrivenSectionEntry[] = s.sections.map((inc) => ({
        id: `ds-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        sectionNo: inc.sectionNo,
        serialNo: normalizeSerial(inc.serialNo),
      }));
      filledSectionsCount += cleanSecs.filter((x) => Boolean(x.serialNo)).length;
      const firstSec = cleanSecs[0];
      nextRows.push({
        id: `bc-row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        machine: mach,
        pileNo: pid,
        fromDepth: s.fromDepth,
        toDepth: s.toDepth,
        status: s.status,
        fromAutoFilled: false,
        sectionsAutoFilled: false,
        sectionNo: firstSec?.sectionNo || '',
        serialNo: firstSec?.serialNo || '',
        drivenSections: cleanSecs,
      });
      addedCount += 1;
    }
  }

  return {
    nextRows,
    addedCount,
    updatedCount,
    filledSectionsCount,
    machinesToRegister: Array.from(machineSet),
  };
}
