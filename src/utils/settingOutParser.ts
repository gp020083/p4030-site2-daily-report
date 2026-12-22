import type { SettingOutEntry, SettingOutType } from '../types';
import { normalizePileId } from './pileValidator';

export interface ParsedSettingOutBatch {
  entries: SettingOutEntry[];
  invalidLines: string[];
  duplicateCount: number;
}

const PILE_TOKEN_RE = /^(?:S2-)?([A-Z]{1,4}\d+(?:-[A-Z0-9]+)?|PRE-P\d+)/i;

export function parseGlNumeric(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .trim()
    .replace(/mPD/gi, '')
    .replace(/m$/i, '')
    .replace(/^[+＋]\s*/, '')
    .replace(/^[−–—]/, '-')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) ? val : null;
}

export function formatGlDisplay(raw: string | number | null | undefined): string {
  const n = parseGlNumeric(raw);
  if (n === null) return '';
  const sign = n >= 0 ? '+' : '';
  return `${sign}${n.toFixed(3)}`;
}

function makeSettingOutId(): string {
  return `so-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeSettingOutPile(raw: string): string {
  return normalizePileId(raw).replace(/^S2-/, '').replace(/\s+/g, '');
}

function parseSingleLine(line: string): { pileNo: string; gl: string } | null {
  let clean = line
    .trim()
    .replace(/^[•·\-*]+\s*/, '')
    .replace(/^\d+[.)、]\s+/, '')
    .trim();
  if (!clean) return null;

  const pm = PILE_TOKEN_RE.exec(clean);
  if (!pm) return null;
  const pileNo = normalizeSettingOutPile(pm[1]);
  if (!pileNo) return null;

  const rest = clean.slice(pm[0].length).trim();
  if (!rest) {
    return { pileNo, gl: '' };
  }

  // Matches GL：+25.733, GL: 25.733mPD, GL=+25.733, GL +25.733, : +25.733, , 25.733, +25.733, 25.733m
  const gm = /^(?:[,;，；\t\s]*(?:G\.?L\.?)?[:：=\s,，\t]*)+([+＋−–—-]?\s*\d+(?:\.\d+)?)\s*(?:mPD|m)?\s*$/i.exec(rest);
  if (!gm) return null;

  const gl = formatGlDisplay(gm[1]);
  if (!gl) return null;
  return { pileNo, gl };
}

export function parseBatchSettingOut(rawText: string, type: SettingOutType): ParsedSettingOutBatch {
  const lines = String(rawText || '').split(/\r?\n/);
  const byPile = new Map<string, SettingOutEntry>();
  const invalidLines: string[] = [];
  let duplicateCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // If line has multiple comma-separated pile-only tokens with no GL keyword or number after pile ID
    if (!/GL/i.test(trimmed) && /[,，、;；]/.test(trimmed)) {
      const tokens = trimmed
        .split(/[,，、;；]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const allPileOnly =
        tokens.length > 1 &&
        tokens.every((t) => {
          const pm = PILE_TOKEN_RE.exec(t);
          return Boolean(pm && pm[0].length === t.length);
        });
      if (allPileOnly) {
        for (const t of tokens) {
          const pileNo = normalizeSettingOutPile(t);
          if (byPile.has(pileNo)) duplicateCount += 1;
          byPile.set(pileNo, { id: makeSettingOutId(), type, pileNo, gl: '' });
        }
        continue;
      }
    }

    const parsed = parseSingleLine(trimmed);
    if (!parsed) {
      invalidLines.push(trimmed);
      continue;
    }

    if (byPile.has(parsed.pileNo)) {
      duplicateCount += 1;
      const existing = byPile.get(parsed.pileNo)!;
      byPile.set(parsed.pileNo, {
        ...existing,
        gl: parsed.gl || existing.gl,
      });
    } else {
      byPile.set(parsed.pileNo, {
        id: makeSettingOutId(),
        type,
        pileNo: parsed.pileNo,
        gl: parsed.gl,
      });
    }
  }

  return {
    entries: Array.from(byPile.values()),
    invalidLines,
    duplicateCount,
  };
}
