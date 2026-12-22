import type { BaselineCounts } from './data/site2Piles';

export type SectionKey = 'driven' | 'prebore' | 'pipe' | 'predrill';

export type CustomMachinesMap = Record<SectionKey, string[]>;

export type PileStatus = 'progress' | 'pre_final_set' | 'final_set' | 'completed' | 'backfilled';

export type FormatMode = 'optimized' | 'classic';

export type SettingOutType = 'prebore' | 'driven';

export interface SettingOutEntry {
  id: string;
  type: SettingOutType;
  pileNo: string;
  gl: string;
}

export interface PileEntryRow {
  id: string;
  machine: string;
  pileNo: string;
  fromDepth: string;
  toDepth: string;
  status: PileStatus;
  fromAutoFilled?: boolean;
}

export interface MachineIdleNote {
  id: string;
  section: 'driven' | 'prebore' | 'pipe';
  machine: string;
  note: string;
}

export interface PlantCountEntry {
  category: string;
  count: number;
  codes: string[];
}

export type CustomPlantCatalog = Record<string, string[]>;

export interface DailyReportState {
  date: string;
  site: string;
  formatMode: FormatMode;
  showZone?: boolean;
  baselines: BaselineCounts;
  drivenRows: PileEntryRow[];
  preboreRows: PileEntryRow[];
  pipeRows: PileEntryRow[];
  pipeBackfillPiles: string;
  settingOutRows?: SettingOutEntry[];
  machineNotes: MachineIdleNote[];
  plantCounts?: PlantCountEntry[];
  remarks: string;
  includePredrill: boolean;
  predrillRows: PileEntryRow[];
}

export interface HistoryRecord {
  savedAt: string;
  date: string;
  state: DailyReportState;
  preview: string;
  summary: {
    drivenM: number;
    preboreM: number;
    pipeM: number;
    totalM: number;
  };
}

export interface BlowcountSuggestion {
  id: string;
  pileNo: string;
  date: string;
  machine?: string;
  fromDepth?: string | number;
  toDepth?: string | number;
  totalBlows?: number;
  status?: PileStatus | string;
  note?: string;
  remarks?: string;
}

export interface BlowcountSuggestionsPayload {
  generatedAtHkt?: string;
  sourcePulledAt?: string;
  suggestions: BlowcountSuggestion[];
  savedAt?: string;
}
