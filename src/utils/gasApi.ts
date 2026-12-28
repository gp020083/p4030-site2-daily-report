const BRIDGE_URL =
  'https://script.google.com/macros/s/AKfycbx-bA8p5j4GPS-30Tfh59TFfSJfzyCxB4_TDJyS7Vu39LLAJVUOyHzCd-ld3psjKXLf2Q/exec';
const BRIDGE_SECRET = 'p4030-gdrive-db-2026';
const STATE_KEY = 'p4030-site2-daily-state.json';
const SUGGESTIONS_KEY = 'p4030-site2-bc-suggestions.json';
const BASELINE_KEY = 'p4030-site2-summary-baseline.json';
const PILE_RECORDS_LINKS_KEY = 'p4030-site2-pile-records-links.json';
const BC_INDEX_KEY = 'blowcount/index.json';
const BC_PILE_LIST_PREFIX = 'blowcount/piles';
const BC_PILE_PREFIX = 'blowcount/piles/';
const COLLEAGUE_INDEX_KEY = 'colleague-daily/index.json';
const COLLEAGUE_SUB_PREFIX = 'colleague-daily/submissions/';
const MAX_COLLEAGUE_SUBMISSIONS = 80;
const MACHINE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,15}$/;
const MACHINE_SECTIONS = ['driven', 'prebore', 'pipe', 'predrill'] as const;

interface GasRunBridge {
  withSuccessHandler: (cb: (res: unknown) => void) => GasRunBridge;
  withFailureHandler: (cb: (err: unknown) => void) => GasRunBridge;
  apiRequest?: (route: string, method: string, bodyJson: string | null) => void;
  getPileMapHtml?: () => void;
}

export interface ApiFetchResponse {
  ok: boolean;
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: () => Promise<any>;
  text: () => Promise<string>;
}

/** Return true when running inside a Google Apps Script HtmlService frame. */
export function isGasHosted(): boolean {
  if (typeof window === 'undefined') return false;
  const g = (window as unknown as { google?: { script?: { run?: GasRunBridge } } }).google;
  return Boolean(g?.script?.run && typeof g.script.run.apiRequest === 'function');
}

/** Return true on the isolated colleague draft submission portal. */
export function isColleagueDraftHost(): boolean {
  if (import.meta.env.VITE_COLLEAGUE_DRAFT === '1') return true;
  if (typeof window === 'undefined') return false;
  try {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('daily-colleague')) return true;
    if (new URLSearchParams(window.location.search).get('mode') === 'colleague') return true;
  } catch {
    // ignore restricted URL access
  }
  return false;
}

/** Return true on public view-only hosts such as Vercel or explicit readonly builds. */
export function isReadOnlyPortalHost(): boolean {
  if (isColleagueDraftHost()) return false;
  if (import.meta.env.VITE_READONLY_PORTAL === '1') return true;
  if (typeof window === 'undefined') return false;
  try {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('vercel.app')) return true;
    if (new URLSearchParams(window.location.search).get('readonly') === '1') return true;
  } catch {
    // ignore restricted URL access
  }
  return false;
}

function hasServerApiHost(): boolean {
  if (isReadOnlyPortalHost() || isColleagueDraftHost()) return false;
  if (typeof window === 'undefined') return true;
  const h = window.location.hostname;
  const port = window.location.port;
  const pathname = window.location.pathname || '';
  if (port === '8788' || pathname.startsWith('/p4030-site2-daily-report')) return false;
  return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.pages.dev');
}

function makeJsonResponse(payload: unknown, status = 200): ApiFetchResponse {
  const textVal = typeof payload === 'string' ? payload : JSON.stringify(payload ?? null);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => textVal,
  };
}

