import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { Check } from 'pulsoicon-react/icons/check';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Eye } from 'pulsoicon-react/icons/eye';
import { Layers } from 'pulsoicon-react/icons/layers';
import { MessageCircle } from 'pulsoicon-react/icons/message-circle';
import { Mic } from 'pulsoicon-react/icons/mic';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { RotateCcwClock } from 'pulsoicon-react/icons/rotate-ccw-clock';
import { Save } from 'pulsoicon-react/icons/save';
import { Search } from 'pulsoicon-react/icons/search';
import { Send } from 'pulsoicon-react/icons/send';
import { SlidersHorizontal } from 'pulsoicon-react/icons/sliders-horizontal';
import { Sparkles } from 'pulsoicon-react/icons/sparkles';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { Upload } from 'pulsoicon-react/icons/upload';
import { X } from 'pulsoicon-react/icons/x';
import {
  DEFAULT_BASELINES,
  PIPE_PILES,
  PREBORE_ALL_PILES,
  PREBORE_PILOT_PILES,
  PREBORE_REFUSAL_PILES,
} from '../data/site2Piles';
import type { BaselineCounts } from '../data/site2Piles';
import type {
  CustomMachinesMap,
  CustomPlantCatalog,
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
  PlantCountEntry,
  SectionKey,
} from '../types';
import { buildHistoricalDepthMap } from '../utils/depthCarryover';
import { formatDisplayDate, type ComputedStats } from '../utils/formatter';
import {
  listDraftCutCutoffIssues,
  listDraftQcConflicts,
  listDraftShoeComplianceIssues,
  type KnownSectionRecord,
  type PileElevationMeta,
  type QcStatusRecord,
  type SerialUsageRecord,
} from '../utils/hpileStock';
import { parseLegacyReport, SAMPLE_23_11_TEXT } from '../utils/parser';
import type { PileTopLevelHistoryItem } from '../utils/pileTopLevelParser';
import type { PortalLang } from '../utils/portalLang';
import { HPileQcCutCard } from './HPileQcCutCard';
import { PileTopLevelSection } from './PileTopLevelSection';
import { PlantCountCard } from './PlantCountCard';
import { SectionCard } from './SectionCard';
import { SettingOutCard } from './SettingOutCard';
import { SplicingNdtCard } from './SplicingNdtCard';

export interface DailyEditorWorkspaceProps {
  lang: PortalLang;
  isColleagueMode: boolean;
  state: DailyReportState;
  setState: React.Dispatch<React.SetStateAction<DailyReportState>>;
  history: HistoryRecord[];
  stats: ComputedStats;
  previewText: string;
  liveZones: Record<string, string>;
  isDateSaved: boolean;
  copied: boolean;
  rawView: boolean;
  setRawView: React.Dispatch<React.SetStateAction<boolean>>;
  baselineOpen: boolean;
  setBaselineOpen: React.Dispatch<React.SetStateAction<boolean>>;
  syncingCmt: boolean;
  cmtSyncedAt: string | null;
  pendingBcCount: number;
  stockItems: HPileStockItem[];
  scheduleSectionsMap: Record<string, KnownSectionRecord[]>;
  pileElevationMap: Record<string, PileElevationMeta>;
  serialUsageMap: Map<string, SerialUsageRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  pileTopLevelHistoryMap: Record<string, PileTopLevelHistoryItem[]>;
  effectiveMachines: CustomMachinesMap;
  customMachines: CustomMachinesMap;
  customPlantCatalog: CustomPlantCatalog;
  previousPlantSource: { date: string; entries: PlantCountEntry[] } | null;
  scrollTargetId?: string | null;
  scrollNonce?: number;
  onBackHome: () => void;
  onOpenImport: () => void;
  onOpenHistory: (focusSearch: boolean) => void;
  onOpenGlobalSearch: () => void;
  onOpenSuggestions: () => void;
  onOpenColleagueSubmit: () => void;
  onOpenBlowCountWithPile: (pileNo: string) => void;
  onSyncFromCmt: () => void;
  onDateChange: (newDate: string) => void;
  onClearToday: () => void;
  onLoadSample: () => void;
  onSaveReport: () => void;
  onStartNextDay: () => void;
  onCopyText: (txt: string) => void;
  onRegisterMachine: (section: SectionKey, machine: string) => void;
  onRemoveCustomMachine: (section: SectionKey, machine: string) => void;
  onRegisterCustomPlantCategory: (cat: string) => void;
  onRemoveCustomPlantCategory: (cat: string) => void;
  onRegisterCustomPlantCode: (cat: string, code: string) => void;
  onRemoveCustomPlantCode: (cat: string, code: string) => void;
  onCarryOverPreviousPlants: () => void;
  onShowToast: (msg: string) => void;
  renderWhatsAppFormattedText: (raw: string) => React.ReactNode;
}

