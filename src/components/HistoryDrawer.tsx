import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Search } from 'pulsoicon-react/icons/search';
import { Trash } from 'pulsoicon-react/icons/trash';
import { X } from 'pulsoicon-react/icons/x';
import type { DailyReportState, HistoryRecord, PileStatus } from '../types';
import type { CloudConflictBackupItem } from './CloudConflictModal';
import { formatCutEntryParts, formatDisplayDate } from '../utils/formatter';
import { getRowDrivenSections } from '../utils/hpileStock';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  records: HistoryRecord[];
  currentDraft: DailyReportState;
  initialFocusSearch?: boolean;
  conflictBackups?: CloudConflictBackupItem[];
  onRestoreConflictBackup?: (item: CloudConflictBackupItem) => void;
  onLoad: (rec: HistoryRecord) => void;
  onDelete: (savedAt: string) => void;
  onCopyText: (text: string) => void;
}

type SectionFilter = 'all' | 'driven' | 'prebore' | 'pipe' | 'other';

interface SearchIndexEntry {
  id: string;
  date: string;
  displayDate: string;
  isDraft: boolean;
  historyRec?: HistoryRecord;
  sectionKey: Exclude<SectionFilter, 'all'>;
  sectionLabel: string;
  pileNo: string;
  machine: string;
  fromDepth: string;
  toDepth: string;
  deltaM: number;
  status?: PileStatus;
  statusLabel: string;
  detailText: string;
  searchable: string;
}

const FILTER_CHIPS: { key: SectionFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'driven', label: '工字樁' },
  { key: 'prebore', label: 'Pre-bore' },
  { key: 'pipe', label: 'Pipe Pile' },
  { key: 'other', label: '探土/備註' },
];

const STATUS_LABELS: Record<string, string> = {
  progress: '進行中',
  pre_final_set: 'Pre-Final Set',
  final_set: 'Final Set',
  completed: '完成',
  backfilled: '回泥完成',
};

const SECTION_BADGE_CLS: Record<Exclude<SectionFilter, 'all'>, string> = {
  driven: 'bg-blue-100 text-blue-900',
  prebore: 'bg-purple-100 text-purple-900',
  pipe: 'bg-emerald-100 text-emerald-900',
  other: 'bg-slate-200 text-slate-800',
};

function calcDelta(fromDepth: string, toDepth: string): number {
  const f = parseFloat(String(fromDepth || '').trim());
  const t = parseFloat(String(toDepth || '').trim());
  if (!Number.isFinite(f) || !Number.isFinite(t)) return 0;
  return Math.max(0, t - f);
}

function formatDepthRange(fromDepth: string, toDepth: string): string {
  const f = String(fromDepth || '').trim();
  const t = String(toDepth || '').trim();
  if (!f && !t) return '';
  return `${f || '-'}–${t || '-'} m`;
}

