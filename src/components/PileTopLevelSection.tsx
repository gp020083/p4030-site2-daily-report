import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type { PileTopLevelEntry, PileTopLevelType } from '../types';
import { validatePileNo } from '../utils/pileValidator';
import {
  formatTopLevelDisplay,
  makePileTopLevelId,
  normalizeDateString,
  normalizeTopLevelPile,
  parseBatchPileTopLevel,
  type PileTopLevelHistoryItem,
} from '../utils/pileTopLevelParser';

interface PileTopLevelSectionProps {
  type: PileTopLevelType;
  currentDate: string;
  entries: PileTopLevelEntry[];
  allHistoryMap: Record<string, PileTopLevelHistoryItem[]>;
  onChangeEntries: (next: PileTopLevelEntry[]) => void;
  onShowToast?: (msg: string) => void;
}

export const PileTopLevelSection: React.FC<PileTopLevelSectionProps> = ({
  type,
  currentDate,
  entries,
  allHistoryMap,
  onChangeEntries,
  onShowToast,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [quickPile, setQuickPile] = useState('');
  const [quickLevel, setQuickLevel] = useState('');
  const [quickDate, setQuickDate] = useState('');
  const [quickRemark, setQuickRemark] = useState('');

  const isOpen = expanded || entries.length > 0;
  const labelTitle = type === 'pipe' ? 'Pipe Pile Top Level 樁頂標高批量輸入' : 'Pile Top Level 樁頂標高批量輸入';
  const placeholderText =
    type === 'pipe'
      ? 'PPA2027 Top：+26.150\nPPB6005 +25.880 2026-12-30\nPPC8001, 25.920, 30/12/2026, 覆測'
      : 'AP185 Top：+25.420\nBP120 +24.850 2026-12-30 斬樁頭後\nAP263, 25.100, 30/12/2026, 覆測';

  const parsedPreview = useMemo(
    () => parseBatchPileTopLevel(batchText, type, currentDate),
    [batchText, type, currentDate]
  );

  const appendUniqueEntries = (incoming: PileTopLevelEntry[]) => {
    const valid = incoming.filter((r) => r.pileNo.trim() && r.topLevel.trim());
    if (valid.length === 0) return;

    const next = [...entries];
    const seen = new Set(
      entries.map(
        (cur) =>
          `${normalizeTopLevelPile(cur.pileNo)}|${normalizeDateString(cur.date, currentDate)}|${formatTopLevelDisplay(cur.topLevel)}`
      )
    );
    let added = 0;
    let skipped = 0;

    for (const item of valid) {
      const pileNo = normalizeTopLevelPile(item.pileNo);
      const topLevel = formatTopLevelDisplay(item.topLevel);
      const date = normalizeDateString(item.date, currentDate);
      if (!pileNo || !topLevel) continue;
      const key = `${pileNo}|${date}|${topLevel}`;
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      next.push({
        id: item.id || makePileTopLevelId(),
        type,
        pileNo,
        topLevel,
        date,
        remark: item.remark?.trim() || undefined,
      });
      added += 1;
    }

    onChangeEntries(next);
    if (onShowToast) {
      const msg = skipped > 0 ? `已加入 ${added} 筆 Top Level，略過完全重複 ${skipped} 筆` : `已加入 ${added} 筆 Top Level，舊日期紀錄自動保留`;
      onShowToast(msg);
    }
  };

  const handleBatchAdd = () => {
    if (parsedPreview.entries.length === 0) return;
    appendUniqueEntries(parsedPreview.entries);
    setBatchText('');
  };

  const handleQuickAdd = () => {
    const pileNo = normalizeTopLevelPile(quickPile);
    const topLevel = formatTopLevelDisplay(quickLevel);
    if (!pileNo || !topLevel) {
      onShowToast?.('請輸入樁號與有效的 Top Level mPD');
      return;
    }
    const date = normalizeDateString(quickDate, currentDate);
    appendUniqueEntries([
      {
        id: makePileTopLevelId(),
        type,
        pileNo,
        topLevel,
        date,
        remark: quickRemark.trim() || undefined,
      },
    ]);
    setQuickPile('');
    setQuickLevel('');
    setQuickRemark('');
  };

  const handleUpdateRow = (id: string, patch: Partial<PileTopLevelEntry>) => {
    onChangeEntries(entries.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const handleRemoveRow = (id: string) => {
    onChangeEntries(entries.filter((row) => row.id !== id));
  };

  const badgeTone =
    type === 'pipe'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : 'border-amber-200 bg-amber-50 text-amber-900';

  return (
    <div className="mt-3 rounded-xl border border-[#DFDBD0] bg-[#FAF9F5]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-white/70 cursor-pointer"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-slate-900">{labelTitle}</span>
          <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${badgeTone}`}>
            今日 {entries.length} 筆
          </span>
          <span className="text-[10.5px] text-slate-500">每次更新保留舊值與日期</span>
        </div>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-[#E6E2D8] p-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold text-slate-700">批量貼上：樁號 Top Level 日期 備註</span>
              <span className="text-[10.5px] text-slate-500">日期可略，預設 {currentDate}</span>
            </div>
            <textarea
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              rows={3}
              placeholder={placeholderText}
              className="w-full rounded-xl border border-[#D8D4CA] bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-slate-700"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {batchText.trim() && (
                  <span className="font-bold text-slate-700 tabular-nums">
                    可識別 {parsedPreview.entries.length} 筆
                  </span>
                )}
                {parsedPreview.duplicateCount > 0 && (
                  <span className="text-amber-800 tabular-nums">
                    略過重複 {parsedPreview.duplicateCount} 筆
                  </span>
                )}
                {parsedPreview.invalidLines.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-bold text-rose-700 tabular-nums">
                    <TriangleAlert className="h-3.5 w-3.5" />
                    無法識別 {parsedPreview.invalidLines.length} 行
                  </span>
                )}
                {parsedPreview.warnings.length > 0 && (
                  <span className="font-bold text-amber-800">
                    {parsedPreview.warnings[0]}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={parsedPreview.entries.length === 0}
                onClick={handleBatchAdd}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                批量加入
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-12">
            <input
              type="text"
              value={quickPile}
              onChange={(e) => setQuickPile(e.target.value)}
              placeholder={type === 'pipe' ? 'PPA2027' : 'AP185'}
              className="rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-slate-700 sm:col-span-3"
            />
            <input
              type="text"
              value={quickLevel}
              onChange={(e) => setQuickLevel(e.target.value)}
              placeholder="Top +25.420"
              className="rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-slate-700 sm:col-span-2"
            />
            <input
              type="date"
              value={quickDate || currentDate}
              onChange={(e) => setQuickDate(e.target.value)}
              className="rounded-lg border border-[#D8D4CA] bg-white px-2 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-slate-700 sm:col-span-3"
            />
            <input
              type="text"
              value={quickRemark}
              onChange={(e) => setQuickRemark(e.target.value)}
              placeholder="備註 選填"
              className="rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-700 sm:col-span-2"
            />
            <button
              type="button"
              onClick={handleQuickAdd}
              className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-800 hover:bg-slate-100 cursor-pointer sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              加入
            </button>
          </div>

          {entries.length > 0 && (
            <div className="space-y-1.5">
              {entries.map((row) => {
                const normP = normalizeTopLevelPile(row.pileNo);
                const valCheck = normP ? validatePileNo(normP, type) : null;
                const histList = (normP ? allHistoryMap[normP] : undefined) || [];
                const prevItems = histList.filter(
                  (h) =>
                    !(
                      h.date === normalizeDateString(row.date, currentDate) &&
                      h.topLevelText === formatTopLevelDisplay(row.topLevel)
                    )
                );
                const prevLatest = prevItems[0];
                return (
                  <div
                    key={row.id}
                    className="rounded-lg border border-[#E2DFD7] bg-white p-2"
                  >
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-12 sm:items-center">
                      <input
                        type="text"
                        value={row.pileNo}
                        onChange={(e) => handleUpdateRow(row.id, { pileNo: e.target.value.toUpperCase() })}
                        className="rounded-md border border-[#E2DFD7] px-2 py-1 font-mono text-xs font-bold text-slate-900 sm:col-span-2"
                      />
                      <input
                        type="text"
                        value={row.topLevel}
                        onChange={(e) => handleUpdateRow(row.id, { topLevel: e.target.value })}
                        onBlur={(e) => {
                          const fmt = formatTopLevelDisplay(e.target.value);
                          if (fmt) handleUpdateRow(row.id, { topLevel: fmt });
                        }}
                        className="rounded-md border border-[#E2DFD7] px-2 py-1 font-mono text-xs font-bold text-teal-900 sm:col-span-2"
                      />
                      <input
                        type="date"
                        value={row.date || currentDate}
                        onChange={(e) => handleUpdateRow(row.id, { date: e.target.value })}
                        className="rounded-md border border-[#E2DFD7] px-2 py-1 font-mono text-[11px] text-slate-700 sm:col-span-3"
                      />
                      <input
                        type="text"
                        value={row.remark || ''}
                        onChange={(e) => handleUpdateRow(row.id, { remark: e.target.value })}
                        placeholder="備註"
                        className="rounded-md border border-[#E2DFD7] px-2 py-1 text-xs text-slate-700 sm:col-span-4"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        aria-label="刪除"
                        className="col-span-2 inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer sm:col-span-1"
                      >
                        <Trash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      {valCheck && !valCheck.isValid && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800">
                          <TriangleAlert className="h-3 w-3" />
                          {valCheck.message || '未在總表清單內'}
                        </span>
                      )}
                      {prevLatest && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-900 tabular-nums">
                          舊紀錄 {prevLatest.topLevelText} mPD · {prevLatest.date}，共 {histList.length} 筆，舊值已保留
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
