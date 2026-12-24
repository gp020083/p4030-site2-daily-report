import React, { useEffect, useMemo, useState } from 'react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { Check } from 'pulsoicon-react/icons/check';
import { ChevronLeft } from 'pulsoicon-react/icons/chevron-left';
import { ChevronRight } from 'pulsoicon-react/icons/chevron-right';
import { Cloud } from 'pulsoicon-react/icons/cloud';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Layers } from 'pulsoicon-react/icons/layers';
import { Search } from 'pulsoicon-react/icons/search';
import { Send } from 'pulsoicon-react/icons/send';
import { X } from 'pulsoicon-react/icons/x';
import type {
  BcMaterialInfo,
  BcPileReference,
  CloudPileIndexItem,
  PileRecord,
} from '../types/blowcount';
import type { HPileStockItem } from '../types';
import { getEffectiveDepthNum, getNowDateAndTime } from '../utils/blowcountStorage';
import { fetchAllCloudPiles } from '../utils/blowcountSync';
import { extractDailySessionsFromPileRecord } from '../utils/blowcountDailySync';
import type { KnownSectionRecord } from '../utils/hpileStock';

interface BlowCountPilePickerSheetProps {
  open: boolean;
  initialMode?: 'search' | 'date';
  onClose: () => void;
  currentPileNo: string;
  currentDailyDate: string;
  referenceMap: Record<string, BcPileReference>;
  materialMap: Record<string, BcMaterialInfo>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  stockItems: HPileStockItem[];
  localPiles: Record<string, PileRecord>;
  cloudIndex: Record<string, CloudPileIndexItem>;
  onSelectPile: (pileNo: string) => void;
  onBatchSyncDateToDaily: (dateIso: string, records: PileRecord[]) => void;
  isDark: boolean;
}

interface DailyPileEntry {
  pileNo: string;
  block: string;
  zone: string;
  minDepth: number | null;
  maxDepth: number | null;
  blows: number;
  hasVib: boolean;
  plants: string[];
  hasCloudOrLocalDetail: boolean;
  hasCloudIndexOnly: boolean;
  setStage: string;
  dailySummaryText: string;
  archivedCount: number;
  overallDepth: number | null;
  recordObj: PileRecord | null;
}

function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

