import { readDriveJson, writeDriveJson } from './_gdrive.js';

const BASELINE_KEY = 'p4030-site2-summary-baseline.json';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    if (req.method === 'GET') {
      const data = await readDriveJson(BASELINE_KEY);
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
      if (!body || !body.baselines || typeof body.baselines !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid payload: baselines object required' });
        return;
      }

      const payload = {
        sourceSummary: typeof body.sourceSummary === 'string' ? body.sourceSummary : '',
        pushedAtHkt: typeof body.pushedAtHkt === 'string' ? body.pushedAtHkt : '',
        baselines: body.baselines,
        pileZones: body.pileZones && typeof body.pileZones === 'object' ? body.pileZones : {},
        savedAt: new Date().toISOString(),
      };

      await writeDriveJson(BASELINE_KEY, payload);

      res.status(200).json({ ok: true, storage: 'gdrive', data: payload });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Summary baseline sync failure' });
  }
}
