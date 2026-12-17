// P4030 Site 2 每日地盤報告 — Google Apps Script 全託管版 Code.gs
// 1. 網頁介面直接從 Google Drive 讀取單檔建置 HTML（更新時只需覆蓋 Drive 檔，無須重部署）
// 2. 所有 /api/* 請求透過 google.script.run 在 Google 伺服器端安全執行，直接讀寫 P4030_WebApp_DB
// 3. 如要啟用即時 CMT API 同步，請於「專案設定 -> 指令碼屬性」填入 CMT_BASE_URL、CMT_API_KEY、CMT_EMAIL、CMT_PASSWORD

const DB_FOLDER_ID = '1i-PzezBXEJwjjz0yy541kGQl27HwsIvR';
const HTML_FILE_ID = '1Li-xJvcF4j0z_KOd_HrI4D02K-AHySPP';
const PILE_MAP_FILE_ID = '1uCNUeso9Zp-2MjunYFcCYo-xNPNQDgcX';

const STATE_KEY = 'p4030-site2-daily-state.json';
const SUGGESTIONS_KEY = 'p4030-site2-bc-suggestions.json';
const BASELINE_KEY = 'p4030-site2-summary-baseline.json';
const DEFAULT_BRIDGE_SECRET = 'p4030-gdrive-db-2026';

