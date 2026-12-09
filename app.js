/* Google Sheets powered catalogue. Publish the spreadsheet to the web, then set SHEET_ID. */
const SHEET_ID = "1DEWQ8MJW4BuJ19cywn54gWsOhMveri_tBRB-8VfPLY0";
const SHEET_WRITE_URL = "https://script.google.com/macros/s/AKfycbwKwiFFSNiRuaZYu4Mv0TgcsUaSwYQ4TD9ABfDzWbaPjG-N8xo-cHzX_Ec3fSAGgoJy3w/exec";
const CONTACT_EMAIL = "Bishal2014nir@gmail.com";
const WHATSAPP_NUMBER = "9779819378583";
let phones=[],brands=[],models=[],problems=[];

// Starter model and repair directory. Shop stock and exact quotes must be confirmed with Mobile Clinic.
const STARTER_BRANDS = [
  ["apple","Apple"],["samsung","Samsung"],["redmi","Xiaomi / Redmi"],["poco","POCO"],["oppo","OPPO"],["vivo","vivo"],["realme","realme"],["oneplus","OnePlus"],["google","Google Pixel"],["tecno","TECNO"],["infinix","Infinix"],["motorola","Motorola"],["nokia","Nokia"]
];
const STARTER_MODELS = {
  apple:["iPhone 16 Pro Max","iPhone 16 Pro","iPhone 16","iPhone 15 Pro Max","iPhone 15 Pro","iPhone 15","iPhone 14 Pro Max","iPhone 14 Pro","iPhone 14","iPhone 13 Pro Max","iPhone 13 Pro","iPhone 13","iPhone 12","iPhone 11","iPhone XR","iPhone XS Max","iPhone X","iPhone 8 Plus"],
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
  ["display","Screen / display damaged","Screen inspection and compatible display replacement.","1–3 hours",1800,18000],
  ["battery","Battery drains fast / swollen","Battery health check and battery replacement if required.","1–2 hours",1200,6500],
  ["charging","Not charging / loose charging port","Check cable, charging board and port; clean or replace faulty part.","1–3 hours",500,4500],
  ["water","Water or liquid damage","Power-off inspection, internal cleaning and board diagnostics. Recovery is not guaranteed.","Same day–2 days",800,8000],
  ["speaker","Speaker has no sound","Audio diagnostics and speaker mesh cleaning or module replacement.","1–2 hours",500,3500],
  ["mic","Microphone not working","Microphone and sub-board diagnostics, cleaning or replacement.","1–2 hours",500,3000],
  ["camera","Camera blurry / not opening","Camera lens and module inspection; replace faulty camera if needed.","1–2 hours",800,7000],
  ["software","Hanging / bootloop / software issue","Software diagnostics, supported update or system recovery. Data may be affected; confirm before service.","1–4 hours",500,2500],
  ["network","SIM / network / Wi-Fi issue","SIM, antenna and network diagnostics; hardware repair only if needed.","1–3 hours",500,5000],
  ["buttons","Power or volume button not working","Button flex and switch inspection, cleaning or replacement.","1–2 hours",500,3000],
  ["backglass","Back glass / body damaged","Frame and back-cover inspection and replacement where parts are available.","2–4 hours",1500,8000]
];
function buildStarterDirectory(){
  brands=STARTER_BRANDS.map(([Brand_ID,Brand_Name])=>({Brand_ID,Brand_Name,Active:"yes"}));
  models=[];problems=[];
  for(const [brandId,names] of Object.entries(STARTER_MODELS)){
    names.forEach((name,index)=>{
      const Model_ID=brandId+"-"+(index+1);
      models.push({Model_ID,Brand_ID:brandId,Model_Name:name,Active:"yes"});
      STARTER_REPAIRS.forEach(([id,Problem_Name,Solution_Description,Estimated_Time,Min_Charge_NPR,Max_Charge_NPR])=>{
        problems.push({Problem_ID:Model_ID+"-"+id,Model_ID,Problem_Name,Solution_Description,Estimated_Time,Min_Charge_NPR,Max_Charge_NPR,Active:"yes"});
      });
    });
  }
}

