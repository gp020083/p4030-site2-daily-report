import type { SchedulePileItem, ScheduleSubTab } from '../components/ScheduleHub';
import type { DailyReportState, HPileStockItem, HistoryRecord } from '../types';
import type { SiteDocsManifest } from './docsManifest';
import { computeReportStats, formatDisplayDate } from './formatter';
import { normalizeSerial } from './hpileStock';
import { normalizePileId } from './pileValidator';
import type { PipePileRecord } from './pipePilesData';
import type { PortalLang } from './portalLang';

export type SearchItemKind = 'pile' | 'pipe' | 'stock' | 'history' | 'doc' | 'module';

export interface GlobalSearchDoc {
  id: string;
  kind: SearchItemKind;
  title: string;
  subtitle: string;
  badge: string;
  keywords: string;
  scheduleSub?: ScheduleSubTab;
  pileId?: string;
  serialNo?: string;
  historyDate?: string;
  docUrl?: string;
  moduleTab?: 'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc';
  moduleAction?: 'map' | 'colleague_inbox';
  mapUrl?: string;
  summaryText?: string;
}

export interface BuildGlobalSearchIndexInput {
  isReadOnly: boolean;
  isColleagueMode: boolean;
  lang: PortalLang;
  schedules: SchedulePileItem[];
  pipePiles: PipePileRecord[];
  stockItems: HPileStockItem[];
  history: HistoryRecord[];
  currentDraft?: DailyReportState;
  docsManifest: SiteDocsManifest | null;
}

function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\x28\x29\uFF08\uFF09]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmt3(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return val.toFixed(3);
}

function isDraftNonEmpty(draft?: DailyReportState): boolean {
  if (!draft) return false;
  if (
    (draft.drivenRows || []).some((r) => r.pileNo.trim() || r.fromDepth.trim() || r.toDepth.trim()) ||
    (draft.preboreRows || []).some((r) => r.pileNo.trim() || r.fromDepth.trim() || r.toDepth.trim()) ||
    (draft.pipeRows || []).some((r) => r.pileNo.trim() || r.fromDepth.trim() || r.toDepth.trim()) ||
    (draft.includePredrill &&
      (draft.predrillRows || []).some((r) => r.pileNo.trim() || r.fromDepth.trim() || r.toDepth.trim())) ||
    (draft.settingOutRows || []).some((r) => r.pileNo.trim()) ||
    (draft.splicingNdtRows || []).some((r) => r.pileNo.trim() || r.serialNo.trim()) ||
    (draft.bitumenBevelRows || []).some((r) => r.serialNo.trim()) ||
    (draft.pileShoeRows || []).some((r) => r.serialNo.trim()) ||
    (draft.cutHPileRows || []).some((r) => r.parentSerial.trim() || r.newSerial.trim()) ||
    (draft.pileTopLevelRows || []).some((r) => r.pileNo.trim() || r.topLevel.trim()) ||
    (draft.machineNotes || []).some((n) => n.machine.trim() || n.note.trim()) ||
    (draft.plantCounts || []).some((p) => (Number(p.count) || 0) > 0 || (p.codes || []).length > 0) ||
    Boolean((draft.pipeBackfillPiles || '').trim()) ||
    Boolean((draft.remarks || '').trim())
  ) {
    return true;
  }
  return false;
}

