/**
 * StratoNext API Tracking Portal <-> Google Sheet bridge.
 *
 * One-time setup (5 minutes) — see google-apps-script/README.md:
 *   1. Open the Google Sheet > Extensions > Apps Script, paste this file, Save.
 *   2. Fill PORTAL_URL and SYNC_SECRET below (secret is shown in the portal: Settings > Google Sheet Sync).
 *   3. Deploy > New deployment > Web app: Execute as "Me", Who has access "Anyone". Copy the /exec URL
 *      into the portal (Settings > Apps Script Web App URL).
 *   4. Run the function `installTriggers` once (authorise when asked) so edits in the sheet are sent
 *      to the portal instantly. Without it the portal still picks up sheet edits every minute.
 */

// ====== CONFIGURE THESE TWO VALUES ======
var PORTAL_URL = 'https://YOUR-PORTAL-HOST';          // e.g. https://stratonext-api-tracker.onrender.com
var SYNC_SECRET = 'PASTE-SYNC-SECRET-FROM-PORTAL';
// =======================================

var DATA_SHEET_NAME = '';            // leave blank to use the first sheet
var MIS_SHEET_NAME = 'MIS Report';
var NUM_COLS = 20;

function dataSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return DATA_SHEET_NAME ? ss.getSheetByName(DATA_SHEET_NAME) : ss.getSheets()[0];
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fmtDate_(v, tz) {
  return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
}

