/**
 * Mobile Clinic Google Sheets bridge.
 * Deploy as Web App: Execute as Me; access: Anyone.
 * Open /exec?action=setup once to create the editable catalogue tabs and headers.
 */
const SHEET_HEADERS = {
  Brands: ["Brand_ID", "Brand_Name", "Active"],
  Models: ["Model_ID", "Brand_ID", "Model_Name", "Active"],
  Phones: ["Phone_ID", "Brand_ID", "Model_ID", "Title", "Price_NPR", "Storage", "RAM", "Condition", "Image_URL", "In_Stock", "Active", "Stock_Qty"],
  Problems: ["Problem_ID", "Model_ID", "Problem_Name", "Solution_Description", "Estimated_Time", "Min_Charge_NPR", "Max_Charge_NPR", "Active"],
  Enquiries: ["Timestamp", "Name", "Phone", "Enquiry_Type", "Message", "Source"],
  "Repair Requests": ["Timestamp","Request_ID","Name","Phone","Brand","Model","Problem","Description","Photo_Links","Estimated_Time","Estimated_Charge","Status","Source"],
  "Bookings": ["Timestamp","Booking_ID","Name","Phone","Brand","Model","Problem","Description","Photo_Links","Estimated_Time","Estimated_Charge","Service_Mode","Address","Preferred_Date","Preferred_Time","Technician","Technician_Phone","Status","Status_Note","Source","Latitude","Longitude","Maps_URL"],
  "Phone Enquiries": ["Timestamp","Name","Phone","Product_ID","Product_Name","Price_NPR","Message","Status","Source"],
  Accessories: ["Accessory_ID","Category","Product_Name","Description","Price_NPR","Stock_Qty","Image_URL","Active"],
  "Accessory Enquiries": ["Timestamp","Name","Phone","Accessory_ID","Product_Name","Price_NPR","Message","Status","Source"],
  Team: ["Team_ID", "Name", "Role", "Photo_URL", "Bio", "Display_Order", "Active"]
};
const CATALOG_TABS = ["Brands", "Models", "Phones", "Problems", "Accessories", "Team"];
const SPREADSHEET_ID = "1DEWQ8MJW4BuJ19cywn54gWsOhMveri_tBRB-8VfPLY0";

