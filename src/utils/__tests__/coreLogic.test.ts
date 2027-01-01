import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailyReportState, HPileStockItem, HistoryRecord, PileEntryRow } from '../../types';
import type { BcDailySyncSession } from '../../types/blowcount';
import type { SchedulePileItem } from '../../components/ScheduleHub';
import type { SiteDocsManifest, PileRecordsLinksPayload } from '../docsManifest';
import type { PipePileRecord } from '../pipePilesData';
import {
  buildQcMutualExclusionMap,
  buildSerialUsageMap,
  evaluateCutPileTopCutoff,
  findSerialConflicts,
  isSampleStockItem,
  type KnownSectionRecord,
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
import { buildGlobalSearchIndex, searchGlobalIndex } from '../globalSearchIndex';
import { compute14DayProductionTrend, computeEngineeringAnomalies } from '../opsAnalytics';
import { parseBatchSettingOut } from '../settingOutParser';
import {
  buildHistoricalDepthMap,
  reconcileSectionCarryover,
  resolvePreviousPileDepth,
} from '../depthCarryover';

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

function makeSchedulePile(overrides: Partial<SchedulePileItem> & { id: string }): SchedulePileItem {
  return {
    e: 830000,
    n: 832000,
    zone: 'A1',
    status: 'Pending',
    cutOff: 22.5,
    tfl: -1.5,
    estLen: 24,
    ...overrides,
  };
}

function makePipePile(overrides: Partial<PipePileRecord> & { id: string }): PipePileRecord {
  return {
    wallType: 'Pipe Pile Wall',
    section: '12.0',
    size: '273x10',
    spacing: 0.4,
    minToe: -2.0,
    designGl: 25.0,
    minEmbed: 3.0,
    reqLen: 27.0,
    excavLevel: 20.0,
    soDate: '',
    soInspector: '',
    soRfi: '',
    casingBreakdown: '',
    totalCasingLen: null,
    drillStart: '',
    drillEnd: '',
    casingTop: null,
    measuredDepth: null,
    casingToe: null,
    toeMeasDate: '',
    existingGl: 25.0,
    asBuiltLen: null,
    installRfi: '',
    backfillDate: '',
    backfillRfi: '',
    excelStatus: '',
    remark: '',
    area: 'Block B',
    e: 830100,
    n: 832100,
    coordSource: 'CAD',
    cadAlias: '',
    aliases: [],
    status: 'Pipe Pending',
    baseStatus: 'Pipe Pending',
    statusSource: 'excel',
    ...overrides,
  };
}

function makeElevMeta(overrides: Partial<PileElevationMeta> & { id: string }): PileElevationMeta {
  return {
    zone: 'A1',
    status: 'Pending',
    size: '305x305x223 UBP',
    cutOff: 22.0,
    tfl: -2.0,
    estLen: 24.0,
    bedrockCat: '-',
    shoe: 'N',
    gl: 25.0,
    actLen: null,
    pileTop: null,
    pileToe: null,
    drivenDepth: null,
    pbCat: '',
    pbDone: false,
    pbTent: null,
    pbAct: null,
    pfs: null,
    fs: null,
    ...overrides,
  };
}

describe('globalSearchIndex indexing, ranking, and permission scoping', () => {
  const sampleManifest: SiteDocsManifest = {
    generatedAtHkt: '2026-12-30 09:00',
    layoutPlans: [
      {
        id: 'layout-block-a',
        zone: 'Block A',
        title: 'Block A Pile Layout Plan',
        issueNo: 'Rev D',
        rev: 'D',
        date: '2026-12-01',
        drawingNo: 'CMT/S2/PIL/101',
        skRange: 'SK0108c',
        pages: 2,
        sizeBytes: 1024000,
        url: 'docs/layout-a.pdf',
        status: 'Submitted',
        sheets: [
          {
            sheetNo: 1,
            drawingNo: 'CMT/S2/PIL/101-1',
            rev: 'D',
            sk: 'SK0108c',
            date: '2026-12-01',
            pages: 1,
            sizeBytes: 512000,
            url: 'docs/layout-a-s1.pdf',
          },
        ],
      },
    ],
    pilingSchedules: [
      {
        id: 'piling-block-a',
        zone: 'Block A',
        title: 'Block A Piling Schedule',
        issueNo: 'Issue No. 35',
        rev: '35',
        date: '2026-12-01',
        pages: 4,
        sizeBytes: 2048000,
        url: 'docs/piling-a.pdf',
        status: 'Issued',
        skRange: 'SK0108c',
        sheets: [
          {
            sheetNo: 2,
            drawingNo: 'CMT/S2/SCH/A-02',
            rev: '35',
            sk: 'SK0108c',
            date: '2026-12-01',
            pages: 1,
            sizeBytes: 400000,
            url: 'docs/piling-a-s2.pdf',
          },
        ],
      },
    ],
    preboreSchedules: [
      {
        id: 'pb-block-a',
        zone: 'Block A & Podium',
        title: 'Block A Pre-boring Schedule',
        rev: 'Rev.7',
        date: '2026-12-10',
        pages: 2,
        sizeBytes: 900000,
        url: 'docs/prebore-a.pdf',
        status: 'Issued',
        note: 'Latest approved',
      },
    ],
  };

  it('classifies H-piles into asbuilt, prebore, and piling subtabs and matches section serials', () => {
    const schedules: SchedulePileItem[] = [
      makeSchedulePile({
        id: 'AP185',
        status: 'Final Set Completed',
        actLen: 24.5,
        sections: [{ sec: 'S1', serial: 'B0501', heat: 'HT-889' }],
      }),
      makeSchedulePile({
        id: 'AP200',
        pbCat: 'Refusal',
        pbTent: 18.5,
      }),
      makeSchedulePile({
        id: 'BP10',
        zone: 'B1',
      }),
    ];
    const docs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules,
      pipePiles: [],
      stockItems: [],
      history: [],
      docsManifest: null,
    });

    const ap185 = docs.find((d) => d.id === 'pile-AP185');
    const ap200 = docs.find((d) => d.id === 'pile-AP200');
    const bp10 = docs.find((d) => d.id === 'pile-BP10');
    expect(ap185?.scheduleSub).toBe('asbuilt');
    expect(ap200?.scheduleSub).toBe('prebore');
    expect(bp10?.scheduleSub).toBe('piling');

    const byHeat = searchGlobalIndex(docs, 'HT-889');
    expect(byHeat.some((d) => d.pileId === 'AP185')).toBe(true);
    const byPrefix = searchGlobalIndex(docs, 'S2-BP10');
    expect(byPrefix[0]?.pileId).toBe('BP10');
  });

  it('indexes Pipe Piles with cadAlias and aliases matching and pile-map URLs', () => {
    const pipePiles: PipePileRecord[] = [
      makePipePile({
        id: 'PPB0012',
        cadAlias: 'P-12A',
        aliases: ['PP-ALT-12'],
        area: 'Block B North',
        status: 'Pipe Backfill Completed',
        asBuiltLen: 26.25,
      }),
    ];
    const docs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles,
      stockItems: [],
      history: [],
      docsManifest: null,
    });

    const byAlias = searchGlobalIndex(docs, 'P-12A');
    expect(byAlias).toHaveLength(1);
    expect(byAlias[0].kind).toBe('pipe');
    expect(byAlias[0].scheduleSub).toBe('pipe');
    expect(byAlias[0].mapUrl).toBe('./pile-map.html?pile=PPB0012');

    const byAlt = searchGlobalIndex(docs, 'PP-ALT-12');
    expect(byAlt[0]?.pileId).toBe('PPB0012');
  });

  it('indexes H-Pile stock serials with heat, allocation, and sample badges', () => {
    const stockItems: HPileStockItem[] = [
      {
        serial: 'B0210',
        heat: 'H9012',
        lenM: 12.15,
        remark: 'Cut off spare',
        pileNo: 'AP185 S2',
        shoe: 'N',
        bitumenDate: '2026-12-10',
        shoeWeldDate: '',
      },
      {
        serial: 'A0045',
        heat: 'H7771',
        lenM: 10.0,
        remark: 'Sample bar',
        pileNo: '',
        shoe: 'N',
        bitumenDate: '',
        shoeWeldDate: '',
        isSample: true,
      },
    ];
    const docs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems,
      history: [],
      docsManifest: null,
    });

    const resSerial = searchGlobalIndex(docs, 'B0210');
    expect(resSerial[0]?.kind).toBe('stock');
    expect(resSerial[0]?.scheduleSub).toBe('stock');
    expect(resSerial[0]?.pileId).toBe('AP185 S2');

    const resSample = searchGlobalIndex(docs, 'H7771');
    expect(resSample[0]?.serialNo).toBe('A0045');
    expect(resSample[0]?.badge).toBe('樣本料');
  });

  it('indexes active non-empty draft and sorted history while skipping empty draft', () => {
    const emptyDraft = makeBaseDraft({ date: '2026-12-30' });
    const activeDraft = makeBaseDraft({
      date: '2026-12-30',
      drivenRows: [
        { id: 'd1', machine: 'PR06', pileNo: 'AP185', fromDepth: '0', toDepth: '12.5', status: 'progress' },
      ],
      remarks: 'Active site remark',
    });
    const history: HistoryRecord[] = [
      {
        savedAt: '2026-12-28T18:00:00Z',
        date: '2026-12-28',
        preview: 'AP100 0-10m',
        summary: { drivenM: 10, preboreM: 0, pipeM: 0, totalM: 10 },
        state: makeBaseDraft({ date: '2026-12-28', remarks: 'Old shift log' }),
      },
      {
        savedAt: '2026-12-29T18:00:00Z',
        date: '2026-12-29',
        preview: 'BP220 0-15m',
        summary: { drivenM: 0, preboreM: 15, pipeM: 0, totalM: 15 },
        state: makeBaseDraft({ date: '2026-12-29', remarks: 'Prebore completed' }),
      },
    ];

    const docsWithoutDraft = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems: [],
      history,
      currentDraft: emptyDraft,
      docsManifest: null,
    });
    expect(docsWithoutDraft.filter((d) => d.kind === 'history')).toHaveLength(2);

    const docsWithDraft = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems: [],
      history,
      currentDraft: activeDraft,
      docsManifest: null,
    });
    const histDocs = docsWithDraft.filter((d) => d.kind === 'history');
    expect(histDocs).toHaveLength(3);
    expect(histDocs[0].historyDate).toBe('2026-12-30');
    expect(histDocs[1].historyDate).toBe('2026-12-29');

    const draftHit = searchGlobalIndex(docsWithDraft, 'AP185');
    expect(draftHit.some((d) => d.id === 'history-draft-2026-12-30')).toBe(true);
  });

  it('indexes nested manifest sheets and ranks exact matches above substring matches', () => {
    const schedules: SchedulePileItem[] = [
      makeSchedulePile({ id: 'AP1850', zone: 'A2' }),
      makeSchedulePile({ id: 'AP185', zone: 'A1' }),
    ];
    const docs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules,
      pipePiles: [],
      stockItems: [],
      history: [],
      docsManifest: sampleManifest,
    });

    const sheetHit = searchGlobalIndex(docs, 'CMT/S2/SCH/A-02');
    expect(sheetHit).toHaveLength(1);
    expect(sheetHit[0].kind).toBe('doc');
    expect(sheetHit[0].docUrl).toBe('docs/piling-a-s2.pdf');

    const rankedPiles = searchGlobalIndex(docs, 'AP185');
    expect(rankedPiles[0].pileId).toBe('AP185');
    expect(rankedPiles[1].pileId).toBe('AP1850');

    const emptyDefaults = searchGlobalIndex(docs, '   ', 5);
    expect(emptyDefaults).toHaveLength(5);
    expect(emptyDefaults.every((d) => d.kind === 'module')).toBe(true);
  });

  it('strips private modules in isReadOnly and isColleagueMode while keeping them in private mode', () => {
    const privateDocs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems: [],
      history: [],
      docsManifest: null,
    });
    const privateIds = privateDocs.map((d) => d.id);
    expect(privateIds).toContain('mod-blowcount');
    expect(privateIds).toContain('mod-preborecalc');
    expect(privateIds).toContain('mod-colleague-inbox');

    const roDocs = buildGlobalSearchIndex({
      isReadOnly: true,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems: [],
      history: [],
      docsManifest: null,
    });
    const roIds = roDocs.map((d) => d.id);
    expect(roIds).not.toContain('mod-blowcount');
    expect(roIds).not.toContain('mod-preborecalc');
    expect(roIds).not.toContain('mod-colleague-inbox');

    const colDocs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: true,
      lang: 'zh',
      schedules: [],
      pipePiles: [],
      stockItems: [],
      history: [],
      docsManifest: null,
    });
    const colIds = colDocs.map((d) => d.id);
    expect(colIds).not.toContain('mod-blowcount');
    expect(colIds).not.toContain('mod-preborecalc');
    expect(colIds).not.toContain('mod-colleague-inbox');
  });

  it('sanitizes parentheses out of summaryText, title, subtitle and encodes mapUrl safely', () => {
    const docs = buildGlobalSearchIndex({
      isReadOnly: false,
      isColleagueMode: false,
      lang: 'zh',
      schedules: [
        makeSchedulePile({
          id: 'AP190',
          remark: '備註\uFF08含全形括號\uFF09及\u0028半形括號\u0029',
          pbCat: 'Refusal',
          pbAct: 14.5,
        }),
      ],
      pipePiles: [
        makePipePile({
          id: 'PPA1001',
          remark: '補灌\uFF08測試\uFF09',
        }),
      ],
      stockItems: [],
      history: [],
      docsManifest: sampleManifest,
    });

    const parensRe = /[()\uFF08\uFF09]/;
    for (const d of docs) {
      expect(d.title).not.toMatch(parensRe);
      expect(d.subtitle).not.toMatch(parensRe);
      expect(d.badge).not.toMatch(parensRe);
      if (d.summaryText) {
        expect(d.summaryText).not.toMatch(parensRe);
      }
      if (d.mapUrl) {
        expect(d.mapUrl).toMatch(/^\.\/pile-map\.html/);
      }
    }
  });
});

