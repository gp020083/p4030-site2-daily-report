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
import { mergeColleagueSubmissionIntoDraft } from '../colleagueMerge';
import { apiFetch } from '../gasApi';
import {
  collectPileTopLevelHistory,
  parseBatchPileTopLevel,
  sumPostMeasureCutM,
} from '../pileTopLevelParser';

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

describe('colleague draft isolation and merge rules', () => {
  it('merges colleague entries without dropping existing rows and deduplicates repeats', () => {
    const base = makeBaseDraft({
      drivenRows: [
        { id: 'd1', machine: 'EX05', pileNo: 'AP10', fromDepth: '0', toDepth: '6', status: 'progress' },
      ],
      pipeBackfillPiles: 'PPA1001',
      remarks: '原有備註',
    });
    const incoming = makeBaseDraft({
      drivenRows: [
        { id: 'd2', machine: 'EX05', pileNo: 'AP10', fromDepth: '0', toDepth: '6', status: 'progress' },
        { id: 'd3', machine: 'PR06', pileNo: 'BP20', fromDepth: '0', toDepth: '12', status: 'pre_final_set' },
      ],
      pipeBackfillPiles: 'PPA1001, PPA1002',
      remarks: '同事備註',
    });
    const merged = mergeColleagueSubmissionIntoDraft(base, incoming);
    expect(merged.nextDraft.drivenRows).toHaveLength(2);
    expect(merged.nextDraft.pipeBackfillPiles).toContain('PPA1002');
    expect(merged.nextDraft.remarks).toContain('原有備註');
    expect(merged.nextDraft.remarks).toContain('同事備註');
    expect(merged.addedTotal).toBe(2);
  });

  it('blocks colleague mode writes to main daily database endpoint', async () => {
    vi.stubEnv('VITE_COLLEAGUE_DRAFT', '1');
    try {
      const res = await apiFetch('/api/daily-sync', {
        method: 'PUT',
        body: JSON.stringify({ draft: makeBaseDraft(), updatedAt: Date.now() }),
      });
      expect(res.status).toBe(403);
      expect(res.ok).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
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

describe('pileTopLevelParser history and toggle rules', () => {
  it('parses mixed formats, keeps multiple dates or levels per pile, and deduplicates exact repeats', () => {
    const raw = [
      'AP185 Top：+25.420',
      'AP185 +24.900 2026-12-28 斬樁頭後',
      'AP185 Top：+25.420',
      'PPA2027 26.150 29/12/2026',
    ].join('\n');
    const res = parseBatchPileTopLevel(raw, 'driven', '2026-12-30');
    expect(res.invalidLines).toHaveLength(0);
    expect(res.duplicateCount).toBe(1);
    expect(res.entries).toHaveLength(3);
    expect(res.entries.filter((e) => e.pileNo === 'AP185')).toHaveLength(2);
    expect(res.entries[2].date).toBe('2026-12-29');
    expect(res.warnings).toHaveLength(1);
  });

  it('retains all older Top Level records across history and draft sorted newest first', () => {
    const hist = [
      {
        savedAt: '2026-12-20T09:00:00Z',
        date: '2026-12-20',
        preview: '',
        summary: { drivenM: 0, preboreM: 0, pipeM: 0, totalM: 0 },
        state: makeBaseDraft({
          date: '2026-12-20',
          pileTopLevelRows: [
            { id: 't1', type: 'driven', pileNo: 'AP185', topLevel: '+26.100', date: '2026-12-20' },
          ],
        }),
      },
      {
        savedAt: '2026-12-25T09:00:00Z',
        date: '2026-12-25',
        preview: '',
        summary: { drivenM: 0, preboreM: 0, pipeM: 0, totalM: 0 },
        state: makeBaseDraft({
          date: '2026-12-25',
          pileTopLevelRows: [
            { id: 't2', type: 'driven', pileNo: 'AP185', topLevel: '+25.420', date: '2026-12-25' },
          ],
        }),
      },
    ];
    const draft = makeBaseDraft({
      date: '2026-12-25',
      pileTopLevelRows: [
        { id: 't3', type: 'driven', pileNo: 'AP185', topLevel: '+25.420', date: '2026-12-25' },
        { id: 't4', type: 'driven', pileNo: 'AP185', topLevel: '+24.800', date: '2026-12-30', remark: '斬頭後' },
      ],
    });
    const map = collectPileTopLevelHistory(draft, hist);
    expect(map.AP185).toHaveLength(3);
    expect(map.AP185[0].topLevelText).toBe('+24.800');
    expect(map.AP185[1].topLevelText).toBe('+25.420');
    expect(map.AP185[2].topLevelText).toBe('+26.100');
  });

  it('omits Pile Top Level from WhatsApp report by default and emits zero-parentheses text when enabled', () => {
    const draft = makeBaseDraft({
      showTopLevelInWhatsApp: false,
      pileTopLevelRows: [
        { id: 'tl1', type: 'driven', pileNo: 'AP185', topLevel: '+25.420', date: '2026-12-30', remark: '覆測' },
        { id: 'tl2', type: 'pipe', pileNo: 'PPA2027', topLevel: '+26.150', date: '2026-12-30' },
      ],
    });
    expect(formatWhatsAppReport(draft)).not.toContain('Pile Top Level');
    const enabledText = formatWhatsAppReport({ ...draft, showTopLevelInWhatsApp: true });
    expect(enabledText).toContain('Pile Top Level');
    expect(enabledText).toContain('+25.420 mPD');
    expect(enabledText).toContain('+26.150 mPD');
    expect(enabledText).not.toMatch(/[()（）]/);
  });

  it('merges colleague Pile Top Level entries while preserving older dates', () => {
    const base = makeBaseDraft({
      pileTopLevelRows: [
        { id: 'b1', type: 'driven', pileNo: 'AP185', topLevel: '+26.000', date: '2026-12-20' },
      ],
    });
    const inc = makeBaseDraft({
      pileTopLevelRows: [
        { id: 'i1', type: 'driven', pileNo: 'AP185', topLevel: '+26.000', date: '2026-12-20' },
        { id: 'i2', type: 'driven', pileNo: 'AP185', topLevel: '+25.300', date: '2026-12-30' },
      ],
    });
    const res = mergeColleagueSubmissionIntoDraft(base, inc);
    expect(res.nextDraft.pileTopLevelRows).toHaveLength(2);
    expect(res.addedTotal).toBe(1);
  });

  it('parses attached CTL, PTL, and TL prefixes without spaces like PPA2008 CTL+27.19', () => {
    const raw = [
      'PPA2008 CTL+27.19',
      'PPA2010 CTL+27.33',
      'PPA2012 CTL+27.26',
      'AP185 PTL+25.42',
      'AP185 TL-1.20',
      'PPA2015 CTL:27.10mPD 30/12/2026',
    ].join('\n');
    const ppRes = parseBatchPileTopLevel(raw, 'pipe', '2026-12-30');
    expect(ppRes.invalidLines).toHaveLength(0);
    expect(ppRes.entries).toHaveLength(6);
    expect(ppRes.entries[0].pileNo).toBe('PPA2008');
    expect(ppRes.entries[0].topLevel).toBe('+27.190');
    expect(ppRes.entries[1].topLevel).toBe('+27.330');
    expect(ppRes.entries[2].topLevel).toBe('+27.260');
    expect(ppRes.entries[3].topLevel).toBe('+25.420');
    expect(ppRes.entries[4].topLevel).toBe('-1.200');
    expect(ppRes.entries[5].topLevel).toBe('+27.100');
  });

  it('deducts post-measurement cuts accurately while skipping older or post-cut remarked cuts', () => {
    const cuts = [
      { date: '2026-12-20', parentSerial: 'B0010', newSerial: 'B0010-A', cutLenM: 0.5 },
      { date: '2026-12-25', parentSerial: 'B0011', newSerial: 'B0011-A', cutLenM: 0.8 },
      { date: '2026-12-30', parentSerial: 'B0012', newSerial: 'B0012-A', cutLenM: 1.1 },
      { date: '2026-12-30', parentSerial: 'B0012', newSerial: 'B0012-A', cutLenM: 1.1 },
    ];
    expect(sumPostMeasureCutM(cuts, '2026-12-25', '')).toBeCloseTo(1.9, 2);
    expect(sumPostMeasureCutM(cuts, '2026-12-25', '斬頭後')).toBeCloseTo(1.1, 2);
    expect(sumPostMeasureCutM(cuts, '2026-12-30', '斬頭後覆測')).toBeCloseTo(0, 2);
  });

  it('uses latest measured Pile Top Level in evaluateCutPileTopCutoff and alerts below cut-off', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      BP88: {
        id: 'BP88',
        zone: 'B2',
        status: 'Final Set Completed',
        size: '305x305x223 UBP',
        cutOff: 23.0,
        tfl: -1.5,
        estLen: 24,
        bedrockCat: '-',
        shoe: 'N',
        actLen: 24,
        gl: 24.5,
        pileTop: 24.5,
        pileToe: -1.0,
        drivenDepth: 23.5,
        pbCat: '',
        pbDone: false,
        pbTent: null,
        pbAct: null,
        pfs: null,
        fs: { top: 24.5, date: '2026-12-15', fl: -1.0 },
        settingOut: '',
        remark: '',
      },
    };
    const hist = [
      {
        savedAt: '2026-12-25T10:00:00Z',
        date: '2026-12-25',
        preview: '',
        summary: { drivenM: 0, preboreM: 0, pipeM: 0, totalM: 0 },
        state: makeBaseDraft({
          date: '2026-12-25',
          pileTopLevelRows: [
            { id: 'm1', type: 'driven', pileNo: 'BP88', topLevel: '+23.500', date: '2026-12-25' },
          ],
        }),
      },
    ];
    const draft = makeBaseDraft({
      date: '2026-12-30',
      cutHPileRows: [
        {
          id: 'c9',
          sourceType: 'pile',
          sourcePileNo: 'BP88',
          sourceSection: 'S2',
          parentSerial: 'B0200',
          origLenM: '12.0',
          newSerial: 'B0200-A',
          cutLenM: '0.8',
          remainLenM: '11.2',
          targetPileNo: '',
        },
      ],
    });
    const res = evaluateCutPileTopCutoff(draft.cutHPileRows![0], elevMap, [], hist, draft);
    expect(res).not.toBeNull();
    expect(res?.levelSource).toBe('實測');
    expect(res?.preCutTop).toBeCloseTo(23.5, 3);
    expect(res?.postCutTop).toBeCloseTo(22.7, 3);
    expect(res?.status).toBe('below_cutoff');
    expect(res?.shortfallM).toBeCloseTo(0.3, 2);
  });
});
