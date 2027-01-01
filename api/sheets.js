const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwKwiFFSNiRuaZYu4Mv0TgcsUaSwYQ4TD9ABfDzWbaPjG-N8xo-cHzX_Ec3fSAGgoJy3w/exec";

async function readJsonResponse(response, label) {
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); }
  catch (_) {
    console.error(label + " returned non-JSON:", raw.slice(0, 500));
    throw new Error(label + " returned an unexpected response. Check that the Apps Script Web App is deployed for Anyone access.");
  }
  if (!response.ok) throw new Error(data.error || label + " request failed (HTTP " + response.status + ").");
  return data;
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      if (req.query && req.query.action === "booking") {
        const id = String(req.query.id || "").trim();
        if (!/^MC-[A-Z0-9-]{8,40}$/i.test(id)) return res.status(400).json({ok:false,error:"Enter a valid Booking ID."});
        const upstream = await fetch(SCRIPT_URL + "?action=booking&id=" + encodeURIComponent(id), {redirect:"follow"});
        const data = await readJsonResponse(upstream, "Booking lookup");
        return res.status(data.ok ? 200 : 404).json(data);
      }
      // Edge-cache catalogue reads. Serve stale data instantly while refreshing in the background.
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
      res.setHeader("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      const upstream = await fetch(SCRIPT_URL, { redirect: "follow" });
      const data = await readJsonResponse(upstream, "Google Apps Script");
      if (!data || data.ok !== true || !data.data) return res.status(502).json({ ok: false, error: data.error || "Apps Script did not return catalogue data. Redeploy the latest Code.gs as a Web App." });
      return res.status(200).json(data);
    }
    if (req.method === "POST") {
      res.setHeader("Cache-Control", "no-store");
      const payload = req.body || {};
      if (!["enquiry","repair_request","booking_request","phone_enquiry","accessory_enquiry","referral_register","referral_create_coupon","referral_redeem","referral_pay_reward"].includes(payload.action)) return res.status(400).json({ ok: false, error: "Unsupported action." });
      const upstream = await fetch(SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        redirect: "follow"
      });
      const result = await readJsonResponse(upstream, "Google Sheets save");
      if (!result || result.ok !== true) return res.status(502).json({ ok: false, error: result && result.error ? result.error : "Google Sheets did not confirm that the enquiry was saved." });
      return res.status(200).json(result);
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  } catch (error) {
    console.error("Google Sheets proxy error:", error && error.message ? error.message : error);
    return res.status(502).json({ ok: false, error: error && error.message ? error.message : "Google Sheets connection failed." });
  }
};
