import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { X } from 'pulsoicon-react/icons/x';
import type { BlowcountSuggestion, PileEntryRow, PileStatus } from '../types';

interface BlowcountSuggestionsModalProps {
  open: boolean;
  onClose: () => void;
  suggestions: BlowcountSuggestion[];
  handledIds: string[];
  drivenRows: PileEntryRow[];
  generatedAtHkt?: string;
  loading?: boolean;
  onRefresh: () => void;
  onImportNew: (items: BlowcountSuggestion[]) => void;
  onUpdateDepth: (item: BlowcountSuggestion) => void;
  onIgnore: (id: string) => void;
}

export function getSuggestionId(item: BlowcountSuggestion): string {
  if (item.id && String(item.id).trim()) return String(item.id).trim();
  return `${item.date || ''}-${item.pileNo || ''}-${item.fromDepth ?? ''}-${item.toDepth ?? ''}`;
}

export function normalizeSuggestionPileNo(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^S2-/, '');
}

export function formatSuggestionDepth(val: string | number | undefined): string {
  if (val === undefined || val === null || val === '') return '';
  const n = Number(val);
  if (Number.isFinite(n)) return n.toFixed(1).replace(/\.0$/, '');
  return String(val).trim();
}

export function mapSuggestionStatus(raw?: string): PileStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'final_set' || s === 'final set' || s === 'final') return 'final_set';
  if (s === 'pre_final_set' || s === 'pre-final set' || s === 'pre-set' || s === 'preset') return 'pre_final_set';
  if (s === 'completed') return 'completed';
  if (s === 'backfilled') return 'backfilled';
  return 'progress';
}

function getStatusLabel(raw?: string): string {
  const mapped = mapSuggestionStatus(raw);
  if (mapped === 'final_set') return 'Final Set';
  if (mapped === 'pre_final_set') return 'Pre-Final Set';
  if (mapped === 'completed') return '已完成';
  if (mapped === 'backfilled') return '已回填';
  return '施工中';
}

export const BlowcountSuggestionsModal: React.FC<BlowcountSuggestionsModalProps> = ({
  open,
  onClose,
  suggestions,
  handledIds,
  drivenRows,
  generatedAtHkt,
  loading = false,
  onRefresh,
  onImportNew,
  onUpdateDepth,
  onIgnore,
}) => {
  const handledSet = useMemo(() => new Set(handledIds), [handledIds]);

  const pendingItems = useMemo(
    () => suggestions.filter((item) => !handledSet.has(getSuggestionId(item))),
    [suggestions, handledSet]
  );

  const existingByPile = useMemo(() => {
    const map = new Map<string, PileEntryRow>();
    for (const row of drivenRows) {
      const key = normalizeSuggestionPileNo(row.pileNo);
      if (key) map.set(key, row);
    }
    return map;
  }, [drivenRows]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    const defaultIds = pendingItems
      .filter((item) => !existingByPile.has(normalizeSuggestionPileNo(item.pileNo)))
      .map(getSuggestionId);
    setSelectedIds(defaultIds);
  }, [open, pendingItems, existingByPile]);

  if (!open) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectedImportable = pendingItems.filter((item) => {
    const id = getSuggestionId(item);
    return selectedIds.includes(id) && !existingByPile.has(normalizeSuggestionPileNo(item.pileNo));
  });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#DFDCD3] bg-[#F6F5F0] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2DFD7] bg-white px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">待匯入數錘建議</h3>
            <p className="text-xs text-slate-500">
              由數錘 App 紀錄自動整理 · 絕不自動覆寫現有草稿
              {generatedAtHkt ? ` · 更新於 ${generatedAtHkt}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              title="重新整理建議清單"
              className="rounded-lg border border-[#DDD9CF] bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {pendingItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D8D4CA] bg-white p-8 text-center text-xs text-slate-500">
              暫時未有待處理的數錘建議 — 點擊右上角重新整理可再次向雲端檢查
            </div>
          ) : (
            pendingItems.map((item) => {
              const id = getSuggestionId(item);
              const pileKey = normalizeSuggestionPileNo(item.pileNo);
              const existingRow = existingByPile.get(pileKey);
              const fromTxt = formatSuggestionDepth(item.fromDepth) || '-';
              const toTxt = formatSuggestionDepth(item.toDepth) || '-';
              const blowsTxt = item.totalBlows != null ? `${item.totalBlows} 錘` : '-';
              const noteTxt = String(item.note || item.remarks || '').trim();
              const isChecked = selectedIds.includes(id);

              return (
                <div key={id} className="rounded-2xl border border-[#E2DFD7] bg-white p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {!existingRow && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelect(id)}
                          aria-label={`勾選匯入 ${item.pileNo}`}
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 cursor-pointer"
                        />
                      )}
                      <span className="text-sm font-extrabold text-slate-900">S2-{pileKey || item.pileNo}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {item.date || '-'}
                      </span>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      {getStatusLabel(item.status)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700 tabular-nums">
                    <span>
                      深度 {fromTxt} -&gt; {toTxt} m
                    </span>
                    <span>·</span>
                    <span>總錘數 {blowsTxt}</span>
                    {item.machine && (
                      <>
                        <span>·</span>
                        <span>機台 {item.machine}</span>
                      </>
                    )}
                  </div>

                  {noteTxt && (
                    <div className="mt-2 rounded-xl bg-[#FAF9F5] px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
                      備註：{noteTxt}
                    </div>
                  )}

                  {existingRow ? (
                    <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 p-2.5">
                      <div className="text-[11px] font-bold text-amber-900">
                        目前草稿已有此樁號：現有深度 {existingRow.fromDepth || '-'} -&gt;{' '}
                        {existingRow.toDepth || '-'} m
                      </div>
                      <div className="mt-2 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onIgnore(id)}
                          className="rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          跳過
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateDepth(item)}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
                        >
                          更新深度
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onIgnore(id)}
                        className="rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        忽略
                      </button>
                      <button
                        type="button"
                        onClick={() => onImportNew([item])}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        匯入至目前草稿
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {pendingItems.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-[#E2DFD7] bg-white px-5 py-3.5">
            <span className="text-xs font-semibold text-slate-600">
              未處理 {pendingItems.length} 筆 · 已勾選可新增 {selectedImportable.length} 筆
            </span>
            <button
              type="button"
              disabled={selectedImportable.length === 0}
              onClick={() => onImportNew(selectedImportable)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              匯入至目前草稿
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