function getScriptProp(key, fallbackVal) {
  try {
    const v = PropertiesService.getScriptProperties().getProperty(key);
    return v ? String(v).trim() : fallbackVal;
  } catch (e) {
    return fallbackVal;
  }
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSubPathFile(relativeKey, createIfMissing) {
  const parts = String(relativeKey).split('/').filter(Boolean);
  let folder = DriveApp.getFolderById(DB_FOLDER_ID);
  for (let i = 0; i < parts.length - 1; i++) {
    const subIter = folder.getFoldersByName(parts[i]);
    if (subIter.hasNext()) {
      folder = subIter.next();
    } else if (createIfMissing) {
      folder = folder.createFolder(parts[i]);
    } else {
      return null;
    }
  }
  const fileName = parts[parts.length - 1];
  const files = folder.getFilesByName(fileName);
  if (files.hasNext()) return files.next();
  if (!createIfMissing) return null;
  return folder.createFile(fileName, 'null', MimeType.PLAIN_TEXT);
}

function readDriveJson(key) {
  const file = getOrCreateSubPathFile(key, false);
  if (!file) return null;
  const raw = file.getBlob().getDataAsString('UTF-8');
  if (!raw || raw.trim() === '' || raw.trim() === 'null') return null;
  return JSON.parse(raw);
}

function writeDriveJson(key, data) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const file = getOrCreateSubPathFile(key, true);
    file.setContent(JSON.stringify(data));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function getPileMapHtml() {
  return DriveApp.getFileById(PILE_MAP_FILE_ID).getBlob().getDataAsString('UTF-8');
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action) {
    const secret = getScriptProp('GDRIVE_BRIDGE_SECRET', DEFAULT_BRIDGE_SECRET);
    if (params.secret !== secret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }
    if (params.action === 'read' && params.key) {
      return jsonResponse({ ok: true, data: readDriveJson(params.key) });
    }
    if (params.action === 'api' && params.route) {
      const res = apiRequest(params.route, 'GET', null);
      return jsonResponse(res.body);
    }
    return jsonResponse({ ok: false, error: 'Unsupported action' });
  }

  const htmlText = DriveApp.getFileById(HTML_FILE_ID).getBlob().getDataAsString('UTF-8');
  return HtmlService.createHtmlOutput(htmlText)
    .setTitle('P4030 Site 2 每日地盤報告')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const body = JSON.parse(raw);
    const secret = getScriptProp('GDRIVE_BRIDGE_SECRET', DEFAULT_BRIDGE_SECRET);
    if (body.secret !== secret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }
    if (body.action === 'write' && body.key) {
      writeDriveJson(body.key, body.data);
      return jsonResponse({ ok: true, savedAt: new Date().toISOString() });
    }
    if (body.action === 'api' && body.route) {
      const res = apiRequest(body.route, body.method || 'POST', JSON.stringify(body.payload || {}));
      return jsonResponse(res.body);
    }
    return jsonResponse({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function hasDraftRows(draft) {
  if (!draft || typeof draft !== 'object') return false;
  var hasPlantCounts =
    Array.isArray(draft.plantCounts) &&
    draft.plantCounts.some(function (p) {
      return p && ((Number(p.count) || 0) > 0 || (Array.isArray(p.codes) && p.codes.length > 0));
    });
  return Boolean(
    (Array.isArray(draft.drivenRows) && draft.drivenRows.length > 0) ||
      (Array.isArray(draft.preboreRows) && draft.preboreRows.length > 0) ||
      (Array.isArray(draft.pipeRows) && draft.pipeRows.length > 0) ||
      (Array.isArray(draft.predrillRows) && draft.predrillRows.length > 0) ||
      (Array.isArray(draft.machineNotes) && draft.machineNotes.length > 0) ||
      hasPlantCounts ||
      String(draft.remarks || '').trim() ||
      String(draft.pipeBackfillPiles || '').trim()
  );
}

function hasReportContent(draft, history) {
  return (Array.isArray(history) && history.length > 0) || hasDraftRows(draft);
}

function normalizeCustomMachines(raw) {
  const result = { driven: [], prebore: [], pipe: [], predrill: [] };
  if (!raw || typeof raw !== 'object') return result;
  const sections = ['driven', 'prebore', 'pipe', 'predrill'];
  const re = /^[A-Z0-9][A-Z0-9-]{1,15}$/;
  sections.forEach(function (sec) {
    const list = Array.isArray(raw[sec]) ? raw[sec] : [];
    const seen = {};
    list.forEach(function (item) {
      const code = String(item || '').trim().toUpperCase();
      if (!code || !re.test(code) || seen[code]) return;
      seen[code] = true;
      result[sec].push(code);
    });
  });
  return result;
}

function handleDailySync(method, body) {
  if (method === 'GET') {
    return { status: 200, body: { ok: true, storage: 'gdrive', data: readDriveJson(STATE_KEY) } };
  }
  if (method === 'PUT' || method === 'POST') {
    if (!body || !body.draft || typeof body.updatedAt !== 'number') {
      return { status: 400, body: { ok: false, error: 'Invalid payload: draft and numeric updatedAt required' } };
    }
    const force = Boolean(body.force);
    let existing = null;
    try { existing = readDriveJson(STATE_KEY); } catch (e) { existing = null; }

    if (!body.allowEmptyOverwrite && existing) {
      const existingHasContent = hasReportContent(existing.draft, existing.history);
      const incomingHasContent = hasReportContent(body.draft, body.history);
      const existingHasHistory = Array.isArray(existing.history) && existing.history.length > 0;
      const incomingHasHistory = Array.isArray(body.history) && body.history.length > 0;
      if ((existingHasContent && !incomingHasContent) || (existingHasHistory && !incomingHasHistory)) {
        return {
          status: 200,
          body: { ok: true, storage: 'gdrive', conflict: true, protectedEmptyOverwrite: true, data: existing },
        };
      }
    }

    if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > body.updatedAt) {
      return { status: 200, body: { ok: true, storage: 'gdrive', conflict: true, data: existing } };
    }

    const payload = {
      draft: body.draft,
      history: Array.isArray(body.history) ? body.history : [],
      customMachines: body.customMachines !== undefined
        ? normalizeCustomMachines(body.customMachines)
        : normalizeCustomMachines(existing && existing.customMachines),
      updatedAt: body.updatedAt,
      deviceId: typeof body.deviceId === 'string' ? body.deviceId : 'unknown',
      savedAt: new Date().toISOString(),
    };
    writeDriveJson(STATE_KEY, payload);
    return { status: 200, body: { ok: true, storage: 'gdrive', conflict: false, data: payload } };
  }
  return { status: 405, body: { ok: false, error: 'Method not allowed' } };
}

function handleCmtSync() {
  const baseUrl = getScriptProp('CMT_BASE_URL', '').replace(/\/+$/, '');
  const apiKey = getScriptProp('CMT_API_KEY', '');
  const email = getScriptProp('CMT_EMAIL', '');
  const password = getScriptProp('CMT_PASSWORD', '');
  if (!baseUrl || !apiKey || !email || !password) {
    return { status: 500, body: { ok: false, error: 'Missing CMT Script Properties' } };
  }

  const authRes = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ email: email, password: password, returnSecureToken: true }),
      muteHttpExceptions: true,
    }
  );
  if (authRes.getResponseCode() < 200 || authRes.getResponseCode() >= 300) {
    return { status: 502, body: { ok: false, error: 'Auth failed (' + authRes.getResponseCode() + ')' } };
  }
  const idToken = JSON.parse(authRes.getContentText()).idToken;
  const pilesRes = UrlFetchApp.fetch(baseUrl + '/api/piles', {
    headers: { Authorization: 'Bearer ' + idToken },
    muteHttpExceptions: true,
  });
  if (pilesRes.getResponseCode() < 200 || pilesRes.getResponseCode() >= 300) {
    return { status: 502, body: { ok: false, error: 'CMT API failed (' + pilesRes.getResponseCode() + ')' } };
  }
  const raw = JSON.parse(pilesRes.getContentText());
  const allPiles = Array.isArray(raw) ? raw : Array.isArray(raw && raw.piles) ? raw.piles : Array.isArray(raw && raw.data) ? raw.data : [];
  const s2 = allPiles.filter(function (r) { return r && r.site === 'Site 2'; });
  const driven = s2.filter(function (r) { return r.pileType === 'driven'; });
  const drivenFinalSet = driven.filter(function (r) { return r.status === 'FinalSetComplete'; }).length;
  const pbDone = {};
  const pbAll = {};
  driven.forEach(function (r) {
    if (r.preBoringEndDate) { pbDone[r.pileNo] = true; pbAll[r.pileNo] = true; }
    if (r.status === 'PendingPreBoring') { pbAll[r.pileNo] = true; }
  });
  const pipe = s2.filter(function (r) { return r.pileType === 'pipe'; });
  const pipeWorked = pipe.filter(function (r) {
    if (r.status === 'GroutingComplete') return true;
    if (r.status === 'Boring') {
      const depth = Number(r.currentBoringDepth);
      const casing = Number(r.casingLength);
      if (!isFinite(depth)) return false;
      return casing > 0 ? depth >= casing - 0.5 : depth >= 11.5;
    }
    return false;
  }).length;

  return {
    status: 200,
    body: {
      ok: true,
      syncedAt: new Date().toISOString(),
      baselines: {
        drivenFinalSet: drivenFinalSet,
        drivenTotal: driven.length,
        preboreCompleted: Object.keys(pbDone).length,
        preboreTotal: Object.keys(pbAll).length,
        pipeWorked: pipeWorked,
        pipeTotal: pipe.length,
      },
      pileZones: {},
    },
  };
}