describe('opsAnalytics 14-day production trend and anomaly radar', () => {
  it('computes 14-day totals, active/14-day averages, and handles empty days', () => {
    const history: HistoryRecord[] = [
      {
        savedAt: '2026-12-20T18:00:00Z',
        date: '2026-12-20',
        preview: '',
        summary: { drivenM: 0, preboreM: 0, pipeM: 0, totalM: 0 },
        state: makeBaseDraft({
          date: '2026-12-20',
          drivenRows: [
            { id: 'd1', machine: 'PR06', pileNo: 'AP10', fromDepth: '0', toDepth: '14', status: 'progress' },
          ],
          preboreRows: [
            { id: 'pb1', machine: 'SC10', pileNo: 'AP11', fromDepth: '0', toDepth: '7', status: 'completed' },
          ],
        }),
      },
      {
        savedAt: '2026-12-29T18:00:00Z',
        date: '2026-12-29',
        preview: '',
        summary: { drivenM: 0, preboreM: 0, pipeM: 0, totalM: 0 },
        state: makeBaseDraft({
          date: '2026-12-29',
          pipeRows: [
            { id: 'pp1', machine: 'P15', pileNo: 'PPA1001', fromDepth: '0', toDepth: '7', status: 'completed' },
          ],
        }),
      },
    ];
    const emptyDraft = makeBaseDraft({ date: '2026-12-30' });
    const trend = compute14DayProductionTrend(history, emptyDraft, '2026-12-30');

    expect(trend.points).toHaveLength(14);
    expect(trend.points[0].date).toBe('2026-12-17');
    expect(trend.points[13].date).toBe('2026-12-30');
    expect(trend.points.filter((p) => !p.hasRecord)).toHaveLength(12);
    expect(trend.totalDrivenM).toBeCloseTo(14.0, 1);
    expect(trend.totalPreboreM).toBeCloseTo(7.0, 1);
    expect(trend.totalPipeM).toBeCloseTo(7.0, 1);
    expect(trend.grandTotalM).toBeCloseTo(28.0, 1);
    expect(trend.activeDays).toBe(2);
    expect(trend.avgActiveDayM).toBeCloseTo(14.0, 1);
    expect(trend.avg14DayM).toBeCloseTo(2.0, 1);
    expect(trend.maxDayM).toBeCloseTo(21.0, 1);
  });

  it('prefers non-empty currentDraft over same-date history and falls back when draft is empty', () => {
    const history: HistoryRecord[] = [
      {
        savedAt: '2026-12-30T10:00:00Z',
        date: '2026-12-30',
        preview: '',
        summary: { drivenM: 5, preboreM: 0, pipeM: 0, totalM: 5 },
        state: makeBaseDraft({
          date: '2026-12-30',
          drivenRows: [
            { id: 'h1', machine: 'PR06', pileNo: 'AP10', fromDepth: '0', toDepth: '5', status: 'progress' },
          ],
        }),
      },
    ];
    const activeDraft = makeBaseDraft({
      date: '2026-12-30',
      drivenRows: [
        { id: 'd1', machine: 'PR06', pileNo: 'AP10', fromDepth: '0', toDepth: '18', status: 'final_set' },
      ],
    });
    const trendActive = compute14DayProductionTrend(history, activeDraft, '2026-12-30');
    expect(trendActive.points[13].drivenM).toBeCloseTo(18.0, 1);

    const emptyDraft = makeBaseDraft({ date: '2026-12-30' });
    const trendFallback = compute14DayProductionTrend(history, emptyDraft, '2026-12-30');
    expect(trendFallback.points[13].drivenM).toBeCloseTo(5.0, 1);
  });

  it('detects below_cutoff anomalies via effectiveActLen head-cut and measured Pile Top Level', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      AP10: makeElevMeta({
        id: 'AP10',
        cutOff: 22.5,
        actLen: 24.0,
        pileToe: -1.0,
        pileTop: 23.0,
      }),
      BP20: makeElevMeta({
        id: 'BP20',
        cutOff: 23.0,
        actLen: 24.0,
        pileToe: -0.5,
        pileTop: 23.5,
      }),
    };
    const draft = makeBaseDraft({
      date: '2026-12-30',
      cutHPileRows: [
        {
          id: 'c1',
          sourceType: 'pile',
          sourcePileNo: 'AP10',
          sourceSection: 'S2',
          parentSerial: 'B0100',
          origLenM: '12.0',
          newSerial: 'B0100-A',
          cutLenM: '1.0',
          remainLenM: '11.0',
          targetPileNo: '',
        },
      ],
      pileTopLevelRows: [
        {
          id: 'tl1',
          type: 'driven',
          pileNo: 'BP20',
          topLevel: '+22.400',
          date: '2026-12-30',
        },
      ],
    });

    const cards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: [],
      pileElevationMap: elevMap,
      pileKnownSections: {},
      qcMap: new Map(),
      serialUsageMap: new Map(),
      pileRecordsLinks: { generatedAtHkt: '2026-12-30', piles: {} },
    });
    const belowCard = cards.find((c) => c.id === 'below_cutoff')!;
    expect(belowCard.severity).toBe('critical');
    expect(belowCard.count).toBe(2);
    expect(belowCard.sampleItems.join(' ')).toContain('AP10');
    expect(belowCard.sampleItems.join(' ')).toContain('BP20');
  });

  it('detects missing_shoe on Refusal bottom sections lacking shoe QC in stock and qcMap', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      AP68: makeElevMeta({
        id: 'AP68',
        pbCat: 'Refusal',
        sections: [{ sec: 'S1', serial: 'B0301', len: 12 }],
      }),
    };
    const draft = makeBaseDraft({ date: '2026-12-30' });
    const stock: HPileStockItem[] = [
      {
        serial: 'B0301',
        heat: 'H1',
        lenM: 12.0,
        remark: '',
        pileNo: 'AP68 S1',
        shoe: 'N',
        bitumenDate: '',
        shoeWeldDate: '',
      },
    ];
    const qcMap = buildQcMutualExclusionMap(stock, [], draft);

    const cards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: stock,
      pileElevationMap: elevMap,
      pileKnownSections: {},
      qcMap,
      serialUsageMap: new Map(),
      pileRecordsLinks: { generatedAtHkt: '2026-12-30', piles: {} },
    });
    const shoeCard = cards.find((c) => c.id === 'missing_shoe')!;
    expect(shoeCard.count).toBe(1);
    expect(shoeCard.severity).toBe('warning');
    expect(shoeCard.sampleItems[0]).toContain('AP68');
    expect(shoeCard.sampleItems[0]).toContain('B0301');
  });

  it('detects duplicate_serial across distinct piles while ignoring S1/S2 on the same pile', () => {
    const stock: HPileStockItem[] = [
      {
        serial: 'B0401',
        heat: 'H1',
        lenM: 12.0,
        remark: '',
        pileNo: 'AP193 S1',
        shoe: 'N',
        bitumenDate: '',
        shoeWeldDate: '',
      },
      {
        serial: 'B0501',
        heat: 'H2',
        lenM: 12.0,
        remark: '',
        pileNo: 'AP194 S1',
        shoe: 'N',
        bitumenDate: '',
        shoeWeldDate: '',
      },
    ];
    const draft = makeBaseDraft({
      drivenRows: [
        {
          id: 'r1',
          machine: 'PR06',
          pileNo: 'AP193',
          fromDepth: '0',
          toDepth: '12',
          status: 'progress',
          drivenSections: [{ id: 's1', sectionNo: 'S2', serialNo: 'B0401' }],
        },
        {
          id: 'r2',
          machine: 'EX05',
          pileNo: 'BP101',
          fromDepth: '0',
          toDepth: '12',
          status: 'progress',
          drivenSections: [{ id: 's2', sectionNo: 'S1', serialNo: 'B0501' }],
        },
      ],
    });
    const serialUsageMap = buildSerialUsageMap(stock, [], draft);

    const cards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: stock,
      pileElevationMap: {},
      pileKnownSections: {},
      qcMap: new Map(),
      serialUsageMap,
      pileRecordsLinks: { generatedAtHkt: '2026-12-30', piles: {} },
    });
    const dupCard = cards.find((c) => c.id === 'duplicate_serial')!;
    expect(dupCard.severity).toBe('critical');
    expect(dupCard.count).toBe(1);
    expect(dupCard.sampleItems[0]).toContain('B0501');
    expect(dupCard.sampleItems[0]).not.toContain('B0401');
  });

  it('guards loading state when pileRecordsLinks is null and flags missing Final Set Drive PDFs once loaded', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      AP10: makeElevMeta({ id: 'AP10', status: 'Final Set Completed' }),
      AP11: makeElevMeta({ id: 'AP11', status: 'Final Set Completed' }),
    };
    const draft = makeBaseDraft({
      drivenRows: [
        { id: 'd1', machine: 'PR06', pileNo: 'BP22', fromDepth: '10', toDepth: '20', status: 'final_set' },
      ],
    });

    const loadingCards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: [],
      pileElevationMap: elevMap,
      pileKnownSections: {},
      qcMap: new Map(),
      serialUsageMap: new Map(),
      pileRecordsLinks: null,
    });
    const loadingCard = loadingCards.find((c) => c.id === 'missing_final_set_pdf')!;
    expect(loadingCard.severity).toBe('loading');
    expect(loadingCard.count).toBe(0);

    const links: PileRecordsLinksPayload = {
      generatedAtHkt: '2026-12-30',
      piles: {
        AP10: {
          fs: [{ id: 'f1', name: 'AP10_FS.pdf', url: 'https://example.com/ap10', date: '2026-12-28', time: '14:00', label: 'FS' }],
        },
      },
    };
    const loadedCards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: [],
      pileElevationMap: elevMap,
      pileKnownSections: {},
      qcMap: new Map(),
      serialUsageMap: new Map(),
      pileRecordsLinks: links,
    });
    const fsCard = loadedCards.find((c) => c.id === 'missing_final_set_pdf')!;
    expect(fsCard.severity).toBe('warning');
    expect(fsCard.count).toBe(2);
    expect(fsCard.sampleItems).toEqual(['AP11', 'BP22']);
  });

  it('returns clean ok state with zero count across all 4 anomaly cards when no issues exist', () => {
    const elevMap: Record<string, PileElevationMeta> = {
      AP68: makeElevMeta({
        id: 'AP68',
        status: 'Final Set Completed',
        cutOff: 22.0,
        actLen: 24.5,
        pileToe: -1.5,
        pileTop: 23.0,
        pbCat: 'Refusal',
        sections: [{ sec: 'S1', serial: 'B0601', len: 12 }],
      }),
    };
    const stock: HPileStockItem[] = [
      {
        serial: 'B0601',
        heat: 'H1',
        lenM: 12.0,
        remark: '',
        pileNo: 'AP68 S1',
        shoe: 'Y',
        bitumenDate: '',
        shoeWeldDate: '2026-12-20',
      },
    ];
    const draft = makeBaseDraft();
    const knownSections: Record<string, KnownSectionRecord[]> = {
      AP68: [{ sec: 'S1', serial: 'B0601', source: '總表' }],
    };
    const cards = computeEngineeringAnomalies({
      currentDraft: draft,
      history: [],
      stockItems: stock,
      pileElevationMap: elevMap,
      pileKnownSections: knownSections,
      qcMap: buildQcMutualExclusionMap(stock, [], draft),
      serialUsageMap: buildSerialUsageMap(stock, [], draft),
      pileRecordsLinks: {
        generatedAtHkt: '2026-12-30',
        piles: {
          AP68: {
            fs: [{ id: 'f1', name: 'AP68_FS.pdf', url: 'https://example.com/ap68', date: '2026-12-29', time: '16:00', label: 'FS' }],
          },
        },
      },
    });

    expect(cards).toHaveLength(4);
    for (const c of cards) {
      expect(c.count).toBe(0);
      expect(c.severity).toBe('ok');
    }
  });
});

