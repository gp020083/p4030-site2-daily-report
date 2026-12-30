import type {
  BitumenBevelEntry,
  CutHPileEntry,
  DailyReportState,
  PileEntryRow,
  PileShoeEntry,
  PileTopLevelEntry,
  SettingOutEntry,
  SplicingNdtEntry,
} from '../types';

export interface ColleagueSubmissionSummary {
  drivenM: number;
  preboreM: number;
  pipeM: number;
  totalM: number;
  drivenRows: number;
  preboreRows: number;
  pipeRows: number;
  predrillRows: number;
  settingOutRows: number;
  splicingNdtRows: number;
  qcRows: number;
  cutRows: number;
  topLevelRows?: number;
}

export interface ColleagueSubmissionIndexItem {
  id: string;
  status: 'pending' | 'adopted' | 'dismissed';
  author: string;
  note: string;
  date: string;
  submittedAt: number;
  submittedAtHkt: string;
  reviewedAtHkt?: string;
  summary: Partial<ColleagueSubmissionSummary>;
}

export interface ColleagueSubmissionDetail extends ColleagueSubmissionIndexItem {
  preview: string;
  draft: DailyReportState;
}

function normPile(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/^S2-/, '');
}

function normMachine(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function normSerial(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

function mergePileRows(existing: PileEntryRow[], incoming: PileEntryRow[]): { rows: PileEntryRow[]; added: number } {
  const out = [...existing];
  const seen = new Set(
    existing.map((r) => `${normMachine(r.machine)}|${normPile(r.pileNo)}|${String(r.fromDepth || '').trim()}|${String(r.toDepth || '').trim()}`)
  );
  let added = 0;
  for (const r of incoming) {
    const key = `${normMachine(r.machine)}|${normPile(r.pileNo)}|${String(r.fromDepth || '').trim()}|${String(r.toDepth || '').trim()}`;
    if (!normPile(r.pileNo) && !String(r.toDepth || '').trim()) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...r, id: `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` });
    added += 1;
  }
  return { rows: out, added };
}

function mergeByKey<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  keyFn: (it: T) => string
): { rows: T[]; added: number } {
  const out = [...existing];
  const seen = new Set(existing.map(keyFn));
  let added = 0;
  for (const it of incoming) {
    const k = keyFn(it);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ ...it, id: `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` });
    added += 1;
  }
  return { rows: out, added };
}

/** Merge a colleague submission draft into Ben's current draft without overwriting existing entries. */
export function mergeColleagueSubmissionIntoDraft(
  baseDraft: DailyReportState,
  incomingDraft: DailyReportState
): { nextDraft: DailyReportState; addedTotal: number } {
  const d = mergePileRows(baseDraft.drivenRows || [], incomingDraft.drivenRows || []);
  const pb = mergePileRows(baseDraft.preboreRows || [], incomingDraft.preboreRows || []);
  const pp = mergePileRows(baseDraft.pipeRows || [], incomingDraft.pipeRows || []);
  const pd = mergePileRows(baseDraft.predrillRows || [], incomingDraft.predrillRows || []);

  const so = mergeByKey<SettingOutEntry>(
    baseDraft.settingOutRows || [],
    incomingDraft.settingOutRows || [],
    (r) => `${r.type}|${normPile(r.pileNo)}`
  );
  const sn = mergeByKey<SplicingNdtEntry>(
    baseDraft.splicingNdtRows || [],
    incomingDraft.splicingNdtRows || [],
    (r) => `${normPile(r.pileNo)}|${r.joint}|${r.action}|${normSerial(r.serialNo)}`
  );
  const bb = mergeByKey<BitumenBevelEntry>(
    baseDraft.bitumenBevelRows || [],
    incomingDraft.bitumenBevelRows || [],
    (r) => normSerial(r.serialNo)
  );
  const ps = mergeByKey<PileShoeEntry>(
    baseDraft.pileShoeRows || [],
    incomingDraft.pileShoeRows || [],
    (r) => normSerial(r.serialNo)
  );
  const cut = mergeByKey<CutHPileEntry>(
    baseDraft.cutHPileRows || [],
    incomingDraft.cutHPileRows || [],
    (r) => `${normSerial(r.parentSerial)}|${normSerial(r.newSerial)}|${String(r.cutLenM || '').trim()}`
  );
  const tl = mergeByKey<PileTopLevelEntry>(
    baseDraft.pileTopLevelRows || [],
    incomingDraft.pileTopLevelRows || [],
    (r) => `${r.type}|${normPile(r.pileNo)}|${String(r.date || '').trim()}|${String(r.topLevel || '').trim()}`
  );

  // Merge backfill pipe pile list
  const backfillSet = new Set(
    String(baseDraft.pipeBackfillPiles || '')
      .split(/[\s,，、;/]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
  let backfillAdded = 0;
  for (const s of String(incomingDraft.pipeBackfillPiles || '').split(/[\s,，、;/]+/)) {
    const clean = s.trim().toUpperCase();
    if (clean && !backfillSet.has(clean)) {
      backfillSet.add(clean);
      backfillAdded += 1;
    }
  }

  const baseRemarks = String(baseDraft.remarks || '').trim();
  const incRemarks = String(incomingDraft.remarks || '').trim();
  const nextRemarks =
    incRemarks && !baseRemarks.includes(incRemarks)
      ? baseRemarks
        ? `${baseRemarks}\n${incRemarks}`
        : incRemarks
      : baseRemarks;

  const addedTotal =
    d.added + pb.added + pp.added + pd.added + so.added + sn.added + bb.added + ps.added + cut.added + tl.added + backfillAdded;

  return {
    addedTotal,
    nextDraft: {
      ...baseDraft,
      drivenRows: d.rows,
      preboreRows: pb.rows,
      pipeRows: pp.rows,
      predrillRows: pd.rows,
      settingOutRows: so.rows,
      splicingNdtRows: sn.rows,
      bitumenBevelRows: bb.rows,
      pileShoeRows: ps.rows,
      cutHPileRows: cut.rows,
      pileTopLevelRows: tl.rows,
      pipeBackfillPiles: Array.from(backfillSet).join(', '),
      remarks: nextRemarks,
      includePredrill: baseDraft.includePredrill || pd.rows.length > 0,
    },
  };
}
