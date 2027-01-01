import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { Check } from 'pulsoicon-react/icons/check';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Eye } from 'pulsoicon-react/icons/eye';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { Search } from 'pulsoicon-react/icons/search';
import type { DailyReportState, HistoryRecord } from '../types';
import { computeReportStats, formatDisplayDate, formatWhatsAppReport } from '../utils/formatter';
import type { PortalLang } from '../utils/portalLang';

interface ViewerEntry {
  id: string;
  date: string;
  isDraft: boolean;
  savedAt: string;
  preview: string;
  drivenM: number;
  preboreM: number;
  pipeM: number;
  totalM: number;
  searchBlob: string;
}

export interface ReadOnlyDailyViewerProps {
  lang?: PortalLang;
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  liveZones: Record<string, string>;
  cloudSyncedAt: string | null;
  onRefresh: () => void;
  renderFormattedText: (raw: string) => React.ReactNode;
  onCopied: (msg: string) => void;
  initialSelectedDate?: string;
}

function hasAnyDraftContent(s: DailyReportState): boolean {
  return Boolean(
    s.drivenRows.length > 0 ||
      s.preboreRows.length > 0 ||
      s.pipeRows.length > 0 ||
      s.predrillRows.length > 0 ||
      (s.settingOutRows?.length || 0) > 0 ||
      (s.splicingNdtRows?.length || 0) > 0 ||
      (s.bitumenBevelRows?.length || 0) > 0 ||
      (s.pileShoeRows?.length || 0) > 0 ||
      (s.cutHPileRows?.length || 0) > 0 ||
      s.machineNotes.length > 0 ||
      s.remarks.trim().length > 0 ||
      String(s.pipeBackfillPiles || '').trim().length > 0
  );
}