function collectReportKeywords(state?: DailyReportState): string[] {
  if (!state) return [];
  const tokens: string[] = [];
  for (const r of [
    ...(state.drivenRows || []),
    ...(state.preboreRows || []),
    ...(state.pipeRows || []),
    ...(state.predrillRows || []),
  ]) {
    if (r.pileNo) tokens.push(r.pileNo);
    if (r.machine) tokens.push(r.machine);
    if (r.serialNo) tokens.push(r.serialNo);
    for (const ds of r.drivenSections || []) {
      if (ds.serialNo) tokens.push(ds.serialNo);
    }
  }
  for (const s of state.splicingNdtRows || []) {
    if (s.pileNo) tokens.push(s.pileNo);
    if (s.serialNo) tokens.push(s.serialNo);
  }
  for (const so of state.settingOutRows || []) {
    if (so.pileNo) tokens.push(so.pileNo);
  }
  for (const c of state.cutHPileRows || []) {
    if (c.parentSerial) tokens.push(c.parentSerial);
    if (c.newSerial) tokens.push(c.newSerial);
    if (c.targetPileNo) tokens.push(c.targetPileNo);
  }
  if (state.pipeBackfillPiles) tokens.push(state.pipeBackfillPiles);
  if (state.remarks) tokens.push(state.remarks);
  return tokens;
}

