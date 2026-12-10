import { readDriveJson, writeDriveJson } from './_gdrive.js';

const SUGGESTIONS_KEY = 'p4030-site2-bc-suggestions.json';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    if (req.method === 'GET') {
      const data = await readDriveJson(SUGGESTIONS_KEY);
      res.status(200).json({ ok: true, storage: 'gdrive', data: data ?? null });
      return;
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const expectedKey = (process.env.SUMMARY_SYNC_KEY || '').trim();
      if (expectedKey) {
        const providedKey = String(req.headers['x-p4030-sync-key'] || '').trim();
        if (providedKey !== expectedKey) {
          res.status(401).json({ ok: false, error: 'Unauthorized sync key' });
          return;
        }
      }

      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || !Array.isArray(body.suggestions)) {
        res.status(400).json({ ok: false, error: 'Invalid payload: suggestions array required' });
        return;
      }

      const payload = {
        generatedAtHkt: typeof body.generatedAtHkt === 'string' ? body.generatedAtHkt : '',
        sourcePulledAt: typeof body.sourcePulledAt === 'string' ? body.sourcePulledAt : '',
        suggestions: body.suggestions,
        savedAt: new Date().toISOString(),
      };

      await writeDriveJson(SUGGESTIONS_KEY, payload);

      res.status(200).json({ ok: true, storage: 'gdrive', data: payload });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Blowcount suggestions sync failure' });
  }
}
