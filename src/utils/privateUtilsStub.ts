import type {
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
  PileEntryRow,
} from '../types';
import type {
  BcDailySyncSession,
  BcMaterialInfo,
  BcPileReference,
  PileRecord,
} from '../types/blowcount';
import type { ScheduleSubTab } from '../components/ScheduleHub';
import type { PileRecordsLinksPayload } from './docsManifest';
import type {
  KnownSectionRecord,
  PileElevationMeta,
  QcStatusRecord,
  SerialUsageRecord,
} from './hpileStock';

export interface DailyTrendPoint {
  date: string;
  shortLabel: string;
  drivenM: number;
  preboreM: number;
  pipeM: number;
  totalM: number;
  hasRecord: boolean;
}

export interface ProductionTrend14DaySummary {
  points: DailyTrendPoint[];
  totalDrivenM: number;
  totalPreboreM: number;
  totalPipeM: number;
  grandTotalM: number;
  activeDays: number;
  avgActiveDayM: number;
  avg14DayM: number;
  maxDayM: number;
}

export type AnomalyRuleId =
  | 'below_cutoff'
  | 'missing_shoe'
  | 'duplicate_serial'
  | 'missing_final_set_pdf';

export interface EngineeringAnomalyCard {
  id: AnomalyRuleId;
  title: string;
  count: number;
  severity: 'critical' | 'warning' | 'ok' | 'loading';
  summary: string;
  sampleItems: string[];
  targetLabel: string;
  targetSubTab?: ScheduleSubTab;
  focusId?: string;
}

export function toDailyMachineCode(_plant: string): string {
  return '';
}

export function toBlowcountPlantName(_shortCode: string, _machines: string[]): string {
  return '';
}

export function buildBlowcountMaterialMap(
  _stockItems: HPileStockItem[],
  _history: HistoryRecord[],
  _currentDraft: DailyReportState,
  _qcMap?: Map<string, QcStatusRecord>,
  _serialUsageMap?: Map<string, SerialUsageRecord[]>
): Record<string, BcMaterialInfo> {
  return {};
}

export function buildBlowcountReferenceMap(
  _pileElevationMap: Record<string, PileElevationMeta>,
  _pileKnownSections: Record<string, KnownSectionRecord[]>,
  _materialMap: Record<string, BcMaterialInfo>,
  _history: HistoryRecord[],
  _currentDraft: DailyReportState,
  _pileRecordsLinks?: PileRecordsLinksPayload | null
): Record<string, BcPileReference> {
  return {};
}

export function extractDailySessionsFromPileRecord(
  _record: PileRecord,
  _targetDate: string,
  _materialMap: Record<string, BcMaterialInfo>,
  _pileKnownSections: Record<string, KnownSectionRecord[]>,
  _stockItems: HPileStockItem[]
): BcDailySyncSession[] {
  return [];
}

export function mergeBlowcountSessionsIntoDrivenRows(
  existingRows: PileEntryRow[],
  _sessions: BcDailySyncSession[]
): {
  nextRows: PileEntryRow[];
  addedCount: number;
  updatedCount: number;
  filledSectionsCount: number;
  machinesToRegister: string[];
} {
  return {
    nextRows: existingRows,
    addedCount: 0,
    updatedCount: 0,
    filledSectionsCount: 0,
    machinesToRegister: [],
  };
}

export function compute14DayProductionTrend(
  _history: HistoryRecord[],
  _currentDraft: DailyReportState,
  _anchorDate?: string
): ProductionTrend14DaySummary {
  return {
    points: [],
    totalDrivenM: 0,
    totalPreboreM: 0,
    totalPipeM: 0,
    grandTotalM: 0,
    activeDays: 0,
    avgActiveDayM: 0,
    avg14DayM: 0,
    maxDayM: 0,
  };
}

export function computeEngineeringAnomalies(_input: {
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  stockItems: HPileStockItem[];
  pileElevationMap: Record<string, PileElevationMeta>;
  pileKnownSections: Record<string, KnownSectionRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  serialUsageMap: Map<string, SerialUsageRecord[]>;
  pileRecordsLinks: PileRecordsLinksPayload | null;
}): EngineeringAnomalyCard[] {
  return [];
}
