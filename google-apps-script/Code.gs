/**
 * Mobile Clinic Google Sheets bridge.
 * Deploy as Web App: Execute as Me; access: Anyone.
 * Open /exec?action=setup once to create the editable catalogue tabs and headers.
 */
const SHEET_HEADERS = {
  Brands: ["Brand_ID", "Brand_Name", "Active"],
  Models: ["Model_ID", "Brand_ID", "Model_Name", "Active"],
  Phones: ["Phone_ID", "Brand_ID", "Model_ID", "Title", "Price_NPR", "Storage", "RAM", "Condition", "Image_URL", "In_Stock", "Active"],
  Problems: ["Problem_ID", "Model_ID", "Problem_Name", "Solution_Description", "Estimated_Time", "Min_Charge_NPR", "Max_Charge_NPR", "Active"],
  Enquiries: ["Timestamp", "Name", "Phone", "Enquiry_Type", "Message", "Source"]
};
const CATALOG_TABS = ["Brands", "Models", "Phones", "Problems"];

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const action = e && e.parameter && e.parameter.action;
  if (action === "health") return json_({ ok: true, spreadsheet: ss.getName() });
  if (action === "setup") {
    setupTabs_(ss);
    return json_({ ok: true, message: "Mobile Clinic tabs and headers are ready.", tabs: Object.keys(SHEET_HEADERS) });
  }
  const data = {};
  CATALOG_TABS.forEach(name => {
    const sh = ss.getSheetByName(name);
    data[name] = sh ? rows_(sh) : [];
  });
  return json_({ ok: true, data: data });
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (payload.action !== "enquiry") return json_({ ok: false, error: "Unsupported action" });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    setupTab_(ss, "Enquiries");
    const sh = ss.getSheetByName("Enquiries");
    sh.appendRow([new Date(), safe_(payload.name), safe_(payload.phone), safe_(payload.type), safe_(payload.message), "Website"]);
    return json_({ ok: true, savedTo: "Enquiries" });
  } catch (err) {
    console.error("Mobile Clinic Sheets POST failed:", err);
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function setupTabs_(ss) {
  Object.keys(SHEET_HEADERS).forEach(name => setupTab_(ss, name));
}
function setupTab_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, SHEET_HEADERS[name].length).setValues([SHEET_HEADERS[name]]);
    sh.setFrozenRows(1);
  }
}
function rows_(sh) {
  const values = sh.getDataRange().getDisplayValues();
  if (values.length < 2) return [];
  const headers = values.shift().map(h => String(h).trim());
  return values.filter(row => row.some(v => v !== "")).map(row => {
    const obj = {};
    headers.forEach((h, i) => { if (h) obj[h] = row[i] || ""; });
    return obj;
  });
}
function safe_(value) {
  const s = String(value || "").trim().slice(0, 4000);
  return /^[=+@]/.test(s) ? "'" + s : s;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
