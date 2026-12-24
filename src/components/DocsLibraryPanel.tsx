import React, { useState } from 'react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { formatFileSizeMb, type SiteDocsManifest } from '../utils/docsManifest';
import { resolveDocAssetUrl } from '../utils/gasApi';

interface DocsLibraryPanelProps {
  manifest: SiteDocsManifest | null;
  loading: boolean;
  onRefresh: () => void;
}

export const DocsLibraryPanel: React.FC<DocsLibraryPanelProps> = ({
  manifest,
  loading,
  onRefresh,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-slate-900">最新正式圖紙及 Schedule PDF 庫</h2>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
              私人版與公開版同步
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            只收錄已正式發出之 Piling Schedule 及已正式提交之 Pre-boring Schedule，每份均標明 Issue、Rev 與日期
            {manifest?.generatedAtHkt ? ` · 更新於 ${manifest.generatedAtHkt}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D8D4CA] bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          重新載入清單
        </button>
      </div>

      {!manifest ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm font-semibold text-slate-500">
          {loading ? '正在載入最新圖紙清單...' : '暫未能讀取圖紙清單，請稍後按右上角重新載入'}
        </div>
      ) : (
        <>
          {/* Section 0: Piling Layout Plan */}
          {manifest.layoutPlans && manifest.layoutPlans.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-base font-extrabold text-slate-900">Piling Layout Plan 樁位平面圖</h3>
                <span className="text-xs font-bold text-slate-500">
                  共 {manifest.layoutPlans.length} 區 · 最新正式施工版
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {manifest.layoutPlans.map((doc) => {
                  const mainUrl = resolveDocAssetUrl(doc.url);
                  return (
                    <article
                      key={doc.id}
                      className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-4 shadow-2xs lg:p-5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-700 text-white">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-sky-900 px-2 py-0.5 text-xs font-extrabold text-white">
                              {doc.zone}
                            </span>
                            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-extrabold text-sky-900">
                              {doc.issueNo}
                            </span>
                            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                              {doc.rev}
                            </span>
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {doc.skRange}
                            </span>
                          </div>
                          <h4 className="mt-2 text-base font-extrabold text-slate-900">{doc.title}</h4>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5" />
                              發行日期 {doc.date}
                            </span>
                            <span>{doc.pages} 頁</span>
                            <span>{formatFileSizeMb(doc.sizeBytes)}</span>
                            <span className="font-mono text-[11px]">{doc.drawingNo}</span>
                          </div>
                          {doc.note && (
                            <p className="mt-2 text-xs leading-relaxed text-slate-600">{doc.note}</p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 space-y-2 border-t border-sky-100 pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={mainUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-sky-800 sm:flex-none"
                          >
                            {doc.pages > 1 ? `開啟 ${doc.pages} 頁合併平面圖 PDF` : '開啟平面圖 PDF'}
                          </a>
                          <a
                            href={mainUrl}
                            download
                            className="inline-flex items-center justify-center rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-3.5 py-2.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                          >
                            下載
                          </a>
                        </div>

                        {doc.sheets.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {doc.sheets.map((sht) => (
                              <a
                                key={sht.drawingNo}
                                href={resolveDocAssetUrl(sht.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-extrabold text-sky-900 transition hover:bg-sky-100"
                              >
                                開啟 Sht {sht.sheetNo} · {sht.sk}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 1: Piling Schedule */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-base font-extrabold text-slate-900">Piling Schedule 施工圖紙</h3>
              <span className="text-xs font-bold text-slate-500">
                共 {manifest.pilingSchedules.length} 區 · 含 8 頁合併版及單張原圖
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {manifest.pilingSchedules.map((doc) => {
                const isOpen = Boolean(expandedIds[doc.id]);
                const mergedUrl = resolveDocAssetUrl(doc.url);
                return (
                  <article
                    key={doc.id}
                    className="rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs lg:p-5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-amber-300">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-white">
                            {doc.zone}
                          </span>
                          <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-extrabold text-sky-900">
                            {doc.issueNo}
                          </span>
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                            {doc.rev}
                          </span>
                        </div>
                        <h4 className="mt-2 text-base font-extrabold text-slate-900">{doc.title}</h4>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            發行日期 {doc.date}
                          </span>
                          <span>{doc.pages} 頁</span>
                          <span>{formatFileSizeMb(doc.sizeBytes)}</span>
                          <span>{doc.skRange}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <a
                        href={mergedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-slate-800 sm:flex-none"
                      >
                        開啟 {doc.pages} 頁合併完整版 PDF
                      </a>
                      <a
                        href={mergedUrl}
                        download
                        className="inline-flex items-center justify-center rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-3.5 py-2.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                      >
                        下載合併版
                      </a>
                    </div>

                    <div className="mt-3 border-t border-[#ECE8DF] pt-3">
                      <button
                        type="button"
                        onClick={() => toggleExpand(doc.id)}
                        className="flex w-full items-center justify-between rounded-lg bg-[#FAF9F5] px-3 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 cursor-pointer"
                      >
                        <span>展開 Sht 1 至 {doc.sheets.length} 單張原圖與 SK 版本</span>
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>

                      {isOpen && (
                        <div className="mt-2 overflow-x-auto rounded-xl border border-[#ECE8DF]">
                          <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                            <thead className="bg-[#F4F2EC] text-[11px] font-extrabold text-slate-600">
                              <tr>
                                <th className="px-3 py-2">張數</th>
                                <th className="px-3 py-2">圖號</th>
                                <th className="px-3 py-2">版本</th>
                                <th className="px-3 py-2">大小</th>
                                <th className="px-3 py-2 text-right">操作</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#ECE8DF] bg-white">
                              {doc.sheets.map((sht) => (
                                <tr key={sht.drawingNo} className="hover:bg-[#FAF9F5]">
                                  <td className="px-3 py-2 font-bold text-slate-700 tabular-nums">
                                    Sht {sht.sheetNo}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold text-slate-900">
                                    {sht.drawingNo}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-sky-900">{sht.rev}</td>
                                  <td className="px-3 py-2 text-slate-500 tabular-nums">
                                    {formatFileSizeMb(sht.sizeBytes)}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <a
                                      href={resolveDocAssetUrl(sht.url)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-900 hover:bg-sky-100"
                                    >
                                      開啟單張
                                    </a>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Section 2: Pre-boring Schedule */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-base font-extrabold text-slate-900">Proposed Pre-boring Schedule 正式提交版</h3>
              <span className="text-xs font-bold text-slate-500">
                共 {manifest.preboreSchedules.length} 份 · Podium 已併入 Block A 與 Block B · 已排除未提交草稿
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {manifest.preboreSchedules.map((doc) => {
                const fileUrl = resolveDocAssetUrl(doc.url);
                return (
                  <article
                    key={doc.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-950">
                          {doc.zone}
                        </span>
                        <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-extrabold text-violet-900">
                          {doc.rev}
                        </span>
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                          正式提交版
                        </span>
                      </div>
                      <h4 className="mt-2.5 text-base font-extrabold text-slate-900">{doc.title}</h4>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          提交日期 {doc.date}
                        </span>
                        <span>{doc.pages} 頁</span>
                        <span>{formatFileSizeMb(doc.sizeBytes)}</span>
                      </div>
                      {doc.note && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-600">{doc.note}</p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-[#ECE8DF] pt-3">
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
                      >
                        開啟 PDF
                      </a>
                      <a
                        href={fileUrl}
                        download
                        className="inline-flex items-center justify-center rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-3 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                      >
                        下載
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
