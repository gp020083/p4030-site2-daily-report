import React from 'react';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Trash } from 'pulsoicon-react/icons/trash';
import { X } from 'pulsoicon-react/icons/x';
import type { HistoryRecord } from '../types';
import { formatDisplayDate } from '../utils/formatter';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  records: HistoryRecord[];
  onLoad: (rec: HistoryRecord) => void;
  onDelete: (savedAt: string) => void;
  onCopyText: (text: string) => void;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  records,
  onLoad,
  onDelete,
  onCopyText,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DFDCD3] bg-[#F6F5F0] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2DFD7] bg-white px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">已儲存日報紀錄</h3>
            <p className="text-xs text-slate-500">資料儲存在本機瀏覽器，可隨時載入再改</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D8D4CA] bg-white p-8 text-center text-xs text-slate-500">
              暫時未有已儲存嘅日報紀錄 — 完成今日填表後可按「儲存今日並更新累計底數」保留記錄
            </div>
          ) : (
            records.map((rec) => (
              <div key={rec.savedAt} className="rounded-2xl border border-[#E2DFD7] bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{formatDisplayDate(rec.date)}</span>
                  <span className="tabular-nums rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    總產量 {rec.summary.totalM.toFixed(1)} m
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-medium text-slate-600 tabular-nums">
                  <span>H-Pile {rec.summary.drivenM.toFixed(1)}m</span>
                  <span>·</span>
                  <span>Prebore {rec.summary.preboreM.toFixed(1)}m</span>
                  <span>·</span>
                  <span>Pipe Pile {rec.summary.pipeM.toFixed(1)}m</span>
                </div>
                <pre className="mt-2 max-h-24 overflow-hidden whitespace-pre-wrap rounded-xl bg-[#FAF9F5] p-2.5 font-sans text-[11px] leading-snug text-slate-600">
                  {rec.preview}
                </pre>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onDelete(rec.savedAt)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash className="h-3.5 w-3.5" />
                    刪除
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCopyText(rec.preview)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      複製
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onLoad(rec);
                        onClose();
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      載入編輯
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
