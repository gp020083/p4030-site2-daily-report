import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { Check } from 'pulsoicon-react/icons/check';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { Cloud } from 'pulsoicon-react/icons/cloud';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Eye } from 'pulsoicon-react/icons/eye';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Hammer } from 'pulsoicon-react/icons/hammer';
import { Layers } from 'pulsoicon-react/icons/layers';
import { LayoutGrid } from 'pulsoicon-react/icons/layout-grid';
import { Map as MapIcon } from 'pulsoicon-react/icons/map';
import { MessageCircle } from 'pulsoicon-react/icons/message-circle';
import { Mic } from 'pulsoicon-react/icons/mic';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { RotateCcwClock } from 'pulsoicon-react/icons/rotate-ccw-clock';
import { Save } from 'pulsoicon-react/icons/save';
import { Search } from 'pulsoicon-react/icons/search';
import { Send } from 'pulsoicon-react/icons/send';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import { SlidersHorizontal } from 'pulsoicon-react/icons/sliders-horizontal';
import { Sparkles } from 'pulsoicon-react/icons/sparkles';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { Upload } from 'pulsoicon-react/icons/upload';
import { CloudConflictModal, type CloudConflictBackupItem, type CloudConflictState } from './components/CloudConflictModal';
import { ColleagueInboxModal } from './components/ColleagueInboxModal';
import { ColleagueSubmitModal } from './components/ColleagueSubmitModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ImportModal } from './components/ImportModal';
import { PlantCountCard } from './components/PlantCountCard';
import { PortalHome } from './components/PortalHome';
import { ReadOnlyDailyViewer } from './components/ReadOnlyDailyViewer';
import type { ScheduleSubTab } from './components/ScheduleHub';

const BlowCountPanel = React.lazy(() =>
  import('./components/BlowCountPanel').then((m) => ({ default: m.BlowCountPanel }))
);
const DocsLibraryPanel = React.lazy(() =>
  import('./components/DocsLibraryPanel').then((m) => ({ default: m.DocsLibraryPanel }))
);
const PreboreCalcPanel = React.lazy(() =>
  import('./components/PreboreCalcPanel').then((m) => ({ default: m.PreboreCalcPanel }))
);
const ScheduleHub = React.lazy(() =>
  import('./components/ScheduleHub').then((m) => ({ default: m.ScheduleHub }))
);

const LazyTabFallback: React.FC<{ label?: string }> = ({ label = '載入模組中…' }) => (
  <div className="flex min-h-[260px] items-center justify-center rounded-3xl border border-[#D2D9D4] bg-white p-8 text-sm font-semibold text-slate-500">
    {label}
  </div>
);
import { HPileQcCutCard } from './components/HPileQcCutCard';
import { PileTopLevelSection } from './components/PileTopLevelSection';
import { SectionCard } from './components/SectionCard';
import { SettingOutCard } from './components/SettingOutCard';
import { SplicingNdtCard } from './components/SplicingNdtCard';
import {
  BlowcountSuggestionsModal,
  formatSuggestionDepth,
  getSuggestionId,
  mapSuggestionStatus,
  normalizeSuggestionPileNo,
} from './components/BlowcountSuggestionsModal';
import {
  DEFAULT_BASELINES,
  MACHINE_PRESETS,
  PIPE_PILES,
  PLANT_CATEGORY_PRESETS,
  PREBORE_ALL_PILES,
  PREBORE_PILOT_PILES,
  PREBORE_REFUSAL_PILES,
} from './data/site2Piles';
import type { BaselineCounts } from './data/site2Piles';
import type {
  BlowcountSuggestion,
  BlowcountSuggestionsPayload,
  CustomMachinesMap,
  CustomPlantCatalog,
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
  PlantCountEntry,
  SectionKey,
} from './types';
import { buildPileKnownSectionsMap, buildQcMutualExclusionMap, buildSerialUsageMap, listDraftCutCutoffIssues, listDraftQcConflicts, listDraftShoeComplianceIssues, loadHPileStock, loadScheduleMetaAndSections, type KnownSectionRecord, type PileElevationMeta } from './utils/hpileStock';
import { buildHistoricalDepthMap } from './utils/depthCarryover';
import { collectPileTopLevelHistory } from './utils/pileTopLevelParser';
import {
  computeReportStats,
  formatDisplayDate,
  formatWhatsAppReport,
} from './utils/formatter';
import { getTodayHkIso, parseLegacyReport, SAMPLE_23_11_TEXT } from './utils/parser';
import { loadDocsManifest, loadPileRecordsLinks, type PileRecordsLinksPayload, type SiteDocsManifest } from './utils/docsManifest';
import { mergeBlowcountSessionsIntoDrivenRows } from './utils/blowcountDailySync';
import type { BcDailySyncSession } from './types/blowcount';
import { apiFetch, getPileMapUrl, isColleagueDraftHost, isReadOnlyPortalHost, openPileMapFromGas } from './utils/gasApi';
import {
  mergeColleagueSubmissionIntoDraft,
  type ColleagueSubmissionDetail,
  type ColleagueSubmissionIndexItem,
  type ColleagueSubmissionSummary,
} from './utils/colleagueMerge';
import { loadInitialPortalLang, savePortalLang, type PortalLang } from './utils/portalLang';

const DRAFT_KEY = 'p4030_s2_draft_v4';
const COLLEAGUE_DRAFT_KEY = 'p4030_s2_colleague_draft_v4';
const LEGACY_DRAFT_KEYS = ['p4030_s2_draft_v3', 'p4030_s2_draft_v2'];
const HISTORY_KEY = 'p4030_s2_history_v1';
const ZONES_CACHE_KEY = 'p4030_s2_zones_v1';
const DEVICE_ID_KEY = 'p4030_s2_device_id';
const UPDATED_AT_KEY = 'p4030_s2_updated_at';
const HANDLED_BC_SUGGESTIONS_KEY = 'p4030_s2_handled_bc_suggestions_v1';
const CUSTOM_MACHINES_KEY = 'p4030_s2_custom_machines_v1';
const CUSTOM_PLANT_CATALOG_KEY = 'p4030_s2_custom_plant_catalog_v1';
const FONT_SCALE_KEY = 'p4030_s2_font_scale_v1';
const CONFLICT_BACKUPS_KEY = 'p4030_s2_conflict_backups_v1';
const MAX_CONFLICT_BACKUPS = 5;
type FontScaleMode = 'auto' | 'large' | 'xlarge';

function readStoredConflictBackups(): CloudConflictBackupItem[] {
  try {
    const raw = localStorage.getItem(CONFLICT_BACKUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CloudConflictBackupItem[]).slice(0, MAX_CONFLICT_BACKUPS) : [];
  } catch {
    return [];
  }
}

const MACHINE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,15}$/;
const EMPTY_CUSTOM_MACHINES: CustomMachinesMap = {
  driven: [],
  prebore: [],
  pipe: [],
  predrill: [],
};

function normalizeMachineCode(raw: unknown): string {
  const code = String(raw || '').trim().toUpperCase();
  return MACHINE_CODE_RE.test(code) ? code : '';
}

function normalizeCustomMachines(raw: unknown): CustomMachinesMap {
  const base: CustomMachinesMap = {
    driven: [],
    prebore: [],
    pipe: [],
    predrill: [],
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  (['driven', 'prebore', 'pipe', 'predrill'] as const).forEach((sec) => {
    const arr = Array.isArray(obj[sec]) ? obj[sec] : [];
    const seen = new Set<string>();
    const presetSet = new Set<string>(MACHINE_PRESETS[sec]);
    for (const item of arr) {
      const code = normalizeMachineCode(item);
      if (!code || presetSet.has(code) || seen.has(code)) continue;
      seen.add(code);
      base[sec].push(code);
    }
  });
  return base;
}

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = `dev-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

function readStoredUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(UPDATED_AT_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

const REMARK_CHIPS = [
  'SC16 上午維修保養，下午執場待入場',
  'SC10 起 Pre-bore 通及執通場',
  'EX05 進行工字樁接駁及打進',
  'P15 跟進管樁鑽孔',
  '今日無異常機械故障',
];

function addDaysIso(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return getTodayHkIso();
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return dt.toISOString().slice(0, 10);
}

function normalizeBaselines(b: BaselineCounts): BaselineCounts {
  const rawPipeTotal = Number.isFinite(b?.pipeTotal) && b.pipeTotal > 0 ? b.pipeTotal : DEFAULT_BASELINES.pipeTotal;
  const pipeTotal = rawPipeTotal === 459 || rawPipeTotal === 386 ? DEFAULT_BASELINES.pipeTotal : rawPipeTotal;
  return {
    drivenFinalSet: Number.isFinite(b?.drivenFinalSet) ? b.drivenFinalSet : DEFAULT_BASELINES.drivenFinalSet,
    drivenTotal: Number.isFinite(b?.drivenTotal) && b.drivenTotal > 0 ? b.drivenTotal : DEFAULT_BASELINES.drivenTotal,
    preboreCompleted: Number.isFinite(b?.preboreCompleted) ? b.preboreCompleted : DEFAULT_BASELINES.preboreCompleted,
    preboreTotal: Number.isFinite(b?.preboreTotal) && b.preboreTotal > 0 ? b.preboreTotal : DEFAULT_BASELINES.preboreTotal,
    pipeWorked: Number.isFinite(b?.pipeWorked) ? b.pipeWorked : DEFAULT_BASELINES.pipeWorked,
    pipeTotal,
  };
}

function normalizeCustomPlantCatalog(raw: unknown): CustomPlantCatalog {
  const out: CustomPlantCatalog = {};
  if (!raw || typeof raw !== 'object') return out;
  const presetCodesByCat = new Map<string, Set<string>>(
    PLANT_CATEGORY_PRESETS.map((p) => [p.category, new Set(p.codes)])
  );
  for (const [rawCat, rawCodes] of Object.entries(raw as Record<string, unknown>)) {
    const cat = rawCat.trim();
    if (!cat) continue;
    const presetSet = presetCodesByCat.get(cat) || new Set<string>();
    const list = Array.isArray(rawCodes) ? rawCodes : [];
    const seen = new Set<string>();
    const cleanCodes: string[] = [];
    for (const item of list) {
      const code = String(item || '').trim().toUpperCase();
      if (!code || presetSet.has(code) || seen.has(code)) continue;
      seen.add(code);
      cleanCodes.push(code);
    }
    if (cleanCodes.length > 0 || !presetCodesByCat.has(cat)) {
      out[cat] = cleanCodes;
    }
  }
  return out;
}

function hasActivePlantCounts(counts?: PlantCountEntry[]): boolean {
  if (!Array.isArray(counts)) return false;
  return counts.some((p) => (Number(p?.count) || 0) > 0 || (Array.isArray(p?.codes) && p.codes.length > 0));
}

function hasDailyEntries(s: DailyReportState): boolean {
  return (
    s.drivenRows.length > 0 ||
    s.preboreRows.length > 0 ||
    s.pipeRows.length > 0 ||
    s.predrillRows.length > 0 ||
    (s.settingOutRows?.length || 0) > 0 ||
    (s.splicingNdtRows?.length || 0) > 0 ||
    (s.bitumenBevelRows?.length || 0) > 0 ||
    (s.pileShoeRows?.length || 0) > 0 ||
    (s.cutHPileRows?.length || 0) > 0 ||
    (s.pileTopLevelRows?.length || 0) > 0 ||
    s.machineNotes.length > 0 ||
    hasActivePlantCounts(s.plantCounts) ||
    s.remarks.trim().length > 0
  );
}

function getOpeningBaselinesForDate(
  targetDate: string,
  historyList: HistoryRecord[],
  fallback: BaselineCounts
): BaselineCounts {
  const prior = historyList
    .filter((h) => h.date < targetDate)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!prior) return normalizeBaselines(fallback);
  const priorStats = computeReportStats({
    ...prior.state,
    baselines: normalizeBaselines(prior.state.baselines),
  });
  return normalizeBaselines({
    ...fallback,
    drivenFinalSet: priorStats.drivenFinalSetCum,
    preboreCompleted: priorStats.preboreCompletedCum,
    pipeWorked: priorStats.pipeWorkedCum,
  });
}

function upsertHistoryRecord(historyList: HistoryRecord[], rec: HistoryRecord): HistoryRecord[] {
  const filtered = historyList.filter((h) => h.date !== rec.date);
  return [rec, ...filtered]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 90);
}

function cascadeBaselinesToSubsequentHistory(
  historyList: HistoryRecord[],
  savedRec: HistoryRecord,
  prevRec: HistoryRecord | undefined,
  liveZones: Record<string, string>
): { nextHistory: HistoryRecord[]; cascadedCount: number } {
  const nextStats = computeReportStats(savedRec.state);
  let dDriven = 0;
  let dPrebore = 0;
  let dPipe = 0;
  if (prevRec) {
    const prevStats = computeReportStats(prevRec.state);
    dDriven = nextStats.drivenFinalSetCum - prevStats.drivenFinalSetCum;
    dPrebore = nextStats.preboreCompletedCum - prevStats.preboreCompletedCum;
    dPipe = nextStats.pipeWorkedCum - prevStats.pipeWorkedCum;
  } else {
    dDriven = nextStats.drivenFinalSetToday;
    dPrebore = nextStats.preboreCompletedToday;
    dPipe = nextStats.pipeCompletedToday;
  }

  let nextHistory = upsertHistoryRecord(historyList, savedRec);
  if (dDriven === 0 && dPrebore === 0 && dPipe === 0) {
    return { nextHistory, cascadedCount: 0 };
  }

  let cascadedCount = 0;
  nextHistory = nextHistory.map((h) => {
    if (h.date <= savedRec.date) return h;
    cascadedCount += 1;
    const updatedBaselines = normalizeBaselines({
      ...h.state.baselines,
      drivenFinalSet: Math.max(0, h.state.baselines.drivenFinalSet + dDriven),
      preboreCompleted: Math.max(0, h.state.baselines.preboreCompleted + dPrebore),
      pipeWorked: Math.max(0, h.state.baselines.pipeWorked + dPipe),
    });
    const rebuilt = buildHistoryRecord({ ...h.state, baselines: updatedBaselines }, liveZones);
    return { ...rebuilt, savedAt: h.savedAt };
  });

  return { nextHistory, cascadedCount };
}

function buildHistoryRecord(targetState: DailyReportState, liveZones: Record<string, string>): HistoryRecord {
  const normalizedState: DailyReportState = {
    ...targetState,
    baselines: normalizeBaselines(targetState.baselines),
  };
  const computed = computeReportStats(normalizedState);
  return {
    savedAt: new Date().toISOString(),
    date: normalizedState.date,
    state: normalizedState,
    preview: formatWhatsAppReport(normalizedState, liveZones),
    summary: {
      drivenM: computed.drivenMeters,
      preboreM: computed.preboreMeters,
      pipeM: computed.pipeMeters,
      totalM: computed.totalMeters,
    },
  };
}

function createEmptyState(baselines = DEFAULT_BASELINES): DailyReportState {
  return {
    date: getTodayHkIso(),
    site: 'Site 2',
    formatMode: 'optimized',
    showZone: true,
    showQcInWhatsApp: true,
    showTopLevelInWhatsApp: false,
    baselines: normalizeBaselines(baselines),
    drivenRows: [],
    preboreRows: [],
    pipeRows: [],
    pipeBackfillPiles: '',
    pileTopLevelRows: [],
    settingOutRows: [],
    splicingNdtRows: [],
    bitumenBevelRows: [],
    pileShoeRows: [],
    cutHPileRows: [],
    machineNotes: [],
    plantCounts: [],
    remarks: '',
    includePredrill: false,
    predrillRows: [],
  };
}

function renderWhatsAppFormattedText(raw: string): React.ReactNode {
  const lines = raw.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '```') {
      const blockLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '```') {
        blockLines.push(lines[i]);
        i += 1;
      }
      nodes.push(
        <pre
          key={`code-${i}`}
          className="my-1 overflow-x-auto rounded-lg bg-emerald-950/5 px-2.5 py-1.5 font-mono text-[12px] leading-relaxed text-slate-900 whitespace-pre"
        >
          {blockLines.join('\n')}
        </pre>
      );
      i += 1;
      continue;
    }
    const parts = line.split(/(\*[^*]+\*)/g);
    nodes.push(
      <div key={i} className={line === '' ? 'h-2.5' : 'leading-relaxed'}>
        {parts.map((part, j) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={j} className="font-bold text-slate-950">
                {part.slice(1, -1)}
              </strong>
            );
          }
          return <React.Fragment key={j}>{part}</React.Fragment>;
        })}
      </div>
    );
    i += 1;
  }
  return nodes;
}

