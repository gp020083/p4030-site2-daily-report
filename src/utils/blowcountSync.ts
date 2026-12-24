import { apiFetch } from './gasApi';
import type { CloudPileIndexItem, PileRecord } from '../types/blowcount';

export async function fetchCloudIndex(): Promise<Record<string, CloudPileIndexItem>> {
  const res = await apiFetch('/api/piles', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return (data.index || {}) as Record<string, CloudPileIndexItem>;
}

export async function fetchAllCloudPiles(): Promise<{
  index: Record<string, CloudPileIndexItem>;
  records: Record<string, PileRecord>;
}> {
  const res = await apiFetch('/api/piles?all=1', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return {
    index: (data.index || {}) as Record<string, CloudPileIndexItem>,
    records: (data.records || {}) as Record<string, PileRecord>,
  };
}

export async function fetchCloudPile(pileNo: string): Promise<PileRecord | null> {
  const res = await apiFetch(`/api/piles?pile=${encodeURIComponent(pileNo)}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return (data.record || null) as PileRecord | null;
}

export async function pushCloudPile(
  record: PileRecord,
  force = false
): Promise<{ conflict: boolean; record: PileRecord }> {
  const res = await apiFetch('/api/piles', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pileNo: record.pileNo,
      record,
      updatedAt: record.updatedAt,
      force,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return {
    conflict: Boolean(data.conflict),
    record: (data.record || record) as PileRecord,
  };
}

export async function deleteCloudPile(pileNo: string): Promise<void> {
  const res = await apiFetch(`/api/piles?pile=${encodeURIComponent(pileNo)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
}
