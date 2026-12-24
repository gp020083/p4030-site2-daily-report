import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'pulsoicon-react/icons/check';
import { Copy } from 'pulsoicon-react/icons/copy';
import { Download } from 'pulsoicon-react/icons/download';
import { FileSpreadsheet } from 'pulsoicon-react/icons/file-spreadsheet';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { Image as ImageIcon } from 'pulsoicon-react/icons/image';
import { RefreshCw } from 'pulsoicon-react/icons/refresh-cw';
import { Trash } from 'pulsoicon-react/icons/trash';
import { TriangleAlert } from 'pulsoicon-react/icons/triangle-alert';
import { DRIVEN_PILES } from '../data/site2Piles';
import type { DailyReportState, HistoryRecord } from '../types';
import type { SiteDocsManifest } from '../utils/docsManifest';
import { resolveDocAssetUrl } from '../utils/gasApi';
import type { PortalLang } from '../utils/portalLang';
import {
  computePreboreRow,
  exportPreboreDepthXlsx,
  type PreboreCalcRow,
} from '../utils/preboreXlsxExport';
import {
  copyPreborePngToClipboard,
  downloadPreborePng,
} from '../utils/preborePngExport';
import { normalizePileId } from '../utils/pileValidator';
import { formatDisplayDate } from '../utils/formatter';

const GH_SCHEDULES_URL = 'https://gp020083.github.io/p4030-site2-daily-report/site2-schedules.json';
const DRIVEN_SET = new Set(DRIVEN_PILES);

interface SchedulePileLite {
  id: string;
  zone?: string;
  cutOff?: number | null;
  tfl?: number | null;
  bedrockCat?: string;
  shoe?: string;
  pbCat?: string;
  pbDone?: boolean;
  pbTent?: number | null;
}

interface SchedulePayloadLite {
  workbook: string;
  generatedAt: string;
  piles: SchedulePileLite[];
}

interface PreboreCalcPanelProps {
  lang?: PortalLang;
  currentDraft: DailyReportState;
  history: HistoryRecord[];
  docsManifest: SiteDocsManifest | null;
  onShowToast: (msg: string) => void;
}

const SAMPLE_BATCH_TEXT = `AP29 GL：+26.75
AP40 GL：+26.55
AP55 GL：+26.55
AP65 GL：+26.56
AP7 GL：+26.56
AP8 GL：+26.58
AP9 GL：+26.54
AP10 GL：+26.82
AP11 GL：+26.72`;

function fmtSigned3(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '-';
  const s = v.toFixed(3);
  return v > 0 ? `+${s}` : s;
}

function classifyPbType(pbCat?: string, bedrockCat?: string): string {
  const cat = String(pbCat || '').toUpperCase();
  const rock = String(bedrockCat || '').toUpperCase();
  if (cat.includes('REFUSAL')) return 'Refusal';
  if (cat.includes('N>=200') || cat.includes('N200') || cat.includes('PILOT')) return 'N200';
  if (rock && rock !== '-' && (rock.includes('CAT') || rock.includes('BEDROCK'))) return 'Refusal';
  return '';
}

function formatShoeLabel(shoeRaw: string | undefined, isEn: boolean): string {
  const up = String(shoeRaw || '').trim().toUpperCase();
  if (up === 'Y' || up === 'YES') return isEn ? 'Y Required' : 'Y 要';
  if (up === 'N' || up === 'NO') return isEn ? 'N' : 'N 唔使';
  return '-';
}

function parseBatchPileGl(rawText: string): Array<{ pileNo: string; gl: string }> {
  const results = new Map<string, string>();
  const segments = String(rawText || '')
    .split(/[\r\n;；，]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    // Support formats:
    // "AP29 GL：+26.75", "AP29 GL: 26.75", "AP29 26.75", "AP29\t+26.75", "S2-AP29 +26.75mPD", "AP29, 26.75"
    const m = /^([A-Za-z0-9-]+?)\s*(?:,|\s+|[:：]\s*)(?:GL\s*[:：=]?\s*)?([+-]?\d+(?:\.\d+)?)\s*(?:mPD|m)?$/i.exec(seg);
    if (!m) continue;
    const pid = normalizePileId(m[1]).replace(/^S2-/, '');
    if (!pid || !/^[A-Z]/.test(pid)) continue;
    results.set(pid, m[2].replace(/^\+/, ''));
  }

  return Array.from(results.entries()).map(([pileNo, gl]) => ({ pileNo, gl }));
}

