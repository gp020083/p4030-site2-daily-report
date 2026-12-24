import type { DailyReportState, HistoryRecord } from '../types';

export type PipePileStatusKey =
  | 'Pipe Pending'
  | 'Pipe Setting Out'
  | 'Pipe Drilling In Progress'
  | 'Pipe Drilled - Pending Backfill'
  | 'Pipe Backfill Completed';

export interface PipePileRecord {
  id: string;
  wallType: string;
  section: string;
  size: string;
  spacing: number | null;
  minToe: number | null;
  designGl: number | null;
  minEmbed: number | null;
  reqLen: number | null;
  excavLevel: number | null;
  soDate: string;
  soInspector: string;
  soRfi: string;
  casingBreakdown: string;
  totalCasingLen: number | null;
  drillStart: string;
  drillEnd: string;
  casingTop: number | null;
  measuredDepth: number | null;
  casingToe: number | null;
  toeMeasDate: string;
  existingGl: number | null;
  asBuiltLen: number | null;
  installRfi: string;
  backfillDate: string;
  backfillRfi: string;
  excelStatus: string;
  remark: string;
  area: string;
  e: number | null;
  n: number | null;
  coordSource: string;
  cadAlias: string;
  aliases: string[];
  status: PipePileStatusKey;
  baseStatus: PipePileStatusKey;
  statusSource: string;
}

export interface PipePilesPayload {
  generatedAtHkt: string;
  sourceExcel: string;
  sourceCad: string;
  baselineDate: string;
  total: number;
  worked: number;
  statusCounts: Record<string, number>;
  areaCounts: Record<string, number>;
  piles: PipePileRecord[];
}

export interface PipeDailyInfo {
  date: string;
  source: '今日草稿' | '歷史日報';
  section: string;
  machine: string;
  depthText: string;
  mappedStatus: PipePileStatusKey;
}

export interface MergedPipePileRecord extends PipePileRecord {
  mergedStatus: PipePileStatusKey;
  upgradedByDaily: boolean;
  dailyInfo: PipeDailyInfo | null;
}

const GH_PAGES_PIPE_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-pipe-piles.json';

let cachedPipePayload: PipePilesPayload | null = null;

export const PIPE_STATUS_ORDER: Record<PipePileStatusKey, number> = {
  'Pipe Pending': 1,
  'Pipe Setting Out': 2,
  'Pipe Drilling In Progress': 3,
  'Pipe Drilled - Pending Backfill': 4,
  'Pipe Backfill Completed': 5,
};

export const PIPE_STATUS_LABEL_ZH: Record<PipePileStatusKey, string> = {
  'Pipe Pending': '待施工',
  'Pipe Setting Out': '已放樣',
  'Pipe Drilling In Progress': '鑽孔進行中',
  'Pipe Drilled - Pending Backfill': '已鑽待回填',
  'Pipe Backfill Completed': '已回填完成',
};

export const PIPE_STATUS_BADGE_CLS: Record<PipePileStatusKey, string> = {
  'Pipe Pending': 'border-slate-300 bg-slate-100 text-slate-700',
  'Pipe Setting Out': 'border-amber-300 bg-amber-100 text-amber-900',
  'Pipe Drilling In Progress': 'border-orange-300 bg-orange-100 text-orange-900',
  'Pipe Drilled - Pending Backfill': 'border-sky-300 bg-sky-100 text-sky-900',
  'Pipe Backfill Completed': 'border-emerald-300 bg-emerald-100 text-emerald-900',
};

export function normPipeId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^S2-/, '');
}

