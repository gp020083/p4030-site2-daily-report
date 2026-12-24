import { apiFetch, resolveDocAssetUrl } from './gasApi';

export interface SchedulePdfSheet {
  sheetNo: number;
  drawingNo: string;
  rev: string;
  sk: string;
  date: string;
  pages: number;
  sizeBytes: number;
  url: string;
}

export interface PilingScheduleDoc {
  id: string;
  zone: string;
  title: string;
  issueNo: string;
  rev: string;
  date: string;
  pages: number;
  sizeBytes: number;
  url: string;
  status: string;
  skRange: string;
  sheets: SchedulePdfSheet[];
}

export interface PreboreScheduleDoc {
  id: string;
  zone: string;
  title: string;
  rev: string;
  date: string;
  pages: number;
  sizeBytes: number;
  url: string;
  status: string;
  note?: string;
}

export interface LayoutPlanDoc {
  id: string;
  zone: string;
  title: string;
  issueNo: string;
  rev: string;
  date: string;
  drawingNo: string;
  skRange: string;
  pages: number;
  sizeBytes: number;
  url: string;
  status: string;
  note?: string;
  sheets: SchedulePdfSheet[];
}

export interface SiteDocsManifest {
  generatedAtHkt: string;
  layoutPlans?: LayoutPlanDoc[];
  pilingSchedules: PilingScheduleDoc[];
  preboreSchedules: PreboreScheduleDoc[];
}

let cachedManifest: SiteDocsManifest | null = null;

export function formatFileSizeMb(bytes: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${(n / 1048576).toFixed(2)} MB`;
}

export async function loadDocsManifest(force = false): Promise<SiteDocsManifest | null> {
  if (cachedManifest && !force) return cachedManifest;
  const url = `${resolveDocAssetUrl('docs/site2-docs-manifest.json')}?_t=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as SiteDocsManifest;
    if (!json || !Array.isArray(json.pilingSchedules) || !Array.isArray(json.preboreSchedules)) {
      return null;
    }
    cachedManifest = json;
    return json;
  } catch {
    return null;
  }
}

export interface PileRecordLinkItem {
  id: string;
  name: string;
  url: string;
  date: string;
  time: string;
  label: string;
  depthM?: number;
}

export interface PileRecordLinkGroup {
  bc?: PileRecordLinkItem[];
  pfs?: PileRecordLinkItem[];
  fs?: PileRecordLinkItem[];
  pda?: PileRecordLinkItem[];
}

export interface PileRecordsLinksPayload {
  generatedAtHkt: string;
  folders?: Record<string, string>;
  counts?: {
    piles: number;
    bc: number;
    pfs: number;
    fs: number;
    pda: number;
  };
  piles: Record<string, PileRecordLinkGroup>;
}

let cachedRecordLinks: PileRecordsLinksPayload | null = null;

export async function loadPileRecordsLinks(force = false): Promise<PileRecordsLinksPayload | null> {
  if (cachedRecordLinks && !force) return cachedRecordLinks;
  // 1. Prefer live GAS Bridge index so newly uploaded PDFs appear without redeployment
  try {
    const res = await apiFetch('/api/pile-records-links', { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: PileRecordsLinksPayload | null;
      } | null;
      if (json?.ok && json.data && json.data.piles && typeof json.data.piles === 'object') {
        cachedRecordLinks = json.data;
        return json.data;
      }
    }
  } catch {
    // fall through to static snapshot
  }

  // 2. Fallback to bundled static snapshot
  const url = `${resolveDocAssetUrl('docs/site2-pile-records-links.json')}?_t=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as PileRecordsLinksPayload;
    if (!json || !json.piles || typeof json.piles !== 'object') return null;
    cachedRecordLinks = json;
    return json;
  } catch {
    return null;
  }
}
