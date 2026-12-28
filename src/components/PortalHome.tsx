import React from 'react';
import { ArrowRight } from 'pulsoicon-react/icons/arrow-right';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { ChevronRight } from 'pulsoicon-react/icons/chevron-right';
import { Cloud } from 'pulsoicon-react/icons/cloud';
import { Eye } from 'pulsoicon-react/icons/eye';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Layers } from 'pulsoicon-react/icons/layers';
import { Map } from 'pulsoicon-react/icons/map';
import { MessageCircle } from 'pulsoicon-react/icons/message-circle';
import { Mic } from 'pulsoicon-react/icons/mic';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import type { SiteDocsManifest } from '../utils/docsManifest';
import { getPileMapUrl, openPileMapFromGas } from '../utils/gasApi';
import type { PortalLang } from '../utils/portalLang';
import type { ScheduleSubTab } from './ScheduleHub';

export interface PortalStatsSummary {
  drivenFinalSetCum: number;
  drivenTotal: number;
  preboreCompletedCum: number;
  preboreTotal: number;
  pipeWorkedCum: number;
  pipeTotal: number;
  todayDrivenM: number;
  todayPreboreM: number;
  todayPipeM: number;
  todayTotalM: number;
  todayEntryCount: number;
  hasTodayDraft: boolean;
}

interface PortalHomeProps {
  lang?: PortalLang;
  isReadOnly: boolean;
  isColleagueMode?: boolean;
  currentDateLabel: string;
  historyCount: number;
  stockCount: number;
  cloudStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  cloudSyncedAt: string | null;
  stats: PortalStatsSummary;
  docsManifest: SiteDocsManifest | null;
  onRefresh: () => void;
  onOpenDaily: () => void;
  onOpenHistory: () => void;
  onOpenSchedule: (sub: ScheduleSubTab) => void;
  onOpenDocs: () => void;
  onOpenPreboreCalc?: () => void;
  onOpenBlowCount?: () => void;
}

function pct(done: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, (done / total) * 100));
}