function apiRequest(route, method, bodyJson) {
  try {
    const cleanRoute = String(route || '').split('?')[0];
    const m = String(method || 'GET').toUpperCase();
    const body = bodyJson ? JSON.parse(bodyJson) : null;

    if (cleanRoute === '/api/daily-sync') {
      return handleDailySync(m, body);
    }
    if (cleanRoute === '/api/blowcount-suggestions') {
      if (m === 'GET') {
        return { status: 200, body: { ok: true, storage: 'gdrive', data: readDriveJson(SUGGESTIONS_KEY) } };
      }
      if (m === 'PUT' || m === 'POST') {
        const payload = {
          generatedAtHkt: (body && body.generatedAtHkt) || '',
          sourcePulledAt: (body && body.sourcePulledAt) || '',
          suggestions: (body && body.suggestions) || [],
          savedAt: new Date().toISOString(),
        };
        writeDriveJson(SUGGESTIONS_KEY, payload);
        return { status: 200, body: { ok: true, storage: 'gdrive', data: payload } };
      }
    }
    if (cleanRoute === '/api/summary-baseline') {
      if (m === 'GET') {
        return { status: 200, body: { ok: true, storage: 'gdrive', data: readDriveJson(BASELINE_KEY) } };
      }
      if (m === 'PUT' || m === 'POST') {
        const payload = {
          sourceSummary: (body && body.sourceSummary) || '',
          pushedAtHkt: (body && body.pushedAtHkt) || '',
          baselines: (body && body.baselines) || {},
          pileZones: (body && body.pileZones) || {},
          savedAt: new Date().toISOString(),
        };
        writeDriveJson(BASELINE_KEY, payload);
        return { status: 200, body: { ok: true, storage: 'gdrive', data: payload } };
      }
    }
    if (cleanRoute === '/api/cmt-sync') {
      return handleCmtSync();
    }
    return { status: 404, body: { ok: false, error: 'Unknown route: ' + cleanRoute } };
  } catch (err) {
    return { status: 500, body: { ok: false, error: String(err) } };
  }
}

