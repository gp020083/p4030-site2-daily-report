import React, { useMemo, useState } from 'react';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { Check } from 'pulsoicon-react/icons/check';
import { MapPin } from 'pulsoicon-react/icons/map-pin';
import { Plus } from 'pulsoicon-react/icons/plus';
import { Trash } from 'pulsoicon-react/icons/trash';
import { getPileZone } from '../data/site2Zones';
import type { SettingOutEntry, SettingOutType } from '../types';
import { normalizePileId, validatePileNo } from '../utils/pileValidator';
import { formatGlDisplay, parseBatchSettingOut } from '../utils/settingOutParser';

interface SettingOutCardProps {
  sectionNumber: number;
  entries: SettingOutEntry[];
  liveZones?: Record<string, string>;
  onChangeEntries: (next: SettingOutEntry[]) => void;
  onShowToast?: (msg: string) => void;
}

const SAMPLE_BATCH = [
  'BP506 GL：+25.733',
  'BP505 GL：+25.616',
  'BP504 GL：+25.653',
  'BP625 GL：+25.747',
  'BP624 GL：+25.661',
].join('\n');

function makeId(): string {
  return `so-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const SettingOutCard: React.FC<SettingOutCardProps> = ({
  sectionNumber,
  entries,
  liveZones,
  onChangeEntries,
  onShowToast,
}) => {
  const [activeType, setActiveType] = useState<SettingOutType>('prebore');
  const [batchText, setBatchText] = useState('');
  const [quickPile, setQuickPile] = useState('');
  const [quickGl, setQuickGl] = useState('');

  const parsedPreview = useMemo(
    () => parseBatchSettingOut(batchText, activeType),
    [batchText, activeType]
  );

  const preboreRows = useMemo(
    () => entries.filter((e) => e.type === 'prebore'),
    [entries]
  );
  const drivenRows = useMemo(
    () => entries.filter((e) => e.type === 'driven'),
    [entries]
  );

  const mergeIncoming = (incoming: SettingOutEntry[], targetType: SettingOutType) => {
    const valid = incoming.filter((r) => r.pileNo.trim());
    if (valid.length === 0) return;

    const next = [...entries];
    let added = 0;
    let updated = 0;

    for (const item of valid) {
      const normPile = normalizePileId(item.pileNo).replace(/^S2-/, '');
      const cleanGl = item.gl ? formatGlDisplay(item.gl) : '';
      const existingIdx = next.findIndex(
        (cur) => cur.type === targetType && normalizePileId(cur.pileNo).replace(/^S2-/, '') === normPile
      );
      if (existingIdx >= 0) {
        next[existingIdx] = {
          ...next[existingIdx],
          pileNo: normPile,
          gl: cleanGl || next[existingIdx].gl,
        };
        updated += 1;
      } else {
        next.push({
          id: item.id || makeId(),
          type: targetType,
          pileNo: normPile,
          gl: cleanGl,
        });
        added += 1;
      }
    }

    onChangeEntries(next);
    const typeLabel = targetType === 'prebore' ? 'Pre-boring' : 'Driven H';
    if (onShowToast) {
      const msgParts: string[] = [];
      if (added > 0) msgParts.push(`新增 ${added} 支`);
      if (updated > 0) msgParts.push(`更新 ${updated} 支`);
      onShowToast(`${typeLabel} Setting Out 已${msgParts.join('、')}`);
    }
  };

  const handleBatchAdd = () => {
    if (parsedPreview.entries.length === 0) return;
    mergeIncoming(parsedPreview.entries, activeType);
    setBatchText('');
  };

  const handleQuickAdd = () => {
    const normPile = normalizePileId(quickPile).replace(/^S2-/, '');
    if (!normPile) return;
    const cleanGl = quickGl.trim() ? formatGlDisplay(quickGl) : '';
    mergeIncoming(
      [{ id: makeId(), type: activeType, pileNo: normPile, gl: cleanGl }],
      activeType
    );
    setQuickPile('');
    setQuickGl('');
  };

  const handleUpdateRow = (id: string, patch: Partial<SettingOutEntry>) => {
    onChangeEntries(entries.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const handleDeleteRow = (id: string) => {
    onChangeEntries(entries.filter((row) => row.id !== id));
  };

  const handleClearGroup = (targetType: SettingOutType) => {
    onChangeEntries(entries.filter((row) => row.type !== targetType));
    if (onShowToast) {
      onShowToast(`已清空 ${targetType === 'prebore' ? 'Pre-boring' : 'Driven H'} Setting Out 清單`);
    }
  };

  const renderGroupList = (targetType: SettingOutType, rows: SettingOutEntry[]) => {
    if (rows.length === 0) return null;
    const isPb = targetType === 'prebore';
    const label = isPb ? 'Pre-boring Setting Out' : 'Driven H-Pile Setting Out';
    const badgeCls = isPb
      ? 'border-orange-200 bg-orange-50 text-orange-900'
      : 'border-indigo-200 bg-indigo-50 text-indigo-900';

    return (
      <div className="rounded-xl border border-[#E5E2DA] bg-[#FAF9F5] p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${badgeCls}`}>
              {label}
            </span>
            <span className="tabular-nums text-xs font-bold text-slate-600">{rows.length} 支</span>
          </div>
          <button
            type="button"
            onClick={() => handleClearGroup(targetType)}
            className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
          >
            清空本類
          </button>
        </div>

        <div className="space-y-2">
          {rows.map((row) => {
            const validation = validatePileNo(row.pileNo, targetType);
            const zone = row.pileNo.trim() ? getPileZone(row.pileNo, liveZones) : undefined;
            return (
              <div
                key={row.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-2.5 py-2 sm:flex-nowrap"
              >
                <div className="min-w-[110px] flex-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.pileNo}
                      onChange={(e) =>
                        handleUpdateRow(row.id, { pileNo: e.target.value.toUpperCase() })
                      }
                      onBlur={(e) =>
                        handleUpdateRow(row.id, {
                          pileNo: normalizePileId(e.target.value).replace(/^S2-/, ''),
                        })
                      }
                      placeholder="樁號"
                      className="w-24 rounded-lg border border-[#D8D4CA] bg-[#FAF9F5] px-2 py-1 font-mono text-xs font-extrabold text-slate-900 outline-none focus:border-slate-900 focus:bg-white sm:w-28"
                    />
                    {zone && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {zone}
                      </span>
                    )}
                    {validation.severity === 'ok' && row.pileNo.trim() && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    )}
                    {(validation.severity === 'warning' || validation.severity === 'error') && (
                      <span
                        title={validation.message}
                        className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          validation.severity === 'error'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        <TriangleAlert className="h-3 w-3" />
                        {validation.severity === 'error' ? '無此樁' : '非預鑽表'}
                      </span>
                    )}
                  </div>
                </div>

                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">GL</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.gl}
                    onChange={(e) => handleUpdateRow(row.id, { gl: e.target.value })}
                    onBlur={(e) =>
                      handleUpdateRow(row.id, {
                        gl: e.target.value.trim() ? formatGlDisplay(e.target.value) : '',
                      })
                    }
                    placeholder="+25.733"
                    className="w-24 rounded-lg border border-[#D8D4CA] bg-[#FAF9F5] px-2 py-1 font-mono text-xs font-bold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                  />
                  <span className="text-[10px] font-semibold text-slate-500">mPD</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleDeleteRow(row.id)}
                  title="刪除此筆收點"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                >
                  <Trash className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-orange-300">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {sectionNumber}. Setting Out 收點及實測 GL
            </h2>
            <p className="text-xs text-slate-500">
              分開記錄 Pre-boring 同 Driven H 收點 · 支援批量貼上 GL 並自動同步總表查詢及狀態地圖
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-900">
            Pre-boring {preboreRows.length} 支
          </span>
          <span className="tabular-nums rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-900">
            Driven H {drivenRows.length} 支
          </span>
        </div>
      </div>

      {/* Type Switcher */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setActiveType('prebore')}
          className={`min-h-10 rounded-lg px-2 py-2 text-xs font-extrabold transition cursor-pointer sm:text-[13px] ${
            activeType === 'prebore'
              ? 'bg-orange-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          Pre-boring Setting Out
        </button>
        <button
          type="button"
          onClick={() => setActiveType('driven')}
          className={`min-h-10 rounded-lg px-2 py-2 text-xs font-extrabold transition cursor-pointer sm:text-[13px] ${
            activeType === 'driven'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
          }`}
        >
          Driven H-Pile Setting Out
        </button>
      </div>

      {/* Batch Input */}
      <div className="mt-3 rounded-xl border border-dashed border-[#CFCAC0] bg-[#FAF9F5] p-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            批量貼上 {activeType === 'prebore' ? 'Pre-boring' : 'Driven H'} 收點與 GL
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBatchText(SAMPLE_BATCH)}
              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
            >
              填入範例
            </button>
            {batchText && (
              <button
                type="button"
                onClick={() => setBatchText('')}
                className="text-[11px] font-semibold text-slate-500 hover:text-rose-700 hover:underline cursor-pointer"
              >
                清空輸入框
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={5}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder={'BP506 GL：+25.733\nBP505 GL：+25.616\nBP504 GL：+25.653\nBP625 GL：+25.747\nBP624 GL：+25.661'}
          className="w-full rounded-xl border border-[#D8D4CA] bg-white p-2.5 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-slate-900"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold text-slate-600">
            {batchText.trim() === '' ? (
              <span>支援格式：樁號 GL：+25.733、樁號 +25.733 或純樁號多行貼上</span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-2">
                <span className="text-emerald-800">
                  偵測到 {parsedPreview.entries.length} 支樁
                </span>
                {parsedPreview.duplicateCount > 0 && (
                  <span className="text-amber-800">
                    已合併重複 {parsedPreview.duplicateCount} 筆
                  </span>
                )}
                {parsedPreview.invalidLines.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-700">
                    <TriangleAlert className="h-3 w-3" />
                    未能識別 {parsedPreview.invalidLines.length} 行：{parsedPreview.invalidLines[0]}
                  </span>
                )}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={parsedPreview.entries.length === 0}
            onClick={handleBatchAdd}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
              activeType === 'prebore'
                ? 'bg-orange-600 hover:bg-orange-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            批量加入 {activeType === 'prebore' ? 'Pre-boring' : 'Driven H'} 收點
          </button>
        </div>
      </div>

      {/* Single Row Quick Add */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={quickPile}
          onChange={(e) => setQuickPile(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleQuickAdd();
            }
          }}
          placeholder="單支樁號 例如 BP506"
          className="h-9 min-w-[120px] flex-1 rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 font-mono text-xs font-bold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
        />
        <input
          type="text"
          inputMode="decimal"
          value={quickGl}
          onChange={(e) => setQuickGl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleQuickAdd();
            }
          }}
          placeholder="GL 例如 +25.733"
          className="h-9 w-36 rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 font-mono text-xs font-bold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
        />
        <button
          type="button"
          onClick={handleQuickAdd}
          disabled={!quickPile.trim()}
          className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#D8D4CA] bg-white px-3 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          新增
        </button>
      </div>

      {/* Entries List */}
      {(preboreRows.length > 0 || drivenRows.length > 0) && (
        <div className="mt-3 space-y-2.5">
          {renderGroupList('prebore', preboreRows)}
          {renderGroupList('driven', drivenRows)}
        </div>
      )}
    </section>
  );
};
