import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'pulsoicon-react/icons/arrow-right';
import { Calendar } from 'pulsoicon-react/icons/calendar';
import { CircleCheck } from 'pulsoicon-react/icons/circle-check';
import { TrendingUp } from 'pulsoicon-react/icons/trending-up';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type {
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
} from '../types';
import type { PileRecordsLinksPayload } from '../utils/docsManifest';
import type {
  KnownSectionRecord,
  PileElevationMeta,
  QcStatusRecord,
  SerialUsageRecord,
} from '../utils/hpileStock';
import {
  compute14DayProductionTrend,
  computeEngineeringAnomalies,
  type AnomalyRuleId,
  type EngineeringAnomalyCard,
} from '../utils/opsAnalytics';
import type { PortalLang } from '../utils/portalLang';
import type { ScheduleSubTab } from './ScheduleHub';

export interface PrivateOpsDashboardProps {
  lang: PortalLang;
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  stockItems: HPileStockItem[];
  pileElevationMap: Record<string, PileElevationMeta>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  serialUsageMap: Map<string, SerialUsageRecord[]>;
  pileRecordsLinks: PileRecordsLinksPayload | null;
  onOpenSchedule: (sub: ScheduleSubTab, query?: string, focusPileId?: string) => void;
  onOpenDailyQc: () => void;
  onOpenHistoryDate: (date: string) => void;
}

const CHART_WIDTH = 700;
const CHART_HEIGHT = 210;
const PAD_LEFT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 30;
const PLOT_WIDTH = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

const COLOR_DRIVEN = '#08872B';
const COLOR_PREBORE = '#D97706';
const COLOR_PIPE = '#0055D5';

function computeChartCeiling(points: Array<{ drivenM: number; preboreM: number; pipeM: number }>): number {
  let maxSeries = 0;
  for (const pt of points) {
    if (pt.drivenM > maxSeries) maxSeries = pt.drivenM;
    if (pt.preboreM > maxSeries) maxSeries = pt.preboreM;
    if (pt.pipeM > maxSeries) maxSeries = pt.pipeM;
  }
  if (maxSeries <= 0) return 20;
  if (maxSeries <= 10) return 10;
  if (maxSeries <= 25) return Math.ceil(maxSeries / 5) * 5;
  if (maxSeries <= 100) return Math.ceil(maxSeries / 10) * 10;
  return Math.ceil(maxSeries / 25) * 25;
}

function formatAnomalyTitleEn(id: AnomalyRuleId, fallback: string): string {
  switch (id) {
    case 'below_cutoff':
      return 'Below Cut-off Level Alert';
    case 'missing_shoe':
      return 'Refusal Pile Shoe QC Alert';
    case 'duplicate_serial':
      return 'Duplicate H-Pile Serial Conflict';
    case 'missing_final_set_pdf':
      return 'Missing Final Set Drive PDF';
    default:
      return fallback;
  }
}

function formatAnomalyTargetEn(card: EngineeringAnomalyCard): string {
  if (card.id === 'missing_shoe') return 'Open QC Card';
  if (card.targetSubTab === 'stock') return 'Open Stock Master';
  return 'Open As-Built';
}

function formatAnomalySummaryEn(card: EngineeringAnomalyCard): string {
  if (card.id === 'below_cutoff') {
    return card.count > 0
      ? `${card.count} H-piles have calculated or measured top level below design Cut-off`
      : 'All H-piles meet or exceed design Cut-off elevation';
  }
  if (card.id === 'missing_shoe') {
    return card.count > 0
      ? `${card.count} bottom sections lack shoe QC records or have spec conflicts`
      : 'Refusal bottom sections and draft pile shoe QC checks passed';
  }
  if (card.id === 'duplicate_serial') {
    return card.count > 0
      ? `${card.count} H-pile serial numbers are assigned to multiple piles`
      : 'H-pile serial uniqueness check passed with 0 conflicts';
  }
  if (card.severity === 'loading') {
    return 'Loading Google Drive Final Set record index...';
  }
  return card.count > 0
    ? `${card.count} Final Set piles have no indexed signed PDF in Drive`
    : 'All Final Set piles have indexed Drive signed PDF records';
}