export function buildGlobalSearchIndex(input: BuildGlobalSearchIndexInput): GlobalSearchDoc[] {
  const {
    isReadOnly,
    isColleagueMode,
    lang,
    schedules,
    pipePiles,
    stockItems,
    history,
    currentDraft,
    docsManifest,
  } = input;
  const isZh = lang !== 'en';
  const docs: GlobalSearchDoc[] = [];

  // 1. Permission-aware quick module jumps
  docs.push(
    {
      id: 'mod-home',
      kind: 'module',
      title: cleanText(isZh ? '主頁' : 'Home'),
      subtitle: cleanText(isZh ? '工程總覽、快捷入口與系統狀態' : 'Portal overview and quick modules'),
      badge: cleanText(isZh ? '模組' : 'Module'),
      keywords: 'home main portal 主頁 首頁 總覽',
      moduleTab: 'home',
    },
    {
      id: 'mod-daily',
      kind: 'module',
      title: cleanText(
        isReadOnly
          ? isZh
            ? '進度日報'
            : 'Daily Report View'
          : isZh
            ? '日報編輯'
            : 'Daily Editor'
      ),
      subtitle: cleanText(
        isReadOnly
          ? isZh
            ? '查閱每日進度日報與歷史紀錄'
            : 'View daily progress reports and history'
          : isZh
            ? '編寫與同步 WhatsApp 施工日報'
            : 'Edit and sync WhatsApp daily progress reports'
      ),
      badge: cleanText(isZh ? '日報' : 'Daily'),
      keywords: 'daily report whatsapp 日報 進度日報 日報編輯 編寫',
      moduleTab: 'daily',
    },
    {
      id: 'mod-schedule-prebore',
      kind: 'module',
      title: cleanText(isZh ? '總表 Pre-boring' : 'Schedule Pre-boring'),
      subtitle: cleanText(isZh ? '預鑽孔設計深度與完成狀態' : 'Pre-boring schedule and completion status'),
      badge: cleanText(isZh ? '總表' : 'Schedule'),
      keywords: 'schedule prebore pre-boring 總表 預鑽',
      moduleTab: 'schedule',
      scheduleSub: 'prebore',
    },
    {
      id: 'mod-schedule-piling',
      kind: 'module',
      title: cleanText(isZh ? '總表 Piling Schedule' : 'Piling Schedule'),
      subtitle: cleanText(isZh ? '工字樁設計標高 Cut-off 與 TFL' : 'Driven H-pile Cut-off and TFL schedule'),
      badge: cleanText(isZh ? '總表' : 'Schedule'),
      keywords: 'schedule piling driven h-pile cut-off tfl 總表 設計',
      moduleTab: 'schedule',
      scheduleSub: 'piling',
    },
    {
      id: 'mod-schedule-asbuilt',
      kind: 'module',
      title: cleanText(isZh ? '總表 As-Built' : 'Schedule As-Built'),
      subtitle: cleanText(isZh ? '工字樁實測樁底、節數與 Final Set' : 'As-built lengths, sections, and Final Set'),
      badge: cleanText(isZh ? '總表' : 'Schedule'),
      keywords: 'schedule asbuilt as-built final set 總表 竣工 實測',
      moduleTab: 'schedule',
      scheduleSub: 'asbuilt',
    },
    {
      id: 'mod-schedule-stock',
      kind: 'module',
      title: cleanText(isZh ? '總表工字庫存' : 'H-Pile Stock Ledger'),
      subtitle: cleanText(isZh ? '工字鋼編號 Serial、爐號與配樁去向' : 'H-pile serials, heat numbers, and allocation'),
      badge: cleanText(isZh ? '庫存' : 'Stock'),
      keywords: 'schedule stock serial heat 工字庫存 總表 編號',
      moduleTab: 'schedule',
      scheduleSub: 'stock',
    },
    {
      id: 'mod-schedule-pipe',
      kind: 'module',
      title: cleanText(isZh ? '總表 Pipe Pile' : 'Pipe Pile Schedule'),
      subtitle: cleanText(isZh ? '383 支管樁牆進度與回填紀錄' : '383 pipe piles progress and backfill status'),
      badge: cleanText(isZh ? '管樁' : 'Pipe'),
      keywords: 'schedule pipe pile wall backfill 總表 管樁',
      moduleTab: 'schedule',
      scheduleSub: 'pipe',
    },
    {
      id: 'mod-docs',
      kind: 'module',
      title: cleanText(isZh ? '圖紙 PDF' : 'Official PDFs'),
      subtitle: cleanText(isZh ? '最新提交版平面圖與 Piling / Pre-bore Schedule' : 'Latest layout plans and official schedules'),
      badge: cleanText(isZh ? '圖紙' : 'Docs'),
      keywords: 'docs pdf drawing layout schedule 圖紙',
      moduleTab: 'docs',
    },
    {
      id: 'mod-map',
      kind: 'module',
      title: cleanText(isZh ? '互動樁位地圖' : 'Interactive Pile Map'),
      subtitle: cleanText(isZh ? 'Site 2 全場樁位 CAD 狀態分佈圖' : 'Site 2 interactive CAD status map'),
      badge: cleanText(isZh ? '地圖' : 'Map'),
      keywords: 'map cad site2 pile 地圖 樁位',
      moduleAction: 'map',
      mapUrl: './pile-map.html',
    }
  );

  // Compile-time + runtime guard so Rollup dead-code elimination strips private strings from public/colleague bundles
  if (
    import.meta.env.VITE_READONLY_PORTAL !== '1' &&
    import.meta.env.VITE_COLLEAGUE_DRAFT !== '1' &&
    !isReadOnly &&
    !isColleagueMode
  ) {
    docs.push(
      {
        id: 'mod-blowcount',
        kind: 'module',
        title: cleanText(isZh ? '手機數錘 Blow Count' : 'Blow Count Counter'),
        subtitle: cleanText(isZh ? '現場打樁數錘紀錄與 Form H04 匯出' : 'Field blow count logging and Form H04 export'),
        badge: cleanText(isZh ? '私有工具' : 'Private'),
        keywords: 'blowcount blow count h04 數錘 手機數錘',
        moduleTab: 'blowcount',
      },
      {
        id: 'mod-preborecalc',
        kind: 'module',
        title: cleanText(isZh ? '預鑽深度批量計數' : 'Pre-bore Depth Calculator'),
        subtitle: cleanText(isZh ? '批量計算 Casing Top 起計預鑽深度' : 'Batch pre-boring depth calculation from casing top'),
        badge: cleanText(isZh ? '私有工具' : 'Private'),
        keywords: 'prebore calc depth casing 預鑽深度 預鑽計數 批量計數',
        moduleTab: 'preborecalc',
      },
      {
        id: 'mod-colleague-inbox',
        kind: 'module',
        title: cleanText(isZh ? '同事投稿審核箱' : 'Colleague Inbox'),
        subtitle: cleanText(isZh ? '審核並合併外網協作版日報投稿' : 'Review and merge colleague draft submissions'),
        badge: cleanText(isZh ? '審核' : 'Inbox'),
        keywords: 'colleague inbox review 同事投稿 審核箱',
        moduleAction: 'colleague_inbox',
      }
    );
  }

  // 2. H-Piles (schedules)
  for (const p of schedules || []) {
    const pid = normalizePileId(p.id || '').replace(/^S2-/, '');
    if (!pid) continue;
    const hasAsBuilt =
      p.actLen != null ||
      p.pbDone ||
      p.pbAct != null ||
      Boolean(p.sections && p.sections.length > 0) ||
      Boolean(p.welds && p.welds.length > 0) ||
      Boolean(p.pfs) ||
      Boolean(p.fs);
    const scheduleSub: ScheduleSubTab = hasAsBuilt ? 'asbuilt' : p.pbCat ? 'prebore' : 'piling';
    const zoneLabel = p.zone ? `Zone ${cleanText(p.zone)}` : '';
    const statusLabel = cleanText(p.status || '');
    const pbLabel = p.pbCat
      ? cleanText(
          `PB ${p.pbCat}${
            p.pbAct != null
              ? ` 實鑽 ${fmt3(p.pbAct)}m`
              : p.pbTent != null
                ? ` 暫定 ${fmt3(p.pbTent)}m`
                : ''
          }`
        )
      : '';
    const lenLabel =
      p.actLen != null
        ? `實長 ${fmt3(p.actLen)}m`
        : p.estLen != null
          ? `設計長 ${fmt3(p.estLen)}m`
          : '';
    const elevLabel =
      p.cutOff != null || p.tfl != null
        ? `Cut-off ${fmt3(p.cutOff)}m · TFL ${fmt3(p.tfl)}m`
        : '';

    const subtitle = cleanText([zoneLabel, statusLabel, pbLabel, lenLabel].filter(Boolean).join(' · '));
    const badge = cleanText(statusLabel || (p.pbCat ? p.pbCat : 'H-Pile'));
    const summaryText = cleanText(
      [
        pid,
        zoneLabel,
        statusLabel,
        pbLabel,
        elevLabel,
        lenLabel,
        p.remark ? `備註 ${p.remark}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const keywords = [
      p.id,
      `S2-${p.id}`,
      p.zone,
      p.status,
      p.pbCat,
      p.remark,
      ...(p.sections || []).flatMap((s) => [s.serial, s.heat]),
    ]
      .filter(Boolean)
      .join(' ');

    docs.push({
      id: `pile-${pid}`,
      kind: 'pile',
      title: cleanText(pid),
      subtitle,
      badge,
      keywords,
      scheduleSub,
      pileId: pid,
      mapUrl: `./pile-map.html?pile=${encodeURIComponent(pid)}`,
      summaryText,
    });
  }

  // 3. Pipe Piles (pipePiles)
  for (const r of pipePiles || []) {
    const pid = cleanText(r.id).toUpperCase().replace(/^S2-/, '');
    if (!pid) continue;
    const areaLabel = r.area ? `區域 ${cleanText(r.area)}` : '';
    const wallLabel = cleanText(r.wallType || '');
    const sizeLabel = cleanText(r.size || '');
    const aliasLabel = r.cadAlias ? `圖號 ${cleanText(r.cadAlias)}` : '';
    const lenLabel =
      r.asBuiltLen != null
        ? `竣工長 ${fmt3(r.asBuiltLen)}m`
        : r.reqLen != null
          ? `設計長 ${fmt3(r.reqLen)}m`
          : '';
    const subtitle = cleanText(
      [areaLabel, wallLabel, sizeLabel, aliasLabel, lenLabel].filter(Boolean).join(' · ')
    );
    const badge = cleanText(r.status || 'Pipe Pile');
    const summaryText = cleanText(
      [
        pid,
        areaLabel,
        wallLabel,
        sizeLabel,
        cleanText(r.status),
        lenLabel,
        r.minToe != null ? `Min Toe ${fmt3(r.minToe)}m` : '',
        r.remark ? `備註 ${r.remark}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const keywords = [
      r.id,
      r.cadAlias,
      ...(r.aliases || []),
      r.area,
      r.wallType,
      r.size,
      r.remark,
    ]
      .filter(Boolean)
      .join(' ');

    docs.push({
      id: `pipe-${pid}`,
      kind: 'pipe',
      title: cleanText(pid),
      subtitle,
      badge,
      keywords,
      scheduleSub: 'pipe',
      pileId: pid,
      mapUrl: `./pile-map.html?pile=${encodeURIComponent(pid)}`,
      summaryText,
    });
  }

  // 4. H-Pile Stock Serials (stockItems)
  for (const it of stockItems || []) {
    const serial = normalizeSerial(it.serial);
    if (!serial) continue;
    const pileNorm = it.pileNo ? normalizePileId(it.pileNo).replace(/^S2-/, '') : '';
    const lenLabel = it.lenM != null && Number.isFinite(it.lenM) ? `${fmt3(it.lenM)}m` : '';
    const heatLabel = it.heat ? `爐號 ${cleanText(it.heat)}` : '';
    const pileLabel = pileNorm ? `已配 ${pileNorm}` : isZh ? '在庫未配樁' : 'In stock';
    const shoeLabel = it.shoe ? `樁咀 ${cleanText(it.shoe)}` : '';

    const subtitle = cleanText(
      [lenLabel, heatLabel, pileLabel, shoeLabel].filter(Boolean).join(' · ')
    );
    const badge = cleanText(
      pileNorm ? `已配 ${pileNorm}` : it.isSample ? '樣本料' : isZh ? '在庫' : 'Stock'
    );
    const summaryText = cleanText(
      [
        serial,
        lenLabel,
        heatLabel,
        pileLabel,
        it.bitumenDate ? `黑油 ${it.bitumenDate}` : '',
        it.shoeWeldDate ? `樁咀 ${it.shoeWeldDate}` : '',
        it.remark ? `備註 ${it.remark}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const keywords = [it.serial, it.heat, it.pileNo, it.remark].filter(Boolean).join(' ');

    docs.push({
      id: `stock-${serial}`,
      kind: 'stock',
      title: cleanText(serial),
      subtitle,
      badge,
      keywords,
      scheduleSub: 'stock',
      serialNo: serial,
      pileId: pileNorm || undefined,
      summaryText,
    });
  }

  // 5. Saved Daily History + active non-empty currentDraft
  if (currentDraft && isDraftNonEmpty(currentDraft)) {
    const stats = computeReportStats(currentDraft);
    const dispDate = formatDisplayDate(currentDraft.date);
    const subtitle = cleanText(
      `總米數 ${stats.totalMeters.toFixed(1)}m · 工字 ${stats.drivenMeters.toFixed(1)}m · 預鑽 ${stats.preboreMeters.toFixed(1)}m · 管樁 ${stats.pipeMeters.toFixed(1)}m`
    );
    const summaryText = cleanText(
      [
        dispDate,
        isZh ? '今日草稿' : 'Current Draft',
        subtitle,
        currentDraft.remarks ? `備註 ${currentDraft.remarks}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const keywords = [
      currentDraft.date,
      dispDate,
      ...collectReportKeywords(currentDraft),
    ]
      .filter(Boolean)
      .join(' ');

    docs.push({
      id: `history-draft-${currentDraft.date}`,
      kind: 'history',
      title: cleanText(`${dispDate} · ${isZh ? '今日草稿' : 'Current Draft'}`),
      subtitle,
      badge: cleanText(isZh ? '草稿' : 'Draft'),
      keywords,
      historyDate: currentDraft.date,
      summaryText,
    });
  }

  const sortedHistory = [...(history || [])].sort((a, b) => b.date.localeCompare(a.date));
  for (const rec of sortedHistory) {
    if (!rec?.date) continue;
    const dispDate = formatDisplayDate(rec.date);
    const totalM = Number(rec.summary?.totalM ?? 0).toFixed(1);
    const drivenM = Number(rec.summary?.drivenM ?? 0).toFixed(1);
    const preboreM = Number(rec.summary?.preboreM ?? 0).toFixed(1);
    const pipeM = Number(rec.summary?.pipeM ?? 0).toFixed(1);
    const subtitle = cleanText(
      `總米數 ${totalM}m · 工字 ${drivenM}m · 預鑽 ${preboreM}m · 管樁 ${pipeM}m`
    );
    const summaryText = cleanText(
      [
        dispDate,
        subtitle,
        rec.state?.remarks ? `備註 ${rec.state.remarks}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const keywords = [
      rec.date,
      dispDate,
      rec.preview,
      rec.state?.remarks,
      ...collectReportKeywords(rec.state),
    ]
      .filter(Boolean)
      .join(' ');

    docs.push({
      id: `history-${rec.date}`,
      kind: 'history',
      title: cleanText(`${dispDate} · ${isZh ? '日報紀錄' : 'Daily Report'}`),
      subtitle,
      badge: cleanText(isZh ? '歷史日報' : 'History'),
      keywords,
      historyDate: rec.date,
      summaryText,
    });
  }

  // 6. Official PDFs from docsManifest
  if (docsManifest) {
    for (const d of docsManifest.layoutPlans || []) {
      const subtitle = cleanText(
        [d.zone, d.drawingNo, d.rev ? `Rev ${d.rev}` : '', d.date, d.skRange].filter(Boolean).join(' · ')
      );
      docs.push({
        id: `doc-layout-${d.id}`,
        kind: 'doc',
        title: cleanText(d.title || d.drawingNo || d.id),
        subtitle,
        badge: cleanText(d.rev ? `平面圖 Rev ${d.rev}` : '平面圖'),
        keywords: [d.id, d.zone, d.title, d.issueNo, d.rev, d.skRange, d.drawingNo, d.date, d.note]
          .filter(Boolean)
          .join(' '),
        docUrl: d.url,
        summaryText: cleanText([d.title, subtitle, d.note].filter(Boolean).join(' · ')),
      });
      for (const s of d.sheets || []) {
        const sSubtitle = cleanText(
          [d.zone, s.drawingNo, s.rev ? `Rev ${s.rev}` : '', s.sk, s.date].filter(Boolean).join(' · ')
        );
        docs.push({
          id: `doc-layout-${d.id}-s${s.sheetNo}`,
          kind: 'doc',
          title: cleanText(`${d.title} · Sheet ${s.sheetNo}`),
          subtitle: sSubtitle,
          badge: cleanText(`Sheet ${s.sheetNo}`),
          keywords: [d.id, d.zone, d.title, d.issueNo, s.drawingNo, s.rev, s.sk, s.date]
            .filter(Boolean)
            .join(' '),
          docUrl: s.url,
          summaryText: cleanText([`${d.title} Sheet ${s.sheetNo}`, sSubtitle].filter(Boolean).join(' · ')),
        });
      }
    }

    for (const d of docsManifest.pilingSchedules || []) {
      const subtitle = cleanText(
        [d.zone, d.issueNo, d.rev ? `Rev ${d.rev}` : '', d.date, d.skRange].filter(Boolean).join(' · ')
      );
      docs.push({
        id: `doc-piling-${d.id}`,
        kind: 'doc',
        title: cleanText(d.title || d.id),
        subtitle,
        badge: cleanText(d.rev ? `Piling Rev ${d.rev}` : 'Piling PDF'),
        keywords: [d.id, d.zone, d.title, d.issueNo, d.rev, d.skRange, d.date]
          .filter(Boolean)
          .join(' '),
        docUrl: d.url,
        summaryText: cleanText([d.title, subtitle].filter(Boolean).join(' · ')),
      });
      for (const s of d.sheets || []) {
        const sSubtitle = cleanText(
          [d.zone, s.drawingNo, s.rev ? `Rev ${s.rev}` : '', s.sk, s.date].filter(Boolean).join(' · ')
        );
        docs.push({
          id: `doc-piling-${d.id}-s${s.sheetNo}`,
          kind: 'doc',
          title: cleanText(`${d.title} · Sheet ${s.sheetNo}`),
          subtitle: sSubtitle,
          badge: cleanText(`Sheet ${s.sheetNo}`),
          keywords: [d.id, d.zone, d.title, d.issueNo, s.drawingNo, s.rev, s.sk, s.date]
            .filter(Boolean)
            .join(' '),
          docUrl: s.url,
          summaryText: cleanText([`${d.title} Sheet ${s.sheetNo}`, sSubtitle].filter(Boolean).join(' · ')),
        });
      }
    }

    for (const d of docsManifest.preboreSchedules || []) {
      const subtitle = cleanText(
        [d.zone, d.rev ? `Rev ${d.rev}` : '', d.date, d.note].filter(Boolean).join(' · ')
      );
      docs.push({
        id: `doc-prebore-${d.id}`,
        kind: 'doc',
        title: cleanText(d.title || d.id),
        subtitle,
        badge: cleanText(d.rev ? `Pre-bore Rev ${d.rev}` : 'Pre-bore PDF'),
        keywords: [d.id, d.zone, d.title, d.rev, d.date, d.note].filter(Boolean).join(' '),
        docUrl: d.url,
        summaryText: cleanText([d.title, subtitle].filter(Boolean).join(' · ')),
      });
    }
  }

  return docs;
}

export function searchGlobalIndex(
  docs: GlobalSearchDoc[],
  rawQuery: string,
  limit = 40
): GlobalSearchDoc[] {
  const safeLimit = Math.max(1, limit);
  const trimmed = rawQuery.trim();

  if (!trimmed) {
    const modules = docs.filter((d) => d.kind === 'module');
    const historyItems = docs.filter((d) => d.kind === 'history');
    const pdfDocs = docs.filter((d) => d.kind === 'doc');
    return [...modules, ...historyItems, ...pdfDocs].slice(0, safeLimit);
  }

  const qLower = trimmed.toLowerCase();
  const tokens = qLower.split(/\s+/).filter(Boolean);
  const matches: Array<{ doc: GlobalSearchDoc; rank: number; idx: number }> = [];

  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const titleLower = doc.title.toLowerCase();
    const subtitleLower = doc.subtitle.toLowerCase();
    const badgeLower = doc.badge.toLowerCase();
    const keywordsLower = doc.keywords.toLowerCase();
    const pileLower = (doc.pileId || '').toLowerCase();
    const serialLower = (doc.serialNo || '').toLowerCase();
    const historyLower = (doc.historyDate || '').toLowerCase();
    const haystack = `${titleLower} ${subtitleLower} ${badgeLower} ${keywordsLower} ${pileLower} ${serialLower} ${historyLower}`;

    if (!tokens.every((tok) => haystack.includes(tok))) continue;

    let rank = 5;
    if (titleLower === qLower) {
      rank = 0;
    } else if (titleLower.startsWith(qLower)) {
      rank = 1;
    } else if (
      (pileLower && pileLower === qLower) ||
      (serialLower && serialLower === qLower) ||
      (historyLower && historyLower === qLower) ||
      keywordsLower.split(/\s+/).includes(qLower)
    ) {
      rank = 2;
    } else if (doc.kind === 'module') {
      rank = 3;
    } else if (titleLower.includes(qLower)) {
      rank = 4;
    }

    matches.push({ doc, rank, idx: i });
  }

  matches.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
  return matches.slice(0, safeLimit).map((m) => m.doc);
}