async function readBridgeJson(key: string): Promise<unknown> {
  const target = `${BRIDGE_URL}?action=read&key=${encodeURIComponent(key)}&secret=${encodeURIComponent(BRIDGE_SECRET)}&_t=${Date.now()}`;
  const res = await fetch(target, { method: 'GET', redirect: 'follow', cache: 'no-store' });
  const json = (await res.json()) as { ok?: boolean; data?: unknown; error?: string };
  if (!res.ok || !json?.ok) throw new Error(json?.error || `Drive read HTTP ${res.status}`);
  return json.data ?? null;
}

async function writeBridgeJson(key: string, data: unknown): Promise<void> {
  const res = await fetch(BRIDGE_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: BRIDGE_SECRET, action: 'write', key, data }),
  });
  const json = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !json?.ok) throw new Error(json?.error || `Drive write HTTP ${res.status}`);
}

async function listBridgeJson(prefix: string): Promise<Record<string, Record<string, unknown>>> {
  const target = `${BRIDGE_URL}?action=listJson&prefix=${encodeURIComponent(prefix)}&secret=${encodeURIComponent(BRIDGE_SECRET)}&_t=${Date.now()}`;
  const res = await fetch(target, { method: 'GET', redirect: 'follow', cache: 'no-store' });
  const json = (await res.json()) as { ok?: boolean; records?: Record<string, Record<string, unknown>>; error?: string };
  if (!res.ok || !json?.ok) throw new Error(json?.error || `Drive list HTTP ${res.status}`);
  return json.records && typeof json.records === 'object' ? json.records : {};
}

async function deleteBridgeJson(key: string): Promise<void> {
  const res = await fetch(BRIDGE_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: BRIDGE_SECRET, action: 'delete', key }),
  });
  const json = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !json?.ok) throw new Error(json?.error || `Drive delete HTTP ${res.status}`);
}

function sanitizeBcPileNo(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/^S2-/, '').replace(/[^A-Z0-9_-]/g, '');
}

function summarizeBcRecord(record: Record<string, unknown>): Record<string, unknown> {
  const rowsObj = record.rows && typeof record.rows === 'object' ? (record.rows as Record<string, Record<string, unknown>>) : {};
  let maxDepth = 0;
  let totalBlows = 0;
  let earliestDate = String(record.commencementDate || '');
  let latestDate = String(record.completionDate || '');
  const dateSet = new Set<string>();
  if (record.commencementDate) dateSet.add(String(record.commencementDate).slice(0, 10));
  if (record.completionDate) dateSet.add(String(record.completionDate).slice(0, 10));
  const setMemo = record.setMemo as Record<string, unknown> | undefined;
  if (setMemo?.date) dateSet.add(String(setMemo.date).slice(0, 10));

  for (const r of Object.values(rowsObj)) {
    if (!r) continue;
    const d = parseFloat(String(r.depth ?? ''));
    const hasActivity = (Number(r.blows) || 0) > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
    if (!hasActivity) continue;
    if (Number.isFinite(d) && d > maxDepth) maxDepth = d;
    totalBlows += Number(r.blows) || 0;
    if (r.date) {
      const dt = String(r.date).slice(0, 10);
      dateSet.add(dt);
      if (!earliestDate || String(r.date) < earliestDate) earliestDate = String(r.date);
      if (!latestDate || String(r.date) > latestDate) latestDate = String(r.date);
    }
  }

  const sections = Array.isArray(record.sections) ? (record.sections as Array<Record<string, unknown>>) : [];
  const sectionsCount = sections.filter((s) => s && (s.serialNo || parseFloat(String(s.length ?? '0')) > 0)).length;

  return {
    pileNo: record.pileNo,
    block: record.block || '',
    updatedAt: Number(record.updatedAt) || Date.now(),
    commencementDate: earliestDate,
    latestDate,
    maxDepth,
    totalBlows,
    sectionsCount,
    hasSetMemo: Boolean(setMemo?.stage || setMemo?.set10Blows),
    deviceLabel: record.deviceLabel || '',
    activeDates: Array.from(dateSet).filter((dt) => /^\d{4}-\d{2}-\d{2}$/.test(dt)).sort(),
  };
}

