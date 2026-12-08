import { get, put } from '@vercel/blob';

const BLOB_PATH = 'p4030-site2-summary-baseline.json';

async function readStreamJson(stream) {
  const text = await new Response(stream).text();
  if (!text) return null;
  return JSON.parse(text);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    res.status(500).json({ ok: false, error: 'Missing BLOB_READ_WRITE_TOKEN' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const result = await get(BLOB_PATH, { access: 'private', useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) {
        res.status(200).json({ ok: true, data: null });
        return;
      }
      const data = await readStreamJson(result.stream);
      res.status(200).json({ ok: true, data });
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

      await put(BLOB_PATH, JSON.stringify(payload), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        addRandomSuffix: false,
      });

      res.status(200).json({ ok: true, data: payload });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Summary baseline sync failure' });
  }
}
