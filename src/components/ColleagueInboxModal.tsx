import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import { X } from 'pulsoicon-react/icons/x';
import type { DailyReportState } from '../types';
import type { ColleagueSubmissionDetail, ColleagueSubmissionIndexItem } from '../utils/colleagueMerge';
import { formatDisplayDate } from '../utils/formatter';
import { apiFetch } from '../utils/gasApi';

interface ColleagueInboxModalProps {
  open: boolean;
  onClose: () => void;
  currentDraft: DailyReportState;
  submissions: ColleagueSubmissionIndexItem[];
  loading: boolean;
  onRefresh: () => void;
  onMergeDraft: (sub: ColleagueSubmissionDetail) => void;
  onReplaceDraft: (sub: ColleagueSubmissionDetail) => void;
  onDismiss: (id: string) => void;
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  pending: { label: '待審核', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  adopted: { label: '已採納', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  dismissed: { label: '已略過', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
};

function countDraftStats(d: DailyReportState | undefined) {
  if (!d) return { driven: 0, prebore: 0, pipe: 0, predrill: 0, so: 0, sn: 0, qc: 0, cuts: 0, topLevel: 0 };
  return {
    driven: Array.isArray(d.drivenRows) ? d.drivenRows.length : 0,
    prebore: Array.isArray(d.preboreRows) ? d.preboreRows.length : 0,
    pipe: Array.isArray(d.pipeRows) ? d.pipeRows.length : 0,
    predrill: Array.isArray(d.predrillRows) ? d.predrillRows.length : 0,
    so: Array.isArray(d.settingOutRows) ? d.settingOutRows.length : 0,
    sn: Array.isArray(d.splicingNdtRows) ? d.splicingNdtRows.length : 0,
    qc:
      (Array.isArray(d.bitumenBevelRows) ? d.bitumenBevelRows.length : 0) +
      (Array.isArray(d.pileShoeRows) ? d.pileShoeRows.length : 0),
    cuts: Array.isArray(d.cutHPileRows) ? d.cutHPileRows.length : 0,
    topLevel: Array.isArray(d.pileTopLevelRows) ? d.pileTopLevelRows.length : 0,
  };
}

export const ColleagueInboxModal: React.FC<ColleagueInboxModalProps> = ({
  open,
  onClose,
  currentDraft,
  submissions,
  loading,
  onRefresh,
  onMergeDraft,
  onReplaceDraft,
  onDismiss,
}) => {
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<ColleagueSubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailErr, setDetailErr] = useState('');

  useEffect(() => {
    if (!open) return;
    if (!selectedId && submissions.length > 0) {
      const firstPending = submissions.find((s) => s.status === 'pending') || submissions[0];
      setSelectedId(firstPending.id);
    }
  }, [open, selectedId, submissions]);

  useEffect(() => {
    if (!open || !selectedId) return;
    let active = true;
    setDetailLoading(true);
    setDetailErr('');
    apiFetch(`/api/colleague-submissions?id=${encodeURIComponent(selectedId)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.ok && json.submission) {
          setDetail(json.submission as ColleagueSubmissionDetail);
        } else {
          setDetail(null);
          setDetailErr(json?.error || '無法讀取投稿詳情');
        }
      })
      .catch((err) => {
        if (!active) return;
        setDetail(null);
        setDetailErr(err instanceof Error ? err.message : '無法讀取投稿詳情');
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedId]);

  if (!open) return null;

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;
  const localStats = countDraftStats(currentDraft);
  const subStats = countDraftStats(detail?.draft);
  const compareRows = [
    { label: '工字樁打樁行數', sub: subStats.driven, cur: localStats.driven },
    { label: 'Pre-bore 行數', sub: subStats.prebore, cur: localStats.prebore },
    { label: 'Pipe Pile 行數', sub: subStats.pipe, cur: localStats.pipe },
    { label: '探土行數', sub: subStats.predrill, cur: localStats.predrill },
    { label: 'Setting Out 放線', sub: subStats.so, cur: localStats.so },
    { label: '駁樁與驗焊', sub: subStats.sn, cur: localStats.sn },
    { label: '黑油斜口與樁咀', sub: subStats.qc, cur: localStats.qc },
    { label: '斬工字筆數', sub: subStats.cuts, cur: localStats.cuts },
    { label: 'Pile Top Level 筆數', sub: subStats.topLevel, cur: localStats.topLevel },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#D2D9D4] bg-[#F9FBF9] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#D2D9D4] bg-white px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-teal-600/15 text-teal-800">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                同事日報投稿審核箱 · 待審核 {pendingCount} 筆
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                隔離區 colleague-daily · 未經你按掣採納前，絕不會改動你的正式日報或雲端主庫。
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              重新整理
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <div className="text-xs font-extrabold text-slate-700">投稿紀錄清單</div>
            {submissions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D2D9D4] bg-white p-6 text-center text-xs text-slate-500">
                目前未有同事提交日報草稿。
              </div>
            ) : (
              <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                {submissions.map((item) => {
                  const st = STATUS_STYLE[item.status] || STATUS_STYLE.pending;
                  const active = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full rounded-2xl border p-3 text-left transition cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-white shadow-sm ring-2 ring-slate-900/10'
                          : 'border-[#D2D9D4] bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                          {st.label}
                        </span>
                        <span className="text-xs font-extrabold text-slate-900">{item.author}</span>
                      </div>
                      <div className="mt-1.5 text-xs font-bold text-slate-800">
                        {item.date ? formatDisplayDate(item.date) : '未指定日期'} · 合計{' '}
                        {Number(item.summary?.totalM || 0).toFixed(1)}m
                      </div>
                      {item.note ? (
                        <div className="mt-0.5 truncate text-[11px] text-amber-800">備註：{item.note}</div>
                      ) : null}
                      <div className="mt-1 text-[10px] text-slate-500 tabular-nums">
                        {item.submittedAtHkt} HKT
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-8">
            <div className="text-xs font-extrabold text-slate-700">內容預覽與你的草稿對比</div>
            <div className="mt-2 rounded-2xl border border-[#D2D9D4] bg-white p-4">
              {detailLoading ? (
                <div className="py-12 text-center text-xs font-semibold text-slate-500">正在載入投稿詳情…</div>
              ) : detailErr ? (
                <div className="py-8 text-center text-xs font-bold text-rose-700">{detailErr}</div>
              ) : !detail ? (
                <div className="py-12 text-center text-xs text-slate-500">請從左側點選一筆同事投稿檢視內容。</div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {detail.author} · {detail.date ? formatDisplayDate(detail.date) : '未指定日期'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        提交時間 {detail.submittedAtHkt} HKT
                        {detail.note ? ` · 備註：${detail.note}` : ''}
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        (STATUS_STYLE[detail.status] || STATUS_STYLE.pending).cls
                      }`}
                    >
                      {(STATUS_STYLE[detail.status] || STATUS_STYLE.pending).label}
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-[#D2D9D4]">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-left font-bold">項目</th>
                          <th className="px-3 py-2 text-right font-bold text-teal-800">同事投稿</th>
                          <th className="px-3 py-2 text-right font-bold text-slate-700">你現有草稿</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {compareRows.map((r) => (
                          <tr key={r.label} className={r.sub !== r.cur ? 'bg-teal-50/40' : ''}>
                            <td className="px-3 py-1.5 font-medium text-slate-700">{r.label}</td>
                            <td className="px-3 py-1.5 text-right font-bold tabular-nums text-teal-900">{r.sub}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{r.cur}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <div className="mb-1 text-xs font-bold text-slate-600">WhatsApp 報表全文預覽</div>
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] p-3 font-sans text-xs leading-relaxed text-slate-700">
                      {detail.preview || '無預覽內容'}
                    </pre>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    {detail.status !== 'dismissed' && (
                      <button
                        type="button"
                        onClick={() => onDismiss(detail.id)}
                        className="rounded-xl border border-[#D2D9D4] bg-white px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        略過
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReplaceDraft(detail)}
                      className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      整份取代載入編輯
                    </button>
                    <button
                      type="button"
                      onClick={() => onMergeDraft(detail)}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      合併進今日草稿
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
