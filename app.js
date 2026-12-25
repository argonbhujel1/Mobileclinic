/* Mobile Clinic: Google Sheets catalogue and on-site enquiry flows. */
const $ = id => document.getElementById(id);
const clean = v => String(v ?? "").trim();
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = v => clean(v).toLowerCase().replace(/[^a-z0-9]/g,"");
const active = v => !clean(v) || ["yes","true","1","active","available"].includes(clean(v).toLowerCase());
const available = p => {
  const qty = p.Stock_Qty ?? p.Stock ?? p.Quantity;
  if (qty !== undefined && qty !== "") return Number(qty) > 0;
  const v = p.In_Stock ?? p.Availability ?? p.Stock_Status;
  return ["yes","true","1","available","in stock"].includes(clean(v).toLowerCase());
};
const price = v => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g,""));
  return Number.isFinite(n) && n > 0 ? "Rs. " + n.toLocaleString("en-IN") : "Contact for price";
};
let catalog = {Brands:[],Models:[],Phones:[],Problems:[],Accessories:[],Team:[]};
let selectedProduct = null;
let selectedRepair = null;

async function api(payload) {
  const response = await fetch("/api/sheets", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok || data.ok !== true) throw new Error(data.error || "Could not save. Please try again.");
  return data;
}
async function loadSheets() {
  const response = await fetch("/api/sheets", {cache:"default"});
  const result = await response.json();
  if (!response.ok || result.ok !== true) throw new Error(result.error || "Google Sheets could not be reached.");
  catalog = {...catalog,...(result.data || {})};
}
function options(select, rows, valueKey, labelKey, placeholder) {
  if (!select) return;
  select.innerHTML = '<option value="">' + esc(placeholder) + '</option>' +
    rows.map(r=>'<option value="'+esc(r[valueKey])+'">'+esc(r[labelKey])+'</option>').join("");
  select.disabled = rows.length === 0;
}
function resetSelect(el, label) { if(el){el.innerHTML='<option value="">'+esc(label)+'</option>';el.disabled=true;} }
function initBrandSelects() {
  const brands = catalog.Brands.filter(b=>active(b.Active));
  options($("phoneBrand"),brands,"Brand_ID","Brand_Name","Select brand");
  options($("serviceBrand"),brands,"Brand_ID","Brand_Name","Select brand");
}
function renderPhones() {
  const grid=$("phoneGrid");
  if(!grid) return;
  // Display every active phone currently in stock. No brand/model dropdowns.
  const rows=catalog.Phones.filter(p=>active(p.Active) && available(p));
  if(!rows.length){grid.innerHTML='<div class="empty-catalog">No phones are currently listed in stock. Please check back soon.</div>';return;}
  grid.innerHTML=rows.map(p=>{
    const model=catalog.Models.find(m=>norm(m.Model_ID)===norm(p.Model_ID));
    const title=p.Title||p.Phone_Name||p.Product_Name||model?.Model_Name||"Mobile phone";
    const stock=available(p);
    return '<article class="product-card"><div class="product-image">'+(p.Image_URL?'<img src="'+esc(p.Image_URL)+'" alt="'+esc(title)+'" loading="lazy">':'<div class="product-placeholder">MOBILE CLINIC</div>')+'<span class="stock-tag">'+(stock?"IN STOCK":"OUT OF STOCK")+'</span></div><div class="product-info"><div class="product-brand">'+esc(p.Brand_Name||catalog.Brands.find(b=>norm(b.Brand_ID)===norm(p.Brand_ID))?.Brand_Name||"Mobile")+'</div><h3>'+esc(title)+'</h3><div class="product-meta">'+esc([p.RAM,p.Storage,p.Condition].filter(Boolean).join(" · "))+'</div><div class="product-price">'+price(p.Price_NPR)+'</div><div class="catalog-actions"><button type="button" class="product-ask" data-display-phone="'+esc(p.Phone_ID||p.Product_ID||p.Model_ID||title)+'">DISPLAY</button><button type="button" class="product-ask product-ask-primary" data-phone-enquiry="'+esc(p.Phone_ID||p.Product_ID||p.Model_ID||title)+'">KNOW MORE ↗</button></div></div></article>';
  }).join("");
}
function renderAccessories() {
  const grid=document.querySelector(".accessory-grid");
  if(!grid) return;
  const rows=catalog.Accessories.filter(p=>active(p.Active));
  if(!rows.length) {
    grid.innerHTML='<div class="empty-catalog">Accessories will appear here when they are added to the Accessories tab in Google Sheets.</div>';
    return;
  }
  grid.innerHTML=rows.map(p=>{
    const title=p.Product_Name||p.Title||"Accessory";
    const stock=available(p);
    return '<article class="accessory-card"><div class="accessory-product-image">'+(p.Image_URL?'<img src="'+esc(p.Image_URL)+'" alt="'+esc(title)+'" loading="lazy">':'<div class="product-placeholder">MOBILE CLINIC</div>')+'<span class="stock-tag">'+(stock?"IN STOCK":"OUT OF STOCK")+'</span></div><div><span>'+esc(p.Category||"ACCESSORY")+'</span><h3>'+esc(title)+'</h3><p class="accessory-price">'+price(p.Price_NPR)+'</p><div class="catalog-actions"><button type="button" class="product-ask" data-display-accessory="'+esc(p.Accessory_ID||title)+'">DISPLAY</button><button type="button" class="product-ask product-ask-primary" data-accessory-enquiry="'+esc(p.Accessory_ID||title)+'">KNOW MORE ↗</button></div></div></article>';
  }).join("");
}
function renderRepairFinder() {
  const brand=$("serviceBrand"), model=$("serviceModel"), problem=$("serviceProblem");
  if(!brand||!model||!problem)return;
  brand.addEventListener("change",()=>{
    const rows=catalog.Models.filter(m=>active(m.Active)&&norm(m.Brand_ID)===norm(brand.value));
    options(model,rows,"Model_ID","Model_Name","Select model");resetSelect(problem,"Select problem");
    selectedRepair=null;
    const result=$("repairResult");if(result){result.className="repair-result empty-result";result.innerHTML='<span class="result-spark">✳</span><p>Now choose your phone model and problem.</p>';}
  });
  model.addEventListener("change",()=>{
    const rows=catalog.Problems.filter(p=>active(p.Active)&&norm(p.Model_ID)===norm(model.value));
    options(problem,rows,"Problem_ID","Problem_Name","Select problem");
    selectedRepair=null;
    const result=$("repairResult");if(result){result.className="repair-result empty-result";result.innerHTML='<span class="result-spark">✳</span><p>Select the issue you are experiencing.</p>';}
  });
  problem.addEventListener("change",()=>{
    const p=catalog.Problems.find(x=>norm(x.Problem_ID)===norm(problem.value));
    const m=catalog.Models.find(x=>norm(x.Model_ID)===norm(model.value));
    const b=catalog.Brands.find(x=>norm(x.Brand_ID)===norm(brand.value));
    if(!p)return;
    selectedRepair={brand:b?.Brand_Name||"",model:m?.Model_Name||"",problem:p.Problem_Name,estimatedTime:p.Estimated_Time||"",estimatedCharge:charge(p)};
    const result=$("repairResult");
    if(result){
      result.className="repair-result";
      result.innerHTML='<div class="repair-detail"><div><small>PROBLEM & SOLUTION</small><b>'+esc(p.Problem_Name)+'</b><p class="solution-copy">'+esc(p.Solution_Description||"Our technician will inspect your device and recommend the right repair.")+'</p></div><div><small>ESTIMATED TIME</small><b>'+esc(p.Estimated_Time||"Confirm at shop")+'</b></div><div><small>ESTIMATED CHARGE</small><b class="repair-price">'+esc(charge(p))+'</b></div><button type="button" class="repair-request-button" id="requestRepair">REQUEST REPAIR ↗</button></div>';
      $("requestRepair").addEventListener("click",()=>openForm("repair"));
    }
  });
}
function charge(p) {
  const min=Number(p.Min_Charge_NPR),max=Number(p.Max_Charge_NPR);
  if(min&&max&&min!==max)return price(min)+" – "+price(max);
  return price(min||max);
}
function injectModal() {
  if($("mcModal"))return;
  document.body.insertAdjacentHTML("beforeend",'<div class="mc-modal" id="mcModal" aria-hidden="true"><div class="mc-modal-backdrop" data-close-modal></div><section class="mc-modal-panel" role="dialog" aria-modal="true" aria-labelledby="mcModalTitle"><button class="mc-modal-close" type="button" data-close-modal aria-label="Close">×</button><div id="mcModalContent"></div></section></div>');
  document.addEventListener("click",e=>{if(e.target.closest("[data-close-modal]"))closeModal();});
}
function openModal(html) {
  injectModal();$("mcModalContent").innerHTML=html;$("mcModal").classList.add("open");$("mcModal").setAttribute("aria-hidden","false");document.body.classList.add("modal-open");
}
function closeModal() {
  const modal=$("mcModal");if(!modal)return;
  modal.classList.remove("open");modal.setAttribute("aria-hidden","true");document.body.classList.remove("modal-open");
}
function productDetails(p,type) {
  const title=p.Title||p.Phone_Name||p.Product_Name||"Product";
  const img=p.Image_URL?'<img class="modal-product-image" src="'+esc(p.Image_URL)+'" alt="'+esc(title)+'">':'';
  const stock=available(p);
  openModal('<div class="modal-kicker">'+(type==="phone"?"PHONE DETAILS":"ACCESSORY DETAILS")+'</div><h2 id="mcModalTitle">'+esc(title)+'</h2>'+img+'<div class="modal-detail-grid"><div><small>PRICE</small><b>'+price(p.Price_NPR)+'</b></div><div><small>STOCK</small><b>'+(stock?"Available":"Currently unavailable")+'</b></div></div><p>'+esc(p.Description||p.Specifications||"Contact Mobile Clinic for product specifications and availability.")+'</p><button type="button" class="button button-lime modal-wide" id="modalKnowMore">Know more / Enquire ↗</button>');
  $("modalKnowMore").addEventListener("click",()=>openProductForm(p,type));
}
function openProductForm(p,type) {
  selectedProduct={...p,_type:type};
  const title=p.Title||p.Phone_Name||p.Product_Name||"Product";
  const action=type==="phone"?"phone_enquiry":"accessory_enquiry";
  openModal('<div class="modal-kicker">'+(type==="phone"?"PHONE ENQUIRY":"ACCESSORY ENQUIRY")+'</div><h2 id="mcModalTitle">Interested in '+esc(title)+'?</h2><p>Leave your contact details. Our team will get back to you.</p><form id="productForm" class="mc-form"><label>Full name<input name="name" required autocomplete="name" placeholder="Your name"></label><label>Phone number<input name="phone" required inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX"></label><label>Message<textarea name="message" rows="3" placeholder="Ask about price, stock, colour or details"></textarea></label><button class="button button-lime modal-wide" type="submit">Submit enquiry ↗</button><p class="mc-form-status" id="mcFormStatus">Your enquiry will be saved to Google Sheets.</p></form>');
  $("productForm").addEventListener("submit",async e=>{
    e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=form.querySelector("button[type=submit]"),status=$("mcFormStatus");btn.disabled=true;status.textContent="Saving enquiry…";
    try{
      await api({action,name:clean(fd.get("name")),phone:clean(fd.get("phone")),productId:p.Phone_ID||p.Accessory_ID||p.Product_ID||p.Model_ID||"",productName:title,price:p.Price_NPR||"",message:clean(fd.get("message"))});
      status.textContent="Thank you! Your enquiry has been saved. Mobile Clinic will contact you soon.";status.classList.add("success");form.reset();btn.textContent="Submitted ✓";
    }catch(err){status.textContent=err.message;btn.disabled=false;}
  });
}
async function imageToDataURL(file) {
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",0.68);
}
function openRepairForm() {
  if(!selectedRepair)return;
  openModal('<div class="modal-kicker">MOBILE CLINIC · SERVICE BOOKING</div><h2 id="mcModalTitle">Book a technician visit</h2><p>'+esc(selectedRepair.brand+" "+selectedRepair.model+" · "+selectedRepair.problem)+'</p><form id="repairForm" class="mc-form"><label>Full name<input name="name" required autocomplete="name" placeholder="Your name"></label><label>Phone number<input name="phone" required inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX"></label><label>Service type<select name="serviceMode" required><option value="Home visit">Home visit — technician comes to you</option><option value="At Mobile Clinic">Visit Mobile Clinic</option></select></label><label>Service address / area<input name="address" required placeholder="Tole, landmark, Urlabari"></label><div class="location-row"><button type="button" class="button button-outline" id="getBookingLocation">Use my current location ↗</button><span id="bookingLocationStatus" class="field-hint" aria-live="polite">Allow location access to share your GPS location.</span></div><input type="hidden" name="latitude"><input type="hidden" name="longitude"><input type="hidden" name="mapsUrl"><label>Choose technician<select name="technician" id="bookingTechnician"><option value="">Any available technician</option></select></label><label>Preferred date<input name="preferredDate" type="date" min="'+new Date().toISOString().slice(0,10)+'" required></label><label>Preferred time<select name="preferredTime" required><option value="">Choose a time</option><option>Morning (9 AM–12 PM)</option><option>Afternoon (12 PM–3 PM)</option><option>Evening (3 PM–6 PM)</option></select></label><label>Additional details<textarea name="description" rows="3" placeholder="Describe the issue or access instructions"></textarea></label><label>Problem photos <span class="field-hint">(Optional · up to 2 images)</span><input type="file" name="photos" accept="image/*" multiple></label><p class="field-hint">Mobile Clinic assigns a technician after reviewing the repair. Home visits are confirmed based on the work and location.</p><button class="button button-lime modal-wide" type="submit">Confirm booking request ↗</button><p class="mc-form-status" id="mcFormStatus">You will receive a Booking ID after submission.</p></form>');
  const bookingForm=$("repairForm");
  const techSelect=$("bookingTechnician");
  if(techSelect){
    const technicians=(catalog.Team||[]).filter(m=>active(m.Active)&&/technician|repair|engineer/i.test(m.Role||""));
    techSelect.innerHTML='<option value="">Any available technician</option>'+technicians.map(m=>'<option value="'+esc(m.Name)+'">'+esc(m.Name)+(m.Role?' — '+esc(m.Role):'')+'</option>').join("");
  }
  const requestBookingLocation=()=>{
    const locationStatus=$("bookingLocationStatus");
    if(!navigator.geolocation){locationStatus.textContent="Location is not supported by this browser. Enter your address manually.";return;}
    locationStatus.textContent="Requesting location permission…";
    navigator.geolocation.getCurrentPosition(position=>{
      const lat=position.coords.latitude,lon=position.coords.longitude;
      bookingForm.elements.latitude.value=lat;bookingForm.elements.longitude.value=lon;
      bookingForm.elements.mapsUrl.value="https://www.google.com/maps?q="+lat+","+lon;
      locationStatus.textContent="Location added ✓ ("+lat.toFixed(5)+", "+lon.toFixed(5)+")";
    },error=>{
      locationStatus.textContent=error.code===1?"Location permission denied. You can still enter your address manually.":"Could not get location. Please enter your address manually.";
    },{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
  };
  $("getBookingLocation")?.addEventListener("click",requestBookingLocation);
  // The booking form is opened by a customer click, so request GPS permission immediately.
  requestBookingLocation();
  $("repairForm").addEventListener("submit",async e=>{
    e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=form.querySelector("button[type=submit]"),status=$("mcFormStatus");btn.disabled=true;status.textContent="Submitting your booking…";
    try{
      const photos=[];for(const file of Array.from(form.querySelector('input[name="photos"]').files||[]).slice(0,2)){if(file.type.startsWith("image/"))photos.push({mimeType:"image/jpeg",data:await imageToDataURL(file)});}
      const result=await api({action:"booking_request",name:clean(fd.get("name")),phone:clean(fd.get("phone")),brand:selectedRepair.brand,model:selectedRepair.model,problem:selectedRepair.problem,description:clean(fd.get("description")),estimatedTime:selectedRepair.estimatedTime,estimatedCharge:selectedRepair.estimatedCharge,serviceMode:clean(fd.get("serviceMode")),address:clean(fd.get("address")),latitude:clean(fd.get("latitude")),longitude:clean(fd.get("longitude")),mapsUrl:clean(fd.get("mapsUrl")),technician:clean(fd.get("technician")),preferredDate:clean(fd.get("preferredDate")),preferredTime:clean(fd.get("preferredTime")),photos});
      status.innerHTML="Booking received! Your Booking ID is <strong>"+esc(result.bookingId||"")+"</strong>. Save it to track updates.";status.classList.add("success");form.reset();btn.textContent="Booking submitted ✓";
    }catch(err){status.textContent=err.message;btn.disabled=false;}
  });
}
function openForm(type) {if(type==="repair")openRepairForm();}
function bindCatalogActions() {
  document.addEventListener("click",e=>{
    const phone=e.target.closest("[data-display-phone]"), phoneEnquiry=e.target.closest("[data-phone-enquiry]");
    const accessory=e.target.closest("[data-display-accessory]"), accessoryEnquiry=e.target.closest("[data-accessory-enquiry]");
    if(phone){const p=catalog.Phones.find(x=>String(x.Phone_ID||x.Product_ID||x.Model_ID||x.Title||x.Phone_Name)===phone.dataset.displayPhone);if(p)productDetails(p,"phone");}
    if(phoneEnquiry){const p=catalog.Phones.find(x=>String(x.Phone_ID||x.Product_ID||x.Model_ID||x.Title||x.Phone_Name)===phoneEnquiry.dataset.phoneEnquiry);if(p)openProductForm(p,"phone");}
    if(accessory){const p=catalog.Accessories.find(x=>String(x.Accessory_ID||x.Product_Name||x.Title)===accessory.dataset.displayAccessory);if(p)productDetails(p,"accessory");}
    if(accessoryEnquiry){const p=catalog.Accessories.find(x=>String(x.Accessory_ID||x.Product_Name||x.Title)===accessoryEnquiry.dataset.accessoryEnquiry);if(p)openProductForm(p,"accessory");}
  });
}
function bindPhoneFilters() {
  const brand=$("phoneBrand"),model=$("phoneModel");if(!brand||!model)return;
  brand.addEventListener("change",()=>{options(model,catalog.Models.filter(m=>active(m.Active)&&norm(m.Brand_ID)===norm(brand.value)),"Model_ID","Model_Name","Select model");renderPhones();});
  model.addEventListener("change",renderPhones);
}
async function bindGeneralEnquiry() {
  const form=$("enquiryForm");if(!form)return;
  form.addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(form),btn=form.querySelector('button[type="submit"]'),note=$("formNote");
    btn.disabled=true;if(note)note.textContent="Saving enquiry…";
    try{await api({action:"enquiry",name:clean(fd.get("name")),phone:clean(fd.get("phone")),type:clean(fd.get("type")),message:clean(fd.get("message"))});form.reset();if(note){note.textContent="Enquiry saved successfully. Our team will contact you soon.";note.classList.add("success");}}
    catch(err){if(note)note.textContent=err.message;}
    finally{btn.disabled=false;btn.innerHTML='Send enquiry <span>↗</span>';}
  });
}
async function loadTeam() {
  const grid=$("teamGrid");if(!grid)return;
  const rows=(catalog.Team||[]).filter(m=>active(m.Active)).sort((a,b)=>(Number(a.Display_Order)||999)-(Number(b.Display_Order)||999));
  if(!rows.length){grid.innerHTML='<div class="team-empty"><b>Meet the people behind Mobile Clinic</b><p>Team profiles will appear here soon.</p></div>';return;}
  grid.innerHTML=rows.map(m=>'<article class="team-card"><div class="team-photo">'+(m.Photo_URL?'<img src="'+esc(m.Photo_URL)+'" alt="'+esc(m.Name)+'">':'<span class="team-initial">'+esc((m.Name||"M").charAt(0))+'</span>')+'</div><div class="team-info"><span class="team-role">'+esc(m.Role||"Team")+'</span><h3>'+esc(m.Name||"Mobile Clinic")+'</h3><p>'+esc(m.Bio||"")+'</p></div></article>').join("");
}
async function trackBooking(id) {
  const status=$("bookingTrackStatus");if(!status)return;status.textContent="Checking booking…";
  try{const response=await fetch("/api/sheets?action=booking&id="+encodeURIComponent(id.trim()),{cache:"no-store"});const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||"Booking not found.");const b=data.booking;
    status.innerHTML='<div class="booking-status-card"><small>BOOKING '+esc(b.Booking_ID)+'</small><h3>'+esc(b.Status||"Pending")+'</h3><p>'+esc([b.Brand,b.Model,b.Problem].filter(Boolean).join(" · "))+'</p><p><b>Visit:</b> '+esc([b.Service_Mode,b.Preferred_Date,b.Preferred_Time].filter(Boolean).join(" · "))+'</p><p><b>Technician:</b> '+esc(b.Technician||"Being assigned")+'</p><p>'+esc(b.Status_Note||"Our team will contact you to confirm.")+'</p></div>';
  }catch(err){status.textContent=err.message;}
}
function setupBookingTracker() {
  const section=document.querySelector(".contact-section");if(!section||$("bookingTracker"))return;
  const wrap=document.createElement("section");wrap.id="bookingTracker";wrap.className="booking-tracker";
  wrap.innerHTML='<div><div class="eyebrow"><span class="eyebrow-line"></span> BOOKING UPDATES</div><h2>Track your <span>booking.</span></h2><p>Enter the Booking ID you received after submitting a service request.</p></div><form id="bookingTrackForm" class="mc-form"><label>Booking ID<input id="bookingTrackerInput" name="bookingId" required placeholder="MC-YYYYMMDD-HHMMSS-123"></label><button class="button button-lime" type="submit">Track booking ↗</button><p id="bookingTrackStatus" aria-live="polite"></p></form>';
  section.parentNode.insertBefore(wrap,section);$("bookingTrackForm").addEventListener("submit",e=>{e.preventDefault();trackBooking($("bookingTrackerInput").value);});
}