function doGet(e) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const action = e && e.parameter && e.parameter.action;
  if (action === "booking") {
    const id = String((e.parameter && e.parameter.id) || "").trim();
    const sh = ss.getSheetByName("Bookings");
    if (!sh || !id) return json_({ok:false,error:"Booking not found."});
    const booking = rows_(sh).find(r => String(r.Booking_ID).toUpperCase() === id.toUpperCase());
    return booking ? json_({ok:true,booking:booking}) : json_({ok:false,error:"No booking found with that ID."});
  }
  if (action === "health") return json_({ ok: true, spreadsheet: ss.getName() });
  if (action === "setup") {
    setupTabs_(ss);
    return json_({ ok: true, message: "Mobile Clinic tabs and headers are ready.", tabs: Object.keys(SHEET_HEADERS) });
  }
  // Setup is a one-time operation via ?action=setup. Do not seed sheets on every read.
  const data = {};
  CATALOG_TABS.forEach(name => {
    const sh = ss.getSheetByName(name);
    data[name] = sh ? rows_(sh) : [];
  });

  // Keep all supported brands and models available for the repair finder.
  return json_({ ok: true, data: data });
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const rawAction = String(payload.action || payload.type || "").trim().toLowerCase();
    const action = ({ repair: "repair_request", repairrequest: "repair_request", "repair-request": "repair_request", phone: "phone_enquiry", phoneenquiry: "phone_enquiry", "phone-enquiry": "phone_enquiry", accessory: "accessory_enquiry", accessoryenquiry: "accessory_enquiry", "accessory-enquiry": "accessory_enquiry" })[rawAction] || rawAction;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (action === "enquiry") {
        setupTab_(ss, "Enquiries");
        const sh = ss.getSheetByName("Enquiries");
        sh.appendRow([new Date(),safe_(payload.name),safe_(payload.phone),safe_(payload.type),safe_(payload.message),"Website"]);
        SpreadsheetApp.flush();
        return json_({ok:true,savedTo:"Enquiries",row:sh.getLastRow()});
      }
      if (action === "repair_request" || action === "booking_request" || action === "phone_enquiry" || action === "accessory_enquiry") {
        const tab = action === "booking_request" ? "Bookings" : action === "repair_request" ? "Repair Requests" : action === "phone_enquiry" ? "Phone Enquiries" : "Accessory Enquiries";
        setupTab_(ss, tab);
        const sh = ss.getSheetByName(tab);
        let photoLinks = [];
        if ((action === "repair_request" || action === "booking_request") && Array.isArray(payload.photos)) {
          const folder = getOrCreateUploadFolder_();
          payload.photos.slice(0,2).forEach((photo, index) => {
            if (!photo || !photo.data || !photo.mimeType) return;
            const bytes = Utilities.base64Decode(String(photo.data).split(",").pop());
            const blob = Utilities.newBlob(bytes, photo.mimeType, "repair-" + Date.now() + "-" + (index+1) + ".jpg");
            const file = folder.createFile(blob);
            file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
            photoLinks.push(file.getUrl());
          });
        }
        if (action === "booking_request") {
          const id = "MC-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss") + "-" + Math.floor(100 + Math.random()*900);
          appendObjectRow_(sh,{
            Timestamp:new Date(),Booking_ID:id,Name:safe_(payload.name),Phone:safe_(payload.phone),
            Brand:safe_(payload.brand),Model:safe_(payload.model),Problem:safe_(payload.problem),
            Description:safe_(payload.description),Photo_Links:photoLinks.join("\n"),
            Estimated_Time:safe_(payload.estimatedTime),Estimated_Charge:safe_(payload.estimatedCharge),
            Service_Mode:safe_(payload.serviceMode),Address:safe_(payload.address),
            Preferred_Date:safe_(payload.preferredDate),Preferred_Time:safe_(payload.preferredTime),
            Technician:safe_(payload.technician),Technician_Phone:"",Status:"Pending",
            Status_Note:"Your request has been received. Our team will confirm shortly.",Source:"Website",
            Latitude:safe_(payload.latitude),Longitude:safe_(payload.longitude),Maps_URL:safe_(payload.mapsUrl)
          });
          applyBookingValidations_(ss,sh);
          SpreadsheetApp.flush();
          return json_({ok:true,savedTo:tab,row:sh.getLastRow(),bookingId:id,photoLinks:photoLinks});
        } else if (action === "repair_request") {
          const id = "MC-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss");
          sh.appendRow([new Date(),id,safe_(payload.name),safe_(payload.phone),safe_(payload.brand),safe_(payload.model),safe_(payload.problem),safe_(payload.description),photoLinks.join("\n"),safe_(payload.estimatedTime),safe_(payload.estimatedCharge),"New","Website"]);
        } else if (action === "phone_enquiry") {
          sh.appendRow([new Date(),safe_(payload.name),safe_(payload.phone),safe_(payload.productId),safe_(payload.productName),safe_(payload.price),safe_(payload.message),"New","Website"]);
        } else {
          sh.appendRow([new Date(),safe_(payload.name),safe_(payload.phone),safe_(payload.productId),safe_(payload.productName),safe_(payload.price),safe_(payload.message),"New","Website"]);
        }
        SpreadsheetApp.flush();
        return json_({ok:true,savedTo:tab,row:sh.getLastRow(),photoLinks:photoLinks});
      }
      return json_({ok:false,error:"Unsupported action: " + (rawAction || "(missing)"), receivedAction: rawAction});
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error("Mobile Clinic Sheets POST failed:", err);
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}


function appendObjectRow_(sh, record) {
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(h=>String(h).trim());
  sh.appendRow(headers.map(h=>Object.prototype.hasOwnProperty.call(record,h)?record[h]:""));
}
function applyBookingValidations_(ss, sh) {
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(h=>String(h).trim());
  const statusCol=headers.indexOf("Status")+1;
  const technicianCol=headers.indexOf("Technician")+1;
  const rows=Math.max(sh.getMaxRows()-1,1);
  if(statusCol>0){
    const rule=SpreadsheetApp.newDataValidation()
      .requireValueInList(["Pending","Confirmed","Technician Assigned","On The Way","Completed","Cancelled"],true)
      .setAllowInvalid(false).build();
    sh.getRange(2,statusCol,rows,1).setDataValidation(rule);
  }
  if(technicianCol>0){
    const team=ss.getSheetByName("Team");
    if(team && team.getLastRow()>1){
      const rule=SpreadsheetApp.newDataValidation()
        .requireValueInRange(team.getRange(2,2,team.getMaxRows()-1,1),true)
        .setAllowInvalid(true).build();
      sh.getRange(2,technicianCol,rows,1).setDataValidation(rule);
    }
  }
}

