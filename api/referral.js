const { createClient } = require("@libsql/client");
const crypto = require("node:crypto");
const webpush = require("web-push");
const nodemailer = require("nodemailer");

let client;
let schemaReady;
function db() {
  if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) throw new Error("Turso is not configured. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel Environment Variables.");
  if (!client) client = createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
  return client;
}
async function ensureSchema() {
  if (!schemaReady) schemaReady = (async () => {
    const d=db();
    await d.batch([
      "CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, source TEXT NOT NULL DEFAULT 'Common Bag QR', referred_by_coupon TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
      "CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY, referrer_id TEXT NOT NULL REFERENCES customers(id), status TEXT NOT NULL DEFAULT 'issued' CHECK(status IN ('issued','redeemed')), redeemed_customer_id TEXT, purchase_amount INTEGER, reward_amount INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, redeemed_at TEXT)",
      "CREATE TABLE IF NOT EXISTS rewards (id TEXT PRIMARY KEY, coupon_code TEXT NOT NULL UNIQUE REFERENCES coupons(code), referrer_id TEXT NOT NULL REFERENCES customers(id), referred_customer_id TEXT NOT NULL REFERENCES customers(id), purchase_amount INTEGER NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Pending Cash Payment' CHECK(status IN ('Pending Cash Payment','Paid')), paid_at TEXT, paid_by TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
      "CREATE TABLE IF NOT EXISTS push_subscriptions (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, subscription_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
      "CREATE TABLE IF NOT EXISTS customer_sessions (token_hash TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ],"write");
    const columns=await d.execute("PRAGMA table_info(customers)");
    const names=columns.rows.map(r=>r.name);
    if(!names.includes("email"))await d.execute("ALTER TABLE customers ADD COLUMN email TEXT");
    if(!names.includes("pin_hash"))await d.execute("ALTER TABLE customers ADD COLUMN pin_hash TEXT");
    if(!names.includes("requested_service"))await d.execute("ALTER TABLE customers ADD COLUMN requested_service TEXT");
    if(!names.includes("quoted_price"))await d.execute("ALTER TABLE customers ADD COLUMN quoted_price INTEGER");
    await d.execute("CREATE UNIQUE INDEX IF NOT EXISTS customers_email_unique ON customers(email) WHERE email IS NOT NULL");
  })().catch(e=>{schemaReady=null;throw e;});
  return schemaReady;
}
const clean=v=>String(v??"").trim().slice(0,120);
const phone=v=>String(v??"").replace(/\D/g,"").replace(/^977/,"").replace(/^0/,"");
const id=(prefix,n=12)=>prefix+"-"+crypto.randomBytes(16).toString("hex").slice(0,n).toUpperCase();
const rewardFor=n=>n>=3000?300:n>=2000?200:n>=1000?100:50;
const json=(res,status,obj)=>res.status(status).json(obj);
const hashPin=(pin,salt)=>crypto.scryptSync(pin,salt,64).toString("hex");
function verifyPin(pin,stored){if(!stored||!stored.includes(":"))return false;const [salt,hash]=stored.split(":");const actual=Buffer.from(hashPin(pin,salt),"hex"),expected=Buffer.from(hash,"hex");return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);}
async function customerFromSession(d,token){if(!token)return null;const tokenHash=crypto.createHash("sha256").update(String(token)).digest("hex");const found=await d.execute({sql:"SELECT c.id,c.name,c.phone,c.email FROM customer_sessions s JOIN customers c ON c.id=s.customer_id WHERE s.token_hash=? AND s.expires_at>CURRENT_TIMESTAMP",args:[tokenHash]});return found.rows[0]||null;}
async function sendCustomerPin(email,name,mobile,pin){
 const required=["MAIL_SERVER","MAIL_PORT","MAIL_USERNAME","MAIL_PASSWORD","MAIL_DEFAULT_SENDER"];const missing=required.filter(k=>!process.env[k]);if(missing.length)throw new Error("Missing email settings: "+missing.join(", "));
 const port=Number(process.env.MAIL_PORT)||587;const transporter=nodemailer.createTransport({host:process.env.MAIL_SERVER,port,secure:port===465,requireTLS:String(process.env.MAIL_USE_TLS||"true").toLowerCase()==="true",auth:{user:process.env.MAIL_USERNAME,pass:process.env.MAIL_PASSWORD}});
 await transporter.sendMail({from:process.env.MAIL_DEFAULT_SENDER,to:email,subject:"Your Mobile Clinic customer account PIN",text:"Hello "+name+",\n\nYour Mobile Clinic account is ready.\nMobile number: "+mobile+"\nCustomer PIN: "+pin+"\n\nSign in to your Mobile Clinic referral dashboard using your mobile number and this 6-digit PIN. Keep it private.\n\nMobile Clinic"});
}
async function sendWhatsAppTemplate(to,templateName,parameters){
 const required=["WA_ACCESS_TOKEN","WA_PHONE_NUMBER_ID","WA_GRAPH_API_VERSION"];
 const missing=required.filter(k=>!process.env[k]);
 if(missing.length||!templateName)return {sent:false,reason:"not_configured"};
 const recipient=String(to||"").replace(/\D/g,"").replace(/^0/,"");
 const e164=recipient.startsWith("977")?recipient:"977"+recipient;
 if(!/^977[0-9]{9,10}$/.test(e164))return {sent:false,reason:"invalid_recipient"};
 const response=await fetch("https://graph.facebook.com/"+process.env.WA_GRAPH_API_VERSION+"/"+process.env.WA_PHONE_NUMBER_ID+"/messages",{
  method:"POST",headers:{"Authorization":"Bearer "+process.env.WA_ACCESS_TOKEN,"Content-Type":"application/json"},
  body:JSON.stringify({messaging_product:"whatsapp",to:e164,type:"template",template:{name:templateName,language:{code:process.env.WA_TEMPLATE_LANGUAGE||"en"},components:[{type:"body",parameters:parameters.map(value=>({type:"text",text:String(value??"")}))}]}})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok){console.error("WhatsApp template delivery failed",{status:response.status,error:result.error?.message||"Unknown Meta API error",templateName});return {sent:false,reason:"delivery_failed"};}
 return {sent:true,messageId:result.messages?.[0]?.id||null};
}
function adminOk(pin){return !!process.env.MC_ADMIN_PIN && String(pin||"")===process.env.MC_ADMIN_PIN;}
module.exports=async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST")return json(res,405,{ok:false,error:"Method not allowed."});
  try{
    await ensureSchema();
    const d=db(),p=req.body||{},action=String(p.action||"");
    if(action==="referral_push_config"){
      return json(res,200,{ok:true,publicKey:process.env.VAPID_PUBLIC_KEY||""});
    }
    if(action==="referral_push_subscribe"){
      const customer=await customerFromSession(d,p.token),subscription=p.subscription;
      if(!customer||!subscription||!subscription.endpoint||!subscription.keys?.p256dh||!subscription.keys?.auth)return json(res,401,{ok:false,error:"Sign in and provide a valid push subscription."});
      const customerId=customer.id;
      await d.execute({sql:"INSERT INTO push_subscriptions(id,customer_id,endpoint,subscription_json) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET customer_id=excluded.customer_id,subscription_json=excluded.subscription_json,updated_at=CURRENT_TIMESTAMP",args:[id("MCP",10),customerId,subscription.endpoint,JSON.stringify(subscription)]});
      return json(res,200,{ok:true,message:"Push notifications enabled."});
    }
    if(action==="referral_register"){
      const name=clean(p.name),mobile=phone(p.phone),email=String(p.email||"").trim().toLowerCase(),service=clean(p.service),quotedPrice=Number(p.price);
      if(!name||mobile.length<9||mobile.length>13||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!service||!Number.isSafeInteger(quotedPrice)||quotedPrice<0||p.whatsappConsent!==true)return json(res,400,{ok:false,error:"Enter your details, service, price and agree to receive WhatsApp updates."});
      const existing=await d.execute({sql:"SELECT id,name,pin_hash FROM customers WHERE phone=?",args:[mobile]});
      if(existing.rows.length)return json(res,409,{ok:false,error:existing.rows[0].pin_hash?"This mobile number already has an account. Sign in with your customer PIN.":"This mobile number is already registered. Please contact Mobile Clinic staff to activate customer login."});
      const emailUsed=await d.execute({sql:"SELECT id FROM customers WHERE email=?",args:[email]});if(emailUsed.rows.length)return json(res,409,{ok:false,error:"This email is already linked to another customer."});
      const customerId=id("MCC"),pin=String(crypto.randomInt(100000,1000000)),salt=crypto.randomBytes(16).toString("hex"),pinHash=salt+":"+hashPin(pin,salt);
      await d.execute({sql:"INSERT INTO customers(id,name,phone,email,pin_hash,source,requested_service,quoted_price) VALUES(?,?,?,?,?,?,?,?)",args:[customerId,name,mobile,email,pinHash,"Common Bag QR",service,quotedPrice]});
      try{await sendCustomerPin(email,name,mobile,pin);}catch(mailError){console.error("Customer PIN SMTP delivery failed",{message:mailError?.message,code:mailError?.code,command:mailError?.command,responseCode:mailError?.responseCode,response:mailError?.response,host:process.env.MAIL_SERVER,port:process.env.MAIL_PORT,secure:Number(process.env.MAIL_PORT)===465,requireTLS:String(process.env.MAIL_USE_TLS||"true").toLowerCase()==="true"});await d.execute({sql:"DELETE FROM customers WHERE id=?",args:[customerId]});throw new Error("Could not send your customer PIN email. Check the email settings or try again later.");}
      const registerTemplate=process.env.WA_TEMPLATE_REGISTER;
      const registerParams=registerTemplate==="hello_world"?[]:[name,service,"NPR "+quotedPrice.toLocaleString("en-IN")];
      const whatsapp=await sendWhatsAppTemplate(mobile,registerTemplate,registerParams);
      const token=crypto.randomBytes(32).toString("hex"),tokenHash=crypto.createHash("sha256").update(token).digest("hex"),expires=new Date(Date.now()+30*86400000).toISOString();
      await d.execute({sql:"INSERT INTO customer_sessions(token_hash,customer_id,expires_at) VALUES(?,?,?)",args:[tokenHash,customerId,expires]});
      return json(res,200,{ok:true,customerId,name,token,credentialEmail:email,whatsapp,message:"Your customer PIN has been sent to your email."});
    }
    if(action==="referral_customer_login"){
      const mobile=phone(p.phone),pin=String(p.pin||"");if(mobile.length<9||mobile.length>13||!/^\\d{6}$/.test(pin))return json(res,400,{ok:false,error:"Enter your registered mobile number and 6-digit PIN."});
      const found=await d.execute({sql:"SELECT id,name,email,pin_hash FROM customers WHERE phone=?",args:[mobile]});
      if(!found.rows.length||!verifyPin(pin,found.rows[0].pin_hash))return json(res,401,{ok:false,error:"Mobile number or customer PIN is incorrect."});
      const token=crypto.randomBytes(32).toString("hex"),tokenHash=crypto.createHash("sha256").update(token).digest("hex"),expires=new Date(Date.now()+30*86400000).toISOString();
      await d.execute({sql:"INSERT INTO customer_sessions(token_hash,customer_id,expires_at) VALUES(?,?,?)",args:[tokenHash,found.rows[0].id,expires]});
      return json(res,200,{ok:true,customerId:found.rows[0].id,name:found.rows[0].name,email:found.rows[0].email,token});
    }
    if(action==="referral_customer_dashboard"){
      const customer=await customerFromSession(d,p.token);if(!customer)return json(res,401,{ok:false,error:"Your session expired. Please sign in again."});
      const [coupons,rewards]=await Promise.all([
        d.execute({sql:"SELECT code AS Coupon_Code,status AS Status,purchase_amount AS Purchase_Amount,reward_amount AS Reward_Amount,created_at AS Created_At,redeemed_at AS Redeemed_At FROM coupons WHERE referrer_id=? ORDER BY created_at DESC LIMIT 100",args:[customer.id]}),
        d.execute({sql:"SELECT id AS Reward_ID,coupon_code AS Coupon_Code,purchase_amount AS Purchase_Amount,amount AS Reward_Amount,status AS Status,paid_at AS Paid_At,created_at AS Created_At FROM rewards WHERE referrer_id=? ORDER BY created_at DESC LIMIT 100",args:[customer.id]})
      ]);
      const earned=rewards.rows.reduce((n,r)=>n+Number(r.Reward_Amount||0),0),paid=rewards.rows.filter(r=>r.Status==="Paid").reduce((n,r)=>n+Number(r.Reward_Amount||0),0);
      return json(res,200,{ok:true,customer:{name:customer.name,phone:customer.phone,email:customer.email},coupons:coupons.rows,rewards:rewards.rows,stats:{referrals:rewards.rows.length,earned,pending:earned-paid,paid}});
    }
    if(action==="referral_create_coupon"){
      const sessionCustomer=await customerFromSession(d,p.token);
      if(!sessionCustomer)return json(res,401,{ok:false,error:"Please sign in to create a referral coupon."});
      const customerId=sessionCustomer.id;
      const tx=await d.transaction("write");
      try{
        const customer=await tx.execute({sql:"SELECT id,name FROM customers WHERE id=?",args:[customerId]});
        if(!customer.rows.length){await tx.rollback();return json(res,404,{ok:false,error:"Customer account not found. Please register again."});}
        const c=customer.rows[0];
        const previous=await tx.execute({sql:"SELECT code FROM coupons WHERE referrer_id=? AND status='issued' ORDER BY created_at DESC LIMIT 1",args:[c.id]});
        if(previous.rows.length){
          const existing=previous.rows[0];
          await tx.rollback();
          return json(res,200,{ok:true,existing:true,coupon:{code:existing.code,referrerName:c.name,status:"Issued"},message:"You already have an active coupon. Share it with one new customer."});
        }
        const code=id("MC",8);
        await tx.execute({sql:"INSERT INTO coupons(code,referrer_id) VALUES(?,?)",args:[code,c.id]});
        await tx.commit();
        return json(res,200,{ok:true,existing:false,coupon:{code,referrerName:c.name,status:"Issued"}});
      }catch(e){await tx.rollback().catch(()=>{});throw e;}finally{tx.close();}
    }
    if(action==="referral_check_coupon"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured in Vercel."});
      const code=clean(p.couponCode).toUpperCase();
      if(!/^MC-[A-F0-9]{8}$/.test(code))return json(res,400,{ok:false,error:"Scan a valid referral coupon QR code."});
      const found=await d.execute({sql:"SELECT c.code,c.status,u.name AS referrer_name FROM coupons c JOIN customers u ON u.id=c.referrer_id WHERE c.code=?",args:[code]});
      if(!found.rows.length)return json(res,404,{ok:false,error:"Coupon not found. This QR is not a valid referral coupon."});
      const coupon=found.rows[0];
      if(coupon.status!=="issued")return json(res,200,{ok:true,status:"used",message:"ALREADY SCANNED — This coupon has already been used.",referrerName:coupon.referrer_name});
      return json(res,200,{ok:true,status:"issued",message:"Coupon is valid and unused.",referrerName:coupon.referrer_name});
    }
    if(action==="referral_redeem"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured in Vercel."});
      const code=clean(p.couponCode).toUpperCase(),buyerName=clean(p.buyerName),buyerPhone=phone(p.buyerPhone),amount=Number(p.purchaseAmount);
      if(!/^MC-[A-F0-9]{8}$/.test(code))return json(res,400,{ok:false,error:"Scan a valid referral coupon QR code."});
      if(!buyerName||buyerPhone.length<9||buyerPhone.length>13)return json(res,400,{ok:false,error:"Enter the new customer's name and valid phone number."});
      if(!Number.isSafeInteger(amount)||amount<500)return json(res,400,{ok:false,error:"Minimum verified purchase is Rs. 500."});
      const tx=await d.transaction("write");
      try{
        const found=await tx.execute({sql:"SELECT c.code,c.status,u.id AS referrer_id,u.name AS referrer_name,u.phone AS referrer_phone FROM coupons c JOIN customers u ON u.id=c.referrer_id WHERE c.code=?",args:[code]});
        if(!found.rows.length){await tx.rollback();return json(res,404,{ok:false,error:"Coupon not found."});}
        const c=found.rows[0];
        if(c.status!=="issued"){await tx.rollback();return json(res,409,{ok:false,error:"This coupon has already been used."});}
        if(c.referrer_phone===buyerPhone){await tx.rollback();return json(res,400,{ok:false,error:"Self-referral is not allowed."});}
        const old=await tx.execute({sql:"SELECT id FROM customers WHERE phone=?",args:[buyerPhone]});
        if(old.rows.length){await tx.rollback();return json(res,409,{ok:false,error:"This phone number is already registered. Only first-time customers qualify."});}
        const buyerId=id("MCC"),rewardId=id("MCR",10),reward=rewardFor(amount);
        await tx.execute({sql:"INSERT INTO customers(id,name,phone,source,referred_by_coupon) VALUES(?,?,?,'Referral coupon',?)",args:[buyerId,buyerName,buyerPhone,code]});
        const changed=await tx.execute({sql:"UPDATE coupons SET status='redeemed',redeemed_customer_id=?,purchase_amount=?,reward_amount=?,redeemed_at=CURRENT_TIMESTAMP WHERE code=? AND status='issued'",args:[buyerId,amount,reward,code]});
        if(changed.rowsAffected!==1)throw new Error("Coupon was redeemed by another staff member. Refresh and check its status.");
        await tx.execute({sql:"INSERT INTO rewards(id,coupon_code,referrer_id,referred_customer_id,purchase_amount,amount) VALUES(?,?,?,?,?,?)",args:[rewardId,code,c.referrer_id,buyerId,amount,reward]});
        await tx.commit();
        let pushSent=0;
        if(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT){
          try{
            webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
            const subs=await d.execute({sql:"SELECT id,subscription_json FROM push_subscriptions WHERE customer_id=?",args:[c.referrer_id]});
            const payload=JSON.stringify({title:"Mobile Clinic · Referral successful!",body:"Your friend purchased Rs. "+amount+". You earned Rs. "+reward+" cash reward.",url:"/referral.html",tag:"referral-"+rewardId});
            for(const row of subs.rows){try{await webpush.sendNotification(JSON.parse(row.subscription_json),payload);pushSent++;}catch(pushError){if(pushError.statusCode===404||pushError.statusCode===410)await d.execute({sql:"DELETE FROM push_subscriptions WHERE id=?",args:[row.id]});else console.error("Push delivery failed:",pushError.message);}}
          }catch(pushError){console.error("Referral push notification error:",pushError.message);}
        }
        const waReferrer=await sendWhatsAppTemplate(c.referrer_phone,process.env.WA_TEMPLATE_REWARD,[c.referrer_name,buyerName,"NPR "+amount.toLocaleString("en-IN"),"NPR "+reward.toLocaleString("en-IN"),code]);
        const waAdmin=await sendWhatsAppTemplate(process.env.WA_ADMIN_PHONE,process.env.WA_TEMPLATE_ADMIN_REDEMPTION,[c.referrer_name,buyerName,buyerPhone,"NPR "+amount.toLocaleString("en-IN"),"NPR "+reward.toLocaleString("en-IN"),code]);
        return json(res,200,{ok:true,rewardId,referrerName:c.referrer_name,rewardAmount:reward,purchaseAmount:amount,newCustomerId:buyerId,pushSent,whatsapp:{referrer:waReferrer,admin:waAdmin},message:"Coupon redeemed. Reward is pending cash payment."});
      }catch(e){await tx.rollback().catch(()=>{});throw e;}finally{tx.close();}
    }
    if(action==="referral_pay_reward"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      const result=await d.execute({sql:"UPDATE rewards SET status='Paid',paid_at=CURRENT_TIMESTAMP,paid_by='Mobile Clinic Staff' WHERE id=? AND status='Pending Cash Payment'",args:[clean(p.rewardId)]});
      if(result.rowsAffected!==1)return json(res,409,{ok:false,error:"Reward not found or already marked as paid."});
      return json(res,200,{ok:true,message:"Cash reward marked as paid."});
    }
    if(action==="referral_admin_issue_customer_pin"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      const customerId=clean(p.customerId),email=String(p.email||"").trim().toLowerCase();
      if(!customerId||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json(res,400,{ok:false,error:"Enter a valid customer email address."});
      const found=await d.execute({sql:"SELECT id,name,phone,email,pin_hash FROM customers WHERE id=?",args:[customerId]});if(!found.rows.length)return json(res,404,{ok:false,error:"Customer not found."});
      const duplicate=await d.execute({sql:"SELECT id FROM customers WHERE email=? AND id<>?",args:[email,customerId]});if(duplicate.rows.length)return json(res,409,{ok:false,error:"This email is already assigned to another customer."});
      const c=found.rows[0],pin=String(crypto.randomInt(100000,1000000)),salt=crypto.randomBytes(16).toString("hex"),pinHash=salt+":"+hashPin(pin,salt);
      await d.execute({sql:"UPDATE customers SET email=?,pin_hash=? WHERE id=?",args:[email,pinHash,customerId]});
      try{await sendCustomerPin(email,c.name,c.phone,pin);}catch(mailError){console.error("Admin customer PIN SMTP delivery failed",{message:mailError?.message,code:mailError?.code,command:mailError?.command,responseCode:mailError?.responseCode,response:mailError?.response,host:process.env.MAIL_SERVER,port:process.env.MAIL_PORT,secure:Number(process.env.MAIL_PORT)===465,requireTLS:String(process.env.MAIL_USE_TLS||"true").toLowerCase()==="true"});await d.execute({sql:"UPDATE customers SET email=?,pin_hash=? WHERE id=?",args:[c.email,c.pin_hash,customerId]});throw new Error("Email could not be delivered. Check email settings; customer login was not changed.");}
      return json(res,200,{ok:true,message:"A new customer PIN has been emailed to "+email+"."});
    }
    if(action==="referral_admin_clear_all_records"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      if(p.confirmPhrase!=="DELETE ALL REFERRAL RECORDS")return json(res,400,{ok:false,error:"The exact confirmation phrase is required. No records were deleted."});
      const tx=await d.transaction("write");
      try{
        const customers=await tx.execute("SELECT COUNT(*) AS total FROM customers");
        const coupons=await tx.execute("SELECT COUNT(*) AS total FROM coupons");
        const rewards=await tx.execute("SELECT COUNT(*) AS total FROM rewards");
        const deleted={customers:Number(customers.rows[0]?.total||0),coupons:Number(coupons.rows[0]?.total||0),rewards:Number(rewards.rows[0]?.total||0)};
        await tx.execute("DELETE FROM customer_sessions");
        await tx.execute("DELETE FROM push_subscriptions");
        await tx.execute("DELETE FROM rewards");
        await tx.execute("DELETE FROM coupons");
        await tx.execute("DELETE FROM customers");
        await tx.commit();
        return json(res,200,{ok:true,deleted,message:"All referral records and customer access sessions were permanently deleted."});
      }catch(e){await tx.rollback().catch(()=>{});throw e;}finally{tx.close();}
    }
    if(action==="referral_admin_dashboard"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      const [customers,coupons,rewards]=await Promise.all([
        d.execute("SELECT id AS Customer_ID,name AS Name,phone AS Phone,email AS Email,CASE WHEN pin_hash IS NULL THEN 0 ELSE 1 END AS Login_Enabled,source AS Source,referred_by_coupon AS Referred_By_Coupon,created_at AS Timestamp FROM customers ORDER BY created_at DESC LIMIT 500"),
        d.execute("SELECT c.code AS Coupon_Code,u.name AS Referrer_Name,u.phone AS Referrer_Phone,c.status AS Status,b.name AS Redeemed_By,c.purchase_amount AS Purchase_Amount,c.created_at AS Created_At FROM coupons c JOIN customers u ON u.id=c.referrer_id LEFT JOIN customers b ON b.id=c.redeemed_customer_id ORDER BY c.created_at DESC LIMIT 500"),
        d.execute("SELECT r.id AS Reward_ID,u.name AS Referrer_Name,u.phone AS Referrer_Phone,b.name AS Referred_Name,b.phone AS Referred_Phone,r.purchase_amount AS Purchase_Amount,r.amount AS Reward_Amount,r.status AS Status FROM rewards r JOIN customers u ON u.id=r.referrer_id JOIN customers b ON b.id=r.referred_customer_id ORDER BY r.created_at DESC LIMIT 500")
      ]);
      const analytics={total_referrals:rewards.rows.length,sales:rewards.rows.reduce((n,r)=>n+Number(r.Purchase_Amount||0),0),rewards:rewards.rows.reduce((n,r)=>n+Number(r.Reward_Amount||0),0),paid:rewards.rows.filter(r=>r.Status==="Paid").reduce((n,r)=>n+Number(r.Reward_Amount||0),0)};
            analytics.pending=analytics.rewards-analytics.paid;
            const leaders={};for(const r of rewards.rows){const k=r.Referrer_Phone;if(!leaders[k])leaders[k]={Name:r.Referrer_Name,Referrals:0,Earned:0};leaders[k].Referrals++;leaders[k].Earned+=Number(r.Reward_Amount||0);}
            const leaderboard=Object.values(leaders).sort((a,b)=>b.Earned-a.Earned).slice(0,10);
            return json(res,200,{ok:true,customers:customers.rows,coupons:coupons.rows,rewards:rewards.rows,analytics,leaderboard});
    }
    return json(res,400,{ok:false,error:"Unsupported action."});
  }catch(e){console.error("Referral API error:",e);return json(res,500,{ok:false,error:e.message||"Referral service failed."});}
};
