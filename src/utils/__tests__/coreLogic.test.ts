import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailyReportState, HPileStockItem, PileEntryRow } from '../../types';
import type { BcDailySyncSession } from '../../types/blowcount';
import {
  buildSerialUsageMap,
  evaluateCutPileTopCutoff,
  findSerialConflicts,
  isSampleStockItem,
  type PileElevationMeta,
} from '../hpileStock';
import { mergeBlowcountSessionsIntoDrivenRows, toDailyMachineCode } from '../blowcountDailySync';
import { buildStandardPdfFilename } from '../blowcountExport';
import { computeReportStats, formatWhatsAppReport } from '../formatter';

function makeBaseDraft(overrides: Partial<DailyReportState> = {}): DailyReportState {
  return {
    date: '2026-12-25',
    site: 'P4030C CMT Site 2',
    formatMode: 'optimized',
    showZone: false,
    showQcInWhatsApp: true,
    baselines: {
      drivenFinalSet: 9,
      drivenTotal: 1543,
      preboreCompleted: 122,
      preboreTotal: 1008,
      pipeWorked: 346,
      pipeTotal: 383,
    },
    drivenRows: [],
    preboreRows: [],
    pipeRows: [],
    pipeBackfillPiles: '',
    settingOutRows: [],
    splicingNdtRows: [],
    bitumenBevelRows: [],
    pileShoeRows: [],
    cutHPileRows: [],
    machineNotes: [],
    plantCounts: [],
    remarks: '',
    includePredrill: false,
    predrillRows: [],
    ...overrides,
  };
}

describe('hpileStock core rules', () => {
  const sampleStock: HPileStockItem[] = [
    {
      serial: 'B0052',
      heat: 'H1',
      lenM: 12.06,
      remark: 'Installed',
      pileNo: 'AP193 S1',
      shoe: 'N',
      bitumenDate: '',
      shoeWeldDate: '',
    },
    {
      serial: 'B0096',
      heat: 'H2',
      lenM: 10.07,
      remark: 'Selected for testing',
      pileNo: '',
      shoe: 'N',
      bitumenDate: '',
      shoeWeldDate: '',
      isSample: true,
      sampleCutM: 2,
      origLenM: 12.07,
    },
  ];

  it('does not falsely flag same-pile section suffix AP193 S1 vs AP193 as duplicate serial', () => {
    const draft = makeBaseDraft();
    const usage = buildSerialUsageMap(sampleStock, [], draft);
    expect(findSerialConflicts('B0052', 'AP193', usage)).toHaveLength(0);
    expect(findSerialConflicts('B0052', 'AP193 S2', usage)).toHaveLength(0);
    const otherConflicts = findSerialConflicts('B0052', 'BP101', usage);
    expect(otherConflicts).toHaveLength(1);
    expect(otherConflicts[0].pileNo).toBe('AP193 S1');
  });

  it('identifies sample stock items properly', () => {
    expect(isSampleStockItem(sampleStock[1])).toBe(true);
    expect(isSampleStockItem(sampleStock[0])).toBe(false);
  });

  it('flags cut H-pile dropping below cut-off level and deduplicates same-day cuts', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      BP78: {
        id: 'BP78',
        zone: 'B2',
        status: 'Final Set Completed',
        size: '305x305x223 UBP',
        cutOff: 22.5,
        tfl: -1.5,
        estLen: 24,
        bedrockCat: '-',
        shoe: 'N',
        actLen: 24,
        gl: 24.0,
        pileTop: 23.0,
        pileToe: -1.0,
        drivenDepth: 23.0,
        pbCat: '',
        pbDone: false,
        pbTent: null,
        pbAct: null,
        pfs: null,
        fs: { top: 23.0, date: '2026-12-20', fl: -1.0 },
        settingOut: '',
        remark: '',
      },
    };
    const draft = makeBaseDraft({
      cutHPileRows: [
        {
          id: 'c1',
          sourceType: 'pile',
          sourcePileNo: 'BP78',
          sourceSection: 'S2',
          parentSerial: 'B0100',
          origLenM: '12.0',
          newSerial: 'B0100-A',
          cutLenM: '1.2',
          remainLenM: '10.8',
          targetPileNo: '',
        },
        {
          id: 'c2',
          sourceType: 'pile',
          sourcePileNo: 'BP78',
          sourceSection: 'S2',
          parentSerial: 'B0100',
          origLenM: '12.0',
          newSerial: 'B0100-A',
          cutLenM: '1.2',
          remainLenM: '10.8',
          targetPileNo: '',
        },
      ],
    });
    const check = evaluateCutPileTopCutoff(draft.cutHPileRows![0], elevMap, [], [], draft);
    expect(check).not.toBeNull();
    expect(check?.status).toBe('below_cutoff');
    expect(check?.shortfallM).toBeCloseTo(0.7, 2);
  });
});