describe('settingOutParser mixed GL formats and batch parsing', () => {
  it('parses mixed GL notations and comma-separated pile-only batches', () => {
    const raw = [
      '1. S2-AP185 GL：+25.733',
      'BP20 GL: 24.5mPD',
      'CP12 −1.25',
      'AP10, AP11、BP12; PPA1001',
    ].join('\n');
    const res = parseBatchSettingOut(raw, 'driven');
    expect(res.invalidLines).toHaveLength(0);
    expect(res.duplicateCount).toBe(0);
    expect(res.entries).toHaveLength(7);
    expect(res.entries[0]).toMatchObject({ pileNo: 'AP185', gl: '+25.733' });
    expect(res.entries[1]).toMatchObject({ pileNo: 'BP20', gl: '+24.500' });
    expect(res.entries[2]).toMatchObject({ pileNo: 'CP12', gl: '-1.250' });
    expect(res.entries.slice(3).map((e) => [e.pileNo, e.gl])).toEqual([
      ['AP10', ''],
      ['AP11', ''],
      ['BP12', ''],
      ['PPA1001', ''],
    ]);
  });

  it('overrides duplicate piles with newer GL and collects invalid lines', () => {
    const raw = [
      'AP185 +25.10',
      'AP185 GL=+25.420',
      'INVALID_TOKEN_LINE',
      'AP185 garbage gl text',
    ].join('\n');
    const res = parseBatchSettingOut(raw, 'prebore');
    expect(res.duplicateCount).toBe(1);
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].gl).toBe('+25.420');
    expect(res.invalidLines).toEqual(['INVALID_TOKEN_LINE', 'AP185 garbage gl text']);
  });
});

