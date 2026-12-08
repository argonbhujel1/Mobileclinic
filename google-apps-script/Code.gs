/**
 * Mobile Clinic Google Sheets bridge.
 * Deploy as a Web App: Execute as Me; access Anyone.
 * Expected tabs: Brands, Models, Phones, Problems. Creates Enquiries if missing.
 */
const TABS = ["Brands", "Models", "Phones", "Problems"];
function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const action = e && e.parameter && e.parameter.action;
  if (action === "health") return json_({ ok: true, spreadsheet: ss.getName() });
  const data = {};
  TABS.forEach(name => {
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
    let sh = ss.getSheetByName("Enquiries");
    if (!sh) { sh = ss.insertSheet("Enquiries"); sh.appendRow(["Timestamp", "Name", "Phone", "Enquiry_Type", "Message", "Source"]); }
    sh.appendRow([new Date(), safe_(payload.name), safe_(payload.phone), safe_(payload.type), safe_(payload.message), "Website"]);
    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: "Could not save enquiry" });
  }
}
function rows_(sh) {
  const values = sh.getDataRange().getDisplayValues();
  if (values.length < 2) return [];
  const headers = values.shift().map(h => String(h).trim());
  return values.filter(row => row.some(v => v !== "")).map(row => {
    const obj = {}; headers.forEach((h, i) => { obj[h] = row[i] || ""; }); return obj;
  });
}
function safe_(value) {
  const s = String(value || "").trim().slice(0, 4000);
  return /^[=+@]/.test(s) ? "'" + s : s;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