function hasDraftRows(draft: Record<string, unknown> | undefined): boolean {
  if (!draft || typeof draft !== 'object') return false;
  const hasPlantCounts =
    Array.isArray(draft.plantCounts) &&
    draft.plantCounts.some((p) => {
      if (!p || typeof p !== 'object') return false;
      const obj = p as Record<string, unknown>;
      return (Number(obj.count) || 0) > 0 || (Array.isArray(obj.codes) && obj.codes.length > 0);
    });
  return Boolean(
    (Array.isArray(draft.drivenRows) && draft.drivenRows.length > 0) ||
      (Array.isArray(draft.preboreRows) && draft.preboreRows.length > 0) ||
      (Array.isArray(draft.pipeRows) && draft.pipeRows.length > 0) ||
      (Array.isArray(draft.predrillRows) && draft.predrillRows.length > 0) ||
      (Array.isArray(draft.settingOutRows) && draft.settingOutRows.length > 0) ||
      (Array.isArray(draft.splicingNdtRows) && draft.splicingNdtRows.length > 0) ||
      (Array.isArray(draft.bitumenBevelRows) && draft.bitumenBevelRows.length > 0) ||
      (Array.isArray(draft.pileShoeRows) && draft.pileShoeRows.length > 0) ||
      (Array.isArray(draft.cutHPileRows) && draft.cutHPileRows.length > 0) ||
      (Array.isArray(draft.machineNotes) && draft.machineNotes.length > 0) ||
      hasPlantCounts ||
      String(draft.remarks || '').trim() ||
      String(draft.pipeBackfillPiles || '').trim()
  );
}

function hasReportContent(draft: Record<string, unknown> | undefined, history: unknown): boolean {
  return (Array.isArray(history) && history.length > 0) || hasDraftRows(draft);
}

function normalizeCustomMachines(raw: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = { driven: [], prebore: [], pipe: [], predrill: [] };
  if (!raw || typeof raw !== 'object') return result;
  const obj = raw as Record<string, unknown>;
  for (const sec of MACHINE_SECTIONS) {
    const list = Array.isArray(obj[sec]) ? obj[sec] : [];
    const seen = new Set<string>();
    for (const item of list) {
      const code = String(item || '').trim().toUpperCase();
      if (!code || !MACHINE_CODE_RE.test(code) || seen.has(code)) continue;
      seen.add(code);
      result[sec].push(code);
    }
  }
  return result;
}

