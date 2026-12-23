import React, { useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { getPileZone, getZoneBadgeClass } from '../data/site2Zones';
import type { HPileStockItem, JointNo, SplicingAction, SplicingNdtEntry } from '../types';
import {
  checkPileShoeCompliance,
  filterSerialCandidatesForPile,
  findSerialConflicts,
  findStockItem,
  isSampleStockItem,
  normalizeSerial,
  type QcStatusRecord,
  type SerialUsageRecord,
} from '../utils/hpileStock';
import { filterPileSuggestions, normalizePileId, validatePileNo } from '../utils/pileValidator';

interface SplicingNdtCardProps {
  sectionNumber: number;
  rows: SplicingNdtEntry[];
  stockItems: HPileStockItem[];
  serialUsageMap?: Map<string, SerialUsageRecord[]>;
  qcMap?: Map<string, QcStatusRecord>;
  liveZones?: Record<string, string>;
  onChangeRows: (next: SplicingNdtEntry[]) => void;
  onShowToast?: (msg: string) => void;
}

const COMMON_WELDERS = ['SW10', 'SW09', 'SW08', 'SW07', 'SW06', 'SW05', 'SW04'];

const JOINT_META: Record<JointNo, string> = {
  J1: 'J1 駁 S2',
  J2: 'J2 駁 S3',
  J3: 'J3 駁 S4',
};

const ACTION_OPTIONS: Array<{ key: SplicingAction; label: string; activeCls: string }> = [
  { key: 'spliced', label: '駁樁完成', activeCls: 'border-amber-600 bg-amber-600 text-white' },
  { key: 'ndt_pass', label: '驗焊合格', activeCls: 'border-sky-700 bg-sky-700 text-white' },
];

function makeId(): string {
  return `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const SplicingNdtCard: React.FC<SplicingNdtCardProps> = ({
  sectionNumber,
  rows,
  stockItems,
  serialUsageMap,
  qcMap,
  liveZones,
  onChangeRows,
  onShowToast,
}) => {
  const [focusedPileId, setFocusedPileId] = useState<string | null>(null);
  const [focusedSerialId, setFocusedSerialId] = useState<string | null>(null);

  const addRow = (action: SplicingAction) => {
    onChangeRows([
      ...rows,
      {
        id: makeId(),
        pileNo: '',
        joint: 'J1',
        serialNo: '',
        welderNo: '',
        action,
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<SplicingNdtEntry>) => {
    onChangeRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    onChangeRows(rows.filter((r) => r.id !== id));
    onShowToast?.('已刪除一筆駁樁驗焊紀錄');
  };

  const splicedCnt = rows.filter((r) => r.action === 'spliced' || r.action === 'spliced_and_ndt_pass').length;
  const ndtCnt = rows.filter((r) => r.action === 'ndt_pass' || r.action === 'spliced_and_ndt_pass').length;

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EFECE6] pb-3.5">
        <div className="flex items-start gap-2.5">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600" />
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {sectionNumber}. 駁樁及驗焊紀錄
            </h2>
            <p className="text-xs text-slate-500">
              記錄 Joint 口 J1 至 J3、駁入工字 Serial No.、焊工號與驗焊結果 · 自動同步狀態地圖待驗焊提示
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
            駁樁 {splicedCnt} 口
          </span>
          <span className="tabular-nums rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-extrabold text-sky-900">
            驗焊 {ndtCnt} 口
          </span>
        </div>
      </div>

      <datalist id="p4030-welder-presets">
        {COMMON_WELDERS.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500">快速新增：</span>
        {ACTION_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => addRow(opt.key)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DDD9CF] bg-[#FAF9F5] px-2.5 py-1.5 text-xs font-bold text-slate-800 transition hover:border-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {opt.label}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2.5">
        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2DFD7] bg-[#FAF9F5] px-4 py-4 text-center text-xs text-slate-500">
            暫無駁樁或驗焊紀錄 — 點選上方按鈕新增今日 Joint 口與工字 Serial No.
          </div>
        ) : (
          rows.map((row) => {
            const val = validatePileNo(row.pileNo, 'driven');
            const zone = row.pileNo.trim() ? getPileZone(row.pileNo, liveZones) : undefined;
            const pileCands = focusedPileId === row.id ? filterPileSuggestions(row.pileNo, 'driven', 10) : [];
            const serialCands =
              focusedSerialId === row.id && stockItems.length > 0
                ? filterSerialCandidatesForPile(row.serialNo, stockItems, qcMap, 'forbidden', 12)
                : [];
            const matchedStock = row.serialNo ? findStockItem(row.serialNo, stockItems) : undefined;
            const conflicts = findSerialConflicts(row.serialNo, row.pileNo, serialUsageMap);
            const mappedSec = row.joint === 'J1' ? 'S2' : row.joint === 'J2' ? 'S3' : 'S4';
            const shoeCompliance = checkPileShoeCompliance(
              row.pileNo,
              mappedSec,
              row.serialNo,
              qcMap,
              `駁樁 ${row.joint} 上節`
            );

            return (
              <div
                key={row.id}
                className={`rounded-xl border p-3 transition ${
                  conflicts.length > 0 || val.severity === 'error' || shoeCompliance.severity === 'error'
                    ? 'border-red-300 bg-red-50/40'
                    : 'border-[#E6E3DC] bg-[#FCFBF8]'
                }`}
              >
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-center">
                  {/* Pile No. */}
                  <div className="relative col-span-1 sm:col-span-3">
                    <label className="mb-1 block text-[10px] font-bold text-slate-500">樁號</label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={row.pileNo}
                        onFocus={() => setFocusedPileId(row.id)}
                        onBlur={() =>
                          window.setTimeout(() => setFocusedPileId((cur) => (cur === row.id ? null : cur)), 160)
                        }
                        onChange={(e) => updateRow(row.id, { pileNo: normalizePileId(e.target.value) })}
                        placeholder="如 AP1"
                        className={`w-full rounded-lg border bg-white py-2 pl-2.5 pr-7 font-mono text-xs font-extrabold uppercase outline-none ${
                          val.severity === 'error'
                            ? 'border-red-400'
                            : val.severity === 'ok'
                              ? 'border-emerald-400'
                              : 'border-[#D8D4CA]'
                        }`}
                      />
                      {val.severity === 'ok' && (
                        <Check className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </div>
                    {focusedPileId === row.id && pileCands.length > 0 && row.pileNo !== pileCands[0] && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                        {pileCands.map((cand) => (
                          <button
                            key={cand}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              updateRow(row.id, { pileNo: cand });
                              setFocusedPileId(null);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left font-mono text-xs font-bold hover:bg-indigo-50 cursor-pointer"
                          >
                            <span>{cand}</span>
                            {getPileZone(cand, liveZones) && (
                              <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                                {getPileZone(cand, liveZones)}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Joint */}
                  <div className="col-span-1 sm:col-span-2">
                    <label className="mb-1 block text-[10px] font-bold text-slate-500">Joint 口</label>
                    <select
                      value={row.joint}
                      onChange={(e) => updateRow(row.id, { joint: e.target.value as JointNo })}
                      className="w-full rounded-lg border border-[#D8D4CA] bg-white px-2 py-2 text-xs font-extrabold text-slate-900 outline-none focus:border-slate-900"
                    >
                      {(['J1', 'J2', 'J3'] as const).map((j) => (
                        <option key={j} value={j}>
                          {JOINT_META[j]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Spliced Serial No. */}
                  <div className="relative col-span-1 sm:col-span-3">
                    <label className="mb-1 block text-[10px] font-bold text-slate-500">駁入 Serial No.</label>
                    <input
                      type="text"
                      value={row.serialNo}
                      onFocus={() => setFocusedSerialId(row.id)}
                      onBlur={() =>
                        window.setTimeout(() => setFocusedSerialId((cur) => (cur === row.id ? null : cur)), 160)
                      }
                      onChange={(e) => updateRow(row.id, { serialNo: normalizeSerial(e.target.value) })}
                      placeholder="如 B0044"
                      className={`w-full rounded-lg border bg-white px-2.5 py-2 font-mono text-xs font-bold uppercase outline-none ${
                        conflicts.length > 0 || shoeCompliance.severity === 'error'
                          ? 'border-red-400 text-red-900'
                          : matchedStock
                            ? 'border-emerald-400 text-slate-900'
                            : 'border-[#D8D4CA] text-slate-900'
                      }`}
                    />
                    {serialCands.length > 0 && row.serialNo !== serialCands[0]?.serial && (
                      <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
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
                                updateRow(row.id, { serialNo: it.serial });
                                setFocusedSerialId(null);
                              }}
                              className="flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-indigo-50 cursor-pointer"
                            >
                              <span className="font-mono font-extrabold text-slate-900">{it.serial}</span>
                              <span className="flex flex-wrap items-center justify-end gap-1 text-[10px] text-slate-500">
                                {itemHasShoe && (
                                  <span className="rounded bg-rose-600 px-1 py-0.5 font-extrabold text-white">
                                    有樁咀 · 勿用
                                  </span>
                                )}
                                {itemHasBb && (
                                  <span className="rounded bg-teal-100 px-1 py-0.5 font-extrabold text-teal-900">
                                    黑油
                                  </span>
                                )}
                                {isSampleStockItem(it) && (
                                  <span className="rounded bg-purple-100 px-1 py-0.5 font-extrabold text-purple-900">
                                    Sample -2m
                                  </span>
                                )}
                                <span>
                                  {it.lenM !== null ? `${it.lenM}m` : '-'}
                                  {it.pileNo ? ` · ${it.pileNo}` : ' · 庫存'}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Welder */}
                  <div className="col-span-1 sm:col-span-3">
                    <label className="mb-1 block text-[10px] font-bold text-slate-500">焊工號 選填</label>
                    <input
                      type="text"
                      list="p4030-welder-presets"
                      value={row.welderNo}
                      onChange={(e) => updateRow(row.id, { welderNo: e.target.value.toUpperCase().trim() })}
                      placeholder="如 SW10"
                      className="w-full rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-2 font-mono text-xs font-bold uppercase text-slate-900 outline-none focus:border-slate-900"
                    />
                  </div>

                  {/* Delete */}
                  <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-4">
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      aria-label="刪除此筆駁樁紀錄"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Action pills & metadata */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ACTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateRow(row.id, { action: opt.key })}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                          row.action === opt.key
                            ? opt.activeCls
                            : 'border-[#D8D4CA] bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    {row.action === 'spliced_and_ndt_pass' && (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        舊紀錄：駁樁及驗焊
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    {zone && (
                      <span className={`rounded border px-1.5 py-0.5 font-bold ${getZoneBadgeClass(zone)}`}>
                        Zone {zone}
                      </span>
                    )}
                    {matchedStock && conflicts.length === 0 && (
                      <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${isSampleStockItem(matchedStock) ? 'bg-purple-100 text-purple-950' : 'bg-slate-100 text-slate-700'}`}>
                        {isSampleStockItem(matchedStock) ? 'Sample -2m · ' : ''}
                        {matchedStock.lenM !== null ? `${matchedStock.lenM}m` : '-'} · {matchedStock.heat || '無爐號'}
                      </span>
                    )}
                    {conflicts.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 font-extrabold text-red-800">
                        <TriangleAlert className="h-3 w-3" />
                        重號警示：已用於 {conflicts.map((c) => c.pileNo).join('、')}
                      </span>
                    )}
                    {shoeCompliance.severity === 'error' && (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-extrabold text-white">
                        <TriangleAlert className="h-3 w-3 shrink-0" />
                        {shoeCompliance.message}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
