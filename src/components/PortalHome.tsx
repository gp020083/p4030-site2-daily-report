import React, { Suspense } from 'react';
import { ArrowRight } from 'pulsoicon-react/icons/arrow-right';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { ChevronRight } from 'pulsoicon-react/icons/chevron-right';
import { Cloud } from 'pulsoicon-react/icons/cloud';
import { Eye } from 'pulsoicon-react/icons/eye';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Layers } from 'pulsoicon-react/icons/layers';
import { Map as MapIcon } from 'pulsoicon-react/icons/map';
import { MessageCircle } from 'pulsoicon-react/icons/message-circle';
import { Mic } from 'pulsoicon-react/icons/mic';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import type {
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
} from '../types';
import type {
  PileRecordsLinksPayload,
  SiteDocsManifest,
} from '../utils/docsManifest';
import { getPileMapUrl, openPileMapFromGas } from '../utils/gasApi';
import type {
  KnownSectionRecord,
  PileElevationMeta,
  QcStatusRecord,
  SerialUsageRecord,
} from '../utils/hpileStock';
import type { PortalLang } from '../utils/portalLang';
import type { ScheduleSubTab } from './ScheduleHub';

const LazyPrivateOpsDashboard =
  import.meta.env.VITE_READONLY_PORTAL !== '1' && import.meta.env.VITE_COLLEAGUE_DRAFT !== '1'
    ? React.lazy(() =>
        import('./PrivateOpsDashboard').then((m) => ({ default: m.PrivateOpsDashboard }))
      )
    : null;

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
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  stockItems: HPileStockItem[];
  pileElevationMap: Record<string, PileElevationMeta>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  serialUsageMap: Map<string, SerialUsageRecord[]>;
  pileRecordsLinks: PileRecordsLinksPayload | null;
  pendingColleagueCount?: number;
  onRefresh: () => void;
  onOpenDaily: () => void;
  onOpenHistory: () => void;
  onOpenSchedule: (sub: ScheduleSubTab, query?: string, focusPileId?: string) => void;
  onOpenDocs: () => void;
  onOpenPreboreCalc?: () => void;
  onOpenBlowCount?: () => void;
  onOpenDailyQc: () => void;
  onOpenHistoryDate: (date: string) => void;
  onOpenColleagueInbox?: () => void;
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
  currentDraft,
  history,
  stockItems,
  pileElevationMap,
  pileKnownSections,
  qcMap,
  serialUsageMap,
  pileRecordsLinks,
  pendingColleagueCount = 0,
  onRefresh,
  onOpenDaily,
  onOpenHistory,
  onOpenSchedule,
  onOpenDocs,
  onOpenPreboreCalc,
  onOpenBlowCount,
  onOpenDailyQc,
  onOpenHistoryDate,
  onOpenColleagueInbox,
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
      ? 'Colleague Sync'
      : '外網協作同步'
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
      barClass: 'bg-[#08872B]',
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
      barClass: 'bg-[#0055D5]',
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
      <section className="rounded-xl border border-[#D2D9D4] bg-white p-4 shadow-[0_1px_3px_rgba(0,55,112,0.05)] lg:p-5">
        <div className="flex flex-col gap-3 border-b border-[#E4EBE6] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#0D253D] px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide text-white">
                P4030 · Site 2
              </span>
              {isColleagueMode ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#B6D8C8] bg-[#EBF9F4] px-2 py-0.5 text-xs font-bold text-[#0D6731]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? 'Colleague Sync' : '外網協作版'}
                </span>
              ) : isReadOnly ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
                  <Eye className="h-3.5 w-3.5" />
                  {isEn ? 'View-Only' : '唯讀查閱版'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#B6D8C8] bg-[#EBF9F4] px-2 py-0.5 text-xs font-bold text-[#0D6731]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? 'Editable Sync' : '可編寫同步版'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#58635B]">
                <Calendar className="h-3.5 w-3.5" />
                {currentDateLabel}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight text-[#0D253D] lg:text-2xl">
              {isEn ? 'Cheung Muk Tau Site Engineering Data Center' : '樟木頭地盤工程資料中心'}
            </h2>
            <p className="mt-0.5 text-xs text-[#58635B] lg:text-sm">
              {isReadOnly
                ? isEn
                  ? 'Live access to daily progress reports, interactive pile map, schedules, and official issued PDFs'
                  : '即時查閱施工進度日報、互動樁位地圖、總表與最新正式圖紙 PDF'
                : isEn
                  ? 'Central hub for WhatsApp daily reports, interactive pile map, schedules, and official issued PDFs'
                  : '集中進入 WhatsApp 日報生成器、互動樁位地圖、總表查詢與最新正式圖紙 PDF'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#9BC0F0] bg-[#DEEBF4]/60 px-2.5 py-1.5 text-xs font-bold text-[#0055D5]">
              <Cloud className={`h-3.5 w-3.5 shrink-0 text-[#0055D5] ${cloudStatus === 'syncing' ? 'animate-pulse' : ''}`} />
              <span>{syncLabel}</span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#1F2328] transition hover:border-[#0D253D] hover:bg-[#F9FBF9] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${cloudStatus === 'syncing' ? 'animate-spin' : ''}`} />
              {isEn ? 'Refresh Data' : '刷新數據'}
            </button>
            {!isReadOnly && !isColleagueMode && onOpenColleagueInbox && (
              <button
                type="button"
                onClick={onOpenColleagueInbox}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1.5 text-xs font-extrabold text-[#0D253D] transition hover:border-[#08872B] hover:bg-[#EBF9F4] cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#08872B]" />
                <span>{isEn ? 'Submissions' : '同事投稿'}</span>
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    pendingColleagueCount > 0 ? 'bg-[#B91C1C] text-white' : 'border border-[#D2D9D4] bg-white text-[#58635B]'
                  }`}
                >
                  {pendingColleagueCount}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {meters.map((m) => {
            const p = pct(m.done, m.total);
            return (
              <div key={m.label} className="rounded-lg border border-[#E4EBE6] bg-[#F9FBF9] p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-[#58635B]">{m.label}</span>
                  <span className="tabular-nums font-mono text-[11px] font-bold text-[#58635B]">{p.toFixed(1)}%</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="tabular-nums font-mono text-lg font-extrabold text-[#1F2328]">
                    {m.done}
                    <span className="text-xs font-semibold text-[#58635B]"> / {m.total}</span>
                  </span>
                  <span className="tabular-nums font-mono text-[11px] font-semibold text-[#58635B]">{m.sub}</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E4EBE6]">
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
            className="group flex flex-col justify-between rounded-xl border border-[#1B3856] bg-[#0D253D] p-5 text-white shadow-[0_1px_3px_rgba(0,55,112,0.12)] transition hover:border-[#08872B] lg:col-span-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#08872B]/25 text-[#5FED83] ring-1 ring-[#5FED83]/35">
                  <MapIcon className="h-5 w-5" />
                </div>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-slate-200">
                  {isEn ? 'Full-Screen Interactive Plan' : '全螢幕互動平面圖'}
                </span>
              </div>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight lg:text-2xl">
                {isEn ? 'Interactive Pile Progress Map' : '互動樁位進度地圖'}
              </h3>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-300">
                {isEn
                  ? 'Browse live status of 1,543 driven H-piles and 383 pipe piles, distance measurement with 138 control points and open-space free picks, latest 2026-12-29 aerial orthomosaic, and pile top / toe levels.'
                  : '實時瀏覽 1,543 支工字樁與 383 支 Pipe Pile 進度狀態、138 個測量控制點與空白位拉尺量距、最新 2026-12-29 航拍底圖與樁頂樁底標高。'}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-3.5 text-sm font-extrabold text-[#5FED83]">
              <span>{isEn ? 'Open Interactive Map' : '進入互動地圖'}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </a>
        ) : (
          <div className="flex flex-col justify-between rounded-xl border border-[#1B3856] bg-[#0D253D] p-5 text-white shadow-[0_1px_3px_rgba(0,55,112,0.12)] lg:col-span-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#08872B]/25 text-[#5FED83] ring-1 ring-[#5FED83]/35">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-emerald-200">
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
                    ? 'Draft daily progress, copy WhatsApp reports, and sync your entries online.'
                    : '自動帶入最新底數與上日深度，填寫並複製 WhatsApp 報表，完成後一鍵同步。'
                  : isEn
                    ? 'Log daily pre-boring, driven H-pile sections, serial numbers, splicing NDT, bitumen bevel, pile shoes, and cut H-piles to generate WhatsApp reports and sync the map.'
                    : '輸入當日預鑽、打樁節數、Serial No.、駁樁驗焊、黑油斜口、樁咀與斬工字紀錄，自動生成 WhatsApp 報表並雲端同步地圖。'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 font-mono text-xs font-bold tabular-nums">
                <span className="rounded-md bg-white/10 px-2.5 py-1 text-slate-200">
                  {isEn ? `Today Total ${stats.todayTotalM.toFixed(1)} m` : `今日合計 ${stats.todayTotalM.toFixed(1)} m`}
                </span>
                <span className="rounded-md bg-white/10 px-2.5 py-1 text-slate-200">
                  {isEn ? `Saved History ${historyCount} days` : `已存歷史 ${historyCount} 日`}
                </span>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-3.5">
              <button
                type="button"
                onClick={onOpenDaily}
                className="inline-flex items-center gap-2 rounded-lg bg-[#08872B] px-4 py-2 text-sm font-extrabold text-white transition hover:bg-[#0D6731] cursor-pointer"
              >
                <span>
                  {isColleagueMode
                    ? isEn
                      ? 'Open Daily Editor'
                      : '進入日報編輯'
                    : isEn
                      ? 'Open Daily Editor'
                      : '進入日報編輯'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-slate-100 transition hover:bg-white/20 cursor-pointer"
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
            className="group flex flex-col justify-between rounded-xl border border-[#D2D9D4] bg-white p-5 text-left shadow-[0_1px_3px_rgba(0,55,112,0.05)] transition hover:border-[#08872B] cursor-pointer lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#EBF9F4] text-[#0D6731] ring-1 ring-[#B6D8C8]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <span className="rounded-md border border-[#B6D8C8] bg-[#EBF9F4] px-2 py-0.5 text-xs font-bold text-[#0D6731]">
                  {stats.hasTodayDraft
                    ? isEn
                      ? 'Includes Active Draft'
                      : '含進行中草稿'
                    : isEn
                      ? 'Saved Records'
                      : '已儲存紀錄'}
                </span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold tracking-tight text-[#0D253D] lg:text-xl">
                {isEn ? 'Daily Progress Reports' : '每日進度日報查閱'}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#58635B]">
                {isEn
                  ? `View today's active site draft and all ${historyCount} saved daily reports with keyword search and one-tap copy.`
                  : `查閱今日進行中日報草稿與全部 ${historyCount} 日已儲存歷史進度，支援關鍵字搜尋及一鍵複製全文。`}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#E4EBE6] pt-3.5 text-sm font-extrabold text-[#0D6731]">
              <span>{isEn ? 'Open Daily List' : '開啟日報清單'}</span>
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        ) : (
          <a
            href={mapUrl}
            onClick={openPileMapFromGas}
            className="group flex flex-col justify-between rounded-xl border border-[#D2D9D4] bg-white p-5 text-left shadow-[0_1px_3px_rgba(0,55,112,0.05)] transition hover:border-[#0055D5] lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#DEEBF4] text-[#0055D5] ring-1 ring-[#9BC0F0]">
                  <MapIcon className="h-5 w-5" />
                </div>
                <span className="rounded-md border border-[#9BC0F0] bg-[#DEEBF4]/70 px-2 py-0.5 text-xs font-bold text-[#0055D5]">
                  {isColleagueMode
                    ? isEn
                      ? 'View-Only · No Aerial'
                      : '唯讀 · 不含航拍底圖'
                    : isEn
                      ? 'Editable Sync'
                      : '可編輯同步版'}
                </span>
              </div>
              <h3 className="mt-4 text-lg font-extrabold tracking-tight text-[#0D253D] lg:text-xl">
                {isEn ? 'Interactive Pile Progress Map' : '互動樁位進度地圖'}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#58635B]">
                {isColleagueMode
                  ? isEn
                    ? 'View live status of 1,543 H-piles and 383 pipe piles, plus distance measurement with 138 control points.'
                    : '檢視 1,543 支工字樁與 383 支 Pipe Pile 分區狀態及 138 個控制點拉尺量距。'
                  : isEn
                    ? 'Inspect 1,543 H-piles and 383 pipe piles by zone, measure from 138 control points or open map spots, aerial overlay, and cloud status overrides.'
                    : '檢視 1,543 支工字樁與 383 支 Pipe Pile 分區狀態、138 個控制點與空白位拉尺量距、航拍底圖疊合及雲端手動覆寫樁位狀態。'}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#E4EBE6] pt-3.5 text-sm font-extrabold text-[#0055D5]">
              <span>{isEn ? 'Open Pile Map' : '開啟樁位地圖'}</span>
              <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </a>
        )}

        {/* Card 3: Schedule Hub with 5 Direct Sub-Tab Buttons */}
        <div className="rounded-xl border border-[#D2D9D4] bg-white p-5 shadow-[0_1px_3px_rgba(0,55,112,0.05)] lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#EBF9F4] text-[#0D6731] ring-1 ring-[#B6D8C8]">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold tracking-tight text-[#0D253D] lg:text-xl">
                  {isEn ? 'Schedule Hub' : '總表查詢 Schedule Hub'}
                </h3>
                <p className="text-xs text-[#58635B] lg:text-sm">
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
                className={`flex items-center justify-between rounded-lg border border-[#E4EBE6] bg-[#F9FBF9] px-3.5 py-3 text-left transition hover:border-[#08872B] hover:bg-[#EBF9F4] cursor-pointer ${item.sub === 'pipe' ? 'sm:col-span-2' : ''}`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[#1F2328]">{item.label}</div>
                  <div className="text-xs text-[#58635B]">{item.meta}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#58635B]" />
              </button>
            ))}
          </div>
        </div>

        {/* Card 4: Official Schedule PDFs Library */}
        <button
          type="button"
          onClick={onOpenDocs}
          className="group flex flex-col justify-between rounded-xl border border-[#D2D9D4] bg-white p-5 text-left shadow-[0_1px_3px_rgba(0,55,112,0.05)] transition hover:border-[#0D253D] cursor-pointer lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#F9FBF9] text-[#0D253D] ring-1 ring-[#D2D9D4]">
                <FileText className="h-5 w-5" />
              </div>
              <span className="rounded-md border border-[#D2D9D4] bg-[#F2F5F3] px-2 py-0.5 text-xs font-bold text-[#1F2328]">
                {isEn ? 'Official Issue & Submission' : '正式發行及提交版'}
              </span>
            </div>
            <h3 className="mt-4 text-lg font-extrabold tracking-tight text-[#0D253D] lg:text-xl">
              {isEn ? 'Latest Drawings & PDFs' : '最新圖紙及 PDF 庫'}
            </h3>
            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-[#DEEBF4]/65 px-2.5 py-1.5">
                <span className="shrink-0 font-bold text-[#0D253D]">Layout Plan</span>
                <span className="truncate font-mono tabular-nums font-semibold text-[#0055D5]">
                  {layoutA && layoutB
                    ? `Blk A ${layoutA.skRange} · Blk B ${layoutB.skRange.replace(' · ', ' / ')}`
                    : 'Blk A SK0108c · Blk B SK0091d / SK0092i'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F9FBF9] px-2.5 py-1.5">
                <span className="font-bold text-[#1F2328]">Block A Piling</span>
                <span className="font-mono tabular-nums font-semibold text-[#58635B]">
                  {blkA ? `${blkA.issueNo} · ${blkA.date}` : 'Issue No. 35 · 2026-12-01'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F9FBF9] px-2.5 py-1.5">
                <span className="font-bold text-[#1F2328]">Block B Piling</span>
                <span className="font-mono tabular-nums font-semibold text-[#58635B]">
                  {blkB ? `${blkB.issueNo} · ${blkB.date}` : 'Issue No. 40 · 2026-12-22'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#F9FBF9] px-2.5 py-1.5">
                <span className="font-bold text-[#1F2328]">Pre-boring</span>
                <span className="font-mono tabular-nums font-semibold text-[#58635B]">
                  {pbDocs.length > 0
                    ? pbDocs.map((d) => `${d.zone.replace('Block ', 'Blk ')} ${d.rev}`).join(' · ')
                    : 'Blk A & Podium Rev.7 · Blk B & Podium Rev.2'}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-[#E4EBE6] pt-3.5 text-sm font-extrabold text-[#0D253D]">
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
              className="group flex w-full flex-col justify-between gap-3 rounded-xl border border-[#1B3856] bg-gradient-to-r from-[#0D253D] to-[#133457] p-5 text-left text-white shadow-[0_1px_3px_rgba(0,55,112,0.12)] transition hover:border-[#08872B] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#08872B] px-2 py-0.5 text-[11px] font-extrabold text-white">
                    {isEn ? 'Private Only' : '私人版專屬'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-200">
                    <Mic className="h-3.5 w-3.5 text-[#5FED83]" />
                    {isEn ? 'Audio Counter · Bi-directional Daily Sync' : '聲音計數 · 雙向同步日報'}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-extrabold tracking-tight lg:text-xl">
                  {isEn ? 'Mobile Blow Count Tool' : '手機數錘 Blow Count 工具'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-300 lg:text-sm">
                  {isEn
                    ? 'Auto-pulls 1,543 piles, stock lengths with Sample -2m & offcuts, measured GL, and syncs driving rows back to WhatsApp Daily.'
                    : '即時帶入 1,543 支總表、工字長度含 Sample 減 2m 與斬工字餘料、實測 GL，一鍵雙向回寫至 WhatsApp 日報與 FORM H04 PDF。'}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-extrabold text-[#5FED83]">
                <span>{isEn ? 'Open Blow Count' : '進入數錘工具'}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          )}

          {onOpenPreboreCalc && (
            <button
              type="button"
              onClick={onOpenPreboreCalc}
              className={`group flex w-full flex-col justify-between gap-3 rounded-xl border border-[#1B3856] bg-gradient-to-r from-[#0D253D] to-[#133457] p-5 text-left text-white shadow-[0_1px_3px_rgba(0,55,112,0.12)] transition hover:border-[#08872B] cursor-pointer ${
                !onOpenBlowCount ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#08872B] px-2 py-0.5 text-[11px] font-extrabold text-white">
                    {isEn ? 'Private Only' : '私人版專屬'}
                  </span>
                  <span className="text-xs font-bold text-slate-200">
                    {isEn ? '8-Col PNG · WhatsApp · 14-Col Formula Excel' : '8 欄圖 2 圖片 · WhatsApp · 14 欄公式 Excel'}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-extrabold tracking-tight lg:text-xl">
                  {isEn ? 'Pre-bore Depth Batch Calculator' : '預鑽計數 · 深度批量計算工具'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-300 lg:text-sm">
                  {isEn
                    ? 'Paste Pile No. + GL or pull today Setting Out GLs in one tap, flag unlisted piles safely, and export PNG or formula Excel.'
                    : '批量貼上樁名與 GL 或一鍵帶入今日 Setting Out 已收 GL，自動核對預鑽表並匯出高清圖片及 14 欄公式 Excel。'}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-sm font-extrabold text-[#5FED83]">
                <span>{isEn ? 'Open Calculator' : '開啟計數工具'}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          )}
        </div>
      )}

      {LazyPrivateOpsDashboard && !isReadOnly && !isColleagueMode && (
        <Suspense fallback={null}>
          <LazyPrivateOpsDashboard
            lang={lang}
            currentDraft={currentDraft}
            history={history}
            stockItems={stockItems}
            pileElevationMap={pileElevationMap}
            pileKnownSections={pileKnownSections}
            qcMap={qcMap}
            serialUsageMap={serialUsageMap}
            pileRecordsLinks={pileRecordsLinks}
            onOpenSchedule={onOpenSchedule}
            onOpenDailyQc={onOpenDailyQc}
            onOpenHistoryDate={onOpenHistoryDate}
          />
        </Suspense>
      )}
    </div>
  );
};
