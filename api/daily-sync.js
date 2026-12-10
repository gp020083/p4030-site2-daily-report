import { readDriveJson, writeDriveJson } from './_gdrive.js';

const STATE_KEY = 'p4030-site2-daily-state.json';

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

      if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > body.updatedAt) {
        res.status(200).json({ ok: true, storage: 'gdrive', conflict: true, data: existing });
        return;
      }

      const payload = {
        draft: body.draft,
        history: Array.isArray(body.history) ? body.history : [],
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