function getOrCreateUploadFolder_() {
  const name = "Mobile Clinic Repair Photos";
  const folders = DriveApp.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(name);
}
const STARTER_BRANDS = [
  ["apple","Apple"],["samsung","Samsung"],["redmi","Xiaomi / Redmi"],["poco","POCO"],["oppo","OPPO"],["vivo","vivo"],["realme","realme"],["oneplus","OnePlus"],["google","Google Pixel"],["tecno","TECNO"],["infinix","Infinix"],["motorola","Motorola"],["nokia","Nokia"]
];
const STARTER_MODELS = {
  apple:["iPhone 16 Pro Max","iPhone 16 Pro","iPhone 16","iPhone 15 Pro Max","iPhone 15 Pro","iPhone 15","iPhone 14 Pro Max","iPhone 14 Pro","iPhone 14","iPhone 13 Pro Max","iPhone 13 Pro","iPhone 13","iPhone 12","iPhone 11","iPhone XR","iPhone XS Max","iPhone X","iPhone 8 Plus","iPhone 17 Pro Max","iPhone 15 Plus","iPhone 12 Pro Max","iPhone 12 Pro"],
  samsung:["Galaxy S25 Ultra","Galaxy S24 Ultra","Galaxy S23 Ultra","Galaxy S22 Ultra","Galaxy S21 FE","Galaxy A56","Galaxy A55","Galaxy A54","Galaxy A35","Galaxy A25","Galaxy A15","Galaxy A14","Galaxy A05s","Galaxy A04s","Galaxy A20s","Galaxy M35","Galaxy M14","Galaxy Z Flip"],
  redmi:["Xiaomi 14","Xiaomi 13T Pro","Redmi Note 14 Pro+","Redmi Note 14 Pro","Redmi Note 13 Pro+","Redmi Note 13 Pro","Redmi Note 13","Redmi Note 12","Redmi 13C","Redmi 12","Redmi 10","Redmi 9A","Redmi A3"],
  poco:["POCO F6","POCO X6 Pro","POCO X6","POCO M6 Pro","POCO M5","POCO C65"],
  oppo:["Reno 12 Pro","Reno 11F","Reno 10 Pro","A3 Pro","A78","A58","A38","A18","A17","F21 Pro","F19 Pro"],
  vivo:["V40","V30","V29","V27","Y200","Y100","Y28","Y27","Y22","Y21","Y20","Y17s"],
  realme:["12 Pro+","12+ 5G","11 Pro+","11x 5G","C67","C55","C53","C51","C35","Narzo 60"],
  oneplus:["OnePlus 12","OnePlus 11","OnePlus Nord 4","OnePlus Nord CE 4","OnePlus Nord 3","OnePlus Nord CE 3 Lite","OnePlus 9"],
  google:["Pixel 9 Pro XL","Pixel 9 Pro","Pixel 9","Pixel 8 Pro","Pixel 8","Pixel 7 Pro","Pixel 7","Pixel 6a"],
  tecno:["Camon 30 Premier","Camon 30","Spark 20 Pro+","Spark 20","Spark 10 Pro","Pop 8","Pova 6"],
  infinix:["Zero 30","Note 40 Pro","Note 40","Hot 40 Pro","Hot 40i","Hot 30","Smart 8"],
  motorola:["Edge 50 Pro","Edge 40 Neo","Moto G84","Moto G54","Moto G34","Moto G24"],
  nokia:["G42 5G","G22","C32","C22","C21 Plus"]
};
const STARTER_REPAIRS = [
  ["display","Screen / display damaged","Screen inspection and compatible display replacement.","1–3 hours","",""],
  ["battery","Battery drains fast / swollen","Battery health check and battery replacement if required.","1–2 hours","",""],
  ["charging","Not charging / loose charging port","Check cable, charging board and port; clean or replace faulty part.","1–3 hours","",""],
  ["water","Water or liquid damage","Power-off inspection, internal cleaning and board diagnostics. Recovery is not guaranteed.","Same day–2 days","",""],
  ["speaker","Speaker has no sound","Audio diagnostics and speaker mesh cleaning or module replacement.","1–2 hours","",""],
  ["mic","Microphone not working","Microphone and sub-board diagnostics, cleaning or replacement.","1–2 hours","",""],
  ["camera","Camera blurry / not opening","Camera lens and module inspection; replace faulty camera if needed.","1–2 hours","",""],
  ["software","Hanging / bootloop / software issue","Software diagnostics, supported update or system recovery. Data may be affected; confirm before service.","1–4 hours","",""],
  ["network","SIM / network / Wi-Fi issue","SIM, antenna and network diagnostics; hardware repair only if needed.","1–3 hours","",""],
  ["buttons","Power or volume button not working","Button flex and switch inspection, cleaning or replacement.","1–2 hours","",""],
  ["backglass","Back glass / body damaged","Frame and back-cover inspection and replacement where parts are available.","2–4 hours","",""]
];
const STARTER_ACCESSORIES = [
  ["acc-case","Protection","Phone cases","Cases for popular phone models.",""],
  ["acc-glass","Protection","Tempered glass","Screen protection for supported phone models.",""],
  ["acc-protector","Protection","Screen protectors","Screen and camera protectors.",""],
  ["acc-charger","Power","Chargers & adapters","USB wall chargers and power adapters.",""],
  ["acc-cable","Connectivity","USB cables","Charging and data cables.",""],
  ["acc-earphones-1","Audio","Earphones — Type 1","Wired earphone option 1.",""],
  ["acc-earphones-2","Audio","Earphones — Type 2","Wired earphone option 2.",""],
  ["acc-earphones-3","Audio","Earphones — Type 3","Wired earphone option 3.",""],
  ["acc-earbuds","Audio","Earbuds","Wireless earbuds.",""],
  ["acc-headphones","Audio","Headphones","Headphones and audio accessories.",""],
  ["acc-powerbank","Power","Power banks","Portable charging solutions.",""],
  ["acc-holder","Utility","Stands & holders","Phone stands, holders and mounts.",""],
  ["acc-memory","Storage","Memory cards","Memory cards and storage accessories.",""]
];


