import React, { useState } from 'react';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { ChevronDown } from 'pulsoicon-react/icons/chevron-down';
import { ChevronUp } from 'pulsoicon-react/icons/chevron-up';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { formatFileSizeMb, type SiteDocsManifest } from '../utils/docsManifest';
import { resolveDocAssetUrl } from '../utils/gasApi';
import { hasCjk, type PortalLang } from '../utils/portalLang';

interface DocsLibraryPanelProps {
  lang?: PortalLang;
  manifest: SiteDocsManifest | null;
  loading: boolean;
  onRefresh: () => void;
}

export const DocsLibraryPanel: React.FC<DocsLibraryPanelProps> = ({
  lang = 'zh',
  manifest,
  loading,
  onRefresh,
}) => {
  const isEn = lang === 'en';
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-[#0D253D]">
              {isEn ? 'Latest Official Drawings & Schedule PDFs' : '最新正式圖紙及 Schedule PDF 庫'}
            </h2>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
              {isEn ? 'Synced Private & Public' : '私人版與公開版同步'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {isEn
              ? `Includes officially issued Piling Schedules and submitted Pre-boring Schedules with Issue, Rev, and Date${manifest?.generatedAtHkt ? ` · Updated ${manifest.generatedAtHkt}` : ''}`
              : `只收錄已正式發出之 Piling Schedule 及已正式提交之 Pre-boring Schedule，每份均標明 Issue、Rev 與日期${manifest?.generatedAtHkt ? ` · 更新於 ${manifest.generatedAtHkt}` : ''}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D2D9D4] bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isEn ? 'Reload List' : '重新載入清單'}
        </button>
      </div>

      {!manifest ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm font-semibold text-slate-500">
          {loading
            ? isEn
              ? 'Loading latest drawings list...'
              : '正在載入最新圖紙清單...'
            : isEn
              ? 'Unable to load drawings list — click Reload List above'
              : '暫未能讀取圖紙清單，請稍後按右上角重新載入'}
        </div>
      ) : (
        <>
          {/* Section 0: Piling Layout Plan */}
          {manifest.layoutPlans && manifest.layoutPlans.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-base font-extrabold text-[#0D253D]">
                  {isEn ? 'Piling Layout Plans' : 'Piling Layout Plan 樁位平面圖'}
                </h3>
                <span className="text-xs font-bold text-slate-500">
                  {isEn ? `${manifest.layoutPlans.length} zones · Latest Construction Issue` : `共 ${manifest.layoutPlans.length} 區 · 最新正式施工版`}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {manifest.layoutPlans.map((doc) => {
                  const mainUrl = resolveDocAssetUrl(doc.url);
                  return (
                    <article
                      key={doc.id}
                      className="flex flex-col justify-between rounded-2xl border border-[#9BC0F0] bg-white p-4 shadow-2xs lg:p-5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0055D5] text-white">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-[#0D253D] px-2 py-0.5 text-xs font-extrabold text-white">
                              {doc.zone}
                            </span>
                            <span className="rounded-md border border-[#9BC0F0] bg-sky-50 px-2 py-0.5 text-xs font-extrabold text-sky-900">
                              {doc.issueNo}
                            </span>
                            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                              {doc.rev}
                            </span>
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {doc.skRange}
                            </span>
                          </div>
                          <h4 className="mt-2 text-base font-extrabold text-[#0D253D]">{doc.title}</h4>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5" />
                              {isEn ? `Issue Date ${doc.date}` : `發行日期 ${doc.date}`}
                            </span>
                            <span>{isEn ? `${doc.pages} pages` : `${doc.pages} 頁`}</span>
                            <span>{formatFileSizeMb(doc.sizeBytes)}</span>
                            <span className="font-mono text-[11px]">{doc.drawingNo}</span>
                          </div>
                          {doc.note && (!isEn || !hasCjk(doc.note)) && (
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
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0055D5] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-sky-800 sm:flex-none"
                          >
                            {doc.pages > 1
                              ? isEn
                                ? `Open ${doc.pages}-Page Merged Layout PDF`
                                : `開啟 ${doc.pages} 頁合併平面圖 PDF`
                              : isEn
                                ? 'Open Layout PDF'
                                : '開啟平面圖 PDF'}
                          </a>
                          <a
                            href={mainUrl}
                            download
                            className="inline-flex items-center justify-center rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] px-3.5 py-2.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                          >
                            {isEn ? 'Download' : '下載'}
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
                                className="inline-flex items-center rounded-lg border border-[#9BC0F0] bg-sky-50 px-3 py-1.5 text-[11px] font-extrabold text-sky-900 transition hover:bg-sky-100"
                              >
                                {isEn ? `Open Sht ${sht.sheetNo} · ${sht.sk}` : `開啟 Sht ${sht.sheetNo} · ${sht.sk}`}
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
              <h3 className="text-base font-extrabold text-[#0D253D]">
                {isEn ? 'Piling Schedule Drawings' : 'Piling Schedule 施工圖紙'}
              </h3>
              <span className="text-xs font-bold text-slate-500">
                {isEn
                  ? `${manifest.pilingSchedules.length} zones · Merged PDF & individual sheets`
                  : `共 ${manifest.pilingSchedules.length} 區 · 含 8 頁合併版及單張原圖`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {manifest.pilingSchedules.map((doc) => {
                const isOpen = Boolean(expandedIds[doc.id]);
                const mergedUrl = resolveDocAssetUrl(doc.url);
                return (
                  <article
                    key={doc.id}
                    className="rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs lg:p-5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0D253D] text-amber-300">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[#0D253D] px-2 py-0.5 text-xs font-extrabold text-white">
                            {doc.zone}
                          </span>
                          <span className="rounded-md border border-[#9BC0F0] bg-sky-50 px-2 py-0.5 text-xs font-extrabold text-sky-900">
                            {doc.issueNo}
                          </span>
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                            {doc.rev}
                          </span>
                        </div>
                        <h4 className="mt-2 text-base font-extrabold text-[#0D253D]">{doc.title}</h4>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {isEn ? `Issue Date ${doc.date}` : `發行日期 ${doc.date}`}
                          </span>
                          <span>{isEn ? `${doc.pages} pages` : `${doc.pages} 頁`}</span>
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
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0D253D] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-slate-800 sm:flex-none"
                      >
                        {isEn ? `Open ${doc.pages}-Page Merged PDF` : `開啟 ${doc.pages} 頁合併完整版 PDF`}
                      </a>
                      <a
                        href={mergedUrl}
                        download
                        className="inline-flex items-center justify-center rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] px-3.5 py-2.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                      >
                        {isEn ? 'Download Merged' : '下載合併版'}
                      </a>
                    </div>

                    <div className="mt-3 border-t border-[#E4EBE6] pt-3">
                      <button
                        type="button"
                        onClick={() => toggleExpand(doc.id)}
                        className="flex w-full items-center justify-between rounded-lg bg-[#F9FBF9] px-3 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 cursor-pointer"
                      >
                        <span>
                          {isEn
                            ? `Expand Sht 1 to ${doc.sheets.length} Individual Sheets & SK Revisions`
                            : `展開 Sht 1 至 ${doc.sheets.length} 單張原圖與 SK 版本`}
                        </span>
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>

                      {isOpen && (
                        <div className="mt-2 overflow-x-auto rounded-xl border border-[#E4EBE6]">
                          <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                            <thead className="bg-[#F4F2EC] text-[11px] font-extrabold text-slate-600">
                              <tr>
                                <th className="px-3 py-2">{isEn ? 'Sheet' : '張數'}</th>
                                <th className="px-3 py-2">{isEn ? 'Drawing No.' : '圖號'}</th>
                                <th className="px-3 py-2">{isEn ? 'Rev' : '版本'}</th>
                                <th className="px-3 py-2">{isEn ? 'Size' : '大小'}</th>
                                <th className="px-3 py-2 text-right">{isEn ? 'Action' : '操作'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E4EBE6] bg-white">
                              {doc.sheets.map((sht) => (
                                <tr key={sht.drawingNo} className="hover:bg-[#F9FBF9]">
                                  <td className="px-3 py-2 font-bold text-slate-700 tabular-nums">
                                    Sht {sht.sheetNo}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold text-[#0D253D]">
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
                                      className="inline-flex rounded-lg border border-[#9BC0F0] bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-900 hover:bg-sky-100"
                                    >
                                      {isEn ? 'Open Sheet' : '開啟單張'}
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
              <h3 className="text-base font-extrabold text-[#0D253D]">
                {isEn ? 'Proposed Pre-boring Schedules — Official Submission' : 'Proposed Pre-boring Schedule 正式提交版'}
              </h3>
              <span className="text-xs font-bold text-slate-500">
                {isEn
                  ? `${manifest.preboreSchedules.length} files · Podium merged into Block A & B · Drafts excluded`
                  : `共 ${manifest.preboreSchedules.length} 份 · Podium 已併入 Block A 與 Block B · 已排除未提交草稿`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {manifest.preboreSchedules.map((doc) => {
                const fileUrl = resolveDocAssetUrl(doc.url);
                return (
                  <article
                    key={doc.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#D2D9D4] bg-white p-4 shadow-2xs"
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
                          {isEn ? 'Official Submission' : '正式提交版'}
                        </span>
                      </div>
                      <h4 className="mt-2.5 text-base font-extrabold text-[#0D253D]">{doc.title}</h4>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {isEn ? `Submitted ${doc.date}` : `提交日期 ${doc.date}`}
                        </span>
                        <span>{isEn ? `${doc.pages} pages` : `${doc.pages} 頁`}</span>
                        <span>{formatFileSizeMb(doc.sizeBytes)}</span>
                      </div>
                      {doc.note && (!isEn || !hasCjk(doc.note)) && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-600">{doc.note}</p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-[#E4EBE6] pt-3">
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
                      >
                        {isEn ? 'Open PDF' : '開啟 PDF'}
                      </a>
                      <a
                        href={fileUrl}
                        download
                        className="inline-flex items-center justify-center rounded-xl border border-[#D2D9D4] bg-[#F9FBF9] px-3 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100"
                      >
                        {isEn ? 'Download' : '下載'}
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