describe('depthCarryover historical map, chaining, and manual edit preservation', () => {
  it('builds historical depth map strictly before currentDate and resolves same-day rows first', () => {
    const history: HistoryRecord[] = [
      {
        savedAt: '2026-12-20T18:00:00Z',
        date: '2026-12-20',
        preview: '',
        summary: { drivenM: 10, preboreM: 0, pipeM: 0, totalM: 10 },
        state: makeBaseDraft({
          date: '2026-12-20',
          drivenRows: [
            { id: 'h1', machine: 'PR06', pileNo: 'AP185', fromDepth: '0', toDepth: '10.5', status: 'progress' },
            { id: 'h2', machine: 'PR06', pileNo: 'AP186', fromDepth: '12', toDepth: '8', status: 'progress' },
          ],
        }),
      },
      {
        savedAt: '2026-12-30T18:00:00Z',
        date: '2026-12-30',
        preview: '',
        summary: { drivenM: 5, preboreM: 0, pipeM: 0, totalM: 5 },
        state: makeBaseDraft({
          date: '2026-12-30',
          drivenRows: [
            { id: 'h3', machine: 'PR06', pileNo: 'AP185', fromDepth: '10.5', toDepth: '20.0', status: 'progress' },
          ],
        }),
      },
    ];
    const histMap = buildHistoricalDepthMap(history, '2026-12-30', 'driven');
    expect(histMap['AP185']?.toDepth).toBe('10.5');
    expect(histMap['AP186']).toBeUndefined();

    const sameDayRows: PileEntryRow[] = [
      { id: 'r1', machine: 'EX05', pileNo: 'AP185', fromDepth: '10.5', toDepth: '15.2', status: 'progress' },
      { id: 'r2', machine: 'PR06', pileNo: 'AP185', fromDepth: '', toDepth: '', status: 'progress' },
    ];
    const prev = resolvePreviousPileDepth('AP185', 'driven', 1, sameDayRows, histMap, '2026-12-30');
    expect(prev?.source).toBe('same_day');
    expect(prev?.toDepth).toBe('15.2');
  });

  it('reconciles same-day chaining while preserving manual fromDepth edits and resetting cleared pile numbers', () => {
    const histMap = buildHistoricalDepthMap(
      [
        {
          savedAt: '2026-12-28T18:00:00Z',
          date: '2026-12-28',
          preview: '',
          summary: { drivenM: 8, preboreM: 0, pipeM: 0, totalM: 8 },
          state: makeBaseDraft({
            date: '2026-12-28',
            drivenRows: [
              { id: 'h1', machine: 'PR06', pileNo: 'AP185', fromDepth: '0', toDepth: '8.0', status: 'progress' },
            ],
          }),
        },
      ],
      '2026-12-30',
      'driven'
    );

    const rows: PileEntryRow[] = [
      {
        id: 'row-1',
        machine: 'EX05',
        pileNo: 'AP185',
        fromDepth: '0',
        toDepth: '13.5',
        status: 'progress',
        fromAutoFilled: true,
      },
      {
        id: 'row-2',
        machine: 'PR06',
        pileNo: 'AP185',
        fromDepth: '14',
        toDepth: '18.0',
        status: 'progress',
        fromAutoFilled: false,
      },
      {
        id: 'row-3',
        machine: 'PR06',
        pileNo: 'AP185',
        fromDepth: '0',
        toDepth: '',
        status: 'progress',
        fromAutoFilled: true,
      },
      {
        id: 'row-4',
        machine: 'PR06',
        pileNo: '',
        fromDepth: '8.0',
        toDepth: '',
        status: 'progress',
        fromAutoFilled: true,
      },
    ];

    const reconciled = reconcileSectionCarryover(rows, 'driven', histMap, '2026-12-30', 'row-1');
    expect(reconciled[0].fromDepth).toBe('8');
    expect(reconciled[0].fromAutoFilled).toBe(true);
    expect(reconciled[1].fromDepth).toBe('14');
    expect(reconciled[1].fromAutoFilled).toBe(false);
    expect(reconciled[2].fromDepth).toBe('18');
    expect(reconciled[2].fromAutoFilled).toBe(true);
    expect(reconciled[3].fromDepth).toBe('0');
  });
});
