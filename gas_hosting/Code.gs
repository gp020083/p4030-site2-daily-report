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
const PILE_RECORDS_LINKS_KEY = 'p4030-site2-pile-records-links.json';
const BC_INDEX_KEY = 'blowcount/index.json';
const BC_PILE_LIST_PREFIX = 'blowcount/piles';
const BC_PILE_PREFIX = 'blowcount/piles/';
const COLLEAGUE_INDEX_KEY = 'colleague-daily/index.json';
const COLLEAGUE_SUB_PREFIX = 'colleague-daily/submissions/';
const MAX_COLLEAGUE_SUBMISSIONS = 80;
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

function getSubFolderByPrefix(prefix) {
  const parts = String(prefix || '').split('/').filter(Boolean);
  let folder = DriveApp.getFolderById(DB_FOLDER_ID);
  for (let i = 0; i < parts.length; i++) {
    const subIter = folder.getFoldersByName(parts[i]);
    if (!subIter.hasNext()) return null;
    folder = subIter.next();
  }
  return folder;
}

function listDriveJsonByPrefix(prefix) {
  const folder = getSubFolderByPrefix(prefix);
  if (!folder) return {};
  const out = {};
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    const name = f.getName();
    if (!/\.json$/i.test(name)) continue;
    const key = name.replace(/\.json$/i, '');
    try {
      const raw = f.getBlob().getDataAsString('UTF-8');
      if (!raw || raw.trim() === '' || raw.trim() === 'null') continue;
      out[key] = JSON.parse(raw);
    } catch (e) {
      // skip unreadable JSON file
    }
  }
  return out;
}

function deleteDriveJson(key) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const file = getOrCreateSubPathFile(key, false);
    if (!file) return false;
    file.setTrashed(true);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function sanitizeBcPileNo(raw) {
  return String(raw || '').trim().toUpperCase().replace(/^S2-/, '').replace(/[^A-Z0-9_-]/g, '');
}

function summarizeBcRecord(record) {
  const rowsObj = record && record.rows && typeof record.rows === 'object' ? record.rows : {};
  let maxDepth = 0;
  let totalBlows = 0;
  let earliestDate = String((record && record.commencementDate) || '');
  let latestDate = String((record && record.completionDate) || '');
  const dateSet = {};
  if (record && record.commencementDate) dateSet[String(record.commencementDate).slice(0, 10)] = true;
  if (record && record.completionDate) dateSet[String(record.completionDate).slice(0, 10)] = true;
  const setMemo = record && record.setMemo;
  if (setMemo && setMemo.date) dateSet[String(setMemo.date).slice(0, 10)] = true;

  Object.keys(rowsObj).forEach(function (k) {
    const r = rowsObj[k];
    if (!r) return;
    const d = parseFloat(String(r.depth !== undefined ? r.depth : ''));
    const hasActivity = (Number(r.blows) || 0) > 0 || r.mode === 'vibratory' || r.mode === 'prebore' || Boolean(r.date);
    if (!hasActivity) return;
    if (isFinite(d) && d > maxDepth) maxDepth = d;
    totalBlows += Number(r.blows) || 0;
    if (r.date) {
      const dt = String(r.date).slice(0, 10);
      dateSet[dt] = true;
      if (!earliestDate || String(r.date) < earliestDate) earliestDate = String(r.date);
      if (!latestDate || String(r.date) > latestDate) latestDate = String(r.date);
    }
  });

  const sections = record && Array.isArray(record.sections) ? record.sections : [];
  const sectionsCount = sections.filter(function (s) {
    return s && (s.serialNo || parseFloat(String(s.length !== undefined ? s.length : '0')) > 0);
  }).length;
  const activeDates = Object.keys(dateSet).filter(function (dt) { return /^\d{4}-\d{2}-\d{2}$/.test(dt); }).sort();

  return {
    pileNo: record.pileNo,
    block: record.block || '',
    updatedAt: Number(record.updatedAt) || Date.now(),
    commencementDate: earliestDate,
    latestDate: latestDate,
    maxDepth: maxDepth,
    totalBlows: totalBlows,
    sectionsCount: sectionsCount,
    hasSetMemo: Boolean(setMemo && (setMemo.stage || setMemo.set10Blows)),
    deviceLabel: record.deviceLabel || '',
    activeDates: activeDates,
  };
}