const ACTUAL_PHONE_STOCK = [
  ["mc-iphone16pm-256","apple","apple-1","iPhone 16 Pro Max — 256GB | Battery Health 88%","145000","256GB","","Used — BH 88%","", "yes","yes",1],
  ["mc-iphone17pm","apple","apple-19","iPhone 17 Pro Max | Battery Health 100% | 21 Cycle Count | 29 Days Used","200000","","","Used — 100% BH, 21 cycles, 29 days used","", "yes","yes",1],
  ["mc-iphone15pm-256","apple","apple-4","iPhone 15 Pro Max — 256GB | Genuine display changed","","256GB","","Used — genuine display changed","", "yes","yes",1],
  ["mc-iphone15plus","apple","apple-20","iPhone 15 Plus | Back panel changed","85000","","","Used — back panel changed","", "yes","yes",1],
  ["mc-iphone12pm","apple","apple-21","iPhone 12 Pro Max | Battery changed","45000","","","Used — battery changed","", "yes","yes",1],
  ["mc-iphone12pro","apple","apple-22","iPhone 12 Pro | Non-open set","49000","","","Non-open set","", "yes","yes",1],
  ["mc-iphone12","apple","apple-13","iPhone 12 | Display changed, battery serviced","","","","Used — display changed, battery serviced","", "yes","yes",1],
  ["mc-iphonexr","apple","apple-15","iPhone XR | Non-open set","25000","","","Non-open set","", "yes","yes",1]
];

function setupTabs_(ss) {
  Object.keys(SHEET_HEADERS).forEach(name => setupTab_(ss, name));
  applyBookingValidations_(ss, ss.getSheetByName("Bookings"));
  seedTab_(ss, "Brands", STARTER_BRANDS.map(([Brand_ID, Brand_Name]) => [Brand_ID, Brand_Name, "yes"]));
  const modelRows = [];
  const problemRows = [];
  const phoneRows = [];
  Object.keys(STARTER_MODELS).forEach(brandId => {
    STARTER_MODELS[brandId].forEach((modelName, index) => {
      const modelId = brandId + "-" + (index + 1);
      modelRows.push([modelId, brandId, modelName, "yes"]);
      phoneRows.push(["starter-" + modelId, brandId, modelId, modelName, "", "", "", "", "", "no", "yes", 0]);
      STARTER_REPAIRS.forEach(([id, problem, solution, time, min, max]) => {
        problemRows.push([modelId + "-" + id, modelId, problem, solution, time, min, max, "yes"]);
      });
    });
  });
  seedTab_(ss, "Models", modelRows);
  seedTab_(ss, "Phones", phoneRows.filter(row => false));
  seedTab_(ss, "Phones", ACTUAL_PHONE_STOCK);
  seedTab_(ss, "Problems", problemRows);
  seedTab_(ss, "Accessories", STARTER_ACCESSORIES.map(([id, category, name, description, price]) => [id, category, name, description, price, 0, "", "yes"]));
}
function setupTab_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, SHEET_HEADERS[name].length).setValues([SHEET_HEADERS[name]]);
    sh.setFrozenRows(1);
  } else {
    const existing = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0].map(v => String(v).trim());
    const missing = SHEET_HEADERS[name].filter(h => !existing.includes(h));
    if (missing.length) sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
  }
}
function seedTab_(ss, name, rows) {
  const sh = ss.getSheetByName(name);
  if (!sh || !rows.length) return;
  const lastRow = sh.getLastRow();
  const existingIds = lastRow > 1
    ? new Set(sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues().flat().map(v => String(v).trim()).filter(Boolean))
    : new Set();
  const missing = rows.filter(row => !existingIds.has(String(row[0]).trim()));
  if (missing.length) {
    sh.getRange(sh.getLastRow() + 1, 1, missing.length, missing[0].length).setValues(missing);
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
