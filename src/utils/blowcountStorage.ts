import {
  DEFAULT_BC_MACHINES,
  type BcMaterialInfo,
  type BcPileReference,
  type DepthRow,
  type PileRecord,
  type SectionEntry,
} from '../types/blowcount';

const KEYS = {
  PILES: 's2bc_piles_v1',
  DIRTY: 's2bc_dirty_piles_v1',
  ACTIVE_PILE: 's2bc_active_pile_v1',
  MACHINES: 's2bc_machines_v1',
  THEME: 's2bc_theme_v1',
  HIDE_TIME: 's2bc_hide_time_v1',
  BEEP: 's2bc_beep_v1',
  DEVICE_LABEL: 's2bc_device_label_v1',
  AUDIO_SENS: 's2bc_audio_sens_v1',
  AUDIO_CD: 's2bc_audio_cd_v1',
};

export function createEmptySections(): SectionEntry[] {
  return Array.from({ length: 6 }, (_, i) => ({
    idx: i + 1,
    serialNo: '',
    length: '',
    drivenDepth: '',
  }));
}

export function inferBlockFromPileNo(pileNo: string): 'Block A' | 'Block B' | 'Podium' | '' {
  const clean = pileNo.trim().toUpperCase().replace(/^S2-/, '');
  if (clean.startsWith('AP')) return 'Block A';
  if (clean.startsWith('BP')) return 'Block B';
  if (clean.startsWith('PC') || clean.startsWith('PRE')) return 'Podium';
  return '';
}

export function normalizePileSizeLabel(rawSize?: string, block?: string): string {
  const s = String(rawSize || '').trim();
  if (s.includes('180')) return '305x305x180kg/m';
  if (s.includes('223')) return '305x305x223kg/m';
  if (s) return s;
  const b = (block || '').toLowerCase();
  if (b.includes('block b') || b === 'b') return '305x305x180kg/m';
  return '305x305x223kg/m';
}

export function createEmptyRow(depth: string, defaultPlant = 'PR06 / HH-05A', defaultDrop = '0.5m'): DepthRow {
  return {
    depth,
    blows: 0,
    plant: defaultPlant,
    drop: defaultDrop,
    date: '',
    time: '',
    mode: 'hammer',
  };
}

function fmtGlStr(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const raw = v.toFixed(3);
  return raw.replace(/0$/, '');
}

