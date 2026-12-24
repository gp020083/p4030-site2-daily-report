import React, { useMemo, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import type {
  BitumenBevelEntry,
  CutHPileEntry,
  DailyReportState,
  HPileStockItem,
  HistoryRecord,
  PileShoeEntry,
} from '../types';
import {
  buildSerialToPileMap,
  evaluateCutPileTopCutoff,
  filterSerialCandidates,
  findStockItem,
  getBitumenConflicts,
  getShoeConflicts,
  isSampleStockItem,
  normalizeSerial,
  parseBatchSerialList,
  suggestNextOffcutSerial,
  type CutPileCutoffCheck,
  type KnownSectionRecord,
  type PileElevationMeta,
  type QcConflictSummary,
  type QcStatusRecord,
  type SerialUsageRecord,
} from '../utils/hpileStock';
import { filterPileSuggestions, normalizePileId } from '../utils/pileValidator';
import { formatCutEntryParts } from '../utils/formatter';

interface HPileQcCutCardProps {
  sectionNumber: number;
  bitumenRows: BitumenBevelEntry[];
  pileShoeRows: PileShoeEntry[];
  cutRows: CutHPileEntry[];
  stockItems: HPileStockItem[];
  pileKnownSections?: Record<string, KnownSectionRecord[]>;
  pileElevationMap?: Record<string, PileElevationMeta>;
  history?: HistoryRecord[];
  currentDraft?: DailyReportState;
  cutCutoffIssues?: CutPileCutoffCheck[];
  serialUsageMap?: Map<string, SerialUsageRecord[]>;
  qcMap: Map<string, QcStatusRecord>;
  draftConflicts: QcConflictSummary[];
  onChangeBitumenRows: (next: BitumenBevelEntry[]) => void;
  onChangePileShoeRows: (next: PileShoeEntry[]) => void;
  onChangeCutRows: (next: CutHPileEntry[]) => void;
  onShowToast?: (msg: string) => void;
}

function fmtMpd3(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '-';
  return `${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
}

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
  pileShoeRows,
  cutRows,
  stockItems,
  pileKnownSections = {},
  pileElevationMap = {},
  history = [],
  currentDraft,
  cutCutoffIssues = [],
  serialUsageMap,
  qcMap,
  draftConflicts,
  onChangeBitumenRows,
  onChangePileShoeRows,
  onChangeCutRows,
  onShowToast,
}) => {
  const effectiveDraft = useMemo<DailyReportState>(
    () =>
      currentDraft || {
        date: '',
        site: 'Site 2',
        formatMode: 'optimized',
        baselines: {
          drivenFinalSet: 0,
          drivenTotal: 0,
          preboreCompleted: 0,
          preboreTotal: 0,
          pipeWorked: 0,
          pipeTotal: 0,
        },
        drivenRows: [],
        preboreRows: [],
        pipeRows: [],
        pipeBackfillPiles: '',
        cutHPileRows: cutRows,
        machineNotes: [],
        remarks: '',
        includePredrill: false,
        predrillRows: [],
      },
    [currentDraft, cutRows]
  );
  const [subTab, setSubTab] = useState<'bitumen' | 'shoe' | 'cut'>('bitumen');
  const [batchText, setBatchText] = useState('');
  const [quickSerial, setQuickSerial] = useState('');
  const [shoeBatchText, setShoeBatchText] = useState('');
  const [quickShoeSerial, setQuickShoeSerial] = useState('');
  const [focusedCutId, setFocusedCutId] = useState<string | null>(null);
  const [focusedSourcePileRowId, setFocusedSourcePileRowId] = useState<string | null>(null);

  const parsedBatchSerials = useMemo(() => parseBatchSerialList(batchText), [batchText]);
  const parsedShoeBatchSerials = useMemo(() => parseBatchSerialList(shoeBatchText), [shoeBatchText]);

  const batchBitumenConflictSerials = useMemo(
    () => parsedBatchSerials.filter((s) => getBitumenConflicts(s, qcMap).length > 0),
    [parsedBatchSerials, qcMap]
  );
  const batchShoeConflictSerials = useMemo(
    () => parsedShoeBatchSerials.filter((s) => getShoeConflicts(s, qcMap).length > 0),
    [parsedShoeBatchSerials, qcMap]
  );

  const mergeBitumenSerials = (serials: string[]) => {
    const clean = serials.map(normalizeSerial).filter(Boolean);
    if (clean.length === 0) return;
    const next = [...bitumenRows];
    let added = 0;
    let existed = 0;
    let conflicts = 0;
    for (const s of clean) {
      if (getBitumenConflicts(s, qcMap).length > 0) conflicts += 1;
      const idx = next.findIndex((r) => normalizeSerial(r.serialNo) === s);
      if (idx >= 0) {
        if (next[idx].scope !== 'both') {
          next[idx] = { ...next[idx], scope: 'both' };
        }
        existed += 1;
      } else {
        next.push({ id: makeId('bb'), serialNo: s, scope: 'both' });
        added += 1;
      }
    }
    onChangeBitumenRows(next);
    const parts: string[] = [];
    if (added > 0) parts.push(`新增 ${added} 支`);
    if (existed > 0) parts.push(`略過重複 ${existed} 支`);
    const warnSuffix = conflicts > 0 ? `，注意其中 ${conflicts} 支與收樁咀衝突，請核對紅字警示` : '';
    onShowToast?.(`收黑油及斜口已${parts.join('、')}${warnSuffix}`);
  };

  const handleBatchAddBitumen = () => {
    if (parsedBatchSerials.length === 0) return;
    mergeBitumenSerials(parsedBatchSerials);
    setBatchText('');
  };

  const handleQuickAddBitumen = () => {
    const s = normalizeSerial(quickSerial);
    if (!s) return;
    mergeBitumenSerials([s]);
    setQuickSerial('');
  };

  const mergeShoeSerials = (serials: string[]) => {
    const clean = serials.map(normalizeSerial).filter(Boolean);
    if (clean.length === 0) return;
    const next = [...pileShoeRows];
    let added = 0;
    let existed = 0;
    let conflicts = 0;
    for (const s of clean) {
      if (getShoeConflicts(s, qcMap).length > 0) conflicts += 1;
      const idx = next.findIndex((r) => normalizeSerial(r.serialNo) === s);
      if (idx >= 0) {
        existed += 1;
      } else {
        next.push({ id: makeId('ps'), serialNo: s });
        added += 1;
      }
    }
    onChangePileShoeRows(next);
    const parts: string[] = [];
    if (added > 0) parts.push(`新增 ${added} 支`);
    if (existed > 0) parts.push(`略過重複 ${existed} 支`);
    const warnSuffix = conflicts > 0 ? `，注意其中 ${conflicts} 支與黑油斜口衝突，請核對紅字警示` : '';
    onShowToast?.(`收樁咀已${parts.join('、')}${warnSuffix}`);
  };

  const handleBatchAddShoe = () => {
    if (parsedShoeBatchSerials.length === 0) return;
    mergeShoeSerials(parsedShoeBatchSerials);
    setShoeBatchText('');
  };

  const handleQuickAddShoe = () => {
    const s = normalizeSerial(quickShoeSerial);
    if (!s) return;
    mergeShoeSerials([s]);
    setQuickShoeSerial('');
  };

  const isFromPile = (row: CutHPileEntry): boolean =>
    row.sourceType === 'pile' || Boolean(row.sourcePileNo?.trim());

  const getSortedPileSections = (pileIdRaw: string): KnownSectionRecord[] => {
    const pid = normalizePileId(pileIdRaw).replace(/^S2-/, '');
    if (!pid) return [];
    const list = pileKnownSections[pid] || [];
    return [...list]
      .filter((r) => Boolean(r.sec || r.serial))
      .sort((a, b) => b.sec.localeCompare(a.sec));
  };

  const getSourcePileCandidates = (rawQuery: string): string[] => {
    const q = normalizePileId(rawQuery).replace(/^S2-/, '');
    const knownIds = Object.keys(pileKnownSections).sort();
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (id: string) => {
      const norm = normalizePileId(id).replace(/^S2-/, '');
      if (!norm || seen.has(norm) || out.length >= 12) return;
      seen.add(norm);
      out.push(norm);
    };
    if (!q) {
      for (const id of knownIds) add(id);
      for (const id of filterPileSuggestions('', 'driven', 12)) add(id);
      return out;
    }
    for (const id of knownIds) {
      if (id.startsWith(q)) add(id);
    }
    for (const id of knownIds) {
      if (id.includes(q)) add(id);
    }
    for (const id of filterPileSuggestions(q, 'driven', 12)) add(id);
    return out;
  };

  const addCutRow = () => {
    onChangeCutRows([
      ...cutRows,
      {
        id: makeId('cut'),
        sourceType: 'stock',
        sourcePileNo: '',
        sourceSection: '',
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

  const applySourcePileSection = (rowId: string, pileIdRaw: string, rec: KnownSectionRecord) => {
    const pid = normalizePileId(pileIdRaw).replace(/^S2-/, '');
    const cur = cutRows.find((r) => r.id === rowId);
    const ser = normalizeSerial(rec.serial);
    const st = ser ? findStockItem(ser, stockItems) : undefined;
    const origLenM = st && st.lenM !== null ? String(st.lenM) : cur?.origLenM || '';
    const newSerial = ser
      ? suggestNextOffcutSerial(
          ser,
          stockItems,
          cutRows.filter((r) => r.id !== rowId)
        )
      : cur?.newSerial || '';
    const remainLenM = cur?.cutLenM ? calcRemain(origLenM, cur.cutLenM) : cur?.remainLenM || '';
    updateCutRow(rowId, {
      sourceType: 'pile',
      sourcePileNo: pid,
      sourceSection: rec.sec || '',
      parentSerial: ser || cur?.parentSerial || '',
      origLenM,
      newSerial,
      remainLenM,
    });
  };

  const selectSourcePile = (rowId: string, pileIdRaw: string) => {
    const pid = normalizePileId(pileIdRaw).replace(/^S2-/, '');
    const cur = cutRows.find((r) => r.id === rowId);
    const secs = getSortedPileSections(pid);
    const topWithSerial = secs.find((s) => Boolean(s.serial));
    if (topWithSerial && !cur?.parentSerial?.trim()) {
      applySourcePileSection(rowId, pid, topWithSerial);
    } else {
      updateCutRow(rowId, {
        sourceType: 'pile',
        sourcePileNo: pid,
        sourceSection: '',
      });
    }
    setFocusedSourcePileRowId(null);
  };

  const serialToPileMap = useMemo(
    () => buildSerialToPileMap(pileKnownSections, stockItems, serialUsageMap),
    [pileKnownSections, stockItems, serialUsageMap]
  );

  const buildParentSerialPatch = (
    row: CutHPileEntry,
    rawSerial: string,
    stockItemOverride?: HPileStockItem
  ): Partial<CutHPileEntry> => {
    const norm = normalizeSerial(rawSerial);
    const st = stockItemOverride ?? findStockItem(norm, stockItems);
    const origLenM = st && st.lenM !== null ? String(st.lenM) : row.origLenM;
    const shouldSuggestNew = Boolean(st) && (!row.newSerial.trim() || Boolean(stockItemOverride));
    const newSerial = shouldSuggestNew
      ? suggestNextOffcutSerial(
          norm,
          stockItems,
          cutRows.filter((r) => r.id !== row.id)
        )
      : row.newSerial;
    const remainLenM = row.cutLenM ? calcRemain(origLenM, row.cutLenM) : row.remainLenM;
    const pileMatch = norm ? serialToPileMap.get(norm) : undefined;
    const patch: Partial<CutHPileEntry> = {
      parentSerial: stockItemOverride ? stockItemOverride.serial : norm,
      origLenM,
      newSerial,
      remainLenM,
    };
    if (pileMatch) {
      patch.sourceType = 'pile';
      patch.sourcePileNo = pileMatch.pileNo;
      patch.sourceSection = pileMatch.section;
    }
    return patch;
  };

  const selectParentSerial = (rowId: string, item: HPileStockItem) => {
    const cur = cutRows.find((r) => r.id === rowId);
    if (!cur) return;
    updateCutRow(rowId, buildParentSerialPatch(cur, item.serial, item));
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
              對接最新工字總表 {stockItems.length} 支 Serial No. · 記錄收黑油斜口、收樁咀與斬工字餘料
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-900">
            黑油斜口 {bitumenRows.length} 支
          </span>
          <span className="tabular-nums rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-900">
            收樁咀 {pileShoeRows.length} 支
          </span>
          <span className="tabular-nums rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
            斬工字 {cutRows.length} 筆
          </span>
          {draftConflicts.length > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-900">
              <TriangleAlert className="h-3 w-3" />
              互斥衝突 {draftConflicts.length} 支
            </span>
          )}
          {cutCutoffIssues.length > 0 && (
            <button
              type="button"
              onClick={() => setSubTab('cut')}
              className="inline-flex items-center gap-1 tabular-nums rounded-full border border-rose-400 bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white transition hover:bg-rose-700 cursor-pointer"
            >
              <TriangleAlert className="h-3 w-3" />
              斬樁低於 Cut-off {cutCutoffIssues.length} 筆
            </button>
          )}
        </div>
      </div>

      {/* Mutual-exclusion conflict banner */}
      {draftConflicts.length > 0 && (
        <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-950">
          <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            <span>互斥警示：樁咀與黑油斜口不可同時出現，共 {draftConflicts.length} 支重疊</span>
          </div>
          <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-rose-900">
            {draftConflicts.map((c) => (
              <li key={c.serialNo}>
                <span className="font-extrabold">{c.serialNo}</span> — 黑油斜口來源：{c.bitumenSources.join('、')} ｜ 樁咀來源：{c.shoeSources.join('、')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Below Cut-off summary banner */}
      {cutCutoffIssues.length > 0 && (
        <div className="mt-3 rounded-xl border border-rose-400 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-950">
          <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            <span>超斬警示：共 {cutCutoffIssues.length} 筆斬工字後樁頂低於設計 Cut-off</span>
          </div>
          <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-rose-900">
            {cutCutoffIssues.map((it) => (
              <li key={it.rowId}>
                <span className="font-extrabold">{it.pileNo}</span> —{' '}
                {it.status === 'already_below_cutoff'
                  ? `斬前樁頂 ${fmtMpd3(it.preCutTop)} mPD 已低於設計 Cut-off ${fmtMpd3(it.cutOff)} mPD，不足 ${it.shortfallM.toFixed(2)}m`
                  : `斬後樁頂 ${fmtMpd3(it.postCutTop)} mPD 低於設計 Cut-off ${fmtMpd3(it.cutOff)} mPD，不足 ${it.shortfallM.toFixed(2)}m · 最多只可斬 ${it.maxSafeCutM?.toFixed(2) ?? '0.00'}m`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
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
          onClick={() => setSubTab('shoe')}
          className={`min-h-10 rounded-lg px-2 py-2 text-xs font-extrabold transition cursor-pointer sm:text-[13px] ${
            subTab === 'shoe'
              ? 'bg-indigo-700 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          收樁咀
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
          {/* Unified bitumen & bevel banner */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-[11px] font-semibold text-teal-950">
            黑油及斜口一併驗收，與收樁咀互斥，系統會自動比對今日、歷史日報及 {stockItems.length} 支總表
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
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold text-slate-600">
                  {batchText.trim()
                    ? `偵測到 ${parsedBatchSerials.length} 支 Serial No.`
                    : '支援換行、逗號、分號或空格分隔'}
                </span>
                {batchBitumenConflictSerials.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-700">
                    <TriangleAlert className="h-3 w-3 shrink-0" />
                    其中 {batchBitumenConflictSerials.length} 支已有收樁咀紀錄，請留意互斥衝突：{batchBitumenConflictSerials.slice(0, 5).join('、')}
                  </span>
                )}
              </div>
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
                const shoeConflicts = getBitumenConflicts(row.serialNo, qcMap);
                const hasConflict = shoeConflicts.length > 0;
                return (
                  <div
                    key={row.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                      hasConflict ? 'border-rose-300 bg-rose-50/80' : 'border-[#E2DFD7] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900">{row.serialNo}</span>
                      {st ? (
                        <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${isSampleStockItem(st) ? 'bg-purple-100 text-purple-950' : 'bg-emerald-50 text-emerald-800'}`}>
                          <Check className="h-3 w-3" />
                          {isSampleStockItem(st) ? 'Sample -2m · ' : ''}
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
                      {hasConflict && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                          <TriangleAlert className="h-3 w-3 shrink-0" />
                          互斥衝突：已有樁咀紀錄 · {shoeConflicts.join('、')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-900">
                        黑油及斜口
                      </span>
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
      ) : subTab === 'shoe' ? (
        <div className="mt-3 space-y-3">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[11px] font-semibold text-indigo-950">
            收樁咀通常為底節 S1 工字，與黑油斜口互斥，系統會自動比對今日、歷史日報及 {stockItems.length} 支總表
          </div>

          {/* Batch paste */}
          <div className="rounded-xl border border-dashed border-indigo-300 bg-[#FAF9F5] p-3">
            <textarea
              rows={3}
              value={shoeBatchText}
              onChange={(e) => setShoeBatchText(e.target.value)}
              placeholder={'批量貼上收樁咀工字 Serial No.，如：\nA0047, A0424, A0428\nA0595'}
              className="w-full rounded-xl border border-[#D8D4CA] bg-white p-2.5 font-mono text-xs uppercase leading-relaxed text-slate-900 outline-none focus:border-indigo-700"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold text-slate-600">
                  {shoeBatchText.trim()
                    ? `偵測到 ${parsedShoeBatchSerials.length} 支 Serial No.`
                    : '支援換行、逗號、分號或空格分隔'}
                </span>
                {batchShoeConflictSerials.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-700">
                    <TriangleAlert className="h-3 w-3 shrink-0" />
                    其中 {batchShoeConflictSerials.length} 支已有黑油斜口紀錄，請留意互斥衝突：{batchShoeConflictSerials.slice(0, 5).join('、')}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={parsedShoeBatchSerials.length === 0}
                onClick={handleBatchAddShoe}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-indigo-800 disabled:opacity-45 cursor-pointer"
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
              value={quickShoeSerial}
              onChange={(e) => setQuickShoeSerial(normalizeSerial(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickAddShoe();
                }
              }}
              placeholder="單支 Serial No. 如 A0047"
              className="h-9 flex-1 rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 font-mono text-xs font-bold uppercase outline-none focus:border-indigo-700 focus:bg-white"
            />
            <button
              type="button"
              onClick={handleQuickAddShoe}
              disabled={!quickShoeSerial.trim()}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#D8D4CA] bg-white px-3 text-xs font-extrabold text-slate-800 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              新增
            </button>
          </div>

          {pileShoeRows.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#E5E2DA] bg-[#FAF9F5] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700">已加入 {pileShoeRows.length} 支</span>
                <button
                  type="button"
                  onClick={() => onChangePileShoeRows([])}
                  className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  清空本類
                </button>
              </div>
              {pileShoeRows.map((row) => {
                const st = findStockItem(row.serialNo, stockItems);
                const bbConflicts = getShoeConflicts(row.serialNo, qcMap);
                const hasConflict = bbConflicts.length > 0;
                const hasStockShoe = Boolean(st && (st.shoe.toUpperCase() === 'Y' || st.shoeWeldDate));
                return (
                  <div
                    key={row.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                      hasConflict ? 'border-rose-300 bg-rose-50/80' : 'border-[#E2DFD7] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900">{row.serialNo}</span>
                      {st ? (
                        <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${isSampleStockItem(st) ? 'bg-purple-100 text-purple-950' : 'bg-emerald-50 text-emerald-800'}`}>
                          <Check className="h-3 w-3" />
                          {isSampleStockItem(st) ? 'Sample -2m · ' : ''}
                          {st.lenM !== null ? `${st.lenM}m` : '-'} · {st.heat || '無爐號'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          <TriangleAlert className="h-3 w-3" />
                          總表未載
                        </span>
                      )}
                      {hasStockShoe && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                          總表已有樁咀紀錄 {st?.shoeWeldDate || 'Y'}
                        </span>
                      )}
                      {hasConflict && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                          <TriangleAlert className="h-3 w-3 shrink-0" />
                          互斥衝突：已有黑油斜口紀錄 · {bbConflicts.join('、')}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onChangePileShoeRows(pileShoeRows.filter((r) => r.id !== row.id))}
                      aria-label="刪除此筆收樁咀紀錄"
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </button>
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
              輸入或選原支 Serial No. 自動帶入來源樁號、節數、原長並建議 -A 或 -B 餘料編號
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
              const fromPile = isFromPile(row);
              const srcPileClean = normalizePileId(row.sourcePileNo || '').replace(/^S2-/, '');
              const srcPileCands =
                focusedSourcePileRowId === row.id ? getSourcePileCandidates(row.sourcePileNo || '') : [];
              const srcPileSections = fromPile && srcPileClean ? getSortedPileSections(srcPileClean) : [];
              const parentPileMatch = row.parentSerial.trim()
                ? serialToPileMap.get(normalizeSerial(row.parentSerial))
                : undefined;
              const cands =
                focusedCutId === row.id && stockItems.length > 0
                  ? filterSerialCandidates(row.parentSerial, stockItems, 10)
                  : [];
              const cutCheck = fromPile
                ? evaluateCutPileTopCutoff(
                    row,
                    pileElevationMap,
                    stockItems,
                    history,
                    effectiveDraft,
                    pileKnownSections
                  )
                : null;
              const isBelowCutOff =
                cutCheck?.status === 'below_cutoff' || cutCheck?.status === 'already_below_cutoff';
              return (
                <div
                  key={row.id}
                  className={`rounded-xl border p-3 space-y-2 ${
                    isBelowCutOff
                      ? 'border-rose-400 bg-rose-50/40 ring-1 ring-rose-300'
                      : 'border-[#E6E3DC] bg-[#FCFBF8]'
                  }`}
                >
                  {/* Source toggle: stock vs cut from pile */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">斬料來源：</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateCutRow(row.id, {
                          sourceType: 'stock',
                          sourcePileNo: '',
                          sourceSection: '',
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        !fromPile
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-[#D8D4CA] bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      無來源樁 · 庫存原支
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCutRow(row.id, { sourceType: 'pile' })}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        fromPile
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-[#D8D4CA] bg-white text-slate-600 hover:bg-amber-50'
                      }`}
                    >
                      由樁身斬 · 選來源樁
                    </button>
                  </div>

                  {fromPile && (
                    <div className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2">
                      <div className="relative w-44 max-w-full shrink-0">
                        <label className="mb-1 block text-[10px] font-bold text-amber-900">來源樁號</label>
                        <input
                          type="text"
                          value={row.sourcePileNo || ''}
                          onFocus={() => setFocusedSourcePileRowId(row.id)}
                          onBlur={() =>
                            window.setTimeout(
                              () => setFocusedSourcePileRowId((cur) => (cur === row.id ? null : cur)),
                              160
                            )
                          }
                          onChange={(e) => {
                            const norm = normalizePileId(e.target.value).replace(/^S2-/, '');
                            updateCutRow(row.id, {
                              sourceType: 'pile',
                              sourcePileNo: norm,
                              sourceSection: '',
                            });
                          }}
                          placeholder="如 BP17 / AP68"
                          className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-mono text-xs font-extrabold uppercase text-slate-900 outline-none focus:border-amber-700"
                        />
                        {srcPileCands.length > 0 && srcPileClean !== srcPileCands[0] && (
                          <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-amber-200 bg-white p-1 shadow-xl">
                            {srcPileCands.map((pid) => {
                              const hasSecs = Boolean((pileKnownSections[pid] || []).length > 0);
                              return (
                                <button
                                  key={pid}
                                  type="button"
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    selectSourcePile(row.id, pid);
                                  }}
                                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-amber-50 cursor-pointer"
                                >
                                  <span className="font-mono font-extrabold text-slate-900">{pid}</span>
                                  {hasSecs && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900">
                                      有節數
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="min-w-[180px] flex-1">
                        <div className="mb-1 text-[10px] font-bold text-amber-900">
                          {srcPileClean ? `${srcPileClean} 已錄工字節數，點選自動帶入` : '選定來源樁後列出已錄工字節數'}
                        </div>
                        {srcPileSections.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {srcPileSections.map((sec) => {
                              const active =
                                Boolean(row.sourceSection) &&
                                row.sourceSection === sec.sec &&
                                (!sec.serial || normalizeSerial(row.parentSerial) === normalizeSerial(sec.serial));
                              return (
                                <button
                                  key={`${sec.sec}-${sec.serial}`}
                                  type="button"
                                  onClick={() => applySourcePileSection(row.id, srcPileClean, sec)}
                                  className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-bold transition cursor-pointer ${
                                    active
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-amber-300 bg-white text-slate-800 hover:bg-amber-100'
                                  }`}
                                >
                                  {sec.sec} · {sec.serial || '無編號'}
                                </button>
                              );
                            })}
                          </div>
                        ) : srcPileClean && parentPileMatch && srcPileClean === parentPileMatch.pileNo ? (
                          <div className="text-[11px] font-bold text-amber-900">
                            已由今日打樁草稿自動帶入 {parentPileMatch.pileNo}
                            {parentPileMatch.section ? ` ${parentPileMatch.section}` : ''}
                          </div>
                        ) : srcPileClean ? (
                          <div className="text-[11px] font-medium text-amber-800">
                            此樁暫無已錄節數，請直接輸入原支 Serial No.
                          </div>
                        ) : (
                          <div className="text-[11px] text-amber-800/80">
                            支援全部 1,543 支工字樁，有已錄節數的樁會優先排前
                          </div>
                        )}
                      </div>
                    </div>
                  )}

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
                          updateCutRow(row.id, buildParentSerialPatch(row, e.target.value));
                        }}
                        placeholder="如 A0349"
                        className="w-full rounded-lg border border-[#D8D4CA] bg-white px-2.5 py-1.5 font-mono text-xs font-extrabold uppercase outline-none focus:border-slate-900"
                      />
                      {cands.length > 0 && row.parentSerial !== cands[0]?.serial && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                          {cands.map((it) => {
                            const match = serialToPileMap.get(normalizeSerial(it.serial));
                            return (
                              <button
                                key={it.serial}
                                type="button"
                                onMouseDown={(ev) => {
                                  ev.preventDefault();
                                  selectParentSerial(row.id, it);
                                }}
                                className="flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-amber-50 cursor-pointer"
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span className="font-mono font-extrabold text-slate-900">{it.serial}</span>
                                  {match && (
                                    <span className="truncate rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-amber-900">
                                      {match.pileNo}
                                      {match.section ? ` ${match.section}` : ''}
                                    </span>
                                  )}
                                </span>
                                <span className="flex shrink-0 items-center gap-1 tabular-nums text-[10px] text-slate-600">
                                  {isSampleStockItem(it) && (
                                    <span className="rounded bg-purple-100 px-1 py-0.5 font-extrabold text-purple-900">
                                      Sample -2m
                                    </span>
                                  )}
                                  {it.lenM !== null ? `${it.lenM}m` : '-'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="col-span-1 sm:col-span-3">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">新編號 · 斬出料</label>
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
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">斬出長 m · 屬新編號</label>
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
                        className={`tabular-nums w-full rounded-lg border px-2 py-1.5 font-mono text-xs font-bold outline-none ${
                          cutCheck?.status === 'below_cutoff'
                            ? 'border-rose-500 bg-rose-50 text-rose-900 focus:border-rose-700'
                            : 'border-[#D8D4CA] bg-white focus:border-slate-900'
                        }`}
                      />
                    </div>

                    <div className="col-span-1 sm:col-span-2">
                      <label className="mb-1 block text-[10px] font-bold text-slate-500">
                        {fromPile ? '樁內淨餘 m · 屬原支' : '原支淨餘 m · 屬原支'}
                      </label>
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
                      placeholder="斬出料去向，留空自動按 2m 判別留用或短料"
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

                  {(row.parentSerial.trim() || row.newSerial.trim() || row.cutLenM.trim() || row.remainLenM.trim()) && (() => {
                    const previewParts = formatCutEntryParts(row);
                    const destBadgeCls = previewParts.isShortScrap
                      ? 'bg-rose-100 text-rose-800'
                      : previewParts.dest === '留用庫存'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-sky-100 text-sky-900';
                    return (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                        <span className="font-bold text-slate-500">結果預覽：</span>
                        {previewParts.sourcePile && (
                          <span className="font-mono font-bold text-amber-800">
                            {previewParts.sourcePile}{previewParts.sourceSection ? ` ${previewParts.sourceSection}` : ''}
                          </span>
                        )}
                        <span>{previewParts.remainLabel}</span>
                        <strong className="font-mono text-slate-900">
                          {previewParts.parentSerial} {previewParts.remainLen || '-'}m
                        </strong>
                        <span className="text-slate-400">｜</span>
                        <span>斬出</span>
                        <strong className="font-mono text-slate-900">
                          {previewParts.newSerial} {previewParts.cutLen || '-'}m
                        </strong>
                        <span>→</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${destBadgeCls}`}>
                          {previewParts.dest}
                        </span>
                      </div>
                    );
                  })()}

                  {cutCheck && cutCheck.status === 'below_cutoff' && (
                    <div className="rounded-lg border border-rose-400 bg-rose-100/90 px-3 py-2 text-[11px] text-rose-950">
                      <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
                        <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>超斬警示：斬後樁頂低於設計 Cut-off</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] leading-relaxed text-rose-900">
                        {cutCheck.alreadyBelowBeforeCut
                          ? `${cutCheck.pileNo} 斬前樁頂 ${fmtMpd3(cutCheck.preCutTop)} mPD 已低於設計 Cut-off ${fmtMpd3(cutCheck.cutOff)} mPD，再斬 ${cutCheck.curCutLenM?.toFixed(2) ?? '-'}m 後降至 ${fmtMpd3(cutCheck.postCutTop)} mPD，共不足 ${cutCheck.shortfallM.toFixed(2)}m · 請即核對斬工字高度`
                          : `${cutCheck.pileNo} 斬後樁頂 ${fmtMpd3(cutCheck.postCutTop)} mPD 低於設計 Cut-off ${fmtMpd3(cutCheck.cutOff)} mPD，不足 ${cutCheck.shortfallM.toFixed(2)}m · 斬前 ${fmtMpd3(cutCheck.preCutTop)} mPD · ${cutCheck.levelSource} · 最多只可斬 ${cutCheck.maxSafeCutM?.toFixed(2) ?? '0.00'}m`}
                        {cutCheck.otherDailyCutM > 0
                          ? ` · 已計同樁其他斬頭 ${cutCheck.otherDailyCutM.toFixed(2)}m`
                          : ''}
                        {cutCheck.levelSource === '推算'
                          ? ' · 屬推算標高，請以實測或 Set 紀錄覆核'
                          : ''}
                      </div>
                    </div>
                  )}

                  {cutCheck && cutCheck.status === 'already_below_cutoff' && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-rose-400 bg-rose-100/90 px-3 py-2 text-[11px] font-bold text-rose-900">
                      <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                      <span className="font-mono">
                        警示：{cutCheck.pileNo} 目前樁頂 {fmtMpd3(cutCheck.preCutTop)} mPD 已低於設計 Cut-off {fmtMpd3(cutCheck.cutOff)} mPD，不足 {cutCheck.shortfallM.toFixed(2)}m · 不可再斬樁頭
                        {cutCheck.otherDailyCutM > 0
                          ? ` · 已計同樁其他斬頭 ${cutCheck.otherDailyCutM.toFixed(2)}m`
                          : ''}
                        {cutCheck.levelSource === '推算'
                          ? ' · 屬推算標高，請以實測或 Set 紀錄覆核'
                          : ''}
                      </span>
                    </div>
                  )}

                  {cutCheck && cutCheck.status === 'ok' && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 font-mono text-[11px] text-emerald-950">
                      {cutCheck.curCutLenM !== null
                        ? `樁頂檢核通過 · 斬後樁頂 ${fmtMpd3(cutCheck.postCutTop)} mPD · 高於 Cut-off ${fmtMpd3(cutCheck.cutOff)} mPD · 餘量 +${(cutCheck.marginM ?? 0).toFixed(2)}m · 最多可斬 ${cutCheck.maxSafeCutM?.toFixed(2) ?? '0.00'}m · ${cutCheck.levelSource}`
                        : `樁頂參考 ${fmtMpd3(cutCheck.preCutTop)} mPD · ${cutCheck.levelSource} ｜ 設計 Cut-off ${fmtMpd3(cutCheck.cutOff)} mPD ｜ 最多可斬 ${cutCheck.maxSafeCutM?.toFixed(2) ?? '0.00'}m`}
                      {cutCheck.otherDailyCutM > 0
                        ? ` · 已計同樁其他斬頭 ${cutCheck.otherDailyCutM.toFixed(2)}m`
                        : ''}
                    </div>
                  )}

                  {cutCheck && cutCheck.status === 'no_top' && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-600">
                      {cutCheck.pileNo} 設計 Cut-off {fmtMpd3(cutCheck.cutOff)} mPD · 暫缺樁頂標高資料，未能自動檢核斬後標高
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