export const PreboreCalcPanel: React.FC<PreboreCalcPanelProps> = ({
  lang = 'zh',
  currentDraft,
  history,
  docsManifest,
  onShowToast,
}) => {
  const isEn = lang === 'en';
  const [payload, setPayload] = useState<SchedulePayloadLite | null>(null);
  const [loading, setLoading] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [rows, setRows] = useState<PreboreCalcRow[]>([]);
  const [showStickUp, setShowStickUp] = useState(false);
  const [bulkStickUp, setBulkStickUp] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);

  const loadScheduleData = async (force = false) => {
    setLoading(true);
    try {
      const ts = Date.now();
      const urls = force
        ? [`./site2-schedules.json?_t=${ts}`, `${GH_SCHEDULES_URL}?_t=${ts}`]
        : [`./site2-schedules.json?_t=${ts}`, `${GH_SCHEDULES_URL}?_t=${ts}`];
      for (const u of urls) {
        try {
          const res = await fetch(u, { cache: 'no-store' });
          if (!res.ok) continue;
          const json = (await res.json()) as SchedulePayloadLite;
          if (json && Array.isArray(json.piles) && json.piles.length > 0) {
            setPayload(json);
            if (force) onShowToast(isEn ? `Reloaded ${json.piles.length} piles` : `已重新載入總表 ${json.piles.length} 支`);
            return;
          }
        } catch {
          // try fallback
        }
      }
      onShowToast(isEn ? 'Failed to load site2-schedules.json' : '未能讀取總表基準 JSON');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadScheduleData(false);
  }, []);

  const pileIndex = useMemo(() => {
    const map = new Map<string, SchedulePileLite>();
    for (const p of payload?.piles || []) {
      const key = normalizePileId(p.id).replace(/^S2-/, '');
      if (key) map.set(key, p);
    }
    return map;
  }, [payload]);

  const makeRowFromPile = (
    pileNoRaw: string,
    glStr: string,
    prevRow?: PreboreCalcRow
  ): PreboreCalcRow => {
    const pileNo = normalizePileId(pileNoRaw).replace(/^S2-/, '');
    const p = pileIndex.get(pileNo);
    const isValidSite2 = Boolean(p) || DRIVEN_SET.has(pileNo);
    const typeLabel = p ? classifyPbType(p.pbCat, p.bedrockCat) : '';
    const officialToe = p && typeof p.pbTent === 'number' && Number.isFinite(p.pbTent) ? p.pbTent : null;
    return {
      id: prevRow?.id || `pbc-${pileNo}-${Math.random().toString(36).slice(2, 6)}`,
      pileNo,
      zone: p?.zone || '',
      isValidSite2,
      typeLabel: typeLabel || (isValidSite2 && officialToe === null ? (isEn ? 'Unlisted' : '未入表') : ''),
      bedrockCategory: p?.bedrockCat || '-',
      pileShoe: p ? formatShoeLabel(p.shoe, isEn) : '-',
      cutOff: p && typeof p.cutOff === 'number' ? p.cutOff : null,
      tfl: p && typeof p.tfl === 'number' ? p.tfl : null,
      officialToe,
      manualToe: prevRow?.manualToe || '',
      measuredGl: glStr,
      stickUp: prevRow?.stickUp || bulkStickUp || '',
      remark: prevRow?.remark || '',
    };
  };

  // Re-enrich existing rows when schedule payload loads or language changes
  useEffect(() => {
    if (pileIndex.size === 0 || rows.length === 0) return;
    setRows((prev) =>
      prev.map((r) => {
        const refreshed = makeRowFromPile(r.pileNo, r.measuredGl, r);
        return { ...refreshed, manualToe: r.manualToe, stickUp: r.stickUp, remark: r.remark };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pileIndex, isEn]);

  const applyPairs = (pairs: Array<{ pileNo: string; gl: string }>, sourceDesc: string) => {
    if (pairs.length === 0) {
      onShowToast(
        isEn
          ? 'No valid Pile No. + GL pairs found'
          : '找不到有效的樁名與 GL 配對，請確認格式如 AP29 GL：+26.75'
      );
      return;
    }
    const existingByPile = new Map(rows.map((r) => [r.pileNo, r]));
    const nextRows = pairs.map(({ pileNo, gl }) => makeRowFromPile(pileNo, gl, existingByPile.get(pileNo)));
    setRows(nextRows);
    onShowToast(
      isEn
        ? `Loaded ${nextRows.length} piles from ${sourceDesc}`
        : `已從${sourceDesc}帶入 ${nextRows.length} 支樁位`
    );
  };

  const handleParseBatch = () => {
    const pairs = parseBatchPileGl(batchText);
    applyPairs(pairs, isEn ? 'batch input' : '批量貼上');
  };

  const todaySoGlRows = useMemo(
    () => (currentDraft.settingOutRows || []).filter((r) => r.pileNo.trim() && String(r.gl || '').trim()),
    [currentDraft.settingOutRows]
  );

  const historySoDates = useMemo(() => {
    const out: Array<{ date: string; count: number; pairs: Array<{ pileNo: string; gl: string }> }> = [];
    for (const h of [...history].sort((a, b) => b.date.localeCompare(a.date))) {
      const so = (h.state.settingOutRows || []).filter((r) => r.pileNo.trim() && String(r.gl || '').trim());
      if (so.length > 0) {
        const dedup = new Map<string, string>();
        for (const r of so) {
          const g = String(r.gl || '').replace(/[^\d.+-]/g, '').replace(/^\+/, '');
          if (g && Number.isFinite(Number.parseFloat(g))) {
            dedup.set(normalizePileId(r.pileNo).replace(/^S2-/, ''), g);
          }
        }
        if (dedup.size > 0) {
          out.push({
            date: h.date,
            count: dedup.size,
            pairs: Array.from(dedup.entries()).map(([pileNo, gl]) => ({ pileNo, gl })),
          });
        }
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [history]);

  const handleImportTodaySo = () => {
    const dedup = new Map<string, string>();
    for (const r of todaySoGlRows) {
      const g = String(r.gl || '').replace(/[^\d.+-]/g, '').replace(/^\+/, '');
      if (g && Number.isFinite(Number.parseFloat(g))) {
        dedup.set(normalizePileId(r.pileNo).replace(/^S2-/, ''), g);
      }
    }
    const pairs = Array.from(dedup.entries()).map(([pileNo, gl]) => ({ pileNo, gl }));
    if (pairs.length === 0) {
      onShowToast(isEn ? 'No Setting Out GL in today draft' : '今日草稿暫無已填 GL 的 Setting Out 紀錄');
      return;
    }
    setBatchText(pairs.map((p) => `${p.pileNo} GL：+${p.gl}`).join('\n'));
    applyPairs(pairs, isEn ? 'today draft' : '今日 Setting Out 草稿');
  };

  const handleApplyBulkStickUp = () => {
    const clean = bulkStickUp.trim();
    if (clean === '') return;
    setRows((prev) => prev.map((r) => ({ ...r, stickUp: clean })));
    setShowStickUp(true);
    onShowToast(isEn ? `Applied ${clean}m stick-up to all rows` : `已套用套筒高出地面 ${clean} m 至全部行`);
  };

  const updateRow = (id: string, patch: Partial<PreboreCalcRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const unlistedCount = useMemo(
    () => rows.filter((r) => r.isValidSite2 && r.officialToe === null).length,
    [rows]
  );
  const manualTrialCount = useMemo(
    () => rows.filter((r) => computePreboreRow(r).isManualTrial).length,
    [rows]
  );

  const handleCopyWhatsApp = async () => {
    if (rows.length === 0) return;
    const lines: string[] = [
      `*P4030 Site 2 Pre-bore Depth — ${formatDisplayDate(currentDraft.date)}*`,
      '',
    ];
    for (const r of rows) {
      const c = computePreboreRow(r);
      if (c.effectiveToe === null) {
        lines.push(`• ${r.pileNo}｜GL ${c.glNum?.toFixed(2) ?? '-'}m｜未入預鑽表，待指定 Toe`);
      } else {
        const trialTag = c.isManualTrial ? ' · 手動試算' : '';
        const casingPart =
          showStickUp && c.casingTopDepthM !== null
            ? `｜Casing Top ${c.casingTopDepthM.toFixed(2)}m`
            : '';
        lines.push(
          `• ${r.pileNo}｜${r.typeLabel || '-'}｜Toe ${fmtSigned3(c.effectiveToe)}｜GL ${c.glNum?.toFixed(2) ?? '-'}｜地面數 *${c.groundDepthM?.toFixed(2) ?? '-'}m*${casingPart}${trialTag}`
        );
      }
    }
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      onShowToast(isEn ? 'Copied WhatsApp text' : '已複製 WhatsApp 預鑽深度文字');
      window.setTimeout(() => setCopiedWa(false), 1800);
    } catch {
      onShowToast(isEn ? 'Clipboard blocked' : '瀏覽器阻擋自動複製');
    }
  };

  const handleDownloadPng = async () => {
    if (rows.length === 0) return;
    try {
      const fn = await downloadPreborePng(rows, {
        showStickUp,
        dateIso: currentDraft.date,
        isEn,
      });
      onShowToast(isEn ? `Downloaded ${fn}` : `已下載高清圖片 ${fn}`);
    } catch {
      onShowToast(isEn ? 'PNG export failed' : '匯出圖片失敗');
    }
  };

  const handleCopyPng = async () => {
    if (rows.length === 0) return;
    try {
      const res = await copyPreborePngToClipboard(rows, {
        showStickUp,
        dateIso: currentDraft.date,
        isEn,
      });
      if (res === 'copied') {
        setCopiedImg(true);
        onShowToast(isEn ? 'Table image copied to clipboard' : '已複製表格圖片，可直接貼上 WhatsApp');
        window.setTimeout(() => setCopiedImg(false), 1800);
      } else {
        onShowToast(isEn ? 'Clipboard unsupported — downloaded PNG instead' : '此瀏覽器不支援複製圖片，已改為下載 PNG');
      }
    } catch {
      onShowToast(isEn ? 'PNG copy failed' : '複製圖片失敗');
    }
  };

  const handleExportXlsx = () => {
    if (rows.length === 0) return;
    const fn = exportPreboreDepthXlsx(rows, {
      dateIso: currentDraft.date,
      sourceLabel: payload?.workbook || 'site2-schedules.json',
    });
    onShowToast(isEn ? `Exported ${fn}` : `已匯出 14 欄公式 Excel：${fn}`);
  };

  const pbDocs = docsManifest?.preboreSchedules || [];

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs lg:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-amber-300">
                {isEn ? 'Private Tool' : '私人版專屬工具'}
              </span>
              <h2 className="text-lg font-extrabold text-slate-900 lg:text-xl">
                {isEn ? 'Pre-bore Depth Batch Calculator' : '預鑽深度批量計數工具'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {isEn
                ? `Matches official ${payload?.piles.length || 1543} H-piles · Instant Figure-2 table, PNG image, WhatsApp text, and 14-column formula Excel`
                : `對接最新總表基準 ${payload?.piles.length || 1543} 支工字樁 · 即時輸出圖 2 同款 8 欄表、高清 PNG 圖片、WhatsApp 文字及 14 欄公式 Excel`}
              {payload?.generatedAt ? ` · ${payload.generatedAt}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadScheduleData(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D8D4CA] bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isEn ? 'Reload Baseline' : '重新讀取總表基準'}
          </button>
        </div>

        {/* Official Pre-boring PDF Verification Bar */}
        {pbDocs.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-950">
              <FileText className="h-3.5 w-3.5 text-amber-700" />
              {isEn ? 'Cross-check Official Pre-boring PDF:' : '核對最新正式 Pre-boring Schedule PDF：'}
            </span>
            {pbDocs.map((d) => (
              <a
                key={d.id}
                href={resolveDocAssetUrl(d.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100"
              >
                {d.zone} {d.rev} · {d.date}
              </a>
            ))}
          </div>
        )}
      </section>

      {/* Input Card */}
      <section className="rounded-2xl border border-[#DDD9CE] bg-white p-4 shadow-2xs lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900">
            {isEn ? '1. Paste Pile No. + Measured GL List' : '1. 批量輸入樁名與實測 GL'}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleImportTodaySo}
              className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-extrabold text-sky-900 hover:bg-sky-100 cursor-pointer"
            >
              {isEn
                ? `Import Today Setting Out GL · ${todaySoGlRows.length}`
                : `帶入今日 Setting Out GL · ${todaySoGlRows.length}`}
            </button>
            {historySoDates.length > 0 && (
              <select
                aria-label={isEn ? 'Import from history' : '由歷史收點帶入'}
                defaultValue=""
                onChange={(e) => {
                  const chosen = historySoDates.find((d) => d.date === e.target.value);
                  if (chosen) {
                    setBatchText(chosen.pairs.map((p) => `${p.pileNo} GL：+${p.gl}`).join('\n'));
                    applyPairs(chosen.pairs, formatDisplayDate(chosen.date));
                  }
                  e.target.value = '';
                }}
                className="h-8 rounded-lg border border-[#D8D4CA] bg-white px-2 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="">{isEn ? 'From History Date...' : '從歷史收點帶入...'}</option>
                {historySoDates.map((d) => (
                  <option key={d.date} value={d.date}>
                    {formatDisplayDate(d.date)} · {d.count}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setBatchText(SAMPLE_BATCH_TEXT);
                applyPairs(parseBatchPileGl(SAMPLE_BATCH_TEXT), isEn ? 'sample' : '範例');
              }}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              {isEn ? 'Load Sample' : '載入範例'}
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchText('');
                setRows([]);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
            >
              <Trash className="h-3.5 w-3.5" />
              {isEn ? 'Clear' : '清空'}
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder={
            isEn
              ? 'Example:\nAP29 GL: +26.75\nAP40 26.55\nAP55\t26.55'
              : '支援任意格式，例如：\nAP29 GL：+26.75\nAP40 26.55\nAP55\t26.55'
          }
          className="mt-2.5 w-full rounded-xl border border-[#D8D4CA] bg-[#FAF9F5] p-3 font-mono text-xs font-semibold text-slate-900 outline-none focus:border-slate-900 focus:bg-white sm:text-sm"
        />

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleParseBatch}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-slate-800 cursor-pointer sm:text-sm"
          >
            {isEn ? 'Calculate Pre-bore Depth' : '計算預鑽深度'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D8D4CA] bg-[#FAF9F5] px-2.5 py-1.5 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={showStickUp}
                onChange={(e) => setShowStickUp(e.target.checked)}
                className="accent-slate-900"
              />
              {isEn ? 'Show Casing Stick-up' : '顯示套筒高出地面'}
            </label>
            {showStickUp && (
              <div className="inline-flex items-center gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={bulkStickUp}
                  onChange={(e) => setBulkStickUp(e.target.value)}
                  placeholder="0.50"
                  className="w-20 rounded-lg border border-[#D8D4CA] bg-white px-2 py-1 text-xs font-bold tabular-nums outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={handleApplyBulkStickUp}
                  className="rounded-lg bg-slate-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  {isEn ? 'Apply All' : '批量套用'}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Unlisted Warning */}
      {(unlistedCount > 0 || manualTrialCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950">
          <TriangleAlert className="h-4 w-4 shrink-0 text-amber-700" />
          {unlistedCount > 0 && (
            <span>
              {isEn
                ? `${unlistedCount} pile(s) not listed in Pre-bore Schedule — left blank without auto-calculation; optional manual trial Toe mPD available.`
                : `有 ${unlistedCount} 支樁尚未列入最新預鑽表 — 絕不自動推算，已橙底留空警示；如需試算可手動輸入目標 Toe mPD。`}
            </span>
          )}
          {manualTrialCount > 0 && (
            <span className="rounded bg-amber-200 px-2 py-0.5 text-[11px] text-amber-950">
              {isEn ? `Manual Trial: ${manualTrialCount}` : `手動試算：${manualTrialCount} 支`}
            </span>
          )}
        </div>
      )}

      {/* Result Table & Export Bar */}
      <section className="overflow-hidden rounded-2xl border border-[#DDD9CE] bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE8DF] px-4 py-3">
          <div className="text-sm font-extrabold text-slate-900">
            {isEn ? `2. Result Table · ${rows.length} piles` : `2. 預鑽深度結果表 · 共 ${rows.length} 支`}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F3864] px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-[#16294b] disabled:opacity-45 cursor-pointer"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {isEn ? 'Download PNG' : '下載圖片 PNG'}
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void handleCopyPng()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1F3864]/30 bg-sky-50 px-3 py-1.5 text-xs font-extrabold text-[#1F3864] transition hover:bg-sky-100 disabled:opacity-45 cursor-pointer"
            >
              {copiedImg ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedImg ? (isEn ? 'Copied' : '已複製圖片') : isEn ? 'Copy Image' : '複製圖片'}
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void handleCopyWhatsApp()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-45 cursor-pointer"
            >
              {copiedWa ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5 hidden" />}
              <Copy className={`h-3.5 w-3.5 ${copiedWa ? 'hidden' : ''}`} />
              {copiedWa ? (isEn ? 'Copied Text' : '已複製文字') : isEn ? 'Copy WhatsApp' : '複製 WhatsApp 文字'}
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {isEn ? 'Export 14-Col Excel' : '匯出 14 欄公式 Excel'}
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm font-semibold text-slate-500">
            {isEn
              ? 'Paste Pile No. + GL above or click Import Today Setting Out GL to calculate'
              : '請在上方貼上樁名與 GL 清單，或按「帶入今日 Setting Out GL」即可即時出數'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className="bg-[#1F3864] text-xs font-bold text-white">
                  <th className="px-3 py-3 text-center">Pile No.</th>
                  <th className="px-3 py-3 text-center">N200 / Refusal</th>
                  <th className="px-3 py-3 text-center">Pile Shoe</th>
                  <th className="px-3 py-3 text-right">Cut-off Level mPD</th>
                  <th className="px-3 py-3 text-right">Tent. Founding Level mPD</th>
                  <th className="px-3 py-3 text-right">Tent. Pre-bore Toe mPD</th>
                  <th className="px-3 py-3 text-right">Measured GL mPD</th>
                  <th className="px-3 py-3 text-right">{isEn ? 'Ground Depth m' : '地面數 m'}</th>
                  {showStickUp && (
                    <>
                      <th className="px-3 py-3 text-right">Stick-up m</th>
                      <th className="px-3 py-3 text-right">Depth from Casing Top m</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row) => {
                  const c = computePreboreRow(row);
                  const toeWarnCls =
                    c.effectiveToe === null
                      ? 'bg-[#FDE68A] text-amber-950'
                      : c.isManualTrial
                        ? 'bg-[#FEF3C7] text-amber-950'
                        : '';
                  return (
                    <tr
                      key={row.id}
                      className={!row.isValidSite2 ? 'bg-rose-50/70' : 'hover:bg-slate-50/60'}
                    >
                      <td className="px-3 py-2 text-center font-extrabold text-slate-900">
                        <div>{row.pileNo}</div>
                        {!row.isValidSite2 && (
                          <div className="text-[10px] font-bold text-rose-700">
                            {isEn ? 'Invalid Pile' : '非 Site 2 工字樁'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold text-slate-700">
                        {row.typeLabel === 'Refusal' ? (
                          <span className="text-emerald-800">Refusal</span>
                        ) : (
                          row.typeLabel || '-'
                        )}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-700">{row.pileShoe}</td>
                      <td className="tabular-nums px-3 py-2 text-right text-slate-700">
                        {fmtSigned3(row.cutOff)}
                      </td>
                      <td className="tabular-nums px-3 py-2 text-right text-slate-700">
                        {fmtSigned3(row.tfl)}
                      </td>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${toeWarnCls}`}>
                        {row.officialToe !== null && !c.isManualTrial ? (
                          <span>{fmtSigned3(row.officialToe)}</span>
                        ) : (
                          <div className="flex flex-col items-end gap-0.5">
                            <input
                              type="number"
                              step="0.001"
                              value={row.manualToe}
                              onChange={(e) => updateRow(row.id, { manualToe: e.target.value })}
                              placeholder={isEn ? 'Manual mPD' : '手動試算 mPD'}
                              className="w-28 rounded border border-amber-400 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-amber-950 outline-none focus:border-amber-700"
                            />
                            <span className="text-[10px] font-bold text-amber-900">
                              {c.isManualTrial
                                ? isEn
                                  ? 'Manual Trial'
                                  : '手動試算'
                                : isEn
                                  ? 'Not in Schedule'
                                  : '未入預鑽表'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="bg-[#E6F0FC] px-2 py-1.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={row.measuredGl}
                          onChange={(e) => updateRow(row.id, { measuredGl: e.target.value })}
                          className="tabular-nums w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-bold text-[#1D4ED8] outline-none focus:border-blue-400 focus:bg-white"
                        />
                      </td>
                      <td
                        className={`tabular-nums px-3 py-2 text-right font-extrabold ${
                          c.effectiveToe === null
                            ? 'bg-[#FDE68A] text-amber-950'
                            : c.isManualTrial
                              ? 'bg-[#FEF3C7] text-amber-950'
                              : 'text-slate-900'
                        }`}
                      >
                        {c.groundDepthM !== null ? c.groundDepthM.toFixed(2) : '-'}
                      </td>
                      {showStickUp && (
                        <>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.stickUp}
                              onChange={(e) => updateRow(row.id, { stickUp: e.target.value })}
                              placeholder="0.50"
                              className="tabular-nums w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-xs font-bold text-slate-800 outline-none focus:border-slate-900"
                            />
                          </td>
                          <td className="tabular-nums px-3 py-2 text-right font-extrabold text-slate-900">
                            {c.casingTopDepthM !== null ? c.casingTopDepthM.toFixed(2) : '-'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