function buildEntriesForReport(
  report: DailyReportState,
  isDraft: boolean,
  historyRec?: HistoryRecord
): SearchIndexEntry[] {
  const entries: SearchIndexEntry[] = [];
  const dateStr = String(report.date || '').trim();
  const displayDate = dateStr ? formatDisplayDate(dateStr) : '未指定日期';
  const shortDate = dateStr.length >= 10 ? `${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}` : '';
  const sourceWord = isDraft ? '今日草稿' : '已儲存';
  const dateTokens = `${dateStr} ${displayDate} ${shortDate} ${sourceWord}`;

  const rowGroups: {
    key: 'drivenRows' | 'preboreRows' | 'pipeRows' | 'predrillRows';
    sectionKey: Exclude<SectionFilter, 'all'>;
    sectionLabel: string;
  }[] = [
    { key: 'drivenRows', sectionKey: 'driven', sectionLabel: '工字樁' },
    { key: 'preboreRows', sectionKey: 'prebore', sectionLabel: 'Pre-bore' },
    { key: 'pipeRows', sectionKey: 'pipe', sectionLabel: 'Pipe Pile' },
    { key: 'predrillRows', sectionKey: 'other', sectionLabel: '探土' },
  ];

  for (const grp of rowGroups) {
    const rows = Array.isArray(report[grp.key]) ? report[grp.key] : [];
    rows.forEach((row, idx) => {
      const pileNo = String(row.pileNo || '').trim().toUpperCase();
      const machine = String(row.machine || '').trim().toUpperCase();
      const fromDepth = String(row.fromDepth || '').trim();
      const toDepth = String(row.toDepth || '').trim();
      if (!pileNo && !machine && !fromDepth && !toDepth) return;
      const statusLabel = STATUS_LABELS[row.status] || String(row.status || '');
      const deltaM = calcDelta(fromDepth, toDepth);
      const secSer =
        grp.sectionKey === 'driven'
          ? getRowDrivenSections(row)
              .map((s) => [s.sectionNo || '', s.serialNo || ''].filter(Boolean).join(' '))
              .filter(Boolean)
              .join(' ')
              .toUpperCase()
          : '';
      const detailText = [formatDepthRange(fromDepth, toDepth), deltaM > 0 ? `${deltaM.toFixed(1)} m` : '', secSer]
        .filter(Boolean)
        .join(' · ');
      entries.push({
        id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-${grp.key}-${row.id || idx}`,
        date: dateStr,
        displayDate,
        isDraft,
        historyRec,
        sectionKey: grp.sectionKey,
        sectionLabel: grp.sectionLabel,
        pileNo,
        machine,
        fromDepth,
        toDepth,
        deltaM,
        status: row.status,
        statusLabel,
        detailText,
        searchable: `${dateTokens} ${grp.sectionLabel} ${pileNo} ${machine} ${fromDepth} ${toDepth} ${secSer} ${statusLabel} ${row.status}`.toLowerCase(),
      });
    });
  }

  const soRows = Array.isArray(report.settingOutRows) ? report.settingOutRows : [];
  soRows.forEach((row, idx) => {
    const pileNo = String(row.pileNo || '').trim().toUpperCase();
    if (!pileNo) return;
    const isDriven = row.type === 'driven';
    const gl = String(row.gl || '').trim();
    const sectionLabel = isDriven ? '工字收點' : 'Prebore 收點';
    const detailText = gl ? `GL ${gl} mPD` : '已收點';
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-so-${row.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: isDriven ? 'driven' : 'prebore',
      sectionLabel,
      pileNo,
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: 'Setting Out',
      detailText,
      searchable: `${dateTokens} ${sectionLabel} setting out 收點 ${pileNo} gl ${gl}`.toLowerCase(),
    });
  });

  const spRows = Array.isArray(report.splicingNdtRows) ? report.splicingNdtRows : [];
  spRows.forEach((row, idx) => {
    const pileNo = String(row.pileNo || '').trim().toUpperCase();
    const serialNo = String(row.serialNo || '').trim().toUpperCase();
    if (!pileNo && !serialNo) return;
    const actLbl = row.action === 'spliced_and_ndt_pass' ? '駁樁及驗焊' : row.action === 'ndt_pass' ? '驗焊合格' : '駁樁完成';
    const detailText = [row.joint, serialNo, row.welderNo].filter(Boolean).join(' · ');
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-sp-${row.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'driven',
      sectionLabel: '駁樁/驗焊',
      pileNo,
      machine: row.welderNo || '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: actLbl,
      detailText,
      searchable: `${dateTokens} 駁樁 驗焊 ndt splice ${pileNo} ${row.joint} ${serialNo} ${row.welderNo} ${actLbl}`.toLowerCase(),
    });
  });

  const bbRows = Array.isArray(report.bitumenBevelRows) ? report.bitumenBevelRows : [];
  bbRows.forEach((row, idx) => {
    const serialNo = String(row.serialNo || '').trim().toUpperCase();
    if (!serialNo) return;
    const scopeLbl = '黑油及斜口';
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-bb-${row.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'other',
      sectionLabel: '黑油斜口',
      pileNo: serialNo,
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: scopeLbl,
      detailText: `${serialNo} · ${scopeLbl}`,
      searchable: `${dateTokens} 黑油 斜口 bitumen bevel ${serialNo} ${scopeLbl}`.toLowerCase(),
    });
  });

  const shoeRows = Array.isArray(report.pileShoeRows) ? report.pileShoeRows : [];
  shoeRows.forEach((row, idx) => {
    const serialNo = String(row.serialNo || '').trim().toUpperCase();
    if (!serialNo) return;
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-ps-${row.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'other',
      sectionLabel: '收樁咀',
      pileNo: serialNo,
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: '樁咀驗收',
      detailText: `${serialNo} · 樁咀驗收`,
      searchable: `${dateTokens} 樁咀 收樁咀 pile shoe ${serialNo}`.toLowerCase(),
    });
  });

  const cutRows = Array.isArray(report.cutHPileRows) ? report.cutHPileRows : [];
  cutRows.forEach((row, idx) => {
    const pSer = String(row.parentSerial || '').trim().toUpperCase();
    const nSer = String(row.newSerial || '').trim().toUpperCase();
    if (!pSer && !nSer) return;
    const p = formatCutEntryParts(row);
    const srcTxt = p.sourcePile ? `由 ${p.sourcePile}${p.sourceSection ? ' ' + p.sourceSection : ''} 斬 · ` : '';
    const detailText = `${srcTxt}${p.remainLabel} ${p.parentSerial}${p.remainLen ? ' ' + p.remainLen + 'm' : ''} ｜ 斬出 ${p.newSerial}${p.cutLen ? ' ' + p.cutLen + 'm' : ''} → ${p.dest}`;
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-cut-${row.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'other',
      sectionLabel: '斬工字',
      pileNo: nSer || pSer,
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: '斬工字',
      detailText,
      searchable: `${dateTokens} 斬工字 cut offcut 短料 樁頭 由樁身斬 ${p.sourcePile} ${p.sourceSection} ${p.parentSerial} ${p.newSerial} ${p.dest} ${p.remark}`.toLowerCase(),
    });
  });

  const backfill = String(report.pipeBackfillPiles || '').trim();
  if (backfill) {
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-pipe-backfill`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'pipe',
      sectionLabel: 'Pipe 回泥',
      pileNo: '',
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: '回泥完成',
      detailText: backfill,
      searchable: `${dateTokens} pipe 回泥 backfill ${backfill}`.toLowerCase(),
    });
  }

  const notes = Array.isArray(report.machineNotes) ? report.machineNotes : [];
  notes.forEach((n, idx) => {
    const machine = String(n.machine || '').trim().toUpperCase();
    const note = String(n.note || '').trim();
    if (!machine && !note) return;
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-note-${n.id || idx}`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'other',
      sectionLabel: '機械備註',
      pileNo: '',
      machine,
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: '備註',
      detailText: note,
      searchable: `${dateTokens} 機械備註 ${n.section} ${machine} ${note}`.toLowerCase(),
    });
  });

  const remarks = String(report.remarks || '').trim();
  if (remarks) {
    entries.push({
      id: `${isDraft ? 'draft' : historyRec?.savedAt || dateStr}-remarks`,
      date: dateStr,
      displayDate,
      isDraft,
      historyRec,
      sectionKey: 'other',
      sectionLabel: '全日備註',
      pileNo: '',
      machine: '',
      fromDepth: '',
      toDepth: '',
      deltaM: 0,
      statusLabel: '備註',
      detailText: remarks,
      searchable: `${dateTokens} 備註 remark ${remarks}`.toLowerCase(),
    });
  }

  return entries;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  records,
  currentDraft,
  initialFocusSearch = false,
  conflictBackups = [],
  onRestoreConflictBackup,
  onLoad,
  onDelete,
  onCopyText,
}) => {
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && initialFocusSearch) {
      const t = window.setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 40);
      return () => window.clearTimeout(t);
    }
  }, [open, initialFocusSearch]);

  const allEntries = useMemo(() => {
    const draftEntries = buildEntriesForReport(currentDraft, true);
    const seenDraftSig = new Set(
      draftEntries.map(
        (e) => `${e.date}|${e.sectionKey}|${e.pileNo}|${e.machine}|${e.fromDepth}|${e.toDepth}|${e.statusLabel}|${e.detailText}`
      )
    );
    const histEntries: SearchIndexEntry[] = [];
    for (const rec of records) {
      const rows = buildEntriesForReport(rec.state, false, rec);
      for (const e of rows) {
        const sig = `${e.date}|${e.sectionKey}|${e.pileNo}|${e.machine}|${e.fromDepth}|${e.toDepth}|${e.statusLabel}|${e.detailText}`;
        if (seenDraftSig.has(sig)) continue;
        histEntries.push(e);
      }
    }
    const merged = [...draftEntries, ...histEntries];
    merged.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.isDraft !== b.isDraft) return a.isDraft ? -1 : 1;
      return a.pileNo.localeCompare(b.pileNo);
    });
    return merged;
  }, [currentDraft, records]);

  const isSearching = query.trim().length > 0 || sectionFilter !== 'all';

  const filteredEntries = useMemo(() => {
    if (!isSearching) return [];
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return allEntries.filter((e) => {
      if (sectionFilter !== 'all' && e.sectionKey !== sectionFilter) return false;
      return tokens.every((tok) => e.searchable.includes(tok));
    });
  }, [allEntries, isSearching, query, sectionFilter]);

  const searchStats = useMemo(() => {
    const days = new Set<string>();
    let totalM = 0;
    for (const e of filteredEntries) {
      if (e.date) days.add(e.date);
      totalM += e.deltaM;
    }
    return {
      count: filteredEntries.length,
      days: days.size,
      totalM,
    };
  }, [filteredEntries]);

  const handleCopySummary = () => {
    if (filteredEntries.length === 0) return;
    const header = `搜尋紀錄摘要：關鍵字 ${query.trim() || '全部'} · 命中 ${searchStats.count} 筆 · ${searchStats.days} 日 · 累計 ${searchStats.totalM.toFixed(1)} m`;
    const lines = filteredEntries.map((e) => {
      const parts = [
        e.displayDate,
        e.isDraft ? '今日草稿' : '已儲存',
        e.sectionLabel,
        e.pileNo || '',
        e.machine || '',
        e.detailText || '',
        e.statusLabel || '',
      ].filter(Boolean);
      return `- ${parts.join(' | ')}`;
    });
    onCopyText([header, ...lines].join('\n'));
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DFDCD3] bg-[#F6F5F0] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2DFD7] bg-white px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">搜尋紀錄及已儲存日報</h3>
            <p className="text-xs text-slate-500">跨今日草稿與全部歷史紀錄即時搜尋樁號、機號、日期或備註</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉搜尋及歷史抽屜"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sticky Search & Filter Bar */}
        <div className="space-y-2.5 border-b border-[#E2DFD7] bg-[#FAF9F5] px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋樁號如 AP539、機號 LS488、日期 18/12 或備註"
              className="w-full rounded-xl border border-[#D8D4CA] bg-white py-2 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="清除搜尋關鍵字"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_CHIPS.map((chip) => {
              const active = sectionFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setSectionFilter(chip.key)}
                  className={`rounded-full px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'border border-[#DDD9CF] bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {!isSearching && conflictBackups.length > 0 && onRestoreConflictBackup && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3">
              <div className="text-xs font-extrabold text-amber-950">
                本機衝突備份還原 · 共 {conflictBackups.length} 份
              </div>
              <p className="mt-0.5 text-[11px] text-amber-900">
                跨裝置衝突時自動保留的本機草稿快照，可隨時一鍵載回編輯。
              </p>
              <div className="mt-2 space-y-1.5">
                {conflictBackups.map((bk) => (
                  <div
                    key={bk.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {bk.draft?.date ? formatDisplayDate(bk.draft.date) : '未指定日期'}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 tabular-nums">
                        {bk.backedUpAt} · {bk.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreConflictBackup(bk);
                        onClose();
                      }}
                      className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer"
                    >
                      還原此備份
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {isSearching ? (
            <>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <span className="font-semibold tabular-nums">
                  命中 {searchStats.count} 筆 · {searchStats.days} 日 · 累計 {searchStats.totalM.toFixed(1)} m
                </span>
                {filteredEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300 bg-white px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    複製搜尋摘要
                  </button>
                )}
              </div>

              {filteredEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D8D4CA] bg-white p-8 text-center text-xs text-slate-500">
                  搵唔到符合「{query.trim() || FILTER_CHIPS.find((c) => c.key === sectionFilter)?.label}」嘅紀錄，試下縮短樁號或切換工種篩選
                </div>
              ) : (
                filteredEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-[#E2DFD7] bg-white p-3.5 shadow-sm transition hover:border-slate-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">{entry.displayDate}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            entry.isDraft ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {entry.isDraft ? '今日草稿' : '已儲存'}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${SECTION_BADGE_CLS[entry.sectionKey]}`}>
                          {entry.sectionLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (entry.historyRec) {
                            onLoad(entry.historyRec);
                          }
                          onClose();
                        }}
                        className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        {entry.isDraft ? '返回編輯' : '載入該日'}
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      {entry.pileNo && (
                        <span className="font-mono text-sm font-extrabold text-slate-900">{entry.pileNo}</span>
                      )}
                      {entry.machine && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                          {entry.machine}
                        </span>
                      )}
                      {entry.statusLabel && (
                        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {entry.statusLabel}
                        </span>
                      )}
                    </div>

                    {entry.detailText && (
                      <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 tabular-nums">
                        {entry.detailText}
                      </p>
                    )}
                  </div>
                ))
              )}
            </>
          ) : records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D8D4CA] bg-white p-8 text-center text-xs text-slate-500">
              暫時未有已儲存嘅日報紀錄 — 完成今日填表後可按「儲存今日日報」保留記錄
            </div>
          ) : (
            records.map((rec) => (
              <div key={rec.savedAt} className="rounded-2xl border border-[#E2DFD7] bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{formatDisplayDate(rec.date)}</span>
                  <span className="tabular-nums rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    總產量 {rec.summary.totalM.toFixed(1)} m
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-medium text-slate-600 tabular-nums">
                  <span>H-Pile {rec.summary.drivenM.toFixed(1)}m</span>
                  <span>·</span>
                  <span>Prebore {rec.summary.preboreM.toFixed(1)}m</span>
                  <span>·</span>
                  <span>Pipe Pile {rec.summary.pipeM.toFixed(1)}m</span>
                </div>
                <pre className="mt-2 max-h-24 overflow-hidden whitespace-pre-wrap rounded-xl bg-[#FAF9F5] p-2.5 font-sans text-[11px] leading-snug text-slate-600">
                  {rec.preview}
                </pre>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onDelete(rec.savedAt)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash className="h-3.5 w-3.5" />
                    刪除
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCopyText(rec.preview)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DDD9CF] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      複製
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onLoad(rec);
                        onClose();
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      載入編輯
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