export const PortalHome: React.FC<PortalHomeProps> = ({
  lang = 'zh',
  isReadOnly,
  isColleagueMode = false,
  currentDateLabel,
  historyCount,
  stockCount,
  cloudStatus,
  cloudSyncedAt,
  stats,
  docsManifest,
  onRefresh,
  onOpenDaily,
  onOpenHistory,
  onOpenSchedule,
  onOpenDocs,
  onOpenPreboreCalc,
  onOpenBlowCount,
}) => {
  const isEn = lang === 'en';
  const mapUrl = getPileMapUrl();
  const blkA = docsManifest?.pilingSchedules.find((d) => d.id === 'piling-block-a');
  const blkB = docsManifest?.pilingSchedules.find((d) => d.id === 'piling-block-b');
  const layoutA = docsManifest?.layoutPlans?.find((d) => d.id === 'layout-block-a');
  const layoutB = docsManifest?.layoutPlans?.find((d) => d.id === 'layout-block-b');
  const pbDocs = docsManifest?.preboreSchedules || [];
  const syncLabel = isColleagueMode
    ? isEn
      ? 'Draft Only · Safe Mode'
      : '同事投稿版 · 不寫主庫'
    : cloudStatus === 'syncing'
      ? isEn
        ? 'Syncing'
        : '同步中'
      : cloudStatus === 'synced'
        ? cloudSyncedAt
          ? `${isEn ? 'Synced' : '已同步'} ${new Date(cloudSyncedAt).toLocaleTimeString(isEn ? 'en-GB' : 'zh-HK', { hour: '2-digit', minute: '2-digit' })}`
          : isEn
            ? 'Cloud Synced'
            : '已雲端同步'
        : cloudStatus === 'offline'
          ? isEn
            ? 'Offline'
            : '離線模式'
          : isEn
            ? 'Connecting'
            : '連線中';

  const meters = [
    {
      label: isEn ? 'Driven H-Pile Final Set' : '工字樁 Final Set',
      done: stats.drivenFinalSetCum,
      total: stats.drivenTotal,
      barClass: 'bg-emerald-600',
      sub: `${isEn ? 'Today' : '今日'} ${stats.todayDrivenM.toFixed(1)} m`,
    },
    {
      label: isEn ? 'Pre-boring' : '預鑽 Pre-boring',
      done: stats.preboreCompletedCum,
      total: stats.preboreTotal,
      barClass: 'bg-amber-500',
      sub: `${isEn ? 'Today' : '今日'} ${stats.todayPreboreM.toFixed(1)} m`,
    },
    {
      label: isEn ? 'Pipe Pile' : '管樁 Pipe Pile',
      done: stats.pipeWorkedCum,
      total: stats.pipeTotal,
      barClass: 'bg-sky-600',
      sub: `${isEn ? 'Today' : '今日'} ${stats.todayPipeM.toFixed(1)} m`,
    },
  ];

  const scheduleShortcuts: Array<{ sub: ScheduleSubTab; label: string; meta: string }> = [
    {
      sub: 'prebore',
      label: isEn ? 'Pre-boring Schedule' : 'Pre-boring 預鑽表',
      meta: isEn ? 'Depth & rockhead' : '深度與岩面',
    },
    {
      sub: 'piling',
      label: 'Piling Schedule',
      meta: isEn ? '1,543 H-piles' : '1,543 支工字',
    },
    {
      sub: 'asbuilt',
      label: isEn ? 'As-Built Records' : 'As-Built 紀錄',
      meta: 'Top / Toe mPD',
    },
    {
      sub: 'stock',
      label: isEn ? 'H-Pile Stock' : '工字庫存總表',
      meta: isEn ? `${stockCount || 1113} pcs · A/B prefix` : `${stockCount || 1113} 支 · A/B 字頭`,
    },
    {
      sub: 'pipe',
      label: isEn ? 'Pipe Pile Master' : 'Pipe Pile 管樁總表',
      meta: isEn ? `${stats.pipeTotal || 383} pcs · Status & specs` : `${stats.pipeTotal || 383} 支 · 進度與規格`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Site 2 Live Operations Strip */}
      <section className="rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs lg:p-5">
        <div className="flex flex-col gap-3 border-b border-[#ECE8DF] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-extrabold tracking-wide text-amber-300">
                P4030 · Site 2
              </span>
              {isColleagueMode ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-900">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? 'Colleague Draft · Isolated' : '同事投稿版 · 不寫入正式主庫'}
                </span>
              ) : isReadOnly ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
                  <Eye className="h-3.5 w-3.5" />
                  {isEn ? 'View-Only' : '唯讀查閱版'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-900">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? 'Editable Sync' : '可編寫同步版'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                {currentDateLabel}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-900 lg:text-2xl">
              {isEn ? 'Cheung Muk Tau Site Engineering Data Center' : '樟木頭地盤工程資料中心'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 lg:text-sm">
              {isReadOnly
                ? isEn
                  ? 'Live access to daily progress reports, interactive pile map, schedules, and official issued PDFs'
                  : '即時查閱施工進度日報、互動樁位地圖、總表與最新正式圖紙 PDF'
                : isEn
                  ? 'Central hub for WhatsApp daily reports, interactive pile map, schedules, and official issued PDFs'
                  : '集中進入 WhatsApp 日報生成器、互動樁位地圖、總表查詢與最新正式圖紙 PDF'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD9CE] bg-[#F8F7F3] px-3 py-2 text-xs font-bold text-slate-700">
              <Cloud className={`h-3.5 w-3.5 text-sky-700 ${cloudStatus === 'syncing' ? 'animate-pulse' : ''}`} />
              <span>{syncLabel}</span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8D4CA] bg-white px-3 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${cloudStatus === 'syncing' ? 'animate-spin' : ''}`} />
              {isEn ? 'Refresh Data' : '刷新數據'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {meters.map((m) => {
            const p = pct(m.done, m.total);
            return (
              <div key={m.label} className="rounded-xl border border-[#E8E4DA] bg-[#FAF9F5] p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600">{m.label}</span>
                  <span className="tabular-nums text-[11px] font-bold text-slate-500">{p.toFixed(1)}%</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="tabular-nums text-lg font-extrabold text-slate-900">
                    {m.done}
                    <span className="text-xs font-semibold text-slate-400"> / {m.total}</span>
                  </span>
                  <span className="tabular-nums text-[11px] font-semibold text-slate-600">{m.sub}</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className={`h-full rounded-full transition-all ${m.barClass}`} style={{ width: `${p}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Asymmetric 4-Module Operations Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Card 1: Primary Hero Dark Card */}
        {isReadOnly ? (
          <a
            href={mapUrl}
            onClick={openPileMapFromGas}
            className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0F172A] p-5 text-white shadow-sm transition hover:border-sky-400/70 lg:col-span-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
                  <Map className="h-5 w-5" />
                </div>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-sky-200">
                  {isEn ? 'Full-Screen Interactive Plan' : '全螢幕互動平面圖'}
                </span>
              </div>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight lg:text-2xl">
                {isEn ? 'Interactive Pile Progress Map' : '互動樁位進度地圖'}
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-300">
                {isEn
                  ? 'Browse live status of 1,543 driven H-piles and 383 pipe piles, distance measurement with 135 control points and open-space free picks, latest 2026-12-22 aerial orthomosaic, and pile top / toe levels.'
                  : '實時瀏覽 1,543 支工字樁與 383 支 Pipe Pile 進度狀態、135 個測量控制點與空白位拉尺量距、最新 2026-12-22 航拍底圖與樁頂樁底標高。'}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-3.5 text-sm font-extrabold text-sky-300">
              <span>{isEn ? 'Open Interactive Map' : '進入互動地圖'}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </a>
        ) : (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0F172A] p-5 text-white shadow-sm lg:col-span-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-amber-200">
                  {stats.hasTodayDraft
                    ? isEn
                      ? `Draft ${stats.todayEntryCount} items active`
                      : `草稿 ${stats.todayEntryCount} 項進行中`
                    : isEn
                      ? 'Not entered today'
                      : '今日尚未填報'}
                </span>
              </div>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight lg:text-2xl">
                {isEn ? 'WhatsApp Daily Report Generator' : 'WhatsApp 日報生成器'}
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-300">
                {isColleagueMode
                  ? isEn
                    ? 'Draft daily progress, copy WhatsApp reports, and submit to Ben review inbox without touching the main database.'
                    : '唯讀帶入最新底數與上日深度，完整填表並複製 WhatsApp 報表；按提交審核後會傳去獨立隔離區，絕不污染正式資料庫。'
                  : isEn
                    ? 'Log daily pre-boring, driven H-pile sections, serial numbers, splicing NDT, bitumen bevel, pile shoes, and cut H-piles to generate WhatsApp reports and sync the map.'
                    : '輸入當日預鑽、打樁節數、Serial No.、駁樁驗焊、黑油斜口、樁咀與斬工字紀錄，自動生成 WhatsApp 報表並雲端同步地圖。'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold tabular-nums">
                <span className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200">
                  {isEn ? `Today Total ${stats.todayTotalM.toFixed(1)} m` : `今日合計 ${stats.todayTotalM.toFixed(1)} m`}
                </span>
                <span className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200">
                  {isEn ? `Saved History ${historyCount} days` : `已存歷史 ${historyCount} 日`}
                </span>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-3.5">
              <button
                type="button"
                onClick={onOpenDaily}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-slate-950 transition hover:bg-amber-300 cursor-pointer"
              >
                <span>
                  {isColleagueMode
                    ? isEn
                      ? 'Draft & Submit Report'
                      : '進入日報填寫與投稿'
                    : isEn
                      ? 'Open Daily Editor'
                      : '進入日報編輯'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/15 cursor-pointer"
              >
                {isEn ? 'View History' : '查閱歷史日報'}
              </button>
            </div>
          </div>
        )}

        {/* Card 2: Secondary Feature Card */}
        {isReadOnly ? (
          <button
            type="button"
            onClick={onOpenDaily}
            className="group flex flex-col justify-between rounded-2xl border border-[#DDD9CE] bg-white p-5 text-left shadow-2xs transition hover:border-emerald-500 cursor-pointer lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">
                  {stats.hasTodayDraft
                    ? isEn
                      ? 'Includes Active Draft'
                      : '含進行中草稿'
                    : isEn
                      ? 'Saved Records'
                      : '已儲存紀錄'}
                </span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900 lg:text-xl">
                {isEn ? 'Daily Progress Reports' : '每日進度日報查閱'}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {isEn
                  ? `View today's active site draft and all ${historyCount} saved daily reports with keyword search and one-tap copy.`
                  : `查閱今日進行中日報草稿與全部 ${historyCount} 日已儲存歷史進度，支援關鍵字搜尋及一鍵複製全文。`}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#ECE8DF] pt-3.5 text-sm font-extrabold text-emerald-800">
              <span>{isEn ? 'Open Daily List' : '開啟日報清單'}</span>
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        ) : (
          <a
            href={mapUrl}
            onClick={openPileMapFromGas}
            className="group flex flex-col justify-between rounded-2xl border border-[#DDD9CE] bg-white p-5 text-left shadow-2xs transition hover:border-sky-500 lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200">
                  <Map className="h-5 w-5" />
                </div>
                <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-900">
                  {isColleagueMode
                    ? isEn
                      ? 'View-Only · No Aerial'
                      : '唯讀 · 不含航拍底圖'
                    : isEn
                      ? 'Editable Sync'
                      : '可編輯同步版'}
                </span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900 lg:text-xl">
                {isEn ? 'Interactive Pile Progress Map' : '互動樁位進度地圖'}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {isColleagueMode
                  ? isEn
                    ? 'View live status of 1,543 H-piles and 383 pipe piles, distance measurement with 135 control points, without aerial imagery or database writes.'
                    : '唯讀檢視 1,543 支工字樁與 383 支 Pipe Pile 分區狀態及 135 個控制點量距，不含航拍底圖亦不會寫入正式資料庫。'
                  : isEn
                    ? 'Inspect 1,543 H-piles and 383 pipe piles by zone, measure from 135 control points or open map spots, aerial overlay, and cloud status overrides.'
                    : '檢視 1,543 支工字樁與 383 支 Pipe Pile 分區狀態、135 個控制點與空白位拉尺量距、航拍底圖疊合及雲端手動覆寫樁位狀態。'}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#ECE8DF] pt-3.5 text-sm font-extrabold text-sky-800">
              <span>{isEn ? 'Open Pile Map' : '開啟樁位地圖'}</span>
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </a>
        )}

        {/* Card 3: Schedule Hub with 5 Direct Sub-Tab Buttons */}
        <div className="rounded-2xl border border-[#DDD9CE] bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 ring-1 ring-violet-200">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold tracking-tight text-slate-900 lg:text-xl">
                  {isEn ? 'Schedule Hub' : '總表查詢 Schedule Hub'}
                </h3>
                <p className="text-xs text-slate-600 lg:text-sm">
                  {isEn
                    ? 'Quick jump to Pre-boring, Piling Schedule, As-Built levels, H-Pile stock A/B prefix, and Pipe Pile master'
                    : '直達預鑽表、施工表、竣工標高、工字庫存 A/B 字頭及 Pipe Pile 管樁總表'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {scheduleShortcuts.map((item) => (
              <button
                key={item.sub}
                type="button"
                onClick={() => onOpenSchedule(item.sub)}
                className={`flex items-center justify-between rounded-xl border border-[#E6E2D8] bg-[#FAF9F5] px-3.5 py-3 text-left transition hover:border-violet-400 hover:bg-violet-50/60 cursor-pointer ${item.sub === 'pipe' ? 'sm:col-span-2' : ''}`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900">{item.label}</div>
                  <div className="text-xs text-slate-500">{item.meta}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        </div>

        {/* Card 4: Official Schedule PDFs Library */}
        <button
          type="button"
          onClick={onOpenDocs}
          className="group flex flex-col justify-between rounded-2xl border border-[#DDD9CE] bg-white p-5 text-left shadow-2xs transition hover:border-slate-500 cursor-pointer lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                <FileText className="h-5 w-5" />
              </div>
              <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                {isEn ? 'Official Issue & Submission' : '正式發行及提交版'}
              </span>
            </div>
            <h3 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900 lg:text-xl">
              {isEn ? 'Latest Drawings & PDFs' : '最新圖紙及 PDF 庫'}
            </h3>
            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-sky-50/80 px-2.5 py-1.5">
                <span className="shrink-0 font-bold text-sky-900">Layout Plan</span>
                <span className="truncate tabular-nums font-semibold text-sky-800">
                  {layoutA && layoutB
                    ? `Blk A ${layoutA.skRange} · Blk B ${layoutB.skRange.replace(' · ', ' / ')}`
                    : 'Blk A SK0108c · Blk B SK0091d / SK0092i'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#FAF9F5] px-2.5 py-1.5">
                <span className="font-bold text-slate-700">Block A Piling</span>
                <span className="tabular-nums font-semibold text-slate-500">
                  {blkA ? `${blkA.issueNo} · ${blkA.date}` : 'Issue No. 35 · 2026-12-01'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#FAF9F5] px-2.5 py-1.5">
                <span className="font-bold text-slate-700">Block B Piling</span>
                <span className="tabular-nums font-semibold text-slate-500">
                  {blkB ? `${blkB.issueNo} · ${blkB.date}` : 'Issue No. 40 · 2026-12-22'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#FAF9F5] px-2.5 py-1.5">
                <span className="font-bold text-slate-700">Pre-boring</span>
                <span className="tabular-nums font-semibold text-slate-500">
                  {pbDocs.length > 0
                    ? pbDocs.map((d) => `${d.zone.replace('Block ', 'Blk ')} ${d.rev}`).join(' · ')
                    : 'Blk A & Podium Rev.7 · Blk B & Podium Rev.2'}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-[#ECE8DF] pt-3.5 text-sm font-extrabold text-slate-900">
            <span>{isEn ? 'Browse All Official PDFs' : '瀏覽全部正式 PDF'}</span>
            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </div>
        </button>
      </section>

      {!isReadOnly && !isColleagueMode && (onOpenBlowCount || onOpenPreboreCalc) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {onOpenBlowCount && (
            <button
              type="button"
              onClick={onOpenBlowCount}
              className="group flex w-full flex-col justify-between gap-3 rounded-2xl border border-blue-800/30 bg-gradient-to-r from-[#0F2C59] to-[#1D4ED8] p-5 text-left text-white shadow-sm transition hover:border-amber-300/70 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                    {isEn ? 'Private Only' : '私人版專屬'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-100">
                    <Mic className="h-3.5 w-3.5" />
                    {isEn ? 'Audio Counter · Bi-directional Daily Sync' : '聲音計數 · 雙向同步日報'}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-extrabold tracking-tight lg:text-xl">
                  {isEn ? 'Mobile Blow Count Tool' : '手機數錘 Blow Count 工具'}
                </h3>
                <p className="mt-0.5 text-xs text-blue-100 lg:text-sm">
                  {isEn
                    ? 'Auto-pulls 1,543 piles, stock lengths with Sample -2m & offcuts, measured GL, and syncs driving rows back to WhatsApp Daily.'
                    : '即時帶入 1,543 支總表、工字長度含 Sample 減 2m 與斬工字餘料、實測 GL，一鍵雙向回寫至 WhatsApp 日報與 FORM H04 PDF。'}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-extrabold text-amber-300">
                <span>{isEn ? 'Open Blow Count' : '進入數錘工具'}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          )}

          {onOpenPreboreCalc && (
            <button
              type="button"
              onClick={onOpenPreboreCalc}
              className={`group flex w-full flex-col justify-between gap-3 rounded-2xl border border-[#1F3864]/25 bg-gradient-to-r from-[#1F3864] to-[#0F243D] p-5 text-left text-white shadow-sm transition hover:border-amber-300/70 cursor-pointer ${
                !onOpenBlowCount ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                    {isEn ? 'Private Only' : '私人版專屬'}
                  </span>
                  <span className="text-xs font-bold text-sky-200">
                    {isEn ? '8-Col PNG · WhatsApp · 14-Col Formula Excel' : '8 欄圖 2 圖片 · WhatsApp · 14 欄公式 Excel'}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-extrabold tracking-tight lg:text-xl">
                  {isEn ? 'Pre-bore Depth Batch Calculator' : '預鑽深度批量計數工具'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-300 lg:text-sm">
                  {isEn
                    ? 'Paste Pile No. + GL or pull today Setting Out GLs in one tap, flag unlisted piles safely, and export PNG or formula Excel.'
                    : '批量貼上樁名與 GL 或一鍵帶入今日 Setting Out 已收 GL，自動核對預鑽表並匯出高清圖片及 14 欄公式 Excel。'}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-extrabold text-amber-300">
                <span>{isEn ? 'Open Calculator' : '開啟計數工具'}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
