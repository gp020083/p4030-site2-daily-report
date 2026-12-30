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

export type PileTopLevelType = 'driven' | 'pipe';

export interface PileTopLevelEntry {
  id: string;
  type: PileTopLevelType;
  pileNo: string;
  topLevel: string;
  date: string;
  remark?: string;
}

export interface DrivenSectionEntry {
  id: string;
  sectionNo: 'S1' | 'S2' | 'S3' | 'S4' | '';
  serialNo: string;
}

export interface PileEntryRow {
  id: string;
  machine: string;
  pileNo: string;
  fromDepth: string;
  toDepth: string;
  status: PileStatus;
  fromAutoFilled?: boolean;
  sectionsAutoFilled?: boolean;
  sectionNo?: 'S1' | 'S2' | 'S3' | 'S4' | '';
  serialNo?: string;
  drivenSections?: DrivenSectionEntry[];
}

export type JointNo = 'J1' | 'J2' | 'J3';
export type SplicingAction = 'spliced' | 'ndt_pass' | 'spliced_and_ndt_pass';

export interface SplicingNdtEntry {
  id: string;
  pileNo: string;
  joint: JointNo;
  serialNo: string;
  welderNo: string;
  action: SplicingAction;
  remark?: string;
}

// Keep legacy union values for backward compatibility with stored history; UI always writes 'both'.
export type BitumenCheckScope = 'both' | 'bitumen' | 'bevel';

export interface BitumenBevelEntry {
  id: string;
  serialNo: string;
  scope: BitumenCheckScope;
  remark?: string;
}

export interface PileShoeEntry {
  id: string;
  serialNo: string;
  remark?: string;
}

export interface CutHPileEntry {
  id: string;
  sourceType?: 'stock' | 'pile';
  sourcePileNo?: string;
  sourceSection?: string;
  parentSerial: string;
  origLenM: string;
  newSerial: string;
  cutLenM: string;
  remainLenM: string;
  targetPileNo: string;
  remark?: string;
}

export interface HPileStockItem {
  serial: string;
  heat: string;
  lenM: number | null;
  remark: string;
  pileNo: string;
  shoe: string;
  bitumenDate: string;
  shoeWeldDate: string;
  isSample?: boolean;
  sampleCutM?: number;
  origLenM?: number | null;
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
  showQcInWhatsApp?: boolean;
  showTopLevelInWhatsApp?: boolean;
  baselines: BaselineCounts;
  drivenRows: PileEntryRow[];
  preboreRows: PileEntryRow[];
  pipeRows: PileEntryRow[];
  pipeBackfillPiles: string;
  pileTopLevelRows?: PileTopLevelEntry[];
  settingOutRows?: SettingOutEntry[];
  splicingNdtRows?: SplicingNdtEntry[];
  bitumenBevelRows?: BitumenBevelEntry[];
  pileShoeRows?: PileShoeEntry[];
  cutHPileRows?: CutHPileEntry[];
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
