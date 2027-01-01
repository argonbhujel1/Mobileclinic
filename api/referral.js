const { createClient } = require("@libsql/client");
const crypto = require("node:crypto");
const webpush = require("web-push");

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
      "CREATE TABLE IF NOT EXISTS push_subscriptions (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, subscription_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ],"write");
  })().catch(e=>{schemaReady=null;throw e;});
  return schemaReady;
}
const clean=v=>String(v??"").trim().slice(0,120);
const phone=v=>String(v??"").replace(/\\D/g,"").replace(/^977/,"").replace(/^0/,"");
const id=(prefix,n=12)=>prefix+"-"+crypto.randomBytes(16).toString("hex").slice(0,n).toUpperCase();
const rewardFor=n=>n>=3000?300:n>=2000?200:n>=1000?100:50;
const json=(res,status,obj)=>res.status(status).json(obj);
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
      const customerId=clean(p.customerId),subscription=p.subscription;
      if(!customerId||!subscription||!subscription.endpoint||!subscription.keys?.p256dh||!subscription.keys?.auth)return json(res,400,{ok:false,error:"A valid push subscription is required."});
      const customer=await d.execute({sql:"SELECT id FROM customers WHERE id=?",args:[customerId]});
      if(!customer.rows.length)return json(res,404,{ok:false,error:"Customer account not found. Register again."});
      await d.execute({sql:"INSERT INTO push_subscriptions(id,customer_id,endpoint,subscription_json) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET customer_id=excluded.customer_id,subscription_json=excluded.subscription_json,updated_at=CURRENT_TIMESTAMP",args:[id("MCP",10),customerId,subscription.endpoint,JSON.stringify(subscription)]});
      return json(res,200,{ok:true,message:"Push notifications enabled."});
    }
    if(action==="referral_register"){
      const name=clean(p.name),mobile=phone(p.phone);
      if(!name||mobile.length<9||mobile.length>13)return json(res,400,{ok:false,error:"Enter your name and a valid phone number."});
      const existing=await d.execute({sql:"SELECT id,name FROM customers WHERE phone=?",args:[mobile]});
      if(existing.rows.length)return json(res,200,{ok:true,customerId:existing.rows[0].id,name:existing.rows[0].name,existing:true});
      const customerId=id("MCC");
      try{await d.execute({sql:"INSERT INTO customers(id,name,phone,source) VALUES(?,?,?,'Common Bag QR')",args:[customerId,name,mobile]});}
      catch(e){if(String(e.message).includes("UNIQUE")){const again=await d.execute({sql:"SELECT id,name FROM customers WHERE phone=?",args:[mobile]});if(again.rows.length)return json(res,200,{ok:true,customerId:again.rows[0].id,name:again.rows[0].name,existing:true});}throw e;}
      return json(res,200,{ok:true,customerId,name,existing:false});
    }
    if(action==="referral_create_coupon"){
      const customerId=clean(p.customerId);
      const tx=await d.transaction("write");
      try{
        const customer=await tx.execute({sql:"SELECT id,name FROM customers WHERE id=?",args:[customerId]});
        if(!customer.rows.length){await tx.rollback();return json(res,404,{ok:false,error:"Customer account not found. Please register again."});}
        const c=customer.rows[0];
        const previous=await tx.execute({sql:"SELECT code,status FROM coupons WHERE referrer_id=? ORDER BY CASE WHEN status='issued' THEN 0 ELSE 1 END, created_at ASC LIMIT 1",args:[c.id]});
        if(previous.rows.length){
          const existing=previous.rows[0];
          await tx.rollback();
          if(existing.status!=="issued")return json(res,409,{ok:false,error:"You have already used your one referral coupon. One customer can create only one coupon."});
          return json(res,200,{ok:true,existing:true,coupon:{code:existing.code,referrerName:c.name,status:"Issued"},message:"You already have your one coupon. No extra coupon was created."});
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
        const priorReward=await tx.execute({sql:"SELECT code FROM coupons WHERE referrer_id=? AND status='redeemed' LIMIT 1",args:[c.referrer_id]});
        if(priorReward.rows.length){await tx.rollback();return json(res,409,{ok:false,error:"This referrer has already used their one referral coupon. Only one successful referral is allowed per customer."});}
        const old=await tx.execute({sql:"SELECT id FROM customers WHERE phone=?",args:[buyerPhone]});
        if(old.rows.length){await tx.rollback();return json(res,409,{ok:false,error:"This phone number is already registered. Only new customers qualify."});}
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
        return json(res,200,{ok:true,rewardId,referrerName:c.referrer_name,rewardAmount:reward,purchaseAmount:amount,newCustomerId:buyerId,pushSent,message:"Coupon redeemed. Reward is pending cash payment."});
      }catch(e){await tx.rollback().catch(()=>{});throw e;}finally{tx.close();}
    }
    if(action==="referral_pay_reward"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      const result=await d.execute({sql:"UPDATE rewards SET status='Paid',paid_at=CURRENT_TIMESTAMP,paid_by='Mobile Clinic Staff' WHERE id=? AND status='Pending Cash Payment'",args:[clean(p.rewardId)]});
      if(result.rowsAffected!==1)return json(res,409,{ok:false,error:"Reward not found or already marked as paid."});
      return json(res,200,{ok:true,message:"Cash reward marked as paid."});
    }
    if(action==="referral_admin_dashboard"){
      if(!adminOk(p.adminPin))return json(res,401,{ok:false,error:"Staff PIN is incorrect or not configured."});
      const [customers,coupons,rewards]=await Promise.all([
        d.execute("SELECT id AS Customer_ID,name AS Name,phone AS Phone,source AS Source,referred_by_coupon AS Referred_By_Coupon,created_at AS Timestamp FROM customers ORDER BY created_at DESC LIMIT 500"),
        d.execute("SELECT c.code AS Coupon_Code,u.name AS Referrer_Name,u.phone AS Referrer_Phone,c.status AS Status,b.name AS Redeemed_By,c.purchase_amount AS Purchase_Amount FROM coupons c JOIN customers u ON u.id=c.referrer_id LEFT JOIN customers b ON b.id=c.redeemed_customer_id ORDER BY c.created_at DESC LIMIT 500"),
        d.execute("SELECT r.id AS Reward_ID,u.name AS Referrer_Name,u.phone AS Referrer_Phone,b.name AS Referred_Name,b.phone AS Referred_Phone,r.purchase_amount AS Purchase_Amount,r.amount AS Reward_Amount,r.status AS Status FROM rewards r JOIN customers u ON u.id=r.referrer_id JOIN customers b ON b.id=r.referred_customer_id ORDER BY r.created_at DESC LIMIT 500")
      ]);
      return json(res,200,{ok:true,customers:customers.rows,coupons:coupons.rows,rewards:rewards.rows});
    }
    return json(res,400,{ok:false,error:"Unsupported action."});
  }catch(e){console.error("Referral API error:",e);return json(res,500,{ok:false,error:e.message||"Referral service failed."});}
};
