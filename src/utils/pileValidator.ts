import {
  DRIVEN_PILES,
  PIPE_PILES,
  PREBORE_ALL_PILES,
  PREBORE_PILOT_PILES,
  PREBORE_REFUSAL_PILES,
  PREDRILL_HOLES,
} from '../data/site2Piles';
import type { SectionKey } from '../types';

const DRIVEN_SET = new Set(DRIVEN_PILES);
const PIPE_SET = new Set(PIPE_PILES);
const PREBORE_SET = new Set(PREBORE_ALL_PILES);
const PREBORE_REFUSAL_SET = new Set(PREBORE_REFUSAL_PILES);
const PREBORE_PILOT_SET = new Set(PREBORE_PILOT_PILES);
const PREDRILL_SET = new Set(PREDRILL_HOLES);

export interface PileValidationResult {
  normalized: string;
  isValid: boolean;
  severity: 'ok' | 'warning' | 'error' | 'empty';
  message?: string;
  suggestions: string[];
  categoryBadge?: string;
}

export function normalizePileId(raw: string): string {
  return raw.trim().toUpperCase().replace(/^[*#]+/, '');
}

export function getSectionPileList(section: SectionKey): readonly string[] {
  switch (section) {
    case 'driven':
      return DRIVEN_PILES;
    case 'prebore':
      return PREBORE_ALL_PILES;
    case 'pipe':
      return PIPE_PILES;
    case 'predrill':
      return PREDRILL_HOLES;
  }
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function findNearestPiles(query: string, pool: readonly string[], maxDist = 2, limit = 3): string[] {
  if (!query) return [];
  const scored: Array<{ id: string; dist: number; prefix: number }> = [];
  for (const id of pool) {
    if (Math.abs(id.length - query.length) > maxDist) continue;
    const dist = levenshtein(query, id);
    if (dist <= maxDist) {
      scored.push({ id, dist, prefix: id.startsWith(query.slice(0, 3)) ? 0 : 1 });
    }
  }
  scored.sort((a, b) => a.dist - b.dist || a.prefix - b.prefix || a.id.localeCompare(b.id));
  return scored.slice(0, limit).map((s) => s.id);
}

export function filterPileSuggestions(rawQuery: string, section: SectionKey, limit = 14): string[] {
  const q = normalizePileId(rawQuery).replace(/^S2-(?=PP)/, '');
  const list = getSectionPileList(section);
  if (!q) return list.slice(0, limit);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const id of list) {
    if (id.startsWith(q)) {
      starts.push(id);
    } else if (id.includes(q)) {
      contains.push(id);
    }
  }
  return [...starts, ...contains].slice(0, limit);
}

export function validatePileNo(raw: string, section: SectionKey): PileValidationResult {
  const norm = normalizePileId(raw);
  if (!norm) {
    return { normalized: '', isValid: true, severity: 'empty', suggestions: [] };
  }

  if (section === 'driven') {
    if (DRIVEN_SET.has(norm)) {
      const badge = PREBORE_REFUSAL_SET.has(norm)
        ? 'Refusal 預鑽樁'
        : PREBORE_PILOT_SET.has(norm)
          ? 'Pilot Pre-bore'
          : undefined;
      return { normalized: norm, isValid: true, severity: 'ok', suggestions: [], categoryBadge: badge };
    }
    const suggestions = findNearestPiles(norm, DRIVEN_PILES, 2, 3);
    return {
      normalized: norm,
      isValid: false,
      severity: 'error',
      message: '不在 Site 2 合法工字樁清單內',
      suggestions,
    };
  }

  if (section === 'prebore') {
    if (PREBORE_SET.has(norm)) {
      const badge = PREBORE_REFUSAL_SET.has(norm) ? 'Refusal' : 'Pilot N>=200';
      return { normalized: norm, isValid: true, severity: 'ok', suggestions: [], categoryBadge: badge };
    }
    if (DRIVEN_SET.has(norm)) {
      return {
        normalized: norm,
        isValid: true,
        severity: 'warning',
        message: `屬有效工字樁，但不在現有 ${PREBORE_ALL_PILES.length} 支 Pre-bore Schedule 清單內`,
        suggestions: [],
      };
    }
    const suggestions = findNearestPiles(norm, PREBORE_ALL_PILES, 2, 3);
    return {
      normalized: norm,
      isValid: false,
      severity: 'error',
      message: '找不到此 Pre-bore 樁號',
      suggestions,
    };
  }

  if (section === 'pipe') {
    if (PIPE_SET.has(norm)) {
      return { normalized: norm, isValid: true, severity: 'ok', suggestions: [] };
    }
    const stripped = norm.replace(/^S2-/, '');
    if (norm.startsWith('S2-') && PIPE_SET.has(stripped)) {
      return {
        normalized: norm,
        isValid: true,
        severity: 'warning',
        message: `建議使用標準簡稱 ${stripped}`,
        suggestions: [stripped],
      };
    }
    const suggestions = findNearestPiles(stripped, PIPE_PILES, 2, 3);
    return {
      normalized: norm,
      isValid: false,
      severity: 'error',
      message: '不在 Site 2 管樁清單內',
      suggestions,
    };
  }

  // predrill
  if (PREDRILL_SET.has(norm)) {
    return { normalized: norm, isValid: true, severity: 'ok', suggestions: [] };
  }
  const suggestions = findNearestPiles(norm, PREDRILL_HOLES, 2, 3);
  return {
    normalized: norm,
    isValid: false,
    severity: 'error',
    message: '不在 S2-PR01 至 S2-PR53 清單內',
    suggestions,
  };
}