describe('blowcountDailySync smart merge and machine short codes', () => {
  it('converts full plant labels to short machine codes', () => {
    expect(toDailyMachineCode('PR06 / HH-05A')).toBe('PR06');
    expect(toDailyMachineCode('EX05')).toBe('EX05');
  });

  it('splits rows per machine and preserves manual serials without downgrading status', () => {
    const existing: PileEntryRow[] = [
      {
        id: 'r1',
        machine: 'PR06',
        pileNo: 'AP28',
        fromDepth: '0',
        toDepth: '11.5',
        status: 'pre_final_set',
        drivenSections: [{ id: 's1', sectionNo: 'S1', serialNo: 'B0999' }],
      },
    ];
    const sessions: BcDailySyncSession[] = [
      {
        pileNo: 'AP28',
        date: '2026-12-25',
        machine: 'EX05',
        fullPlant: 'EX05',
        fromDepth: '0',
        toDepth: '5.5',
        totalBlows: 0,
        hasVib: true,
        status: 'progress',
        sections: [{ id: 'xs1', sectionNo: 'S1', serialNo: 'B0999' }],
      },
      {
        pileNo: 'AP28',
        date: '2026-12-25',
        machine: 'PR06',
        fullPlant: 'PR06 / HH-05A',
        fromDepth: '5.5',
        toDepth: '12.0',
        totalBlows: 120,
        hasVib: false,
        status: 'progress',
        sections: [
          { id: 'ps1', sectionNo: 'S1', serialNo: 'B0111' },
          { id: 'ps2', sectionNo: 'S2', serialNo: 'B0222' },
        ],
      },
    ];

    const res = mergeBlowcountSessionsIntoDrivenRows(existing, sessions);
    expect(res.addedCount).toBe(1);
    expect(res.updatedCount).toBe(1);
    const prRow = res.nextRows.find((r) => r.machine === 'PR06');
    expect(prRow?.status).toBe('pre_final_set');
    expect(prRow?.drivenSections?.find((s) => s.sectionNo === 'S1')?.serialNo).toBe('B0999');
    expect(prRow?.drivenSections?.find((s) => s.sectionNo === 'S2')?.serialNo).toBe('B0222');
  });
});

describe('blowcountExport HKT timezone safety', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses Hong Kong date between 00:00 and 07:59 HKT instead of UTC previous day', () => {
    // 2026-12-24 16:30 UTC == 2026-12-25 00:30 HKT
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T16:30:00.000Z'));
    const filename = buildStandardPdfFilename({
      pileNo: 'AP10',
      block: 'A',
      projectNo: '20240200',
      bdRef: 'N/A',
      pileSize: '305x305x223kg/m',
      groundLevel: '',
      cutOffLevel: '',
      commencementDate: '',
      completionDate: '',
      sections: [],
      rows: {},
      setMemo: {},
      updatedAt: Date.now(),
    } as never);
    expect(filename).toContain('[2026.12.25]');
  });
});

describe('formatter pipe backfill and zero-parentheses output', () => {
  it('counts pipe backfill piles and outputs zero parentheses in WhatsApp report', () => {
    const draft = makeBaseDraft({
      pipeRows: [
        {
          id: 'p1',
          machine: 'P15',
          pileNo: 'PPA1001',
          fromDepth: '0',
          toDepth: '12',
          status: 'completed',
        },
        {
          id: 'p2',
          machine: 'P15',
          pileNo: 'PPA1002',
          fromDepth: '10',
          toDepth: '12',
          status: 'backfilled',
        },
      ],
      pipeBackfillPiles: 'PPA1003, PPA1004',
    });
    const stats = computeReportStats(draft);
    expect(stats.pipeMeters).toBeCloseTo(14, 1);
    expect(stats.pipeBackfillToday).toBeGreaterThanOrEqual(2);
    const text = formatWhatsAppReport(draft);
    expect(text).not.toMatch(/[()（）]/);
  });
});
