import React from 'react';
import { Cloud } from 'pulsoicon-react/icons/cloud';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { X } from 'pulsoicon-react/icons/x';
import type { DailyReportState, HistoryRecord } from '../types';
import { formatDisplayDate } from '../utils/formatter';

export interface CloudConflictBackupItem {
  id: string;
  backedUpAt: string;
  reason: string;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  draft: DailyReportState;
  history: HistoryRecord[];
}

export interface CloudConflictState {
  backupId: string;
  localDraft: DailyReportState;
  localHistory: HistoryRecord[];
  localUpdatedAt: number;
  remote: {
    draft: DailyReportState;
    history?: HistoryRecord[];
    updatedAt: number;
    deviceId?: string;
    savedAt?: string;
  };
}

interface CloudConflictModalProps {
  conflict: CloudConflictState | null;
  onUseRemote: () => void;
  onKeepLocal: () => void;
  onClose: () => void;
}

function fmtHkDateTime(ts: number, fallbackIso?: string): string {
  const num = Number.isFinite(ts) && ts > 0 ? ts : fallbackIso ? Date.parse(fallbackIso) : 0;
  if (!Number.isFinite(num) || num <= 0) return '未知時間';
  try {
    return new Date(num).toLocaleString('zh-HK', {
      timeZone: 'Asia/Hong_Kong',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(num).toISOString().slice(0, 19).replace('T', ' ');
  }
}

function summarizeDraft(draft: DailyReportState, historyCount: number) {
  const driven = Array.isArray(draft.drivenRows) ? draft.drivenRows.length : 0;
  const prebore = Array.isArray(draft.preboreRows) ? draft.preboreRows.length : 0;
  const pipe = Array.isArray(draft.pipeRows) ? draft.pipeRows.length : 0;
  const predrill = Array.isArray(draft.predrillRows) ? draft.predrillRows.length : 0;
  const settingOut = Array.isArray(draft.settingOutRows) ? draft.settingOutRows.length : 0;
  const splicing = Array.isArray(draft.splicingNdtRows) ? draft.splicingNdtRows.length : 0;
  const qc =
    (Array.isArray(draft.bitumenBevelRows) ? draft.bitumenBevelRows.length : 0) +
    (Array.isArray(draft.pileShoeRows) ? draft.pileShoeRows.length : 0);
  const cuts = Array.isArray(draft.cutHPileRows) ? draft.cutHPileRows.length : 0;
  return {
    dateLabel: draft.date ? formatDisplayDate(draft.date) : '未指定日期',
    driven,
    prebore,
    pipe,
    predrill,
    settingOut,
    splicing,
    qc,
    cuts,
    historyCount,
  };
}

export const CloudConflictModal: React.FC<CloudConflictModalProps> = ({
  conflict,
  onUseRemote,
  onKeepLocal,
  onClose,
}) => {
  if (!conflict) return null;

  const localStats = summarizeDraft(conflict.localDraft, conflict.localHistory.length);
  const remoteHistoryCount = Array.isArray(conflict.remote.history) ? conflict.remote.history.length : 0;
  const remoteStats = summarizeDraft(conflict.remote.draft, remoteHistoryCount);

  const metrics: Array<{ label: string; local: number; remote: number }> = [
    { label: '工字樁打樁行數', local: localStats.driven, remote: remoteStats.driven },
    { label: 'Pre-bore 行數', local: localStats.prebore, remote: remoteStats.prebore },
    { label: 'Pipe Pile 行數', local: localStats.pipe, remote: remoteStats.pipe },
    { label: '探土行數', local: localStats.predrill, remote: remoteStats.predrill },
    { label: 'Setting Out 放線', local: localStats.settingOut, remote: remoteStats.settingOut },
    { label: '駁樁與驗焊', local: localStats.splicing, remote: remoteStats.splicing },
    { label: '黑油斜口與樁咀', local: localStats.qc, remote: remoteStats.qc },
    { label: '斬工字筆數', local: localStats.cuts, remote: remoteStats.cuts },
    { label: '歷史日報總數', local: localStats.historyCount, remote: remoteStats.historyCount },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-200 bg-[#FAF9F5] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700">
              <TriangleAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">偵測到跨裝置雲端版本衝突</h2>
              <p className="mt-0.5 text-xs text-amber-900">
                另一部裝置已先更新雲端日報；你的本機草稿已自動存為衝突備份，可隨時於歷史抽屜還原。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="暫時關閉"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-amber-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-amber-300 bg-white p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-amber-700">本機剛修改版本</div>
              <div className="mt-1 text-sm font-extrabold text-slate-900">{localStats.dateLabel}</div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                更新時間：{fmtHkDateTime(conflict.localUpdatedAt)} HKT
              </div>
            </div>
            <div className="rounded-2xl border border-sky-300 bg-white p-3.5">
              <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-sky-700">
                <Cloud className="h-3.5 w-3.5" />
                <span>雲端較新版本</span>
              </div>
              <div className="mt-1 text-sm font-extrabold text-slate-900">{remoteStats.dateLabel}</div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                更新時間：{fmtHkDateTime(conflict.remote.updatedAt, conflict.remote.savedAt)} HKT
              </div>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white">
            <table className="w-full text-xs">
              <thead className="border-b border-[#E2DFD7] bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2 text-left font-bold">項目</th>
                  <th className="px-3.5 py-2 text-right font-bold text-amber-800">本機</th>
                  <th className="px-3.5 py-2 text-right font-bold text-sky-800">雲端</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.map((m) => {
                  const diff = m.local !== m.remote;
                  return (
                    <tr key={m.label} className={diff ? 'bg-amber-50/40' : ''}>
                      <td className="px-3.5 py-2 font-medium text-slate-700">{m.label}</td>
                      <td className={`px-3.5 py-2 text-right tabular-nums ${diff ? 'font-extrabold text-amber-900' : 'text-slate-600'}`}>
                        {m.local}
                      </td>
                      <td className={`px-3.5 py-2 text-right tabular-nums ${diff ? 'font-extrabold text-sky-900' : 'text-slate-600'}`}>
                        {m.remote}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[#E2DFD7] bg-white px-5 py-3.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onKeepLocal}
            className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-950 transition hover:bg-amber-100 cursor-pointer"
          >
            保留本機並覆寫雲端
          </button>
          <button
            type="button"
            onClick={onUseRemote}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-slate-800 cursor-pointer"
          >
            套用雲端最新版
          </button>
        </div>
      </div>
    </div>
  );
};
