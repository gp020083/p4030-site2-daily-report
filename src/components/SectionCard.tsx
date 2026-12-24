import React, { useMemo, useRef, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type { DrivenSectionEntry, HPileStockItem, MachineIdleNote, PileEntryRow, PileStatus, SectionKey } from '../types';
import { getPileZone, getZoneBadgeClass } from '../data/site2Zones';
import {
  checkPileShoeCompliance,
  evaluateDrivenDepthCoverage,
  filterSerialCandidatesForPile,
  findSerialConflicts,
  findStockItem,
  getRowDrivenSections,
  inferDrivenSectionsForDepth,
  isSampleStockItem,
  normalizeSerial,
  resolveExpectedShoeMode,
  resolveKnownSectionLengthM,
  type KnownSectionRecord,
  type QcStatusRecord,
  type SerialUsageRecord,
} from '../utils/hpileStock';
import {
  formatShortDisplayDate,
  reconcileSectionCarryover,
  resolvePreviousPileDepth,
  type PileDepthRecord,
} from '../utils/depthCarryover';
import { calcRowDelta, formatDepthValue, sumSectionMeters } from '../utils/formatter';
import { filterPileSuggestions, validatePileNo } from '../utils/pileValidator';

interface SectionCardProps {
  section: SectionKey;
  title: string;
  subtitle: string;
  accentColor: 'amber' | 'orange' | 'emerald' | 'slate';
  machines: readonly string[];
  customMachines?: readonly string[];
  onRegisterMachine?: (machine: string) => void;
  onRemoveCustomMachine?: (machine: string) => void;
  rows: PileEntryRow[];
  currentDate: string;
  historicalDepths?: Record<string, PileDepthRecord>;
  liveZones?: Record<string, string>;
  stockItems?: HPileStockItem[];
  serialUsageMap?: Map<string, SerialUsageRecord[]>;
  qcMap?: Map<string, QcStatusRecord>;
  pileKnownSections?: Record<string, KnownSectionRecord[]>;
  onChangeRows: (rows: PileEntryRow[]) => void;
  idleNotes?: MachineIdleNote[];
  onAddIdleNote?: (machine: string) => void;
  onUpdateIdleNote?: (id: string, patch: Partial<MachineIdleNote>) => void;
  onRemoveIdleNote?: (id: string) => void;
  extraFooter?: React.ReactNode;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const ACCENT_MAP = {
  amber: {
    pill: 'bg-amber-100 text-amber-900 border-amber-300',
    dot: 'bg-amber-600',
    btn: 'hover:border-amber-500 hover:bg-amber-50 hover:text-amber-900',
  },
  orange: {
    pill: 'bg-orange-100 text-orange-900 border-orange-300',
    dot: 'bg-orange-600',
    btn: 'hover:border-orange-500 hover:bg-orange-50 hover:text-orange-900',
  },
  emerald: {
    pill: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dot: 'bg-emerald-700',
    btn: 'hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900',
  },
  slate: {
    pill: 'bg-slate-200 text-slate-900 border-slate-300',
    dot: 'bg-slate-700',
    btn: 'hover:border-slate-500 hover:bg-slate-100 hover:text-slate-900',
  },
};

export const SectionCard: React.FC<SectionCardProps> = ({
  section,
  title,
  subtitle,
  accentColor,
  machines,
  customMachines = [],
  onRegisterMachine,
  onRemoveCustomMachine,
  rows,
  currentDate,
  historicalDepths,
  liveZones,
  stockItems = [],
  serialUsageMap,
  qcMap,
  pileKnownSections = {},
  onChangeRows,
  idleNotes = [],
  onAddIdleNote,
  onUpdateIdleNote,
  onRemoveIdleNote,
  extraFooter,
}) => {
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [focusedSerialSlotKey, setFocusedSerialSlotKey] = useState<string | null>(null);
  const toInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const accent = ACCENT_MAP[accentColor];
  const sectionTotal = useMemo(() => sumSectionMeters(rows), [rows]);

  const reconcileDrivenAutoSections = (nextRows: PileEntryRow[], targetRowId?: string): PileEntryRow[] => {
    if (section !== 'driven') return nextRows;
    return nextRows.map((r) => {
      if (targetRowId && r.id !== targetRowId && !r.fromAutoFilled) {
        return r;
      }
      const existing = getRowDrivenSections(r);
      const isEmpty = existing.every((s) => !s.sectionNo && !s.serialNo);
      const canAutoFill = r.sectionsAutoFilled === true || isEmpty;
      if (!canAutoFill) return r;

      const inferred = inferDrivenSectionsForDepth(
        r.pileNo,
        r.fromDepth,
        r.toDepth,
        pileKnownSections,
        stockItems,
        existing
      );
      if (inferred.length === 0) {
        if (r.sectionsAutoFilled) {
          return { ...r, drivenSections: [], sectionNo: '', serialNo: '', sectionsAutoFilled: true };
        }
        return r;
      }
      const mappedSlots: DrivenSectionEntry[] = inferred.map((inf) => {
        const reuse = existing.find((ex) => ex.sectionNo === inf.sectionNo);
        return {
          id: reuse?.id || `ds-auto-${r.id}-${inf.sectionNo}`,
          sectionNo: inf.sectionNo,
          serialNo: inf.serialNo,
        };
      });
      return {
        ...r,
        drivenSections: mappedSlots,
        sectionNo: mappedSlots[0]?.sectionNo || '',
        serialNo: mappedSlots[0]?.serialNo || '',
        sectionsAutoFilled: true,
      };
    });
  };

  const addRow = (machine: string) => {
    const defaultFrom = '0';
    onChangeRows([
      ...rows,
      {
        id: makeUid(section),
        machine,
        pileNo: '',
        fromDepth: defaultFrom,
        toDepth: '',
        status: 'progress',
        fromAutoFilled: true,
        ...(section === 'driven' ? { sectionsAutoFilled: true } : {}),
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<PileEntryRow>) => {
    const normalizedPatch: Partial<PileEntryRow> =
      'fromDepth' in patch && patch.fromAutoFilled === undefined
        ? { ...patch, fromAutoFilled: false }
        : patch;
    const mapped = rows.map((r) => (r.id === id ? { ...r, ...normalizedPatch } : r));
    let reconciled: PileEntryRow[];
    if ('pileNo' in patch) {
      reconciled = reconcileSectionCarryover(mapped, section, historicalDepths, currentDate, id);
    } else if ('toDepth' in patch || 'machine' in patch || 'status' in patch) {
      reconciled = reconcileSectionCarryover(mapped, section, historicalDepths, currentDate);
    } else {
      reconciled = mapped;
    }
    if (
      section === 'driven' &&
      ('pileNo' in patch || 'fromDepth' in patch || 'toDepth' in patch) &&
      !('drivenSections' in patch)
    ) {
      onChangeRows(reconcileDrivenAutoSections(reconciled, id));
    } else {
      onChangeRows(reconciled);
    }
  };

  const selectPileCandidate = (rowId: string, cand: string) => {
    updateRow(rowId, { pileNo: cand });
    setFocusedRowId(null);
    window.setTimeout(() => {
      toInputRefs.current[rowId]?.focus();
    }, 0);
  };

  const removeRow = (id: string) => {
    const filtered = rows.filter((r) => r.id !== id);
    onChangeRows(reconcileSectionCarryover(filtered, section, historicalDepths, currentDate));
  };

  const applyCarryoverDepth = (rowId: string, depth: string) => {
    const mapped = rows.map((r) =>
      r.id === rowId ? { ...r, fromDepth: depth, fromAutoFilled: true } : r
    );
    const reconciled = reconcileSectionCarryover(mapped, section, historicalDepths, currentDate);
    if (section === 'driven') {
      onChangeRows(reconcileDrivenAutoSections(reconciled, rowId));
    } else {
      onChangeRows(reconciled);
    }
  };

  const toggleStatus = (row: PileEntryRow, target: PileStatus) => {
    updateRow(row.id, { status: row.status === target ? 'progress' : target });
  };

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE6] pb-3.5">
        <div className="flex items-start gap-2.5">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${accent.dot}`} />
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">{title}</h2>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`tabular-nums rounded-full border px-3 py-1 text-xs font-bold ${accent.pill}`}>
            今日 {sectionTotal.toFixed(1)} m · {rows.filter((r) => r.pileNo.trim()).length} 支
          </span>
        </div>
      </div>

      {/* Quick machine add buttons */}
      <div className="mt-3 flex flex-wrap items-center gap-2 lg:gap-1.5">
        <span className="mr-1 text-sm font-medium text-slate-500 lg:text-xs">快速加樁：</span>
        {machines.map((m) => {
          const isCustom = customMachines.includes(m);
          return (
            <span key={m} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => addRow(m)}
                className={`inline-flex items-center gap-1 border border-[#DDD9CF] bg-[#FAF9F5] py-2 text-sm font-semibold text-slate-700 transition cursor-pointer lg:py-1.5 lg:text-xs ${accent.btn} ${
                  isCustom && onRemoveCustomMachine
                    ? 'rounded-l-lg border-r-0 pl-3 pr-2 lg:pl-2.5 lg:pr-1.5'
                    : 'rounded-lg px-3 lg:px-2.5'
                }`}
              >
                <Plus className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
                {m}
              </button>
              {isCustom && onRemoveCustomMachine && (
                <button
                  type="button"
                  onClick={() => onRemoveCustomMachine(m)}
                  aria-label={`移除自訂機組 ${m}`}
                  title={`移除自訂機組 ${m}`}
                  className="inline-flex items-center justify-center rounded-r-lg border border-l border-[#DDD9CF] bg-[#FAF9F5] px-2 py-2 text-sm font-bold leading-none text-slate-400 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 cursor-pointer lg:px-1.5 lg:py-1.5 lg:text-xs"
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
        {onAddIdleNote && section !== 'predrill' && (
          <button
            type="button"
            onClick={() => onAddIdleNote(machines[0] || '')}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer lg:px-2.5 lg:py-1.5 lg:text-xs"
          >
            <Plus className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
            加無生產機組狀態
          </button>
        )}
      </div>

      {/* Entry Rows */}
      <div className="mt-3 space-y-2.5">
        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2DFD7] bg-[#FAF9F5] px-4 py-4 text-center text-xs text-slate-500">
            暫無紀錄 — 點選上方機組按鈕即可新增一筆樁位，或保持空白留空輸出
          </div>
        ) : (
          rows.map((row, rowIndex) => {
            const delta = calcRowDelta(row);
            const validation = validatePileNo(row.pileNo, section);
            const pileZone = row.pileNo.trim() ? getPileZone(row.pileNo, liveZones) : undefined;
            const acList = focusedRowId === row.id ? filterPileSuggestions(row.pileNo, section, 10) : [];
            const prevRecord = resolvePreviousPileDepth(
              row.pileNo,
              section,
              rowIndex,
              rows,
              historicalDepths,
              currentDate
            );
            const isAutoCarried = Boolean(
              prevRecord && row.fromAutoFilled && formatDepthValue(row.fromDepth) === prevRecord.toDepth
            );
            const hasMismatchWithPrev = Boolean(
              prevRecord && formatDepthValue(row.fromDepth) !== prevRecord.toDepth
            );
            const depthInvalid =
              row.fromDepth.trim() !== '' &&
              row.toDepth.trim() !== '' &&
              Number.parseFloat(row.toDepth) < Number.parseFloat(row.fromDepth);

            return (
              <div
                key={row.id}
                className={`rounded-xl border p-2.5 transition ${
                  validation.severity === 'error'
                    ? 'border-red-300 bg-red-50/40'
                    : validation.severity === 'warning'
                      ? 'border-amber-300 bg-amber-50/30'
                      : 'border-[#E6E3DC] bg-[#FCFBF8]'
                }`}
              >
                <div className="grid grid-cols-5 gap-2.5 lg:grid-cols-12 lg:items-center lg:gap-2">
                  {/* Machine */}
                  <div className="col-span-2 lg:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-500 lg:hidden">機組</label>
                    <input
                      type="text"
                      value={row.machine}
                      list={`machines-${section}`}
                      onChange={(e) => updateRow(row.id, { machine: e.target.value.toUpperCase() })}
                      onBlur={(e) => onRegisterMachine?.(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onRegisterMachine?.(e.currentTarget.value);
                      }}
                      placeholder="機名"
                      className="w-full rounded-lg border border-[#D8D4CA] bg-white px-3 py-2.5 text-base font-bold uppercase text-slate-800 outline-none focus:border-slate-900 lg:px-2.5 lg:py-2 lg:text-xs"
                    />
                  </div>

                  {/* Pile No. with autocomplete */}
                  <div className="relative col-span-3 lg:col-span-3">
                    <label className="mb-1 block text-xs font-semibold text-slate-500 lg:hidden">樁號</label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={row.pileNo}
                        onFocus={() => setFocusedRowId(row.id)}
                        onBlur={() => setTimeout(() => setFocusedRowId((cur) => (cur === row.id ? null : cur)), 160)}
                        onChange={(e) => updateRow(row.id, { pileNo: e.target.value.toUpperCase() })}
                        placeholder={section === 'pipe' ? '如 PPA2027' : section === 'predrill' ? '如 S2-PR19' : '如 AP38'}
                        className={`w-full rounded-lg border bg-white py-2.5 pl-3 pr-8 text-base font-bold uppercase text-slate-900 outline-none lg:py-2 lg:pl-2.5 lg:pr-7 lg:text-xs ${
                          validation.severity === 'error'
                            ? 'border-red-400 focus:border-red-600'
                            : validation.severity === 'ok'
                              ? 'border-emerald-400 focus:border-emerald-600'
                              : 'border-[#D8D4CA] focus:border-slate-900'
                        }`}
                      />
                      {validation.severity === 'ok' && (
                        <Check className="pointer-events-none absolute right-2.5 h-4 w-4 text-emerald-600 lg:right-2 lg:h-3.5 lg:w-3.5" />
                      )}
                      {(validation.severity === 'error' || validation.severity === 'warning') && (
                        <TriangleAlert
                          className={`pointer-events-none absolute right-2.5 h-4 w-4 lg:right-2 lg:h-3.5 lg:w-3.5 ${
                            validation.severity === 'error' ? 'text-red-500' : 'text-amber-500'
                          }`}
                        />
                      )}
                    </div>

                    {/* Autocomplete dropdown */}
                    {focusedRowId === row.id && acList.length > 0 && row.pileNo !== acList[0] && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                        {acList.map((cand) => {
                          const candZone = getPileZone(cand, liveZones);
                          const candPrev = resolvePreviousPileDepth(
                            cand,
                            section,
                            rowIndex,
                            rows,
                            historicalDepths,
                            currentDate
                          );
                          return (
                            <button
                              key={cand}
                              type="button"
                              onMouseDown={(ev) => {
                                ev.preventDefault();
                                selectPileCandidate(row.id, cand);
                              }}
                              className="flex w-full items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-800 hover:bg-amber-50 hover:text-amber-900 cursor-pointer"
                            >
                              <span>{cand}</span>
                              <span className="flex items-center gap-1">
                                {candPrev && (
                                  <span
                                    className={`tabular-nums rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      candPrev.source === 'same_day'
                                        ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                        : 'border-sky-200 bg-sky-50 text-sky-800'
                                    }`}
                                  >
                                    {candPrev.source === 'same_day'
                                      ? `今日 ${candPrev.toDepth}m`
                                      : `上次 ${candPrev.toDepth}m`}
                                  </span>
                                )}
                                {candZone ? (
                                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${getZoneBadgeClass(candZone)}`}>
                                    Zone {candZone}
                                  </span>
                                ) : !candPrev ? (
                                  <span className="text-[10px] text-slate-400">點選</span>
                                ) : null}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Depth Range + Inline Completion Toggle Next to End Depth */}
                  <div className="col-span-5 lg:col-span-5">
                    <label className="mb-1 block text-xs font-semibold text-slate-500 lg:hidden">
                      生產起點 → 終點 m 及完成標記
                    </label>
                    <div className="flex flex-wrap items-center gap-2 lg:gap-1.5">
                      <input
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        value={row.fromDepth}
                        onChange={(e) => updateRow(row.id, { fromDepth: e.target.value })}
                        placeholder="起點"
                        className={`tabular-nums min-w-[4.75rem] flex-1 rounded-lg border px-2.5 py-2.5 text-base font-semibold outline-none lg:w-[4.25rem] lg:flex-none lg:px-2 lg:py-2 lg:text-xs ${
                          isAutoCarried
                            ? 'border-sky-300 bg-sky-50/70 text-sky-950 focus:border-sky-700'
                            : 'border-[#D8D4CA] bg-white text-slate-900 focus:border-slate-900'
                        }`}
                      />
                      <span className="text-sm font-bold text-slate-400 lg:text-xs">→</span>
                      <input
                        ref={(el) => {
                          toInputRefs.current[row.id] = el;
                        }}
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        value={row.toDepth}
                        onChange={(e) => updateRow(row.id, { toDepth: e.target.value })}
                        placeholder="終點 m"
                        className={`tabular-nums min-w-[5rem] flex-1 rounded-lg border bg-white px-2.5 py-2.5 text-base font-semibold text-slate-900 outline-none lg:w-[4.5rem] lg:flex-none lg:px-2 lg:py-2 lg:text-xs ${
                          depthInvalid ? 'border-red-400 focus:border-red-600' : 'border-[#D8D4CA] focus:border-slate-900'
                        }`}
                      />

                      {section === 'driven' && (
                        <div className="inline-flex items-center gap-1.5 lg:gap-1">
                          <button
                            type="button"
                            onClick={() => toggleStatus(row, 'pre_final_set')}
                            aria-pressed={row.status === 'pre_final_set'}
                            className={`whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-bold transition cursor-pointer lg:px-2 lg:py-1.5 lg:text-[11px] ${
                              row.status === 'pre_final_set'
                                ? 'border-amber-600 bg-amber-600 text-white shadow-2xs'
                                : 'border-[#D8D4CA] bg-white text-slate-600 hover:border-amber-400 hover:bg-amber-50'
                            }`}
                          >
                            Pre-final Set
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(row, 'final_set')}
                            aria-pressed={row.status === 'final_set'}
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-bold transition cursor-pointer lg:px-2 lg:py-1.5 lg:text-[11px] ${
                              row.status === 'final_set'
                                ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                                : 'border-[#D8D4CA] bg-white text-slate-600 hover:border-emerald-500 hover:bg-emerald-50'
                            }`}
                          >
                            {row.status === 'final_set' && <Check className="h-3.5 w-3.5 lg:h-3 lg:w-3" />}
                            Final Set
                          </button>
                        </div>
                      )}

                      {section === 'pipe' && (
                        <div className="inline-flex items-center gap-1.5 lg:gap-1">
                          <button
                            type="button"
                            onClick={() => toggleStatus(row, 'completed')}
                            aria-pressed={row.status === 'completed'}
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-bold transition cursor-pointer lg:px-2.5 lg:py-1.5 lg:text-[11px] ${
                              row.status === 'completed'
                                ? 'border-sky-700 bg-sky-700 text-white shadow-2xs'
                                : 'border-[#D8D4CA] bg-white text-slate-600 hover:border-sky-500 hover:bg-sky-50'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                            完成
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(row, 'backfilled')}
                            aria-pressed={row.status === 'backfilled'}
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-bold transition cursor-pointer lg:px-2.5 lg:py-1.5 lg:text-[11px] ${
                              row.status === 'backfilled'
                                ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                                : 'border-[#D8D4CA] bg-white text-slate-600 hover:border-emerald-500 hover:bg-emerald-50'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                            已回填
                          </button>
                        </div>
                      )}

                      {(section === 'prebore' || section === 'predrill') && (
                        <button
                          type="button"
                          onClick={() => toggleStatus(row, 'completed')}
                          aria-pressed={row.status === 'completed'}
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm font-bold transition cursor-pointer lg:px-2.5 lg:py-1.5 lg:text-[11px] ${
                            row.status === 'completed'
                              ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                              : 'border-[#D8D4CA] bg-white text-slate-600 hover:border-emerald-500 hover:bg-emerald-50'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                          完成
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Delta + Delete */}
                  <div className="col-span-5 flex items-center justify-between gap-1.5 pt-1 lg:col-span-2 lg:justify-end lg:pt-0">
                    <span
                      className={`tabular-nums rounded-md px-2.5 py-1.5 text-sm font-bold lg:px-2 lg:py-1 lg:text-[11px] ${
                        delta > 0 ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      +{delta.toFixed(1)}m
                    </span>

                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      aria-label="刪除此行"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 cursor-pointer lg:p-1.5"
                    >
                      <Trash className="h-5 w-5 lg:h-4 lg:w-4" />
                    </button>
                  </div>
                </div>

                {/* Optional Multi-Section S1–S4 & Control Serial No. for Driven H-Pile */}
                {section === 'driven' && (() => {
                  const rawSlots = getRowDrivenSections(row);
                  const slots: DrivenSectionEntry[] =
                    rawSlots.length > 0 ? rawSlots : [{ id: `ds-init-${row.id}`, sectionNo: '', serialNo: '' }];
                  const normPileKey = row.pileNo.trim().toUpperCase().replace(/^S2-/, '');
                  const knownList = normPileKey ? pileKnownSections[normPileKey] || [] : [];

                  const commitSlots = (nextSlots: DrivenSectionEntry[], autoFlag = false) => {
                    const cleaned = nextSlots.length > 0 ? nextSlots : [];
                    const firstNonEmpty = cleaned.find((s) => s.sectionNo || s.serialNo);
                    updateRow(row.id, {
                      drivenSections: cleaned,
                      sectionNo: firstNonEmpty?.sectionNo || '',
                      serialNo: firstNonEmpty?.serialNo || '',
                      sectionsAutoFilled: autoFlag,
                    });
                  };

                  const suggestedNow = inferDrivenSectionsForDepth(
                    row.pileNo,
                    row.fromDepth,
                    row.toDepth,
                    pileKnownSections,
                    stockItems,
                    rawSlots
                  );
                  const coverage = evaluateDrivenDepthCoverage(
                    row.pileNo,
                    row.fromDepth,
                    row.toDepth,
                    rawSlots,
                    pileKnownSections,
                    stockItems
                  );
                  const activeFilled = rawSlots.filter((s) => s.sectionNo || s.serialNo);
                  const differsFromSuggestion =
                    suggestedNow.length > 0 &&
                    (activeFilled.length !== suggestedNow.length ||
                      suggestedNow.some(
                        (inf, idx) =>
                          activeFilled[idx]?.sectionNo !== inf.sectionNo ||
                          normalizeSerial(activeFilled[idx]?.serialNo) !== inf.serialNo
                      ));

                  const applySuggestedSlots = () => {
                    if (suggestedNow.length === 0) return;
                    const nextSlots: DrivenSectionEntry[] = suggestedNow.map((inf) => {
                      const reuse = rawSlots.find((s) => s.sectionNo === inf.sectionNo);
                      return {
                        id: reuse?.id || `ds-auto-${row.id}-${inf.sectionNo}`,
                        sectionNo: inf.sectionNo,
                        serialNo: inf.serialNo,
                      };
                    });
                    commitSlots(nextSlots, true);
                  };

                  const addSlot = (presetSec?: 'S1' | 'S2' | 'S3' | 'S4', presetSerial?: string) => {
                    const cleanPresetSer = normalizeSerial(presetSerial);
                    if (presetSec && cleanPresetSer) {
                      const sameSecEmptyIdx = slots.findIndex(
                        (s) => s.sectionNo === presetSec && !normalizeSerial(s.serialNo)
                      );
                      if (sameSecEmptyIdx >= 0) {
                        const updated = slots.map((s, idx) =>
                          idx === sameSecEmptyIdx ? { ...s, serialNo: cleanPresetSer } : s
                        );
                        commitSlots(updated, false);
                        return;
                      }
                    }
                    const used = new Set(slots.map((s) => s.sectionNo).filter(Boolean));
                    const nextSec: 'S1' | 'S2' | 'S3' | 'S4' =
                      presetSec ||
                      ((['S1', 'S2', 'S3', 'S4'] as const).find((k) => !used.has(k)) || 'S4');
                    // If single empty placeholder slot, fill it instead of duplicating
                    if (slots.length === 1 && !slots[0].sectionNo && !slots[0].serialNo) {
                      commitSlots([{ id: slots[0].id, sectionNo: nextSec, serialNo: cleanPresetSer }], false);
                      return;
                    }
                    commitSlots(
                      [...slots, { id: makeUid('ds'), sectionNo: nextSec, serialNo: cleanPresetSer }],
                      false
                    );
                  };

                  const updateSlot = (slotIdx: number, patch: Partial<DrivenSectionEntry>) => {
                    const next = slots.map((s, idx) => (idx === slotIdx ? { ...s, ...patch } : s));
                    if ('serialNo' in patch || 'sectionNo' in patch) {
                      const recomputed = inferDrivenSectionsForDepth(
                        row.pileNo,
                        row.fromDepth,
                        row.toDepth,
                        pileKnownSections,
                        stockItems,
                        next
                      );
                      const secOrd: Record<string, number> = { S1: 0, S2: 1, S3: 2, S4: 3 };
                      const existingSet = new Set(next.map((s) => s.sectionNo).filter(Boolean));
                      const maxExistingOrd = next.reduce(
                        (acc, s) => Math.max(acc, secOrd[s.sectionNo] ?? -1),
                        -1
                      );
                      const extras: DrivenSectionEntry[] = [];
                      for (const inf of recomputed) {
                        const ord = secOrd[inf.sectionNo] ?? -1;
                        if (!existingSet.has(inf.sectionNo) && (next.length === 1 || ord > maxExistingOrd)) {
                          extras.push({
                            id: makeUid('ds'),
                            sectionNo: inf.sectionNo,
                            serialNo: inf.serialNo,
                          });
                          existingSet.add(inf.sectionNo);
                        }
                      }
                      if (extras.length > 0) {
                        commitSlots([...next, ...extras], false);
                        return;
                      }
                    }
                    commitSlots(next, false);
                  };

                  const appendMissingSuggested = () => {
                    if (coverage.missingSections.length === 0) return;
                    const extras: DrivenSectionEntry[] = coverage.missingSections.map((sec) => {
                      const inf = suggestedNow.find((x) => x.sectionNo === sec);
                      return {
                        id: makeUid('ds'),
                        sectionNo: sec,
                        serialNo: inf?.serialNo || '',
                      };
                    });
                    commitSlots([...rawSlots, ...extras], false);
                  };

                  const removeSlot = (slotIdx: number) => {
                    if (slots.length <= 1) {
                      commitSlots([], false);
                      return;
                    }
                    commitSlots(
                      slots.filter((_, idx) => idx !== slotIdx),
                      false
                    );
                  };

                  return (
                    <div className="mt-2 space-y-1.5 border-t border-dashed border-[#E6E3DC] pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-slate-500">
                        <span>
                          只填今日正打嘅節數，未填 Serial 前預設每節 12m；填入 6m 等短料 Serial 後會按實長自動補加 S2 或 S3，亦可手動按加節
                        </span>
                        {row.sectionsAutoFilled && rawSlots.length > 0 ? (
                          <span className="shrink-0 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                            依深度自動帶入
                          </span>
                        ) : !row.sectionsAutoFilled && differsFromSuggestion ? (
                          <button
                            type="button"
                            onClick={applySuggestedSlots}
                            className="shrink-0 rounded border border-sky-300 bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900 transition hover:bg-sky-200 cursor-pointer"
                          >
                            依深度帶入 {suggestedNow.map((s) => s.sectionNo).join('+')}
                          </button>
                        ) : null}
                      </div>

                      {knownList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-sky-50/80 px-2 py-1 text-[10.5px]">
                          <span className="font-bold text-sky-900">已錄節數參考：</span>
                          {knownList.map((k) => {
                            const kSer = normalizeSerial(k.serial);
                            const alreadyInRow = slots.some(
                              (s) =>
                                (normalizeSerial(s.serialNo) && kSer && normalizeSerial(s.serialNo) === kSer) ||
                                (s.sectionNo === k.sec && (!kSer || normalizeSerial(s.serialNo) === kSer))
                            );
                            const validSec =
                              k.sec === 'S1' || k.sec === 'S2' || k.sec === 'S3' || k.sec === 'S4'
                                ? k.sec
                                : undefined;
                            const secLen = resolveKnownSectionLengthM(k, stockItems);
                            const lenTag = secLen !== null ? ` · ${secLen.toFixed(1)}m` : '';
                            return (
                              <button
                                key={`${k.sec}-${k.serial}`}
                                type="button"
                                title={`${k.source}${k.date ? ' ' + k.date : ''}${lenTag} — 點擊帶入今日`}
                                onClick={() => {
                                  if (!alreadyInRow) addSlot(validSec, k.serial);
                                }}
                                className={`rounded border px-1.5 py-0.5 font-mono font-bold transition cursor-pointer ${
                                  alreadyInRow
                                    ? 'border-sky-400 bg-sky-200/70 text-sky-950'
                                    : 'border-sky-200 bg-white text-sky-900 hover:bg-sky-100'
                                }`}
                              >
                                {k.sec} {k.serial || '-'}{lenTag}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {slots.map((slot, slotIdx) => {
                          const slotKey = `${row.id}:${slot.id}`;
                          const expectedShoe = resolveExpectedShoeMode(row.pileNo, slot.sectionNo);
                          const serialCands =
                            focusedSerialSlotKey === slotKey && stockItems.length > 0
                              ? filterSerialCandidatesForPile(slot.serialNo || '', stockItems, qcMap, expectedShoe, 12)
                              : [];
                          const matchedStock = slot.serialNo ? findStockItem(slot.serialNo, stockItems) : undefined;
                          const conflicts = findSerialConflicts(slot.serialNo, row.pileNo, serialUsageMap);
                          const compliance = checkPileShoeCompliance(row.pileNo, slot.sectionNo, slot.serialNo, qcMap);

                          return (
                            <div key={slot.id} className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex items-center gap-1">
                                <span className="mr-0.5 text-[11px] font-bold text-slate-500">
                                  {slotIdx === 0 ? '今日節數' : `第 ${slotIdx + 1} 節`}
                                </span>
                                {(['S1', 'S2', 'S3', 'S4'] as const).map((sec) => {
                                  const active = slot.sectionNo === sec;
                                  return (
                                    <button
                                      key={sec}
                                      type="button"
                                      onClick={() => updateSlot(slotIdx, { sectionNo: active ? '' : sec })}
                                      className={`rounded-md border px-2 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                                        active
                                          ? 'border-slate-900 bg-slate-900 text-white'
                                          : 'border-[#D8D4CA] bg-white text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      {sec}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="relative min-w-[135px] flex-1 sm:max-w-[200px]">
                                <input
                                  type="text"
                                  value={slot.serialNo || ''}
                                  onFocus={() => setFocusedSerialSlotKey(slotKey)}
                                  onBlur={() =>
                                    window.setTimeout(
                                      () => setFocusedSerialSlotKey((cur) => (cur === slotKey ? null : cur)),
                                      160
                                    )
                                  }
                                  onChange={(e) => updateSlot(slotIdx, { serialNo: normalizeSerial(e.target.value) })}
                                  placeholder="工字 Serial 如 B0074"
                                  className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs font-bold uppercase outline-none ${
                                    conflicts.length > 0 || compliance.severity === 'error'
                                      ? 'border-red-400 text-red-900 focus:border-red-600'
                                      : compliance.severity === 'warning'
                                        ? 'border-amber-400 text-amber-950 focus:border-amber-600'
                                        : matchedStock
                                          ? 'border-emerald-400 text-slate-900 focus:border-emerald-600'
                                          : 'border-[#D8D4CA] text-slate-900 focus:border-slate-900'
                                  }`}
                                />
                                {serialCands.length > 0 && slot.serialNo !== serialCands[0]?.serial && (
                                  <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                                    {serialCands.map((it) => {
                                      const itemQc = qcMap?.get(normalizeSerial(it.serial));
                                      const itemHasShoe = Boolean(itemQc && itemQc.shoeSources.length > 0);
                                      const itemHasBb = Boolean(itemQc && itemQc.bitumenSources.length > 0);
                                      return (
                                        <button
                                          key={it.serial}
                                          type="button"
                                          onMouseDown={(ev) => {
                                            ev.preventDefault();
                                            updateSlot(slotIdx, { serialNo: it.serial });
                                            setFocusedSerialSlotKey(null);
                                          }}
                                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-amber-50 cursor-pointer"
                                        >
                                          <span className="font-mono font-extrabold text-slate-900">{it.serial}</span>
                                          <span className="flex flex-wrap items-center justify-end gap-1 text-[10px]">
                                            {itemHasShoe && (
                                              <span
                                                className={`rounded px-1 py-0.5 font-extrabold ${
                                                  expectedShoe === 'forbidden'
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-indigo-100 text-indigo-900'
                                                }`}
                                              >
                                                {expectedShoe === 'forbidden' ? '有樁咀 · 勿用' : '有樁咀'}
                                              </span>
                                            )}
                                            {itemHasBb && (
                                              <span
                                                className={`rounded px-1 py-0.5 font-extrabold ${
                                                  expectedShoe === 'required'
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-teal-100 text-teal-900'
                                                }`}
                                              >
                                                {expectedShoe === 'required' ? '黑油 · 勿用' : '黑油'}
                                              </span>
                                            )}
                                            {isSampleStockItem(it) && (
                                              <span className="rounded bg-purple-100 px-1 py-0.5 font-extrabold text-purple-900">
                                                Sample -2m
                                              </span>
                                            )}
                                            {it.lenM !== null && (
                                              <span className="tabular-nums text-slate-600">{it.lenM}m</span>
                                            )}
                                            {it.pileNo ? (
                                              <span className="rounded bg-slate-200 px-1 py-0.5 font-bold text-slate-700">
                                                {it.pileNo}
                                              </span>
                                            ) : (
                                              <span className="rounded bg-emerald-100 px-1 py-0.5 font-bold text-emerald-800">
                                                庫存
                                              </span>
                                            )}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              {matchedStock && conflicts.length === 0 && (
                                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${isSampleStockItem(matchedStock) ? 'bg-purple-100 text-purple-950' : 'bg-slate-100 text-slate-700'}`}>
                                  {isSampleStockItem(matchedStock) ? 'Sample -2m · ' : ''}
                                  {matchedStock.lenM !== null ? `${matchedStock.lenM}m` : '-'} · {matchedStock.heat || '無爐號'}
                                  {matchedStock.bitumenDate ? ` · 黑油 ${matchedStock.bitumenDate}` : ''}
                                </span>
                              )}

                              {conflicts.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[10.5px] font-extrabold text-red-800">
                                  <TriangleAlert className="h-3 w-3" />
                                  重號警示：已用於 {conflicts.map((c) => c.pileNo).join('、')}
                                </span>
                              )}

                              {compliance.severity === 'error' && (
                                <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                                  <TriangleAlert className="h-3 w-3 shrink-0" />
                                  {compliance.message}
                                </span>
                              )}

                              {compliance.severity === 'warning' && (
                                <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-950">
                                  <TriangleAlert className="h-3 w-3 shrink-0" />
                                  {compliance.message}
                                </span>
                              )}

                              {compliance.severity === 'info' && (
                                <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10.5px] font-semibold text-sky-900">
                                  {compliance.message}
                                </span>
                              )}

                              {compliance.severity === 'ok' && compliance.message && (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                                  <Check className="h-3 w-3 shrink-0" />
                                  {compliance.message}
                                </span>
                              )}

                              {(slots.length > 1 || slot.sectionNo || slot.serialNo) && (
                                <button
                                  type="button"
                                  onClick={() => removeSlot(slotIdx)}
                                  title="移除此節"
                                  className="rounded-md px-1.5 py-0.5 text-xs font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                >
                                  ×
                                </button>
                              )}

                              {slotIdx === slots.length - 1 && slots.length < 4 && (
                                <button
                                  type="button"
                                  onClick={() => addSlot()}
                                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:border-slate-500 hover:bg-slate-50 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  加節
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {coverage.exceedsKnownLen && coverage.missingSections.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950">
                          <span className="inline-flex items-center gap-1.5">
                            <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                            已選節數實長僅覆蓋至 {coverage.coveredEndM?.toFixed(2)}m，低於收工深度 {coverage.toDepthM?.toFixed(1)}m，請補填 {coverage.missingSections.join('、')}
                          </span>
                          <button
                            type="button"
                            onClick={appendMissingSuggested}
                            className="shrink-0 rounded-md border border-amber-400 bg-amber-200 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-950 transition hover:bg-amber-300 cursor-pointer"
                          >
                            + 補加 {coverage.missingSections.join('+')}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Validation feedback, zone tag, carryover tag, or category tag */}
                {(validation.severity === 'error' ||
                  validation.severity === 'warning' ||
                  validation.categoryBadge ||
                  pileZone ||
                  prevRecord ||
                  depthInvalid) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs lg:mt-1.5 lg:text-[11px]">
                    {pileZone && (
                      <span className={`rounded border px-1.5 py-0.5 font-bold ${getZoneBadgeClass(pileZone)}`}>
                        Zone {pileZone}
                      </span>
                    )}
                    {validation.categoryBadge && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                        {section === 'driven' && validation.categoryBadge === 'Refusal 預鑽樁'
                          ? 'Refusal · 底節 S1 必用有樁咀'
                          : section === 'driven' && validation.categoryBadge === 'N200 Pre-bore'
                            ? 'N200 · 必用無樁咀'
                            : validation.categoryBadge}
                      </span>
                    )}
                    {prevRecord && !hasMismatchWithPrev && (
                      <span
                        className={`tabular-nums rounded border px-1.5 py-0.5 font-semibold ${
                          prevRecord.source === 'same_day'
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                            : 'border-sky-200 bg-sky-50 text-sky-800'
                        }`}
                      >
                        {prevRecord.source === 'same_day'
                          ? `接續今日 ${prevRecord.machine || '前行'} ${prevRecord.fromDepth}-${prevRecord.toDepth}m`
                          : `接續 ${formatShortDisplayDate(prevRecord.date)} 進度 ${prevRecord.fromDepth}-${prevRecord.toDepth}m`}
                      </span>
                    )}
                    {prevRecord && hasMismatchWithPrev && (
                      <button
                        type="button"
                        onClick={() => applyCarryoverDepth(row.id, prevRecord.toDepth)}
                        className={`tabular-nums rounded border px-2 py-0.5 font-bold transition cursor-pointer ${
                          prevRecord.source === 'same_day'
                            ? 'border-indigo-300 bg-indigo-100 text-indigo-900 hover:bg-indigo-200'
                            : 'border-sky-300 bg-sky-100 text-sky-900 hover:bg-sky-200'
                        }`}
                      >
                        {prevRecord.source === 'same_day'
                          ? `今日 ${prevRecord.machine || '前行'} 至 ${prevRecord.toDepth}m · 套用 ${prevRecord.toDepth}m`
                          : `上次 ${formatShortDisplayDate(prevRecord.date)} 至 ${prevRecord.toDepth}m · 套用 ${prevRecord.toDepth}m`}
                      </button>
                    )}
                    {prevRecord && (prevRecord.status === 'final_set' || prevRecord.status === 'completed') && (
                      <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">
                        {prevRecord.status === 'final_set' ? '先前已標記 Final Set' : '先前已標記完成'}
                      </span>
                    )}
                    {depthInvalid && <span className="font-semibold text-red-600">終點深度細過起點，請檢查數字</span>}
                    {validation.severity !== 'ok' && validation.severity !== 'empty' && validation.message && (
                      <span className={validation.severity === 'error' ? 'font-semibold text-red-700' : 'font-medium text-amber-800'}>
                        {validation.message}
                      </span>
                    )}
                    {validation.suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => selectPileCandidate(row.id, sug)}
                        className="rounded-md border border-amber-400 bg-amber-100 px-2 py-0.5 font-bold text-amber-950 transition hover:bg-amber-200 cursor-pointer"
                      >
                        改為 {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Idle machine notes */}
      {idleNotes.length > 0 && onUpdateIdleNote && onRemoveIdleNote && (
        <div className="mt-3 space-y-2 border-t border-dashed border-[#E2DFD7] pt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">當日無生產機組／執場狀態</div>
          {idleNotes.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E2DA] bg-[#FAF9F5] p-2">
              <input
                type="text"
                value={item.machine}
                list={`machines-${section}`}
                onChange={(e) => onUpdateIdleNote(item.id, { machine: e.target.value.toUpperCase() })}
                onBlur={(e) => onRegisterMachine?.(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onRegisterMachine?.(e.currentTarget.value);
                }}
                placeholder="機組 如 SC16"
                className="w-24 rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 text-xs font-bold uppercase text-slate-800 outline-none focus:border-slate-900"
              />
              <input
                type="text"
                value={item.note}
                onChange={(e) => onUpdateIdleNote(item.id, { note: e.target.value })}
                placeholder="狀態 如：全日維修保養及執場"
                className="min-w-[180px] flex-1 rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-slate-900"
              />
              <button
                type="button"
                onClick={() => onRemoveIdleNote(item.id)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
              >
                <Trash className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {extraFooter}

      <datalist id={`machines-${section}`}>
        {machines.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </section>
  );
};