const $=id=>document.getElementById(id);
const clean=v=>String(v??"").trim();
const truthy=v=>["true","yes","1","available","in stock"].includes(clean(v).toLowerCase());
const isActive=v=>!clean(v)||truthy(v);
const norm=v=>clean(v).toLowerCase().replace(/[^a-z0-9]/g,"");
const money=v=>{const n=Number(String(v??"").replace(/[^\d.]/g,""));return Number.isFinite(n)&&n>0?"Rs. "+n.toLocaleString("en-IN"):"Contact for price"};
function parseCSV(text){const rows=[];let row=[],cell="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i],next=text[i+1];if(c==='"'&&quoted&&next==='"'){cell+='"';i++}else if(c==='"')quoted=!quoted;else if(c===","&&!quoted){row.push(cell);cell=""}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&next==="\n")i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell=""}else cell+=c}row.push(cell);if(row.some(v=>v.trim()))rows.push(row);if(!rows.length)return[];const headers=rows.shift().map(h=>h.trim().replace(/^\uFEFF/,""));return rows.map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??""])))}
async function readSheet(tab){const response=await fetch("/api/sheets?tab="+encodeURIComponent(tab)+"&_="+Date.now(),{cache:"no-store"});if(!response.ok)throw new Error("Unable to load "+tab);const result=await response.json();if(!result.ok)throw new Error(result.error||"Unable to load "+tab);return Array.isArray(result.data?.[tab])?result.data[tab]:[]}
function escapeHTML(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function setOptions(select,rows,valueKey,labelKey,placeholder){select.innerHTML='<option value="">'+placeholder+'</option>'+rows.map(r=>'<option value="'+escapeHTML(clean(r[valueKey]))+'">'+escapeHTML(clean(r[labelKey]))+'</option>').join("");select.disabled=rows.length===0}
function renderBrands(){const active=brands.filter(b=>truthy(b.Active));const options=active.map(b=>'<option value="'+escapeHTML(clean(b.Brand_ID))+'">'+escapeHTML(clean(b.Brand_Name))+'</option>').join("");$("phoneBrand").innerHTML='<option value="">Select brand</option>'+options;$("serviceBrand").innerHTML='<option value="">Select brand</option>'+options;$("phoneBrand").disabled=active.length===0;$("serviceBrand").disabled=active.length===0;resetSelect($("phoneModel"),"Select model")}
const PHONE_IMAGE_SET=[
  "https://images.unsplash.com/photo-1511709268805-4e5f4b2c3f5a?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1512499617640-c74ae3a79d37?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?auto=format&fit=crop&w=900&q=85"
];
function phoneImageFor(key){const value=norm(key);let hash=0;for(let i=0;i<value.length;i++)hash=(hash*31+value.charCodeAt(i))>>>0;return PHONE_IMAGE_SET[hash%PHONE_IMAGE_SET.length]}
function phoneImageFallback(){const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#e8f7ff"/><stop offset="1" stop-color="#c7eaff"/></linearGradient><linearGradient id="phone" x2="1" y2="1"><stop stop-color="#173d70"/><stop offset="1" stop-color="#07182e"/></linearGradient></defs><rect width="640" height="480" fill="url(#bg)"/><circle cx="320" cy="240" r="170" fill="#fff" opacity=".45"/><rect x="235" y="35" width="170" height="410" rx="30" fill="url(#phone)" stroke="#12bce5" stroke-width="8"/><rect x="248" y="57" width="144" height="355" rx="18" fill="#f4fbff"/><rect x="288" y="67" width="64" height="8" rx="4" fill="#173d70"/><circle cx="320" cy="430" r="7" fill="#12bce5"/><path d="M275 210h90M320 165v90" stroke="#12bce5" stroke-width="8" stroke-linecap="round"/><text x="320" y="300" text-anchor="middle" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#173d70">MOBILE</text><text x="320" y="328" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" fill="#173d70">CLINIC</text></svg>';return 'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svg)}
function handlePhoneImageError(img){if(img.dataset.fallbackApplied)return;img.dataset.fallbackApplied='1';img.src=phoneImageFallback();img.classList.add('phone-image-fallback')}
function renderPhones(){
  const modelId=clean($("phoneModel").value);
  if(!modelId){$("phoneGrid").innerHTML='<div class="empty-catalog">Select a brand, then choose your phone model to view details.</div>';return}
  const model=models.find(m=>norm(m.Model_ID)===norm(modelId));
  const modelName=clean(model?.Model_Name)||"Selected phone";
  const brand=brands.find(b=>norm(b.Brand_ID)===norm(model?.Brand_ID));
  const brandName=clean(brand?.Brand_Name)||"Mobile";
  const targetName=norm(modelName),targetId=norm(modelId);
  const matches=phones.filter(p=>{
    if(!isActive(p.Active))return false;
    const ids=[p.Model_ID,p.Model_Id,p.ModelID,p.Phone_Model_ID,p.PhoneModelID].map(norm).filter(Boolean);
    const names=[p.Phone_Name,p.PhoneName,p.Model_Name,p.ModelName,p.Title,p.Phone_Model,p.PhoneModel,p.Model,p.Product_Name,p.ProductName].map(norm).filter(Boolean);
    return ids.includes(targetId)||names.some(n=>n&&(n===targetName||n.includes(targetName)||targetName.includes(n)));
  });
  if(!matches.length){
    const message="Hi Mobile Clinic, please confirm availability, price and condition for "+brandName+" "+modelName+".";
    const image=phoneImageFor(brandName+" "+modelName);
    $("phoneGrid").innerHTML='<article class="product-card model-enquiry-card"><div class="product-image"><img src="'+image+'" alt="'+escapeHTML(brandName+" "+modelName+" phone")+'" loading="lazy" onerror="handlePhoneImageError(this)"><span class="stock-tag">CHECK AVAILABILITY</span></div><div class="product-info"><div class="product-brand">'+escapeHTML(brandName)+'</div><h3>'+escapeHTML(modelName)+'</h3><div class="product-meta">Illustrative device image · Stock confirmed by our team</div><div class="product-price">Contact for price</div><a class="product-ask" href="https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent(message)+'" target="_blank" rel="noreferrer">CHECK PRICE & STOCK ↗</a></div></article>';
    return;
  }
  $("phoneGrid").innerHTML=matches.map(p=>{
    const productBrand=brands.find(b=>norm(b.Brand_ID)===norm(p.Brand_ID)),title=p.Phone_Name||p.PhoneName||p.Title||p.Model_Name||p.ModelName||modelName;
    const image=clean(p.Image_URL)||phoneImageFor((productBrand?.Brand_Name||brandName)+" "+title),available=truthy(p.In_Stock);
    return '<article class="product-card"><div class="product-image"><img src="'+escapeHTML(image)+'" alt="'+escapeHTML(title)+'" loading="lazy" onerror="handlePhoneImageError(this)"><span class="stock-tag">'+(available?"AVAILABLE":"CHECK AVAILABILITY")+'</span></div><div class="product-info"><div class="product-brand">'+escapeHTML(productBrand?.Brand_Name||p.Brand_Name||p.Brand_ID||brandName)+'</div><h3>'+escapeHTML(title)+'</h3><div class="product-meta">'+escapeHTML([p.Storage,p.RAM,p.Condition].filter(Boolean).join(" · "))+'</div><div class="product-price">'+money(p.Price_NPR)+'</div><a class="product-ask" href="https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent("Hi Mobile Clinic, I am interested in "+title+". Please confirm availability.")+'" target="_blank" rel="noreferrer">ASK ABOUT THIS PHONE ↗</a></div></article>';
  }).join("");
}

async function loadTeam(){
  const grid=document.getElementById("teamGrid");
  if(!grid)return;
  grid.innerHTML='<p class="team-loading">Loading our team…</p>';
  try{
    const rows=await readSheet("Team");
    const members=rows.filter(m=>isActive(m.Active)).sort((x,y)=>(Number(x.Display_Order)||999)-(Number(y.Display_Order)||999));
    if(!members.length){grid.innerHTML='<div class="team-empty"><b>Meet the people behind Mobile Clinic</b><p>Our owner and team profiles will appear here soon.</p></div>';return;}
    grid.innerHTML=members.map(m=>{
      const name=clean(m.Name)||"Mobile Clinic Team";
      const role=clean(m.Role)||"Team Member";
      const photo=clean(m.Photo_URL);
      const bio=clean(m.Bio);
      const image=photo?'<img src="'+escapeHTML(photo)+'" alt="'+escapeHTML(name)+'" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest(\'.team-photo\').classList.add(\'no-photo\');this.remove()">':'<span class="team-initial">'+escapeHTML(name.charAt(0).toUpperCase())+'</span>';
      return '<article class="team-card"><div class="team-photo">'+image+'</div><div class="team-info"><span class="team-role">'+escapeHTML(role)+'</span><h3>'+escapeHTML(name)+'</h3>'+(bio?'<p>'+escapeHTML(bio)+'</p>':'')+'</div></article>';
    }).join("");
  }catch(error){grid.innerHTML='<div class="team-empty"><b>Our team</b><p>Team profiles are being updated. Please check back soon.</p></div>';}
}
function resetSelect(select,placeholder){select.innerHTML='<option value="">'+placeholder+'</option>';select.disabled=true}
function showRepair(){const modelId=$("serviceModel").value,problemId=$("serviceProblem").value,p=problems.find(x=>x.Problem_ID===problemId&&x.Model_ID===modelId);if(!p){$("repairResult").className="repair-result empty-result";$("repairResult").innerHTML='<span class="result-spark">✳</span><p>Select your brand, model and problem to see repair details.</p>';return}const charge=p.Min_Charge_NPR||p.Max_Charge_NPR?(p.Min_Charge_NPR&&p.Max_Charge_NPR&&p.Min_Charge_NPR!==p.Max_Charge_NPR?money(p.Min_Charge_NPR)+" – "+money(p.Max_Charge_NPR):money(p.Min_Charge_NPR||p.Max_Charge_NPR)):"Contact for quote",model=models.find(m=>m.Model_ID===modelId),message="Hi Mobile Clinic, I need help with "+(model?.Model_Name||modelId)+" — "+p.Problem_Name+". Please confirm the estimate.";$("repairResult").className="repair-result";$("repairResult").innerHTML='<div class="repair-detail"><div><small>PROBLEM & SOLUTION</small><b>'+escapeHTML(p.Problem_Name)+'</b><p class="solution-copy">'+escapeHTML(p.Solution_Description||"Our technician will inspect your device and recommend the right repair.")+'</p></div><div><small>ESTIMATED TIME</small><b>'+escapeHTML(p.Estimated_Time||"Confirm at shop")+'</b></div><div><small>ESTIMATED CHARGE</small><b class="repair-price">'+escapeHTML(charge)+'</b></div><a href="https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent(message)+'" target="_blank" rel="noreferrer">ASK / BOOK ↗</a></div>'}
async function loadCatalogue(){
  const selected={phoneBrand:$("phoneBrand").value,phoneModel:$("phoneModel").value,serviceBrand:$("serviceBrand").value,serviceModel:$("serviceModel").value,serviceProblem:$("serviceProblem").value};
  try{
    const [sheetBrands,sheetModels,sheetPhones,sheetProblems]=await Promise.all([
      readSheet("Brands").catch(()=>[]),readSheet("Models").catch(()=>[]),readSheet("Phones").catch(()=>[]),readSheet("Problems").catch(()=>[])
    ]);
    buildStarterDirectory();
    if(sheetBrands.length&&sheetModels.length){brands=sheetBrands;models=sheetModels;}
    if(sheetPhones.length) phones=sheetPhones; else phones=[];
    if(sheetProblems.length) problems=sheetProblems;
    renderBrands();
    const activeBrands=brands.filter(b=>isActive(b.Active));
    const activeModels=models.filter(m=>isActive(m.Active));
    if(activeBrands.some(b=>norm(b.Brand_ID)===norm(selected.phoneBrand))){
      $("phoneBrand").value=selected.phoneBrand;
    }
    const phoneBrandId=$("phoneBrand").value;
    setOptions($("phoneModel"),activeModels.filter(m=>norm(m.Brand_ID)===norm(phoneBrandId)),"Model_ID","Model_Name","Select model");
    if(activeModels.some(m=>norm(m.Model_ID)===norm(selected.phoneModel)&&norm(m.Brand_ID)===norm(phoneBrandId))) $("phoneModel").value=selected.phoneModel;
    if(activeBrands.some(b=>norm(b.Brand_ID)===norm(selected.serviceBrand))) $("serviceBrand").value=selected.serviceBrand;
    const serviceBrandId=$("serviceBrand").value;
    setOptions($("serviceModel"),activeModels.filter(m=>norm(m.Brand_ID)===norm(serviceBrandId)),"Model_ID","Model_Name","Select model");
    if(activeModels.some(m=>norm(m.Model_ID)===norm(selected.serviceModel)&&norm(m.Brand_ID)===norm(serviceBrandId))){
      $("serviceModel").value=selected.serviceModel;
      setOptions($("serviceProblem"),problems.filter(p=>norm(p.Model_ID)===norm(selected.serviceModel)&&isActive(p.Active)),"Problem_ID","Problem_Name","Select problem");
      if(problems.some(p=>norm(p.Problem_ID)===norm(selected.serviceProblem))) $("serviceProblem").value=selected.serviceProblem;
    }
    renderPhones();showRepair();
    $("phoneNote").textContent=phones.length?"Listed product details shown below. Contact us to confirm current stock.":"Phone model directory is available. Contact us to confirm current stock and price.";
  }catch(error){
    $("phoneNote").textContent="Phone directory could not be loaded. Please contact Mobile Clinic.";
    $("phoneGrid").innerHTML='<div class="empty-catalog">Please contact Mobile Clinic for phone availability.</div>';
  }
}
$("phoneBrand").addEventListener("change",()=>{const id=$("phoneBrand").value;setOptions($("phoneModel"),models.filter(m=>m.Brand_ID===id&&truthy(m.Active)),"Model_ID","Model_Name","Select model");renderPhones()});
$("phoneModel").addEventListener("change",renderPhones);
$("serviceBrand").addEventListener("change",()=>{const id=$("serviceBrand").value;setOptions($("serviceModel"),models.filter(m=>m.Brand_ID===id&&truthy(m.Active)),"Model_ID","Model_Name","Select model");resetSelect($("serviceProblem"),"Select problem");$("repairResult").className="repair-result empty-result";$("repairResult").innerHTML='<span class="result-spark">✳</span><p>Now choose your model and problem.</p>'});
$("serviceModel").addEventListener("change",()=>{const id=$("serviceModel").value;setOptions($("serviceProblem"),problems.filter(p=>p.Model_ID===id&&truthy(p.Active)),"Problem_ID","Problem_Name","Select problem");$("repairResult").className="repair-result empty-result";$("repairResult").innerHTML='<span class="result-spark">✳</span><p>Select the issue you are experiencing.</p>'});
$("serviceProblem").addEventListener("change",showRepair);
$("enquiryForm").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]'),d=new FormData(form),payload={name:clean(d.get("name")),phone:clean(d.get("phone")),type:clean(d.get("type")),message:clean(d.get("message"))};$("formNote").textContent="Saving your enquiry…";button.disabled=true;button.textContent="Saving…";try{const response=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,action:"enquiry"})});const result=await response.json().catch(()=>({}));if(!response.ok||result.ok!==true)throw new Error(result.error||"Google Sheets save failed. Please try again.");form.reset();$("formNote").textContent="Enquiry saved. Opening WhatsApp with your message…"; $("formNote").classList.add("success");const waText="Hi Mobile Clinic, my name is "+payload.name+". My phone number is "+payload.phone+". Enquiry: "+payload.type+". Message: "+(payload.message||"Please contact me with more details.")+". Please assist me.";window.location.href="https://wa.me/"+WHATSAPP_NUMBER+"?text="+encodeURIComponent(waText)}catch(error){$("formNote").textContent=error.message||"Could not save your enquiry. Please call or WhatsApp us.";$("formNote").classList.remove("success")}finally{button.disabled=false;button.innerHTML='Send enquiry <span>↗</span>'}});$("menuToggle").addEventListener("click",()=>{const open=$("mainNav").classList.toggle("open");$("menuToggle").setAttribute("aria-expanded",String(open))});
document.querySelectorAll("#mainNav a").forEach(a=>a.addEventListener("click",()=>$("mainNav").classList.remove("open")));
$("year").textContent=new Date().getFullYear();loadCatalogue();loadTeam();
// Refresh catalogue from Google Sheets every 60 seconds while the page is visible.
setInterval(()=>{if(!document.hidden){loadCatalogue();loadTeam()}},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)loadCatalogue()});
