const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxI5ohh65arOtxcXlB9qyrNpq1r5RBl5dxODqsM8QnsSjJgtnoeRytsFodJKEHE7sp9WQ/exec";
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const upstream = await fetch(SCRIPT_URL, { redirect: "follow" });
      if (!upstream.ok) return res.status(502).json({ ok: false, error: "Google Sheets could not be reached." });
      const data = await upstream.json();
      if (!data || data.ok !== true || !data.data) return res.status(502).json({ ok: false, error: "Google Apps Script did not return catalogue data. Check the web app deployment." });
      return res.status(200).json(data);
    }
    if (req.method === "POST") {
      const payload = req.body || {};
      if (payload.action !== "enquiry") return res.status(400).json({ ok: false, error: "Unsupported action." });
      const upstream = await fetch(SCRIPT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload), redirect: "follow" });
      if (!upstream.ok) return res.status(502).json({ ok: false, error: "Could not save the enquiry to Google Sheets." });
      const result = await upstream.json();
      return res.status(result.ok ? 200 : 502).json(result);
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  } catch (error) {
    console.error("Google Sheets proxy error:", error && error.message ? error.message : error);
    return res.status(502).json({ ok: false, error: "Google Sheets connection failed. Verify the Apps Script web app URL and access setting." });
  }
}