export const BlowCountPilePickerSheet: React.FC<BlowCountPilePickerSheetProps> = ({
  open,
  initialMode = 'search',
  onClose,
  currentPileNo,
  currentDailyDate,
  referenceMap,
  materialMap,
  pileKnownSections,
  stockItems,
  localPiles,
  cloudIndex,
  onSelectPile,
  onBatchSyncDateToDaily,
  isDark,
}) => {
  const todayIso = currentDailyDate || getNowDateAndTime().date;
  const [mode, setMode] = useState<'search' | 'date'>(initialMode);
  const [query, setQuery] = useState('');
  const [blockFilter, setBlockFilter] = useState<'ALL' | 'TODAY' | 'SAVED' | 'Block A' | 'Block B' | 'Podium'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [cloudRecords, setCloudRecords] = useState<Record<string, PileRecord>>({});
  const [loadingCloudAll, setLoadingCloudAll] = useState(false);
  const [copiedDayMsg, setCopiedDayMsg] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      if (currentDailyDate) setSelectedDate(currentDailyDate);
    }
  }, [open, initialMode, currentDailyDate]);

  useEffect(() => {
    if (!open || mode !== 'date' || !navigator.onLine) return;
    let cancelled = false;
    setLoadingCloudAll(true);
    fetchAllCloudPiles()
      .then((res) => {
        if (!cancelled && res?.records) {
          setCloudRecords(res.records);
        }
      })
      .catch(() => {
        // Fallback smoothly to localPiles + cloudIndex + referenceMap
      })
      .finally(() => {
        if (!cancelled) setLoadingCloudAll(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode]);

  const items = useMemo(() => {
    const allNos = new Set<string>([
      ...Object.keys(referenceMap),
      ...Object.keys(localPiles),
      ...Object.keys(cloudIndex),
    ]);

    const list = Array.from(allNos).map((pileNo) => {
      const ref = referenceMap[pileNo];
      const cloud = cloudIndex[pileNo];
      const local = localPiles[pileNo];
      const hasTodayDaily = Boolean(
        ref?.dailyEntries.some((e) => e.source === '今日草稿' || e.date === currentDailyDate)
      );
      const hasSaved = Boolean(local || cloud);
      return {
        pileNo,
        block: ref?.block || cloud?.block || local?.block || '',
        zone: ref?.zone || '',
        status: ref?.status || '',
        drivenDepth: ref?.drivenDepth ?? null,
        pbAct: ref?.pbAct ?? null,
        archivedCount: ref?.archivedPdfLinks.length || 0,
        cloudDepth: cloud?.maxDepth ?? null,
        hasSaved,
        hasTodayDaily,
      };
    });

    const q = query.trim().toUpperCase().replace(/^S2-/, '');
    return list
      .filter((it) => {
        if (blockFilter === 'TODAY' && !it.hasTodayDaily) return false;
        if (blockFilter === 'SAVED' && !it.hasSaved && it.archivedCount === 0 && it.drivenDepth == null) return false;
        if (blockFilter !== 'ALL' && blockFilter !== 'SAVED' && blockFilter !== 'TODAY' && it.block !== blockFilter) {
          return false;
        }
        if (q && !it.pileNo.includes(q) && !it.zone.toUpperCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (blockFilter === 'SAVED') {
          const scoreA = (a.hasSaved ? 2 : 0) + (a.archivedCount > 0 ? 1 : 0);
          const scoreB = (b.hasSaved ? 2 : 0) + (b.archivedCount > 0 ? 1 : 0);
          if (scoreA !== scoreB) return scoreB - scoreA;
        }
        return a.pileNo.localeCompare(b.pileNo, undefined, { numeric: true, sensitivity: 'base' });
      })
      .slice(0, 120);
  }, [referenceMap, localPiles, cloudIndex, query, blockFilter, currentDailyDate]);

  const byDateMap = useMemo(() => {
    const map: Record<string, Record<string, DailyPileEntry>> = {};

    const ensureEntry = (dateIso: string, pileNo: string): DailyPileEntry => {
      if (!map[dateIso]) map[dateIso] = {};
      if (!map[dateIso][pileNo]) {
        const ref = referenceMap[pileNo];
        const cloud = cloudIndex[pileNo];
        const local = localPiles[pileNo];
        const remote = cloudRecords[pileNo];
        map[dateIso][pileNo] = {
          pileNo,
          block: ref?.block || local?.block || remote?.block || cloud?.block || '',
          zone: ref?.zone || '',
          minDepth: null,
          maxDepth: null,
          blows: 0,
          hasVib: false,
          plants: [],
          hasCloudOrLocalDetail: false,
          hasCloudIndexOnly: false,
          setStage: '',
          dailySummaryText: '',
          archivedCount: ref?.archivedPdfLinks.length || 0,
          overallDepth: remote || local ? null : cloud?.maxDepth ?? ref?.drivenDepth ?? null,
          recordObj: null,
        };
      }
      return map[dateIso][pileNo];
    };

    const allNos = new Set<string>([
      ...Object.keys(localPiles),
      ...Object.keys(cloudRecords),
      ...Object.keys(cloudIndex),
      ...Object.keys(referenceMap),
    ]);

    for (const pileNo of allNos) {
      const local = localPiles[pileNo];
      const remote = cloudRecords[pileNo];
      const rec =
        local && remote
          ? remote.updatedAt > local.updatedAt
            ? remote
            : local
          : local || remote;

      if (rec) {
        const rows = Object.entries(rec.rows || {});
        for (const [slotKey, r] of rows) {
          if (!r) continue;
          const active = r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
          if (!active) continue;
          const rDate = normalizeIsoDate(r.date) || normalizeIsoDate(rec.commencementDate);
          if (!rDate) continue;
          const entry = ensureEntry(rDate, pileNo);
          entry.hasCloudOrLocalDetail = true;
          entry.recordObj = rec;
          const dNum = getEffectiveDepthNum(r, slotKey);
          if (entry.minDepth == null || dNum < entry.minDepth) entry.minDepth = dNum;
          if (entry.maxDepth == null || dNum > entry.maxDepth) entry.maxDepth = dNum;
          entry.blows += r.blows || 0;
          if (r.mode === 'vibratory') entry.hasVib = true;
          if (r.plant && !entry.plants.includes(r.plant)) entry.plants.push(r.plant);
        }

        const setDate = normalizeIsoDate(rec.setMemo?.date);
        if (setDate && (rec.setMemo?.stage || rec.setMemo?.set10Blows)) {
          const entry = ensureEntry(setDate, pileNo);
          entry.hasCloudOrLocalDetail = true;
          entry.recordObj = rec;
          entry.setStage = rec.setMemo.stage || '收錘備忘';
        }
      } else if (cloudIndex[pileNo]) {
        const cIdx = cloudIndex[pileNo];
        const dates = new Set<string>();
        (cIdx.activeDates || []).forEach((dt) => {
          const iso = normalizeIsoDate(dt);
          if (iso) dates.add(iso);
        });
        const cStart = normalizeIsoDate(cIdx.commencementDate);
        const cEnd = normalizeIsoDate(cIdx.latestDate);
        if (cStart) dates.add(cStart);
        if (cEnd) dates.add(cEnd);
        for (const dt of dates) {
          const entry = ensureEntry(dt, pileNo);
          entry.hasCloudIndexOnly = true;
          entry.overallDepth = cIdx.maxDepth || entry.overallDepth;
        }
      }

      const ref = referenceMap[pileNo];
      if (ref) {
        for (const de of ref.dailyEntries) {
          const iso = normalizeIsoDate(de.date);
          if (!iso) continue;
          const entry = ensureEntry(iso, pileNo);
          entry.dailySummaryText = `${de.machine || '-'} ${de.fromDepth || '-'}-${de.toDepth || '-'}m`;
        }
      }
    }

    return map;
  }, [localPiles, cloudRecords, cloudIndex, referenceMap]);

  const recentDates = useMemo(() => {
    return Object.keys(byDateMap)
      .filter((dt) => /^\d{4}-\d{2}-\d{2}$/.test(dt))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 14)
      .map((dt) => ({
        date: dt,
        count: Object.keys(byDateMap[dt]).length,
      }));
  }, [byDateMap]);

  const dayEntries = useMemo(() => {
    const recMap = byDateMap[selectedDate] || {};
    return Object.values(recMap).sort((a, b) =>
      a.pileNo.localeCompare(b.pileNo, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [byDateMap, selectedDate]);

  const syncableRecordsForDay = useMemo(() => {
    return dayEntries
      .filter((e) => e.recordObj !== null)
      .map((e) => e.recordObj as PileRecord)
      .filter(
        (rec) =>
          extractDailySessionsFromPileRecord(rec, selectedDate, materialMap, pileKnownSections, stockItems).length > 0
      );
  }, [dayEntries, selectedDate, materialMap, pileKnownSections, stockItems]);

  const buildDaySummaryText = () => {
    if (!dayEntries.length) return `${selectedDate} 暫無記錄`;
    const lines = [`Site 2 ${selectedDate} 打樁清單 共 ${dayEntries.length} 支`];
    for (const it of dayEntries) {
      const parts: string[] = [];
      if (it.hasCloudOrLocalDetail && it.minDepth != null && it.maxDepth != null) {
        const depthTxt =
          Math.abs(it.maxDepth - it.minDepth) < 0.01
            ? `${it.maxDepth.toFixed(1)}m`
            : `${it.minDepth.toFixed(1)}-${it.maxDepth.toFixed(1)}m`;
        parts.push(`${depthTxt} ${it.blows > 0 ? `${it.blows}錘` : it.hasVib ? '震樁' : ''}`.trim());
      } else if (it.overallDepth != null && it.overallDepth > 0) {
        parts.push(`雲端至 ${it.overallDepth.toFixed(1)}m`);
      }
      if (it.dailySummaryText) parts.push(`日報 ${it.dailySummaryText}`);
      if (it.setStage) parts.push(it.setStage);
      lines.push(`S2-${it.pileNo}${it.zone ? ` ${it.zone}` : ''} · ${parts.join(' / ')}`);
    }
    return lines.join('\n');
  };

  if (!open) return null;

  const cleanInputPile = query.trim().toUpperCase().replace(/^S2-/, '');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/50 backdrop-blur-xs">
      <div
        className={`flex flex-col h-full w-full max-w-xl mx-auto ${
          isDark ? 'bg-slate-900 text-slate-100' : 'bg-[#F3F5F7] text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5 bg-slate-500/10 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-extrabold transition-colors cursor-pointer ${
                mode === 'search'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : isDark
                    ? 'text-slate-300'
                    : 'text-slate-700'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>搜尋樁號</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('date')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-extrabold transition-colors cursor-pointer ${
                mode === 'date'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : isDark
                    ? 'text-slate-300'
                    : 'text-slate-700'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>按日子查樁</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-slate-400/40 active:scale-95 cursor-pointer"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'search' ? (
          <>
            <div className={`p-3 space-y-2.5 border-b ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-slate-300'}`}>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="輸入樁號或 Zone 搜尋 如 AP193 / A5..."
                  autoFocus
                  className={`w-full pl-9 pr-3 py-2.5 rounded-lg border text-base font-bold uppercase outline-none ${
                    isDark
                      ? 'bg-slate-900 border-slate-600 text-white focus:border-blue-400'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-600'
                  }`}
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {(['ALL', 'TODAY', 'SAVED', 'Block A', 'Block B', 'Podium'] as const).map((tab) => {
                  const active = blockFilter === tab;
                  const label =
                    tab === 'ALL'
                      ? '全部'
                      : tab === 'TODAY'
                        ? '今日日報'
                        : tab === 'SAVED'
                          ? '已開檔 / 歸檔'
                          : tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setBlockFilter(tab)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : isDark
                            ? 'bg-slate-800 text-slate-300 border-slate-600'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {cleanInputPile && !referenceMap[cleanInputPile] && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectPile(cleanInputPile);
                    onClose();
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-amber-600 text-white font-bold text-sm text-left flex items-center justify-between cursor-pointer"
                >
                  <span>直接建立或載入自訂樁號：{cleanInputPile}</span>
                  <span>開啟</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {items.map((it) => {
                const isCurrent = it.pileNo === currentPileNo;
                return (
                  <button
                    key={it.pileNo}
                    type="button"
                    onClick={() => {
                      onSelectPile(it.pileNo);
                      onClose();
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all active:scale-[0.99] cursor-pointer ${
                      isCurrent
                        ? isDark
                          ? 'bg-blue-950/60 border-blue-500'
                          : 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                        : isDark
                          ? 'bg-slate-800 border-slate-700'
                          : 'bg-white border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-extrabold tabular-nums">S2-{it.pileNo}</span>
                        {it.zone && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              isDark ? 'bg-slate-700 text-sky-300' : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {it.zone}
                          </span>
                        )}
                        {it.block && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              isDark ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {it.block}
                          </span>
                        )}
                        {it.hasTodayDaily && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-500 text-white">
                            今日日報
                          </span>
                        )}
                        {isCurrent && <Check className="w-4 h-4 text-blue-600" />}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {it.hasSaved && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-600 text-white">
                            <Cloud className="w-3 h-3" />
                            {it.cloudDepth != null && it.cloudDepth > 0 ? `${it.cloudDepth.toFixed(1)}m` : '已存'}
                          </span>
                        )}
                        {it.archivedCount > 0 && (
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-indigo-600 text-white">
                            PDF {it.archivedCount} 份
                          </span>
                        )}
                      </div>
                    </div>
                    <div className={`mt-1 text-xs flex flex-wrap gap-3 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      <span>總表狀態：{it.status || '未有記錄'}</span>
                      {it.drivenDepth != null && <span>實打 {it.drivenDepth}m</span>}
                      {it.pbAct != null && <span>預鑽底 {it.pbAct} mPD</span>}
                    </div>
                  </button>
                );
              })}
              {!items.length && (
                <div className="text-center py-10 text-sm text-slate-500">
                  找不到符合條件嘅樁號，請直接輸入樁號建立新記錄
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={`p-3 space-y-2.5 border-b ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-slate-300'}`}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
                  className={`p-2.5 rounded-xl border active:scale-95 cursor-pointer ${
                    isDark ? 'bg-slate-900 border-slate-600' : 'bg-slate-100 border-slate-300'
                  }`}
                  aria-label="前一日"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className={`flex-1 h-11 px-3 rounded-xl border text-base font-extrabold text-center tabular-nums ${
                    isDark
                      ? 'bg-slate-900 border-slate-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                  className={`p-2.5 rounded-xl border active:scale-95 cursor-pointer ${
                    isDark ? 'bg-slate-900 border-slate-600' : 'bg-slate-100 border-slate-300'
                  }`}
                  aria-label="後一日"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="px-3 h-11 rounded-xl bg-blue-700 text-white text-sm font-bold whitespace-nowrap active:scale-95 cursor-pointer"
                >
                  日報當日
                </button>
              </div>

              {recentDates.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {recentDates.map((rd) => {
                    const active = selectedDate === rd.date;
                    return (
                      <button
                        key={rd.date}
                        type="button"
                        onClick={() => setSelectedDate(rd.date)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap border tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : isDark
                              ? 'bg-slate-900 text-slate-300 border-slate-600'
                              : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {rd.date.slice(5)} · {rd.count}支
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm pt-0.5">
                <span className={`font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {selectedDate} 共 {dayEntries.length} 支樁
                  {loadingCloudAll ? ' · 同步雲端中' : ''}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {syncableRecordsForDay.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onBatchSyncDateToDaily(selectedDate, syncableRecordsForDay);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-extrabold active:scale-95 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>批次同步該日 {syncableRecordsForDay.length} 支至日報</span>
                    </button>
                  )}
                  {dayEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(buildDaySummaryText());
                        setCopiedDayMsg(true);
                        window.setTimeout(() => setCopiedDayMsg(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold active:scale-95 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedDayMsg ? '已複製清單' : '複製當日進度'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {dayEntries.map((it) => {
                const isCurrent = it.pileNo === currentPileNo;
                const depthRange =
                  it.minDepth != null && it.maxDepth != null
                    ? Math.abs(it.maxDepth - it.minDepth) < 0.01
                      ? `${it.maxDepth.toFixed(1)}m`
                      : `${it.minDepth.toFixed(1)}m – ${it.maxDepth.toFixed(1)}m`
                    : '';

                return (
                  <button
                    key={it.pileNo}
                    type="button"
                    onClick={() => {
                      onSelectPile(it.pileNo);
                      onClose();
                    }}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all active:scale-[0.99] cursor-pointer ${
                      isCurrent
                        ? isDark
                          ? 'bg-blue-950/60 border-blue-500'
                          : 'bg-blue-50 border-blue-600 ring-1 ring-blue-600'
                        : isDark
                          ? 'bg-slate-800 border-slate-700'
                          : 'bg-white border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-lg font-extrabold tabular-nums">S2-{it.pileNo}</span>
                        {it.zone && (
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              isDark ? 'bg-slate-700 text-sky-300' : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {it.zone}
                          </span>
                        )}
                        {isCurrent && <Check className="w-4 h-4 text-blue-600" />}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {it.hasCloudOrLocalDetail && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white tabular-nums">
                            <Cloud className="w-3.5 h-3.5" />
                            {depthRange || '已錄'} {it.blows > 0 ? `· ${it.blows} 錘` : it.hasVib ? '· 震樁' : ''}
                          </span>
                        )}
                        {!it.hasCloudOrLocalDetail && it.hasCloudIndexOnly && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white">
                            <Cloud className="w-3.5 h-3.5" />
                            雲端記錄 {it.overallDepth ? `${it.overallDepth.toFixed(1)}m` : ''}
                          </span>
                        )}
                        {it.archivedCount > 0 && (
                          <span className="px-2 py-1 rounded-lg text-xs font-bold bg-indigo-600 text-white">
                            PDF {it.archivedCount} 份
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`mt-1.5 text-xs space-y-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {it.plants.length > 0 && <div>當日樁機：{it.plants.join('、')}</div>}
                      {it.dailySummaryText && <div className="text-sky-600 font-bold">Daily 紀錄：{it.dailySummaryText}</div>}
                      {it.setStage && <div className="text-amber-600 font-bold">收錘備忘：{it.setStage}</div>}
                    </div>
                  </button>
                );
              })}

              {!dayEntries.length && (
                <div className="text-center py-12 text-sm text-slate-500">
                  {selectedDate} 暫無數錘或日報記錄，可點選上方近期日期膠囊查看
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