export function App() {
  const isColleagueMode = useMemo(() => isColleagueDraftHost(), []);
  const isReadOnly = useMemo(() => isReadOnlyPortalHost(), []);
  const activeDraftKey = isColleagueMode ? COLLEAGUE_DRAFT_KEY : DRAFT_KEY;
  const [state, setState] = useState<DailyReportState>(() => {
    if (isReadOnlyPortalHost()) return createEmptyState(DEFAULT_BASELINES);
    const initKey = isColleagueDraftHost() ? COLLEAGUE_DRAFT_KEY : DRAFT_KEY;
    try {
      const saved = localStorage.getItem(initKey);
      if (saved) {
        const parsed = JSON.parse(saved) as DailyReportState;
        if (parsed && typeof parsed.date === 'string') return parsed;
      }
      if (!isColleagueDraftHost()) {
        for (const oldKey of LEGACY_DRAFT_KEYS) {
          const legacySaved = localStorage.getItem(oldKey);
          if (legacySaved) {
            const parsed = JSON.parse(legacySaved) as DailyReportState;
            if (parsed && typeof parsed.date === 'string') {
              return { ...parsed, baselines: { ...DEFAULT_BASELINES } };
            }
          }
        }
      }
    } catch {
      // ignore corrupted draft
    }
    return createEmptyState(DEFAULT_BASELINES);
  });

  const [history, setHistory] = useState<HistoryRecord[]>(() => {
    if (isReadOnlyPortalHost()) return [];
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) return JSON.parse(saved) as HistoryRecord[];
    } catch {
      // ignore corrupted history
    }
    return [];
  });

  const [customMachines, setCustomMachines] = useState<CustomMachinesMap>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_MACHINES_KEY);
      if (saved) return normalizeCustomMachines(JSON.parse(saved));
    } catch {
      // ignore corrupted custom machines
    }
    return { ...EMPTY_CUSTOM_MACHINES };
  });

  const [customPlantCatalog, setCustomPlantCatalog] = useState<CustomPlantCatalog>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_PLANT_CATALOG_KEY);
      if (saved) return normalizeCustomPlantCatalog(JSON.parse(saved));
    } catch {
      // ignore corrupted custom plant catalog
    }
    return {};
  });

  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFocusSearch, setHistoryFocusSearch] = useState(false);
  const [lang, setLang] = useState<PortalLang>(() => loadInitialPortalLang());
  const isEn = lang === 'en';
  const handleSetLang = useCallback((next: PortalLang) => {
    setLang(next);
    savePortalLang(next);
  }, []);
  const [mainTab, setMainTab] = useState<'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc'>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('tab');
      if (p === 'preborecalc' && !isReadOnlyPortalHost()) return 'preborecalc';
      if (p === 'blowcount' && !isReadOnlyPortalHost()) return 'blowcount';
      if (p === 'daily' || p === 'schedule' || p === 'docs' || p === 'home') return p;
    } catch {
      // ignore
    }
    return 'home';
  });
  const [blowcountInitialPile, setBlowcountInitialPile] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('pile') || '';
    } catch {
      return '';
    }
  });
  const [pileRecordsLinks, setPileRecordsLinks] = useState<PileRecordsLinksPayload | null>(null);
  useEffect(() => {
    void loadPileRecordsLinks(false).then((data) => {
      if (data) setPileRecordsLinks(data);
    });
  }, []);
  const [docsManifest, setDocsManifest] = useState<SiteDocsManifest | null>(null);
  const [docsLoading, setDocsLoading] = useState<boolean>(false);
  const refreshDocs = useCallback(async (force = false) => {
    setDocsLoading(true);
    const data = await loadDocsManifest(force);
    if (data) setDocsManifest(data);
    setDocsLoading(false);
  }, [isReadOnly]);
  useEffect(() => {
    void refreshDocs(false);
  }, [refreshDocs]);
  const [scheduleSubTab, setScheduleSubTab] = useState<ScheduleSubTab>(() => {
    try {
      const s = new URLSearchParams(window.location.search).get('sub');
      if (s === 'piling' || s === 'prebore' || s === 'asbuilt' || s === 'stock' || s === 'pipe') return s;
    } catch {
      // ignore
    }
    return 'prebore';
  });
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [bcSuggestions, setBcSuggestions] = useState<BlowcountSuggestion[]>([]);
  const [stockItems, setStockItems] = useState<HPileStockItem[]>([]);
  const [scheduleSectionsMap, setScheduleSectionsMap] = useState<Record<string, KnownSectionRecord[]>>({});
  const [pileElevationMap, setPileElevationMap] = useState<Record<string, PileElevationMeta>>({});
  useEffect(() => {
    void loadHPileStock(false).then((items) => {
      if (items.length > 0) setStockItems(items);
    });
    void loadScheduleMetaAndSections(false).then(({ sectionsMap, elevationMap }) => {
      if (Object.keys(sectionsMap).length > 0) setScheduleSectionsMap(sectionsMap);
      if (Object.keys(elevationMap).length > 0) setPileElevationMap(elevationMap);
    });
  }, [isReadOnly]);
  const [bcGeneratedAtHkt, setBcGeneratedAtHkt] = useState<string>('');
  const [loadingBcSuggestions, setLoadingBcSuggestions] = useState(false);
  const [handledBcIds, setHandledBcIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(HANDLED_BC_SUGGESTIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.map(String);
      }
    } catch {
      // ignore corrupted handled suggestion cache
    }
    return [];
  });
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (mainTab === 'schedule') {
        url.searchParams.set('tab', 'schedule');
        url.searchParams.set('sub', scheduleSubTab);
      } else if (mainTab === 'daily' || mainTab === 'docs' || (mainTab === 'blowcount' && !isReadOnly) || (mainTab === 'preborecalc' && !isReadOnly)) {
        url.searchParams.set('tab', mainTab);
        url.searchParams.delete('sub');
      } else {
        url.searchParams.delete('tab');
        url.searchParams.delete('sub');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore in restricted iframe
    }
  }, [mainTab, scheduleSubTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (mainTab !== 'daily') return;
        e.preventDefault();
        setHistoryFocusSearch(true);
        setHistoryOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mainTab]);

  const [rawView, setRawView] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 320);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [isReadOnly]);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fontScale, setFontScale] = useState<FontScaleMode>(() => {
    try {
      const saved = localStorage.getItem(FONT_SCALE_KEY);
      if (saved === 'large' || saved === 'xlarge' || saved === 'auto') return saved;
    } catch {
      // ignore storage errors
    }
    return 'auto';
  });

  useEffect(() => {
    if (fontScale === 'auto') {
      document.documentElement.removeAttribute('data-font-scale');
    } else {
      document.documentElement.setAttribute('data-font-scale', fontScale);
    }
    try {
      localStorage.setItem(FONT_SCALE_KEY, fontScale);
    } catch {
      // ignore storage errors
    }
  }, [fontScale]);

  const cycleFontScale = () => {
    setFontScale((prev) => (prev === 'auto' ? 'large' : prev === 'large' ? 'xlarge' : 'auto'));
  };
  const [syncingCmt, setSyncingCmt] = useState(false);
  const [cmtSyncedAt, setCmtSyncedAt] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline'>('idle');
  const [cloudSyncedAt, setCloudSyncedAt] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [conflictBackups, setConflictBackups] = useState<CloudConflictBackupItem[]>(() =>
    readStoredConflictBackups()
  );
  const [activeConflict, setActiveConflict] = useState<CloudConflictState | null>(null);
  const [colleagueSubmitOpen, setColleagueSubmitOpen] = useState(false);
  const [colleagueInboxOpen, setColleagueInboxOpen] = useState(false);
  const [colleagueSubs, setColleagueSubs] = useState<ColleagueSubmissionIndexItem[]>([]);
  const [colleagueSubsLoading, setColleagueSubsLoading] = useState(false);
  const deviceIdRef = useRef<string>(getOrCreateDeviceId());
  const localUpdatedAtRef = useRef<number>(readStoredUpdatedAt());
  const cloudReadyRef = useRef<boolean>(false);
  const dirtyRef = useRef<boolean>(false);
  const pushingRef = useRef<boolean>(false);
  const applyingRemoteRef = useRef<boolean>(false);
  const mountSkipRef = useRef<boolean>(true);
  const [liveZones, setLiveZones] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(ZONES_CACHE_KEY);
      if (saved) return JSON.parse(saved) as Record<string, string>;
    } catch {
      // ignore corrupted zone cache
    }
    return {};
  });

  useEffect(() => {
    if (isReadOnly) return;
    try {
      localStorage.setItem(activeDraftKey, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [activeDraftKey, isReadOnly, state]);

  useEffect(() => {
    if (isReadOnly || isColleagueMode) return;
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore storage quota errors
    }
  }, [history, isColleagueMode, isReadOnly]);

  useEffect(() => {
    if (isReadOnly) return;
    try {
      localStorage.setItem(CUSTOM_MACHINES_KEY, JSON.stringify(customMachines));
    } catch {
      // ignore storage quota errors
    }
  }, [customMachines, isReadOnly]);

  useEffect(() => {
    if (isReadOnly) return;
    try {
      localStorage.setItem(CUSTOM_PLANT_CATALOG_KEY, JSON.stringify(customPlantCatalog));
    } catch {
      // ignore storage quota errors
    }
  }, [customPlantCatalog, isReadOnly]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, [isReadOnly]);

  const registerCustomMachine = useCallback(
    (section: SectionKey, rawMachine: string, silent = false) => {
      const code = normalizeMachineCode(rawMachine);
      if (!code) return;
      const presetSet = new Set<string>(MACHINE_PRESETS[section]);
      if (presetSet.has(code) || customMachines[section].includes(code)) return;
      setCustomMachines((prev) => {
        if (prev[section].includes(code)) return prev;
        return {
          ...prev,
          [section]: [...prev[section], code],
        };
      });
      if (!silent) {
        showToast(`已自動登記新機組 ${code} 並同步雲端`);
      }
    },
    [customMachines, showToast]
  );

  const removeCustomMachine = useCallback(
    (section: SectionKey, machine: string) => {
      const code = normalizeMachineCode(machine);
      if (!code || !customMachines[section].includes(code)) return;
      setCustomMachines((prev) => {
        if (!prev[section].includes(code)) return prev;
        return {
          ...prev,
          [section]: prev[section].filter((m) => m !== code),
        };
      });
      showToast(`已移除自訂機組 ${code}`);
    },
    [customMachines, showToast]
  );

  const registerMachinesFromState = useCallback((target: DailyReportState) => {
    const collect = (sec: SectionKey, items: Array<{ machine?: string }>) => {
      const additions: string[] = [];
      const presetSet = new Set<string>(MACHINE_PRESETS[sec]);
      for (const item of items) {
        const code = normalizeMachineCode(item.machine);
        if (code && !presetSet.has(code)) additions.push(code);
      }
      return additions;
    };
    const nextBySec: Record<SectionKey, string[]> = {
      driven: [
        ...collect('driven', target.drivenRows || []),
        ...collect('driven', (target.machineNotes || []).filter((n) => n.section === 'driven')),
      ],
      prebore: [
        ...collect('prebore', target.preboreRows || []),
        ...collect('prebore', (target.machineNotes || []).filter((n) => n.section === 'prebore')),
      ],
      pipe: [
        ...collect('pipe', target.pipeRows || []),
        ...collect('pipe', (target.machineNotes || []).filter((n) => n.section === 'pipe')),
      ],
      predrill: collect('predrill', target.predrillRows || []),
    };
    setCustomMachines((prev) => {
      let changed = false;
      const updated: CustomMachinesMap = { ...prev };
      (['driven', 'prebore', 'pipe', 'predrill'] as const).forEach((sec) => {
        const merged = [...prev[sec]];
        for (const code of nextBySec[sec]) {
          if (!merged.includes(code)) {
            merged.push(code);
            changed = true;
          }
        }
        updated[sec] = merged;
      });
      return changed ? updated : prev;
    });

    if (Array.isArray(target.plantCounts) && target.plantCounts.length > 0) {
      const presetMap = new Map<string, Set<string>>(
        PLANT_CATEGORY_PRESETS.map((p) => [p.category, new Set(p.codes)])
      );
      setCustomPlantCatalog((prev) => {
        let changed = false;
        const next: CustomPlantCatalog = { ...prev };
        for (const entry of target.plantCounts || []) {
          const cat = entry.category.trim();
          if (!cat) continue;
          const presetSet = presetMap.get(cat);
          if (!presetSet && !(cat in next)) {
            next[cat] = [];
            changed = true;
          }
          const existingCodes = next[cat] || [];
          const additions = (entry.codes || [])
            .map((c) => c.trim().toUpperCase())
            .filter((c) => c && !(presetSet && presetSet.has(c)) && !existingCodes.includes(c));
          if (additions.length > 0) {
            next[cat] = Array.from(new Set([...existingCodes, ...additions]));
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [isReadOnly]);

  const registerCustomPlantCategory = useCallback(
    (rawCategory: string) => {
      const cat = rawCategory.trim();
      if (!cat) return;
      if (PLANT_CATEGORY_PRESETS.some((p) => p.category === cat)) return;
      setCustomPlantCatalog((prev) => {
        if (cat in prev) return prev;
        return { ...prev, [cat]: [] };
      });
      showToast(`已新增自訂機種 ${cat}`);
    },
    [showToast]
  );

  const removeCustomPlantCategory = useCallback(
    (category: string) => {
      setCustomPlantCatalog((prev) => {
        if (!(category in prev)) return prev;
        const copy = { ...prev };
        delete copy[category];
        return copy;
      });
      setState((prev) => ({
        ...prev,
        plantCounts: (prev.plantCounts || []).filter((p) => p.category !== category),
      }));
      showToast(`已移除自訂機種 ${category}`);
    },
    [showToast]
  );

  const registerCustomPlantCode = useCallback(
    (category: string, rawCode: string) => {
      const cat = category.trim();
      const code = rawCode.trim().toUpperCase();
      if (!cat || !code) return;
      const preset = PLANT_CATEGORY_PRESETS.find((p) => p.category === cat);
      if (preset && (preset.codes as readonly string[]).includes(code)) return;
      setCustomPlantCatalog((prev) => {
        const cur = prev[cat] || [];
        if (cur.includes(code)) return prev;
        return { ...prev, [cat]: [...cur, code] };
      });
    },
    []
  );

  const removeCustomPlantCode = useCallback((category: string, rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    setCustomPlantCatalog((prev) => {
      const cur = prev[category];
      if (!cur || !cur.includes(code)) return prev;
      const filtered = cur.filter((c) => c !== code);
      const copy = { ...prev, [category]: filtered };
      if (filtered.length === 0 && PLANT_CATEGORY_PRESETS.some((p) => p.category === category)) {
        delete copy[category];
      }
      return copy;
    });
  }, [isReadOnly]);

  const effectiveMachines = useMemo(() => {
    const merge = (sec: SectionKey) => Array.from(new Set([...MACHINE_PRESETS[sec], ...customMachines[sec]]));
    return {
      driven: merge('driven'),
      prebore: merge('prebore'),
      pipe: merge('pipe'),
      predrill: merge('predrill'),
    };
  }, [customMachines]);

  const applyRemoteSnapshot = useCallback(
    (remote: {
      draft: DailyReportState;
      history?: HistoryRecord[];
      customMachines?: CustomMachinesMap;
      updatedAt: number;
      deviceId?: string;
      savedAt?: string;
    }) => {
      applyingRemoteRef.current = true;
      dirtyRef.current = false;
      localUpdatedAtRef.current = remote.updatedAt;
      const normalizedDraft: DailyReportState = {
        ...remote.draft,
        showTopLevelInWhatsApp: Boolean(remote.draft.showTopLevelInWhatsApp),
        pileTopLevelRows: Array.isArray(remote.draft.pileTopLevelRows) ? remote.draft.pileTopLevelRows : [],
        settingOutRows: Array.isArray(remote.draft.settingOutRows) ? remote.draft.settingOutRows : [],
        splicingNdtRows: Array.isArray(remote.draft.splicingNdtRows) ? remote.draft.splicingNdtRows : [],
        bitumenBevelRows: Array.isArray(remote.draft.bitumenBevelRows) ? remote.draft.bitumenBevelRows : [],
        cutHPileRows: Array.isArray(remote.draft.cutHPileRows) ? remote.draft.cutHPileRows : [],
        baselines: normalizeBaselines(remote.draft.baselines),
      };
      const normalizedHistory = Array.isArray(remote.history)
        ? remote.history.map((h) => ({
            ...h,
            state: {
              ...h.state,
              baselines: normalizeBaselines(h.state.baselines),
            },
          }))
        : undefined;
      const normalizedMachines =
        remote.customMachines !== undefined ? normalizeCustomMachines(remote.customMachines) : undefined;
      if (!isReadOnly) {
        try {
          localStorage.setItem(UPDATED_AT_KEY, String(remote.updatedAt));
          localStorage.setItem(DRAFT_KEY, JSON.stringify(normalizedDraft));
          if (normalizedHistory) {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(normalizedHistory));
          }
          if (normalizedMachines) {
            localStorage.setItem(CUSTOM_MACHINES_KEY, JSON.stringify(normalizedMachines));
          }
        } catch {
          // ignore storage quota errors
        }
      }
      setState(normalizedDraft);
      if (normalizedHistory) {
        setHistory(normalizedHistory);
        const latestWithPlants = [...normalizedHistory]
          .sort((a, b) => b.date.localeCompare(a.date))
          .find((h) => hasActivePlantCounts(h.state?.plantCounts));
        if (latestWithPlants) {
          registerMachinesFromState(latestWithPlants.state);
        }
      }
      if (hasActivePlantCounts(normalizedDraft.plantCounts)) {
        registerMachinesFromState(normalizedDraft);
      }
      if (normalizedMachines) {
        setCustomMachines(normalizedMachines);
      }
      setCloudStatus('synced');
      setCloudSyncedAt(remote.savedAt || new Date(remote.updatedAt).toISOString());
      window.setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 60);
    },
    []
  );

  const saveConflictBackup = useCallback(
    (
      localDraft: DailyReportState,
      localHistory: HistoryRecord[],
      localUpdatedAt: number,
      remoteUpdatedAt: number,
      reason: string
    ): string => {
      const id = `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const backedUpAt = new Date().toLocaleString('zh-HK', {
        timeZone: 'Asia/Hong_Kong',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      const entry: CloudConflictBackupItem = {
        id,
        backedUpAt,
        reason,
        localUpdatedAt,
        remoteUpdatedAt,
        draft: localDraft,
        history: localHistory,
      };
      setConflictBackups((prev) => {
        const next = [entry, ...prev].slice(0, MAX_CONFLICT_BACKUPS);
        try {
          localStorage.setItem(CONFLICT_BACKUPS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
      return id;
    },
    []
  );

  const pushToCloud = useCallback(
    async (
      draftToSave: DailyReportState,
      historyToSave: HistoryRecord[],
      customMachinesToSave: CustomMachinesMap,
      force = false
    ) => {
      if (isReadOnly || isColleagueMode) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        dirtyRef.current = true;
        setIsOffline(true);
        setPendingSyncCount((c) => Math.max(1, c));
        setCloudStatus('offline');
        return;
      }
      pushingRef.current = true;
      setCloudStatus('syncing');
      const mutationTs = localUpdatedAtRef.current || Date.now();
      localUpdatedAtRef.current = mutationTs;
      try {
        localStorage.setItem(UPDATED_AT_KEY, String(mutationTs));
      } catch {
        // ignore storage quota errors
      }
      try {
        const res = await apiFetch('/api/daily-sync', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            draft: draftToSave,
            history: historyToSave,
            customMachines: customMachinesToSave,
            updatedAt: mutationTs,
            deviceId: deviceIdRef.current,
            force,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          conflict?: boolean;
          protectedEmptyOverwrite?: boolean;
          data?: {
            draft: DailyReportState;
            history?: HistoryRecord[];
            customMachines?: CustomMachinesMap;
            updatedAt: number;
            deviceId?: string;
            savedAt?: string;
          };
        } | null;

        if (res.ok && json?.ok && json.data) {
          if (json.conflict && json.data.updatedAt > mutationTs && !json.protectedEmptyOverwrite) {
            const backupId = saveConflictBackup(
              draftToSave,
              historyToSave,
              mutationTs,
              json.data.updatedAt,
              '跨裝置版本衝突自動備份'
            );
            setActiveConflict({
              backupId,
              localDraft: draftToSave,
              localHistory: historyToSave,
              localUpdatedAt: mutationTs,
              remote: json.data,
            });
            setCloudStatus('offline');
            setPendingSyncCount((c) => Math.max(1, c));
          } else if (json.conflict && json.protectedEmptyOverwrite) {
            dirtyRef.current = false;
            setPendingSyncCount(0);
            applyRemoteSnapshot(json.data);
            showToast('偵測到空草稿覆寫風險，已自動恢復雲端最新紀錄');
          } else {
            dirtyRef.current = false;
            setIsOffline(false);
            setPendingSyncCount(0);
            setCloudStatus('synced');
            setCloudSyncedAt(json.data.savedAt || new Date().toISOString());
          }
        } else {
          dirtyRef.current = true;
          setPendingSyncCount((c) => Math.max(1, c));
          setCloudStatus('offline');
        }
      } catch {
        dirtyRef.current = true;
        setPendingSyncCount((c) => Math.max(1, c));
        setCloudStatus('offline');
      } finally {
        pushingRef.current = false;
      }
    },
    [applyRemoteSnapshot, isColleagueMode, isReadOnly, saveConflictBackup, showToast]
  );

  const fetchColleagueSubmissions = useCallback(async () => {
    if (isReadOnly || isColleagueMode) return;
    setColleagueSubsLoading(true);
    try {
      const res = await apiFetch('/api/colleague-submissions', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        submissions?: ColleagueSubmissionIndexItem[];
      } | null;
      if (res.ok && json?.ok && Array.isArray(json.submissions)) {
        setColleagueSubs(json.submissions);
      }
    } catch {
      // ignore transient cloud error
    } finally {
      setColleagueSubsLoading(false);
    }
  }, [isColleagueMode, isReadOnly]);

  const pendingColleagueCount = useMemo(
    () => colleagueSubs.filter((s) => s.status === 'pending').length,
    [colleagueSubs]
  );

  useEffect(() => {
    if (isReadOnly || isColleagueMode) return;
    void fetchColleagueSubmissions();
  }, [fetchColleagueSubmissions, isColleagueMode, isReadOnly]);

  const updateColleagueSubmissionStatus = useCallback(
    async (id: string, status: 'adopted' | 'dismissed') => {
      try {
        const res = await apiFetch('/api/colleague-submissions', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          submissions?: ColleagueSubmissionIndexItem[];
        } | null;
        if (res.ok && json?.ok && Array.isArray(json.submissions)) {
          setColleagueSubs(json.submissions);
        } else {
          setColleagueSubs((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
        }
      } catch {
        setColleagueSubs((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
      }
    },
    []
  );

  const handleMergeColleagueDraft = useCallback(
    (sub: ColleagueSubmissionDetail) => {
      const { nextDraft, addedTotal } = mergeColleagueSubmissionIntoDraft(state, sub.draft);
      setState(nextDraft);
      setMainTab('daily');
      setColleagueInboxOpen(false);
      void updateColleagueSubmissionStatus(sub.id, 'adopted');
      showToast(`已合併 ${sub.author} 投稿共 ${addedTotal} 項新紀錄至今日草稿`);
    },
    [showToast, state, updateColleagueSubmissionStatus]
  );

  const handleReplaceColleagueDraft = useCallback(
    (sub: ColleagueSubmissionDetail) => {
      saveConflictBackup(
        state,
        history,
        localUpdatedAtRef.current || Date.now(),
        sub.submittedAt || Date.now(),
        `採納 ${sub.author} 投稿前自動備份`
      );
      setState({
        ...sub.draft,
        baselines: normalizeBaselines(sub.draft.baselines),
      });
      setMainTab('daily');
      setColleagueInboxOpen(false);
      void updateColleagueSubmissionStatus(sub.id, 'adopted');
      showToast(`已載入 ${sub.author} 投稿，原草稿已存於歷史抽屜備份`);
    },
    [history, saveConflictBackup, showToast, state, updateColleagueSubmissionStatus]
  );

  const handleDismissColleagueSub = useCallback(
    (id: string) => {
      void updateColleagueSubmissionStatus(id, 'dismissed');
      showToast('已略過此筆同事投稿');
    },
    [showToast, updateColleagueSubmissionStatus]
  );

  const hasReportData = useCallback((draft: DailyReportState, hist: HistoryRecord[]) => {
    if (Array.isArray(hist) && hist.length > 0) return true;
    return Boolean(
      draft.drivenRows?.length ||
        draft.preboreRows?.length ||
        draft.pipeRows?.length ||
        draft.predrillRows?.length ||
        draft.settingOutRows?.length ||
        draft.splicingNdtRows?.length ||
        draft.bitumenBevelRows?.length ||
        draft.pileShoeRows?.length ||
        draft.cutHPileRows?.length ||
        draft.pileTopLevelRows?.length ||
        draft.machineNotes?.length ||
        hasActivePlantCounts(draft.plantCounts) ||
        String(draft.remarks || '').trim() ||
        String(draft.pipeBackfillPiles || '').trim()
    );
  }, [isReadOnly]);

  const fetchBlowcountSuggestions = useCallback(async () => {
    if (isReadOnly) return;
    setLoadingBcSuggestions(true);
    try {
      const res = await apiFetch('/api/blowcount-suggestions', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: BlowcountSuggestionsPayload | null;
      } | null;
      if (res.ok && json?.ok && json.data && Array.isArray(json.data.suggestions)) {
        setBcSuggestions(json.data.suggestions);
        setBcGeneratedAtHkt(json.data.generatedAtHkt || '');
      }
    } catch {
      // keep existing suggestions on network error
    } finally {
      setLoadingBcSuggestions(false);
    }
  }, [isReadOnly]);

  const markBcHandled = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setHandledBcIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids])).slice(-500);
      try {
        localStorage.setItem(HANDLED_BC_SUGGESTIONS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [isReadOnly]);

  const handleImportBcSuggestions = useCallback(
    (items: BlowcountSuggestion[]) => {
      if (!items.length) return;
      let addedCount = 0;
      const handled: string[] = [];
      setState((prev) => {
        const existingPiles = new Set(prev.drivenRows.map((r) => normalizeSuggestionPileNo(r.pileNo)));
        const additions = [];
        for (const item of items) {
          const id = getSuggestionId(item);
          const pileKey = normalizeSuggestionPileNo(item.pileNo);
          if (!pileKey || existingPiles.has(pileKey)) continue;
          existingPiles.add(pileKey);
          handled.push(id);
          addedCount += 1;
          additions.push({
            id: `bc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            machine: String(item.machine || '').trim() || MACHINE_PRESETS.driven[0] || 'EX05',
            pileNo: pileKey,
            fromDepth: formatSuggestionDepth(item.fromDepth),
            toDepth: formatSuggestionDepth(item.toDepth),
            status: mapSuggestionStatus(item.status),
          });
        }
        if (!additions.length) return prev;
        return {
          ...prev,
          drivenRows: [...prev.drivenRows, ...additions],
        };
      });
      if (handled.length) markBcHandled(handled);
      if (addedCount > 0) {
        showToast(`已匯入 ${addedCount} 筆數錘建議至目前草稿`);
      }
    },
    [markBcHandled, showToast]
  );

  const handleUpdateBcDepth = useCallback(
    (item: BlowcountSuggestion) => {
      const pileKey = normalizeSuggestionPileNo(item.pileNo);
      const nextFrom = formatSuggestionDepth(item.fromDepth);
      const nextTo = formatSuggestionDepth(item.toDepth);
      setState((prev) => ({
        ...prev,
        drivenRows: prev.drivenRows.map((row) =>
          normalizeSuggestionPileNo(row.pileNo) === pileKey
            ? {
                ...row,
                fromDepth: nextFrom || row.fromDepth,
                toDepth: nextTo || row.toDepth,
              }
            : row
        ),
      }));
      markBcHandled([getSuggestionId(item)]);
      showToast(`已更新 S2-${pileKey} 深度為 ${nextFrom || '-'} -> ${nextTo || '-'}m`);
    },
    [markBcHandled, showToast]
  );

  const handleIgnoreBcSuggestion = useCallback(
    (id: string) => {
      markBcHandled([id]);
    },
    [markBcHandled]
  );

  const pendingBcCount = useMemo(() => {
    const handledSet = new Set(handledBcIds);
    return bcSuggestions.filter((item) => !handledSet.has(getSuggestionId(item))).length;
  }, [bcSuggestions, handledBcIds]);

  const pullFromCloud = useCallback(
    async (manual = false) => {
      if (manual && !isColleagueMode) void fetchBlowcountSuggestions();
      if (!manual && !isColleagueMode && (dirtyRef.current || pushingRef.current)) return;
      if (manual) setCloudStatus('syncing');
      try {
        const res = await apiFetch('/api/daily-sync', { cache: 'no-store' });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: {
            draft: DailyReportState;
            history?: HistoryRecord[];
            customMachines?: CustomMachinesMap;
            updatedAt: number;
            deviceId?: string;
            savedAt?: string;
          } | null;
        } | null;

        if (!res.ok || !json?.ok) {
          setCloudStatus('offline');
          if (manual) showToast('雲端連線失敗，已保留本機紀錄');
          return;
        }

        const remote = json.data;
        if (!remote) {
          cloudReadyRef.current = true;
          if (!isReadOnly && !isColleagueMode && hasReportData(state, history)) {
            const initTs = localUpdatedAtRef.current || Date.now();
            localUpdatedAtRef.current = initTs;
            await pushToCloud(state, history, customMachines, true);
            if (manual) showToast('已將本機進度上傳建立雲端同步基準');
          } else {
            setCloudStatus('synced');
          }
          return;
        }

        cloudReadyRef.current = true;
        if (isColleagueMode) {
          if (Array.isArray(remote.history)) {
            setHistory(
              remote.history.map((h) => ({
                ...h,
                state: { ...h.state, baselines: normalizeBaselines(h.state.baselines) },
              }))
            );
          }
          if (remote.customMachines !== undefined) {
            setCustomMachines(normalizeCustomMachines(remote.customMachines));
          }
          if (remote.draft?.baselines) {
            const freshBaselines = normalizeBaselines(remote.draft.baselines);
            setState((prev) => ({
              ...prev,
              baselines: hasDailyEntries(prev)
                ? {
                    ...prev.baselines,
                    drivenTotal: freshBaselines.drivenTotal,
                    preboreTotal: freshBaselines.preboreTotal,
                    pipeTotal: freshBaselines.pipeTotal,
                  }
                : freshBaselines,
            }));
          }
          setCloudStatus('synced');
          setCloudSyncedAt(remote.savedAt || new Date(remote.updatedAt).toISOString());
          if (manual) showToast('已唯讀更新最新正式底數與歷史紀錄，不會寫入主庫');
          return;
        }
        if (isReadOnly) {
          applyRemoteSnapshot(remote);
          if (manual) showToast('已重新載入最新雲端唯讀資料');
          return;
        }
        const remoteHistLen = Array.isArray(remote.history) ? remote.history.length : 0;
        const remoteHasData = hasReportData(remote.draft, remote.history || []);
        const localHasData = hasReportData(state, history);
        if ((!remoteHasData && localHasData) || (remoteHistLen === 0 && history.length > 0)) {
          await pushToCloud(state, history, customMachines, true);
          if (manual) showToast('已保護本機歷史並同步至雲端');
          return;
        }

        const localTs = localUpdatedAtRef.current;
        if (remote.updatedAt > localTs || (!localTs && remote.updatedAt > 0)) {
          applyRemoteSnapshot(remote);
          if (manual) showToast('已從雲端載入最新進度');
        } else if (dirtyRef.current || (localTs > remote.updatedAt && remote.deviceId !== deviceIdRef.current)) {
          await pushToCloud(state, history, customMachines, false);
          if (manual) showToast('已將本機最新進度同步至雲端');
        } else {
          if (remote.customMachines !== undefined) {
            const normalizedRemoteMachines = normalizeCustomMachines(remote.customMachines);
            if (JSON.stringify(normalizedRemoteMachines) !== JSON.stringify(customMachines)) {
              setCustomMachines(normalizedRemoteMachines);
            }
          }
          setCloudStatus('synced');
          setCloudSyncedAt(remote.savedAt || new Date(remote.updatedAt).toISOString());
          if (manual) showToast('電腦與手機進度已屬最新同步');
        }
      } catch {
        setCloudStatus('offline');
        if (manual) showToast('無法連線雲端同步服務');
      }
    },
    [applyRemoteSnapshot, customMachines, fetchBlowcountSuggestions, hasReportData, history, isColleagueMode, isReadOnly, pushToCloud, showToast, state]
  );

  const pullRef = useRef(pullFromCloud);
  pullRef.current = pullFromCloud;

  useEffect(() => {
    void pullRef.current(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void pullRef.current(false);
      }
    };
    const onFocus = () => {
      void pullRef.current(false);
    };
    let reconnectTimer: number | undefined;
    const onOnline = () => {
      setIsOffline(false);
      if (isReadOnly || isColleagueMode) return;
      if (dirtyRef.current) {
        reconnectTimer = window.setTimeout(() => {
          void pushToCloud(state, history, customMachines, false);
        }, 800);
      } else {
        void pullRef.current(false);
      }
    };
    const onOffline = () => {
      setIsOffline(true);
      setCloudStatus('offline');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const timer = window.setInterval(() => {
      if (!document.hidden && !dirtyRef.current && !pushingRef.current) {
        void pullRef.current(false);
      }
    }, 120000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      window.clearInterval(timer);
    };
  }, [customMachines, history, isColleagueMode, isReadOnly, pushToCloud, state]);

  useEffect(() => {
    if (isReadOnly || isColleagueMode) return;
    if (mountSkipRef.current) {
      mountSkipRef.current = false;
      return;
    }
    if (applyingRemoteRef.current || !cloudReadyRef.current) return;
    const now = Date.now();
    localUpdatedAtRef.current = now;
    dirtyRef.current = true;
    try {
      localStorage.setItem(UPDATED_AT_KEY, String(now));
    } catch {
      // ignore storage quota errors
    }
    const timer = window.setTimeout(() => {
      void pushToCloud(state, history, customMachines, false);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [isReadOnly, state, history, customMachines, pushToCloud]);

  const syncFromCmt = useCallback(
    async (silent = false) => {
      setSyncingCmt(true);
      if (!silent) void fetchBlowcountSuggestions();
      try {
        // 1. Authoritative local Summary baseline takes precedence over legacy CMT API
        try {
          const sumRes = await apiFetch('/api/summary-baseline', { cache: 'no-store' });
          const sumJson = (await sumRes.json().catch(() => null)) as {
            ok?: boolean;
            data?: {
              sourceSummary?: string;
              pushedAtHkt?: string;
              savedAt?: string;
              baselines?: BaselineCounts;
              pileZones?: Record<string, string>;
            } | null;
          } | null;

          if (sumRes.ok && sumJson?.ok && sumJson.data?.baselines) {
            const b = normalizeBaselines(sumJson.data.baselines);
            setState((prev) => {
              const hasEntries = hasDailyEntries(prev);
              return {
                ...prev,
                baselines: !silent || !hasEntries
                  ? b
                  : {
                      ...prev.baselines,
                      drivenTotal: b.drivenTotal,
                      preboreTotal: b.preboreTotal,
                      pipeTotal: b.pipeTotal,
                    },
              };
            });
            if (sumJson.data.pileZones && Object.keys(sumJson.data.pileZones).length > 0) {
              setLiveZones((prevZones) => {
                const merged = { ...prevZones, ...sumJson.data!.pileZones };
                if (!isReadOnly) {
                  try {
                    localStorage.setItem(ZONES_CACHE_KEY, JSON.stringify(merged));
                  } catch {
                    // ignore storage quota errors
                  }
                }
                return merged;
              });
            }
            setCmtSyncedAt(sumJson.data.savedAt || new Date().toISOString());
            if (!silent) {
              showToast(
                `已同步正式總表基準：工字 ${b.drivenFinalSet}/${b.drivenTotal} · 預鑽 ${b.preboreCompleted}/${b.preboreTotal} · 管樁 ${b.pipeWorked}/${b.pipeTotal}`
              );
            }
            return;
          }
        } catch {
          // fall through to legacy CMT sync when summary-baseline is unavailable
        }

        // 2. Fallback to legacy CMT system API only when summary-baseline has no snapshot yet
        const res = await apiFetch('/api/cmt-sync', { cache: 'no-store' });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          syncedAt?: string;
          baselines?: BaselineCounts;
          pileZones?: Record<string, string>;
          error?: string;
        } | null;

        if (res.ok && data?.ok && data.baselines) {
          const b = data.baselines;
          if (!silent) {
            setState((prev) => ({
              ...prev,
              baselines: {
                ...prev.baselines,
                drivenFinalSet: b.drivenFinalSet,
                preboreCompleted: b.preboreCompleted,
              },
            }));
          }
          if (data.pileZones && Object.keys(data.pileZones).length > 0) {
            setLiveZones((prevZones) => {
              const merged = { ...prevZones, ...data.pileZones };
              if (!isReadOnly) {
                try {
                  localStorage.setItem(ZONES_CACHE_KEY, JSON.stringify(merged));
                } catch {
                  // ignore storage quota errors
                }
              }
              return merged;
            });
          }
          setCmtSyncedAt(data.syncedAt || new Date().toISOString());
          if (!silent) {
            showToast(
              `總表基準暫缺，已後備同步 CMT：工字 ${b.drivenFinalSet}/${DEFAULT_BASELINES.drivenTotal} · 預鑽 ${b.preboreCompleted}/${DEFAULT_BASELINES.preboreTotal}`
            );
          }
        } else if (!silent) {
          showToast(data?.error ? `基準同步失敗：${data.error}` : '無法連線雲端基準，目前保留本機基準');
        }
      } catch {
        if (!silent) {
          showToast('無法連線雲端基準，目前保留本機基準');
        }
      } finally {
        setSyncingCmt(false);
      }
    },
    [fetchBlowcountSuggestions, isReadOnly, showToast]
  );

  useEffect(() => {
    void syncFromCmt(true);
    void fetchBlowcountSuggestions();
  }, [fetchBlowcountSuggestions, syncFromCmt]);

  const stats = useMemo(() => computeReportStats(state), [state]);
  const previewText = useMemo(() => formatWhatsAppReport(state, liveZones), [state, liveZones]);
  const isDateSaved = useMemo(() => history.some((h) => h.date === state.date), [history, state.date]);
  const previousPlantSource = useMemo(() => {
    const prior = history
      .filter((h) => h.date < state.date && hasActivePlantCounts(h.state?.plantCounts))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!prior || !prior.state?.plantCounts) return null;
    return {
      date: prior.date,
      entries: prior.state.plantCounts.map((p) => ({
        category: p.category,
        count: Math.max(Number(p.count) || 0, Array.isArray(p.codes) ? p.codes.length : 0),
        codes: Array.isArray(p.codes) ? [...p.codes] : [],
      })),
    };
  }, [history, state.date]);

  const handleSyncBlowcountSessionsToDaily = useCallback(
    (sessions: BcDailySyncSession[], label: string) => {
      let resultSummary = { addedCount: 0, updatedCount: 0, filledSectionsCount: 0, machinesToRegister: [] as string[] };
      setState((prev) => {
        const res = mergeBlowcountSessionsIntoDrivenRows(prev.drivenRows, sessions);
        resultSummary = {
          addedCount: res.addedCount,
          updatedCount: res.updatedCount,
          filledSectionsCount: res.filledSectionsCount,
          machinesToRegister: res.machinesToRegister,
        };
        return {
          ...prev,
          drivenRows: res.nextRows,
        };
      });
      window.setTimeout(() => {
        for (const m of resultSummary.machinesToRegister) {
          registerCustomMachine('driven', m, true);
        }
        const parts: string[] = [];
        if (resultSummary.addedCount > 0) parts.push(`新增 ${resultSummary.addedCount} 列`);
        if (resultSummary.updatedCount > 0) parts.push(`更新 ${resultSummary.updatedCount} 列`);
        if (resultSummary.filledSectionsCount > 0) parts.push(`帶入節數 ${resultSummary.filledSectionsCount} 節`);
        showToast(`已同步 ${label} 至今日日報：${parts.join('、') || '無新變動'}`);
      }, 0);
    },
    [registerCustomMachine, showToast]
  );

  const handleCarryOverPreviousPlants = () => {
    if (!previousPlantSource) return;
    setState((prev) => ({
      ...prev,
      plantCounts: previousPlantSource.entries.map((p) => ({ ...p, codes: [...p.codes] })),
    }));
    showToast(`已帶入 ${formatDisplayDate(previousPlantSource.date)} 的機械配置`);
  };

  const editorSplicingSecNo = 2;
  const editorPreboreSecNo = 3;
  const editorPipeSecNo = 4;
  const editorSettingOutSecNo = state.includePredrill ? 6 : 5;
  const editorQcCutSecNo = editorSettingOutSecNo + 1;
  const editorPlantSecNo = editorQcCutSecNo + 1;
  const editorRemarkSecNo = editorPlantSecNo + 1;
  const serialUsageMap = useMemo(
    () => buildSerialUsageMap(stockItems, history, state),
    [stockItems, history, state]
  );
  const pileTopLevelHistoryMap = useMemo(
    () => collectPileTopLevelHistory(state, history),
    [state, history]
  );
  const qcMap = useMemo(
    () => buildQcMutualExclusionMap(stockItems, history, state),
    [stockItems, history, state]
  );
  const draftQcConflicts = useMemo(
    () => listDraftQcConflicts(state, qcMap),
    [state, qcMap]
  );
  const draftShoeIssues = useMemo(
    () => listDraftShoeComplianceIssues(state, qcMap),
    [state, qcMap]
  );
  const shoeErrors = useMemo(
    () => draftShoeIssues.filter((x) => x.severity === 'error'),
    [draftShoeIssues]
  );
  const shoeWarnings = useMemo(
    () => draftShoeIssues.filter((x) => x.severity === 'warning'),
    [draftShoeIssues]
  );
  const pileKnownSections = useMemo(
    () => buildPileKnownSectionsMap(scheduleSectionsMap, history, state),
    [scheduleSectionsMap, history, state]
  );
  const draftCutCutoffIssues = useMemo(
    () => listDraftCutCutoffIssues(state, pileElevationMap, stockItems, history, pileKnownSections),
    [state, pileElevationMap, stockItems, history, pileKnownSections]
  );
  const historicalDepths = useMemo(
    () => ({
      driven: buildHistoricalDepthMap(history, state.date, 'driven'),
      prebore: buildHistoricalDepthMap(history, state.date, 'prebore'),
      pipe: buildHistoricalDepthMap(history, state.date, 'pipe'),
      predrill: buildHistoricalDepthMap(history, state.date, 'predrill'),
    }),
    [history, state.date]
  );

  const copyText = async (txt: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(txt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      showToast('已複製完整 WhatsApp 日報到剪貼簿');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('瀏覽器阻擋自動複製，請手動全選文字框複製');
    }
  };

  const handleLoadSample = () => {
    const parsed = parseLegacyReport(SAMPLE_23_11_TEXT, {
      ...state.baselines,
      drivenFinalSet: 9,
      preboreCompleted: 15,
      pipeWorked: 324,
    });
    setState(parsed);
    showToast('已載入 23/11/2026 範例日報並自動計算米數與狀態');
  };

  const handleImport = (rawText: string) => {
    const parsed = parseLegacyReport(rawText, state.baselines);
    setState(parsed);
    registerMachinesFromState(parsed);
    showToast(`已成功匯入 ${formatDisplayDate(parsed.date)} 報表`);
  };

  const handleClearToday = () => {
    const opening = getOpeningBaselinesForDate(state.date, history, state.baselines);
    setState({
      ...createEmptyState(opening),
      date: state.date,
      formatMode: state.formatMode,
      showZone: state.showZone,
    });
    showToast('已清空當日進度欄位，並保留開工前累計底數');
  };

  const handleDateChange = (newDate: string) => {
    if (!newDate || newDate === state.date) return;
    if (!hasDailyEntries(state)) {
      const existing = history.find((h) => h.date === newDate);
      if (existing) {
        setState({
          ...existing.state,
          baselines: normalizeBaselines(existing.state.baselines),
        });
        showToast(`已載入 ${formatDisplayDate(newDate)} 歷史紀錄`);
        return;
      }
      const opening = getOpeningBaselinesForDate(newDate, history, state.baselines);
      setState((prev) => ({
        ...prev,
        date: newDate,
        baselines: opening,
      }));
      showToast(`已切換至 ${formatDisplayDate(newDate)} 並對齊開工前底數`);
      return;
    }
    setState((prev) => ({ ...prev, date: newDate }));
  };

  const handleSaveReport = () => {
    if (isColleagueMode) {
      try {
        localStorage.setItem(COLLEAGUE_DRAFT_KEY, JSON.stringify(state));
      } catch {
        // ignore storage quota errors
      }
      showToast('已存本機草稿，確認無誤請按同步');
      return;
    }
    const prevRec = history.find((h) => h.date === state.date);
    const wasSaved = Boolean(prevRec);
    registerMachinesFromState(state);
    const rec = buildHistoryRecord(state, liveZones);
    const { nextHistory, cascadedCount } = cascadeBaselinesToSubsequentHistory(
      history,
      rec,
      prevRec,
      liveZones
    );
    setHistory(nextHistory);
    if (cascadedCount > 0) {
      showToast(
        `已更新 ${formatDisplayDate(state.date)} 日報紀錄，並自動順推後續 ${cascadedCount} 日累計底數`
      );
    } else {
      showToast(
        wasSaved
          ? `已更新 ${formatDisplayDate(state.date)} 日報紀錄，累計總數維持不變`
          : `已儲存 ${formatDisplayDate(state.date)} 日報紀錄，累計總數維持不變`
      );
    }
  };

  const handleStartNextDay = () => {
    registerMachinesFromState(state);
    let nextHistory = history;
    const prevRec = history.find((h) => h.date === state.date);
    if (hasDailyEntries(state) || !prevRec) {
      const rec = buildHistoryRecord(state, liveZones);
      const cascaded = cascadeBaselinesToSubsequentHistory(history, rec, prevRec, liveZones);
      nextHistory = cascaded.nextHistory;
      setHistory(nextHistory);
    }

    const todayHk = getTodayHkIso();
    const nextDate = todayHk > state.date ? todayHk : addDaysIso(state.date, 1);
    const existingNext = nextHistory.find((h) => h.date === nextDate);

    if (existingNext) {
      setState({
        ...existingNext.state,
        baselines: normalizeBaselines(existingNext.state.baselines),
      });
      showToast(`已切換並載入已存的 ${formatDisplayDate(nextDate)} 日報`);
      return;
    }

    const carriedBaselines = normalizeBaselines({
      ...state.baselines,
      drivenFinalSet: stats.drivenFinalSetCum,
      preboreCompleted: stats.preboreCompletedCum,
      pipeWorked: stats.pipeWorkedCum,
    });

    setState({
      ...createEmptyState(carriedBaselines),
      date: nextDate,
      formatMode: state.formatMode,
      showZone: state.showZone,
    });
    showToast(
      `已開新一日 ${formatDisplayDate(nextDate)}，開工底數已結轉為工字 ${carriedBaselines.drivenFinalSet}/${carriedBaselines.drivenTotal} · 預鑽 ${carriedBaselines.preboreCompleted}/${carriedBaselines.preboreTotal}`
    );
  };

  const addIdleNote = (section: 'driven' | 'prebore' | 'pipe', machine: string) => {
    setState((prev) => ({
      ...prev,
      machineNotes: [
        ...prev.machineNotes,
        {
          id: `idle-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          section,
          machine,
          note: '全日維修保養及執場',
        },
      ],
    }));
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(previewText)}`;

  useEffect(() => {
    document.documentElement.lang = isEn ? 'en' : 'zh-Hant';
    document.title = isReadOnly
      ? isEn
        ? 'P4030 Site 2 — Cheung Muk Tau Engineering Portal'
        : 'P4030 Site 2 — 樟木頭工程資料入口'
      : isEn
        ? 'P4030 Site 2 — Engineering Portal & Daily Report'
        : 'P4030 Site 2 — 地盤工程入口及日報系統';
  }, [isEn, isReadOnly]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F2F5F3] pb-24 text-[#1F2328] lg:pb-12">
      {/* Top Toast */}
      {toast && (
        <div className="fixed left-1/2 top-4 z-50 w-[92vw] max-w-md -translate-x-1/2 rounded-2xl bg-[#0D253D] px-4 py-2.5 text-center text-sm font-semibold text-white shadow-xl border border-[#1B3856] sm:w-auto sm:rounded-full sm:py-2 sm:text-xs">
          {toast}
        </div>
      )}

      {/* Sticky Unified Navy Header — Option A GitHub + Stripe Hybrid */}
      <header className="border-b border-[#1B3856] bg-[#0D253D] text-white shadow-sm lg:sticky lg:top-0 lg:z-30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 lg:px-6 lg:py-2.5">
          <button
            type="button"
            onClick={() => setMainTab('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#08872B] text-white shadow-xs lg:h-9 lg:w-9">
              <Hammer className="h-4 w-4 lg:h-5 lg:w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-[#08872B] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-white">
                  P4030 SITE 2
                </span>
                {isColleagueMode ? (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-100">
                    <ShieldCheck className="h-3 w-3" />
                    {isEn ? 'Colleague Sync' : '外網協作版'}
                  </span>
                ) : isReadOnly && (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-100">
                    <Eye className="h-3 w-3" />
                    {isEn ? 'View-Only' : '唯讀查閱版'}
                  </span>
                )}
                <h1 className="text-base font-extrabold tracking-tight text-white lg:text-lg">
                  {isReadOnly
                    ? isEn
                      ? 'Cheung Muk Tau Engineering Portal'
                      : '樟木頭工程資料入口'
                    : isEn
                      ? 'Site 2 Engineering Portal & Daily Report'
                      : '地盤工程入口及日報系統'}
                </h1>
              </div>
              <p className="hidden text-[11px] text-slate-300 sm:block">
                {isReadOnly
                  ? isEn
                    ? 'Browse daily progress reports, interactive pile map, schedules, and official PDFs'
                    : '查閱每日進度日報、互動樁位地圖、總表與最新正式圖紙 PDF'
                  : isEn
                    ? 'WhatsApp daily report generator, interactive pile map, schedules, and official PDFs'
                    : '整合 WhatsApp 日報、互動樁位地圖、總表查詢與最新正式圖紙 PDF'}
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
            <nav className="inline-flex flex-wrap rounded-lg border border-white/15 bg-[#091B2D]/70 p-0.5">
              <button
                type="button"
                onClick={() => setMainTab('home')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  mainTab === 'home'
                    ? 'bg-[#08872B] text-white shadow-2xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {isEn ? 'Home' : '主頁'}
              </button>
              <button
                type="button"
                onClick={() => setMainTab('daily')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  mainTab === 'daily'
                    ? 'bg-[#08872B] text-white shadow-2xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {isReadOnly ? (isEn ? 'Daily Reports' : '進度日報') : isEn ? 'Daily Editor' : '日報編輯'}
              </button>
              {!isReadOnly && !isColleagueMode && (
                <button
                  type="button"
                  onClick={() => setMainTab('blowcount')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    mainTab === 'blowcount'
                      ? 'bg-[#08872B] text-white shadow-2xs'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  {isEn ? 'Blow Count' : '數錘'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMainTab('schedule')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  mainTab === 'schedule'
                    ? 'bg-[#08872B] text-white shadow-2xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                {isEn ? 'Schedules' : '總表查詢'}
              </button>
              <button
                type="button"
                onClick={() => setMainTab('docs')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  mainTab === 'docs'
                    ? 'bg-[#08872B] text-white shadow-2xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                {isEn ? 'Drawings PDF' : '圖紙 PDF'}
              </button>
              {!isReadOnly && !isColleagueMode && (
                <button
                  type="button"
                  onClick={() => setMainTab('preborecalc')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    mainTab === 'preborecalc'
                      ? 'bg-[#08872B] text-white shadow-2xs'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {isEn ? 'Pre-bore Calc' : '預鑽計數'}
                </button>
              )}
              <a
                href={getPileMapUrl()}
                onClick={openPileMapFromGas}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-extrabold text-sky-200 transition hover:bg-white/10 hover:text-white"
              >
                <MapIcon className="h-3.5 w-3.5 text-sky-300" />
                {isEn ? 'Pile Map' : '樁位地圖'}
              </a>
            </nav>

            <button
              type="button"
              onClick={() => void pullFromCloud(true)}
              title={
                isColleagueMode
                  ? isEn
                    ? 'Reload latest cloud data'
                    : '重新載入最新雲端紀錄'
                  : isReadOnly
                    ? isEn
                    ? 'Reload latest read-only cloud data'
                    : '重新載入最新雲端唯讀資料'
                  : isEn
                    ? 'Sync latest progress between PC and mobile'
                    : '點擊立即與雲端雙向同步 PC 與手機最新進度'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                isOffline || pendingSyncCount > 0
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                  : cloudStatus === 'synced'
                    ? 'border-emerald-400/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
                    : cloudStatus === 'syncing'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                      : 'border-white/20 bg-white/10 text-slate-100 hover:bg-white/20'
              }`}
            >
              <Cloud className={`h-3.5 w-3.5 ${cloudStatus === 'syncing' ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">
                {cloudStatus === 'syncing'
                  ? isEn
                    ? 'Syncing'
                    : '同步中'
                  : isOffline || pendingSyncCount > 0
                    ? isEn
                      ? 'Offline Pending'
                      : '離線待同步'
                    : cloudStatus === 'synced'
                      ? `${isEn ? 'Synced' : '已同步'}${cloudSyncedAt ? ` ${new Date(cloudSyncedAt).toLocaleTimeString(isEn ? 'en-GB' : 'zh-HK', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                      : cloudStatus === 'offline'
                        ? isEn
                          ? 'Offline'
                          : '離線'
                        : isEn
                          ? 'Connecting'
                          : '連線中'}
              </span>
              {(isOffline || pendingSyncCount > 0) && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold text-slate-950 sm:hidden">
                  !
                </span>
              )}
            </button>

            {!isReadOnly && !isColleagueMode && (
              <button
                type="button"
                onClick={() => {
                  setColleagueInboxOpen(true);
                  void fetchColleagueSubmissions();
                }}
                title={isEn ? 'Review colleague draft submissions' : '審核同事提交的日報草稿'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-white/20 cursor-pointer"
              >
                <span>{isEn ? 'Submissions' : '同事投稿'}</span>
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    pendingColleagueCount > 0 ? 'bg-rose-500 text-white' : 'bg-white/20 text-white'
                  }`}
                >
                  {pendingColleagueCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={cycleFontScale}
              title={isEn ? 'Switch text size' : '切換版面字體大小'}
              className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-100 transition hover:bg-white/20 cursor-pointer"
            >
              {isEn
                ? `Text: ${fontScale === 'auto' ? 'Auto' : fontScale === 'large' ? 'L' : 'XL'}`
                : `字體：${fontScale === 'auto' ? '自動' : fontScale === 'large' ? '大' : '特大'}`}
            </button>

            <div
              role="group"
              aria-label={isEn ? 'Switch language' : '切換介面語言'}
              className="inline-flex rounded-lg border border-white/20 bg-[#091B2D]/70 p-0.5"
            >
              <button
                type="button"
                onClick={() => handleSetLang('zh')}
                className={`rounded-md px-2 py-1 text-xs font-extrabold transition cursor-pointer ${
                  !isEn ? 'bg-[#08872B] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                繁
              </button>
              <button
                type="button"
                onClick={() => handleSetLang('en')}
                className={`rounded-md px-2 py-1 text-xs font-extrabold transition cursor-pointer ${
                  isEn ? 'bg-[#08872B] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Secondary Daily Actions Toolbar */}
      {!isReadOnly && mainTab === 'daily' && (
        <div className="border-b border-[#D2D9D4] bg-white/95">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1.5 px-3.5 py-2 lg:gap-2 lg:px-6">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1.5 text-xs font-semibold text-[#58635B]">
              <Calendar className="h-3.5 w-3.5 text-[#58635B]" />
              <input
                type="date"
                value={state.date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="bg-transparent font-mono text-xs font-bold text-[#1F2328] outline-none"
              />
            </label>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#F9FBF9] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {isEn ? 'Import' : '匯入舊報表'}
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#B45309] transition hover:border-[#B45309] hover:bg-[#FEF3C7]/60 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? '23/11 Sample' : '23/11 範例'}
            </button>

            {isColleagueMode ? (
              <button
                type="button"
                onClick={() => setColleagueSubmitOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#08872B] px-3 py-1.5 text-xs font-extrabold text-white shadow-2xs transition hover:bg-[#0D6731] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {isEn ? 'Sync' : '同步'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSuggestionsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#9BC0F0] bg-[#DEEBF4]/60 px-2.5 py-1.5 text-xs font-bold text-[#0055D5] transition hover:bg-[#DEEBF4] cursor-pointer"
              >
                <span>{isEn ? 'Blow Count' : '數錘建議'}</span>
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    pendingBcCount > 0 ? 'bg-[#0055D5] text-white' : 'bg-white text-[#0055D5]'
                  }`}
                >
                  {pendingBcCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setHistoryFocusSearch(true);
                setHistoryOpen(true);
              }}
              title={isEn ? 'Search records, Ctrl+K' : '搜尋紀錄，快捷鍵 Ctrl+K'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0D253D] transition hover:border-[#0055D5] hover:bg-[#DEEBF4]/40 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              {isEn ? 'Search' : '搜尋紀錄'}
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryFocusSearch(false);
                setHistoryOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#F9FBF9] cursor-pointer"
            >
              <RotateCcwClock className="h-3.5 w-3.5" />
              {isEn ? `History · ${history.length}` : `歷史 · ${history.length}`}
            </button>

            <button
              type="button"
              disabled={syncingCmt}
              onClick={() => void syncFromCmt(false)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-1.5 text-xs font-bold text-[#0D6731] transition hover:bg-[#D6F5E7] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingCmt ? 'animate-spin' : ''}`} />
              {syncingCmt ? (isEn ? 'Syncing...' : '同步中...') : isEn ? 'Sync Baseline' : '同步總表基準'}
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-3.5 pt-4 lg:px-6 lg:pt-5">
        {mainTab === 'home' ? (
          <PortalHome
            lang={lang}
            isReadOnly={isReadOnly}
            isColleagueMode={isColleagueMode}
            currentDateLabel={formatDisplayDate(state.date)}
            historyCount={history.length}
            stockCount={stockItems.length}
            cloudStatus={cloudStatus}
            cloudSyncedAt={cloudSyncedAt}
            stats={{
              drivenFinalSetCum: stats.drivenFinalSetCum,
              drivenTotal: state.baselines.drivenTotal,
              preboreCompletedCum: stats.preboreCompletedCum,
              preboreTotal: state.baselines.preboreTotal,
              pipeWorkedCum: stats.pipeWorkedCum,
              pipeTotal: state.baselines.pipeTotal,
              todayDrivenM: stats.drivenMeters,
              todayPreboreM: stats.preboreMeters,
              todayPipeM: stats.pipeMeters,
              todayTotalM: stats.totalMeters,
              todayEntryCount:
                state.drivenRows.length +
                state.preboreRows.length +
                state.pipeRows.length +
                (state.settingOutRows?.length || 0) +
                (state.splicingNdtRows?.length || 0) +
                (state.bitumenBevelRows?.length || 0) +
                (state.pileShoeRows?.length || 0) +
                (state.cutHPileRows?.length || 0) +
                (state.pileTopLevelRows?.length || 0),
              hasTodayDraft: hasDailyEntries(state),
            }}
            docsManifest={docsManifest}
            onRefresh={() => {
              void pullFromCloud(true);
              void refreshDocs(true);
            }}
            onOpenDaily={() => setMainTab('daily')}
            onOpenHistory={() => {
              if (isReadOnly) {
                setMainTab('daily');
              } else {
                setMainTab('daily');
                setHistoryFocusSearch(false);
                setHistoryOpen(true);
              }
            }}
            onOpenSchedule={(sub) => {
              setScheduleSubTab(sub);
              setMainTab('schedule');
            }}
            onOpenDocs={() => setMainTab('docs')}
            onOpenPreboreCalc={!isReadOnly && !isColleagueMode ? () => setMainTab('preborecalc') : undefined}
            onOpenBlowCount={!isReadOnly && !isColleagueMode ? () => setMainTab('blowcount') : undefined}
          />
        ) : !isReadOnly && !isColleagueMode && mainTab === 'blowcount' ? (
          <React.Suspense fallback={<LazyTabFallback label="載入數錘工具中…" />}>
            <BlowCountPanel
              initialPileNo={blowcountInitialPile}
              currentDraft={state}
              history={history}
              stockItems={stockItems}
              pileElevationMap={pileElevationMap}
              pileKnownSections={pileKnownSections}
              serialUsageMap={serialUsageMap}
              qcMap={qcMap}
              pileRecordsLinks={pileRecordsLinks}
              customDrivenMachines={customMachines.driven}
              onSyncSessionsToDaily={handleSyncBlowcountSessionsToDaily}
              onOpenDailyTab={() => setMainTab('daily')}
              onRegisterCustomMachine={(m) => registerCustomMachine('driven', m)}
              onShowToast={showToast}
            />
          </React.Suspense>
        ) : !isReadOnly && !isColleagueMode && mainTab === 'preborecalc' ? (
          <React.Suspense fallback={<LazyTabFallback label="載入預鑽深度計算器中…" />}>
            <PreboreCalcPanel
              lang={lang}
              currentDraft={state}
              history={history}
              docsManifest={docsManifest}
              onShowToast={showToast}
            />
          </React.Suspense>
        ) : mainTab === 'docs' ? (
          <React.Suspense fallback={<LazyTabFallback label="載入圖紙與文件庫中…" />}>
            <DocsLibraryPanel
              lang={lang}
              manifest={docsManifest}
              loading={docsLoading}
              onRefresh={() => void refreshDocs(true)}
            />
          </React.Suspense>
        ) : mainTab === 'schedule' ? (
          <React.Suspense fallback={<LazyTabFallback label="載入總表查詢中心中…" />}>
            <ScheduleHub
              lang={lang}
              currentDraft={state}
              history={history}
              stockItems={stockItems}
              docsManifest={docsManifest}
              onOpenDocsLibrary={() => setMainTab('docs')}
              initialSubTab={scheduleSubTab}
              onSubTabChange={setScheduleSubTab}
              onShowToast={showToast}
            />
          </React.Suspense>
        ) : isReadOnly ? (
          <ReadOnlyDailyViewer
            lang={lang}
            currentDraft={state}
            history={history}
            liveZones={liveZones}
            cloudSyncedAt={cloudSyncedAt}
            onRefresh={() => void pullFromCloud(true)}
            renderFormattedText={renderWhatsAppFormattedText}
            onCopied={showToast}
          />
        ) : (
        <>
        {/* Summary KPI Strip */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          <div className="rounded-xl border border-[#D2D9D4] bg-white p-3.5 shadow-[0_1px_3px_rgba(0,55,112,0.05)]">
            <div className="text-xs font-semibold text-[#58635B] lg:text-[11px]">Driven H-Pile 工字樁</div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="tabular-nums font-mono text-2xl font-extrabold text-[#1F2328] lg:text-xl">
                {stats.drivenMeters.toFixed(1)} <span className="text-xs font-semibold text-[#58635B]">m</span>
              </span>
              <span className="tabular-nums text-xs font-bold text-[#0D6731] lg:text-[11px]">
                累計 {stats.drivenFinalSetCum} / {state.baselines.drivenTotal}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#D2D9D4] bg-white p-3.5 shadow-[0_1px_3px_rgba(0,55,112,0.05)]">
            <div className="text-xs font-semibold text-[#58635B] lg:text-[11px]">Pre-boring 預鑽孔</div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="tabular-nums font-mono text-2xl font-extrabold text-[#1F2328] lg:text-xl">
                {stats.preboreMeters.toFixed(1)} <span className="text-xs font-semibold text-[#58635B]">m</span>
              </span>
              <span className="tabular-nums text-xs font-bold text-amber-700 lg:text-[11px]">
                累計 {stats.preboreCompletedCum} / {state.baselines.preboreTotal}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#D2D9D4] bg-white p-3.5 shadow-[0_1px_3px_rgba(0,55,112,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-semibold text-[#58635B] lg:text-[11px]">Pipe Pile 管樁牆</span>
              <span className="tabular-nums text-[10.5px] font-bold text-[#0055D5]">
                {stats.pipeBackfillToday > 0
                  ? `今日起貨 ${stats.pipeCompletedToday} · 回填 ${stats.pipeBackfillToday} 支`
                  : `今日起貨 ${stats.pipeCompletedToday} 支`}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="tabular-nums font-mono text-2xl font-extrabold text-[#1F2328] lg:text-xl">
                {stats.pipeMeters.toFixed(1)} <span className="text-xs font-semibold text-[#58635B]">m</span>
              </span>
              <span className="tabular-nums text-xs font-bold text-[#0055D5] lg:text-[11px]">
                累計 {stats.pipeWorkedCum} / {state.baselines.pipeTotal}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#D2D9D4] bg-white p-3.5 shadow-[0_1px_3px_rgba(0,55,112,0.05)]">
            <div className="text-xs font-semibold text-[#58635B] lg:text-[11px]">今日在場機數</div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="tabular-nums font-mono text-2xl font-extrabold text-[#1F2328] lg:text-xl">
                {stats.plantTotalCount} <span className="text-xs font-semibold text-[#58635B]">台</span>
              </span>
              <span className="tabular-nums text-xs font-bold text-[#0055D5] lg:text-[11px]">
                {(state.plantCounts || []).filter((p) => p.count > 0 || p.codes.length > 0).length} 類機種
              </span>
            </div>
          </div>

          <div className="col-span-2 rounded-xl border border-[#1B3856] bg-[#0D253D] p-3.5 text-white shadow-[0_1px_3px_rgba(0,55,112,0.12)] lg:col-span-1">
            <div className="text-xs font-semibold text-slate-300 lg:text-[11px]">今日總生產米數</div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1">
              <span className="tabular-nums font-mono text-2xl font-extrabold text-[#5FED83] lg:text-xl">
                {stats.totalMeters.toFixed(1)} <span className="text-xs font-semibold text-slate-300">m</span>
              </span>
              <button
                type="button"
                onClick={handleClearToday}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-white/20 cursor-pointer lg:px-2 lg:py-1 lg:text-[11px]"
              >
                <RefreshCw className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                重設今日
              </button>
            </div>
          </div>
        </motion.div>

        {/* Main 2-column workspace */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left Editor Column */}
          <div className="space-y-4 lg:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500">
                現場手機數錘可直接寫入下方工字樁進度與節數
              </span>
              <button
                type="button"
                onClick={() => {
                  const firstPile = state.drivenRows.find((r) => r.pileNo?.trim())?.pileNo || '';
                  setBlowcountInitialPile(firstPile);
                  setMainTab('blowcount');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-blue-900 transition hover:bg-blue-100 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5 text-blue-700" />
                開啟數錘 Blow Count
              </button>
            </div>
            <SectionCard
              section="driven"
              title="1. Driven H-Pile 工字樁"
              subtitle="校驗 Site 2 全部 1,543 支工字樁號 · 於終點隔離點選 Pre-final Set 或 Final Set 即自動計入累計"
              accentColor="amber"
              machines={effectiveMachines.driven}
              customMachines={customMachines.driven}
              onRegisterMachine={(m) => registerCustomMachine('driven', m)}
              onRemoveCustomMachine={(m) => removeCustomMachine('driven', m)}
              rows={state.drivenRows}
              currentDate={state.date}
              historicalDepths={historicalDepths.driven}
              liveZones={liveZones}
              stockItems={stockItems}
              serialUsageMap={serialUsageMap}
              qcMap={qcMap}
              pileKnownSections={pileKnownSections}
              onChangeRows={(drivenRows) => setState((prev) => ({ ...prev, drivenRows }))}
              idleNotes={state.machineNotes.filter((n) => n.section === 'driven')}
              onAddIdleNote={(m) => addIdleNote('driven', m)}
              onUpdateIdleNote={(id, patch) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
                }))
              }
              onRemoveIdleNote={(id) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.filter((n) => n.id !== id),
                }))
              }
              extraFooter={
                <PileTopLevelSection
                  type="driven"
                  currentDate={state.date}
                  entries={(state.pileTopLevelRows || []).filter((r) => r.type !== 'pipe')}
                  allHistoryMap={pileTopLevelHistoryMap}
                  onChangeEntries={(drivenEntries) =>
                    setState((prev) => ({
                      ...prev,
                      pileTopLevelRows: [
                        ...drivenEntries.map((r) => ({ ...r, type: 'driven' as const })),
                        ...(prev.pileTopLevelRows || []).filter((r) => r.type === 'pipe'),
                      ],
                    }))
                  }
                  onShowToast={showToast}
                />
              }
            />

            <SplicingNdtCard
              sectionNumber={editorSplicingSecNo}
              rows={state.splicingNdtRows || []}
              stockItems={stockItems}
              serialUsageMap={serialUsageMap}
              qcMap={qcMap}
              liveZones={liveZones}
              onChangeRows={(splicingNdtRows) => setState((prev) => ({ ...prev, splicingNdtRows }))}
              onShowToast={showToast}
            />

            <SectionCard
              section="prebore"
              title={`${editorPreboreSecNo}. Pre-boring 預鑽孔`}
              subtitle={`優先核對 ${PREBORE_ALL_PILES.length} 支 Pre-bore Schedule 清單 — ${PREBORE_REFUSAL_PILES.length} Refusal + ${PREBORE_PILOT_PILES.length} N200 · 於終點隔離點選「完成」自動計數`}
              accentColor="orange"
              machines={effectiveMachines.prebore}
              customMachines={customMachines.prebore}
              onRegisterMachine={(m) => registerCustomMachine('prebore', m)}
              onRemoveCustomMachine={(m) => removeCustomMachine('prebore', m)}
              rows={state.preboreRows}
              currentDate={state.date}
              historicalDepths={historicalDepths.prebore}
              liveZones={liveZones}
              onChangeRows={(preboreRows) => setState((prev) => ({ ...prev, preboreRows }))}
              idleNotes={state.machineNotes.filter((n) => n.section === 'prebore')}
              onAddIdleNote={(m) => addIdleNote('prebore', m)}
              onUpdateIdleNote={(id, patch) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
                }))
              }
              onRemoveIdleNote={(id) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.filter((n) => n.id !== id),
                }))
              }
            />

            <SectionCard
              section="pipe"
              title={`${editorPipeSecNo}. Pipe Pile 管樁牆`}
              subtitle={`校驗 Site 2 全部 ${PIPE_PILES.length} 支管樁編號 · 於終點隔離點選「完成」或「已回填」即自動計入累計並同步地圖狀態`}
              accentColor="emerald"
              machines={effectiveMachines.pipe}
              customMachines={customMachines.pipe}
              onRegisterMachine={(m) => registerCustomMachine('pipe', m)}
              onRemoveCustomMachine={(m) => removeCustomMachine('pipe', m)}
              rows={state.pipeRows}
              currentDate={state.date}
              historicalDepths={historicalDepths.pipe}
              liveZones={liveZones}
              onChangeRows={(pipeRows) => setState((prev) => ({ ...prev, pipeRows }))}
              idleNotes={state.machineNotes.filter((n) => n.section === 'pipe')}
              onAddIdleNote={(m) => addIdleNote('pipe', m)}
              onUpdateIdleNote={(id, patch) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
                }))
              }
              onRemoveIdleNote={(id) =>
                setState((prev) => ({
                  ...prev,
                  machineNotes: prev.machineNotes.filter((n) => n.id !== id),
                }))
              }
              extraFooter={
                <PileTopLevelSection
                  type="pipe"
                  currentDate={state.date}
                  entries={(state.pileTopLevelRows || []).filter((r) => r.type === 'pipe')}
                  allHistoryMap={pileTopLevelHistoryMap}
                  onChangeEntries={(pipeEntries) =>
                    setState((prev) => ({
                      ...prev,
                      pileTopLevelRows: [
                        ...(prev.pileTopLevelRows || []).filter((r) => r.type !== 'pipe'),
                        ...pipeEntries.map((r) => ({ ...r, type: 'pipe' as const })),
                      ],
                    }))
                  }
                  onShowToast={showToast}
                />
              }
            />

            {/* Optional Pre-drill Section Toggle */}
            <div className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-slate-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">附加 Pre-drill 預鑽進度 — 可選</h3>
                    <p className="text-[11px] text-slate-500">校驗 S2-PR01 至 S2-PR53 編號，平時無需輸出可保持關閉</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, includePredrill: !prev.includePredrill }))}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    state.includePredrill ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {state.includePredrill ? '已啟用' : '啟用此欄'}
                </button>
              </div>
              {state.includePredrill && (
                <div className="mt-3">
                  <SectionCard
                    section="predrill"
                    title="Pre-drill 預鑽工程"
                    subtitle="S2-PR01 至 S2-PR53 鑽探進度"
                    accentColor="slate"
                    machines={effectiveMachines.predrill}
                    customMachines={customMachines.predrill}
                    onRegisterMachine={(m) => registerCustomMachine('predrill', m)}
                    onRemoveCustomMachine={(m) => removeCustomMachine('predrill', m)}
                    rows={state.predrillRows}
                    currentDate={state.date}
                    historicalDepths={historicalDepths.predrill}
                    onChangeRows={(predrillRows) => setState((prev) => ({ ...prev, predrillRows }))}
                  />
                </div>
              )}
            </div>

            {/* Setting Out & Batch GL Card */}
            <SettingOutCard
              sectionNumber={editorSettingOutSecNo}
              entries={state.settingOutRows || []}
              liveZones={liveZones}
              onChangeEntries={(settingOutRows) => setState((prev) => ({ ...prev, settingOutRows }))}
              onShowToast={showToast}
            />

            {/* H-Pile Bitumen/Bevel, Pile Shoe & Cut HPile Card */}
            <HPileQcCutCard
              sectionNumber={editorQcCutSecNo}
              bitumenRows={state.bitumenBevelRows || []}
              pileShoeRows={state.pileShoeRows || []}
              cutRows={state.cutHPileRows || []}
              stockItems={stockItems}
              pileKnownSections={pileKnownSections}
              pileElevationMap={pileElevationMap}
              history={history}
              currentDraft={state}
              cutCutoffIssues={draftCutCutoffIssues}
              serialUsageMap={serialUsageMap}
              qcMap={qcMap}
              draftConflicts={draftQcConflicts}
              onChangeBitumenRows={(bitumenBevelRows) => setState((prev) => ({ ...prev, bitumenBevelRows }))}
              onChangePileShoeRows={(pileShoeRows) => setState((prev) => ({ ...prev, pileShoeRows }))}
              onChangeCutRows={(cutHPileRows) => setState((prev) => ({ ...prev, cutHPileRows }))}
              onShowToast={showToast}
            />

            {/* Plant Counts Card */}
            <PlantCountCard
              sectionNumber={editorPlantSecNo}
              entries={state.plantCounts || []}
              customCatalog={customPlantCatalog}
              onChangeEntries={(plantCounts) => setState((prev) => ({ ...prev, plantCounts }))}
              onRegisterCustomCategory={registerCustomPlantCategory}
              onRemoveCustomCategory={removeCustomPlantCategory}
              onRegisterCustomCode={registerCustomPlantCode}
              onRemoveCustomCode={removeCustomPlantCode}
              previousPlantSource={previousPlantSource}
              onCarryOverPrevious={handleCarryOverPreviousPlants}
            />

            {/* Remarks Card */}
            <section className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs sm:p-5">
              <h2 className="text-base font-bold text-slate-900">{editorRemarkSecNo}. 備註及機械動態</h2>
              <p className="text-xs text-slate-500">每行或以分號「;」分隔一項，輸出時自動排版為清單</p>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {REMARK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        remarks: prev.remarks.trim() ? `${prev.remarks.trim()}\n${chip}` : chip,
                      }))
                    }
                    className="rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={state.remarks}
                onChange={(e) => setState((prev) => ({ ...prev, remarks: e.target.value }))}
                placeholder="輸入機械維修、執場、轉位或其他交帶事項..."
                className="mt-3 w-full rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] p-3 text-xs leading-relaxed text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
              />
            </section>

            {/* Collapsible Baselines Editor */}
            <section className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs">
              <button
                type="button"
                onClick={() => setBaselineOpen((v) => !v)}
                className="flex w-full items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-slate-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      開工前累計底數設定 — 不含當日完成數
                      {cmtSyncedAt && (
                        <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          已同步總表 {new Date(cmtSyncedAt).toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      前一日底數：工字 {state.baselines.drivenFinalSet}/{state.baselines.drivenTotal} · 預鑽{' '}
                      {state.baselines.preboreCompleted}/{state.baselines.preboreTotal} · 管樁{' '}
                      {state.baselines.pipeWorked}/{state.baselines.pipeTotal} ｜ 連今日累計：工字{' '}
                      {stats.drivenFinalSetCum}/{state.baselines.drivenTotal} · 預鑽 {stats.preboreCompletedCum}/
                      {state.baselines.preboreTotal} · 管樁 {stats.pipeWorkedCum}/{state.baselines.pipeTotal}
                    </p>
                  </div>
                </div>
                {baselineOpen ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
              </button>

              {baselineOpen && (
                <div className="mt-4 space-y-3 border-t border-[#E4EBE6] pt-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">工字樁已 Final Set 底數</label>
                      <input
                        type="number"
                        value={state.baselines.drivenFinalSet}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            baselines: { ...prev.baselines, drivenFinalSet: Number(e.target.value) || 0 },
                          }))
                        }
                        className="tabular-nums mt-1 w-full rounded-lg border border-[#D2D9D4] px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Pre-bore 已完成底數</label>
                      <input
                        type="number"
                        value={state.baselines.preboreCompleted}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            baselines: { ...prev.baselines, preboreCompleted: Number(e.target.value) || 0 },
                          }))
                        }
                        className="tabular-nums mt-1 w-full rounded-lg border border-[#D2D9D4] px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Pipe Pile 已完成底數</label>
                      <input
                        type="number"
                        value={state.baselines.pipeWorked}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            baselines: { ...prev.baselines, pipeWorked: Number(e.target.value) || 0 },
                          }))
                        }
                        className="tabular-nums mt-1 w-full rounded-lg border border-[#D2D9D4] px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#E4EBE6] pt-2.5">
                    <span className="text-[11px] text-slate-500">
                      {`預設為截至 28/11/2026 收工基準：工字 ${DEFAULT_BASELINES.drivenFinalSet}/${DEFAULT_BASELINES.drivenTotal} · 預鑽 ${DEFAULT_BASELINES.preboreCompleted}/${DEFAULT_BASELINES.preboreTotal} · 管樁 ${DEFAULT_BASELINES.pipeWorked}/${DEFAULT_BASELINES.pipeTotal}`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setState((prev) => ({ ...prev, baselines: { ...DEFAULT_BASELINES } }));
                          showToast(
                            `已重設為 28/11/2026 收工基準：工字 ${DEFAULT_BASELINES.drivenFinalSet}/${DEFAULT_BASELINES.drivenTotal} · 預鑽 ${DEFAULT_BASELINES.preboreCompleted}/${DEFAULT_BASELINES.preboreTotal} · 管樁 ${DEFAULT_BASELINES.pipeWorked}/${DEFAULT_BASELINES.pipeTotal}`
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                      >
                        重設為 28/11 收工基準
                      </button>
                      <button
                        type="button"
                        disabled={syncingCmt}
                        onClick={() => void syncFromCmt(false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`h-3 w-3 ${syncingCmt ? 'animate-spin' : ''}`} />
                        {syncingCmt ? '同步中...' : '同步總表基準'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Sticky WhatsApp Preview Column */}
          <aside className="lg:sticky lg:top-20 lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-[#D2D9D4] bg-white shadow-[0_1px_3px_rgba(0,55,112,0.08)]">
              {/* Preview Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1B3856] bg-[#0D253D] px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-[#5FED83]" />
                  <span className="text-sm font-bold">WhatsApp 即時預覽</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg bg-[#091B2D] p-0.5 text-[11px] shrink-0">
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, formatMode: 'optimized' }))}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                        state.formatMode === 'optimized' ? 'bg-[#08872B] text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      標準優化版
                    </button>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, formatMode: 'classic' }))}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                        state.formatMode === 'classic' ? 'bg-[#08872B] text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      精簡舊版
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, showZone: prev.showZone === false }))}
                    className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      state.showZone !== false
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {state.showZone !== false ? '顯示 Zone ✓' : '隱藏 Zone'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, showQcInWhatsApp: prev.showQcInWhatsApp === false }))}
                    className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      state.showQcInWhatsApp !== false
                        ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                        : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {state.showQcInWhatsApp !== false ? '顯示 QC 及物料 ✓' : '隱藏 QC 及物料'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, showTopLevelInWhatsApp: prev.showTopLevelInWhatsApp !== true }))}
                    className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      state.showTopLevelInWhatsApp === true
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {state.showTopLevelInWhatsApp === true ? '顯示 Top Level ✓' : '隱藏 Top Level'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRawView((v) => !v)}
                    className="whitespace-nowrap rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    {rawView ? '氣泡效果' : '純文字'}
                  </button>
                </div>
              </div>

              {/* WhatsApp Chat Surface */}
              <div className="bg-[#EFEAE2] p-4">
                {draftQcConflicts.length > 0 && (
                  <div className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
                      <TriangleAlert className="h-4 w-4 shrink-0" />
                      <span>傳送前警告：有 {draftQcConflicts.length} 支工字同時有樁咀及黑油斜口紀錄</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-rose-900">
                      {draftQcConflicts.map((c) => c.serialNo).join('、')} — 請先返回 QC 卡片核對
                    </div>
                  </div>
                )}
                {shoeErrors.length > 0 && (
                  <div className="mb-3 rounded-xl border border-rose-400 bg-rose-50 px-3 py-2 text-xs text-rose-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
                      <TriangleAlert className="h-4 w-4 shrink-0" />
                      <span>傳送前樁咀驗收違規：共 {shoeErrors.length} 筆配對錯誤</span>
                    </div>
                    <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-rose-900">
                      {shoeErrors.map((it) => (
                        <li key={it.id}>
                          {it.pileNo} {it.positionLabel} {it.serialNo} — {it.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {shoeWarnings.length > 0 && (
                  <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
                      <TriangleAlert className="h-4 w-4 shrink-0" />
                      <span>傳送前樁咀提醒：共 {shoeWarnings.length} 筆 Refusal 底節尚未登記收樁咀</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-amber-900">
                      {shoeWarnings.map((it) => `${it.pileNo} ${it.positionLabel} ${it.serialNo}`).join('、')}
                    </div>
                  </div>
                )}
                {draftCutCutoffIssues.length > 0 && (
                  <div className="mb-3 rounded-xl border border-rose-400 bg-rose-50 px-3 py-2 text-xs text-rose-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
                      <TriangleAlert className="h-4 w-4 shrink-0" />
                      <span>傳送前斬樁低於 Cut-off 警示：共 {draftCutCutoffIssues.length} 筆樁頂低於設計 Cut-off</span>
                    </div>
                    <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-rose-900">
                      {draftCutCutoffIssues.map((it) => {
                        const fmtL = (v: number | null) =>
                          v !== null && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(3)}` : '-';
                        return (
                          <li key={it.rowId}>
                            {it.status === 'already_below_cutoff'
                              ? `${it.pileNo} 斬前樁頂 ${fmtL(it.preCutTop)} mPD 已低於 Cut-off ${fmtL(it.cutOff)} mPD，不足 ${it.shortfallM.toFixed(2)}m`
                              : `${it.pileNo} 斬後樁頂 ${fmtL(it.postCutTop)} mPD 低於 Cut-off ${fmtL(it.cutOff)} mPD，不足 ${it.shortfallM.toFixed(2)}m · 最多可斬 ${it.maxSafeCutM?.toFixed(2) ?? '0.00'}m`}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {rawView ? (
                  <textarea
                    readOnly
                    rows={16}
                    value={previewText}
                    onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                    className="w-full rounded-xl border border-[#D2D9D4] bg-white p-3 font-mono text-xs leading-relaxed text-slate-900 outline-none"
                  />
                ) : (
                  <div className="rounded-2xl rounded-tr-xs border border-[#CDE6BA] bg-[#E7FFDB] p-4 text-[13px] text-slate-900 shadow-xs">
                    {renderWhatsAppFormattedText(previewText)}
                    <div className="mt-2 flex items-center justify-end gap-1 text-[10px] font-medium text-emerald-800/70">
                      <span>{formatDisplayDate(state.date)}</span>
                      <span>✓✓</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 border-t border-[#E4EBE6] bg-white p-4">
                {isColleagueMode && (
                  <button
                    type="button"
                    onClick={() => setColleagueSubmitOpen(true)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#08872B] px-4 py-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0D6731] cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    {isEn ? 'Sync' : '同步'}
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => copyText(previewText)}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#08872B] px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#0D6731] cursor-pointer"
                  >
                    {copied ? <Check className="h-4 w-4 text-[#5FED83]" /> : <Copy className="h-4 w-4" />}
                    {copied ? '已複製完成' : '一鍵複製日報'}
                  </button>

                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#128C7E] px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#0F766A]"
                  >
                    <Send className="h-4 w-4" />
                    直接傳送 WhatsApp
                  </a>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleSaveReport}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-3 py-2.5 text-xs font-bold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#EBF9F4] cursor-pointer"
                  >
                    <Save className="h-4 w-4 text-[#0D6731]" />
                    {isDateSaved ? '更新今日日報' : '儲存今日日報'}
                  </button>

                  <button
                    type="button"
                    onClick={handleStartNextDay}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-3 py-2.5 text-xs font-bold text-[#0D6731] transition hover:bg-[#D6F5E7] cursor-pointer"
                  >
                    <Calendar className="h-4 w-4 text-[#08872B]" />
                    結轉開新一日
                  </button>
                </div>
                <p className="text-center text-[11px] text-[#58635B]">
                  儲存僅保存當日紀錄，不會重複累加總數；翌日填表請按「結轉開新一日」
                </p>
              </div>
            </div>
          </aside>
        </div>
        </>
        )}
      </main>

      {/* Mobile Sticky Bottom Action Bar */}
      {!isReadOnly && mainTab === 'daily' && (
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t border-[#D2D9D4] bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#58635B]">今日總生產</div>
          <div className="tabular-nums font-mono text-base font-extrabold text-[#0D253D]">{stats.totalMeters.toFixed(1)} m</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => copyText(previewText)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#08872B] px-4 py-3 text-sm font-bold text-white"
          >
            {copied ? <Check className="h-4 w-4 text-[#5FED83]" /> : <Copy className="h-4 w-4" />}
            複製日報
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#128C7E] px-4 py-3 text-sm font-bold text-white"
          >
            <Send className="h-4 w-4" />
            WhatsApp
          </a>
        </div>
      </div>
      )}

      {/* Floating Back to Top Button */}
      {showBackToTop && mainTab !== 'blowcount' && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="一鍵回到頂部"
          title="一鍵回到頂部"
          className={`fixed right-4 z-40 inline-flex items-center gap-1.5 rounded-full border border-[#1B3856] bg-[#0D253D]/95 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-lg backdrop-blur transition hover:bg-[#1B3856] cursor-pointer ${
            mainTab === 'daily' ? 'bottom-24 lg:bottom-6' : 'bottom-6'
          }`}
        >
          <ChevronUp className="h-4 w-4" />
          <span>頂部</span>
        </button>
      )}

      {!isReadOnly && (
        <>
          <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onImport={handleImport} />

          <HistoryDrawer
            open={historyOpen}
            onClose={() => setHistoryOpen(false)}
            records={history}
            currentDraft={state}
            initialFocusSearch={historyFocusSearch}
            conflictBackups={conflictBackups}
            onRestoreConflictBackup={(bk) => {
              setState({
                ...bk.draft,
                baselines: normalizeBaselines(bk.draft.baselines),
              });
              if (Array.isArray(bk.history) && bk.history.length > 0) {
                setHistory(bk.history);
              }
              dirtyRef.current = true;
              setPendingSyncCount((c) => Math.max(1, c));
              showToast(`已還原衝突備份 ${bk.draft?.date ? formatDisplayDate(bk.draft.date) : ''}`);
            }}
            onLoad={(rec) => {
              setState({
                ...rec.state,
                baselines: normalizeBaselines(rec.state.baselines),
              });
              showToast(`已載入 ${formatDisplayDate(rec.date)} 日報`);
            }}
            onDelete={(savedAt) => setHistory((prev) => prev.filter((r) => r.savedAt !== savedAt))}
            onCopyText={copyText}
          />

          <CloudConflictModal
            conflict={activeConflict}
            onClose={() => setActiveConflict(null)}
            onUseRemote={() => {
              if (!activeConflict) return;
              applyRemoteSnapshot(activeConflict.remote);
              dirtyRef.current = false;
              setPendingSyncCount(0);
              setActiveConflict(null);
              showToast('已套用雲端最新版日報，本機快照仍保留於歷史抽屜');
            }}
            onKeepLocal={() => {
              if (!activeConflict) return;
              const nextTs = Math.max(Date.now(), activeConflict.remote.updatedAt + 1);
              localUpdatedAtRef.current = nextTs;
              const localDraft = activeConflict.localDraft;
              const localHist = activeConflict.localHistory;
              setActiveConflict(null);
              void pushToCloud(localDraft, localHist, customMachines, true);
              showToast('已保留本機草稿並覆寫雲端');
            }}
          />

          {isColleagueMode ? (
            <ColleagueSubmitModal
              open={colleagueSubmitOpen}
              onClose={() => setColleagueSubmitOpen(false)}
              draft={state}
              previewText={previewText}
              summary={{
                drivenM: stats.drivenMeters,
                preboreM: stats.preboreMeters,
                pipeM: stats.pipeMeters,
                totalM: stats.totalMeters,
                drivenRows: state.drivenRows.length,
                preboreRows: state.preboreRows.length,
                pipeRows: state.pipeRows.length,
                predrillRows: state.predrillRows.length,
                settingOutRows: state.settingOutRows?.length || 0,
                splicingNdtRows: state.splicingNdtRows?.length || 0,
                qcRows: (state.bitumenBevelRows?.length || 0) + (state.pileShoeRows?.length || 0),
                cutRows: state.cutHPileRows?.length || 0,
                topLevelRows: state.pileTopLevelRows?.length || 0,
              } satisfies ColleagueSubmissionSummary}
              onSubmitted={() => showToast('已同步')}
            />
          ) : (
            <>
              <ColleagueInboxModal
                open={colleagueInboxOpen}
                onClose={() => setColleagueInboxOpen(false)}
                currentDraft={state}
                submissions={colleagueSubs}
                loading={colleagueSubsLoading}
                onRefresh={() => void fetchColleagueSubmissions()}
                onMergeDraft={handleMergeColleagueDraft}
                onReplaceDraft={handleReplaceColleagueDraft}
                onDismiss={handleDismissColleagueSub}
              />

              <BlowcountSuggestionsModal
                open={suggestionsOpen}
                onClose={() => setSuggestionsOpen(false)}
                suggestions={bcSuggestions}
                handledIds={handledBcIds}
                drivenRows={state.drivenRows}
                generatedAtHkt={bcGeneratedAtHkt}
                loading={loadingBcSuggestions}
                onRefresh={() => void fetchBlowcountSuggestions()}
                onImportNew={handleImportBcSuggestions}
                onUpdateDepth={handleUpdateBcDepth}
                onIgnore={handleIgnoreBcSuggestion}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export default App;
