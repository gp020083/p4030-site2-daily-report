import React, { useEffect, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Send } from 'pulsoicon-react/icons/send';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import { X } from 'pulsoicon-react/icons/x';
import type { DailyReportState } from '../types';
import type { ColleagueSubmissionSummary } from '../utils/colleagueMerge';
import { formatDisplayDate } from '../utils/formatter';
import { apiFetch } from '../utils/gasApi';

const AUTHOR_KEY = 'p4030_s2_colleague_author_v1';

interface ColleagueSubmitModalProps {
  open: boolean;
  onClose: () => void;
  draft: DailyReportState;
  previewText: string;
  summary: ColleagueSubmissionSummary;
  onSubmitted?: (info: { author: string; submittedAtHkt: string }) => void;
}

export const ColleagueSubmitModal: React.FC<ColleagueSubmitModalProps> = ({
  open,
  onClose,
  draft,
  previewText,
  summary,
  onSubmitted,
}) => {
  const [author, setAuthor] = useState<string>(() => {
    try {
      return localStorage.getItem(AUTHOR_KEY) || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [doneInfo, setDoneInfo] = useState<{ author: string; submittedAtHkt: string } | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg('');
      setDoneInfo(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async () => {
    const cleanAuthor = author.trim();
    if (!cleanAuthor) {
      setErrorMsg('請先輸入你的名稱方便 Ben 核對');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      localStorage.setItem(AUTHOR_KEY, cleanAuthor);
    } catch {
      // ignore storage quota errors
    }
    try {
      const res = await apiFetch('/api/colleague-submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: cleanAuthor,
          note: note.trim(),
          draft,
          preview: previewText,
          summary,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        submission?: { author?: string; submittedAtHkt?: string };
      } | null;
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error || '提交失敗，請檢查網絡後重試');
        return;
      }
      const info = {
        author: json.submission?.author || cleanAuthor,
        submittedAtHkt: json.submission?.submittedAtHkt || '',
      };
      setDoneInfo(info);
      setNote('');
      onSubmitted?.(info);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交失敗，請檢查網絡後重試');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-teal-200 bg-[#FAF9F5] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-teal-200 bg-teal-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-teal-600/15 text-teal-800">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">提交日報至 Ben 審核箱</h2>
              <p className="mt-0.5 text-xs text-teal-900">
                同事草稿投稿 · 唔會改動正式資料庫，需經 Ben 覆核確認後先會寫入主庫。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-teal-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {doneInfo ? (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
              <div className="flex items-center gap-2 font-extrabold text-emerald-800">
                <Check className="h-5 w-5" />
                <span>已成功提交至 Ben 審核箱</span>
              </div>
              <p className="mt-1.5 text-xs text-emerald-900 tabular-nums">
                填報人 {doneInfo.author} · 提交時間 {doneInfo.submittedAtHkt} HKT · 正式主庫未被改動
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">填報人署名 · 必填</span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={40}
                placeholder="例如 阿明 或 Kelvin"
                className="mt-1 w-full rounded-xl border border-[#D8D4CA] bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-slate-700">給 Ben 的備註 · 選填</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="例如 BP84 深度待水牌確認"
                className="mt-1 w-full rounded-xl border border-[#D8D4CA] bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[#E2DFD7] bg-white p-3.5 text-xs sm:grid-cols-4">
            <div>
              <div className="text-slate-500">日報日期</div>
              <div className="mt-0.5 font-extrabold text-slate-900">{formatDisplayDate(draft.date)}</div>
            </div>
            <div>
              <div className="text-slate-500">工字樁</div>
              <div className="mt-0.5 font-extrabold text-slate-900 tabular-nums">
                {summary.drivenM.toFixed(1)}m · {summary.drivenRows} 列
              </div>
            </div>
            <div>
              <div className="text-slate-500">預鑽 Pre-bore</div>
              <div className="mt-0.5 font-extrabold text-slate-900 tabular-nums">
                {summary.preboreM.toFixed(1)}m · {summary.preboreRows} 列
              </div>
            </div>
            <div>
              <div className="text-slate-500">管樁 Pipe Pile</div>
              <div className="mt-0.5 font-extrabold text-slate-900 tabular-nums">
                {summary.pipeM.toFixed(1)}m · {summary.pipeRows} 列
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-bold text-slate-700">即將提交的 WhatsApp 報表預覽</div>
            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-[#E2DFD7] bg-white p-3 font-sans text-xs leading-relaxed text-slate-700">
              {previewText}
            </pre>
          </div>

          {errorMsg ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              {errorMsg}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[#E2DFD7] bg-white px-5 py-3.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D8D4CA] bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {doneInfo ? '完成並返回' : '取消'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? '正在提交中…' : '確認提交至 Ben 審核箱'}
          </button>
        </div>
      </div>
    </div>
  );
};
