import React, { useMemo, useRef, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type { HPileStockItem, MachineIdleNote, PileEntryRow, PileStatus, SectionKey } from '../types';
import { getPileZone, getZoneBadgeClass } from '../data/site2Zones';
import {
  filterSerialCandidates,
  findSerialConflicts,
  findStockItem,
  normalizeSerial,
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
  onChangeRows,
  idleNotes = [],
  onAddIdleNote,
  onUpdateIdleNote,
  onRemoveIdleNote,
  extraFooter,
}) => {
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [focusedSerialRowId, setFocusedSerialRowId] = useState<string | null>(null);
  const toInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const accent = ACCENT_MAP[accentColor];
  const sectionTotal = useMemo(() => sumSectionMeters(rows), [rows]);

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
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<PileEntryRow>) => {
    const normalizedPatch: Partial<PileEntryRow> =
      'fromDepth' in patch && patch.fromAutoFilled === undefined
        ? { ...patch, fromAutoFilled: false }
        : patch;
    const mapped = rows.map((r) => (r.id === id ? { ...r, ...normalizedPatch } : r));
    if ('pileNo' in patch) {
      onChangeRows(reconcileSectionCarryover(mapped, section, historicalDepths, currentDate, id));
    } else if ('toDepth' in patch || 'machine' in patch || 'status' in patch) {
      onChangeRows(reconcileSectionCarryover(mapped, section, historicalDepths, currentDate));
    } else {
      onChangeRows(mapped);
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
    onChangeRows(reconcileSectionCarryover(mapped, section, historicalDepths, currentDate));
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

                      {(section === 'prebore' || section === 'pipe' || section === 'predrill') && (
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

                {/* Optional S1–S4 Section & Control Serial No. for Driven H-Pile */}
                {section === 'driven' && (() => {
                  const serialCands =
                    focusedSerialRowId === row.id && stockItems.length > 0
                      ? filterSerialCandidates(row.serialNo || '', stockItems, 10)
                      : [];
                  const matchedStock = row.serialNo ? findStockItem(row.serialNo, stockItems) : undefined;
                  const conflicts = findSerialConflicts(row.serialNo, row.pileNo, serialUsageMap);
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-dashed border-[#E6E3DC] pt-2">
                      <div className="inline-flex items-center gap-1">
                        <span className="mr-0.5 text-[11px] font-bold text-slate-500">節數</span>
                        {(['S1', 'S2', 'S3', 'S4'] as const).map((sec) => {
                          const active = row.sectionNo === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => updateRow(row.id, { sectionNo: active ? '' : sec })}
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

                      <div className="relative min-w-[140px] flex-1 sm:max-w-[210px]">
                        <input
                          type="text"
                          value={row.serialNo || ''}
                          onFocus={() => setFocusedSerialRowId(row.id)}
                          onBlur={() =>
                            window.setTimeout(() => setFocusedSerialRowId((cur) => (cur === row.id ? null : cur)), 160)
                          }
                          onChange={(e) => updateRow(row.id, { serialNo: normalizeSerial(e.target.value) })}
                          placeholder="工字 Serial 如 B0074"
                          className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs font-bold uppercase outline-none ${
                            conflicts.length > 0
                              ? 'border-red-400 text-red-900 focus:border-red-600'
                              : matchedStock
                                ? 'border-emerald-400 text-slate-900 focus:border-emerald-600'
                                : 'border-[#D8D4CA] text-slate-900 focus:border-slate-900'
                          }`}
                        />
                        {serialCands.length > 0 && row.serialNo !== serialCands[0]?.serial && (
                          <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                            {serialCands.map((it) => (
                              <button
                                key={it.serial}
                                type="button"
                                onMouseDown={(ev) => {
                                  ev.preventDefault();
                                  updateRow(row.id, { serialNo: it.serial });
                                  setFocusedSerialRowId(null);
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-amber-50 cursor-pointer"
                              >
                                <span className="font-mono font-extrabold text-slate-900">{it.serial}</span>
                                <span className="flex items-center gap-1 text-[10px]">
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
                            ))}
                          </div>
                        )}
                      </div>

                      {matchedStock && conflicts.length === 0 && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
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
                        {validation.categoryBadge}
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