const REMARK_CHIPS = [
  'SC16 上午維修保養，下午執場待入場',
  'SC10 起 Pre-bore 通及執通場',
  'EX05 進行工字樁接駁及打進',
  'P15 跟進管樁鑽孔',
  '今日無異常機械故障',
];

export function buildSample2311ReportState(baselines: BaselineCounts): DailyReportState {
  return parseLegacyReport(SAMPLE_23_11_TEXT, {
    ...baselines,
    drivenFinalSet: 9,
    preboreCompleted: 15,
    pipeWorked: 324,
  });
}

export const DailyEditorWorkspace: React.FC<DailyEditorWorkspaceProps> = ({
  lang,
  isColleagueMode,
  state,
  setState,
  history,
  stats,
  previewText,
  liveZones,
  isDateSaved,
  copied,
  rawView,
  setRawView,
  baselineOpen,
  setBaselineOpen,
  syncingCmt,
  cmtSyncedAt,
  pendingBcCount,
  stockItems,
  scheduleSectionsMap: _scheduleSectionsMap,
  pileElevationMap,
  serialUsageMap,
  qcMap,
  pileKnownSections,
  pileTopLevelHistoryMap,
  effectiveMachines,
  customMachines,
  customPlantCatalog,
  previousPlantSource,
  scrollTargetId,
  scrollNonce,
  onBackHome,
  onOpenImport,
  onOpenHistory,
  onOpenGlobalSearch,
  onOpenSuggestions,
  onOpenColleagueSubmit,
  onOpenBlowCountWithPile,
  onSyncFromCmt,
  onDateChange,
  onClearToday,
  onLoadSample,
  onSaveReport,
  onStartNextDay,
  onCopyText,
  onRegisterMachine,
  onRemoveCustomMachine,
  onRegisterCustomPlantCategory,
  onRemoveCustomPlantCategory,
  onRegisterCustomPlantCode,
  onRemoveCustomPlantCode,
  onCarryOverPreviousPlants,
  onShowToast,
  renderWhatsAppFormattedText,
}) => {
  const isEn = lang === 'en';
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  useEffect(() => {
    if (!scrollTargetId) return;
    let cancelled = false;
    let timerId: number | undefined;
    const tryScroll = () => {
      if (cancelled) return false;
      const el = document.getElementById(scrollTargetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
      return false;
    };
    const rafId = window.requestAnimationFrame(() => {
      if (!tryScroll()) {
        timerId = window.setTimeout(() => {
          tryScroll();
        }, 120);
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [scrollTargetId, scrollNonce]);

  const editorSplicingSecNo = 2;
  const editorPreboreSecNo = 3;
  const editorPipeSecNo = 4;
  const editorSettingOutSecNo = state.includePredrill ? 6 : 5;
  const editorQcCutSecNo = editorSettingOutSecNo + 1;
  const editorPlantSecNo = editorQcCutSecNo + 1;
  const editorRemarkSecNo = editorPlantSecNo + 1;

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

  const renderPreviewControls = (compact = false) => (
    <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-1.5'}`}>
      <div className="inline-flex shrink-0 rounded-lg bg-[#091B2D] p-0.5 text-[11px]">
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
            : compact
              ? 'border-[#1B3856] bg-[#0D253D] text-slate-300'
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
            : compact
              ? 'border-[#1B3856] bg-[#0D253D] text-slate-300'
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
            : compact
              ? 'border-[#1B3856] bg-[#0D253D] text-slate-300'
              : 'border-slate-700 text-slate-400 hover:bg-slate-800'
        }`}
      >
        {state.showTopLevelInWhatsApp === true ? '顯示 Top Level ✓' : '隱藏 Top Level'}
      </button>

      <button
        type="button"
        onClick={() => setRawView((v) => !v)}
        className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
          compact
            ? 'border-[#1B3856] bg-[#0D253D] text-slate-200'
            : 'border-slate-700 text-slate-300 hover:bg-slate-800'
        }`}
      >
        {rawView ? '氣泡效果' : '純文字'}
      </button>
    </div>
  );

  const renderPreviewAlerts = () => (
    <>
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
    </>
  );

  const renderPreviewSurface = () => (
    <div className="bg-[#EFEAE2] p-4">
      {renderPreviewAlerts()}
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
  );

  return (
    <div className="pb-24 lg:pb-6">
      {/* Desktop Secondary Daily Actions Toolbar */}
      <div className="hidden border-b border-[#D2D9D4] bg-white/95 lg:block -mx-6 -mt-5 mb-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-6 py-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1.5 text-xs font-semibold text-[#58635B]">
            <Calendar className="h-3.5 w-3.5 text-[#58635B]" />
            <input
              type="date"
              value={state.date}
              onChange={(e) => onDateChange(e.target.value)}
              className="bg-transparent font-mono text-xs font-bold text-[#1F2328] outline-none"
            />
          </label>

          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#F9FBF9] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {isEn ? 'Import' : '匯入舊報表'}
          </button>

          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#B45309] transition hover:border-[#B45309] hover:bg-[#FEF3C7]/60 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isEn ? '23/11 Sample' : '23/11 範例'}
          </button>

          {isColleagueMode ? (
            <button
              type="button"
              onClick={onOpenColleagueSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#08872B] px-3 py-1.5 text-xs font-extrabold text-white shadow-2xs transition hover:bg-[#0D6731] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {isEn ? 'Sync' : '同步'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSuggestions}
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
            onClick={onOpenGlobalSearch}
            title={isEn ? 'Search records, Ctrl+K' : '搜尋紀錄，快捷鍵 Ctrl+K'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0D253D] transition hover:border-[#0055D5] hover:bg-[#DEEBF4]/40 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            {isEn ? 'Search' : '搜尋紀錄'}
          </button>

          <button
            type="button"
            onClick={() => onOpenHistory(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#F9FBF9] cursor-pointer"
          >
            <RotateCcwClock className="h-3.5 w-3.5" />
            {isEn ? `History · ${history.length}` : `歷史 · ${history.length}`}
          </button>

          <button
            type="button"
            disabled={syncingCmt}
            onClick={onSyncFromCmt}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-1.5 text-xs font-bold text-[#0D6731] transition hover:bg-[#D6F5E7] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingCmt ? 'animate-spin' : ''}`} />
            {syncingCmt ? (isEn ? 'Syncing...' : '同步中...') : isEn ? 'Sync Baseline' : '同步總表基準'}
          </button>
        </div>
      </div>

      {/* Mobile Compact Top Bar + Collapsible Daily Tools */}
      <div className="mb-3 rounded-xl border border-[#D2D9D4] bg-white px-2.5 py-2 shadow-[0_1px_3px_rgba(0,55,112,0.05)] lg:hidden">
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2 py-1.5 text-xs font-bold text-[#0D253D] transition hover:bg-[#EBF9F4] cursor-pointer"
            >
              <span aria-hidden="true">←</span>
              <span>{isEn ? 'Home' : '主頁'}</span>
            </button>
            <input
              type="date"
              value={state.date}
              onChange={(e) => onDateChange(e.target.value)}
              aria-label={isEn ? 'Report date' : '日報日期'}
              className="min-w-0 max-w-[8.75rem] rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-1.5 py-1 font-mono text-xs font-bold text-[#1F2328] outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileToolsOpen((v) => !v)}
            aria-expanded={mobileToolsOpen}
            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              mobileToolsOpen
                ? 'border-[#0D253D] bg-[#0D253D] text-white'
                : 'border-[#D2D9D4] bg-[#F9FBF9] text-[#0D253D]'
            }`}
          >
            {isEn ? 'Tools ▾' : '日報工具 ▾'}
          </button>
        </div>

        {mobileToolsOpen && (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-[#E4EBE6] pt-2.5">
            <button
              type="button"
              onClick={() => {
                setMobileToolsOpen(false);
                onOpenImport();
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-2 text-xs font-semibold text-[#1F2328] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>{isEn ? 'Import' : '匯入舊報表'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileToolsOpen(false);
                onLoadSample();
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-2 text-xs font-bold text-[#B45309] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{isEn ? '23/11 Sample' : '23/11 範例'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileToolsOpen(false);
                onOpenGlobalSearch();
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-2 text-xs font-bold text-[#0D253D] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>{isEn ? 'Search' : '搜尋紀錄'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileToolsOpen(false);
                onOpenHistory(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-2 text-xs font-semibold text-[#1F2328] cursor-pointer"
            >
              <RotateCcwClock className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">{isEn ? `History · ${history.length}` : `歷史 · ${history.length}`}</span>
            </button>

            <button
              type="button"
              disabled={syncingCmt}
              onClick={() => {
                setMobileToolsOpen(false);
                onSyncFromCmt();
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-2 text-xs font-bold text-[#0D6731] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncingCmt ? 'animate-spin' : ''}`} />
              <span>{syncingCmt ? (isEn ? 'Syncing...' : '同步中...') : isEn ? 'Sync Baseline' : '同步總表基準'}</span>
            </button>

            {isColleagueMode ? (
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  onOpenColleagueSubmit();
                }}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#08872B] px-2.5 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 shrink-0" />
                <span>{isEn ? 'Sync' : '同步'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  onOpenSuggestions();
                }}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#9BC0F0] bg-[#DEEBF4]/60 px-2.5 py-2 text-xs font-bold text-[#0055D5] cursor-pointer"
              >
                <span className="tabular-nums">
                  {isEn ? `Blow Count · ${pendingBcCount}` : `數錘建議 · ${pendingBcCount}`}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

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
              onClick={onClearToday}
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
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {!isColleagueMode && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500">
                現場手機數錘可直接寫入下方工字樁進度與節數
              </span>
              <button
                type="button"
                onClick={() => {
                  const firstPile = state.drivenRows.find((r) => r.pileNo?.trim())?.pileNo || '';
                  onOpenBlowCountWithPile(firstPile);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-blue-900 transition hover:bg-blue-100 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5 text-blue-700" />
                開啟數錘 Blow Count
              </button>
            </div>
          )}

          <SectionCard
            section="driven"
            title="1. Driven H-Pile 工字樁"
            subtitle="校驗 Site 2 全部 1,543 支工字樁號 · 於終點隔離點選 Pre-final Set 或 Final Set 即自動計入累計"
            accentColor="amber"
            machines={effectiveMachines.driven}
            customMachines={customMachines.driven}
            onRegisterMachine={(m) => onRegisterMachine('driven', m)}
            onRemoveCustomMachine={(m) => onRemoveCustomMachine('driven', m)}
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
                onShowToast={onShowToast}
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
            onShowToast={onShowToast}
          />

          <SectionCard
            section="prebore"
            title={`${editorPreboreSecNo}. Pre-boring 預鑽孔`}
            subtitle={`優先核對 ${PREBORE_ALL_PILES.length} 支 Pre-bore Schedule 清單 — ${PREBORE_REFUSAL_PILES.length} Refusal + ${PREBORE_PILOT_PILES.length} N200 · 於終點隔離點選「完成」自動計數`}
            accentColor="orange"
            machines={effectiveMachines.prebore}
            customMachines={customMachines.prebore}
            onRegisterMachine={(m) => onRegisterMachine('prebore', m)}
            onRemoveCustomMachine={(m) => onRemoveCustomMachine('prebore', m)}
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
            onRegisterMachine={(m) => onRegisterMachine('pipe', m)}
            onRemoveCustomMachine={(m) => onRemoveCustomMachine('pipe', m)}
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
                onShowToast={onShowToast}
              />
            }
          />

          {/* Optional Pre-drill Section Toggle */}
          <div className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Layers className="h-4 w-4 shrink-0 text-slate-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">附加 Pre-drill 預鑽進度 — 可選</h3>
                  <p className="text-[11px] text-slate-500">校驗 S2-PR01 至 S2-PR53 編號，平時無需輸出可保持關閉</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setState((prev) => ({ ...prev, includePredrill: !prev.includePredrill }))}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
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
                  onRegisterMachine={(m) => onRegisterMachine('predrill', m)}
                  onRemoveCustomMachine={(m) => onRemoveCustomMachine('predrill', m)}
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
            onShowToast={onShowToast}
          />

          {/* H-Pile Bitumen/Bevel, Pile Shoe & Cut HPile Card */}
          <div id="hpile-qc-cut-card" className="scroll-mt-24">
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
              onShowToast={onShowToast}
            />
          </div>

          {/* Plant Counts Card */}
          <PlantCountCard
            sectionNumber={editorPlantSecNo}
            entries={state.plantCounts || []}
            customCatalog={customPlantCatalog}
            onChangeEntries={(plantCounts) => setState((prev) => ({ ...prev, plantCounts }))}
            onRegisterCustomCategory={onRegisterCustomPlantCategory}
            onRemoveCustomCategory={onRemoveCustomPlantCategory}
            onRegisterCustomCode={onRegisterCustomPlantCode}
            onRemoveCustomCode={onRemoveCustomPlantCode}
            previousPlantSource={previousPlantSource}
            onCarryOverPrevious={onCarryOverPreviousPlants}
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
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-slate-600" />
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
                        onShowToast(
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
                      onClick={onSyncFromCmt}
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

        {/* Desktop Right Sticky WhatsApp Preview Column */}
        <aside className="hidden lg:block lg:sticky lg:top-20 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-[#D2D9D4] bg-white shadow-[0_1px_3px_rgba(0,55,112,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1B3856] bg-[#0D253D] px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-[#5FED83]" />
                <span className="text-sm font-bold">WhatsApp 即時預覽</span>
              </div>
              {renderPreviewControls(false)}
            </div>

            {renderPreviewSurface()}

            <div className="space-y-2.5 border-t border-[#E4EBE6] bg-white p-4">
              {isColleagueMode && (
                <button
                  type="button"
                  onClick={onOpenColleagueSubmit}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#08872B] px-4 py-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0D6731] cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  {isEn ? 'Sync' : '同步'}
                </button>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onCopyText(previewText)}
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
                  onClick={onSaveReport}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-3 py-2.5 text-xs font-bold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#EBF9F4] cursor-pointer"
                >
                  <Save className="h-4 w-4 text-[#0D6731]" />
                  {isDateSaved ? '更新今日日報' : '儲存今日日報'}
                </button>

                <button
                  type="button"
                  onClick={onStartNextDay}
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

      {/* Mobile Single-Row Fixed Bottom Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-1.5 border-t border-[#D2D9D4] bg-white/95 px-2.5 py-2 pb-safe backdrop-blur lg:hidden">
        <div className="min-w-0 shrink-0">
          <div className="whitespace-nowrap text-[10px] font-semibold leading-tight text-[#58635B]">
            {isEn ? 'Today' : '今日合計'}
          </div>
          <div className="tabular-nums whitespace-nowrap font-mono text-sm font-extrabold leading-tight text-[#0D253D]">
            {stats.totalMeters.toFixed(1)} m
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setMobilePreviewOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2 py-2 text-xs font-bold text-[#0D253D] transition hover:bg-[#EBF9F4] cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 shrink-0" />
            <span>{isEn ? 'Preview' : '預覽'}</span>
          </button>
          <button
            type="button"
            onClick={() => onCopyText(previewText)}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#08872B] px-2.5 py-2 text-xs font-bold text-white transition hover:bg-[#0D6731] cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-[#5FED83]" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
            <span>{copied ? (isEn ? 'Copied' : '已複製') : (isEn ? 'Copy' : '複製日報')}</span>
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#128C7E] px-2.5 py-2 text-xs font-bold text-white transition hover:bg-[#0F766A]"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Mobile Full-Screen WhatsApp Preview Drawer */}
      {mobilePreviewOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#F2F5F3] lg:hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#1B3856] bg-[#0D253D] px-3.5 py-3 text-white">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-[#5FED83]" />
              <span className="text-sm font-bold">WhatsApp 即時預覽</span>
            </div>
            <button
              type="button"
              onClick={() => setMobilePreviewOpen(false)}
              aria-label="關閉"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>關閉預覽</span>
            </button>
          </div>

          <div className="border-b border-[#D2D9D4] bg-[#0D253D]/95 px-3.5 py-2.5">
            {renderPreviewControls(true)}
          </div>

          <div className="flex-1 overflow-y-auto">
            {renderPreviewSurface()}
          </div>

          <div className="space-y-2 border-t border-[#D2D9D4] bg-white p-3.5 pb-safe">
            {isColleagueMode && (
              <button
                type="button"
                onClick={() => {
                  setMobilePreviewOpen(false);
                  onOpenColleagueSubmit();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#08872B] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0D6731] cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{isEn ? 'Sync' : '同步'}</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSaveReport}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-3 py-2.5 text-xs font-bold text-[#1F2328] transition hover:bg-[#EBF9F4] cursor-pointer"
              >
                <Save className="h-4 w-4 text-[#0D6731]" />
                <span>{isDateSaved ? '更新今日日報' : '儲存今日日報'}</span>
              </button>

              <button
                type="button"
                onClick={onStartNextDay}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-3 py-2.5 text-xs font-bold text-[#0D6731] transition hover:bg-[#D6F5E7] cursor-pointer"
              >
                <Calendar className="h-4 w-4 text-[#08872B]" />
                <span>結轉開新一日</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onCopyText(previewText)}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#08872B] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#0D6731] cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4 text-[#5FED83]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? '已複製完成' : '複製日報'}</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#128C7E] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#0F766A]"
              >
                <Send className="h-4 w-4" />
                <span>直接傳送 WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DailyEditorWorkspace;
