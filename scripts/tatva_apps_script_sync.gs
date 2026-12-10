/**
 * THE TATVĀ — Core Spreadsheet <-> Portal Live Sync (Google Apps Script)
 * Target Spreadsheet ID: 1ydFFr7POHiqPOBCq6U8Q2po6I1QMeWpXFnL-BBf08O4
 * Portal Webhook: https://the-vichaar-council.vercel.app/api/tatva/sheets-sync
 *
 * Installation inside THE TATVA Google Sheet:
 * 1. Open Extensions -> Apps Script in THE TATVA spreadsheet.
 * 2. Paste this script (or merge doPost/syncTatvaDelegatesToPortal into your existing script).
 * 3. Add a Time-driven trigger (every 1 or 5 minutes) or OnEdit trigger pointing to `syncTatvaDelegatesToPortal`.
 * 4. Redeploy Web App ("Execute as: Me", "Who has access: Anyone") if using Pull Sync from SEC Dashboard.
 */

var TATVA_PORTAL_SYNC_URL = "https://the-vichaar-council.vercel.app/api/tatva/sheets-sync";
var TATVA_API_KEY = "tvc_secret_prod_vichaar_council_db_2026_x89a"; // Match GOOGLE_SHEETS_API_KEY in Vercel .env

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("THE TATVĀ Portal Sync")
    .addItem("Sync Delegates to Chit Portal Now", "syncTatvaDelegatesToPortal")
    .addToUi();
}

function collectAllottedDelegatesFromTatvaSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var delegates = [];
  var fallbackPhonesByEmail = {};

  // Read fallback contact numbers from DELEGATE_MASTER & Form Responses in case committee tab has #ERROR!
  ["DELEGATE_MASTER", "Form Responses 4", "Form Responses 5"].forEach(function (tabName) {
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) return;
    var data = sheet.getDataRange().getDisplayValues();
    if (data.length < 2) return;
    var headers = data[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var idxEmail = headers.findIndex(function (h) { return h.indexOf("email") !== -1; });
    var idxPhone = headers.findIndex(function (h) { return h.indexOf("contact") !== -1 || h.indexOf("whatsapp") !== -1; });
    if (idxEmail === -1 || idxPhone === -1) return;
    for (var i = 1; i < data.length; i++) {
      var em = String(data[i][idxEmail] || "").trim().toLowerCase();
      var ph = String(data[i][idxPhone] || "").trim();
      if (em && ph && ph !== "#ERROR!") {
        fallbackPhonesByEmail[em] = ph;
      }
    }
  });

  ["UNCSW", "AIPPM"].forEach(function (committeeCode) {
    var sheet = ss.getSheetByName(committeeCode);
    if (!sheet) return;
    var data = sheet.getDataRange().getDisplayValues();
    if (data.length < 2) return;
    var headers = data[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var idxId = headers.findIndex(function (h) { return h.indexOf("delegate id") !== -1; });
    var idxPort = headers.findIndex(function (h) { return h.indexOf("portfolio") !== -1; });
    var idxName = headers.findIndex(function (h) { return h.indexOf("delegate name") !== -1 || h.indexOf("full name") !== -1; });
    var idxPhone = headers.findIndex(function (h) { return h.indexOf("contact") !== -1 || h.indexOf("phone") !== -1; });
    var idxEmail = headers.findIndex(function (h) { return h.indexOf("email") !== -1; });
    var idxStatus = headers.findIndex(function (h) { return h.indexOf("allotment status") !== -1; });

    for (var r = 1; r < data.length; r++) {
      var delId = String(data[r][idxId] || "").trim();
      var email = String(data[r][idxEmail] || "").trim().toLowerCase();
      var fullName = String(data[r][idxName] || "").trim();
      if (!delId || !email || !fullName) continue;

      var rawPhone = idxPhone >= 0 ? String(data[r][idxPhone] || "").trim() : "";
      if (!rawPhone || rawPhone === "#ERROR!") {
        rawPhone = fallbackPhonesByEmail[email] || "";
      }

      delegates.push({
        delegateId: delId,
        fullName: fullName,
        email: email,
        mobile: rawPhone,
        committeeCode: committeeCode,
        portfolio: idxPort >= 0 ? String(data[r][idxPort] || "").trim() : "",
        allotmentStatus: idxStatus >= 0 ? String(data[r][idxStatus] || "ALLOTTED").trim() : "ALLOTTED"
      });
    }
  });

  return delegates;
}

function syncTatvaDelegatesToPortal() {
  var delegates = collectAllottedDelegatesFromTatvaSheet();
  var res = UrlFetchApp.fetch(TATVA_PORTAL_SYNC_URL, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      action: "sync_tatva_delegates",
      apiKey: TATVA_API_KEY,
      delegates: delegates
    }),
    muteHttpExceptions: true
  });
  Logger.log("Tatva Sync Response: " + res.getContentText());
  return res.getContentText();
}

/**
 * Web App handler supporting both Pull Sync (from SEC Dashboard) and Push Sync (from Portal).
 */
function handleTatvaWebAppRequest(body) {
  if ((body.apiKey || body.api_secret) !== TATVA_API_KEY) {
    return ContentService.createTextOutput(JSON.stringify({ error: "Unauthorized" }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (body.action === "get_tatva_delegates") {
    var delegates = collectAllottedDelegatesFromTatvaSheet();
    return ContentService.createTextOutput(JSON.stringify({ success: true, delegates: delegates }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (body.action === "tatva_push_portal_delegates" && Array.isArray(body.delegates)) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("CHIT_PORTAL_SYNC") || ss.insertSheet("CHIT_PORTAL_SYNC");
    sheet.clearContents();
    sheet.appendRow(["Delegate ID", "Full Name", "Email", "Mobile", "Committee", "Portfolio", "Status", "Last Login", "Submitted Chits", "Synced At"]);
    body.delegates.forEach(function (d) {
      sheet.appendRow([d.delegateId, d.fullName, d.email, d.mobile, d.committeeCode, d.portfolio, d.status, d.lastLoginAt, d.submittedChits, body.syncedAt]);
    });
    return ContentService.createTextOutput(JSON.stringify({ success: true, rows: body.delegates.length }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(JSON.stringify({ success: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
