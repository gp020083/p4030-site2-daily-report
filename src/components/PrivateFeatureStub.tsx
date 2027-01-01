import React from 'react';
import type { BlowcountSuggestion, PileEntryRow, PileStatus } from '../types';
import type { BcDailySyncSession } from '../types/blowcount';

export const BlowCountPanel: React.FC<Record<string, unknown>> = () => null;

export const PreboreCalcPanel: React.FC<Record<string, unknown>> = () => null;

export const BlowcountSuggestionsModal: React.FC<Record<string, unknown>> = () => null;

export const PrivateOpsDashboard: React.FC<Record<string, unknown>> = () => null;

export function getSuggestionId(item: BlowcountSuggestion): string {
  if (item.id && String(item.id).trim()) return String(item.id).trim();
  return `${item.date || ''}-${item.pileNo || ''}-${item.fromDepth ?? ''}-${item.toDepth ?? ''}`;
}

export function normalizeSuggestionPileNo(raw: string): string {
  return String(raw || '').trim().toUpperCase().replace(/^S2-/, '');
}

export function formatSuggestionDepth(val: string | number | undefined): string {
  if (val === undefined || val === null || val === '') return '';
  return String(val).trim();
}

export function mapSuggestionStatus(raw?: string): PileStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'final_set' || s === 'final set' || s === 'final') return 'final_set';
  if (s === 'pre_final_set' || s === 'pre-final set' || s === 'pre-set' || s === 'preset') return 'pre_final_set';
  if (s === 'completed') return 'completed';
  if (s === 'backfilled') return 'backfilled';
  return 'progress';
}

export function mergeBlowcountSessionsIntoDrivenRows(
  existingRows: PileEntryRow[],
  _sessions: BcDailySyncSession[]
): {
  nextRows: PileEntryRow[];
  addedCount: number;
  updatedCount: number;
  filledSectionsCount: number;
  machinesToRegister: string[];
} {
  return {
    nextRows: existingRows,
    addedCount: 0,
    updatedCount: 0,
    filledSectionsCount: 0,
    machinesToRegister: [],
  };
}