function parseQueryParams(route) {
  const qIdx = String(route || '').indexOf('?');
  const out = {};
  if (qIdx < 0) return out;
  const qs = String(route).slice(qIdx + 1);
  qs.split('&').forEach(function (pair) {
    if (!pair) return;
    const eqIdx = pair.indexOf('=');
    const k = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
    const v = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
    try {
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch (e) {
      out[k] = v;
    }
  });
  return out;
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
    if ((params.action === 'listJson' || params.action === 'list') && params.prefix) {
      return jsonResponse({ ok: true, records: listDriveJsonByPrefix(params.prefix) });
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
    if (body.action === 'delete' && body.key) {
      const deleted = deleteDriveJson(body.key);
      return jsonResponse({ ok: true, deleted: deleted });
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
      (Array.isArray(draft.settingOutRows) && draft.settingOutRows.length > 0) ||
      (Array.isArray(draft.splicingNdtRows) && draft.splicingNdtRows.length > 0) ||
      (Array.isArray(draft.bitumenBevelRows) && draft.bitumenBevelRows.length > 0) ||
      (Array.isArray(draft.pileShoeRows) && draft.pileShoeRows.length > 0) ||
      (Array.isArray(draft.cutHPileRows) && draft.cutHPileRows.length > 0) ||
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
    const params = parseQueryParams(route);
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
    if (cleanRoute === '/api/pile-records-links' && m === 'GET') {
      return { status: 200, body: { ok: true, storage: 'gdrive', data: readDriveJson(PILE_RECORDS_LINKS_KEY) } };
    }
    if (cleanRoute === '/api/piles') {
      if (m === 'GET') {
        const pileParam = sanitizeBcPileNo(params.pile);
        const wantAll = params.all === '1' || params.all === 'true';
        const since = Number(params.since || 0);
        if (pileParam) {
          let rec = null;
          try { rec = readDriveJson(BC_PILE_PREFIX + pileParam + '.json'); } catch (e) { rec = null; }
          return { status: 200, body: { ok: true, storage: 'gdrive', record: rec } };
        }
        if (!wantAll) {
          let idx = null;
          try { idx = readDriveJson(BC_INDEX_KEY); } catch (e) { idx = null; }
          return { status: 200, body: { ok: true, storage: 'gdrive', index: idx || {} } };
        }
        let indexObj = {};
        try { indexObj = readDriveJson(BC_INDEX_KEY) || {}; } catch (e) { indexObj = {}; }
        const allRecords = listDriveJsonByPrefix(BC_PILE_LIST_PREFIX);
        const records = {};
        Object.keys(allRecords).forEach(function (k) {
          const rec = allRecords[k];
          if (!rec) return;
          if (since > 0) {
            const ts = Number(rec.updatedAt || (indexObj[k] && indexObj[k].updatedAt) || 0);
            if (ts <= since) return;
          }
          records[k] = rec;
        });
        return { status: 200, body: { ok: true, storage: 'gdrive', index: indexObj, records: records } };
      }
      if (m === 'PUT' || m === 'POST') {
        const record = body && body.record;
        const pileNo = sanitizeBcPileNo((body && body.pileNo) || (record && record.pileNo));
        const updatedAt = Number((body && body.updatedAt) || (record && record.updatedAt));
        const force = Boolean(body && body.force);
        if (!pileNo || !record || !isFinite(updatedAt)) {
          return { status: 400, body: { ok: false, error: 'Invalid payload' } };
        }
        const cleanRecord = Object.assign({}, record, { pileNo: pileNo, updatedAt: updatedAt });
        let existing = null;
        try { existing = readDriveJson(BC_PILE_PREFIX + pileNo + '.json'); } catch (e) { existing = null; }
        if (!force && existing && typeof existing.updatedAt === 'number' && existing.updatedAt > updatedAt) {
          return { status: 200, body: { ok: true, storage: 'gdrive', conflict: true, record: existing } };
        }
        writeDriveJson(BC_PILE_PREFIX + pileNo + '.json', cleanRecord);
        let indexObj = {};
        try { indexObj = readDriveJson(BC_INDEX_KEY) || {}; } catch (e) { indexObj = {}; }
        indexObj[pileNo] = summarizeBcRecord(cleanRecord);
        writeDriveJson(BC_INDEX_KEY, indexObj);
        return { status: 200, body: { ok: true, storage: 'gdrive', conflict: false, record: cleanRecord, summary: indexObj[pileNo] } };
      }
      if (m === 'DELETE') {
        const pileNo = sanitizeBcPileNo(params.pile || (body && body.pileNo));
        if (!pileNo) {
          return { status: 400, body: { ok: false, error: 'Missing pile parameter' } };
        }
        deleteDriveJson(BC_PILE_PREFIX + pileNo + '.json');
        let indexObj = {};
        try { indexObj = readDriveJson(BC_INDEX_KEY) || {}; } catch (e) { indexObj = {}; }
        if (indexObj[pileNo]) {
          delete indexObj[pileNo];
          writeDriveJson(BC_INDEX_KEY, indexObj);
        }
        return { status: 200, body: { ok: true, storage: 'gdrive', deleted: pileNo } };
      }
    }
    if (cleanRoute === '/api/colleague-submissions') {
      if (m === 'GET') {
        const subId = String(params.id || '').trim();
        if (subId) {
          if (subId.indexOf('/') >= 0 || subId.indexOf('..') >= 0) {
            return { status: 400, body: { ok: false, error: 'Invalid submission id' } };
          }
          let detail = null;
          try { detail = readDriveJson(COLLEAGUE_SUB_PREFIX + subId + '.json'); } catch (e) { detail = null; }
          if (!detail) return { status: 404, body: { ok: false, error: 'Submission not found' } };
          return { status: 200, body: { ok: true, storage: 'gdrive', submission: detail } };
        }
        let idx = null;
        try { idx = readDriveJson(COLLEAGUE_INDEX_KEY); } catch (e) { idx = null; }
        const list = idx && Array.isArray(idx.submissions) ? idx.submissions : [];
        return {
          status: 200,
          body: { ok: true, storage: 'gdrive', updatedAtHkt: (idx && idx.updatedAtHkt) || '', submissions: list },
        };
      }
      if (m === 'POST') {
        if (!body || !body.draft || typeof body.draft !== 'object') {
          return { status: 400, body: { ok: false, error: 'Invalid submission payload' } };
        }
        const author = String(body.author || '').trim().slice(0, 40) || '同事';
        const note = String(body.note || '').trim().slice(0, 300);
        const dateStr = String(body.draft.date || '').slice(0, 10);
        const ts = Date.now();
        const rand = Math.random().toString(36).slice(2, 8);
        const subId = 'sub_' + (dateStr.replace(/-/g, '') || 'nodate') + '_' + ts + '_' + rand;
        const submittedAtHkt = Utilities.formatDate(new Date(ts), 'Asia/Hong_Kong', 'yyyy/MM/dd HH:mm');
        const fullSub = {
          id: subId,
          status: 'pending',
          author: author,
          note: note,
          date: dateStr,
          submittedAt: ts,
          submittedAtHkt: submittedAtHkt,
          summary: body.summary || {},
          preview: String(body.preview || ''),
          draft: body.draft,
        };
        writeDriveJson(COLLEAGUE_SUB_PREFIX + subId + '.json', fullSub);
        let idx = null;
        try { idx = readDriveJson(COLLEAGUE_INDEX_KEY); } catch (e) { idx = null; }
        const list = idx && Array.isArray(idx.submissions)
          ? idx.submissions.filter(function (x) { return x && x.id !== subId; })
          : [];
        list.unshift({
          id: subId,
          status: 'pending',
          author: author,
          note: note,
          date: dateStr,
          submittedAt: ts,
          submittedAtHkt: submittedAtHkt,
          summary: body.summary || {},
        });
        writeDriveJson(COLLEAGUE_INDEX_KEY, {
          updatedAtHkt: submittedAtHkt,
          submissions: list.slice(0, MAX_COLLEAGUE_SUBMISSIONS),
        });
        return { status: 200, body: { ok: true, storage: 'gdrive', submission: fullSub } };
      }
      if (m === 'PUT') {
        const subId = String((body && body.id) || '').trim();
        const nextStatus = String((body && body.status) || '').trim();
        if (!subId || ['pending', 'adopted', 'dismissed'].indexOf(nextStatus) < 0) {
          return { status: 400, body: { ok: false, error: 'Invalid status update' } };
        }
        const reviewedAtHkt = Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy/MM/dd HH:mm');
        let idx = null;
        try { idx = readDriveJson(COLLEAGUE_INDEX_KEY); } catch (e) { idx = null; }
        const list = idx && Array.isArray(idx.submissions) ? idx.submissions : [];
        const updatedList = list.map(function (it) {
          return it && it.id === subId ? Object.assign({}, it, { status: nextStatus, reviewedAtHkt: reviewedAtHkt }) : it;
        });
        writeDriveJson(COLLEAGUE_INDEX_KEY, { updatedAtHkt: reviewedAtHkt, submissions: updatedList });
        let detail = null;
        try { detail = readDriveJson(COLLEAGUE_SUB_PREFIX + subId + '.json'); } catch (e) { detail = null; }
        if (detail) {
          writeDriveJson(COLLEAGUE_SUB_PREFIX + subId + '.json', Object.assign({}, detail, { status: nextStatus, reviewedAtHkt: reviewedAtHkt }));
        }
        return { status: 200, body: { ok: true, storage: 'gdrive', id: subId, status: nextStatus, submissions: updatedList } };
      }
      if (m === 'DELETE') {
        const subId = String(params.id || (body && body.id) || '').trim();
        if (!subId || subId.indexOf('/') >= 0 || subId.indexOf('..') >= 0) {
          return { status: 400, body: { ok: false, error: 'Missing submission id' } };
        }
        deleteDriveJson(COLLEAGUE_SUB_PREFIX + subId + '.json');
        let idx = null;
        try { idx = readDriveJson(COLLEAGUE_INDEX_KEY); } catch (e) { idx = null; }
        const list = idx && Array.isArray(idx.submissions)
          ? idx.submissions.filter(function (it) { return it && it.id !== subId; })
          : [];
        writeDriveJson(COLLEAGUE_INDEX_KEY, {
          updatedAtHkt: Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy/MM/dd HH:mm'),
          submissions: list,
        });
        return { status: 200, body: { ok: true, storage: 'gdrive', deleted: subId, submissions: list } };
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

