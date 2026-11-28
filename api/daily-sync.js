import { get, put } from '@vercel/blob';

const BLOB_PATH = 'p4030-site2-daily-state.json';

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
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || !body.draft || typeof body.updatedAt !== 'number') {
        res.status(400).json({ ok: false, error: 'Invalid payload: draft and numeric updatedAt required' });
        return;
      }

      const force = Boolean(body.force);
      let existing = null;
      try {
        const cur = await get(BLOB_PATH, { access: 'private', useCache: false });
        if (cur && cur.statusCode === 200 && cur.stream) {
          existing = await readStreamJson(cur.stream);
        }
      } catch {
        existing = null;
      }

      if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > body.updatedAt) {
        res.status(200).json({ ok: true, conflict: true, data: existing });
        return;
      }

      const payload = {
        draft: body.draft,
        history: Array.isArray(body.history) ? body.history : [],
        updatedAt: body.updatedAt,
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : 'unknown',
        savedAt: new Date().toISOString(),
      };

      await put(BLOB_PATH, JSON.stringify(payload), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        addRandomSuffix: false,
      });

      res.status(200).json({ ok: true, conflict: false, data: payload });
      return;
    }

    res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Cloud sync failure' });
  }
}