function fmtColStr(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function createBlankPileRecord(
  pileNo: string,
  ref?: BcPileReference | null,
  materialMap?: Record<string, BcMaterialInfo>
): PileRecord {
  const cleanPile = pileNo.trim().toUpperCase().replace(/^S2-/, '');
  const block = ref?.block || inferBlockFromPileNo(cleanPile);
  const pileSize = normalizePileSizeLabel(ref?.pileSize, block);
  const gl = fmtGlStr(ref?.groundLevel);
  const col = fmtColStr(ref?.cutOffLevel);

  const sections = createEmptySections();
  if (ref?.sections?.length) {
    for (const seg of ref.sections) {
      if (seg.idx >= 1 && seg.idx <= 6) {
        const ser = (seg.serial || '').trim().toUpperCase();
        const matLen = ser ? materialMap?.[ser]?.lenM : null;
        const resolvedLen = matLen != null && Number.isFinite(matLen) ? matLen : seg.lenM;
        sections[seg.idx - 1] = {
          idx: seg.idx,
          serialNo: ser,
          length: resolvedLen != null && Number.isFinite(resolvedLen) ? String(resolvedLen) : '',
          drivenDepth: '',
          fromRef: true,
          refSerialNo: ser,
          refLength: resolvedLen ?? null,
          cmtSerialNo: ser,
          cmtLength: resolvedLen ?? null,
        };
      }
    }
  }

  return {
    pileNo: cleanPile,
    block,
    pileSize,
    projectNo: '20240200',
    bdRef: 'N/A',
    groundLevel: gl,
    cutOffLevel: col,
    commencementDate: ref?.commencementDate || '',
    completionDate: '',
    sections,
    rows: {},
    setMemo: {
      stage: '',
      date: '',
      time: '',
      hammerWeight: '16T',
      dropHeight: '',
      cpCq: '',
      set10Blows: '',
      grossLength: '',
      embeddedLength: '',
      remarks: '',
    },
    updatedAt: Date.now(),
    deviceLabel: loadDeviceLabel(),
  };
}

export function enrichRecordWithDailyRef(
  rec: PileRecord,
  ref?: BcPileReference | null,
  materialMap?: Record<string, BcMaterialInfo>
): PileRecord {
  const cleanPile = rec.pileNo.trim().toUpperCase().replace(/^S2-/, '');
  const baseSections = Array.isArray(rec.sections) && rec.sections.length >= 6
    ? rec.sections.map((s) => ({ ...s }))
    : createEmptySections().map((empty, idx) => ({ ...empty, ...(rec.sections?.[idx] || {}) }));

  const next: PileRecord = {
    ...rec,
    pileNo: cleanPile,
    sections: baseSections,
    rows: rec.rows ? { ...rec.rows } : {},
    setMemo: rec.setMemo
      ? { ...rec.setMemo }
      : {
          stage: '',
          date: '',
          time: '',
          hammerWeight: '16T',
          dropHeight: '',
          cpCq: '',
          set10Blows: '',
          grossLength: '',
          embeddedLength: '',
          remarks: '',
        },
  };

  if (!next.block) next.block = ref?.block || inferBlockFromPileNo(cleanPile);
  if (!next.pileSize || next.pileSize.includes('UBP')) {
    next.pileSize = normalizePileSizeLabel(ref?.pileSize || next.pileSize, next.block);
  }
  if (ref?.glSource === 'Daily' && ref.groundLevel != null) {
    next.groundLevel = fmtGlStr(ref.groundLevel);
  } else if (!next.groundLevel && ref?.groundLevel != null) {
    next.groundLevel = fmtGlStr(ref.groundLevel);
  }
  if (!next.cutOffLevel && ref?.cutOffLevel != null) {
    next.cutOffLevel = fmtColStr(ref.cutOffLevel);
  }
  if (!next.commencementDate && ref?.commencementDate) {
    next.commencementDate = ref.commencementDate;
  }

  // Clear stale ref flags before applying fresh Daily + Summary refs
  for (const s of next.sections) {
    s.refSerialNo = undefined;
    s.refLength = null;
  }

  if (ref?.sections?.length) {
    for (const seg of ref.sections) {
      if (seg.idx >= 1 && seg.idx <= 6) {
        const cur = next.sections[seg.idx - 1];
        const ser = (seg.serial || '').trim().toUpperCase();
        const matLen = ser ? materialMap?.[ser]?.lenM : null;
        const resolvedLen = matLen != null && Number.isFinite(matLen) ? matLen : seg.lenM;
        if (!cur.serialNo && !cur.length && ser) {
          cur.serialNo = ser;
          cur.length = resolvedLen != null && Number.isFinite(resolvedLen) ? String(resolvedLen) : '';
          cur.fromRef = true;
        } else if (cur.serialNo && !cur.length && resolvedLen != null && cur.serialNo.toUpperCase() === ser) {
          cur.length = String(resolvedLen);
        }
        cur.refSerialNo = ser;
        cur.refLength = resolvedLen ?? null;
        cur.cmtSerialNo = ser;
        cur.cmtLength = resolvedLen ?? null;
      }
    }
  }

  // Auto-fill missing length from materialMap for any manually typed serial
  if (materialMap) {
    for (const cur of next.sections) {
      const ser = (cur.serialNo || '').trim().toUpperCase();
      if (ser && !cur.length) {
        const mat = materialMap[ser];
        if (mat && mat.lenM != null && Number.isFinite(mat.lenM)) {
          cur.length = String(mat.lenM);
        }
      }
    }
  }

  return next;
}

export function loadLocalPiles(): Record<string, PileRecord> {
  try {
    const raw = localStorage.getItem(KEYS.PILES);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalPile(record: PileRecord): void {
  const all = loadLocalPiles();
  all[record.pileNo] = record;
  localStorage.setItem(KEYS.PILES, JSON.stringify(all));
}

export function deleteLocalPile(pileNo: string): void {
  const all = loadLocalPiles();
  delete all[pileNo];
  localStorage.setItem(KEYS.PILES, JSON.stringify(all));
  removeDirtyPile(pileNo);
}

export function loadDirtyPiles(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.DIRTY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function markPileDirty(pileNo: string): void {
  const set = new Set(loadDirtyPiles());
  set.add(pileNo);
  localStorage.setItem(KEYS.DIRTY, JSON.stringify(Array.from(set)));
}

export function removeDirtyPile(pileNo: string): void {
  const next = loadDirtyPiles().filter((p) => p !== pileNo);
  localStorage.setItem(KEYS.DIRTY, JSON.stringify(next));
}

export function loadActivePileNo(): string {
  try {
    return localStorage.getItem(KEYS.ACTIVE_PILE) || '';
  } catch {
    return '';
  }
}

export function saveActivePileNo(pileNo: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_PILE, pileNo);
  } catch {
    // ignore
  }
}

export function loadMachines(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.MACHINES);
    if (!raw) return DEFAULT_BC_MACHINES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_BC_MACHINES;
  } catch {
    return DEFAULT_BC_MACHINES;
  }
}

