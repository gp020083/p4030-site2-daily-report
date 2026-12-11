import { readDriveJson, writeDriveJson } from './_gdrive.js';

const STATE_KEY = 'p4030-site2-daily-state.json';
const MACHINE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,15}$/;
const MACHINE_SECTIONS = ['driven', 'prebore', 'pipe', 'predrill'];

function normalizeCustomMachines(raw) {
  const result = {
    driven: [],
    prebore: [],
    pipe: [],
    predrill: [],
  };
  if (!raw || typeof raw !== 'object') return result;
  for (const sec of MACHINE_SECTIONS) {
    const list = Array.isArray(raw[sec]) ? raw[sec] : [];
    const seen = new Set();
    for (const item of list) {
      const code = String(item || '').trim().toUpperCase();
      if (!code || !MACHINE_CODE_RE.test(code) || seen.has(code)) continue;
      seen.add(code);
      result[sec].push(code);
    }
  }
  return result;
}

function hasDraftRows(draft) {
  if (!draft || typeof draft !== 'object') return false;
  return Boolean(
    (Array.isArray(draft.drivenRows) && draft.drivenRows.length > 0) ||
      (Array.isArray(draft.preboreRows) && draft.preboreRows.length > 0) ||
      (Array.isArray(draft.pipeRows) && draft.pipeRows.length > 0) ||
      (Array.isArray(draft.predrillRows) && draft.predrillRows.length > 0) ||
      (Array.isArray(draft.machineNotes) && draft.machineNotes.length > 0) ||
      String(draft.remarks || '').trim() ||
      String(draft.pipeBackfillPiles || '').trim()
  );
}

function hasReportContent(draft, history) {
  return (Array.isArray(history) && history.length > 0) || hasDraftRows(draft);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    if (req.method === 'GET') {
      const data = await readDriveJson(STATE_KEY);
      res.status(200).json({ ok: true, storage: 'gdrive', data: data ?? null });
      return;
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || !body.draft || typeof body.updatedAt !== 'number') {
        res.status(400).json({ ok: false, error: 'Invalid payload: draft and numeric updatedAt required' });
        return;
      }

      const force = Boolean(body.force);
      let existing = null;
      try {
        existing = await readDriveJson(STATE_KEY);
      } catch {
        existing = null;
      }

      if (!body.allowEmptyOverwrite && existing) {
        const existingHasContent = hasReportContent(existing.draft, existing.history);
        const incomingHasContent = hasReportContent(body.draft, body.history);
        const existingHasHistory = Array.isArray(existing.history) && existing.history.length > 0;
        const incomingHasHistory = Array.isArray(body.history) && body.history.length > 0;
        if ((existingHasContent && !incomingHasContent) || (existingHasHistory && !incomingHasHistory)) {
          res.status(200).json({
            ok: true,
            storage: 'gdrive',
            conflict: true,
            protectedEmptyOverwrite: true,
            data: existing,
          });
          return;
        }
      }

      if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > body.updatedAt) {
        res.status(200).json({ ok: true, storage: 'gdrive', conflict: true, data: existing });
        return;
      }

      const payload = {
        draft: body.draft,
        history: Array.isArray(body.history) ? body.history : [],
        customMachines:
          body.customMachines !== undefined
            ? normalizeCustomMachines(body.customMachines)
            : normalizeCustomMachines(existing?.customMachines),
        updatedAt: body.updatedAt,
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : 'unknown',
        savedAt: new Date().toISOString(),
      };

      await writeDriveJson(STATE_KEY, payload);

      res.status(200).json({ ok: true, storage: 'gdrive', conflict: false, data: payload });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Cloud sync failure' });
  }
}