export const ReadOnlyDailyViewer: React.FC<ReadOnlyDailyViewerProps> = ({
  lang = 'zh',
  currentDraft,
  history,
  liveZones,
  cloudSyncedAt,
  onRefresh,
  renderFormattedText,
  onCopied,
  initialSelectedDate,
}) => {
  const isEn = lang === 'en';
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');
  const appliedInitialDateRef = useRef<string>('');

  const entries = useMemo<ViewerEntry[]>(() => {
    const list: ViewerEntry[] = [];
    const sortedHist = [...history].sort((a, b) => b.date.localeCompare(a.date));
    const draftPreview = hasAnyDraftContent(currentDraft)
      ? formatWhatsAppReport(currentDraft, liveZones)
      : '';

    if (draftPreview) {
      const sameDateHist = sortedHist.find((h) => h.date === currentDraft.date);
      const histPreview = sameDateHist ? formatWhatsAppReport(sameDateHist.state, liveZones) : '';
      if (!sameDateHist || draftPreview !== histPreview) {
        const st = computeReportStats(currentDraft);
        list.push({
          id: `draft:${currentDraft.date}`,
          date: currentDraft.date,
          isDraft: true,
          savedAt: cloudSyncedAt || '',
          preview: draftPreview,
          drivenM: st.drivenMeters,
          preboreM: st.preboreMeters,
          pipeM: st.pipeMeters,
          totalM: st.totalMeters,
          searchBlob: `${currentDraft.date} ${formatDisplayDate(currentDraft.date)} ${draftPreview}`.toUpperCase(),
        });
      }
    }

    for (const h of sortedHist) {
      const preview = formatWhatsAppReport(h.state, liveZones);
      const st = computeReportStats(h.state);
      list.push({
        id: `history:${h.date}`,
        date: h.date,
        isDraft: false,
        savedAt: h.savedAt,
        preview,
        drivenM: st.drivenMeters,
        preboreM: st.preboreMeters,
        pipeM: st.pipeMeters,
        totalM: st.totalMeters,
        searchBlob: `${h.date} ${formatDisplayDate(h.date)} ${preview}`.toUpperCase(),
      });
    }

    return list;
  }, [currentDraft, history, liveZones, cloudSyncedAt]);

  useEffect(() => {
    const targetDate = String(initialSelectedDate || '').trim();
    if (!targetDate) {
      appliedInitialDateRef.current = '';
      return;
    }
    const match = entries.find((e) => e.date === targetDate);
    if (!match) return;
    if (appliedInitialDateRef.current === `${targetDate}|${match.id}`) return;
    appliedInitialDateRef.current = `${targetDate}|${match.id}`;
    setSelectedId(match.id);
    setQuery((prev) => {
      if (!prev.trim()) return prev;
      return match.searchBlob.includes(prev.trim().toUpperCase()) ? prev : '';
    });
  }, [initialSelectedDate, entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return entries;
    return entries.filter((e) => e.searchBlob.includes(q));
  }, [entries, query]);

  const active = useMemo(() => {
    if (!filtered.length) return null;
    return filtered.find((e) => e.id === selectedId) || filtered[0];
  }, [filtered, selectedId]);

  const handleCopy = async (entry: ViewerEntry) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(entry.preview);
      } else {
        const ta = document.createElement('textarea');
        ta.value = entry.preview;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(entry.id);
      onCopied(
        isEn
          ? `Copied full report for ${formatDisplayDate(entry.date)}`
          : `已複製 ${formatDisplayDate(entry.date)} 日報全文`
      );
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      onCopied(
        isEn
          ? 'Browser blocked clipboard access — please select text manually'
          : '瀏覽器阻擋自動複製，請手動選取文字複製'
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-slate-900">
              {isEn ? 'Daily Progress Reports' : '每日進度日報查閱'}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
              <Eye className="h-3.5 w-3.5" />
              {isEn ? 'View-Only' : '唯讀模式'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {isEn
              ? `Showing today's active draft and all saved daily reports · ${entries.length} records total`
              : `同步顯示今日進行中草稿及全部已儲存歷史日報，共 ${entries.length} 份紀錄`}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D2D9D4] bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isEn ? 'Refresh Cloud Reports' : '刷新雲端日報'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left List */}
        <aside className="rounded-2xl border border-[#D2D9D4] bg-white p-3 shadow-2xs lg:col-span-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isEn ? 'Search date, pile no., machine, or remark' : '搜尋日期、樁號、機號或備註'}
              className="w-full rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] py-2 pl-9 pr-3 text-sm font-semibold text-slate-900 outline-none focus:border-slate-800 focus:bg-white lg:text-xs"
            />
          </div>

          <div className="mt-3 max-h-[380px] space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-[620px]">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs font-semibold text-slate-500">
                {isEn ? 'No matching daily reports found' : '找不到相符的日報紀錄'}
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = active?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                        : 'border-[#E4EBE6] bg-[#F9FBF9] text-slate-800 hover:border-slate-400 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tabular-nums">
                        <Calendar className="h-3.5 w-3.5 opacity-75" />
                        {formatDisplayDate(item.date)}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                          item.isDraft
                            ? isSelected
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-100 text-amber-900'
                            : isSelected
                              ? 'bg-emerald-500 text-white'
                              : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {item.isDraft ? (isEn ? 'Active Draft' : '進行中草稿') : isEn ? 'Saved' : '已儲存'}
                      </span>
                    </div>
                    <div
                      className={`mt-1 flex items-center justify-between text-[11px] font-semibold tabular-nums ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <span>
                        {isEn
                          ? `Driven ${item.drivenM.toFixed(1)} · Prebore ${item.preboreM.toFixed(1)} · Pipe ${item.pipeM.toFixed(1)}`
                          : `打 ${item.drivenM.toFixed(1)} · 預 ${item.preboreM.toFixed(1)} · 管 ${item.pipeM.toFixed(1)}`}
                      </span>
                      <span className="font-extrabold">{item.totalM.toFixed(1)} m</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Detail */}
        <section className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs lg:col-span-8 lg:p-5">
          {!active ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#F9FBF9] text-sm font-semibold text-slate-500">
              {isEn ? 'No daily reports available' : '暫無可顯示的日報紀錄'}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 border-b border-[#E4EBE6] pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatDisplayDate(active.date)}
                    </h3>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${
                        active.isDraft
                          ? 'border border-amber-300 bg-amber-50 text-amber-900'
                          : 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      {active.isDraft
                        ? isEn
                          ? 'Active Draft'
                          : '進行中草稿'
                        : isEn
                          ? 'Saved Daily Report'
                          : '已儲存歷史日報'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {active.isDraft
                      ? isEn
                        ? 'Live draft from site, not yet rolled over'
                        : '此內容反映現場即時草稿，尚未按儲存結轉'
                      : active.savedAt
                        ? `${isEn ? 'Saved at' : '儲存時間'} ${new Date(active.savedAt).toLocaleString(isEn ? 'en-GB' : 'zh-HK', { hour12: false })}`
                        : isEn
                          ? 'Saved record'
                          : '已存檔紀錄'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy(active)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-slate-800 cursor-pointer"
                >
                  {copiedId === active.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      {isEn ? 'Copied' : '已複製全文'}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {isEn ? 'Copy Full Text' : '複製全文'}
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: isEn ? 'Driven Meters' : '打樁米數', val: `${active.drivenM.toFixed(2)} m` },
                  { label: isEn ? 'Pre-bore Meters' : '預鑽米數', val: `${active.preboreM.toFixed(2)} m` },
                  { label: isEn ? 'Pipe Meters' : '管樁米數', val: `${active.pipeM.toFixed(2)} m` },
                  { label: isEn ? 'Daily Total' : '當日合計', val: `${active.totalM.toFixed(2)} m` },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-[#E4EBE6] bg-[#F9FBF9] p-3">
                    <div className="text-[11px] font-bold text-slate-500">{k.label}</div>
                    <div className="mt-0.5 tabular-nums text-base font-extrabold text-slate-900">{k.val}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-[#E7F8E8] p-4 shadow-inner">
                <div className="space-y-0.5 text-sm leading-relaxed text-slate-900">
                  {renderFormattedText(active.preview)}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default ReadOnlyDailyViewer;