export async function loadPipePilesData(force = false): Promise<PipePilesPayload | null> {
  if (cachedPipePayload && !force) return cachedPipePayload;
  const ts = Date.now();
  const candidates = [`./site2-pipe-piles.json?_t=${ts}`, `${GH_PAGES_PIPE_URL}?_t=${ts}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = (await res.json()) as PipePilesPayload;
      if (json && Array.isArray(json.piles) && json.piles.length > 0) {
        cachedPipePayload = json;
        return json;
      }
    } catch {
      // try fallback URL
    }
  }
  return cachedPipePayload;
}

export function mergePipePilesWithDaily(
  records: PipePileRecord[],
  draft: DailyReportState,
  history: HistoryRecord[]
): MergedPipePileRecord[] {
  const aliasMap = new Map<string, string>();
  for (const r of records) {
    aliasMap.set(normPipeId(r.id), r.id);
    for (const al of r.aliases || []) {
      const k = normPipeId(al);
      if (k && !aliasMap.has(k)) aliasMap.set(k, r.id);
    }
  }

  const dailyById = new Map<string, PipeDailyInfo & { _key: string }>();

  const upsert = (
    rawId: string,
    mappedStatus: PipePileStatusKey,
    date: string,
    source: '今日草稿' | '歷史日報',
    section: string,
    machine: string,
    depthText: string
  ) => {
    const clean = normPipeId(rawId);
    const id = aliasMap.get(clean) || clean;
    if (!id.startsWith('PP')) return;
    const ord = PIPE_STATUS_ORDER[mappedStatus] || 0;
    const rank = source === '今日草稿' ? 2 : 1;
    const key = `${date}|${rank}|${String(ord).padStart(2, '0')}`;
    const cur = dailyById.get(id);
    if (!cur) {
      dailyById.set(id, { date, source, section, machine, depthText, mappedStatus, _key: key });
      return;
    }
    if (ord > (PIPE_STATUS_ORDER[cur.mappedStatus] || 0)) {
      cur.mappedStatus = mappedStatus;
    }
    if (key >= cur._key) {
      cur._key = key;
      cur.date = date;
      cur.source = source;
      cur.section = section;
      cur.machine = machine;
      cur.depthText = depthText;
    }
  };

  const scanReport = (rep: DailyReportState | undefined, source: '今日草稿' | '歷史日報') => {
    if (!rep || typeof rep !== 'object') return;
    const dt = String(rep.date || '').trim();
    for (const row of rep.pipeRows || []) {
      if (!row?.pileNo) continue;
      const stRaw = String(row.status || '').trim().toLowerCase();
      const isBackfilled = stRaw === 'backfilled' || stRaw === 'backfill' || stRaw === 'backfill_completed';
      const isCompleted = stRaw === 'completed' || stRaw === 'complete' || stRaw === 'drilling_complete';
      const mapped: PipePileStatusKey = isBackfilled
        ? 'Pipe Backfill Completed'
        : isCompleted
          ? 'Pipe Drilled - Pending Backfill'
          : 'Pipe Drilling In Progress';
      const toRaw = String(row.toDepth ?? '').trim();
      const dep = isBackfilled && !toRaw
        ? ''
        : row.fromDepth !== undefined || row.toDepth !== undefined
          ? `${String(row.fromDepth ?? '').trim()}-${toRaw}m`
          : '';
      upsert(row.pileNo, mapped, dt, source, isBackfilled ? '回填完成' : '鑽孔', String(row.machine || '').trim(), dep);
    }
    const bfTokens = String(rep.pipeBackfillPiles || '')
      .split(/[\s,;、/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const tok of bfTokens) {
      if (/^PP[A-D]\d{4}$/i.test(normPipeId(tok))) {
        upsert(tok, 'Pipe Backfill Completed', dt, source, '回填', '', '');
      }
    }
    for (const srow of rep.settingOutRows || []) {
      if (srow?.pileNo && normPipeId(srow.pileNo).startsWith('PP')) {
        upsert(srow.pileNo, 'Pipe Setting Out', dt, source, '放樣', '', '');
      }
    }
  };

  for (const h of history || []) {
    scanReport(h?.state, '歷史日報');
  }
  scanReport(draft, '今日草稿');

  return records.map((r) => {
    const di = dailyById.get(r.id) || null;
    const baseSt: PipePileStatusKey = PIPE_STATUS_ORDER[r.baseStatus] ? r.baseStatus : 'Pipe Pending';
    const mergedSt =
      di && PIPE_STATUS_ORDER[di.mappedStatus] > PIPE_STATUS_ORDER[baseSt] ? di.mappedStatus : baseSt;
    return {
      ...r,
      mergedStatus: mergedSt,
      upgradedByDaily: mergedSt !== baseSt,
      dailyInfo: di
        ? {
            date: di.date,
            source: di.source,
            section: di.section,
            machine: di.machine,
            depthText: di.depthText,
            mappedStatus: di.mappedStatus,
          }
        : null,
    };
  });
}
