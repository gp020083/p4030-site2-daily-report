import type { DrivenSectionEntry, PileStatus } from '../types';

export type RowMode = 'hammer' | 'vibratory' | 'prebore';

export interface SectionEntry {
  idx: number;
  serialNo: string;
  length: string;
  drivenDepth: string;
  fromRef?: boolean;
  refSerialNo?: string;
  refLength?: number | null;
  cmtSerialNo?: string;
  cmtLength?: number | null;
}

export interface DepthRow {
  depth: string;
  blows: number;
  plant: string;
  drop: string;
  date: string;
  time: string;
  mode: RowMode;
}

export interface SetMemo {
  stage: '' | 'Pre-Final Set' | 'Final Set';
  date: string;
  time: string;
  hammerWeight: string;
  dropHeight: string;
  cpCq: string;
  set10Blows: string;
  grossLength: string;
  embeddedLength: string;
  remarks: string;
}

export interface PileRecord {
  pileNo: string;
  block: string;
  pileSize: string;
  projectNo: string;
  bdRef: string;
  groundLevel: string;
  cutOffLevel: string;
  commencementDate: string;
  completionDate: string;
  sections: SectionEntry[];
  rows: Record<string, DepthRow>;
  setMemo: SetMemo;
  updatedAt: number;
  deviceLabel?: string;
}

export interface BcMaterialInfo {
  serial: string;
  lenM: number | null;
  origLenM?: number | null;
  isSample?: boolean;
  isOffcut?: boolean;
  isCutParent?: boolean;
  heat?: string;
  usedPile?: string;
  hasShoe?: boolean;
  hasBitumen?: boolean;
  note?: string;
}

export interface BcPileSectionRef {
  idx: number;
  serial: string;
  lenM: number | null;
  source: string;
  date?: string;
}

export interface BcPileDailyEntry {
  date: string;
  machine: string;
  fromDepth: string;
  toDepth: string;
  status: string;
  source: '今日草稿' | '歷史日報';
}

export interface BcArchivedPdfLink {
  name: string;
  label: string;
  url: string;
}

export interface BcPileReference {
  pileNo: string;
  block: 'Block A' | 'Block B' | 'Podium' | '';
  zone: string;
  status: string;
  pileSize: string;
  cutOffLevel: number | null;
  tfl: number | null;
  groundLevel: number | null;
  glSource: 'Daily' | 'Summary' | '';
  pbCat: string;
  pbDone: boolean;
  pbTent: number | null;
  pbAct: number | null;
  drivenDepth: number | null;
  actLen: number | null;
  shoe: string;
  commencementDate: string;
  sections: BcPileSectionRef[];
  dailyEntries: BcPileDailyEntry[];
  archivedPdfLinks: BcArchivedPdfLink[];
}

export interface BcDailySyncSession {
  pileNo: string;
  date: string;
  machine: string;
  fullPlant: string;
  fromDepth: string;
  toDepth: string;
  totalBlows: number;
  hasVib: boolean;
  status: PileStatus;
  sections: DrivenSectionEntry[];
}

export interface CloudPileIndexItem {
  pileNo: string;
  block: string;
  updatedAt: number;
  commencementDate: string;
  latestDate: string;
  maxDepth: number;
  totalBlows: number;
  sectionsCount: number;
  hasSetMemo: boolean;
  deviceLabel?: string;
  activeDates?: string[];
}

export const DEFAULT_BC_MACHINES: string[] = [
  'EX05',
  'PR06 / HH-05A',
  'DH01 + DH01a - 16T',
  'DH02 + DH02a - 16T',
];

export const DROP_HEIGHTS: string[] = [
  '0.1m', '0.2m', '0.3m', '0.4m', '0.5m', '0.6m', '0.7m', '0.8m',
  '0.9m', '1.0m', '1.1m', '1.2m', '1.3m', '1.4m', '1.5m', '1.6m',
  '1.8m', '2.0m', '2.2m', '2.4m', '2.6m',
];

export const ALL_DEPTHS: string[] = Array.from({ length: 132 }, (_, i) => ((i + 1) * 0.5).toFixed(1));
