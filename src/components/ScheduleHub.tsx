import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { Copy } from 'pulsoicon-react/icons/copy';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Layers } from 'pulsoicon-react/icons/layers';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { Search } from 'pulsoicon-react/icons/search';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type { CutHPileEntry, DailyReportState, HPileStockItem, HistoryRecord } from '../types';
import {
  loadPileRecordsLinks,
  type PileRecordLinkGroup,
  type PileRecordLinkItem,
  type PileRecordsLinksPayload,
  type SiteDocsManifest,
} from '../utils/docsManifest';
import { formatCutEntryParts } from '../utils/formatter';
import { getPileMapUrl, openPileMapFromGas, resolveDocAssetUrl } from '../utils/gasApi';
import {
  buildPileTopLevelCsv,
  collectPileTopLevelHistory,
  sumPostMeasureCutM,
  type PileTopLevelHistoryItem,
} from '../utils/pileTopLevelParser';
import { parseGlNumeric } from '../utils/settingOutParser';
import {
  loadPipePilesData,
  mergePipePilesWithDaily,
  PIPE_STATUS_BADGE_CLS,
  PIPE_STATUS_LABEL_ZH,
  type PipePileStatusKey,
  type PipePilesPayload,
} from '../utils/pipePilesData';
import { getRowDrivenSections, isSampleStockItem, normalizeSerial } from '../utils/hpileStock';
import type { PortalLang } from '../utils/portalLang';

export type ScheduleSubTab = 'piling' | 'prebore' | 'asbuilt' | 'stock' | 'pipe';

interface PileSectionRec {
  sec: string;
  serial?: string;
  len?: number | null;
  heat?: string;
  date?: string;
}

interface PileWeldRec {
  joint: string;
  date?: string;
  welder?: string;
  testDate?: string;
}

interface PileSetRec {
  date?: string;
  time?: string;
  top?: number | null;
  fl?: number | null;
  cpcq?: number | null;
  set?: number | null;
}

export interface SchedulePileItem {
  id: string;
  e: number | null;
  n: number | null;
  zone: string;
  status: string;
  size?: string;
  cutOff?: number | null;
  tfl?: number | null;
  estLen?: number | null;
  bedrockCat?: string;
  shoe?: string;
  actLen?: number | null;
  gl?: number | null;
  pileTop?: number | null;
  pileToe?: number | null;
  pdaTop?: number | null;
  pdaToe?: number | null;
  drivenDepth?: number | null;
  pbCat?: string;
  pbDone?: boolean;
  pbTent?: number | null;
  pbAct?: number | null;
  rockhead?: number | null;
  rockLen?: number | null;
  sections?: PileSectionRec[];
  welds?: PileWeldRec[];
  pfs?: PileSetRec | null;
  fs?: PileSetRec | null;
  settingOut?: string;
  remark?: string;
}

interface SchedulePayload {
  workbook: string;
  generatedAt: string;
  piles: SchedulePileItem[];
}

interface DailySyncInfo {
  pileId: string;
  bestStatus: string;
  bestOrder: number;
  hasPreboreCompleted: boolean;
  date: string;
  machine: string;
  fromDepth: string;
  toDepth: string;
  section: string;
  source: '今日草稿' | '歷史日報';
  rawStatus: string;
  entriesCount: number;
  measuredGl?: number | null;
  measuredGlDate?: string;
  measuredGlKey?: string;
  maxDrivenToDepth?: number;
  dailyCuts?: Array<{ newSerial: string; cutLenM: number; date: string }>;
  settingOutDate?: string;
  settingOutType?: 'prebore' | 'driven';
  dailySections?: Record<string, { sec: string; serial: string; date: string }>;
  dailyWelds?: Record<string, { joint: string; serial: string; welder: string; date: string; testDate: string; action: string }>;
}

interface MergedPileItem extends SchedulePileItem {
  baseStatus: string;
  mergedStatus: string;
  dailyInfo: DailySyncInfo | null;
  upgradedByDaily: boolean;
  isDailyPendingSync: boolean;
  hasSummaryAsBuilt: boolean;
  topLevel: number | null;
  calcTopLevel: number | null;
  calcTopSource: 'Final Set' | 'Pre-Set' | '推算' | '';
  topLevelDate: string;
  rawMeasuredTop: number | null;
  postMeasureCutM: number;
  measuredTopHistory: PileTopLevelHistoryItem[];
  toeLevel: number | null;
  levelSource: 'Final Set' | 'Pre-Set' | '推算' | '實測' | '';
  origSetTop: number | null;
  origSetLabel: string;
  headCutM: number;
  dailyExtraHeadCutM: number;
  effectiveActLen: number | null;
  belowCutOff: boolean;
  cutOffShortfallM: number;
}

const GH_PAGES_SCHEDULES_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-schedules.json';

const LEGACY_STATUS_MAP: Record<string, string> = {
  'Pre-boring In Progress': 'Prebore Commenced',
  'Pre-boring Completed, Pending Driving': 'Prebore Completed',
  Driving: 'Driven H Commenced',
};

const STATUS_ORDER: Record<string, number> = {
  'Pending Driving': 1,
  'Pending Pre-boring': 2,
  'Prebore Setting Out Inspection Completed': 3,
  'Prebore Commenced': 4,
  'Prebore Completed': 5,
  'Driven H Setting Out Inspection Completed': 6,
  'Driven H Commenced': 7,
  'Pre-Set Pass': 8,
  'Final Set Completed': 9,
};

