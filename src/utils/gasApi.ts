const BRIDGE_URL =
  'https://script.google.com/macros/s/AKfycbx-bA8p5j4GPS-30Tfh59TFfSJfzyCxB4_TDJyS7Vu39LLAJVUOyHzCd-ld3psjKXLf2Q/exec';
const BRIDGE_SECRET = 'p4030-gdrive-db-2026';
const STATE_KEY = 'p4030-site2-daily-state.json';
const SUGGESTIONS_KEY = 'p4030-site2-bc-suggestions.json';
const BASELINE_KEY = 'p4030-site2-summary-baseline.json';
const PILE_RECORDS_LINKS_KEY = 'p4030-site2-pile-records-links.json';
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

/** Return true on public view-only hosts such as Vercel or explicit readonly builds. */
export function isReadOnlyPortalHost(): boolean {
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
  if (isReadOnlyPortalHost()) return false;
  if (typeof window === 'undefined') return true;
  const h = window.location.hostname;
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
  const path = input.split('?')[0];
  const method = String(init?.method || 'GET').toUpperCase();
  const body =
    typeof init?.body === 'string' && init.body
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : null;

  try {
    if (isReadOnlyPortalHost() && method !== 'GET') {
      return makeJsonResponse({ ok: false, error: 'Read-only portal mode blocks writes' }, 403);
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

  return fetch(input, init);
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
