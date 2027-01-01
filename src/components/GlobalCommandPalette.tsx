import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { ChevronRight } from 'pulsoicon-react/icons/chevron-right';
import { Command } from 'pulsoicon-react/icons/command';
import { Copy } from 'pulsoicon-react/icons/copy';
import { ExternalLink } from 'pulsoicon-react/icons/external-link';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Layers } from 'pulsoicon-react/icons/layers';
import { Map as MapIcon } from 'pulsoicon-react/icons/map';
import { Search } from 'pulsoicon-react/icons/search';
import { X } from 'pulsoicon-react/icons/x';
import type { DailyReportState, HPileStockItem, HistoryRecord } from '../types';
import { resolveDocAssetUrl, getPileMapUrl, openPileMapFromGas } from '../utils/gasApi';
import type { SiteDocsManifest } from '../utils/docsManifest';
import {
  buildGlobalSearchIndex,
  searchGlobalIndex,
  type GlobalSearchDoc,
  type SearchItemKind,
} from '../utils/globalSearchIndex';
import { loadPipePilesData, type PipePileRecord } from '../utils/pipePilesData';
import type { PortalLang } from '../utils/portalLang';
import type { SchedulePileItem, ScheduleSubTab } from './ScheduleHub';

export interface GlobalCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  lang: PortalLang;
  isReadOnly: boolean;
  isColleagueMode: boolean;
  schedules?: SchedulePileItem[];
  stockItems: HPileStockItem[];
  history: HistoryRecord[];
  currentDraft?: DailyReportState;
  docsManifest: SiteDocsManifest | null;
  onSelectTab: (tab: 'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc') => void;
  onOpenSchedule: (sub: ScheduleSubTab, query?: string, focusPileId?: string) => void;
  onOpenHistoryDate: (date: string) => void;
  onOpenDocs: () => void;
  onOpenColleagueInbox?: () => void;
  onOpenMap?: () => void;
  onCopySummary: (text: string) => void;
}

const GH_PAGES_SCHEDULES_URL =
  'https://gp020083.github.io/p4030-site2-daily-report/site2-schedules.json';

let cachedSchedulesList: SchedulePileItem[] | null = null;
let cachedPipePilesList: PipePileRecord[] | null = null;

