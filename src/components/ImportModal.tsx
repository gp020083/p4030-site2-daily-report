import React, { useState } from 'react';
import { Upload } from 'pulsoicon-react/icons/upload';
import { X } from 'pulsoicon-react/icons/x';
import { SAMPLE_23_11_TEXT } from '../utils/parser';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (rawText: string) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ open, onClose, onImport }) => {
  const [text, setText] = useState('');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl rounded-2xl border border-[#DFDCD3] bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">貼上舊 WhatsApp 日報自動匯入</h3>
            <p className="text-xs text-slate-500">系統會自動識別日期、機組、樁號、起止深度並計數，空行無進尺機組亦會轉成狀態備註</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          placeholder="直接貼上你以前手打嘅 WhatsApp 日報內容..."
          className="mt-4 w-full rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] p-3 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setText(SAMPLE_23_11_TEXT)}
            className="rounded-xl border border-[#DDD9CF] bg-[#FAF9F5] px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            填入 23/11 範例文字
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DDD9CF] px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!text.trim()}
              onClick={() => {
                onImport(text);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              解析並填入表單
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
