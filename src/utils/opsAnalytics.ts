import type { ScheduleSubTab } from '../components/ScheduleHub';
import type {
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
} from '../types';
import type { PileRecordsLinksPayload } from './docsManifest';
import { computeReportStats, round1 } from './formatter';
import {
  getPileShoeCategory,
  listDraftCutCutoffIssues,
  listDraftShoeComplianceIssues,
  normalizeSerial,
  parseEffectiveCutLenM,
  parsePileSectionRef,
  type KnownSectionRecord,
  type PileElevationMeta,
  type QcStatusRecord,
  type SerialUsageRecord,
} from './hpileStock';
import { getTodayHkIso } from './parser';
import { collectPileTopLevelHistory, sumPostMeasureCutM } from './pileTopLevelParser';
import { normalizePileId } from './pileValidator';
import { parseGlNumeric } from './settingOutParser';

export interface DailyTrendPoint {
  date: string;
  shortLabel: string;
  drivenM: number;
  preboreM: number;
  pipeM: number;
  totalM: number;
  hasRecord: boolean;
}

export interface ProductionTrend14DaySummary {
  points: DailyTrendPoint[];
  totalDrivenM: number;
  totalPreboreM: number;
  totalPipeM: number;
  grandTotalM: number;
  activeDays: number;
  avgActiveDayM: number;
  avg14DayM: number;
  maxDayM: number;
}

export type AnomalyRuleId =
  | 'below_cutoff'
  | 'missing_shoe'
  | 'duplicate_serial'
  | 'missing_final_set_pdf';

export interface EngineeringAnomalyCard {
  id: AnomalyRuleId;
  title: string;
  count: number;
  severity: 'critical' | 'warning' | 'ok' | 'loading';
  summary: string;
  sampleItems: string[];
  targetLabel: string;
  targetSubTab?: ScheduleSubTab;
  focusId?: string;
}