const STATUS_STYLE: Record<string, { label: string; bg: string; text: string; border: string }> = {
  'Pending Driving': { label: 'Pending Driving', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200' },
  'Pending Pre-boring': { label: 'Pending Pre-boring', bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200' },
  'Prebore Setting Out Inspection Completed': { label: 'Prebore Setting Out', bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-200' },
  'Prebore Commenced': { label: 'Prebore Commenced', bg: 'bg-rose-50', text: 'text-rose-800', border: 'border-rose-200' },
  'Prebore Completed': { label: 'Prebore Completed', bg: 'bg-violet-50', text: 'text-violet-800', border: 'border-violet-200' },
  'Driven H Setting Out Inspection Completed': { label: 'Driven H Setting Out', bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200' },
  'Driven H Commenced': { label: 'Driven H Commenced', bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200' },
  'Pre-Set Pass': { label: 'Pre-Set Pass', bg: 'bg-cyan-50', text: 'text-cyan-800', border: 'border-cyan-200' },
  'Final Set Completed': { label: 'Final Set Completed', bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200' },
};

let cachedPayload: SchedulePayload | null = null;

function normPileId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^S2-/, '')
    .replace(/^[*#]+/, '')
    .replace(/\s+/g, '');
}

function normStatus(raw: unknown): string {
  const s = String(raw || '').trim();
  const mapped = LEGACY_STATUS_MAP[s] || s;
  return STATUS_ORDER[mapped] ? mapped : 'Pending Driving';
}

function statusOrd(st: string): number {
  return STATUS_ORDER[st] || 0;
}

function mapDailyRowStatus(section: string, rawStatus: string): string {
  const s = rawStatus.trim().toLowerCase();
  if (section === 'Pre-boring') {
    return s === 'completed' ? 'Prebore Completed' : 'Prebore Commenced';
  }
  if (s === 'final_set' || s === 'completed') return 'Final Set Completed';
  if (s === 'pre_final_set') return 'Pre-Set Pass';
  return 'Driven H Commenced';
}

function parseGeneratedIsoDate(gen: string): string {
  const m = /(\d{4}-\d{2}-\d{2})/.exec(gen || '');
  return m ? m[1] : '';
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '-';
  return v.toFixed(digits);
}

function fmtDepthRange(di: DailySyncInfo | null): string {
  if (!di) return '-';
  const f = di.fromDepth.trim();
  const t = di.toDepth.trim();
  if (!f && !t) return '-';
  return `${f || '-'}m 至 ${t || '-'}m`;
}

function isN200Category(pbCat?: string | null): boolean {
  return /n\s*>=?\s*200|n-?200|pilot/i.test(String(pbCat || ''));
}

function formatPbCatLabel(pbCat?: string | null): string {
  const s = String(pbCat || '').trim();
  if (!s) return '無須預鑽';
  return isN200Category(s) ? 'N200' : 'Refusal';
}

export interface ScheduleHubProps {
  lang?: PortalLang;
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  stockItems?: HPileStockItem[];
  docsManifest?: SiteDocsManifest | null;
  onOpenDocsLibrary?: () => void;
  initialSubTab?: ScheduleSubTab;
  onSubTabChange?: (sub: ScheduleSubTab) => void;
  initialQuery?: string;
  focusPileId?: string;
  focusNonce?: number;
  onQueryChange?: (q: string) => void;
  onClearFocus?: () => void;
  onShowToast: (msg: string) => void;
}

const PAGE_BATCH = 60;

export const ScheduleHub: React.FC<ScheduleHubProps> = ({
  lang = 'zh',
  currentDraft,
  history,
  stockItems = [],
  docsManifest = null,
  onOpenDocsLibrary,
  initialSubTab = 'prebore',
  onSubTabChange,
  initialQuery,
  focusPileId,
  focusNonce,
  onQueryChange,
  onClearFocus,
  onShowToast,
}) => {
  const isEn = lang === 'en';
  const [payload, setPayload] = useState<SchedulePayload | null>(cachedPayload);
  const [loading, setLoading] = useState<boolean>(!cachedPayload);
  const [error, setError] = useState<string>('');
  const [subTab, setSubTab] = useState<ScheduleSubTab>(initialSubTab);
  const [search, setSearch] = useState<string>(() => initialQuery || '');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [pbFilter, setPbFilter] = useState<'all' | 'refusal' | 'pilot' | 'pending' | 'done'>('all');
  const [abFilter, setAbFilter] = useState<'records' | 'pending_sync' | 'pb_done' | 'driving' | 'preset' | 'final' | 'all'>('records');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'used' | 'bitumen' | 'shoe' | 'offcut' | 'sample' | 'conflict'>('all');
  const [stockPrefix, setStockPrefix] = useState<'all' | 'B' | 'A'>('all');
  const [stockSort, setStockSort] = useState<'B_FIRST' | 'A_FIRST'>('B_FIRST');
  const [pipePayload, setPipePayload] = useState<PipePilesPayload | null>(null);
  const [pipeAreaFilter, setPipeAreaFilter] = useState<string>('ALL');
  const [pipeStatusFilter, setPipeStatusFilter] = useState<'ALL' | PipePileStatusKey>('ALL');
  const [pipeVisibleCount, setPipeVisibleCount] = useState<number>(80);
  const [recordLinks, setRecordLinks] = useState<PileRecordsLinksPayload | null>(null);
  const [expandedLinkBadge, setExpandedLinkBadge] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'table' : 'cards'
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_BATCH);
  const [stockVisibleCount, setStockVisibleCount] = useState<number>(100);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const preserveSliceOnFocusRef = useRef<boolean>(false);
  const coldDeepLinkTargetRef = useRef<string>(String(initialQuery || '').trim());
  const handledFocusKeyRef = useRef<string>('');
  const pendingScrollTargetRef = useRef<string>('');
  const prevInitialQueryRef = useRef<string | undefined>(initialQuery);
  const [calcGlMap, setCalcGlMap] = useState<Record<string, string>>({});
  const [calcStickUpMap, setCalcStickUpMap] = useState<Record<string, string>>({});
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const clearFocusState = () => {
    coldDeepLinkTargetRef.current = '';
    handledFocusKeyRef.current = '';
    pendingScrollTargetRef.current = '';
    onClearFocus?.();
  };

  const handleSearchChange = (next: string) => {
    clearFocusState();
    setSearch(next);
    onQueryChange?.(next);
  };

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialQuery !== prevInitialQueryRef.current) {
      prevInitialQueryRef.current = initialQuery;
      const nextQ = initialQuery ?? '';
      setSearch(nextQ);
      if (nextQ.trim()) {
        coldDeepLinkTargetRef.current = nextQ.trim();
        handledFocusKeyRef.current = '';
      } else {
        coldDeepLinkTargetRef.current = '';
      }
    }
  }, [initialQuery]);

  useEffect(() => {
    if (preserveSliceOnFocusRef.current) {
      preserveSliceOnFocusRef.current = false;
      return;
    }
    setStockVisibleCount(100);
    setPipeVisibleCount(80);
    setVisibleCount(PAGE_BATCH);
  }, [search, stockFilter, stockPrefix, stockSort, pipeAreaFilter, pipeStatusFilter, subTab, zoneFilter, pbFilter, abFilter]);

  useEffect(() => {
    void loadPileRecordsLinks(false).then((data) => {
      if (data) setRecordLinks(data);
    });
    void loadPipePilesData(false).then((data) => {
      if (data) setPipePayload(data);
    });
  }, []);

  const topLevelHistoryMap = useMemo(
    () => collectPileTopLevelHistory(currentDraft, history),
    [currentDraft, history]
  );

  const handleExportTopLevelCsv = (kind: 'driven' | 'pipe') => {
    const csv = buildPileTopLevelCsv(topLevelHistoryMap, kind);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const tag = kind === 'pipe' ? 'PipePile' : 'HPile';
    const dt = (currentDraft.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    a.href = url;
    a.download = `P4030_Site2_${tag}_TopLevel_History_${dt}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onShowToast(kind === 'pipe' ? '已匯出 Pipe Pile Top Level 歷史 CSV' : '已匯出工字樁 Top Level 歷史 CSV');
  };

  const pipeComputed = useMemo(() => {
    const baseList = pipePayload?.piles || [];
    const merged = mergePipePilesWithDaily(baseList, currentDraft, history).map((r) => {
      const candidateKeys = new Set<string>([normPileId(r.id)]);
      if (Array.isArray(r.aliases)) {
        for (const al of r.aliases) {
          const k = normPileId(al);
          if (k) candidateKeys.add(k);
        }
      }
      if (r.cadAlias) {
        const ck = normPileId(r.cadAlias);
        if (ck && /^PP[A-D]\d{4}$/.test(ck)) candidateKeys.add(ck);
      }
      const histItems: PileTopLevelHistoryItem[] = [];
      const seenKeys = new Set<string>();
      candidateKeys.forEach((ck) => {
        const list = topLevelHistoryMap[ck] || [];
        for (const it of list) {
          const dk = `${it.date}|${it.topLevel.toFixed(3)}`;
          if (!seenKeys.has(dk)) {
            seenKeys.add(dk);
            histItems.push(it);
          }
        }
      });
      histItems.sort((a, b) => {
        const dc = b.date.localeCompare(a.date);
        if (dc !== 0) return dc;
        return b.orderKey.localeCompare(a.orderKey);
      });
      return {
        ...r,
        measuredTopHistory: histItems,
        latestMeasuredTop: histItems[0] || null,
      };
    });
    const counts: Record<string, number> = {
      'Pipe Backfill Completed': 0,
      'Pipe Drilled - Pending Backfill': 0,
      'Pipe Drilling In Progress': 0,
      'Pipe Setting Out': 0,
      'Pipe Pending': 0,
    };
    let upgradedCnt = 0;
    for (const r of merged) {
      counts[r.mergedStatus] = (counts[r.mergedStatus] || 0) + 1;
      if (r.upgradedByDaily) upgradedCnt += 1;
    }
    const q = search.trim().toUpperCase();
    const filtered = merged.filter((r) => {
      if (pipeAreaFilter !== 'ALL' && r.area !== pipeAreaFilter) return false;
      if (pipeStatusFilter !== 'ALL' && r.mergedStatus !== pipeStatusFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.cadAlias || ''} ${(r.aliases || []).join(' ')} ${r.area} ${r.wallType} ${r.section} ${r.size} ${r.remark}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return {
      total: merged.length,
      counts,
      upgradedCnt,
      filtered,
    };
  }, [pipePayload, currentDraft, history, search, pipeAreaFilter, pipeStatusFilter, topLevelHistoryMap]);

  const stockComputed = useMemo(() => {
    const q = search.trim().toUpperCase();
    const dailyUsedMap = new Map<string, string>();
    const dailyBbMap = new Map<string, string>();
    const dailyShoeMap = new Map<string, string>();
    const dailyCutList: Array<{ date: string; entry: CutHPileEntry }> = [];
    const seenCutKeys = new Set<string>();
    const scanRep = (rep: DailyReportState | undefined) => {
      if (!rep) return;
      const dt = String(rep.date || '');
      for (const r of rep.drivenRows || []) {
        if (!r.pileNo) continue;
        for (const ds of getRowDrivenSections(r)) {
          if (ds.serialNo) {
            dailyUsedMap.set(normalizeSerial(ds.serialNo), `${r.pileNo} ${ds.sectionNo || ''} ${dt}`.trim());
          }
        }
      }
      for (const s of rep.splicingNdtRows || []) {
        if (s.serialNo && s.pileNo) dailyUsedMap.set(normalizeSerial(s.serialNo), `${s.pileNo} ${s.joint} ${dt}`.trim());
      }
      for (const b of rep.bitumenBevelRows || []) {
        if (b.serialNo) dailyBbMap.set(normalizeSerial(b.serialNo), dt);
      }
      for (const p of rep.pileShoeRows || []) {
        if (p.serialNo) dailyShoeMap.set(normalizeSerial(p.serialNo), dt);
      }
      for (const c of rep.cutHPileRows || []) {
        if (c.parentSerial || c.newSerial) {
          const dedupeKey = `${dt}|${normalizeSerial(c.parentSerial)}|${normalizeSerial(c.newSerial)}|${String(c.cutLenM ?? '').trim()}`;
          if (seenCutKeys.has(dedupeKey)) continue;
          seenCutKeys.add(dedupeKey);
          dailyCutList.push({ date: dt, entry: c });
        }
      }
    };
    for (const h of history) scanRep(h.state);
    scanRep(currentDraft);

    let conflictCount = 0;
    let sampleCount = 0;
    let bCount = 0;
    let aCount = 0;
    for (const it of stockItems) {
      const ser = normalizeSerial(it.serial);
      if (ser.startsWith('B')) bCount += 1;
      else if (ser.startsWith('A')) aCount += 1;
      const hasBb = Boolean(it.bitumenDate || dailyBbMap.get(ser));
      const hasShoe = Boolean(it.shoeWeldDate || it.shoe.toUpperCase() === 'Y' || dailyShoeMap.get(ser));
      if (hasBb && hasShoe) conflictCount += 1;
      if (isSampleStockItem(it)) sampleCount += 1;
    }

    const mergedStock = stockItems.filter((it) => {
      const ser = normalizeSerial(it.serial);
      if (stockPrefix === 'B' && !ser.startsWith('B')) return false;
      if (stockPrefix === 'A' && !ser.startsWith('A')) return false;
      const usedPile = it.pileNo || dailyUsedMap.get(ser) || '';
      const bbVal = it.bitumenDate || dailyBbMap.get(ser) || '';
      const shoeVal = it.shoeWeldDate || (it.shoe.toUpperCase() === 'Y' ? 'Y' : '') || dailyShoeMap.get(ser) || '';
      const hasQcConflict = Boolean(bbVal && shoeVal);
      const isOffcut = it.serial.includes('-') || it.remark.toLowerCase().includes('cut');
      const isSample = isSampleStockItem(it);
      if (stockFilter === 'available' && usedPile) return false;
      if (stockFilter === 'used' && !usedPile) return false;
      if (stockFilter === 'bitumen' && !bbVal) return false;
      if (stockFilter === 'shoe' && !shoeVal) return false;
      if (stockFilter === 'offcut' && !isOffcut) return false;
      if (stockFilter === 'sample' && !isSample) return false;
      if (stockFilter === 'conflict' && !hasQcConflict) return false;
      if (q) {
        const hay = `${it.serial} ${it.heat} ${usedPile} ${it.remark}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    mergedStock.sort((x, y) => {
      const sx = normalizeSerial(x.serial);
      const sy = normalizeSerial(y.serial);
      const rank = (s: string) => {
        if (stockSort === 'B_FIRST') return s.startsWith('B') ? 0 : s.startsWith('A') ? 1 : 2;
        return s.startsWith('A') ? 0 : s.startsWith('B') ? 1 : 2;
      };
      const rx = rank(sx);
      const ry = rank(sy);
      if (rx !== ry) return rx - ry;
      return sx.localeCompare(sy, 'en', { numeric: true });
    });

    return { dailyUsedMap, dailyBbMap, dailyShoeMap, dailyCutList, mergedStock, conflictCount, sampleCount, bCount, aCount };
  }, [stockItems, history, currentDraft, search, stockFilter, stockPrefix, stockSort]);

  const loadSchedules = async (force = false) => {
    if (cachedPayload && !force) {
      setPayload(cachedPayload);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const ts = Date.now();
    const candidates = [
      `./site2-schedules.json?_t=${ts}`,
      `${GH_PAGES_SCHEDULES_URL}?_t=${ts}`,
    ];
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const json = (await res.json()) as SchedulePayload;
        if (json && Array.isArray(json.piles) && json.piles.length > 0) {
          cachedPayload = json;
          setPayload(json);
          setLoading(false);
          if (force) onShowToast(`已重新載入總表 ${json.piles.length} 支`);
          return;
        }
      } catch {
        // try fallback URL
      }
    }
    setLoading(false);
    setError('無法載入總表資料，請檢查網絡連線後再試。');
  };

  useEffect(() => {
    void loadSchedules(false);
  }, []);

  const switchSubTab = (next: ScheduleSubTab) => {
    clearFocusState();
    setSubTab(next);
    setExpandedId(null);
    setVisibleCount(PAGE_BATCH);
    if (onSubTabChange) onSubTabChange(next);
  };

  const dailyMap = useMemo(() => {
    const map: Record<string, DailySyncInfo & { _latestKey: string }> = {};
    const ingest = (rep: DailyReportState | undefined, sourceLabel: '今日草稿' | '歷史日報') => {
      if (!rep || typeof rep !== 'object') return;
      const reportDate = String(rep.date || '').trim();
      const srcRank = sourceLabel === '今日草稿' ? 2 : 1;
      const groups: Array<{ rows: DailyReportState['preboreRows']; section: 'Pre-boring' | 'Driven H-Pile' }> = [
        { rows: Array.isArray(rep.preboreRows) ? rep.preboreRows : [], section: 'Pre-boring' },
        { rows: Array.isArray(rep.drivenRows) ? rep.drivenRows : [], section: 'Driven H-Pile' },
      ];
      for (const grp of groups) {
        for (const row of grp.rows) {
          const pid = normPileId(row?.pileNo);
          if (!pid) continue;
          const rawSt = String(row.status || '').trim();
          const fDep = String(row.fromDepth ?? '').trim();
          const tDep = String(row.toDepth ?? '').trim();
          if (!rawSt && !fDep && !tDep) continue;
          const mapped = mapDailyRowStatus(grp.section, rawSt);
          const ord = statusOrd(mapped);
          const candKey = `${reportDate}|${srcRank}|${String(ord).padStart(2, '0')}`;
          const cur = map[pid];
          if (!cur) {
            map[pid] = {
              pileId: pid,
              bestStatus: mapped,
              bestOrder: ord,
              hasPreboreCompleted: grp.section === 'Pre-boring' && mapped === 'Prebore Completed',
              date: reportDate,
              machine: String(row.machine || '').trim(),
              fromDepth: fDep,
              toDepth: tDep,
              section: grp.section,
              source: sourceLabel,
              rawStatus: rawSt || 'progress',
              entriesCount: 1,
              _latestKey: candKey,
            };
          } else {
            cur.entriesCount += 1;
            if (grp.section === 'Pre-boring' && mapped === 'Prebore Completed') {
              cur.hasPreboreCompleted = true;
            }
            if (ord > cur.bestOrder) {
              cur.bestStatus = mapped;
              cur.bestOrder = ord;
            }
            if (candKey >= cur._latestKey) {
              cur._latestKey = candKey;
              cur.date = reportDate;
              cur.machine = String(row.machine || '').trim();
              cur.fromDepth = fDep;
              cur.toDepth = tDep;
              cur.section = grp.section;
              cur.source = sourceLabel;
              cur.rawStatus = rawSt || 'progress';
            }
          }
          if (grp.section === 'Driven H-Pile') {
            const target = map[pid];
            const tDepNum = parseFloat(tDep);
            if (Number.isFinite(tDepNum) && tDepNum > 0) {
              target.maxDrivenToDepth =
                target.maxDrivenToDepth !== undefined
                  ? Math.max(target.maxDrivenToDepth, tDepNum)
                  : tDepNum;
            }
            const dsList = getRowDrivenSections(row);
            if (dsList.length > 0) {
              const target = map[pid];
              if (!target.dailySections) target.dailySections = {};
              dsList.forEach((ds, idx) => {
                if (!ds.sectionNo && !ds.serialNo) return;
                const secKey = ds.sectionNo || `S${idx + 1}`;
                target.dailySections![secKey] = {
                  sec: secKey,
                  serial: normalizeSerial(ds.serialNo),
                  date: reportDate,
                };
              });
            }
          }
        }
      }

      const spRows = Array.isArray(rep.splicingNdtRows) ? rep.splicingNdtRows : [];
      for (const srow of spRows) {
        const pid = normPileId(srow?.pileNo);
        if (!pid) continue;
        const mapped = 'Driven H Commenced';
        const ord = statusOrd(mapped);
        const candKey = `${reportDate}|${srcRank}|${String(ord).padStart(2, '0')}`;
        const cur = map[pid] || (map[pid] = {
          pileId: pid,
          bestStatus: mapped,
          bestOrder: ord,
          hasPreboreCompleted: false,
          date: reportDate,
          machine: srow.welderNo || '',
          fromDepth: '',
          toDepth: '',
          section: '駁樁及驗焊',
          source: sourceLabel,
          rawStatus: srow.action,
          entriesCount: 0,
          _latestKey: candKey,
        });
        cur.entriesCount += 1;
        if (ord > cur.bestOrder) {
          cur.bestStatus = mapped;
          cur.bestOrder = ord;
        }
        if (!cur.dailyWelds) cur.dailyWelds = {};
        const prevW = cur.dailyWelds[srow.joint] || {
          joint: srow.joint,
          serial: '',
          welder: '',
          date: '',
          testDate: '',
          action: '',
        };
        cur.dailyWelds[srow.joint] = {
          joint: srow.joint,
          serial: normalizeSerial(srow.serialNo) || prevW.serial,
          welder: String(srow.welderNo || '').trim().toUpperCase() || prevW.welder,
          date: srow.action === 'spliced' || srow.action === 'spliced_and_ndt_pass' ? (reportDate || prevW.date) : prevW.date,
          testDate: srow.action === 'ndt_pass' || srow.action === 'spliced_and_ndt_pass' ? (reportDate || prevW.testDate) : prevW.testDate,
          action: srow.action || prevW.action,
        };
        if (srow.serialNo) {
          if (!cur.dailySections) cur.dailySections = {};
          const secKey = srow.joint === 'J1' ? 'S2' : srow.joint === 'J2' ? 'S3' : 'S4';
          if (!cur.dailySections[secKey]?.serial) {
            cur.dailySections[secKey] = {
              sec: secKey,
              serial: normalizeSerial(srow.serialNo),
              date: reportDate,
            };
          }
        }
      }

      const soRows = Array.isArray(rep.settingOutRows) ? rep.settingOutRows : [];
      for (const row of soRows) {
        const pid = normPileId(row?.pileNo);
        if (!pid) continue;
        const soType: 'prebore' | 'driven' = row.type === 'driven' ? 'driven' : 'prebore';
        const mapped =
          soType === 'driven'
            ? 'Driven H Setting Out Inspection Completed'
            : 'Prebore Setting Out Inspection Completed';
        const ord = statusOrd(mapped);
        const glNum = parseGlNumeric(row.gl);
        const candKey = `${reportDate}|${srcRank}|${String(ord).padStart(2, '0')}`;
        const glKey = `${reportDate}|${srcRank}`;
        const sectionLabel = soType === 'driven' ? 'Driven H Setting Out' : 'Prebore Setting Out';
        const cur = map[pid];
        if (!cur) {
          map[pid] = {
            pileId: pid,
            bestStatus: mapped,
            bestOrder: ord,
            hasPreboreCompleted: false,
            date: reportDate,
            machine: '',
            fromDepth: '',
            toDepth: '',
            section: sectionLabel,
            source: sourceLabel,
            rawStatus: 'setting_out',
            entriesCount: 1,
            measuredGl: glNum,
            measuredGlDate: glNum !== null ? reportDate : undefined,
            measuredGlKey: glNum !== null ? glKey : undefined,
            settingOutDate: reportDate || undefined,
            settingOutType: soType,
            _latestKey: candKey,
          };
        } else {
          cur.entriesCount += 1;
          if (ord > cur.bestOrder) {
            cur.bestStatus = mapped;
            cur.bestOrder = ord;
          }
          if (glNum !== null && (!cur.measuredGlKey || glKey >= cur.measuredGlKey)) {
            cur.measuredGl = glNum;
            cur.measuredGlDate = reportDate;
            cur.measuredGlKey = glKey;
          }
          if (reportDate && (!cur.settingOutDate || reportDate < cur.settingOutDate)) {
            cur.settingOutDate = reportDate;
            cur.settingOutType = soType;
          }
          if (candKey >= cur._latestKey) {
            cur._latestKey = candKey;
            cur.date = reportDate;
            cur.machine = '';
            cur.fromDepth = '';
            cur.toDepth = '';
            cur.section = sectionLabel;
            cur.source = sourceLabel;
            cur.rawStatus = 'setting_out';
          }
        }
      }

      const cutRows = Array.isArray(rep.cutHPileRows) ? rep.cutHPileRows : [];
      const seenCutKeySet = new Set<string>();
      for (const crow of cutRows) {
        if (sourceLabel === '歷史日報' && currentDraft.date && reportDate === currentDraft.date) continue;
        if (crow.sourceType !== 'pile') continue;
        const srcPid = normPileId(crow.sourcePileNo);
        const clNum = parseFloat(String(crow.cutLenM ?? ''));
        if (!srcPid || !Number.isFinite(clNum) || clNum <= 0) continue;
        const nsNorm = normalizeSerial(crow.newSerial);
        const dedupeKey = `${srcPid}|${reportDate}|${normalizeSerial(crow.parentSerial)}|${nsNorm}|${clNum.toFixed(2)}`;
        if (seenCutKeySet.has(dedupeKey)) continue;
        seenCutKeySet.add(dedupeKey);
        if (!map[srcPid]) {
          map[srcPid] = {
            pileId: srcPid,
            bestStatus: '',
            bestOrder: 0,
            hasPreboreCompleted: false,
            date: reportDate,
            machine: '',
            fromDepth: '',
            toDepth: '',
            section: '斬工字',
            source: sourceLabel,
            rawStatus: 'cut_head',
            entriesCount: 1,
            dailyCuts: [],
            _latestKey: '',
          };
        }
        if (!map[srcPid].dailyCuts) map[srcPid].dailyCuts = [];
        map[srcPid].dailyCuts!.push({
          newSerial: nsNorm,
          cutLenM: clNum,
          date: reportDate,
        });
      }
    };
    for (const h of history) {
      ingest(h.state, '歷史日報');
    }
    ingest(currentDraft, '今日草稿');
    return map;
  }, [history, currentDraft]);

  const summaryGenDate = useMemo(() => parseGeneratedIsoDate(payload?.generatedAt || ''), [payload]);

  const summaryCutSerialSet = useMemo(() => {
    const set = new Set<string>();
    for (const it of stockItems) {
      const s = normalizeSerial(it.serial);
      if (s.includes('-')) set.add(s);
    }
    return set;
  }, [stockItems]);

  const mergedPiles = useMemo<MergedPileItem[]>(() => {
    if (!payload) return [];
    return payload.piles.map((p) => {
      const pid = normPileId(p.id);
      const baseStatus = normStatus(p.status);
      const di = dailyMap[pid] || null;
      const upgradedByDaily = Boolean(di && statusOrd(di.bestStatus) > statusOrd(baseStatus));
      const mergedStatus = upgradedByDaily && di ? di.bestStatus : baseStatus;
      const hasSummaryAsBuilt = Boolean(
        p.pbDone ||
          p.pbAct !== null ||
          p.actLen !== null ||
          (p.sections && p.sections.length > 0) ||
          (p.welds && p.welds.length > 0) ||
          p.pfs ||
          p.fs ||
          (p.settingOut && p.settingOut.trim() !== '')
      );
      const isDailyPendingSync = Boolean(
        di && (upgradedByDaily || (summaryGenDate && di.date > summaryGenDate))
      );

      // Unified As-Built Pile Top & Toe calculation (Toe + Latest Effective Length)
      const effectiveGl =
        di?.measuredGl !== null && di?.measuredGl !== undefined && Number.isFinite(di.measuredGl)
          ? di.measuredGl
          : p.gl !== null && p.gl !== undefined && Number.isFinite(Number(p.gl))
            ? Number(p.gl)
            : null;
      let dailyExtraHeadCutM = 0;
      if (di?.dailyCuts && di.dailyCuts.length > 0) {
        for (const c of di.dailyCuts) {
          if (c.newSerial && summaryCutSerialSet.has(c.newSerial)) continue;
          if (c.cutLenM > 0) dailyExtraHeadCutM += c.cutLenM;
        }
      }
      dailyExtraHeadCutM = Number(dailyExtraHeadCutM.toFixed(2));
      const rawActLen = p.actLen !== null && p.actLen !== undefined && Number.isFinite(Number(p.actLen))
        ? Number(p.actLen)
        : null;
      const effectiveActLen =
        rawActLen !== null ? Math.max(0, Number((rawActLen - dailyExtraHeadCutM).toFixed(2))) : null;
      const dhDepth =
        p.drivenDepth !== null && p.drivenDepth !== undefined && Number.isFinite(Number(p.drivenDepth))
          ? Number(p.drivenDepth)
          : null;
      const dailyDepth =
        di?.maxDrivenToDepth !== undefined && Number.isFinite(di.maxDrivenToDepth) ? di.maxDrivenToDepth : null;
      const latestDepth =
        dhDepth !== null && dailyDepth !== null
          ? Math.max(dhDepth, dailyDepth)
          : dailyDepth !== null
            ? dailyDepth
            : dhDepth;

      let toeLevel: number | null = null;
      let levelSource: 'Final Set' | 'Pre-Set' | '推算' | '' = '';
      if (p.pileToe !== null && p.pileToe !== undefined && Number.isFinite(Number(p.pileToe))) {
        toeLevel = Number(p.pileToe);
        levelSource = 'Final Set';
      } else if (p.fs?.fl !== null && p.fs?.fl !== undefined && Number.isFinite(Number(p.fs.fl))) {
        toeLevel = Number(p.fs.fl);
        levelSource = 'Final Set';
      } else if (p.pfs?.fl !== null && p.pfs?.fl !== undefined && Number.isFinite(Number(p.pfs.fl))) {
        toeLevel = Number(p.pfs.fl);
        levelSource = 'Pre-Set';
      } else if (effectiveGl !== null && latestDepth !== null && latestDepth > 0) {
        toeLevel = Number((effectiveGl - latestDepth).toFixed(3));
        levelSource = '推算';
      }

      let calcTopLevel: number | null = null;
      if (toeLevel !== null && effectiveActLen !== null && effectiveActLen > 0) {
        calcTopLevel = Number((toeLevel + effectiveActLen).toFixed(3));
      } else if (p.pileTop !== null && p.pileTop !== undefined && Number.isFinite(Number(p.pileTop))) {
        calcTopLevel = Number((Number(p.pileTop) - dailyExtraHeadCutM).toFixed(3));
      } else if (p.fs?.top !== null && p.fs?.top !== undefined && Number.isFinite(Number(p.fs.top))) {
        calcTopLevel = Number((Number(p.fs.top) - dailyExtraHeadCutM).toFixed(3));
      } else if (p.pfs?.top !== null && p.pfs?.top !== undefined && Number.isFinite(Number(p.pfs.top))) {
        calcTopLevel = Number((Number(p.pfs.top) - dailyExtraHeadCutM).toFixed(3));
      }

      const measuredTopHistory = (topLevelHistoryMap[p.id] || []).filter((it) => it.type !== 'pipe');
      const latestMeasured = measuredTopHistory[0] || null;
      const calcTopSource = levelSource;
      const rawMeasuredTop = latestMeasured ? latestMeasured.topLevel : null;
      const postMeasureCutM = latestMeasured
        ? sumPostMeasureCutM(di?.dailyCuts, latestMeasured.date, latestMeasured.remark)
        : 0;
      const topLevel = latestMeasured
        ? Number((latestMeasured.topLevel - postMeasureCutM).toFixed(3))
        : calcTopLevel;
      const finalLevelSource: 'Final Set' | 'Pre-Set' | '推算' | '實測' | '' = latestMeasured
        ? '實測'
        : levelSource;
      const topLevelDate = latestMeasured ? latestMeasured.date : '';

      const origSetTop =
        p.fs?.top !== null && p.fs?.top !== undefined && Number.isFinite(Number(p.fs.top))
          ? Number(p.fs.top)
          : p.pfs?.top !== null && p.pfs?.top !== undefined && Number.isFinite(Number(p.pfs.top))
            ? Number(p.pfs.top)
            : null;
      const origSetLabel =
        p.fs?.top !== null && p.fs?.top !== undefined && Number.isFinite(Number(p.fs.top))
          ? 'Final Set'
          : p.pfs?.top !== null && p.pfs?.top !== undefined && Number.isFinite(Number(p.pfs.top))
            ? 'Pre-Set'
            : '';
      const headCutM =
        origSetTop !== null && topLevel !== null && origSetTop - topLevel >= 0.02
          ? Number((origSetTop - topLevel).toFixed(2))
          : 0;
      const cutOffNum =
        p.cutOff !== null && p.cutOff !== undefined && Number.isFinite(Number(p.cutOff))
          ? Number(p.cutOff)
          : null;
      const belowCutOff = Boolean(topLevel !== null && cutOffNum !== null && topLevel < cutOffNum - 0.0005);
      const cutOffShortfallM =
        belowCutOff && topLevel !== null && cutOffNum !== null
          ? Number((cutOffNum - topLevel).toFixed(2))
          : 0;

      return {
        ...p,
        baseStatus,
        mergedStatus,
        dailyInfo: di,
        upgradedByDaily,
        isDailyPendingSync,
        hasSummaryAsBuilt,
        topLevel,
        calcTopLevel,
        calcTopSource,
        topLevelDate,
        rawMeasuredTop,
        postMeasureCutM,
        measuredTopHistory,
        toeLevel,
        levelSource: finalLevelSource,
        origSetTop,
        origSetLabel,
        headCutM,
        dailyExtraHeadCutM,
        effectiveActLen,
        belowCutOff,
        cutOffShortfallM,
      };
    });
  }, [payload, dailyMap, summaryGenDate, summaryCutSerialSet, topLevelHistoryMap]);

  const zones = useMemo(() => {
    const s = new Set<string>();
    for (const p of mergedPiles) {
      if (p.zone && p.zone !== '未分區') s.add(p.zone);
    }
    return ['ALL', ...Array.from(s).sort()];
  }, [mergedPiles]);

  const kpi = useMemo(() => {
    const total = mergedPiles.length;
    const pbAll = mergedPiles.filter((p) => Boolean(p.pbCat));
    const pbRefusal = pbAll.filter((p) => !isN200Category(p.pbCat));
    const pbN200 = pbAll.filter((p) => isN200Category(p.pbCat));
    const pbDone = mergedPiles.filter(
      (p) =>
        Boolean(p.pbDone) ||
        p.mergedStatus === 'Prebore Completed' ||
        (statusOrd(p.mergedStatus) >= statusOrd('Driven H Setting Out Inspection Completed') &&
          (Boolean(p.pbCat) || p.pbAct !== null || Boolean(p.dailyInfo?.hasPreboreCompleted)))
    ).length;
    const asBuiltCnt = mergedPiles.filter(
      (p) => p.hasSummaryAsBuilt || Boolean(p.dailyInfo) || p.measuredTopHistory.length > 0
    ).length;
    const pendingSyncCnt = mergedPiles.filter((p) => p.isDailyPendingSync).length;
    const finalSetCnt = mergedPiles.filter((p) => p.mergedStatus === 'Final Set Completed').length;
    return { total, pbTotal: pbAll.length, pbRefusal: pbRefusal.length, pbN200: pbN200.length, pbDone, asBuiltCnt, pendingSyncCnt, finalSetCnt };
  }, [mergedPiles]);

  const filteredPiles = useMemo(() => {
    const q = search.trim().toUpperCase();
    return mergedPiles.filter((p) => {
      if (zoneFilter !== 'ALL' && p.zone !== zoneFilter) return false;
      if (subTab === 'prebore') {
        if (!p.pbCat) return false;
        const isDone =
          p.pbDone ||
          p.pbAct !== null ||
          p.mergedStatus === 'Prebore Completed' ||
          statusOrd(p.mergedStatus) >= statusOrd('Driven H Setting Out Inspection Completed') ||
          Boolean(p.dailyInfo?.hasPreboreCompleted);
        if (pbFilter === 'refusal' && isN200Category(p.pbCat)) return false;
        if (pbFilter === 'pilot' && !isN200Category(p.pbCat)) return false;
        if (pbFilter === 'done' && !isDone) return false;
        if (pbFilter === 'pending' && isDone) return false;
      } else if (subTab === 'asbuilt') {
        if (abFilter === 'records' && !p.hasSummaryAsBuilt && !p.dailyInfo && p.measuredTopHistory.length === 0) return false;
        if (abFilter === 'pending_sync' && !p.isDailyPendingSync) return false;
        if (abFilter === 'pb_done') {
          const isPbDone =
            p.pbDone ||
            p.mergedStatus === 'Prebore Completed' ||
            (statusOrd(p.mergedStatus) >= statusOrd('Driven H Setting Out Inspection Completed') &&
              (Boolean(p.pbCat) || p.pbAct !== null || Boolean(p.dailyInfo?.hasPreboreCompleted)));
          if (!isPbDone) return false;
        }
        if (abFilter === 'driving' && p.mergedStatus !== 'Driven H Commenced') return false;
        if (abFilter === 'preset' && p.mergedStatus !== 'Pre-Set Pass') return false;
        if (abFilter === 'final' && p.mergedStatus !== 'Final Set Completed') return false;
      }

      if (q) {
        const hitId = p.id.toUpperCase().includes(q);
        const hitZone = (p.zone || '').toUpperCase().includes(q);
        const hitRem = (p.remark || '').toUpperCase().includes(q);
        const hitSec = (p.sections || []).some(
          (s) => (s.serial || '').toUpperCase().includes(q) || (s.heat || '').toUpperCase().includes(q)
        );
        const hitMachine = (p.dailyInfo?.machine || '').toUpperCase().includes(q);
        if (!hitId && !hitZone && !hitRem && !hitSec && !hitMachine) return false;
      }
      return true;
    });
  }, [mergedPiles, subTab, zoneFilter, pbFilter, abFilter, search]);

  const displayedPiles = filteredPiles.slice(0, visibleCount);

  useEffect(() => {
    const rawExplicit = String(focusPileId || '').trim();
    const rawTarget = rawExplicit || coldDeepLinkTargetRef.current;
    if (!rawTarget) return;
    if (rawExplicit && initialSubTab && subTab !== initialSubTab) return;

    const focusKey = rawExplicit
      ? `focus:${focusNonce ?? 0}:${subTab}:${rawTarget}`
      : `cold:${subTab}:${rawTarget}`;
    if (handledFocusKeyRef.current === focusKey) return;

    if (subTab === 'stock') {
      if (stockItems.length === 0) return;
      const targetUpper = rawTarget.toUpperCase();
      const targetNorm = normalizeSerial(rawTarget);
      const rawMatch = stockItems.find(
        (it) => normalizeSerial(it.serial) === targetNorm || it.serial.trim().toUpperCase() === targetUpper
      );
      if (!rawMatch) {
        if (!rawExplicit) handledFocusKeyRef.current = focusKey;
        return;
      }
      const idx = stockComputed.mergedStock.findIndex((it) => it.serial === rawMatch.serial);
      if (idx === -1) {
        let bypassed = false;
        if (stockFilter !== 'all') {
          setStockFilter('all');
          bypassed = true;
        }
        if (stockPrefix !== 'all') {
          setStockPrefix('all');
          bypassed = true;
        }
        if (bypassed) {
          preserveSliceOnFocusRef.current = true;
        } else {
          handledFocusKeyRef.current = focusKey;
        }
        return;
      }
      if (idx >= stockVisibleCount) {
        setStockVisibleCount(Math.max(100, idx + 20));
      }
      setExpandedId(rawMatch.serial);
      pendingScrollTargetRef.current = `stock:${normalizeSerial(rawMatch.serial)}`;
      handledFocusKeyRef.current = focusKey;
      coldDeepLinkTargetRef.current = '';
      return;
    }

    if (subTab === 'pipe') {
      if (!pipePayload) return;
      const targetNorm = normPileId(rawTarget);
      const rawMatch = pipeComputed.filtered.find((r) => {
        if (normPileId(r.id) === targetNorm) return true;
        if (r.cadAlias && normPileId(r.cadAlias) === targetNorm) return true;
        return Array.isArray(r.aliases) && r.aliases.some((al) => normPileId(al) === targetNorm);
      });
      if (!rawMatch) {
        const existsInAll = (pipePayload.piles || []).some((r) => {
          if (normPileId(r.id) === targetNorm) return true;
          if (r.cadAlias && normPileId(r.cadAlias) === targetNorm) return true;
          return Array.isArray(r.aliases) && r.aliases.some((al) => normPileId(al) === targetNorm);
        });
        if (!existsInAll) {
          if (!rawExplicit) handledFocusKeyRef.current = focusKey;
          return;
        }
        let bypassed = false;
        if (pipeAreaFilter !== 'ALL') {
          setPipeAreaFilter('ALL');
          bypassed = true;
        }
        if (pipeStatusFilter !== 'ALL') {
          setPipeStatusFilter('ALL');
          bypassed = true;
        }
        if (bypassed) {
          preserveSliceOnFocusRef.current = true;
        } else {
          handledFocusKeyRef.current = focusKey;
        }
        return;
      }
      const idx = pipeComputed.filtered.findIndex((r) => r.id === rawMatch.id);
      if (idx >= pipeVisibleCount) {
        setPipeVisibleCount(Math.max(80, idx + 20));
      }
      setExpandedId(rawMatch.id);
      pendingScrollTargetRef.current = `pipe:${normPileId(rawMatch.id)}`;
      handledFocusKeyRef.current = focusKey;
      coldDeepLinkTargetRef.current = '';
      return;
    }

    if (!payload) return;
    const targetNorm = normPileId(rawTarget);
    const baseMatch = mergedPiles.find((p) => normPileId(p.id) === targetNorm);
    if (!baseMatch) {
      if (!rawExplicit) handledFocusKeyRef.current = focusKey;
      return;
    }
    if (subTab === 'prebore' && !baseMatch.pbCat) {
      handledFocusKeyRef.current = focusKey;
      return;
    }

    const idx = filteredPiles.findIndex((p) => p.id === baseMatch.id);
    if (idx === -1) {
      let bypassed = false;
      if (zoneFilter !== 'ALL') {
        setZoneFilter('ALL');
        bypassed = true;
      }
      if (subTab === 'prebore' && pbFilter !== 'all') {
        setPbFilter('all');
        bypassed = true;
      }
      if (subTab === 'asbuilt' && abFilter !== 'all') {
        setAbFilter('all');
        bypassed = true;
      }
      if (bypassed) {
        preserveSliceOnFocusRef.current = true;
      } else {
        handledFocusKeyRef.current = focusKey;
      }
      return;
    }

    if (idx >= visibleCount) {
      setVisibleCount(Math.max(PAGE_BATCH, idx + 20));
    }
    setExpandedId(baseMatch.id);
    pendingScrollTargetRef.current = `pile:${normPileId(baseMatch.id)}`;
    handledFocusKeyRef.current = focusKey;
    coldDeepLinkTargetRef.current = '';
  }, [
    focusPileId,
    focusNonce,
    initialSubTab,
    subTab,
    payload,
    pipePayload,
    stockItems,
    mergedPiles,
    filteredPiles,
    stockComputed.mergedStock,
    pipeComputed.filtered,
    zoneFilter,
    pbFilter,
    abFilter,
    stockFilter,
    stockPrefix,
    pipeAreaFilter,
    pipeStatusFilter,
    visibleCount,
    stockVisibleCount,
    pipeVisibleCount,
  ]);

  useEffect(() => {
    const domKey = pendingScrollTargetRef.current;
    if (!domKey || typeof document === 'undefined') return;
    let cancelled = false;
    let timerId: number | undefined;
    const tryScroll = () => {
      if (cancelled) return false;
      const el = document.querySelector(`[data-schedule-item-id="${domKey}"]`);
      if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
        (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        pendingScrollTargetRef.current = '';
        return true;
      }
      return false;
    };
    const rafId = window.requestAnimationFrame(() => {
      if (!tryScroll()) {
        timerId = window.setTimeout(() => {
          tryScroll();
        }, 80);
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [expandedId, subTab, visibleCount, stockVisibleCount, pipeVisibleCount, viewMode, focusNonce, focusPileId]);

  const hasMoreItems =
    subTab === 'pipe'
      ? false
      : subTab === 'stock'
        ? stockVisibleCount < stockComputed.mergedStock.length
        : visibleCount < filteredPiles.length;

  useEffect(() => {
    if (!hasMoreItems) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          if (subTab === 'stock') {
            setStockVisibleCount((n) => n + 100);
          } else {
            setVisibleCount((n) => n + 80);
          }
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreItems, subTab, stockVisibleCount, visibleCount]);

  const copySummary = (p: MergedPileItem) => {
    const parts = [
      p.id,
      `Zone ${p.zone || '-'}`,
      p.mergedStatus,
      p.pbCat ? `PB ${formatPbCatLabel(p.pbCat)} 目標底 ${p.pbTent ?? '-'} mPD` : '無須 Pre-bore',
      p.actLen !== null && p.actLen !== undefined ? `實打 ${p.actLen}m` : `預估 ${p.estLen ?? '-'}m`,
    ];
    if (p.dailyInfo) {
      parts.push(`Daily ${p.dailyInfo.date} ${p.dailyInfo.machine || '-'} ${fmtDepthRange(p.dailyInfo)}`);
    }
    const text = parts.join(' | ');
    navigator.clipboard?.writeText(text).catch(() => undefined);
    onShowToast(`已複製 ${p.id} 摘要`);
  };

  const copyShareLink = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'schedule');
      url.searchParams.set('sub', subTab);
      navigator.clipboard?.writeText(url.toString()).catch(() => undefined);
      setCopiedLink(true);
      onShowToast('已複製前線查數連結');
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onShowToast('複製連結失敗');
    }
  };

  const renderStatusBadge = (st: string) => {
    const sty = STATUS_STYLE[st] || STATUS_STYLE['Pending Driving'];
    return (
      <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${sty.bg} ${sty.text} ${sty.border}`}>
        {sty.label}
      </span>
    );
  };

  const getPileLinks = (pileId: string): PileRecordLinkGroup | null => {
    const pid = normPileId(pileId);
    return recordLinks?.piles?.[pid] || null;
  };

  const renderRecordLinkBadges = (pileId: string, stopPropagation = false) => {
    const grp = getPileLinks(pileId);
    if (!grp) return null;
    const kinds: Array<{ key: keyof PileRecordLinkGroup; short: string; full: string; cls: string }> = [
      { key: 'bc', short: 'BC', full: 'Blow Count', cls: 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' },
      { key: 'pfs', short: 'Pre-Set', full: 'Pre-Final Set', cls: 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100' },
      { key: 'fs', short: 'Final', full: 'Final Set', cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100' },
      { key: 'pda', short: 'PDA', full: 'PDA Set', cls: 'border-purple-300 bg-purple-50 text-purple-900 hover:bg-purple-100' },
    ];
    const active = kinds.filter((k) => Array.isArray(grp[k.key]) && (grp[k.key] as PileRecordLinkItem[]).length > 0);
    if (active.length === 0) return null;
    return (
      <div
        className="flex flex-wrap items-center gap-1"
        onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      >
        {active.map((k) => {
          const arr = grp[k.key] as PileRecordLinkItem[];
          if (arr.length === 1) {
            return (
              <a
                key={k.key}
                href={arr[0].url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${k.full} · ${arr[0].name}`}
                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-extrabold transition ${k.cls}`}
              >
                {k.short}
              </a>
            );
          }
          const badgeKey = `${normPileId(pileId)}:${k.key}`;
          const openNow = expandedLinkBadge === badgeKey;
          return (
            <button
              key={k.key}
              type="button"
              onClick={() => setExpandedLinkBadge(openNow ? null : badgeKey)}
              className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-extrabold transition cursor-pointer ${k.cls}`}
            >
              {k.short} {arr.length}
            </button>
          );
        })}
      </div>
    );
  };

  const renderExpandedBadgeList = (pileId: string) => {
    const pid = normPileId(pileId);
    if (!expandedLinkBadge || !expandedLinkBadge.startsWith(`${pid}:`)) return null;
    const key = expandedLinkBadge.split(':')[1] as keyof PileRecordLinkGroup;
    const arr = getPileLinks(pileId)?.[key];
    if (!Array.isArray(arr) || arr.length <= 1) return null;
    return (
      <div
        className="mt-1.5 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-2"
        onClick={(e) => e.stopPropagation()}
      >
        {arr.map((it) => (
          <a
            key={it.id}
            href={it.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[10.5px] font-bold text-sky-900 hover:bg-sky-100"
          >
            <FileText className="h-3 w-3" />
            <span>{it.label || it.name}</span>
          </a>
        ))}
      </div>
    );
  };

  const renderExpandedDriveLinksCard = (pileId: string) => {
    const grp = getPileLinks(pileId);
    if (!grp) return null;
    const kinds: Array<{ key: keyof PileRecordLinkGroup; label: string; cls: string }> = [
      { key: 'bc', label: 'Blow Count', cls: 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' },
      { key: 'pfs', label: 'Pre-Final Set', cls: 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100' },
      { key: 'fs', label: 'Final Set', cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100' },
      { key: 'pda', label: 'PDA Set', cls: 'border-purple-300 bg-purple-50 text-purple-900 hover:bg-purple-100' },
    ];
    const sections = kinds
      .map((k) => ({ ...k, items: Array.isArray(grp[k.key]) ? (grp[k.key] as PileRecordLinkItem[]) : [] }))
      .filter((k) => k.items.length > 0);
    if (sections.length === 0) return null;
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="font-extrabold text-amber-950">Google Drive 原始紀錄 PDF</div>
          {recordLinks?.generatedAtHkt && (
            <span className="text-[10.5px] font-semibold text-amber-800">{recordLinks.generatedAtHkt}</span>
          )}
        </div>
        <div className="space-y-2">
          {sections.map((sec) => (
            <div key={sec.key}>
              <div className="mb-1 text-[10.5px] font-extrabold text-slate-600">
                {sec.label} · {sec.items.length} 份
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sec.items.map((it) => (
                  <a
                    key={it.id}
                    href={it.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={it.name}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${sec.cls}`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>{it.label || it.name}</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderSourceBadges = (p: MergedPileItem) => (
    <div className="flex flex-wrap items-center gap-1">
      {p.hasSummaryAsBuilt && (
        <span className="inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
          總表已核實
        </span>
      )}
      {p.isDailyPendingSync && (
        <span className="inline-flex items-center rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
          Daily 最新待入表
        </span>
      )}
      {!p.hasSummaryAsBuilt && !p.isDailyPendingSync && p.dailyInfo && (
        <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
          已連 Daily
        </span>
      )}
    </div>
  );

  const renderPreboreCalculator = (p: MergedPileItem) => {
    const effectiveGl = p.dailyInfo?.measuredGl ?? p.gl ?? null;
    const glStr = calcGlMap[p.id] !== undefined ? calcGlMap[p.id] : effectiveGl !== null && effectiveGl !== undefined ? String(effectiveGl) : '';
    const stickStr = calcStickUpMap[p.id] !== undefined ? calcStickUpMap[p.id] : '0';
    const glVal = parseFloat(glStr);
    const stickVal = parseFloat(stickStr);
    const hasTent = p.pbTent !== null && p.pbTent !== undefined && Number.isFinite(p.pbTent);
    const validGl = Number.isFinite(glVal);
    const validStick = Number.isFinite(stickVal) ? stickVal : 0;
    const groundDepth = hasTent && validGl ? glVal - (p.pbTent as number) : null;
    const casingDepth = groundDepth !== null ? groundDepth + validStick : null;

    return (
      <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-violet-950">預鑽深即時計數機</div>
          <div className="text-[11px] font-bold text-violet-800">
            目標底標高：{hasTent ? `${fmtNum(p.pbTent)} mPD` : '未入表'}
          </div>
        </div>
        {!hasTent ? (
          <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-bold text-amber-900">
            未有目標預鑽底標高，請查核最新預鑽表，系統嚴禁自動推算。
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="block">
              <span className="text-[10px] font-bold text-violet-900">實測地面 GL mPD</span>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={glStr}
                onChange={(e) => setCalcGlMap((prev) => ({ ...prev, [p.id]: e.target.value }))}
                placeholder="例如 26.50"
                className="mt-0.5 w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 outline-none focus:border-violet-600"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-bold text-violet-900">護筒高出地面 m</span>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={stickStr}
                onChange={(e) => setCalcStickUpMap((prev) => ({ ...prev, [p.id]: e.target.value }))}
                placeholder="0"
                className="mt-0.5 w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 outline-none focus:border-violet-600"
              />
            </label>
            <div className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5">
              <div className="text-[10px] font-bold text-slate-500">地面數 m</div>
              <div className="mt-0.5 font-mono text-base font-extrabold text-violet-800">
                {groundDepth !== null ? groundDepth.toFixed(2) : '-'}
              </div>
            </div>
            <div className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5">
              <div className="text-[10px] font-bold text-slate-500">由護筒頂起計 m</div>
              <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                {casingDepth !== null ? casingDepth.toFixed(2) : '-'}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderExpandedDetails = (p: MergedPileItem) => (
    <div className="space-y-3 border-t border-slate-200 bg-[#F9FBF9] p-3 text-xs text-slate-700">
      {subTab === 'prebore' ? renderPreboreCalculator(p) : null}

      {p.dailyInfo && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold text-sky-900">Daily Report 即時同步紀錄</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${p.dailyInfo.source === '今日草稿' ? 'bg-amber-600' : 'bg-sky-600'}`}>
              {p.dailyInfo.source}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><span className="text-slate-500">日期：</span><strong className="font-mono">{p.dailyInfo.date || '-'}</strong></div>
            <div><span className="text-slate-500">工種：</span><strong>{p.dailyInfo.section}</strong></div>
            {p.dailyInfo.rawStatus === 'setting_out' ? (
              <div><span className="text-slate-500">收點日期：</span><strong className="font-mono">{p.dailyInfo.settingOutDate || p.dailyInfo.date || '-'}</strong></div>
            ) : (
              <div><span className="text-slate-500">機號：</span><strong className="font-mono">{p.dailyInfo.machine || '-'}</strong></div>
            )}
            {p.dailyInfo.measuredGl !== null && p.dailyInfo.measuredGl !== undefined ? (
              <div><span className="text-slate-500">實測 GL：</span><strong className="font-mono">{`${p.dailyInfo.measuredGl >= 0 ? '+' : ''}${p.dailyInfo.measuredGl.toFixed(3)} mPD`}</strong></div>
            ) : (
              <div><span className="text-slate-500">深度：</span><strong className="font-mono">{fmtDepthRange(p.dailyInfo)}</strong></div>
            )}
          </div>
        </div>
      )}

      {renderExpandedDriveLinksCard(p.id)}

      {renderExpandedDriveLinksCard(p.id)}

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1.5 font-extrabold text-slate-900">設計資料與座標</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
            <span className="text-slate-500">Zone</span><span>{p.zone || '-'}</span>
            <span className="text-slate-500">Size</span><span>{p.size || '-'}</span>
            <span className="text-slate-500">Cut-off / TFL</span><span>{fmtNum(p.cutOff)} / {fmtNum(p.tfl)} mPD</span>
            <span className="text-slate-500">Est. / Actual</span><span>{fmtNum(p.estLen)} / {fmtNum(p.effectiveActLen ?? p.actLen)} m</span>
            {(p.topLevel !== null || p.toeLevel !== null) && (
              <>
                <span className="text-slate-500">Pile Top</span>
                <span className={`font-bold ${p.belowCutOff ? 'text-rose-700' : 'text-teal-900'}`}>
                  {p.topLevel !== null ? `${p.topLevel >= 0 ? '+' : ''}${p.topLevel.toFixed(3)} mPD` : '-'}
                  {p.levelSource ? ` · ${isEn && p.levelSource === '實測' ? 'Measured' : p.levelSource}` : ''}
                  {p.topLevelDate ? ` ${p.topLevelDate}` : ''}
                  {p.postMeasureCutM > 0 ? (isEn ? ` · -${p.postMeasureCutM.toFixed(2)}m Cut` : ` · 斬頭 -${p.postMeasureCutM.toFixed(2)}m`) : ''}
                </span>
                {p.postMeasureCutM > 0 && p.rawMeasuredTop !== null && (
                  <>
                    <span className="text-slate-500">{isEn ? 'Measured Ref.' : '斬前實測值'}</span>
                    <span className="text-amber-800 font-bold">
                      {`${p.rawMeasuredTop >= 0 ? '+' : ''}${p.rawMeasuredTop.toFixed(3)} mPD · ${p.topLevelDate}`}
                      {isEn ? ` · Post-cut -${p.postMeasureCutM.toFixed(2)}m` : ` · 其後斬頭 -${p.postMeasureCutM.toFixed(2)}m`}
                    </span>
                  </>
                )}
                {p.measuredTopHistory.length > 0 && p.calcTopLevel !== null && (
                  <>
                    <span className="text-slate-500">{isEn ? 'Orig. Calc Top' : '原推算 Top'}</span>
                    <span className="text-slate-600">
                      {`${p.calcTopLevel >= 0 ? '+' : ''}${p.calcTopLevel.toFixed(3)} mPD`}
                      {p.calcTopSource ? ` · ${p.calcTopSource}` : ''}
                    </span>
                  </>
                )}
                {p.belowCutOff && (
                  <>
                    <span className="text-rose-700 font-bold">{isEn ? 'Cut-off Alert' : 'Cut-off 警示'}</span>
                    <span className="font-bold text-rose-700">
                      {isEn
                        ? `Below Cut-off ${fmtNum(p.cutOff)} mPD by ${p.cutOffShortfallM.toFixed(2)}m`
                        : `低於 Cut-off ${fmtNum(p.cutOff)} mPD，不足 ${p.cutOffShortfallM.toFixed(2)}m`}
                    </span>
                  </>
                )}
                <span className="text-slate-500">Pile Toe</span>
                <span className="font-bold text-teal-900">
                  {p.toeLevel !== null ? `${p.toeLevel >= 0 ? '+' : ''}${p.toeLevel.toFixed(3)} mPD` : '-'}
                  {p.calcTopSource ? ` · ${p.calcTopSource}` : p.levelSource && p.levelSource !== '實測' ? ` · ${p.levelSource}` : ''}
                </span>
                {p.measuredTopHistory.length > 0 && (
                  <>
                    <span className="text-slate-500">{isEn ? 'Top Level Log' : 'Top Level 歷史'}</span>
                    <div className="space-y-0.5">
                      {p.postMeasureCutM > 0 && p.topLevel !== null && (
                        <div className="font-bold text-amber-800">
                          {isEn
                            ? `Current Post-Cut · ${p.topLevel >= 0 ? '+' : ''}${p.topLevel.toFixed(3)} mPD · -${p.postMeasureCutM.toFixed(2)}m`
                            : `斬工字後現頂 · ${p.topLevel >= 0 ? '+' : ''}${p.topLevel.toFixed(3)} mPD · 扣減 ${p.postMeasureCutM.toFixed(2)}m`}
                        </div>
                      )}
                      {p.measuredTopHistory.map((item, idx) => (
                        <div key={`${item.date}-${item.topLevelText}-${idx}`} className={idx === 0 ? 'font-bold text-sky-900' : 'text-slate-600'}>
                          {item.date} · {item.topLevelText} mPD
                          {idx === 0 ? (isEn ? ' · Latest' : ' · 最新') : ''}
                          {item.remark ? ` · ${item.remark}` : ''}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
            {p.headCutM > 0 && (
              <>
                <span className="text-slate-500">斬樁頭對照</span>
                <span className="font-bold text-amber-800">
                  原 {p.origSetLabel} {p.origSetTop !== null ? `${p.origSetTop >= 0 ? '+' : ''}${p.origSetTop.toFixed(3)}` : '-'} · 已斬頭 {p.headCutM.toFixed(2)}m
                </span>
              </>
            )}
            {p.dailyExtraHeadCutM > 0 && (
              <>
                <span className="text-slate-500">Daily 斬頭</span>
                <span className="font-bold text-amber-800">-{p.dailyExtraHeadCutM.toFixed(2)}m</span>
              </>
            )}
            <span className="text-slate-500">Ground G.L.</span>
            <span>
              {p.dailyInfo?.measuredGl !== null && p.dailyInfo?.measuredGl !== undefined
                ? `${p.dailyInfo.measuredGl >= 0 ? '+' : ''}${p.dailyInfo.measuredGl.toFixed(3)} mPD · Daily`
                : `${fmtNum(p.gl)} mPD`}
            </span>
            <span className="text-slate-500">Bedrock / Shoe</span><span>{p.bedrockCat || '-'} / {p.shoe || 'N'}</span>
            <span className="text-slate-500">HK1980 E / N</span><span>{fmtNum(p.e)} / {fmtNum(p.n)}</span>
            <span className="text-slate-500">Setting Out</span><span>{p.settingOut || p.dailyInfo?.settingOutDate || '-'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1.5 font-extrabold text-slate-900">預鑽及收鎚紀錄</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
            <span className="text-slate-500">Pre-bore 類別</span><span>{formatPbCatLabel(p.pbCat)}</span>
            <span className="text-slate-500">目標底標高</span><span>{fmtNum(p.pbTent)} mPD</span>
            <span className="text-slate-500">實鑽底標高</span><span>{fmtNum(p.pbAct)} mPD</span>
            <span className="text-slate-500">Rockhead / 入岩</span><span>{fmtNum(p.rockhead)} / {fmtNum(p.rockLen)} m</span>
            <span className="text-slate-500">Pre-Final Set</span>
            <span>{p.pfs ? `${p.pfs.date || '-'} · Set ${p.pfs.set ?? '-'}mm · FL ${p.pfs.fl ?? '-'}mPD` : '未做'}</span>
            <span className="text-slate-500">Final Set</span>
            <span>{p.fs ? `${p.fs.date || '-'} · Set ${p.fs.set ?? '-'}mm · FL ${p.fs.fl ?? '-'}mPD` : '待做'}</span>
          </div>
        </div>
      </div>

      {((p.sections && p.sections.length > 0) || (p.welds && p.welds.length > 0)) && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-1.5 font-extrabold text-slate-900">工字樁節數 H1–H4</div>
            {p.sections && p.sections.length > 0 ? (
              <div className="space-y-1 font-mono text-[11px]">
                {p.sections.map((s) => (
                  <div key={s.sec} className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 pb-1 last:border-b-0 last:pb-0">
                    <span className="font-bold text-slate-900">{s.sec} · {s.serial || '-'}</span>
                    <span className="text-slate-600">{s.len ?? '-'}m · {s.date || '-'} · {s.heat || '-'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">未有工字打進紀錄</div>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-1.5 font-extrabold text-slate-900">焊口及驗焊紀錄 J1–J3</div>
            {p.welds && p.welds.length > 0 ? (
              <div className="space-y-1 font-mono text-[11px]">
                {p.welds.map((w) => (
                  <div key={w.joint} className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 pb-1 last:border-b-0 last:pb-0">
                    <span className="font-bold text-slate-900">{w.joint} · 焊工 {w.welder || '-'}</span>
                    <span className="text-slate-600">焊 {w.date || '-'} · 驗 {w.testDate || '待驗'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-slate-400">未有焊口紀錄</div>
            )}
          </div>
        </div>
      )}

      {subTab !== 'prebore' && p.pbCat ? renderPreboreCalculator(p) : null}

      {p.remark && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1 font-extrabold text-slate-900">備註 Remark</div>
          <div className="whitespace-pre-wrap text-[11.5px] leading-relaxed text-slate-700">{p.remark}</div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <a
          href={getPileMapUrl(p.id)}
          onClick={openPileMapFromGas}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0D253D] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800"
        >
          <Layers className="h-3.5 w-3.5 text-sky-300" />
          地圖定位
        </a>
        <button
          type="button"
          onClick={() => copySummary(p)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-[#F7FAF8] cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5" />
          複製摘要
        </button>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#D2D9D4] bg-white p-10 text-center shadow-2xs">
        <RefreshCw className="mx-auto h-6 w-6 animate-spin text-slate-400" />
        <div className="mt-2 text-sm font-bold text-slate-700">正在載入 Site 2 總表與 As-built 紀錄...</div>
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <div className="text-sm font-bold text-rose-900">{error || '未能載入總表資料'}</div>
        <button
          type="button"
          onClick={() => void loadSchedules(true)}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重試載入
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-10">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D2D9D4] bg-white p-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500">{isEn ? 'Baseline Driven H-Piles' : '總表基準樁數'}</div>
          <div className="mt-0.5 tabular-nums text-xl font-extrabold text-slate-900">{kpi.total}{isEn ? '' : ' 支'}</div>
          <div className="mt-0.5 truncate text-[10.5px] text-slate-500">{payload.generatedAt}</div>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-violet-800">{isEn ? 'Pre-boring Done / Total' : 'Pre-boring 完成 / 總數'}</div>
          <div className="mt-0.5 tabular-nums text-xl font-extrabold text-violet-950">{kpi.pbDone} / {kpi.pbTotal}</div>
          <div className="mt-0.5 text-[10.5px] font-medium text-violet-700">Refusal {kpi.pbRefusal} · N200 {kpi.pbN200}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-emerald-800">{isEn ? 'As-built Recorded' : 'As-built 有紀錄樁'}</div>
          <div className="mt-0.5 tabular-nums text-xl font-extrabold text-emerald-950">{kpi.asBuiltCnt}{isEn ? '' : ' 支'}</div>
          <div className="mt-0.5 text-[10.5px] font-medium text-emerald-700">Final Set {kpi.finalSetCnt}{isEn ? '' : ' 支'}</div>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-sky-800">{isEn ? 'Daily Pending Summary' : 'Daily 最新待入表'}</div>
          <div className="mt-0.5 tabular-nums text-xl font-extrabold text-sky-950">{kpi.pendingSyncCnt}{isEn ? '' : ' 支'}</div>
          <div className="mt-0.5 truncate text-[10.5px] font-medium text-sky-700">{payload.workbook}</div>
        </div>
      </div>

      {/* Main controls card */}
      <div className="rounded-2xl border border-[#D2D9D4] bg-white p-3 shadow-2xs lg:p-4">
        {/* Sub-tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 sm:grid-cols-5">
          {(
            [
              { key: 'prebore', label: 'Pre-boring Schedule', short: 'Pre-boring' },
              { key: 'piling', label: 'Piling Schedule', short: 'Piling' },
              { key: 'asbuilt', label: 'As-built Record', short: 'As-built' },
              { key: 'stock', label: isEn ? `H-Pile Stock ${stockItems.length}` : `工字庫存 ${stockItems.length}`, short: isEn ? 'Stock' : '工字庫存' },
              { key: 'pipe', label: `Pipe Pile ${pipeComputed.total || 383}`, short: 'Pipe Pile' },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => switchSubTab(t.key)}
              className={`min-h-10 rounded-lg px-2 py-1.5 text-xs font-extrabold transition cursor-pointer sm:text-sm ${
                subTab === t.key
                  ? 'bg-[#0D253D] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <span className="sm:hidden">{t.short}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        {/* Search + actions */}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              inputMode="search"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={
                subTab === 'pipe'
                  ? isEn
                    ? 'Search PPA1001, alias PPB7001, Wall B6, or Area 2B'
                    : '搜尋管樁 PPA1001、別名 PPB7001、Wall B6 或 Area 2B'
                  : isEn
                    ? 'Search pile AP534, serial B0074, rig LS488, or remark'
                    : '搜尋樁號 AP534、編號 B0074、機號 LS488 或備註'
              }
              className="h-10 w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-14 text-sm font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {isEn ? 'Clear' : '清除'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'cards' ? 'table' : 'cards'))}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-[#F7FAF8] cursor-pointer"
            >
              {viewMode === 'cards' ? (isEn ? 'Table View' : '切換表格') : isEn ? 'Card View' : '切換卡片'}
            </button>
            <button
              type="button"
              onClick={copyShareLink}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              {isEn ? 'Copy Link' : '複製查數連結'}
            </button>
            <button
              type="button"
              onClick={() => void loadSchedules(true)}
              title={isEn ? 'Reload latest schedules' : '重新讀取最新總表'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-[#F7FAF8] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Official PDF Quick Open Bar */}
        {subTab === 'piling' && docsManifest && (docsManifest.pilingSchedules.length > 0 || (docsManifest.layoutPlans && docsManifest.layoutPlans.length > 0)) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-950">
              <FileText className="h-3.5 w-3.5 text-sky-700" />
              {isEn ? 'Official PDFs:' : '正式圖紙 PDF：'}
            </span>
            {docsManifest.layoutPlans?.map((d) => (
              <a
                key={d.id}
                href={resolveDocAssetUrl(d.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-lg border border-sky-700 bg-sky-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-sky-800"
              >
                {d.zone} Layout Plan {d.pages > 1 ? 'Merged' : d.skRange}
              </a>
            ))}
            {docsManifest.pilingSchedules.map((d) => (
              <a
                key={d.id}
                href={resolveDocAssetUrl(d.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-sky-900 hover:bg-sky-100"
              >
                {d.zone} {d.issueNo} · {d.date}
              </a>
            ))}
            {onOpenDocsLibrary && (
              <button
                type="button"
                onClick={onOpenDocsLibrary}
                className="ml-auto inline-flex items-center rounded-lg bg-[#0D253D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                {isEn ? 'All Drawings & Sheets' : '全部圖紙及單張'}
              </button>
            )}
          </div>
        )}

        {subTab === 'prebore' && docsManifest && docsManifest.preboreSchedules.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-950">
              <FileText className="h-3.5 w-3.5 text-amber-700" />
              {isEn ? 'Official Pre-boring PDFs:' : '正式 Pre-boring Schedule PDF：'}
            </span>
            {docsManifest.preboreSchedules.map((d) => (
              <a
                key={d.id}
                href={resolveDocAssetUrl(d.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100"
              >
                {d.zone} {d.rev} · {d.date}
              </a>
            ))}
            {onOpenDocsLibrary && (
              <button
                type="button"
                onClick={onOpenDocsLibrary}
                className="ml-auto inline-flex items-center rounded-lg bg-[#0D253D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                {isEn ? 'Browse PDFs' : '瀏覽圖紙庫'}
              </button>
            )}
          </div>
        )}

        {/* Sub-tab filters */}
        {subTab === 'prebore' && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(
              [
                { k: 'all', label: isEn ? 'All Pre-bore' : '全部預鑽' },
                { k: 'refusal', label: 'Refusal' },
                { k: 'pilot', label: 'N200' },
                { k: 'pending', label: isEn ? 'Pending' : '未完成' },
                { k: 'done', label: isEn ? 'Completed' : '已完成' },
              ] as const
            ).map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => {
                  clearFocusState();
                  setPbFilter(f.k);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                  pbFilter === f.k
                    ? 'border-violet-700 bg-violet-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {subTab === 'asbuilt' && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { k: 'records', label: isEn ? 'With Records' : '有紀錄' },
                  { k: 'pending_sync', label: isEn ? 'Daily Pending' : 'Daily 待入表' },
                  { k: 'pb_done', label: isEn ? 'Pre-bore Done' : 'Pre-bore 完成' },
                  { k: 'driving', label: isEn ? 'Driving' : '打樁中' },
                  { k: 'preset', label: 'Pre-Set Pass' },
                  { k: 'final', label: 'Final Set' },
                  { k: 'all', label: isEn ? 'All 1543' : '全部 1543' },
                ] as const
              ).map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => {
                    clearFocusState();
                    setAbFilter(f.k);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    abFilter === f.k
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => handleExportTopLevelCsv('driven')}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-900 hover:bg-sky-100 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              {isEn ? 'Export Top Level CSV' : '匯出 Top Level 歷史 CSV'}
            </button>
          </div>
        )}

        {subTab === 'stock' && (
          <div className="mt-2.5 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500">{isEn ? 'Serial Prefix:' : 'Serial 字頭：'}</span>
              {(
                [
                  { k: 'all', label: isEn ? `All ${stockItems.length}` : `全部字頭 ${stockItems.length}` },
                  { k: 'B', label: isEn ? `Prefix B · Site 2 ${stockComputed.bCount}` : `B 字頭 · Site 2 ${stockComputed.bCount}` },
                  { k: 'A', label: isEn ? `Prefix A ${stockComputed.aCount}` : `A 字頭 ${stockComputed.aCount}` },
                ] as const
              ).map((pf) => (
                <button
                  key={pf.k}
                  type="button"
                  onClick={() => {
                    clearFocusState();
                    setStockPrefix(pf.k);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                    stockPrefix === pf.k
                      ? pf.k === 'B'
                        ? 'border-sky-700 bg-sky-700 text-white'
                        : 'border-slate-900 bg-[#0D253D] text-white'
                      : pf.k === 'B'
                        ? 'border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {pf.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStockSort((s) => (s === 'B_FIRST' ? 'A_FIRST' : 'B_FIRST'))}
                className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#D2D9D4] bg-white px-3 py-1 text-xs font-extrabold text-slate-800 hover:bg-[#F7FAF8] cursor-pointer"
              >
                {stockSort === 'B_FIRST'
                  ? isEn
                    ? 'Sort: B Prefix First'
                    : '排序：B 字頭優先'
                  : isEn
                    ? 'Sort: A Prefix First'
                    : '排序：A 字頭優先'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
            {(
              [
                { k: 'all', label: isEn ? 'All H-Piles' : '全部工字' },
                { k: 'available', label: isEn ? 'Available' : '可用庫存' },
                { k: 'used', label: isEn ? 'Installed' : '已用落樁' },
                { k: 'bitumen', label: isEn ? 'Bitumen QC' : '已收黑油' },
                { k: 'shoe', label: isEn ? 'Pile Shoe QC' : '已收樁咀' },
                { k: 'offcut', label: isEn ? 'Offcut' : '斬工字餘料' },
                { k: 'sample', label: isEn ? `Sample -2m ${stockComputed.sampleCount}` : `取樣 -2m ${stockComputed.sampleCount}` },
              ] as const
            ).map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => {
                  clearFocusState();
                  setStockFilter(f.k);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                  stockFilter === f.k
                    ? f.k === 'shoe'
                      ? 'border-indigo-700 bg-indigo-700 text-white'
                      : f.k === 'sample'
                        ? 'border-purple-700 bg-purple-700 text-white'
                        : 'border-teal-700 bg-teal-700 text-white'
                    : f.k === 'sample'
                      ? 'border-purple-200 bg-purple-50 text-purple-900 hover:bg-purple-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
            {stockComputed.conflictCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearFocusState();
                  setStockFilter('conflict');
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                  stockFilter === 'conflict'
                    ? 'border-rose-700 bg-rose-700 text-white'
                    : 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                }`}
              >
                <TriangleAlert className="h-3 w-3" />
                QC 衝突 {stockComputed.conflictCount}
              </button>
            )}
            </div>
          </div>
        )}

        {subTab === 'pipe' && (
          <div className="mt-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-[10.5px] font-bold text-slate-500">{isEn ? 'Total Pipe Piles' : 'Pipe Pile 總數'}</div>
                <div className="tabular-nums text-lg font-extrabold text-slate-900">{pipeComputed.total}{isEn ? '' : ' 支'}</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                <div className="text-[10.5px] font-bold text-emerald-800">{isEn ? 'Backfill Completed' : '已回填完成'}</div>
                <div className="tabular-nums text-lg font-extrabold text-emerald-950">{pipeComputed.counts['Pipe Backfill Completed'] || 0}{isEn ? '' : ' 支'}</div>
              </div>
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2">
                <div className="text-[10.5px] font-bold text-sky-800">{isEn ? 'Drilled Pending Backfill' : '已鑽待回填'}</div>
                <div className="tabular-nums text-lg font-extrabold text-sky-950">{pipeComputed.counts['Pipe Drilled - Pending Backfill'] || 0}{isEn ? '' : ' 支'}</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <div className="text-[10.5px] font-bold text-amber-800">{isEn ? 'Pending / Drilling' : '待施工 / 鑽孔中'}</div>
                <div className="tabular-nums text-lg font-extrabold text-amber-950">
                  {(pipeComputed.counts['Pipe Pending'] || 0) + (pipeComputed.counts['Pipe Setting Out'] || 0) + (pipeComputed.counts['Pipe Drilling In Progress'] || 0)}{isEn ? '' : ' 支'}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { k: 'ALL', label: `${isEn ? 'All' : '全部'} ${pipeComputed.total}` },
                  { k: 'Pipe Backfill Completed', label: `${isEn ? 'Backfilled' : '已回填'} ${pipeComputed.counts['Pipe Backfill Completed'] || 0}` },
                  { k: 'Pipe Drilled - Pending Backfill', label: `${isEn ? 'Pending Backfill' : '待回填'} ${pipeComputed.counts['Pipe Drilled - Pending Backfill'] || 0}` },
                  { k: 'Pipe Drilling In Progress', label: `${isEn ? 'Drilling' : '鑽孔中'} ${pipeComputed.counts['Pipe Drilling In Progress'] || 0}` },
                  { k: 'Pipe Setting Out', label: `${isEn ? 'Setting Out' : '已放樣'} ${pipeComputed.counts['Pipe Setting Out'] || 0}` },
                  { k: 'Pipe Pending', label: `${isEn ? 'Pending' : '待施工'} ${pipeComputed.counts['Pipe Pending'] || 0}` },
                ] as const
              ).map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => {
                    clearFocusState();
                    setPipeStatusFilter(f.k);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    pipeStatusFilter === f.k
                      ? 'border-sky-700 bg-sky-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="shrink-0 text-[11px] font-bold text-slate-500">{isEn ? 'Area:' : '區域：'}</span>
                {(['ALL', 'Area 1A', 'Area 2A', 'Area 1B', 'Area 2B'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      clearFocusState();
                      setPipeAreaFilter(a);
                    }}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                      pipeAreaFilter === a
                        ? 'border-slate-900 bg-[#0D253D] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-[#F7FAF8]'
                    }`}
                  >
                    {a === 'ALL' ? (isEn ? 'All' : '全部') : a}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleExportTopLevelCsv('pipe')}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-900 hover:bg-sky-100 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                {isEn ? 'Export Top Level CSV' : '匯出 Top Level 歷史 CSV'}
              </button>
            </div>
          </div>
        )}

        {/* Zone filter */}
        {subTab !== 'stock' && subTab !== 'pipe' && (
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
          <span className="shrink-0 text-[11px] font-bold text-slate-500">{isEn ? 'Zone:' : '分區：'}</span>
          {zones.map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => {
                clearFocusState();
                setZoneFilter(z);
              }}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                zoneFilter === z
                  ? 'border-slate-900 bg-[#0D253D] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-[#F7FAF8]'
              }`}
            >
              {z === 'ALL' ? (isEn ? 'All' : '全部') : z}
            </button>
          ))}
        </div>
        )}

        <div className="mt-1.5 flex flex-col gap-0.5 text-[11px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {subTab === 'stock'
              ? isEn
                ? `Total H-pile stock ${stockItems.length} pcs · Synced with Daily QC & offcuts`
                : `總表工字 ${stockItems.length} 支 · 含 Daily 即時黑油、樁咀及斬工字`
              : subTab === 'pipe'
                ? isEn
                  ? `Showing ${pipeComputed.filtered.length} / ${pipeComputed.total} · Baseline ${pipePayload?.baselineDate || '2026-12-18'}${pipeComputed.upgradedCnt > 0 ? ` · Daily upgraded ${pipeComputed.upgradedCnt}` : ''}`
                  : `符合條件：${pipeComputed.filtered.length} / ${pipeComputed.total} 支 · 基準 ${pipePayload?.baselineDate || '2026-12-18'}${pipeComputed.upgradedCnt > 0 ? ` · Daily 即時升級 ${pipeComputed.upgradedCnt} 支` : ''}`
                : isEn
                  ? `Matched: ${filteredPiles.length} · Showing ${displayedPiles.length}`
                  : `符合條件：${filteredPiles.length} 支 · 現正顯示 ${displayedPiles.length} 支`}
          </span>
          <span>
            {subTab === 'stock'
              ? isEn
                ? 'Search by Serial, Heat No., or Pile No.'
                : '支援搜尋 Serial、爐號或樁號'
              : subTab === 'pipe'
                ? isEn
                  ? 'Search legacy CAD alias PPB7001–PPB7007 & PPC4011'
                  : '支援搜尋舊 CAD 別名 PPB7001 至 PPB7007 及 PPC4011'
                : isEn
                  ? 'Tap any pile for details and live depth calculator'
                  : '點開任何樁號可檢視詳情及即時計深'}
          </span>
        </div>
      </div>

      {/* Results: Pipe Pile View */}
      {subTab === 'pipe' ? (() => {
        const shownPipe = pipeComputed.filtered.slice(0, pipeVisibleCount);
        const remPipe = pipeComputed.filtered.length - shownPipe.length;
        return (
          <div className="space-y-3">
            {viewMode === 'cards' ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {shownPipe.map((r) => {
                  const isFocusedPipe = expandedId === r.id;
                  return (
                  <div
                    key={r.id}
                    data-schedule-item-id={`pipe:${normPileId(r.id)}`}
                    onClick={() => setExpandedId(isFocusedPipe ? null : r.id)}
                    className={`rounded-2xl border bg-white p-3 shadow-2xs transition cursor-pointer ${
                      isFocusedPipe ? 'border-sky-600 ring-2 ring-sky-500/40 bg-sky-50/30' : 'border-[#D2D9D4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-base font-extrabold text-slate-900">{r.id}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-700">{r.area}</span>
                          {r.cadAlias && (
                            <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                              別名 {r.cadAlias}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          Wall {r.wallType || '-'} · Sec {r.section || '-'} · {r.size || '-'}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${PIPE_STATUS_BADGE_CLS[r.mergedStatus]}`}>
                        {isEn ? r.mergedStatus : PIPE_STATUS_LABEL_ZH[r.mergedStatus]}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50 p-2 font-mono text-[10.5px]">
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Design GL</span><strong>{r.designGl ?? '-'} mPD</strong></div>
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Min. Toe-in</span><strong>{r.minToe ?? '-'} mPD</strong></div>
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Req. Len</span><strong>{r.reqLen ?? '-'} m</strong></div>
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Setting Out</span><strong>{r.soDate || '-'}</strong></div>
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Drill End</span><strong>{r.drillEnd || '-'}</strong></div>
                      <div><span className="block font-sans text-[9.5px] text-slate-500">Backfill</span><strong>{r.backfillDate || '-'}</strong></div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-600">
                        {r.latestMeasuredTop
                          ? `Top ${r.latestMeasuredTop.topLevelText} · ${isEn ? 'Measured' : '實測'} ${r.latestMeasuredTop.date} / Casing ${r.casingTop ?? '-'} / Toe ${r.casingToe ?? '-'} mPD`
                          : `Top ${r.casingTop ?? '-'} / Toe ${r.casingToe ?? '-'} mPD`}
                        {r.dailyInfo ? ` · Daily ${r.dailyInfo.date}` : ''}
                        {r.remark ? ` · ${r.remark}` : ''}
                      </span>
                      <a
                        href={getPileMapUrl(r.id)}
                        onClick={openPileMapFromGas}
                        className="shrink-0 rounded-lg bg-[#0D253D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                      >
                        {isEn ? 'Locate on Map' : '地圖定位'}
                      </a>
                    </div>
                    {r.measuredTopHistory.length > 0 && (
                      <div className="mt-1.5 rounded-lg border border-sky-100 bg-sky-50/70 px-2 py-1.5 font-mono text-[10.5px] text-sky-950">
                        <div className="font-sans text-[10px] font-bold text-sky-800">
                          {isEn ? `Pile Top Level History · ${r.measuredTopHistory.length}` : `Pile Top Level 歷史 · 共 ${r.measuredTopHistory.length} 筆`}
                        </div>
                        {r.measuredTopHistory.map((it, idx) => (
                          <div key={`${it.date}-${it.topLevelText}-${idx}`} className={idx === 0 ? 'font-bold' : 'text-slate-600'}>
                            {it.date} · {it.topLevelText} mPD{idx === 0 ? (isEn ? ' · Latest' : ' · 最新') : ''}{it.remark ? ` · ${it.remark}` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#D2D9D4] bg-white shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200 bg-[#F9FBF9] text-[11px] font-extrabold text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Pipe Pile No.</th>
                        <th className="px-2 py-2.5">Area</th>
                        <th className="px-2 py-2.5">Wall / Sec</th>
                        <th className="px-2 py-2.5">Size</th>
                        <th className="px-2 py-2.5">{isEn ? 'Status' : '狀態'}</th>
                        <th className="px-2 py-2.5 text-right">GL / Toe mPD</th>
                        <th className="px-2 py-2.5 text-right">Req. / Casing m</th>
                        <th className="px-2 py-2.5">Drill / Backfill</th>
                        <th className="px-2 py-2.5 text-right">Top / Toe mPD</th>
                        <th className="px-2.5 py-2.5 text-right">{isEn ? 'Map' : '定位'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownPipe.map((r) => {
                        const isFocusedPipe = expandedId === r.id;
                        return (
                        <tr
                          key={r.id}
                          data-schedule-item-id={`pipe:${normPileId(r.id)}`}
                          onClick={() => setExpandedId(isFocusedPipe ? null : r.id)}
                          className={`border-b border-slate-100 hover:bg-[#F7FAF8] cursor-pointer ${isFocusedPipe ? 'bg-sky-50/90' : ''}`}
                        >
                          <td className="px-3 py-2 font-mono font-extrabold text-slate-900">
                            <div>{r.id}</div>
                            {r.cadAlias && <div className="font-sans text-[10px] font-bold text-sky-800">{isEn ? 'Alias' : '別名'} {r.cadAlias}</div>}
                          </td>
                          <td className="px-2 py-2 font-semibold text-slate-700">{r.area}</td>
                          <td className="px-2 py-2 font-mono text-[11px]">{r.wallType || '-'} / {r.section || '-'}</td>
                          <td className="px-2 py-2 font-mono text-[11px] text-slate-700">{r.size || '-'}</td>
                          <td className="px-2 py-2">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${PIPE_STATUS_BADGE_CLS[r.mergedStatus]}`}>
                              {isEn ? r.mergedStatus : PIPE_STATUS_LABEL_ZH[r.mergedStatus]}
                            </span>
                            {r.upgradedByDaily && <div className="mt-0.5 text-[10px] font-bold text-sky-700">{isEn ? 'Daily Upgraded' : 'Daily 升級'}</div>}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[11px]">{r.designGl ?? '-'} / {r.minToe ?? '-'}</td>
                          <td className="px-2 py-2 text-right font-mono text-[11px]">{r.reqLen ?? '-'} / {r.totalCasingLen ?? '-'}</td>
                          <td className="px-2 py-2 font-mono text-[11px]">
                            <div>D: {r.drillEnd || '-'}</div>
                            <div className="text-slate-500">BF: {r.backfillDate || '-'}</div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[11px]">
                            {r.latestMeasuredTop ? (
                              <div className="flex flex-col items-end">
                                <span className="font-bold text-sky-900">{r.latestMeasuredTop.topLevelText} / {r.casingToe ?? '-'}</span>
                                <span className="font-sans text-[9.5px] font-bold text-sky-800">
                                  {isEn ? 'Measured' : '實測'} {r.latestMeasuredTop.date}
                                  {r.measuredTopHistory.length > 1 ? ` · ${r.measuredTopHistory.length}x` : ''}
                                </span>
                                {r.casingTop !== null && r.casingTop !== undefined && (
                                  <span className="text-[9.5px] text-slate-500">Casing {r.casingTop}</span>
                                )}
                              </div>
                            ) : (
                              `${r.casingTop ?? '-'} / ${r.casingToe ?? '-'}`
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <a
                              href={getPileMapUrl(r.id)}
                              onClick={openPileMapFromGas}
                              className="inline-flex items-center rounded-md bg-[#0D253D] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-slate-800"
                            >
                              {isEn ? 'Map' : '地圖'}
                            </a>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {remPipe > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 py-2">
                <button
                  type="button"
                  onClick={() => setPipeVisibleCount((n) => n + 100)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-900 shadow-2xs hover:bg-[#F7FAF8] cursor-pointer"
                >
                  {isEn ? `Load More — ${remPipe} remaining` : `載入更多 — 尚餘 ${remPipe} 支`}
                </button>
                <button
                  type="button"
                  onClick={() => setPipeVisibleCount(pipeComputed.filtered.length)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 px-4 text-xs font-extrabold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  {isEn ? 'Show All' : '一次顯示全部'}
                </button>
              </div>
            )}
          </div>
        );
      })() : subTab === 'stock' ? (() => {
        const { dailyUsedMap, dailyBbMap, dailyShoeMap, dailyCutList, mergedStock } = stockComputed;
        const shownStock = mergedStock.slice(0, stockVisibleCount);
        return (
          <div className="space-y-3">
            {dailyCutList.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs">
                <div className="mb-1.5 font-extrabold text-amber-950">Daily 新登記斬工字紀錄 {dailyCutList.length} 筆</div>
                <div className="space-y-1 font-mono text-[11px] text-amber-900">
                  {dailyCutList.map((c, i) => {
                    const p = formatCutEntryParts(c.entry);
                    const srcTxt = p.sourcePile
                      ? `由 ${p.sourcePile}${p.sourceSection ? ' ' + p.sourceSection : ''} 斬`
                      : p.isFromPile
                        ? '由樁身斬'
                        : '庫存斬料';
                    return (
                      <div key={`${c.entry.id || i}-${p.parentSerial}-${p.newSerial}`}>
                        {c.date} · {srcTxt}{p.origLen ? ` · 原長 ${p.origLen}m` : ''} ｜ {p.remainLabel} {p.parentSerial} {p.remainLen || '-'}m ｜ 斬出 {p.newSerial} {p.cutLen || '-'}m → {p.dest}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="overflow-hidden rounded-2xl border border-[#D2D9D4] bg-white shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F9FBF9] text-[11px] font-extrabold text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Serial No.</th>
                      <th className="px-2.5 py-2.5">Heat No.</th>
                      <th className="px-2.5 py-2.5 text-right">長度 m</th>
                      <th className="px-2.5 py-2.5">去向樁號</th>
                      <th className="px-2.5 py-2.5">黑油斜口</th>
                      <th className="px-2.5 py-2.5">收樁咀</th>
                      <th className="px-2.5 py-2.5">備註</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownStock.map((it) => {
                      const ser = normalizeSerial(it.serial);
                      const dUsed = dailyUsedMap.get(ser);
                      const dBb = dailyBbMap.get(ser);
                      const dShoe = dailyShoeMap.get(ser);
                      const bbText = it.bitumenDate || (dBb ? `Daily ${dBb}` : '');
                      const stockShoeText = it.shoeWeldDate || (it.shoe.toUpperCase() === 'Y' ? '已裝 Y' : '');
                      const shoeText = stockShoeText || (dShoe ? `Daily ${dShoe}` : '');
                      const hasQcConflict = Boolean(bbText && shoeText);
                      const isSample = isSampleStockItem(it);
                      const isFocusedStock = Boolean(expandedId && normalizeSerial(expandedId) === ser);
                      return (
                        <tr
                          key={it.serial}
                          data-schedule-item-id={`stock:${ser}`}
                          onClick={() => setExpandedId(isFocusedStock ? null : it.serial)}
                          className={`border-b border-slate-100 hover:bg-[#F7FAF8] cursor-pointer ${
                            isFocusedStock
                              ? 'bg-sky-50/90 ring-2 ring-inset ring-sky-500'
                              : hasQcConflict
                                ? 'bg-rose-50/80'
                                : isSample
                                  ? 'bg-purple-50/75'
                                  : ''
                          }`}
                        >
                          <td className="px-3 py-2 font-mono font-extrabold text-slate-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{it.serial}</span>
                              {isSample && (
                                <span className="rounded bg-purple-700 px-1.5 py-0.5 font-sans text-[10px] font-extrabold text-white">
                                  Sample -2m
                                </span>
                              )}
                              {hasQcConflict && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 font-sans text-[10px] font-extrabold text-white">
                                  <TriangleAlert className="h-3 w-3" />
                                  樁咀／黑油衝突
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700">{it.heat || '-'}</td>
                          <td className="px-2.5 py-2 text-right font-mono font-bold">
                            <div className={isSample ? 'text-purple-900' : ''}>{it.lenM !== null ? it.lenM.toFixed(2) : '-'}</div>
                            {isSample && <div className="font-sans text-[9.5px] font-extrabold text-purple-700">已減2m</div>}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            {it.pileNo ? (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 font-bold text-slate-800">{it.pileNo}</span>
                            ) : dUsed ? (
                              <span className="rounded bg-sky-100 px-1.5 py-0.5 font-bold text-sky-900">Daily {dUsed}</span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">可用庫存</span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            {bbText ? (
                              <span className={it.bitumenDate ? 'font-semibold text-teal-800' : 'rounded bg-teal-100 px-1.5 py-0.5 font-bold text-teal-900'}>
                                {bbText}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">
                            {shoeText ? (
                              <span className={stockShoeText ? 'rounded bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-800' : 'rounded bg-indigo-100 px-1.5 py-0.5 font-bold text-indigo-900'}>
                                {shoeText}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="px-2.5 py-2 text-[11px] text-slate-600">{it.remark || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {mergedStock.length > shownStock.length ? (
                <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-slate-500">
                  現已顯示 {shownStock.length} / {mergedStock.length} 支，繼續向下滑動自動載入更多
                </div>
              ) : (
                <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold text-emerald-700">
                  已顯示全部 {mergedStock.length} 支工字紀錄
                </div>
              )}
            </div>
          </div>
        );
      })() : viewMode === 'cards' ? (
        <div className="space-y-2.5">
          {displayedPiles.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-500">
              找不到符合條件的樁號紀錄
            </div>
          ) : (
            displayedPiles.map((p) => {
              const isOpen = expandedId === p.id;
              const isN200 = isN200Category(p.pbCat);
              return (
                <div
                  key={p.id}
                  data-schedule-item-id={`pile:${normPileId(p.id)}`}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-2xs ${
                    isOpen ? 'border-sky-500 ring-1 ring-sky-500/30' : 'border-[#D2D9D4]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : p.id)}
                    className="flex w-full items-start justify-between gap-2 p-3.5 text-left transition hover:bg-[#F7FAF8] cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-base font-extrabold text-slate-900">{p.id}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-700">
                          Zone {p.zone || '-'}
                        </span>
                        {renderStatusBadge(p.mergedStatus)}
                      </div>

                      {subTab === 'prebore' && (
                        <div className="grid grid-cols-3 gap-2 pt-0.5 font-mono text-xs">
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">類別</div>
                            <div className={`font-bold ${isN200 ? 'text-amber-700' : 'text-violet-700'}`}>
                              {formatPbCatLabel(p.pbCat)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">目標底 mPD</div>
                            <div className="font-bold text-slate-900">{fmtNum(p.pbTent)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">實鑽底 mPD</div>
                            <div className="font-bold text-emerald-700">{fmtNum(p.pbAct)}</div>
                          </div>
                        </div>
                      )}

                      {subTab === 'piling' && (
                        <div className="grid grid-cols-3 gap-2 pt-0.5 font-mono text-xs">
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">Cut-off mPD</div>
                            <div className="font-bold text-slate-900">{fmtNum(p.cutOff)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">TFL mPD</div>
                            <div className="font-bold text-slate-900">{fmtNum(p.tfl)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">預估長 m</div>
                            <div className="font-bold text-slate-900">{fmtNum(p.estLen)}</div>
                          </div>
                        </div>
                      )}

                      {subTab === 'asbuilt' && (
                        <div className="grid grid-cols-2 gap-2 pt-0.5 font-mono text-xs sm:grid-cols-4">
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">實打 m</div>
                            <div className="font-bold text-slate-900">{fmtNum(p.effectiveActLen ?? p.actLen)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">樁頂 Top mPD</div>
                            <div className={`font-bold ${p.belowCutOff ? 'text-rose-700' : 'text-teal-800'}`}>
                              {p.topLevel !== null ? `${p.topLevel >= 0 ? '+' : ''}${p.topLevel.toFixed(3)}` : '-'}
                              {p.levelSource && <span className="ml-1 font-sans text-[9.5px] font-semibold text-slate-500">{isEn && p.levelSource === '實測' ? 'Measured' : p.levelSource}{p.topLevelDate ? ` ${p.topLevelDate}` : ''}</span>}
                              {p.belowCutOff && (
                                <span className="ml-1 inline-flex items-center rounded bg-rose-600 px-1 py-0.5 font-sans text-[9px] font-extrabold text-white">
                                  {isEn ? 'Below Cut-off' : '低於 Cut-off'}
                                </span>
                              )}
                            </div>
                            {p.measuredTopHistory.length > 0 && p.calcTopLevel !== null && (
                              <div className="font-sans text-[9.5px] text-slate-500">
                                {isEn ? 'Calc' : '原推算'} {`${p.calcTopLevel >= 0 ? '+' : ''}${p.calcTopLevel.toFixed(3)}`}
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">樁底 Toe mPD</div>
                            <div className="font-bold text-teal-800">
                              {p.toeLevel !== null ? `${p.toeLevel >= 0 ? '+' : ''}${p.toeLevel.toFixed(3)}` : '-'}
                              {p.headCutM > 0 && <span className="ml-1 rounded bg-amber-100 px-1 font-sans text-[9px] font-extrabold text-amber-800">已斬頭</span>}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500">實鑽底 mPD</div>
                            <div className="font-bold text-violet-800">{fmtNum(p.pbAct)}</div>
                          </div>
                        </div>
                      )}

                      {renderSourceBadges(p)}
                      {subTab === 'asbuilt' && (
                        <>
                          {renderRecordLinkBadges(p.id, true)}
                          {renderExpandedBadgeList(p.id)}
                        </>
                      )}
                    </div>

                    <div className="mt-1 shrink-0 rounded-lg bg-slate-100 p-1.5 text-slate-600">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                  </button>

                  {isOpen && renderExpandedDetails(p)}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Results: PC Table Mode */
        <div className="overflow-hidden rounded-2xl border border-[#D2D9D4] bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F9FBF9] text-[11px] font-extrabold text-slate-600">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5">樁號</th>
                  <th className="px-2.5 py-2.5">Zone</th>
                  <th className="px-2.5 py-2.5">狀態</th>
                  {subTab === 'prebore' && (
                    <>
                      <th className="px-2.5 py-2.5">Pre-bore 類別</th>
                      <th className="px-2.5 py-2.5 text-right">GL mPD</th>
                      <th className="px-2.5 py-2.5 text-right">目標底 mPD</th>
                      <th className="px-2.5 py-2.5 text-right">實鑽底 mPD</th>
                      <th className="px-2.5 py-2.5 text-right">Rockhead</th>
                      <th className="px-2.5 py-2.5 text-right">入岩 m</th>
                    </>
                  )}
                  {subTab === 'piling' && (
                    <>
                      <th className="px-2.5 py-2.5">Size</th>
                      <th className="px-2.5 py-2.5 text-right">Cut-off mPD</th>
                      <th className="px-2.5 py-2.5 text-right">TFL mPD</th>
                      <th className="px-2.5 py-2.5 text-right">Est. Len m</th>
                      <th className="px-2.5 py-2.5">Shoe</th>
                      <th className="px-2.5 py-2.5">Pre-bore</th>
                    </>
                  )}
                  {subTab === 'asbuilt' && (
                    <>
                      <th className="px-2.5 py-2.5">來源</th>
                      <th className="px-2.5 py-2.5 text-right">實打 m</th>
                      <th className="px-2.5 py-2.5 text-right">樁頂 Top mPD</th>
                      <th className="px-2.5 py-2.5 text-right">樁底 Toe mPD</th>
                      <th className="px-2.5 py-2.5 text-right">實鑽底 mPD</th>
                      <th className="px-2.5 py-2.5">節數 Serial</th>
                      <th className="px-2.5 py-2.5">Pre-Set / Final Set</th>
                      <th className="px-2.5 py-2.5">紀錄連結</th>
                      <th className="px-2.5 py-2.5">最新 Daily</th>
                    </>
                  )}
                  <th className="px-2.5 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {displayedPiles.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-4 py-10 text-center text-sm font-semibold text-slate-500">
                      找不到符合條件的樁號紀錄
                    </td>
                  </tr>
                ) : (
                  displayedPiles.map((p) => {
                    const isOpen = expandedId === p.id;
                    const secTxt = p.sections && p.sections.length
                      ? p.sections.map((s) => `${s.sec}:${s.serial || '-'}`).join(' ')
                      : '-';
                    const setTxt = p.fs
                      ? `FS ${p.fs.date} Set ${p.fs.set ?? '-'}mm`
                      : p.pfs
                        ? `PFS ${p.pfs.date} Set ${p.pfs.set ?? '-'}mm`
                        : '-';
                    return (
                      <React.Fragment key={p.id}>
                        <tr
                          data-schedule-item-id={`pile:${normPileId(p.id)}`}
                          onClick={() => setExpandedId(isOpen ? null : p.id)}
                          className={`border-b border-slate-100 transition hover:bg-[#F7FAF8] cursor-pointer ${isOpen ? 'bg-slate-50' : ''}`}
                        >
                          <td className="sticky left-0 z-10 bg-white px-3 py-2 font-mono font-extrabold text-slate-900">
                            {p.id}
                          </td>
                          <td className="px-2.5 py-2 font-semibold text-slate-700">{p.zone || '-'}</td>
                          <td className="px-2.5 py-2">{renderStatusBadge(p.mergedStatus)}</td>
                          {subTab === 'prebore' && (
                            <>
                              <td className="px-2.5 py-2 font-bold text-slate-800">
                                {formatPbCatLabel(p.pbCat)}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono">{fmtNum(p.dailyInfo?.measuredGl ?? p.gl)}</td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-violet-900">{fmtNum(p.pbTent)}</td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-700">{fmtNum(p.pbAct)}</td>
                              <td className="px-2.5 py-2 text-right font-mono">{fmtNum(p.rockhead)}</td>
                              <td className="px-2.5 py-2 text-right font-mono">{fmtNum(p.rockLen)}</td>
                            </>
                          )}
                          {subTab === 'piling' && (
                            <>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700">{p.size || '-'}</td>
                              <td className="px-2.5 py-2 text-right font-mono">{fmtNum(p.cutOff)}</td>
                              <td className="px-2.5 py-2 text-right font-mono">{fmtNum(p.tfl)}</td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold">{fmtNum(p.estLen)}</td>
                              <td className="px-2.5 py-2 font-mono">{p.shoe || 'N'}</td>
                              <td className="px-2.5 py-2 font-bold text-violet-800">
                                {p.pbCat ? formatPbCatLabel(p.pbCat) : '-'}
                              </td>
                            </>
                          )}
                          {subTab === 'asbuilt' && (
                            <>
                              <td className="px-2.5 py-2">{renderSourceBadges(p)}</td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold">{fmtNum(p.effectiveActLen ?? p.actLen)}</td>
                              <td className="px-2.5 py-2 text-right font-mono">
                                {p.topLevel !== null ? (
                                  <div className="flex flex-col items-end">
                                    <span className={`font-bold ${p.belowCutOff ? 'text-rose-700' : 'text-teal-900'}`}>{`${p.topLevel >= 0 ? '+' : ''}${p.topLevel.toFixed(3)}`}</span>
                                    <span className="inline-flex flex-wrap items-center justify-end gap-1">
                                      <span className={`rounded px-1 font-sans text-[9.5px] font-bold ${
                                        p.levelSource === '實測'
                                          ? 'bg-sky-100 text-sky-900'
                                          : p.levelSource === 'Final Set'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : p.levelSource === 'Pre-Set'
                                              ? 'bg-cyan-100 text-cyan-800'
                                              : 'bg-slate-200 text-slate-700'
                                      }`}>
                                        {p.levelSource === '實測'
                                          ? `${isEn ? 'Measured' : '實測'} ${p.topLevelDate}${p.postMeasureCutM > 0 ? (isEn ? ` · -${p.postMeasureCutM.toFixed(2)}m Cut` : ` · 斬頭 -${p.postMeasureCutM.toFixed(2)}m`) : ''}`
                                          : p.levelSource === 'Final Set'
                                            ? 'Final'
                                            : p.levelSource}
                                      </span>
                                      {p.measuredTopHistory.length > 1 && (
                                        <span className="rounded bg-slate-100 px-1 font-sans text-[9px] font-bold text-slate-700">
                                          {isEn ? `${p.measuredTopHistory.length} records` : `${p.measuredTopHistory.length} 筆歷史`}
                                        </span>
                                      )}
                                      {p.headCutM > 0 && (
                                        <span className="rounded bg-amber-100 px-1 font-sans text-[9px] font-extrabold text-amber-800">
                                          已斬頭
                                        </span>
                                      )}
                                      {p.belowCutOff && (
                                        <span className="rounded bg-rose-600 px-1 font-sans text-[9px] font-extrabold text-white">
                                          {isEn ? 'Below Cut-off' : '低於 Cut-off'}
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                ) : '-'}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-teal-900">
                                {p.toeLevel !== null ? `${p.toeLevel >= 0 ? '+' : ''}${p.toeLevel.toFixed(3)}` : '-'}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono font-bold text-violet-800">{fmtNum(p.pbAct)}</td>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700">{secTxt}</td>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700">{setTxt}</td>
                              <td className="px-2.5 py-2">
                                {renderRecordLinkBadges(p.id, true) || <span className="text-slate-400">-</span>}
                                {renderExpandedBadgeList(p.id)}
                              </td>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-sky-800">
                                {p.dailyInfo ? `${p.dailyInfo.date} ${p.dailyInfo.machine || ''}` : '-'}
                              </td>
                            </>
                          )}
                          <td className="px-2.5 py-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <a
                              href={getPileMapUrl(p.id)}
                              onClick={openPileMapFromGas}
                              className="inline-flex items-center rounded-md bg-[#0D253D] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-slate-800"
                            >
                              {isEn ? 'Map' : '地圖'}
                            </a>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={13} className="p-0">
                              {renderExpandedDetails(p)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {hasMoreItems && (
        <div ref={loadMoreRef} className="flex flex-wrap items-center justify-center gap-2 py-2">
          <button
            type="button"
            onClick={() => {
              if (subTab === 'stock') setStockVisibleCount((n) => n + 100);
              else setVisibleCount((n) => n + 80);
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-900 shadow-2xs hover:bg-[#F7FAF8] cursor-pointer"
          >
            {subTab === 'stock'
              ? isEn
                ? `Load More — ${stockComputed.mergedStock.length - stockVisibleCount} remaining`
                : `載入更多 — 尚餘 ${stockComputed.mergedStock.length - stockVisibleCount} 支`
              : isEn
                ? `Load More — ${filteredPiles.length - visibleCount} remaining`
                : `載入更多 — 尚餘 ${filteredPiles.length - visibleCount} 支`}
          </button>
          <button
            type="button"
            onClick={() => {
              if (subTab === 'stock') setStockVisibleCount(stockComputed.mergedStock.length);
              else setVisibleCount(filteredPiles.length);
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 px-4 text-xs font-extrabold text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            {isEn ? 'Show All' : '一次顯示全部'}
          </button>
        </div>
      )}
    </div>
  );
};