function setupNavigation() {
  $("menuToggle")?.addEventListener("click",()=>{const open=$("mainNav")?.classList.toggle("open");$("menuToggle").setAttribute("aria-expanded",String(!!open));});
  document.querySelectorAll("#mainNav a").forEach(a=>a.addEventListener("click",()=>$("mainNav")?.classList.remove("open")));
  if($("year"))$("year").textContent=new Date().getFullYear();
}
async function init() {
  setupNavigation();setupBookingTracker();injectModal();bindCatalogActions();bindPhoneFilters();renderRepairFinder();bindGeneralEnquiry();
  try{
    await loadSheets();initBrandSelects();
    renderPhones();
    renderAccessories();loadTeam();
    if($("phoneNote"))$("phoneNote").textContent="Prices and stock are managed by Mobile Clinic through Google Sheets.";
  }catch(err){
    if($("phoneNote"))$("phoneNote").textContent="Live catalogue is temporarily unavailable. Please try again later.";
    if($("phoneGrid"))$("phoneGrid").innerHTML='<div class="empty-catalog">Unable to load the catalogue at the moment.</div>';
  }
}
document.addEventListener("DOMContentLoaded",init);
setInterval(()=>{if(!document.hidden)loadSheets().then(()=>{renderAccessories();renderPhones();}).catch(()=>{});},60000);