/** GET ?action=read&secret=... -> all rows of the data sheet (dates as yyyy-MM-dd). */
function doGet(e) {
  try {
    if (!e || !e.parameter || e.parameter.secret !== SYNC_SECRET) return json_({ ok: false, error: 'Bad secret' });
    var sh = dataSheet_();
    var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    var lastRow = sh.getLastRow();
    var values = lastRow >= 1 ? sh.getRange(1, 1, lastRow, NUM_COLS).getValues() : [[]];
    var headers = values[0].map(String);
    var rows = values.slice(1).map(function (r) {
      return r.map(function (v) {
        if (v instanceof Date) return fmtDate_(v, tz);
        if (v === null || v === undefined) return '';
        return String(v);
      });
    });
    return json_({ ok: true, headers: headers, rows: rows });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

/** POST {secret, action:'upsert', rows:[[20 values]], dateColumns:[...], deletes:[apiNo], mis:{...}} */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.secret !== SYNC_SECRET) return json_({ ok: false, error: 'Bad secret' });
    var sh = dataSheet_();
    var out = { ok: true, updated: 0, appended: 0, deleted: 0 };
    if (body.action === 'upsert') {
      var dateCols = {};
      (body.dateColumns || []).forEach(function (i) { dateCols[i] = true; });
      var lastRow = sh.getLastRow();
      var existing = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, 3).getValues() : [];
      var rowByNo = {}, rowByName = {};
      existing.forEach(function (r, i) {
        if (r[0] !== '' && r[0] !== null) rowByNo[String(r[0]).trim()] = i + 2;
        else rowByName[(String(r[1]).trim() + '|' + String(r[2]).trim()).toLowerCase()] = i + 2;
      });
      (body.rows || []).forEach(function (vals) {
        var cells = vals.slice(0, NUM_COLS).map(function (v, i) {
          if (dateCols[i] && v) {
            var p = String(v).split('-');
            return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
          }
          if (i === 0 && v !== '' && v !== null) return Number(v);
          return v === null ? '' : v;
        });
        var key = String(vals[0]).trim();
        var target = rowByNo[key] || rowByName[(String(vals[1]).trim() + '|' + String(vals[2]).trim()).toLowerCase()];
        if (target) {
          sh.getRange(target, 1, 1, NUM_COLS).setValues([cells]);
          out.updated++;
        } else {
          sh.appendRow(cells);
          var nr = sh.getLastRow();
          Object.keys(dateCols).forEach(function (i) { sh.getRange(nr, Number(i) + 1).setNumberFormat('m/d/yyyy'); });
          rowByNo[key] = nr;
          out.appended++;
        }
      });
      // deletes (rows removed in the portal by an Admin), bottom-up so row numbers stay valid
      var del = (body.deletes || []).map(function (n) { return rowByNo[String(n)]; }).filter(Boolean).sort(function (a, b) { return b - a; });
      del.forEach(function (r) { sh.deleteRow(r); out.deleted++; });
      if (body.mis) writeMis_(body.mis);
    }
    SpreadsheetApp.flush();
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Rebuilds the "MIS Report" tab from the summary the portal sends. */
function writeMis_(mis) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(MIS_SHEET_NAME) || ss.insertSheet(MIS_SHEET_NAME);
  sh.clear();
  var r = 1;
  function heading(text) {
    sh.getRange(r, 1).setValue(text).setFontWeight('bold').setFontSize(12).setFontColor('#0f1e3d');
    r++;
  }
  function block(headers, rows) {
    sh.getRange(r, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0f1e3d').setFontColor('#ffffff');
    if (rows.length) sh.getRange(r + 1, 1, rows.length, headers.length).setValues(rows);
    r += rows.length + 2;
  }
  sh.getRange(r, 1).setValue('StratoNext – Tractor Loan · API Tracking MIS').setFontWeight('bold').setFontSize(14);
  r++;
  sh.getRange(r, 1).setValue('Auto-generated by the portal: ' + mis.generatedAt + '. Do not edit this tab — it is overwritten on every sync.').setFontStyle('italic').setFontColor('#6b7280');
  r += 2;
  var c = mis.cards, k = mis.kpis;
  heading('Summary');
  block(['Metric', 'Value'], [
    ['Total APIs', c.totalApis], ['Completed APIs', c.completedApis], ['APIs In Progress', c.inProgressApis],
    ['Pending APIs', c.pendingApis], ['Blocked APIs', c.blockedApis], ['Overdue APIs', c.overdueApis],
    ['Overall Completion %', k.overallCompletionPct + '%'],
    ['Mobile Integration Completed', c.mobileCompleted], ['Mobile Integration Pending', c.mobilePending],
    ['Web Integration Completed', c.webCompleted], ['Web Integration Pending', c.webPending],
    ['Deployment Completed', c.deploymentCompleted], ['Deployment Pending', c.deploymentPending]
  ]);
  var ph = ['Total', 'Completed', 'In Progress', 'Pending', 'Blocked', 'Overdue', 'Completion %'];
  heading('Phase-wise'); block(['Phase'].concat(ph), mis.phase);
  heading('Category-wise'); block(['Category'].concat(ph), mis.category);
  heading('Developer-wise'); block(['Developer'].concat(ph), mis.developer);
  heading('Owner workload');
  block(['Owner', 'API Total', 'API Done', 'Mobile Total', 'Mobile Done', 'Web Total', 'Web Done', 'Deploy Total', 'Deploy Done', 'API Overdue'], mis.owners);
  heading('Overdue APIs');
  block(['#', 'API Name', 'Developer', 'Deadline', 'Status'], mis.overdue.length ? mis.overdue : [['', 'None', '', '', '']]);
  sh.autoResizeColumns(1, 10);
}

/** Installable trigger: tells the portal the sheet changed so it pulls immediately. */
function onSheetEdit(e) {
  try {
    var sh = e && e.range ? e.range.getSheet() : null;
    if (sh && sh.getName() === MIS_SHEET_NAME) return;
    UrlFetchApp.fetch(PORTAL_URL.replace(/\/$/, '') + '/api/webhook/sheet-changed', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ secret: SYNC_SECRET })
    });
  } catch (err) {
    console.warn('Portal notify failed: ' + err);
  }
}

/** Run once from the Apps Script editor. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onSheetEdit') ScriptApp.deleteTrigger(t);
  });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onChange().create();
  Logger.log('Triggers installed. Edits will now notify ' + PORTAL_URL);
}
