import { DEFAULT_BASELINES } from '../data/site2Piles';
import type { DailyReportState, MachineIdleNote, PileEntryRow, PileStatus, PlantCountEntry } from '../types';
import { normalizePileId } from './pileValidator';

function uid(prefix: string, idx: number): string {
  return `${prefix}-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
}

export function getTodayHkIso(): string {
  const now = new Date();
  const hk = new Date(now.getTime() + 8 * 3600 * 1000);
  return hk.toISOString().slice(0, 10);
}

export const SAMPLE_23_11_TEXT = `23/11/2026
Site 2

Driven H 總生產34.5m, 收鎚0支
EX05：
AP38 0-11.5m
AP41 0-11.5m
AP155 0-11.5m

Prebore 總生產0m

Pipe Pile 總生產 48.8m

SC16

P15
PPA2027 11.7-13.7m
PPA2025 0-11.7m
PPA2023 0-11.7m
PPA2019 0-11.7m
PPA2017 0-11.7m

Remark: SC16 上午維修保養下午執場待入場後做prebore ; SC10 機組全日起prebore通加執通場以便之後prebore`;

export function parseLegacyReport(rawText: string, currentBaselines = DEFAULT_BASELINES): DailyReportState {
  const lines = rawText.replace(/\r/g, '').split('\n');
  let date = getTodayHkIso();
  let section: 'none' | 'driven' | 'prebore' | 'pipe' | 'predrill' | 'plants' | 'remark' = 'none';
  let currentMachine = '';

  const drivenRows: PileEntryRow[] = [];
  const preboreRows: PileEntryRow[] = [];
  const pipeRows: PileEntryRow[] = [];
  const predrillRows: PileEntryRow[] = [];
  const plantCounts: PlantCountEntry[] = [];
  const remarkLines: string[] = [];
  const machineSeenWithRows = new Set<string>();
  const standaloneMachines: Array<{ section: 'driven' | 'prebore' | 'pipe'; machine: string }> = [];

  let rowIdx = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match date e.g. 23/11/2026
    const dm = /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(line);
    if (dm && section === 'none') {
      const dd = dm[1].padStart(2, '0');
      const mm = dm[2].padStart(2, '0');
      const yyyy = dm[3];
      date = `${yyyy}-${mm}-${dd}`;
      continue;
    }

    if (/^Site\s*2\b/i.test(line) || /^\*?P4030\b/i.test(line)) {
      continue;
    }

    if (/^remark\s*[:：]/i.test(line) || /備註及機械動態/.test(line)) {
      section = 'remark';
      const after = line.replace(/^remark\s*[:：]\s*/i, '').replace(/^\*?\d*\.?\s*備註及機械動態\*?\s*/i, '').trim();
      if (after) remarkLines.push(after);
      continue;
    }

    if (section === 'remark') {
      remarkLines.push(line.replace(/^[•\-*]\s*/, ''));
      continue;
    }

    if (/今日機械數量/.test(line)) {
      section = 'plants';
      continue;
    }

    if (section === 'plants') {
      const cleanedPlant = line.replace(/^[•\-*]\s*/, '').trim();
      if (/^今日總機數/.test(cleanedPlant)) continue;
      const pm = /^(.+?)\s*[:：]\s*(\d+)\s*台(?:\s*[—\-–]+\s*(.+))?$/.exec(cleanedPlant);
      if (pm) {
        const category = pm[1].trim();
        const count = Number.parseInt(pm[2], 10) || 0;
        const codes = pm[3]
          ? pm[3]
              .split(/[、,，/]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        if (category && (count > 0 || codes.length > 0)) {
          plantCounts.push({ category, count: Math.max(count, codes.length), codes });
        }
        continue;
      }
    }

    if (/driven\s*h/i.test(line)) {
      section = 'driven';
      currentMachine = 'EX05';
      continue;
    }
    if (/pre[\s-]*bor/i.test(line) && !/pre[\s-]*drill/i.test(line)) {
      section = 'prebore';
      currentMachine = 'SC10';
      continue;
    }
    if (/pipe\s*pile/i.test(line)) {
      section = 'pipe';
      currentMachine = 'P15';
      continue;
    }
    if (/pre[\s-]*drill/i.test(line)) {
      section = 'predrill';
      currentMachine = 'D987';
      continue;
    }

    if (/^(?:今日生產|今日無生產|今日進尺|今日無進尺)/.test(line.replace(/^[•\-*]\s*/, ''))) {
      continue;
    }

    const cleaned = line.replace(/^[•\-*]\s*/, '').trim();

    // Standalone machine line (e.g. EX05： or SC16 or P15)
    const machOnly = /^(EX\d+|SC\d+|P\d+|PR\d+|D\d+)\s*[:：]?$/i.exec(cleaned);
    if (machOnly) {
      currentMachine = machOnly[1].toUpperCase();
      if (section === 'driven' || section === 'prebore' || section === 'pipe') {
        standaloneMachines.push({ section, machine: currentMachine });
      }
      continue;
    }

    // Machine prefix inline: EX05：AP38 0-11.5m、AP41 0-11.5m
    let content = cleaned;
    const inlineMach = /^(EX\d+|SC\d+|P\d+|PR\d+|D\d+)\s*[:：]\s*(.+)$/i.exec(cleaned);
    if (inlineMach) {
      currentMachine = inlineMach[1].toUpperCase();
      content = inlineMach[2].trim();
    }

    // Parse pile ranges separated by 、 or , (ignoring optional inline Zone badge)
    const entryRegex = /([A-Za-z0-9-]+)(?:\s*[\[(]\s*Zone\s+[A-Za-z0-9 &]+\s*[\])])?\s+(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)\s*m?(?:\s*\[(pre[\s-]*final[\s-]*set|final[\s-]*set|收鎚|完成|完孔|已回填)\])?/gi;
    let match: RegExpExecArray | null;
    let matchedAny = false;
    while ((match = entryRegex.exec(content)) !== null) {
      matchedAny = true;
      rowIdx += 1;
      const pileNo = normalizePileId(match[1]).replace(/^S2-(?=PP)/, '');
      const fromDepth = match[2];
      const toDepth = match[3];
      const tag = match[4];

      let status: PileStatus = 'progress';
      if (tag && /^pre[\s-]*final[\s-]*set$/i.test(tag)) status = 'pre_final_set';
      else if (tag && (/^final[\s-]*set$/i.test(tag) || tag === '收鎚')) status = 'final_set';
      else if (tag === '完孔' || tag === '完成') status = 'completed';
      else if (tag === '已回填') status = section === 'pipe' ? 'progress' : 'backfilled';
      else if (section === 'pipe' && Number.parseFloat(toDepth) >= 13.7) {
        status = 'completed';
      }

      const targetMach = currentMachine || (section === 'driven' ? 'EX05' : section === 'prebore' ? 'SC10' : 'P15');
      const row: PileEntryRow = {
        id: uid('imp', rowIdx),
        machine: targetMach,
        pileNo,
        fromDepth,
        toDepth,
        status,
      };
      machineSeenWithRows.add(`${section}:${targetMach}`);

      if (section === 'driven') drivenRows.push(row);
      else if (section === 'prebore') preboreRows.push(row);
      else if (section === 'pipe') pipeRows.push(row);
      else if (section === 'predrill') predrillRows.push(row);
    }

    if (!matchedAny && /remark/i.test(cleaned)) {
      section = 'remark';
      remarkLines.push(cleaned);
    }
  }

  // Any machine line with zero rows becomes an idle note
  const machineNotes: MachineIdleNote[] = [];
  const addedNotes = new Set<string>();
  const remarkJoined = remarkLines.join(' ; ');

  for (const item of standaloneMachines) {
    const key = `${item.section}:${item.machine}`;
    if (!machineSeenWithRows.has(key) && !addedNotes.has(key)) {
      addedNotes.add(key);
      let inferredNote = '待命／執場';
      if (new RegExp(`${item.machine}[^;；\\n]*維修`, 'i').test(remarkJoined)) {
        inferredNote = '全日維修保養及執場';
      }
      machineNotes.push({
        id: uid('idle', machineNotes.length + 1),
        section: item.section,
        machine: item.machine,
        note: inferredNote,
      });
    }
  }

  // If prebore has 0 rows and remark mentions SC10 prebore通/執場, create clean idle note
  if (preboreRows.length === 0 && /SC10[^;；\n]*(?:prebore|執|起)/i.test(remarkJoined) && !addedNotes.has('prebore:SC10')) {
    machineNotes.push({
      id: uid('idle', machineNotes.length + 1),
      section: 'prebore',
      machine: 'SC10',
      note: '起 Pre-bore 通及執場',
    });
  }

  return {
    date,
    site: 'Site 2',
    formatMode: 'optimized',
    baselines: { ...currentBaselines },
    drivenRows,
    preboreRows,
    pipeRows,
    pipeBackfillPiles: '',
    machineNotes,
    plantCounts,
    remarks: remarkLines
      .flatMap((l) => l.split(/[;；]+/))
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n'),
    includePredrill: predrillRows.length > 0,
    predrillRows,
  };
}