export function saveMachines(machines: string[]): void {
  try {
    localStorage.setItem(KEYS.MACHINES, JSON.stringify(machines));
  } catch {
    // ignore
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(KEYS.THEME) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // ignore
  }
}

export function loadHideTime(): boolean {
  try {
    return localStorage.getItem(KEYS.HIDE_TIME) === '1';
  } catch {
    return false;
  }
}

export function saveHideTime(hide: boolean): void {
  try {
    localStorage.setItem(KEYS.HIDE_TIME, hide ? '1' : '0');
  } catch {
    // ignore
  }
}

export function loadBeep(): boolean {
  try {
    return localStorage.getItem(KEYS.BEEP) !== '0';
  } catch {
    return true;
  }
}

export function saveBeep(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.BEEP, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function loadDeviceLabel(): string {
  try {
    return localStorage.getItem(KEYS.DEVICE_LABEL) || '';
  } catch {
    return '';
  }
}

export function saveDeviceLabel(label: string): void {
  try {
    localStorage.setItem(KEYS.DEVICE_LABEL, label);
  } catch {
    // ignore
  }
}

export function loadAudioSensitivity(): number {
  try {
    const n = Number(localStorage.getItem(KEYS.AUDIO_SENS));
    if (!Number.isFinite(n) || n < 1000) return 1000;
    return Math.min(10000, Math.round(n));
  } catch {
    return 1000;
  }
}

export function saveAudioSensitivity(val: number): void {
  const clamped = Math.max(1000, Math.min(10000, Math.round(val)));
  try {
    localStorage.setItem(KEYS.AUDIO_SENS, String(clamped));
  } catch {
    // ignore
  }
}

export function loadAudioCooldown(): number {
  try {
    const n = Number(localStorage.getItem(KEYS.AUDIO_CD));
    if (!Number.isFinite(n) || n < 150) return 400;
    return Math.min(2000, Math.round(n));
  } catch {
    return 400;
  }
}

export function saveAudioCooldown(val: number): void {
  const clamped = Math.max(150, Math.min(2000, Math.round(val)));
  try {
    localStorage.setItem(KEYS.AUDIO_CD, String(clamped));
  } catch {
    // ignore
  }
}

export function getEffectiveDepthText(row: DepthRow | undefined, slotKey: string): string {
  const raw = (row?.depth ?? '').trim();
  return raw || slotKey;
}

export function getEffectiveDepthNum(row: DepthRow | undefined, slotKey: string): number {
  const n = parseFloat(getEffectiveDepthText(row, slotKey));
  return Number.isFinite(n) ? n : parseFloat(slotKey) || 0;
}

export function getRowStats(record: PileRecord): {
  maxDepth: number;
  totalBlows: number;
  earliestDate: string;
  latestDate: string;
} {
  let maxDepth = 0;
  let totalBlows = 0;
  let earliestDate = record.commencementDate || '';
  let latestDate = record.completionDate || '';

  for (const [slotKey, r] of Object.entries(record.rows || {})) {
    if (!r) continue;
    const active = r.blows > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
    if (!active) continue;
    const num = getEffectiveDepthNum(r, slotKey);
    if (num > maxDepth) maxDepth = num;
    totalBlows += r.blows || 0;
    if (r.date) {
      if (!earliestDate || r.date < earliestDate) earliestDate = r.date;
      if (!latestDate || r.date > latestDate) latestDate = r.date;
    }
  }
  return { maxDepth, totalBlows, earliestDate, latestDate };
}

export function getNowDateAndTime(): { date: string; time: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}