async function directBridgeFetch(input: string, init?: RequestInit): Promise<ApiFetchResponse> {
  const qIdx = input.indexOf('?');
  const path = qIdx >= 0 ? input.slice(0, qIdx) : input;
  const params = new URLSearchParams(qIdx >= 0 ? input.slice(qIdx + 1) : '');
  const method = String(init?.method || 'GET').toUpperCase();
  const body =
    typeof init?.body === 'string' && init.body
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : null;

  try {
    if (isReadOnlyPortalHost() && method !== 'GET') {
      return makeJsonResponse({ ok: false, error: 'Read-only portal mode blocks writes' }, 403);
    }
    if (isColleagueDraftHost() && method !== 'GET' && path !== '/api/colleague-submissions') {
      return makeJsonResponse({ ok: false, error: 'Colleague draft mode blocks main database writes' }, 403);
    }
    if (path === '/api/colleague-submissions') {
      if (method === 'GET') {
        const subId = String(params.get('id') || '').trim();
        if (subId) {
          if (subId.includes('/') || subId.includes('..')) {
            return makeJsonResponse({ ok: false, error: 'Invalid submission id' }, 400);
          }
          const detail = await readBridgeJson(`${COLLEAGUE_SUB_PREFIX}${subId}.json`).catch(() => null);
          if (!detail) return makeJsonResponse({ ok: false, error: 'Submission not found' }, 404);
          return makeJsonResponse({ ok: true, storage: 'gdrive', submission: detail });
        }
        const rawIdx = (await readBridgeJson(COLLEAGUE_INDEX_KEY).catch(() => null)) as {
          updatedAtHkt?: string;
          submissions?: unknown[];
        } | null;
        const submissions = Array.isArray(rawIdx?.submissions) ? rawIdx!.submissions : [];
        return makeJsonResponse({
          ok: true,
          storage: 'gdrive',
          updatedAtHkt: rawIdx?.updatedAtHkt || '',
          submissions,
        });
      }
      if (method === 'POST') {
        if (!body || !body.draft || typeof body.draft !== 'object') {
          return makeJsonResponse({ ok: false, error: 'Invalid submission payload' }, 400);
        }
        const author = String(body.author || '').trim().slice(0, 40) || '同事';
        const note = String(body.note || '').trim().slice(0, 300);
        const draftObj = body.draft as Record<string, unknown>;
        const dateStr = String(draftObj.date || '').slice(0, 10);
        const ts = Date.now();
        const rand = Math.random().toString(36).slice(2, 8);
        const subId = `sub_${dateStr.replace(/-/g, '') || 'nodate'}_${ts}_${rand}`;
        const submittedAtHkt = new Date(ts).toLocaleString('zh-HK', {
          timeZone: 'Asia/Hong_Kong',
          hour12: false,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
        const fullSub = {
          id: subId,
          status: 'pending',
          author,
          note,
          date: dateStr,
          submittedAt: ts,
          submittedAtHkt,
          summary: body.summary || {},
          preview: String(body.preview || ''),
          draft: draftObj,
        };
        await writeBridgeJson(`${COLLEAGUE_SUB_PREFIX}${subId}.json`, fullSub);
        const rawIdx = ((await readBridgeJson(COLLEAGUE_INDEX_KEY).catch(() => null)) || {}) as {
          submissions?: Array<Record<string, unknown>>;
        };
        const list = Array.isArray(rawIdx.submissions)
          ? rawIdx.submissions.filter((x) => x && x.id !== subId)
          : [];
        list.unshift({
          id: subId,
          status: 'pending',
          author,
          note,
          date: dateStr,
          submittedAt: ts,
          submittedAtHkt,
          summary: body.summary || {},
        });
        await writeBridgeJson(COLLEAGUE_INDEX_KEY, {
          updatedAtHkt: submittedAtHkt,
          submissions: list.slice(0, MAX_COLLEAGUE_SUBMISSIONS),
        });
        return makeJsonResponse({ ok: true, storage: 'gdrive', submission: fullSub });
      }
      if (isColleagueDraftHost()) {
        return makeJsonResponse({ ok: false, error: 'Colleague draft mode cannot review or delete submissions' }, 403);
      }
      if (method === 'PUT') {
        const subId = String(body?.id || '').trim();
        const nextStatus = String(body?.status || '').trim();
        if (!subId || !['pending', 'adopted', 'dismissed'].includes(nextStatus)) {
          return makeJsonResponse({ ok: false, error: 'Invalid status update' }, 400);
        }
        const reviewedAtHkt = new Date().toLocaleString('zh-HK', {
          timeZone: 'Asia/Hong_Kong',
          hour12: false,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
        const rawIdx = ((await readBridgeJson(COLLEAGUE_INDEX_KEY).catch(() => null)) || {}) as {
          submissions?: Array<Record<string, unknown>>;
        };
        const list = Array.isArray(rawIdx.submissions) ? rawIdx.submissions : [];
        const updatedList = list.map((it) =>
          it && it.id === subId ? { ...it, status: nextStatus, reviewedAtHkt } : it
        );
        await writeBridgeJson(COLLEAGUE_INDEX_KEY, {
          updatedAtHkt: reviewedAtHkt,
          submissions: updatedList,
        });
        const detail = (await readBridgeJson(`${COLLEAGUE_SUB_PREFIX}${subId}.json`).catch(() => null)) as Record<
          string,
          unknown
        > | null;
        if (detail) {
          await writeBridgeJson(`${COLLEAGUE_SUB_PREFIX}${subId}.json`, {
            ...detail,
            status: nextStatus,
            reviewedAtHkt,
          });
        }
        return makeJsonResponse({ ok: true, storage: 'gdrive', id: subId, status: nextStatus, submissions: updatedList });
      }
      if (method === 'DELETE') {
        const subId = String(params.get('id') || body?.id || '').trim();
        if (!subId || subId.includes('/') || subId.includes('..')) {
          return makeJsonResponse({ ok: false, error: 'Missing submission id' }, 400);
        }
        await deleteBridgeJson(`${COLLEAGUE_SUB_PREFIX}${subId}.json`).catch(() => undefined);
        const rawIdx = ((await readBridgeJson(COLLEAGUE_INDEX_KEY).catch(() => null)) || {}) as {
          submissions?: Array<Record<string, unknown>>;
        };
        const list = Array.isArray(rawIdx.submissions)
          ? rawIdx.submissions.filter((it) => it && it.id !== subId)
          : [];
        await writeBridgeJson(COLLEAGUE_INDEX_KEY, {
          updatedAtHkt: new Date().toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false }),
          submissions: list,
        });
        return makeJsonResponse({ ok: true, storage: 'gdrive', deleted: subId, submissions: list });
      }
    }
    if (path === '/api/daily-sync') {
      if (method === 'GET') {
        const data = await readBridgeJson(STATE_KEY);
        return makeJsonResponse({ ok: true, storage: 'gdrive', data: data ?? null });
      }
      if (method === 'PUT' || method === 'POST') {
        if (!body || !body.draft || typeof body.updatedAt !== 'number') {
          return makeJsonResponse({ ok: false, error: 'Invalid payload' }, 400);
        }
        const existing = (await readBridgeJson(STATE_KEY).catch(() => null)) as Record<string, unknown> | null;
        if (!body.allowEmptyOverwrite && existing) {
          const existingHasContent = hasReportContent(existing.draft as Record<string, unknown>, existing.history);
          const incomingHasContent = hasReportContent(body.draft as Record<string, unknown>, body.history);
          const existingHasHistory = Array.isArray(existing.history) && existing.history.length > 0;
          const incomingHasHistory = Array.isArray(body.history) && body.history.length > 0;
          if ((existingHasContent && !incomingHasContent) || (existingHasHistory && !incomingHasHistory)) {
            return makeJsonResponse({
              ok: true,
              storage: 'gdrive',
              conflict: true,
              protectedEmptyOverwrite: true,
              data: existing,
            });
          }
        }
        if (!body.force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > body.updatedAt) {
          return makeJsonResponse({ ok: true, storage: 'gdrive', conflict: true, data: existing });
        }
        const payload = {
          draft: body.draft,
          history: Array.isArray(body.history) ? body.history : [],
          customMachines:
            body.customMachines !== undefined
              ? normalizeCustomMachines(body.customMachines)
              : normalizeCustomMachines(existing?.customMachines),
          updatedAt: body.updatedAt,
          deviceId: typeof body.deviceId === 'string' ? body.deviceId : 'unknown',
          savedAt: new Date().toISOString(),
        };
        await writeBridgeJson(STATE_KEY, payload);
        return makeJsonResponse({ ok: true, storage: 'gdrive', conflict: false, data: payload });
      }
    }

    if (path === '/api/summary-baseline' && method === 'GET') {
      const data = await readBridgeJson(BASELINE_KEY);
      return makeJsonResponse({ ok: true, storage: 'gdrive', data: data ?? null });
    }

    if (path === '/api/blowcount-suggestions' && method === 'GET') {
      const data = await readBridgeJson(SUGGESTIONS_KEY);
      return makeJsonResponse({ ok: true, storage: 'gdrive', data: data ?? null });
    }

    if (path === '/api/pile-records-links' && method === 'GET') {
      const data = await readBridgeJson(PILE_RECORDS_LINKS_KEY);
      return makeJsonResponse({ ok: true, storage: 'gdrive', data: data ?? null });
    }

    if (path === '/api/piles') {
      if (isReadOnlyPortalHost()) {
        return makeJsonResponse({ ok: false, error: 'Read-only portal mode blocks blowcount access' }, 403);
      }
      if (method === 'GET') {
        const pileParam = sanitizeBcPileNo(params.get('pile'));
        const wantAll = params.get('all') === '1' || params.get('all') === 'true';
        const since = Number(params.get('since') || 0);

        if (pileParam) {
          const record = await readBridgeJson(`${BC_PILE_PREFIX}${pileParam}.json`).catch(() => null);
          return makeJsonResponse({ ok: true, storage: 'gdrive', record: record ?? null });
        }
        if (!wantAll) {
          const index = (await readBridgeJson(BC_INDEX_KEY).catch(() => null)) || {};
          return makeJsonResponse({ ok: true, storage: 'gdrive', index });
        }

        const [indexRaw, allRecords] = await Promise.all([
          readBridgeJson(BC_INDEX_KEY).catch(() => null),
          listBridgeJson(BC_PILE_LIST_PREFIX).catch(() => ({})),
        ]);
        const index = (indexRaw || {}) as Record<string, Record<string, unknown>>;
        const records: Record<string, unknown> = {};
        for (const [k, rec] of Object.entries(allRecords)) {
          if (!rec) continue;
          if (since > 0) {
            const ts = Number(rec.updatedAt || index[k]?.updatedAt || 0);
            if (ts <= since) continue;
          }
          records[k] = rec;
        }
        return makeJsonResponse({ ok: true, storage: 'gdrive', index, records });
      }

      if (method === 'PUT' || method === 'POST') {
        const record = body?.record as Record<string, unknown> | undefined;
        const pileNo = sanitizeBcPileNo(body?.pileNo || record?.pileNo);
        const updatedAt = Number(body?.updatedAt || record?.updatedAt);
        const force = Boolean(body?.force);
        if (!pileNo || !record || !Number.isFinite(updatedAt)) {
          return makeJsonResponse({ ok: false, error: 'Invalid payload' }, 400);
        }
        const cleanRecord = { ...record, pileNo, updatedAt };
        const existing = (await readBridgeJson(`${BC_PILE_PREFIX}${pileNo}.json`).catch(() => null)) as Record<string, unknown> | null;
        if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > updatedAt) {
          return makeJsonResponse({ ok: true, storage: 'gdrive', conflict: true, record: existing });
        }
        await writeBridgeJson(`${BC_PILE_PREFIX}${pileNo}.json`, cleanRecord);
        const index = ((await readBridgeJson(BC_INDEX_KEY).catch(() => null)) || {}) as Record<string, unknown>;
        index[pileNo] = summarizeBcRecord(cleanRecord);
        await writeBridgeJson(BC_INDEX_KEY, index);
        return makeJsonResponse({ ok: true, storage: 'gdrive', conflict: false, record: cleanRecord, summary: index[pileNo] });
      }

      if (method === 'DELETE') {
        const pileNo = sanitizeBcPileNo(params.get('pile') || body?.pileNo);
        if (!pileNo) return makeJsonResponse({ ok: false, error: 'Missing pile parameter' }, 400);
        await deleteBridgeJson(`${BC_PILE_PREFIX}${pileNo}.json`).catch(() => undefined);
        const index = ((await readBridgeJson(BC_INDEX_KEY).catch(() => null)) || {}) as Record<string, unknown>;
        if (index[pileNo]) {
          delete index[pileNo];
          await writeBridgeJson(BC_INDEX_KEY, index);
        }
        return makeJsonResponse({ ok: true, storage: 'gdrive', deleted: pileNo });
      }
    }

    if (path === '/api/cmt-sync') {
      return makeJsonResponse({ ok: false, error: '已使用 Google Drive 總表基準同步' }, 200);
    }

    return makeJsonResponse({ ok: false, error: `Unsupported route: ${path}` }, 404);
  } catch (err) {
    return makeJsonResponse({ ok: false, error: err instanceof Error ? err.message : 'Drive sync failed' }, 500);
  }
}

/** Route /api/* calls via Apps Script on GAS, direct Drive bridge on static hosts, or /api/* locally. */
export async function apiFetch(input: string, init?: RequestInit): Promise<ApiFetchResponse> {
  if (isGasHosted()) {
    const run = (window as unknown as { google: { script: { run: GasRunBridge } } }).google.script.run;
    const method = String(init?.method || 'GET').toUpperCase();
    const bodyStr =
      typeof init?.body === 'string' ? init.body : init?.body ? JSON.stringify(init.body) : null;

    return new Promise<ApiFetchResponse>((resolve, reject) => {
      run
        .withSuccessHandler((raw: unknown) => {
          const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
            status?: number;
            body?: unknown;
          } | null;
          const status = typeof parsed?.status === 'number' ? parsed.status : 200;
          const payload = parsed && 'body' in parsed ? parsed.body : parsed;
          resolve(makeJsonResponse(payload, status));
        })
        .withFailureHandler((err: unknown) => {
          reject(err instanceof Error ? err : new Error(String((err as { message?: string })?.message || err)));
        })
        .apiRequest!(input, method, bodyStr);
    });
  }

  if (!hasServerApiHost()) {
    return directBridgeFetch(input, init);
  }

  const res = await fetch(input, init);
  if (res.status === 404 && input.startsWith('/api/')) {
    return directBridgeFetch(input, init);
  }
  return res;
}