async function fetchSchedulesForPalette(): Promise<SchedulePileItem[]> {
  if (cachedSchedulesList && cachedSchedulesList.length > 0) return cachedSchedulesList;
  const ts = Date.now();
  const candidates = [`./site2-schedules.json?_t=${ts}`, `${GH_PAGES_SCHEDULES_URL}?_t=${ts}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as { piles?: SchedulePileItem[] } | null;
      if (json && Array.isArray(json.piles) && json.piles.length > 0) {
        cachedSchedulesList = json.piles;
        return json.piles;
      }
    } catch {
      // try fallback url
    }
  }
  return [];
}

const KIND_LABELS_ZH: Record<SearchItemKind, string> = {
  module: '快捷入口',
  pile: '工字樁',
  pipe: 'Pipe Pile',
  stock: '工字庫存',
  history: '日報紀錄',
  doc: '圖紙 PDF',
};

const KIND_LABELS_EN: Record<SearchItemKind, string> = {
  module: 'Modules',
  pile: 'H-Piles',
  pipe: 'Pipe Piles',
  stock: 'Stock Serials',
  history: 'Daily Reports',
  doc: 'Official PDFs',
};

const KIND_ORDER: SearchItemKind[] = ['module', 'pile', 'pipe', 'stock', 'history', 'doc'];

const KIND_BADGE_CLS: Record<SearchItemKind, string> = {
  module: 'border-[#1B3856]/25 bg-[#0D253D] text-white',
  pile: 'border-[#B6D8C8] bg-[#EBF9F4] text-[#0D6731]',
  pipe: 'border-[#9BC0F0] bg-[#DEEBF4] text-[#0055D5]',
  stock: 'border-amber-300 bg-amber-50 text-amber-900',
  history: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  doc: 'border-[#D2D9D4] bg-[#F2F5F3] text-[#1F2328]',
};

export const GlobalCommandPalette: React.FC<GlobalCommandPaletteProps> = ({
  isOpen,
  onClose,
  lang,
  isReadOnly,
  isColleagueMode,
  schedules: schedulesProp,
  stockItems,
  history,
  currentDraft,
  docsManifest,
  onSelectTab,
  onOpenSchedule,
  onOpenHistoryDate,
  onOpenDocs,
  onOpenColleagueInbox,
  onOpenMap,
  onCopySummary,
}) => {
  const isEn = lang === 'en';
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadedSchedules, setLoadedSchedules] = useState<SchedulePileItem[]>(
    () => cachedSchedulesList || []
  );
  const [loadedPipePiles, setLoadedPipePiles] = useState<PipePileRecord[]>(
    () => cachedPipePilesList || []
  );
  const [loadingDatasets, setLoadingDatasets] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(0);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);

    const needSchedules = !(schedulesProp && schedulesProp.length > 0) && loadedSchedules.length === 0;
    const needPipePiles = loadedPipePiles.length === 0;

    let cancelled = false;
    if (needSchedules || needPipePiles) {
      setLoadingDatasets(true);
      Promise.all([
        needSchedules
          ? fetchSchedulesForPalette()
          : Promise.resolve(schedulesProp && schedulesProp.length > 0 ? schedulesProp : loadedSchedules),
        needPipePiles
          ? loadPipePilesData(false).then((res) => {
              const list = res?.piles || [];
              if (list.length > 0) cachedPipePilesList = list;
              return list;
            })
          : Promise.resolve(loadedPipePiles),
      ])
        .then(([nextSchedules, nextPipes]) => {
          if (cancelled) return;
          if (needSchedules && nextSchedules.length > 0) {
            setLoadedSchedules(nextSchedules);
          }
          if (needPipePiles && nextPipes.length > 0) {
            setLoadedPipePiles(nextPipes);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingDatasets(false);
        });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, schedulesProp, loadedSchedules.length, loadedPipePiles.length]);

  const effectiveSchedules = useMemo(
    () => (schedulesProp && schedulesProp.length > 0 ? schedulesProp : loadedSchedules),
    [schedulesProp, loadedSchedules]
  );

  const allDocs = useMemo(
    () =>
      buildGlobalSearchIndex({
        isReadOnly,
        isColleagueMode,
        lang,
        schedules: effectiveSchedules,
        pipePiles: loadedPipePiles,
        stockItems,
        history,
        currentDraft,
        docsManifest,
      }),
    [
      isReadOnly,
      isColleagueMode,
      lang,
      effectiveSchedules,
      loadedPipePiles,
      stockItems,
      history,
      currentDraft,
      docsManifest,
    ]
  );

  const results = useMemo(() => searchGlobalIndex(allDocs, query, 40), [allDocs, query]);

  const groupedSections = useMemo(() => {
    const groups = new Map<SearchItemKind, Array<{ doc: GlobalSearchDoc; flatIndex: number }>>();
    results.forEach((doc, flatIndex) => {
      const list = groups.get(doc.kind);
      if (list) {
        list.push({ doc, flatIndex });
      } else {
        groups.set(doc.kind, [{ doc, flatIndex }]);
      }
    });
    return KIND_ORDER.filter((k) => groups.has(k)).map((kind) => ({
      kind,
      label: isEn ? KIND_LABELS_EN[kind] : KIND_LABELS_ZH[kind],
      items: groups.get(kind)!,
    }));
  }, [results, isEn]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const targetEl = itemRefs.current[activeIndex];
    if (targetEl) {
      targetEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const triggerPrimaryAction = useCallback(
    (doc: GlobalSearchDoc) => {
      if (doc.kind === 'pile' || doc.kind === 'pipe') {
        const sub: ScheduleSubTab = doc.scheduleSub || (doc.kind === 'pipe' ? 'pipe' : 'asbuilt');
        onOpenSchedule(sub, doc.pileId || doc.title, doc.pileId || doc.title);
        onClose();
        return;
      }
      if (doc.kind === 'stock') {
        const serial = doc.serialNo || doc.title;
        onOpenSchedule('stock', serial, serial);
        onClose();
        return;
      }
      if (doc.kind === 'history') {
        if (doc.historyDate) {
          onOpenHistoryDate(doc.historyDate);
        }
        onClose();
        return;
      }
      if (doc.kind === 'doc') {
        if (doc.docUrl) {
          window.open(resolveDocAssetUrl(doc.docUrl), '_blank', 'noopener,noreferrer');
        } else {
          onOpenDocs();
        }
        onClose();
        return;
      }
      if (doc.kind === 'module') {
        if (doc.moduleAction === 'map') {
          if (onOpenMap) {
            onOpenMap();
          } else {
            window.open(getPileMapUrl(), '_blank', 'noopener,noreferrer');
          }
          onClose();
          return;
        }
        if (doc.moduleAction === 'colleague_inbox') {
          onOpenColleagueInbox?.();
          onClose();
          return;
        }
        if (doc.moduleTab === 'schedule' && doc.scheduleSub) {
          onOpenSchedule(doc.scheduleSub);
          onClose();
          return;
        }
        if (doc.moduleTab) {
          onSelectTab(doc.moduleTab);
        }
        onClose();
      }
    },
    [
      onClose,
      onOpenColleagueInbox,
      onOpenDocs,
      onOpenHistoryDate,
      onOpenMap,
      onOpenSchedule,
      onSelectTab,
    ]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (results.length > 0) {
          setActiveIndex((prev) => (prev + 1) % results.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (results.length > 0) {
          setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
        }
        return;
      }
      if (e.key === 'Enter') {
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'button' || activeTag === 'a') return;
        const picked = results[activeIndex];
        if (picked) {
          e.preventDefault();
          triggerPrimaryAction(picked);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, results, activeIndex, onClose, triggerPrimaryAction]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-3 pt-12 sm:p-6 sm:pt-16"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Global Quick Search' : '全局工程搜尋'}
    >
      <button
        type="button"
        aria-label={isEn ? 'Close search' : '關閉搜尋'}
        onClick={onClose}
        className="fixed inset-0 bg-[#0D253D]/55 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#1B3856] bg-white shadow-2xl">
        {/* Top Navy Command Input Bar */}
        <div className="border-b border-[#1B3856] bg-[#0D253D] px-3.5 py-3 text-white sm:px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#08872B] text-white">
              <Search className="h-4 w-4" />
            </div>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isEn
                  ? 'Search pile AP185, PPB0012, stock B123, date, or PDF...'
                  : '搜尋樁號 AP185、管樁 PPB0012、工字編號、日報日期或圖紙 PDF…'
              }
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#091B2D] px-3 py-2 text-sm font-semibold text-white placeholder-slate-400 outline-none focus:border-[#5FED83]"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close' : '關閉'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-slate-200 transition hover:bg-white/20 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-[#5FED83]">
                <Command className="h-3 w-3" />
                {isEn ? 'Quick Jump' : '全局指令面板'}
              </span>
              <span className="tabular-nums text-slate-300">
                {loadingDatasets
                  ? isEn
                    ? 'Loading pile index...'
                    : '正在載入全場樁位索引…'
                  : isEn
                    ? `${allDocs.length.toLocaleString()} indexed items`
                    : `已索引 ${allDocs.length.toLocaleString()} 筆資料`}
              </span>
            </div>
            <div className="hidden items-center gap-2 font-mono text-[10px] text-slate-300 sm:flex">
              <span>↑↓ {isEn ? 'Move' : '切換'}</span>
              <span>·</span>
              <span>Enter {isEn ? 'Open' : '開啟'}</span>
              <span>·</span>
              <span>Esc {isEn ? 'Close' : '關閉'}</span>
            </div>
          </div>
        </div>

        {/* Result List */}
        <div className="flex-1 overflow-y-auto bg-[#F2F5F3] p-2.5 sm:p-3">
          {results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D2D9D4] bg-white px-4 py-10 text-center">
              <p className="text-sm font-extrabold text-[#1F2328]">
                {isEn ? 'No matching items found' : '找不到符合關鍵字的工程紀錄'}
              </p>
              <p className="mt-1 text-xs text-[#58635B]">
                {isEn
                  ? 'Try pile ID like AP185, serial like B210, date like 2026-12-01, or drawing code'
                  : '可輸入樁號如 AP185、管樁如 PPB0012、工字編號如 B210、日期或圖號'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedSections.map((group) => (
                <section key={group.kind} className="space-y-1.5">
                  <div className="flex items-center justify-between px-1.5">
                    <span className="text-[11px] font-extrabold tracking-wide text-[#58635B]">
                      {group.label}
                    </span>
                    <span className="tabular-nums text-[11px] font-bold text-[#58635B]">
                      {group.items.length}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {group.items.map(({ doc, flatIndex }) => {
                      const isActive = flatIndex === activeIndex;
                      const mapHref = doc.pileId ? getPileMapUrl(doc.pileId) : getPileMapUrl();
                      const pdfHref = doc.docUrl ? resolveDocAssetUrl(doc.docUrl) : '';

                      return (
                        <div
                          key={doc.id}
                          ref={(el) => {
                            itemRefs.current[flatIndex] = el;
                          }}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => triggerPrimaryAction(doc)}
                          className={`group flex flex-col gap-2 rounded-xl border bg-white px-3 py-2.5 transition cursor-pointer sm:flex-row sm:items-center sm:justify-between ${
                            isActive
                              ? 'border-[#08872B] bg-[#EBF9F4]/55 shadow-[0_1px_3px_rgba(0,55,112,0.08)] ring-1 ring-[#08872B]/30'
                              : 'border-[#D2D9D4] hover:border-[#0D253D]/40'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="tabular-nums font-mono text-sm font-extrabold text-[#0D253D]">
                                {doc.title}
                              </span>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${KIND_BADGE_CLS[doc.kind]}`}
                              >
                                {doc.badge}
                              </span>
                            </div>
                            {doc.subtitle && (
                              <p className="mt-0.5 truncate text-xs font-medium text-[#58635B] tabular-nums">
                                {doc.subtitle}
                              </p>
                            )}
                          </div>

                          <div
                            className="flex shrink-0 flex-wrap items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {(doc.kind === 'pile' || doc.kind === 'pipe') && (
                              <>
                                <a
                                  href={mapHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => {
                                    openPileMapFromGas(e);
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#9BC0F0] bg-[#DEEBF4]/70 px-2.5 py-1 text-[11px] font-extrabold text-[#0055D5] transition hover:bg-[#DEEBF4]"
                                >
                                  <MapIcon className="h-3 w-3" />
                                  {isEn ? 'Map' : '地圖'}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sub: ScheduleSubTab =
                                      doc.scheduleSub || (doc.kind === 'pipe' ? 'pipe' : 'asbuilt');
                                    onOpenSchedule(
                                      sub,
                                      doc.pileId || doc.title,
                                      doc.pileId || doc.title
                                    );
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-1 text-[11px] font-extrabold text-[#0D6731] transition hover:bg-[#D6F5E7] cursor-pointer"
                                >
                                  <Layers className="h-3 w-3" />
                                  {isEn ? 'Schedule' : '總表'}
                                </button>
                                {doc.summaryText && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onCopySummary(doc.summaryText!);
                                      onClose();
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-bold text-[#1F2328] transition hover:border-[#0D253D] cursor-pointer"
                                  >
                                    <Copy className="h-3 w-3" />
                                    {isEn ? 'Copy' : '複製摘要'}
                                  </button>
                                )}
                              </>
                            )}

                            {doc.kind === 'stock' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const serial = doc.serialNo || doc.title;
                                    onOpenSchedule('stock', serial, serial);
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-1 text-[11px] font-extrabold text-[#0D6731] transition hover:bg-[#D6F5E7] cursor-pointer"
                                >
                                  <Layers className="h-3 w-3" />
                                  {isEn ? 'Stock Ledger' : '總表庫存'}
                                </button>
                                {doc.summaryText && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onCopySummary(doc.summaryText!);
                                      onClose();
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-bold text-[#1F2328] transition hover:border-[#0D253D] cursor-pointer"
                                  >
                                    <Copy className="h-3 w-3" />
                                    {isEn ? 'Copy' : '複製摘要'}
                                  </button>
                                )}
                              </>
                            )}

                            {doc.kind === 'history' && doc.historyDate && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenHistoryDate(doc.historyDate!);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#08872B] px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-[#0D6731] cursor-pointer"
                              >
                                <Calendar className="h-3 w-3" />
                                {isEn ? 'Open Report' : '開啟日報'}
                              </button>
                            )}

                            {doc.kind === 'doc' && (
                              <>
                                {pdfHref && (
                                  <a
                                    href={pdfHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => onClose()}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#08872B] px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-[#0D6731]"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    {isEn ? 'Open PDF' : '開啟 PDF'}
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenDocs();
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-bold text-[#1F2328] transition hover:border-[#0D253D] cursor-pointer"
                                >
                                  <FileText className="h-3 w-3" />
                                  {isEn ? 'PDF Library' : '圖紙庫'}
                                </button>
                              </>
                            )}

                            {doc.kind === 'module' && (
                              <button
                                type="button"
                                onClick={() => triggerPrimaryAction(doc)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-extrabold text-[#0D253D] transition hover:border-[#08872B] hover:bg-[#EBF9F4] cursor-pointer"
                              >
                                {isEn ? 'Open' : '前往'}
                                <ChevronRight className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GlobalCommandPalette;