export const PrivateOpsDashboard: React.FC<PrivateOpsDashboardProps> = ({
  lang,
  currentDraft,
  history,
  stockItems,
  pileElevationMap,
  pileKnownSections,
  qcMap,
  serialUsageMap,
  pileRecordsLinks,
  onOpenSchedule,
  onOpenDailyQc,
  onOpenHistoryDate,
}) => {
  const isEn = lang === 'en';

  const trend = useMemo(
    () => compute14DayProductionTrend(history, currentDraft),
    [history, currentDraft]
  );

  const defaultSelectedDate = useMemo(() => {
    const pts = trend.points;
    for (let i = pts.length - 1; i >= 0; i -= 1) {
      if (pts[i].hasRecord) return pts[i].date;
    }
    return pts[pts.length - 1]?.date || '';
  }, [trend.points]);

  const [selectedDate, setSelectedDate] = useState<string>(defaultSelectedDate);

  useEffect(() => {
    const exists = trend.points.some((pt) => pt.date === selectedDate);
    if (!exists) {
      setSelectedDate(defaultSelectedDate);
    }
  }, [trend.points, selectedDate, defaultSelectedDate]);

  const selectedPoint = useMemo(() => {
    return (
      trend.points.find((pt) => pt.date === selectedDate) ||
      trend.points[trend.points.length - 1] ||
      null
    );
  }, [trend.points, selectedDate]);

  const anomalies = useMemo(
    () =>
      computeEngineeringAnomalies({
        currentDraft,
        history,
        stockItems,
        pileElevationMap,
        pileKnownSections,
        qcMap,
        serialUsageMap,
        pileRecordsLinks,
      }),
    [
      currentDraft,
      history,
      stockItems,
      pileElevationMap,
      pileKnownSections,
      qcMap,
      serialUsageMap,
      pileRecordsLinks,
    ]
  );

  const hasLoadingAnomaly = anomalies.some((c) => c.severity === 'loading');
  const totalAnomalyCount = anomalies.reduce(
    (sum, c) => sum + (c.severity === 'loading' ? 0 : c.count),
    0
  );
  const isAllClear = !hasLoadingAnomaly && pileRecordsLinks !== null && totalAnomalyCount === 0;

  const yCeiling = useMemo(() => computeChartCeiling(trend.points), [trend.points]);
  const yTicks = useMemo(
    () => [0, Math.round(yCeiling / 2), yCeiling],
    [yCeiling]
  );

  const slotWidth = PLOT_WIDTH / Math.max(1, trend.points.length);
  const barWidth = 8;
  const barGap = 2;
  const groupWidth = barWidth * 3 + barGap * 2;

  const handleTriggerAnomalyJump = (card: EngineeringAnomalyCard) => {
    if (card.severity === 'loading') return;
    if (card.id === 'missing_shoe') {
      onOpenDailyQc();
      return;
    }
    if (card.targetSubTab) {
      const firstItem = card.focusId || card.sampleItems[0] || '';
      if (firstItem) {
        onOpenSchedule(card.targetSubTab, firstItem, firstItem);
      } else {
        onOpenSchedule(card.targetSubTab);
      }
    }
  };

  return (
    <section
      aria-label={isEn ? 'Operations Trend and Anomaly Radar' : '14 日施工產量趨勢與工程異常雷達'}
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Section 1: 14-Day Production Trend SVG Chart */}
      <div className="min-w-0 rounded-xl border border-[#D2D9D4] bg-white p-4 shadow-[0_1px_3px_rgba(0,55,112,0.05)] lg:col-span-7 lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4EBE6] pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF9F4] text-[#0D6731] ring-1 ring-[#B6D8C8]">
                <TrendingUp className="h-4 w-4" />
              </span>
              <h3 className="text-base font-extrabold tracking-tight text-[#0D253D] sm:text-lg">
                {isEn ? '14-Day Production Trend' : '14 日施工產量趨勢'}
              </h3>
              <span className="rounded-md border border-[#D2D9D4] bg-[#F9FBF9] px-2 py-0.5 font-mono text-[11px] font-bold text-[#58635B]">
                {isEn ? 'Private Ops' : '私人營運監測'}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#58635B]">
              {isEn
                ? 'Tap any day column to inspect section meterage and jump to that daily report.'
                : '點擊每日柱狀可檢視當日各分項米數明細，並直接開啟該日日報。'}
            </p>
          </div>

          {/* Legend pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#1F2328]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-0.5 text-[#0D6731]">
              <span className="h-2 w-2 rounded-full bg-[#08872B]" />
              {isEn ? 'Driven' : '工字打樁'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-amber-900">
              <span className="h-2 w-2 rounded-full bg-[#D97706]" />
              {isEn ? 'Pre-boring' : '預鑽'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9BC0F0] bg-[#DEEBF4] px-2.5 py-0.5 text-[#0055D5]">
              <span className="h-2 w-2 rounded-full bg-[#0055D5]" />
              {isEn ? 'Pipe Pile' : '管樁'}
            </span>
          </div>
        </div>

        {/* 14-day Totals & Daily Average KPI Chips */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="min-w-0 rounded-lg border border-[#E4EBE6] bg-[#F9FBF9] px-2.5 py-2">
            <div className="truncate text-[11px] font-bold text-[#58635B]">
              {isEn ? '14d Total' : '14 日總產量'}
            </div>
            <div className="tabular-nums mt-0.5 font-mono text-sm font-extrabold text-[#0D253D] sm:text-base">
              {trend.grandTotalM.toFixed(1)} m
            </div>
          </div>
          <div className="min-w-0 rounded-lg border border-[#E4EBE6] bg-[#F9FBF9] px-2.5 py-2">
            <div className="truncate text-[11px] font-bold text-[#58635B]">
              {isEn ? `Active Avg · ${trend.activeDays}d` : `施工日均 · ${trend.activeDays} 日`}
            </div>
            <div className="tabular-nums mt-0.5 font-mono text-sm font-extrabold text-[#0D253D] sm:text-base">
              {trend.avgActiveDayM.toFixed(1)} m
            </div>
          </div>
          <div className="min-w-0 rounded-lg border border-[#B6D8C8] bg-[#EBF9F4]/60 px-2.5 py-2">
            <div className="truncate text-[11px] font-bold text-[#0D6731]">
              {isEn ? 'Driven 14d' : '工字 14 日'}
            </div>
            <div className="tabular-nums mt-0.5 font-mono text-sm font-extrabold text-[#0D6731] sm:text-base">
              {trend.totalDrivenM.toFixed(1)} m
            </div>
          </div>
          <div className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2">
            <div className="truncate text-[11px] font-bold text-amber-900">
              {isEn ? 'Pre-bore 14d' : '預鑽 14 日'}
            </div>
            <div className="tabular-nums mt-0.5 font-mono text-sm font-extrabold text-amber-900 sm:text-base">
              {trend.totalPreboreM.toFixed(1)} m
            </div>
          </div>
          <div className="col-span-2 min-w-0 rounded-lg border border-[#9BC0F0] bg-[#DEEBF4]/60 px-2.5 py-2 sm:col-span-1">
            <div className="truncate text-[11px] font-bold text-[#0055D5]">
              {isEn ? 'Pipe 14d' : '管樁 14 日'}
            </div>
            <div className="tabular-nums mt-0.5 font-mono text-sm font-extrabold text-[#0055D5] sm:text-base">
              {trend.totalPipeM.toFixed(1)} m
            </div>
          </div>
        </div>

        {/* Pure Responsive SVG Grouped Bar Chart */}
        <div className="mt-3 w-full overflow-hidden rounded-lg border border-[#E4EBE6] bg-[#F9FBF9] p-2">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            role="img"
            aria-label={isEn ? '14-day grouped bar chart' : '14 日分項施工產量分組柱狀圖'}
            className="block h-auto w-full select-none"
          >
            {/* Horizontal grid lines & Y axis labels */}
            {yTicks.map((tick) => {
              const ratio = yCeiling > 0 ? tick / yCeiling : 0;
              const yPos = PAD_TOP + PLOT_HEIGHT - ratio * PLOT_HEIGHT;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_LEFT}
                    y1={yPos}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y2={yPos}
                    stroke={tick === 0 ? '#D2D9D4' : '#E4EBE6'}
                    strokeWidth={tick === 0 ? 1.2 : 1}
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={yPos + 3.5}
                    textAnchor="end"
                    fill="#58635B"
                    fontSize="10"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* 14 Interactive Day Columns */}
            {trend.points.map((pt, idx) => {
              const slotX = PAD_LEFT + idx * slotWidth;
              const centerX = slotX + slotWidth / 2;
              const groupStartX = centerX - groupWidth / 2;
              const isSelected = selectedPoint?.date === pt.date;
              const baseLineY = PAD_TOP + PLOT_HEIGHT;

              const calcBarHeight = (val: number) => {
                if (val <= 0 || yCeiling <= 0) return 0;
                return Math.max(3, (val / yCeiling) * PLOT_HEIGHT);
              };

              const drivenH = calcBarHeight(pt.drivenM);
              const preboreH = calcBarHeight(pt.preboreM);
              const pipeH = calcBarHeight(pt.pipeM);

              return (
                <g
                  key={pt.date}
                  role="button"
                  tabIndex={0}
                  aria-label={`${pt.date} ${pt.totalM.toFixed(1)} m`}
                  onClick={() => setSelectedDate(pt.date)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDate(pt.date);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  {/* Column highlight / click hit area */}
                  <rect
                    x={slotX + 2}
                    y={PAD_TOP - 4}
                    width={Math.max(10, slotWidth - 4)}
                    height={PLOT_HEIGHT + 26}
                    rx={6}
                    fill={isSelected ? '#EBF9F4' : 'transparent'}
                    stroke={isSelected ? '#08872B' : 'transparent'}
                    strokeWidth={isSelected ? 1.2 : 0}
                  />

                  {/* Subtle empty-day tick marker when zero */}
                  {!pt.hasRecord && (
                    <line
                      x1={groupStartX + 4}
                      y1={baseLineY - 1.5}
                      x2={groupStartX + groupWidth - 4}
                      y2={baseLineY - 1.5}
                      stroke="#D2D9D4"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  )}

                  {/* Driven Bar */}
                  {drivenH > 0 && (
                    <rect
                      x={groupStartX}
                      y={baseLineY - drivenH}
                      width={barWidth}
                      height={drivenH}
                      rx={2}
                      fill={COLOR_DRIVEN}
                      opacity={isSelected ? 1 : 0.88}
                    />
                  )}

                  {/* Pre-boring Bar */}
                  {preboreH > 0 && (
                    <rect
                      x={groupStartX + barWidth + barGap}
                      y={baseLineY - preboreH}
                      width={barWidth}
                      height={preboreH}
                      rx={2}
                      fill={COLOR_PREBORE}
                      opacity={isSelected ? 1 : 0.88}
                    />
                  )}

                  {/* Pipe Pile Bar */}
                  {pipeH > 0 && (
                    <rect
                      x={groupStartX + (barWidth + barGap) * 2}
                      y={baseLineY - pipeH}
                      width={barWidth}
                      height={pipeH}
                      rx={2}
                      fill={COLOR_PIPE}
                      opacity={isSelected ? 1 : 0.88}
                    />
                  )}

                  {/* Date Label */}
                  <text
                    x={centerX}
                    y={CHART_HEIGHT - 10}
                    textAnchor="middle"
                    fill={isSelected ? '#0D253D' : '#58635B'}
                    fontSize="9.5"
                    fontWeight={isSelected ? '700' : '600'}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {pt.shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Day Breakdown Panel */}
        {selectedPoint && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#0D253D]">
                  <Calendar className="h-3.5 w-3.5 text-[#58635B]" />
                  {selectedPoint.date}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    selectedPoint.hasRecord
                      ? 'border border-[#B6D8C8] bg-[#EBF9F4] text-[#0D6731]'
                      : 'border border-[#D2D9D4] bg-white text-[#58635B]'
                  }`}
                >
                  {selectedPoint.hasRecord
                    ? isEn
                      ? 'Recorded'
                      : '有施工紀錄'
                    : isEn
                      ? 'No Entry'
                      : '當日無紀錄'}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs font-bold tabular-nums text-[#1F2328]">
                <span>
                  <span className="text-[#08872B]">{isEn ? 'Driven' : '工字'}</span>{' '}
                  {selectedPoint.drivenM.toFixed(1)} m
                </span>
                <span>
                  <span className="text-[#D97706]">{isEn ? 'Pre-bore' : '預鑽'}</span>{' '}
                  {selectedPoint.preboreM.toFixed(1)} m
                </span>
                <span>
                  <span className="text-[#0055D5]">{isEn ? 'Pipe' : '管樁'}</span>{' '}
                  {selectedPoint.pipeM.toFixed(1)} m
                </span>
                <span className="text-[#0D253D]">
                  {isEn ? 'Total' : '合計'} {selectedPoint.totalM.toFixed(1)} m
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenHistoryDate(selectedPoint.date)}
              disabled={!selectedPoint.hasRecord}
              className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                selectedPoint.hasRecord
                  ? 'bg-[#08872B] text-white hover:bg-[#0D6731] cursor-pointer'
                  : 'border border-[#D2D9D4] bg-white text-[#58635B] opacity-60 cursor-not-allowed'
              }`}
            >
              <span>{isEn ? 'View Daily Report' : '查看該日日報'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Section 2: Engineering Anomaly Radar */}
      <div className="min-w-0 rounded-xl border border-[#D2D9D4] bg-white p-4 shadow-[0_1px_3px_rgba(0,55,112,0.05)] lg:col-span-5 lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E4EBE6] pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ${
                  isAllClear
                    ? 'bg-[#EBF9F4] text-[#0D6731] ring-[#B6D8C8]'
                    : totalAnomalyCount > 0
                      ? 'bg-[#FEF2F2] text-[#B91C1C] ring-[#FECACA]'
                      : 'bg-[#F9FBF9] text-[#58635B] ring-[#D2D9D4]'
                }`}
              >
                {isAllClear ? (
                  <CircleCheck className="h-4 w-4" />
                ) : (
                  <TriangleAlert className="h-4 w-4" />
                )}
              </span>
              <h3 className="text-base font-extrabold tracking-tight text-[#0D253D] sm:text-lg">
                {isEn ? 'Engineering Anomaly Radar' : '工程異常雷達'}
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#58635B]">
              {isEn
                ? 'Live cross-check across Cut-off levels, pile shoes, serial numbers, and Drive PDFs.'
                : '自動交叉核對 Cut-off 標高、樁咀 QC、工字重號及 Final Set 簽署 PDF。'}
            </p>
          </div>

          {isAllClear ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#08872B] bg-[#EBF9F4] px-2.5 py-1 text-xs font-extrabold text-[#0D6731]">
              <CircleCheck className="h-3.5 w-3.5 shrink-0 text-[#08872B]" />
              <span>{isEn ? '0 Issues · All Clear' : '0 宗異常 · 全部正常'}</span>
            </span>
          ) : hasLoadingAnomaly && totalAnomalyCount === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2D9D4] bg-[#F9FBF9] px-2.5 py-1 text-xs font-bold text-[#58635B]">
              <span>{isEn ? 'Checking Drive Index…' : '正在核對 Drive 索引…'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-extrabold text-[#B91C1C]">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">
                {isEn ? `${totalAnomalyCount} Alerts` : `共 ${totalAnomalyCount} 宗待處理`}
              </span>
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
          {anomalies.map((card) => {
            const isLoading = card.severity === 'loading';
            const isCritical = card.severity === 'critical';
            const isWarning = card.severity === 'warning';
            const isOk = card.severity === 'ok';

            const borderCls = isCritical
              ? 'border-[#FECACA] bg-[#FEF2F2]/60'
              : isWarning
                ? 'border-amber-300 bg-amber-50/50'
                : isOk
                  ? 'border-[#E4EBE6] bg-[#F9FBF9]'
                  : 'border-[#D2D9D4] bg-[#F9FBF9]';

            const badgeCls = isCritical
              ? 'border-[#FECACA] bg-white text-[#B91C1C]'
              : isWarning
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : isOk
                  ? 'border-[#B6D8C8] bg-[#EBF9F4] text-[#0D6731]'
                  : 'border-[#D2D9D4] bg-white text-[#58635B]';

            const titleText = isEn ? formatAnomalyTitleEn(card.id, card.title) : card.title;
            const summaryText = isEn ? formatAnomalySummaryEn(card) : card.summary;
            const targetText = isEn ? formatAnomalyTargetEn(card) : card.targetLabel;

            return (
              <div
                key={card.id}
                className={`flex min-w-0 flex-col justify-between gap-2 rounded-lg border p-3 ${borderCls}`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-xs font-extrabold text-[#0D253D] sm:text-sm">
                      {titleText}
                    </span>
                    <span
                      className={`tabular-nums shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-extrabold ${badgeCls}`}
                    >
                      {isLoading
                        ? isEn
                          ? 'Loading'
                          : '載入中'
                        : isEn
                          ? `${card.count}`
                          : `${card.count} 宗`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#58635B]">{summaryText}</p>

                  {card.sampleItems.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {card.sampleItems.map((sample) => (
                        <span
                          key={sample}
                          className="max-w-full truncate rounded border border-[#D2D9D4] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#1F2328]"
                        >
                          {sample}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end border-t border-[#E4EBE6]/80 pt-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleTriggerAnomalyJump(card)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-extrabold transition ${
                      isLoading
                        ? 'text-[#58635B] opacity-50 cursor-not-allowed'
                        : 'border border-[#D2D9D4] bg-white text-[#0D253D] hover:border-[#08872B] hover:bg-[#EBF9F4] hover:text-[#0D6731] cursor-pointer'
                    }`}
                  >
                    <span>{targetText}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