const PUBLIC_MAP_URL = 'https://p4030-site2-pile-map-public.vercel.app/pile-map.html';
const GH_PAGES_DOCS_BASE = 'https://gp020083.github.io/p4030-site2-daily-report/';

export function getPileMapUrl(pileId?: string): string {
  const cleanPile = pileId ? encodeURIComponent(pileId) : '';
  if (isGasHosted()) {
    return cleanPile ? `${PUBLIC_MAP_URL}?pile=${cleanPile}` : PUBLIC_MAP_URL;
  }
  return cleanPile ? `./pile-map.html?pile=${cleanPile}` : './pile-map.html';
}

export function resolveDocAssetUrl(relPath: string): string {
  const clean = String(relPath || '').replace(/^\.?\//, '');
  if (isGasHosted()) {
    return `${GH_PAGES_DOCS_BASE}${clean}`;
  }
  return `./${clean}`;
}

/** Open pile-map.html from Apps Script Drive storage when hosted inside Google Apps Script. */
export function openPileMapFromGas(e: { preventDefault: () => void }): void {
  if (!isGasHosted()) return;
  const run = (window as unknown as { google?: { script?: { run?: GasRunBridge } } }).google?.script?.run;
  if (!run || typeof run.getPileMapHtml !== 'function') return;
  e.preventDefault();
  const popup = window.open('', '_blank');
  if (!popup) {
    window.open(PUBLIC_MAP_URL, '_blank', 'noopener,noreferrer');
    return;
  }
  try {
    popup.document.open();
    popup.document.write(
      '<!doctype html><meta charset="utf-8"><title>Loading Pile Map...</title><body style="font-family:Segoe UI,sans-serif;padding:24px;color:#0f172a;">正在載入 P4030 Site 2 樁位狀態地圖...</body>'
    );
    popup.document.close();
  } catch {
    // Ignore transient document access errors and continue loading from GAS
  }
  run
    .withSuccessHandler((html) => {
      const content = String(html || '');
      if (content.trim()) {
        popup.document.open();
        popup.document.write(content);
        popup.document.close();
      } else {
        popup.location.href = PUBLIC_MAP_URL;
      }
    })
    .withFailureHandler(() => {
      popup.location.href = PUBLIC_MAP_URL;
    })
    .getPileMapHtml!();
}