export interface ComputeEngineeringAnomaliesInput {
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  stockItems: HPileStockItem[];
  pileElevationMap: Record<string, PileElevationMeta>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  serialUsageMap: Map<string, SerialUsageRecord[]>;
  pileRecordsLinks: PileRecordsLinksPayload | null;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function resolveAnchorIsoDate(rawAnchor?: string, draftDate?: string): string {
  const candidate = String(rawAnchor || draftDate || '').trim().slice(0, 10);
  if (ISO_DATE_RE.test(candidate)) return candidate;
  const fallback = String(draftDate || '').trim().slice(0, 10);
  if (ISO_DATE_RE.test(fallback)) return fallback;
  return getTodayHkIso();
}

function shiftIsoDateUtc(anchorIso: string, deltaDays: number): string {
  const m = ISO_DATE_RE.exec(anchorIso);
  if (!m) return anchorIso;
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  const dt = new Date(utcMs);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function formatShortDateLabel(isoDate: string): string {
  const m = ISO_DATE_RE.exec(isoDate);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}`;
}

function hasAnyDraftEntries(draft: DailyReportState | undefined): boolean {
  if (!draft || typeof draft !== 'object') return false;
  const hasPlantCounts =
    Array.isArray(draft.plantCounts) &&
    draft.plantCounts.some(
      (p) => (Number(p?.count) || 0) > 0 || (Array.isArray(p?.codes) && p.codes.length > 0)
    );
  return Boolean(
    (Array.isArray(draft.drivenRows) && draft.drivenRows.length > 0) ||
      (Array.isArray(draft.preboreRows) && draft.preboreRows.length > 0) ||
      (Array.isArray(draft.pipeRows) && draft.pipeRows.length > 0) ||
      (draft.includePredrill && Array.isArray(draft.predrillRows) && draft.predrillRows.length > 0) ||
      (Array.isArray(draft.settingOutRows) && draft.settingOutRows.length > 0) ||
      (Array.isArray(draft.splicingNdtRows) && draft.splicingNdtRows.length > 0) ||
      (Array.isArray(draft.bitumenBevelRows) && draft.bitumenBevelRows.length > 0) ||
      (Array.isArray(draft.pileShoeRows) && draft.pileShoeRows.length > 0) ||
      (Array.isArray(draft.cutHPileRows) && draft.cutHPileRows.length > 0) ||
      (Array.isArray(draft.pileTopLevelRows) && draft.pileTopLevelRows.length > 0) ||
      (Array.isArray(draft.machineNotes) && draft.machineNotes.length > 0) ||
      hasPlantCounts ||
      String(draft.remarks || '').trim() ||
      String(draft.pipeBackfillPiles || '').trim()
  );
}

export function compute14DayProductionTrend(
  history: HistoryRecord[],
  currentDraft: DailyReportState,
  anchorDate?: string
): ProductionTrend14DaySummary {
  const endDate = resolveAnchorIsoDate(anchorDate, currentDraft?.date);
  const draftDate = String(currentDraft?.date || '').trim().slice(0, 10);
  const draftActive = hasAnyDraftEntries(currentDraft);

  const historyByDate = new Map<string, HistoryRecord>();
  for (const h of history || []) {
    const dt = String(h?.date || h?.state?.date || '').trim().slice(0, 10);
    if (!ISO_DATE_RE.test(dt)) continue;
    const prev = historyByDate.get(dt);
    if (!prev || String(h.savedAt || '').localeCompare(String(prev.savedAt || '')) >= 0) {
      historyByDate.set(dt, h);
    }
  }

  const points: DailyTrendPoint[] = [];
  let totalDrivenRaw = 0;
  let totalPreboreRaw = 0;
  let totalPipeRaw = 0;
  let grandTotalRaw = 0;
  let activeDays = 0;
  let maxDayM = 0;

  for (let offset = -13; offset <= 0; offset += 1) {
    const date = shiftIsoDateUtc(endDate, offset);
    const shortLabel = formatShortDateLabel(date);

    let sourceState: DailyReportState | null = null;
    let fallbackSummary: HistoryRecord['summary'] | null = null;

    if (date === draftDate && draftActive) {
      sourceState = currentDraft;
    } else {
      const hist = historyByDate.get(date);
      if (hist) {
        if (hist.state && typeof hist.state === 'object') {
          sourceState = hist.state;
        } else if (hist.summary) {
          fallbackSummary = hist.summary;
        }
      }
    }

    if (!sourceState && !fallbackSummary) {
      points.push({
        date,
        shortLabel,
        drivenM: 0,
        preboreM: 0,
        pipeM: 0,
        totalM: 0,
        hasRecord: false,
      });
      continue;
    }

    let drivenM = 0;
    let preboreM = 0;
    let pipeM = 0;
    let totalM = 0;

    if (sourceState) {
      const stats = computeReportStats(sourceState);
      drivenM = round1(stats.drivenMeters);
      preboreM = round1(stats.preboreMeters);
      pipeM = round1(stats.pipeMeters);
      totalM = round1(stats.totalMeters);
    } else if (fallbackSummary) {
      drivenM = round1(Number(fallbackSummary.drivenM) || 0);
      preboreM = round1(Number(fallbackSummary.preboreM) || 0);
      pipeM = round1(Number(fallbackSummary.pipeM) || 0);
      totalM = round1(Number(fallbackSummary.totalM) || drivenM + preboreM + pipeM);
    }

    points.push({
      date,
      shortLabel,
      drivenM,
      preboreM,
      pipeM,
      totalM,
      hasRecord: true,
    });

    totalDrivenRaw += drivenM;
    totalPreboreRaw += preboreM;
    totalPipeRaw += pipeM;
    grandTotalRaw += totalM;
    activeDays += 1;
    if (totalM > maxDayM) maxDayM = totalM;
  }

  const totalDrivenM = round1(totalDrivenRaw);
  const totalPreboreM = round1(totalPreboreRaw);
  const totalPipeM = round1(totalPipeRaw);
  const grandTotalM = round1(grandTotalRaw);
  const avgActiveDayM = activeDays > 0 ? round1(grandTotalM / activeDays) : 0;
  const avg14DayM = round1(grandTotalM / 14);

  return {
    points,
    totalDrivenM,
    totalPreboreM,
    totalPipeM,
    grandTotalM,
    activeDays,
    avgActiveDayM,
    avg14DayM,
    maxDayM: round1(maxDayM),
  };
}

interface DailyPileSignal {
  measuredGl: number | null;
  measuredGlKey: string;
  maxDrivenToDepth: number | undefined;
  dailyCuts: Array<{ newSerial: string; cutLenM: number; date: string }>;
}

function collectDailyPileSignals(
  currentDraft: DailyReportState,
  history: HistoryRecord[]
): Record<string, DailyPileSignal> {
  const map: Record<string, DailyPileSignal> = {};
  const seenCuts = new Set<string>();
  const draftDate = String(currentDraft?.date || '').trim();

  const ensure = (pid: string): DailyPileSignal => {
    if (!map[pid]) {
      map[pid] = {
        measuredGl: null,
        measuredGlKey: '',
        maxDrivenToDepth: undefined,
        dailyCuts: [],
      };
    }
    return map[pid];
  };

  const ingest = (rep: DailyReportState | undefined, srcRank: number, isHistory: boolean) => {
    if (!rep || typeof rep !== 'object') return;
    const reportDate = String(rep.date || '').trim();
    if (isHistory && draftDate && reportDate === draftDate) return;

    const glKey = `${reportDate}|${srcRank}`;
    for (const so of rep.settingOutRows || []) {
      const pid = normalizePileId(so?.pileNo || '').replace(/^S2-/, '');
      if (!pid) continue;
      const glNum = parseGlNumeric(so.gl);
      if (glNum === null) continue;
      const sig = ensure(pid);
      if (!sig.measuredGlKey || glKey >= sig.measuredGlKey) {
        sig.measuredGl = glNum;
        sig.measuredGlKey = glKey;
      }
    }

    for (const dr of rep.drivenRows || []) {
      const pid = normalizePileId(dr?.pileNo || '').replace(/^S2-/, '');
      if (!pid) continue;
      const toNum = Number.parseFloat(String(dr.toDepth ?? ''));
      if (!Number.isFinite(toNum) || toNum <= 0) continue;
      const sig = ensure(pid);
      sig.maxDrivenToDepth =
        sig.maxDrivenToDepth !== undefined ? Math.max(sig.maxDrivenToDepth, toNum) : toNum;
    }

    for (const crow of rep.cutHPileRows || []) {
      if (crow.sourceType !== 'pile' && !crow.sourcePileNo?.trim()) continue;
      const srcPid = normalizePileId(crow.sourcePileNo || '').replace(/^S2-/, '');
      const clNum = parseEffectiveCutLenM(crow);
      if (!srcPid || clNum === null || clNum <= 0) continue;
      const nsNorm = normalizeSerial(crow.newSerial);
      const dedupeKey = `${srcPid}|${reportDate}|${normalizeSerial(crow.parentSerial)}|${nsNorm}|${clNum.toFixed(2)}`;
      if (seenCuts.has(dedupeKey)) continue;
      seenCuts.add(dedupeKey);
      const sig = ensure(srcPid);
      sig.dailyCuts.push({
        newSerial: nsNorm,
        cutLenM: clNum,
        date: reportDate,
      });
    }
  };

  for (const h of history || []) {
    ingest(h?.state, 1, true);
  }
  ingest(currentDraft, 2, false);

  return map;
}

function buildBelowCutoffCard(input: ComputeEngineeringAnomaliesInput): EngineeringAnomalyCard {
  const { currentDraft, history, stockItems, pileElevationMap, pileKnownSections } = input;

  const summaryCutSerialSet = new Set<string>();
  for (const it of stockItems || []) {
    const s = normalizeSerial(it.serial);
    if (s.includes('-')) summaryCutSerialSet.add(s);
  }

  const dailySignals = collectDailyPileSignals(currentDraft, history);
  const topLevelHistoryMap = collectPileTopLevelHistory(currentDraft, history);
  const flaggedByPile = new Map<string, { pileNo: string; shortfallM: number }>();

  for (const [rawKey, meta] of Object.entries(pileElevationMap || {})) {
    const pid = normalizePileId(meta?.id || rawKey).replace(/^S2-/, '');
    if (!pid) continue;
    const cutOffNum =
      meta.cutOff !== null && meta.cutOff !== undefined && Number.isFinite(Number(meta.cutOff))
        ? Number(meta.cutOff)
        : null;
    if (cutOffNum === null) continue;

    const di = dailySignals[pid];
    const effectiveGl =
      di?.measuredGl !== null && di?.measuredGl !== undefined && Number.isFinite(di.measuredGl)
        ? di.measuredGl
        : meta.gl !== null && meta.gl !== undefined && Number.isFinite(Number(meta.gl))
          ? Number(meta.gl)
          : null;

    let dailyExtraHeadCutM = 0;
    if (di?.dailyCuts && di.dailyCuts.length > 0) {
      for (const c of di.dailyCuts) {
        if (c.newSerial && summaryCutSerialSet.has(c.newSerial)) continue;
        if (c.cutLenM > 0) dailyExtraHeadCutM += c.cutLenM;
      }
    }
    dailyExtraHeadCutM = Number(dailyExtraHeadCutM.toFixed(2));

    const rawActLen =
      meta.actLen !== null && meta.actLen !== undefined && Number.isFinite(Number(meta.actLen))
        ? Number(meta.actLen)
        : null;
    const effectiveActLen =
      rawActLen !== null ? Math.max(0, Number((rawActLen - dailyExtraHeadCutM).toFixed(2))) : null;

    const dhDepth =
      meta.drivenDepth !== null &&
      meta.drivenDepth !== undefined &&
      Number.isFinite(Number(meta.drivenDepth))
        ? Number(meta.drivenDepth)
        : null;
    const dailyDepth =
      di?.maxDrivenToDepth !== undefined && Number.isFinite(di.maxDrivenToDepth)
        ? di.maxDrivenToDepth
        : null;
    const latestDepth =
      dhDepth !== null && dailyDepth !== null
        ? Math.max(dhDepth, dailyDepth)
        : dailyDepth !== null
          ? dailyDepth
          : dhDepth;

    let toeLevel: number | null = null;
    if (meta.pileToe !== null && meta.pileToe !== undefined && Number.isFinite(Number(meta.pileToe))) {
      toeLevel = Number(meta.pileToe);
    } else if (
      meta.fs?.fl !== null &&
      meta.fs?.fl !== undefined &&
      Number.isFinite(Number(meta.fs.fl))
    ) {
      toeLevel = Number(meta.fs.fl);
    } else if (
      meta.pfs?.fl !== null &&
      meta.pfs?.fl !== undefined &&
      Number.isFinite(Number(meta.pfs.fl))
    ) {
      toeLevel = Number(meta.pfs.fl);
    } else if (effectiveGl !== null && latestDepth !== null && latestDepth > 0) {
      toeLevel = Number((effectiveGl - latestDepth).toFixed(3));
    }

    let calcTopLevel: number | null = null;
    if (toeLevel !== null && effectiveActLen !== null && effectiveActLen > 0) {
      calcTopLevel = Number((toeLevel + effectiveActLen).toFixed(3));
    } else if (
      meta.pileTop !== null &&
      meta.pileTop !== undefined &&
      Number.isFinite(Number(meta.pileTop))
    ) {
      calcTopLevel = Number((Number(meta.pileTop) - dailyExtraHeadCutM).toFixed(3));
    } else if (
      meta.fs?.top !== null &&
      meta.fs?.top !== undefined &&
      Number.isFinite(Number(meta.fs.top))
    ) {
      calcTopLevel = Number((Number(meta.fs.top) - dailyExtraHeadCutM).toFixed(3));
    } else if (
      meta.pfs?.top !== null &&
      meta.pfs?.top !== undefined &&
      Number.isFinite(Number(meta.pfs.top))
    ) {
      calcTopLevel = Number((Number(meta.pfs.top) - dailyExtraHeadCutM).toFixed(3));
    }

    const measuredList = (topLevelHistoryMap[pid] || []).filter((it) => it.type !== 'pipe');
    const latestMeasured = measuredList[0] || null;
    const postMeasureCutM = latestMeasured
      ? sumPostMeasureCutM(di?.dailyCuts, latestMeasured.date, latestMeasured.remark)
      : 0;
    const topLevel = latestMeasured
      ? Number((latestMeasured.topLevel - postMeasureCutM).toFixed(3))
      : calcTopLevel;

    if (topLevel !== null && topLevel < cutOffNum - 0.0005) {
      const shortfallM = Number((cutOffNum - topLevel).toFixed(2));
      flaggedByPile.set(pid, { pileNo: pid, shortfallM });
    }
  }

  const draftCutIssues = listDraftCutCutoffIssues(
    currentDraft,
    pileElevationMap,
    stockItems,
    history,
    pileKnownSections
  );
  for (const issue of draftCutIssues) {
    const pid = normalizePileId(issue.pileNo).replace(/^S2-/, '');
    if (!pid) continue;
    const prev = flaggedByPile.get(pid);
    const sf = Math.max(prev?.shortfallM || 0, Number(issue.shortfallM) || 0);
    flaggedByPile.set(pid, { pileNo: pid, shortfallM: Number(sf.toFixed(2)) });
  }

  const items = Array.from(flaggedByPile.values()).sort((a, b) =>
    a.pileNo.localeCompare(b.pileNo, 'en', { numeric: true })
  );
  const count = items.length;
  const sampleItems = items
    .slice(0, 5)
    .map((it) => (it.shortfallM > 0 ? `${it.pileNo} 短 ${it.shortfallM.toFixed(2)}m` : it.pileNo));

  return {
    id: 'below_cutoff',
    title: '低於 Cut-off 標高警示',
    count,
    severity: count > 0 ? 'critical' : 'ok',
    summary:
      count > 0
        ? `共 ${count} 支工字樁推算或實測樁頂低於 Cut-off 設計標高`
        : '全部工字樁樁頂高於 Cut-off 設計標高',
    sampleItems,
    targetLabel: '查看 As-built',
    targetSubTab: 'asbuilt',
    focusId: items[0]?.pileNo,
  };
}

function buildMissingShoeCard(input: ComputeEngineeringAnomaliesInput): EngineeringAnomalyCard {
  const { currentDraft, stockItems, pileElevationMap, pileKnownSections, qcMap } = input;

  const stockShoeSet = new Set<string>();
  for (const it of stockItems || []) {
    const ser = normalizeSerial(it.serial);
    if (!ser) continue;
    const hasShoe =
      String(it.shoe || '').trim().toUpperCase() === 'Y' ||
      String(it.shoeWeldDate || '').trim() !== '';
    if (hasShoe) stockShoeSet.add(ser);
  }

  const issueMap = new Map<
    string,
    { pileNo: string; serialNo: string; severity: 'critical' | 'warning' }
  >();

  const draftIssues = listDraftShoeComplianceIssues(currentDraft, qcMap);
  for (const iss of draftIssues) {
    const pid = normalizePileId(iss.pileNo).replace(/^S2-/, '');
    const ser = normalizeSerial(iss.serialNo);
    if (!pid || !ser) continue;
    const key = `${pid}:${ser}`;
    const sev = iss.severity === 'error' ? 'critical' : 'warning';
    const prev = issueMap.get(key);
    if (!prev || sev === 'critical') {
      issueMap.set(key, { pileNo: pid, serialNo: ser, severity: sev });
    }
  }

  for (const [rawKey, meta] of Object.entries(pileElevationMap || {})) {
    const pid = normalizePileId(meta?.id || rawKey).replace(/^S2-/, '');
    if (!pid) continue;
    const isRefusal =
      /refusal/i.test(meta.pbCat || '') || getPileShoeCategory(pid) === 'refusal';
    if (!isRefusal) continue;

    const candidateSerials = new Set<string>();
    for (const secRec of meta.sections || []) {
      const secNorm = String(secRec?.sec || '').trim().toUpperCase();
      if (secNorm !== 'S1' && secNorm !== 'H1') continue;
      const ser = normalizeSerial(secRec?.serial);
      if (ser) candidateSerials.add(ser);
    }
    if (candidateSerials.size === 0) {
      for (const knownRec of pileKnownSections?.[pid] || []) {
        const secNorm = String(knownRec?.sec || '').trim().toUpperCase();
        if (secNorm !== 'S1' && secNorm !== 'H1') continue;
        const ser = normalizeSerial(knownRec?.serial);
        if (ser) candidateSerials.add(ser);
      }
    }

    for (const ser of candidateSerials) {
      const qcRec = qcMap?.get(ser);
      const hasQcShoe = Boolean(qcRec && qcRec.shoeSources.length > 0);
      const hasStockShoe = stockShoeSet.has(ser);
      if (!hasQcShoe && !hasStockShoe) {
        const key = `${pid}:${ser}`;
        if (!issueMap.has(key)) {
          issueMap.set(key, { pileNo: pid, serialNo: ser, severity: 'warning' });
        }
      }
    }
  }

  const items = Array.from(issueMap.values()).sort((a, b) =>
    a.pileNo.localeCompare(b.pileNo, 'en', { numeric: true }) ||
    a.serialNo.localeCompare(b.serialNo, 'en', { numeric: true })
  );
  const count = items.length;
  const hasCritical = items.some((it) => it.severity === 'critical');

  return {
    id: 'missing_shoe',
    title: 'Refusal 樁咀驗收異常',
    count,
    severity: count === 0 ? 'ok' : hasCritical ? 'critical' : 'warning',
    summary:
      count > 0
        ? `共 ${count} 宗底節樁咀欠驗收紀錄或規格衝突，請於 QC 卡片核對`
        : 'Refusal 底節及草稿樁咀驗收正常',
    sampleItems: items.slice(0, 5).map((it) => `${it.pileNo} · ${it.serialNo}`),
    targetLabel: '前往 QC 卡片',
    focusId: items[0]?.pileNo,
  };
}

function buildDuplicateSerialCard(input: ComputeEngineeringAnomaliesInput): EngineeringAnomalyCard {
  const { serialUsageMap } = input;
  const duplicates: Array<{ serial: string; piles: string[] }> = [];

  for (const [rawSerial, recs] of (serialUsageMap || new Map()).entries()) {
    const ser = normalizeSerial(rawSerial);
    if (!ser) continue;
    const distinctPiles = new Set<string>();
    for (const rec of recs || []) {
      const parsed = parsePileSectionRef(rec?.pileNo);
      if (parsed.pileNo) {
        distinctPiles.add(parsed.pileNo);
      }
    }
    if (distinctPiles.size >= 2) {
      const piles = Array.from(distinctPiles).sort((a, b) =>
        a.localeCompare(b, 'en', { numeric: true })
      );
      duplicates.push({ serial: ser, piles });
    }
  }

  duplicates.sort((a, b) => a.serial.localeCompare(b.serial, 'en', { numeric: true }));
  const count = duplicates.length;

  return {
    id: 'duplicate_serial',
    title: '工字 Serial No. 重號衝突',
    count,
    severity: count > 0 ? 'critical' : 'ok',
    summary:
      count > 0
        ? `發現 ${count} 支工字編號重複指派至不同樁位`
        : '工字 Serial No. 重號檢查正常，0 宗重號',
    sampleItems: duplicates
      .slice(0, 5)
      .map((d) => `${d.serial} · ${d.piles.slice(0, 3).join(' / ')}`),
    targetLabel: '查看庫存總表',
    targetSubTab: 'stock',
    focusId: duplicates[0]?.serial,
  };
}

function buildMissingFinalSetPdfCard(
  input: ComputeEngineeringAnomaliesInput
): EngineeringAnomalyCard {
  const { currentDraft, history, pileElevationMap, pileRecordsLinks } = input;

  if (pileRecordsLinks === null) {
    return {
      id: 'missing_final_set_pdf',
      title: 'Final Set 簽署 PDF 缺漏',
      count: 0,
      severity: 'loading',
      summary: '正在載入 Google Drive 紀錄索引，請稍候…',
      sampleItems: [],
      targetLabel: '查看 As-built',
      targetSubTab: 'asbuilt',
    };
  }

  const finalSetPiles = new Set<string>();

  for (const [rawKey, meta] of Object.entries(pileElevationMap || {})) {
    if (String(meta?.status || '').trim() === 'Final Set Completed') {
      const pid = normalizePileId(meta?.id || rawKey).replace(/^S2-/, '');
      if (pid) finalSetPiles.add(pid);
    }
  }

  for (const h of history || []) {
    for (const row of h?.state?.drivenRows || []) {
      if (row.status === 'final_set' || row.status === 'completed') {
        const pid = normalizePileId(row.pileNo || '').replace(/^S2-/, '');
        if (pid) finalSetPiles.add(pid);
      }
    }
  }

  for (const row of currentDraft?.drivenRows || []) {
    if (row.status === 'final_set' || row.status === 'completed') {
      const pid = normalizePileId(row.pileNo || '').replace(/^S2-/, '');
      if (pid) finalSetPiles.add(pid);
    }
  }

  const missingPiles = Array.from(finalSetPiles)
    .filter((pid) => {
      const fsList = pileRecordsLinks.piles?.[pid]?.fs;
      return !Array.isArray(fsList) || fsList.length === 0;
    })
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  const count = missingPiles.length;

  return {
    id: 'missing_final_set_pdf',
    title: 'Final Set 簽署 PDF 缺漏',
    count,
    severity: count > 0 ? 'warning' : 'ok',
    summary:
      count > 0
        ? `共 ${count} 支 Final Set 樁位未見 Drive 簽署 PDF 索引`
        : '全部 Final Set 樁位均已有 Drive 簽署 PDF 紀錄',
    sampleItems: missingPiles.slice(0, 5),
    targetLabel: '查看 As-built',
    targetSubTab: 'asbuilt',
    focusId: missingPiles[0],
  };
}

export function computeEngineeringAnomalies(
  input: ComputeEngineeringAnomaliesInput
): EngineeringAnomalyCard[] {
  return [
    buildBelowCutoffCard(input),
    buildMissingShoeCard(input),
    buildDuplicateSerialCard(input),
    buildMissingFinalSetPdfCard(input),
  ];
}
