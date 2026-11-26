export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const baseUrl = (process.env.CMT_BASE_URL || '').replace(/\/+$/, '');
  const apiKey = process.env.CMT_API_KEY || '';
  const email = process.env.CMT_EMAIL || '';
  const password = process.env.CMT_PASSWORD || '';

  if (!baseUrl || !apiKey || !email || !password) {
    res.status(500).json({ ok: false, error: 'Missing CMT environment variables' });
    return;
  }

  try {
    const authRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
    if (!authRes.ok) {
      const errText = await authRes.text();
      res.status(502).json({ ok: false, error: `Auth failed (${authRes.status}): ${errText.slice(0, 200)}` });
      return;
    }
    const authJson = await authRes.json();
    const idToken = authJson.idToken;
    if (!idToken) {
      res.status(502).json({ ok: false, error: 'Missing idToken from Firebase auth' });
      return;
    }

    const pilesRes = await fetch(`${baseUrl}/api/piles`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!pilesRes.ok) {
      const errText = await pilesRes.text();
      res.status(502).json({ ok: false, error: `CMT API failed (${pilesRes.status}): ${errText.slice(0, 200)}` });
      return;
    }
    const raw = await pilesRes.json();
    const allPiles = Array.isArray(raw) ? raw : Array.isArray(raw?.piles) ? raw.piles : Array.isArray(raw?.data) ? raw.data : [];

    const s2 = allPiles.filter((r) => r && r.site === 'Site 2');
    const driven = s2.filter((r) => r.pileType === 'driven');
    const drivenFinalSet = driven.filter((r) => r.status === 'FinalSetComplete').length;
    const drivenTotal = driven.length;

    const pbDoneSet = new Set(driven.filter((r) => Boolean(r.preBoringEndDate)).map((r) => r.pileNo));
    const pbPendSet = new Set(driven.filter((r) => r.status === 'PendingPreBoring').map((r) => r.pileNo));
    const preboreCompleted = pbDoneSet.size;
    const preboreTotal = new Set([...pbDoneSet, ...pbPendSet]).size;

    const pipe = s2.filter((r) => r.pileType === 'pipe');
    const isPipeFinished = (r) => {
      if (r.status === 'GroutingComplete') return true;
      if (r.status === 'Boring') {
        const depth = Number(r.currentBoringDepth);
        const casing = Number(r.casingLength);
        if (!Number.isFinite(depth)) return false;
        return casing > 0 ? depth >= casing - 0.5 : depth >= 11.5;
      }
      return false;
    };
    const pipeWorked = pipe.filter(isPipeFinished).length;
    const pipeTotal = pipe.length;

    const pileZones = {};
    try {
      const zoningRes = await fetch(`${baseUrl}/api/zoning-plan`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (zoningRes.ok) {
        const zoningData = await zoningRes.json();
        const zonesList = Array.isArray(zoningData?.zones) ? zoningData.zones : [];
        const zoneNameById = new Map();
        for (const z of zonesList) {
          if (z && z.id && z.name && (!z.site || z.site === 'Site 2')) {
            zoneNameById.set(String(z.id), String(z.name).trim());
          }
        }
        const assignments = zoningData?.assignments && typeof zoningData.assignments === 'object' ? zoningData.assignments : {};
        for (const r of s2) {
          const rid = r.id != null ? String(r.id) : '';
          const rawPileNo = String(r.pileNo || '').trim().toUpperCase().replace(/^S2-/, '');
          if (!rawPileNo) continue;
          const assignedZoneId = assignments[rid] ?? assignments[String(r.pileNo || '')] ?? assignments[rawPileNo];
          if (!assignedZoneId) continue;
          const zoneName = zoneNameById.get(String(assignedZoneId));
          if (zoneName && zoneName !== '未分區') {
            pileZones[rawPileNo] = zoneName;
          }
        }
      }
    } catch {
      // Optional live zoning overlay; fall back to bundled static map on client
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      syncedAt: new Date().toISOString(),
      baselines: {
        drivenFinalSet,
        drivenTotal,
        preboreCompleted,
        preboreTotal,
        pipeWorked,
        pipeTotal,
      },
      pileZones,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected sync error',
    });
  }
}
