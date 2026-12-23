import React, { useMemo, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type {
  BitumenBevelEntry,
  BitumenCheckScope,
  CutHPileEntry,
  HPileStockItem,
} from '../types';
import {
  filterSerialCandidates,
  findStockItem,
  normalizeSerial,
  parseBatchSerialList,
  suggestNextOffcutSerial,
} from '../utils/hpileStock';

interface HPileQcCutCardProps {
  sectionNumber: number;
  bitumenRows: BitumenBevelEntry[];
  cutRows: CutHPileEntry[];
  stockItems: HPileStockItem[];
  onChangeBitumenRows: (next: BitumenBevelEntry[]) => void;
  onChangeCutRows: (next: CutHPileEntry[]) => void;
  onShowToast?: (msg: string) => void;
}

const SCOPE_OPTIONS: Array<{ key: BitumenCheckScope; label: string }> = [
  { key: 'both', label: '黑油及斜口' },
  { key: 'bitumen', label: '僅收黑油' },
  { key: 'bevel', label: '僅收斜口' },
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function calcRemain(origStr: string, cutStr: string): string {
  const o = Number.parseFloat(origStr);
  const c = Number.parseFloat(cutStr);
  if (!Number.isFinite(o) || !Number.isFinite(c) || c <= 0) return '';
  const rem = o - c;
  return rem >= 0 ? rem.toFixed(2) : '';
}

export const HPileQcCutCard: React.FC<HPileQcCutCardProps> = ({
  sectionNumber,
  bitumenRows,
  cutRows,
  stockItems,
  onChangeBitumenRows,
  onChangeCutRows,
  onShowToast,
}) => {
  const [subTab, setSubTab] = useState<'bitumen' | 'cut'>('bitumen');
  const [batchScope, setBatchScope] = useState<BitumenCheckScope>('both');
  const [batchText, setBatchText] = useState('');
  const [quickSerial, setQuickSerial] = useState('');
  const [focusedCutId, setFocusedCutId] = useState<string | null>(null);

  const parsedBatchSerials = useMemo(() => parseBatchSerialList(batchText), [batchText]);

  const mergeBitumenSerials = (serials: string[], scope: BitumenCheckScope) => {
    const clean = serials.map(normalizeSerial).filter(Boolean);
    if (clean.length === 0) return;
    const next = [...bitumenRows];
    let added = 0;
    let updated = 0;
    for (const s of clean) {
      const idx = next.findIndex((r) => normalizeSerial(r.serialNo) === s);
      if (idx >= 0) {
        next[idx] = { ...next[idx], scope };
        updated += 1;
      } else {
        next.push({ id: makeId('bb'), serialNo: s, scope });
        added += 1;
      }
    }
    onChangeBitumenRows(next);
    const parts: string[] = [];
    if (added > 0) parts.push(`新增 ${added} 支`);
    if (updated > 0) parts.push(`更新 ${updated} 支`);
    onShowToast?.(`收黑油及斜口已${parts.join('、')}`);
  };

  const handleBatchAddBitumen = () => {
    if (parsedBatchSerials.length === 0) return;
    mergeBitumenSerials(parsedBatchSerials, batchScope);
    setBatchText('');
  };

  const handleQuickAddBitumen = () => {
    const s = normalizeSerial(quickSerial);
    if (!s) return;
    mergeBitumenSerials([s], batchScope);
    setQuickSerial('');
  };

  const addCutRow = () => {
    onChangeCutRows([
      ...cutRows,
      {
        id: makeId('cut'),
        parentSerial: '',
        origLenM: '',
        newSerial: '',
        cutLenM: '',
        remainLenM: '',
        targetPileNo: '',
        remark: '',
      },
    ]);
  };

  const updateCutRow = (id: string, patch: Partial<CutHPileEntry>) => {
    onChangeCutRows(cutRows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const selectParentSerial = (rowId: string, item: HPileStockItem) => {
    const cur = cutRows.find((r) => r.id === rowId);
    const origLenM = item.lenM !== null ? String(item.lenM) : cur?.origLenM || '';
    const newSerial = suggestNextOffcutSerial(
      item.serial,
      stockItems,
      cutRows.filter((r) => r.id !== rowId)
    );
    const remainLenM = cur?.cutLenM ? calcRemain(origLenM, cur.cutLenM) : cur?.remainLenM || '';
    updateCutRow(rowId, {
      parentSerial: item.serial,
      origLenM,
      newSerial,
      remainLenM,
    });
    setFocusedCutId(null);
  };

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-[0_1px_3px_rgba(17,24,39,0.04)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-teal-700" />
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              {sectionNumber}. 工字物料 QC 及斬工字
            </h2>
            <p className="text-xs text-slate-500">
              對接最新工字總表 {stockItems.length} 支 Serial No. · 記錄收黑油、斜口與斬工字餘料
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-900">
            黑油斜口 {bitumenRows.length} 支
          </span>
          <span className="tabular-nums rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
            斬工字 {cutRows.length} 筆
          </span>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setSubTab('bitumen')}
          className={`min-h-10 rounded-lg px-2 py-2 text-xs font-extrabold transition cursor-pointer sm:text-[13px] ${
            subTab === 'bitumen'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          收黑油及斜口
        </button>
        <button
          type="button"
          onClick={() => setSubTab('cut')}
          className={`min-h-10 rounded-lg px-2 py-2 text-xs font-extrabold transition cursor-pointer sm:text-[13px] ${
            subTab === 'cut'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          斬工字紀錄
        </button>
      </div>

      {subTab === 'bitumen' ? (
        <div className="mt-3 space-y-3">
          {/* Scope pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-600">檢查項目：</span>
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setBatchScope(opt.key)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  batchScope === opt.key
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-[#D8D4CA] bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Batch paste */}
          <div className="rounded-xl border border-dashed border-[#CFCAC0] bg-[#FAF9F5] p-3">
            <textarea
              rows={3}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={'批量貼上工字 Serial No.，如：\nA0125, B0074, B0075\nB0076 B0077'}
              className="w-full rounded-xl border border-[#D8D4CA] bg-white p-2.5 font-mono text-xs uppercase leading-relaxed text-slate-900 outline-none focus:border-teal-700"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600">
                {batchText.trim()
                  ? `偵測到 ${parsedBatchSerials.length} 支 Serial No.`
                  : '支援換行、逗號、分號或空格分隔'}
              </span>
              <button
                type="button"
                disabled={parsedBatchSerials.length === 0}
                onClick={handleBatchAddBitumen}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-teal-800 disabled:opacity-45 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                批量加入
              </button>
            </div>
          </div>

          {/* Quick single add */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={quickSerial}
              onChange={(e) => setQuickSerial(normalizeSerial(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickAddBitumen();
                }
              }}
              placeholder="單支 Serial No. 如 A0125"
              className="h-9 flex-1 rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 font-mono text-xs font-bold uppercase outline-none focus:border-teal-700 focus:bg-white"
            />
            <button
              type="button"
              onClick={handleQuickAddBitumen}
              disabled={!quickSerial.trim()}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#D8D4CA] bg-white px-3 text-xs font-extrabold text-slate-800 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              新增
            </button>
          </div>

          {bitumenRows.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#E5E2DA] bg-[#FAF9F5] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700">已加入 {bitumenRows.length} 支</span>
                <button
                  type="button"
                  onClick={() => onChangeBitumenRows([])}
                  className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  清空本類
                </button>
              </div>
              {bitumenRows.map((row) => {
                const st = findStockItem(row.serialNo, stockItems);
                return (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DFD7] bg-white px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900">{row.serialNo}</span>
                      {st ? (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                          <Check className="h-3 w-3" />
                          {st.lenM !== null ? `${st.lenM}m` : '-'} · {st.heat || '無爐號'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          <TriangleAlert className="h-3 w-3" />
                          總表未載
                        </span>
                      )}
                      {st?.bitumenDate && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          總表已有黑油日期 {st.bitumenDate}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={row.scope}
                        onChange={(e) =>
                          onChangeBitumenRows(
                            bitumenRows.map((r) =>
                              r.id === row.id ? { ...r, scope: e.target.value as BitumenCheckScope } : r
                            )
                          )
                        }
                        className="rounded-lg border border-[#D8D4CA] bg-[#FAF9F5] px-2 py-1 text-[11px] font-bold text-slate-800 outline-none"
                      >
                        {SCOPE_OPTIONS.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onChangeBitumenRows(bitumenRows.filter((r) => r.id !== row.id))}
                        aria-label="刪除此筆黑油斜口紀錄"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              選原支 Serial No. 自動帶入原長並建議 -A 或 -B 餘料編號
            </span>
            <button
              type="button"
              onClick={addCutRow}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              新增斬工字
            </button>
          </div>

          {cutRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E2DFD7] bg-[#FAF9F5] px-4 py-4 text-center text-xs text-slate-500">
              暫無斬工字紀錄 — 點選右上按鈕登記原支、斬出長度與餘料編號
            </div>
          ) : (
            cutRows.map((row) => {
              const cands =
                focusedCutId === row.id && stockItems.length > 0
                  ? filterSerialCandidates(row.parentSerial, stockItems, 10)
                  : [];
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[#E6E3DC] bg-[#FCFBF8] p-3 space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-end">
                    <div className="relative col-span-1 sm:col-span-3">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">原支 Serial No.</label>
                      <input
                        type="text"
                        value={row.parentSerial}
                        onFocus={() => setFocusedCutId(row.id)}
                        onBlur={() =>
                          window.setTimeout(() => setFocusedCutId((cur) => (cur === row.id ? null : cur)), 160)
                        }
                        onChange={(e) => {
                          const norm = normalizeSerial(e.target.value);
                          const st = findStockItem(norm, stockItems);
                          updateCutRow(row.id, {
                            parentSerial: norm,
                            origLenM: st && st.lenM !== null ? String(st.lenM) : row.origLenM,
                          });
                        }}
                        placeholder="如 A0349"
                        className="w-full rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 font-mono text-xs font-extrabold uppercase outline-none focus:border-slate-900"
                      />
                      {cands.length > 0 && row.parentSerial !== cands[0]?.serial && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                          {cands.map((it) => (
                            <button
                              key={it.serial}
                              type="button"
                              onMouseDown={(ev) => {
                                ev.preventDefault();
                                selectParentSerial(row.id, it);
                              }}
                              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-amber-50 cursor-pointer"
                            >
                              <span className="font-mono font-extrabold text-slate-900">{it.serial}</span>
                              <span className="tabular-nums text-[10px] text-slate-600">
                                {it.lenM !== null ? `${it.lenM}m` : '-'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="col-span-1 sm:col-span-3">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">斬後新編號</label>
                      <input
                        type="text"
                        value={row.newSerial}
                        onChange={(e) => updateCutRow(row.id, { newSerial: normalizeSerial(e.target.value) })}
                        placeholder="如 A0349-A"
                        className="w-full rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 font-mono text-xs font-bold uppercase outline-none focus:border-slate-900"
                      />
                    </div>

                    <div className="col-span-1 sm:col-span-2">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">原長 m</label>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={row.origLenM}
                        onChange={(e) => {
                          const origLenM = e.target.value;
                          updateCutRow(row.id, {
                            origLenM,
                            remainLenM: calcRemain(origLenM, row.cutLenM) || row.remainLenM,
                          });
                        }}
                        placeholder="12.00"
                        className="tabular-nums w-full rounded-lg border border-[#D8D4CA] bg-white px-2 py-1.5 font-mono text-xs font-bold outline-none focus:border-slate-900"
                      />
                    </div>

                    <div className="col-span-1 sm:col-span-2">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">斬出長度 m</label>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={row.cutLenM}
                        onChange={(e) => {
                          const cutLenM = e.target.value;
                          updateCutRow(row.id, {
                            cutLenM,
                            remainLenM: calcRemain(row.origLenM, cutLenM),
                          });
                        }}
                        placeholder="4.66"
                        className="tabular-nums w-full rounded-lg border border-[#D8D4CA] bg-white px-2 py-1.5 font-mono text-xs font-bold outline-none focus:border-slate-900"
                      />
                    </div>

                    <div className="col-span-1 sm:col-span-2">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">餘料長 m</label>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={row.remainLenM}
                        onChange={(e) => updateCutRow(row.id, { remainLenM: e.target.value })}
                        placeholder="自動計"
                        className="tabular-nums w-full rounded-lg border border-sky-300 bg-sky-50/60 px-2 py-1.5 font-mono text-xs font-bold text-sky-950 outline-none focus:border-sky-700"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={row.targetPileNo}
                      onChange={(e) => updateCutRow(row.id, { targetPileNo: e.target.value.toUpperCase() })}
                      placeholder="去向樁號或填 留用庫存"
                      className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#D8D4CA] bg-white px-2.5 text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                    />
                    <input
                      type="text"
                      value={row.remark || ''}
                      onChange={(e) => updateCutRow(row.id, { remark: e.target.value })}
                      placeholder="備註 選填"
                      className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#D8D4CA] bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => onChangeCutRows(cutRows.filter((r) => r.id !== row.id))}
                      aria-label="刪除此筆斬工字紀錄"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
