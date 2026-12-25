import React, { useMemo, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Plus } from 'pulsoicon-react/icons/plus';
import { RotateCcwClock } from 'pulsoicon-react/icons/rotate-ccw-clock';
import { Trash } from 'pulsoicon-react/icons/trash';
import { PLANT_CATEGORY_PRESETS } from '../data/site2Piles';
import type { CustomPlantCatalog, PlantCountEntry } from '../types';
import { formatDisplayDate } from '../utils/formatter';

interface PlantCountCardProps {
  sectionNumber: number;
  entries: PlantCountEntry[];
  customCatalog: CustomPlantCatalog;
  onChangeEntries: (next: PlantCountEntry[]) => void;
  onRegisterCustomCategory: (category: string) => void;
  onRemoveCustomCategory: (category: string) => void;
  onRegisterCustomCode: (category: string, code: string) => void;
  onRemoveCustomCode: (category: string, code: string) => void;
  previousPlantSource?: { date: string; entries: PlantCountEntry[] } | null;
  onCarryOverPrevious?: () => void;
}

const PRESET_CATEGORY_SET = new Set(PLANT_CATEGORY_PRESETS.map((p) => p.category));

function normalizePlantCodeInput(raw: string): string {
  return raw.trim().toUpperCase();
}

export const PlantCountCard: React.FC<PlantCountCardProps> = ({
  sectionNumber,
  entries,
  customCatalog,
  onChangeEntries,
  onRegisterCustomCategory,
  onRemoveCustomCategory,
  onRegisterCustomCode,
  onRemoveCustomCode,
  previousPlantSource,
  onCarryOverPrevious,
}) => {
  const [newCategory, setNewCategory] = useState('');
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [activeOnly, setActiveOnly] = useState(false);

  const entryMap = useMemo(() => {
    const map = new Map<string, PlantCountEntry>();
    for (const item of entries) {
      if (item.category.trim()) {
        map.set(item.category, item);
      }
    }
    return map;
  }, [entries]);

  const categories = useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (cat: string) => {
      const clean = cat.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      ordered.push(clean);
    };
    for (const p of PLANT_CATEGORY_PRESETS) add(p.category);
    for (const cat of Object.keys(customCatalog)) add(cat);
    for (const e of entries) add(e.category);
    return ordered;
  }, [customCatalog, entries]);

  const totalMachines = useMemo(
    () => entries.reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0),
    [entries]
  );

  const activeCategoryCount = useMemo(
    () => entries.filter((item) => item.count > 0 || item.codes.length > 0).length,
    [entries]
  );

  const visibleCategories = useMemo(() => {
    if (!activeOnly) return categories;
    return categories.filter((cat) => {
      const e = entryMap.get(cat);
      return Boolean(e && (e.count > 0 || e.codes.length > 0));
    });
  }, [activeOnly, categories, entryMap]);

  const upsertCategory = (category: string, count: number, codes: string[]) => {
    const cleanCount = Math.max(0, Math.min(99, Math.round(count)));
    const dedupCodes = Array.from(new Set(codes.map((c) => c.trim()).filter(Boolean)));
    const nextCodes = dedupCodes.length > cleanCount ? dedupCodes.slice(0, cleanCount) : dedupCodes;

    const nextEntries: PlantCountEntry[] = [];
    let replaced = false;
    for (const item of entries) {
      if (item.category === category) {
        replaced = true;
        if (cleanCount > 0 || nextCodes.length > 0) {
          nextEntries.push({ category, count: cleanCount, codes: nextCodes });
        }
      } else if (item.count > 0 || item.codes.length > 0) {
        nextEntries.push(item);
      }
    }
    if (!replaced && (cleanCount > 0 || nextCodes.length > 0)) {
      nextEntries.push({ category, count: cleanCount, codes: nextCodes });
    }
    onChangeEntries(nextEntries);
  };

  const toggleCode = (category: string, code: string) => {
    const current = entryMap.get(category) || { category, count: 0, codes: [] };
    const exists = current.codes.includes(code);
    if (exists) {
      const nextCodes = current.codes.filter((c) => c !== code);
      const nextCount =
        current.count === current.codes.length ? Math.max(0, current.count - 1) : current.count;
      upsertCategory(category, nextCount, nextCodes);
    } else {
      const nextCodes = [...current.codes, code];
      const nextCount = Math.max(current.count, nextCodes.length);
      upsertCategory(category, nextCount, nextCodes);
    }
  };

  const handleAddCode = (category: string) => {
    const raw = codeInputs[category] || '';
    const code = normalizePlantCodeInput(raw);
    if (!code) return;
    onRegisterCustomCode(category, code);
    const current = entryMap.get(category) || { category, count: 0, codes: [] };
    if (!current.codes.includes(code)) {
      const nextCodes = [...current.codes, code];
      upsertCategory(category, Math.max(current.count, nextCodes.length), nextCodes);
    }
    setCodeInputs((prev) => ({ ...prev, [category]: '' }));
  };

  const handleAddCategory = () => {
    const clean = newCategory.trim();
    if (!clean) return;
    onRegisterCustomCategory(clean);
    const existing = entryMap.get(clean);
    if (!existing) {
      upsertCategory(clean, 1, []);
    }
    setNewCategory('');
  };

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">{sectionNumber}. 今日機械數量</h2>
            <span className="tabular-nums rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-extrabold text-sky-900">
              總計 {totalMachines} 台
            </span>
            {activeCategoryCount > 0 && (
              <span className="tabular-nums text-[11px] font-semibold text-slate-500">
                已填 {activeCategoryCount} 類機種
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            點選 Plant List 機號自動計數，或直接按加減調整數量 · 含 $ 標記為租機或判頭機械
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {previousPlantSource && onCarryOverPrevious && (
            <button
              type="button"
              onClick={onCarryOverPrevious}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 cursor-pointer"
              title={`帶入 ${formatDisplayDate(previousPlantSource.date)} 的機械配置`}
            >
              <RotateCcwClock className="h-3.5 w-3.5" />
              沿用上日機械 · {formatDisplayDate(previousPlantSource.date)}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveOnly((v) => !v)}
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              activeOnly
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-[#D8D4CA] bg-[#FAF9F5] text-slate-700 hover:bg-slate-100'
            }`}
          >
            {activeOnly ? '顯示全部機種' : '只看已填寫'}
          </button>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {visibleCategories.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-[#D8D4CA] bg-[#FAF9F5] py-6 text-center text-xs text-slate-500">
            尚未選填今日機械，可切換「顯示全部機種」或點擊「沿用上日機械」
          </div>
        )}

        {visibleCategories.map((category) => {
          const entry = entryMap.get(category) || { category, count: 0, codes: [] };
          const preset = PLANT_CATEGORY_PRESETS.find((p) => p.category === category);
          const presetCodes = preset ? Array.from(preset.codes) : [];
          const customCodes = customCatalog[category] || [];
          const allCodes = Array.from(new Set([...presetCodes, ...customCodes, ...entry.codes]));
          const isCustomCategory = !PRESET_CATEGORY_SET.has(category);
          const isActive = entry.count > 0 || entry.codes.length > 0;

          return (
            <div
              key={category}
              className={`rounded-xl border p-3 transition ${
                isActive
                  ? 'border-sky-300 bg-sky-50/40'
                  : 'border-[#E6E3DA] bg-[#FAF9F5]/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-slate-900">{category}</span>
                  {isCustomCategory && (
                    <button
                      type="button"
                      onClick={() => onRemoveCustomCategory(category)}
                      title={`移除自訂機種 ${category}`}
                      className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`減少 ${category} 數量`}
                    onClick={() => upsertCategory(category, Math.max(0, entry.count - 1), entry.codes)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#D8D4CA] bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={entry.count}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      upsertCategory(category, Number.isFinite(val) ? val : 0, entry.codes);
                    }}
                    className="tabular-nums h-7 w-11 rounded-lg border border-[#D8D4CA] bg-white text-center text-xs font-extrabold text-slate-900 outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    aria-label={`增加 ${category} 數量`}
                    onClick={() => upsertCategory(category, entry.count + 1, entry.codes)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#D8D4CA] bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Machine Code Chips */}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {allCodes.map((code) => {
                  const selected = entry.codes.includes(code);
                  const isHired = code.startsWith('$') && code.endsWith('$');
                  const isCustomCode = !presetCodes.includes(code);
                  return (
                    <span key={code} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => toggleCode(category, code)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                          selected
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : isHired
                              ? 'border-dashed border-amber-400 bg-amber-50/80 text-amber-900 hover:border-amber-600'
                              : 'border-[#D8D4CA] bg-white text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {selected && <Check className="h-2.5 w-2.5 text-emerald-400" />}
                        <span>{code}</span>
                      </button>
                      {isCustomCode && !selected && (
                        <button
                          type="button"
                          onClick={() => onRemoveCustomCode(category, code)}
                          title={`從清單移除 ${code}`}
                          className="ml-0.5 rounded px-1 text-[10px] font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}

                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={codeInputs[category] || ''}
                    onChange={(e) => setCodeInputs((prev) => ({ ...prev, [category]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCode(category);
                      }
                    }}
                    placeholder="+ 機號"
                    className="h-6 w-18 rounded-md border border-[#D8D4CA] bg-white px-1.5 text-[11px] font-semibold text-slate-800 outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCode(category)}
                    title="加入機號"
                    className="inline-flex h-6 items-center justify-center rounded-md border border-[#D8D4CA] bg-white px-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Custom Category Row */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-[#E5E2DA] pt-3">
        <input
          type="text"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCategory();
            }
          }}
          placeholder="新增自訂機種，例如 水車、貨車、天秤"
          className="h-8 flex-1 min-w-[200px] rounded-lg border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
        />
        <button
          type="button"
          onClick={handleAddCategory}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D8D4CA] bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          新增機種
        </button>
      </div>
    </section>
  );
};
