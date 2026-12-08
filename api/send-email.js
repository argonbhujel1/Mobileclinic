const nodemailer = require("nodemailer");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed." }); }
  const { MAIL_SERVER, MAIL_PORT, MAIL_USE_TLS, MAIL_USERNAME, MAIL_PASSWORD, MAIL_DEFAULT_SENDER, CONTACT_EMAIL } = process.env;
  if (![MAIL_SERVER, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD, MAIL_DEFAULT_SENDER].every(Boolean)) {
    console.error("Mail environment variables are incomplete.");
    return res.status(500).json({ error: "Email service is not configured. Please contact us by phone or WhatsApp." });
  }
  const body = req.body || {};
  const name = String(body.name || "").trim().slice(0, 100);
  const phone = String(body.phone || "").trim().slice(0, 40);
  const type = String(body.type || "Other enquiry").trim().slice(0, 100);
  const message = String(body.message || "").trim().slice(0, 4000);
  if (name.length < 2 || !phone || phone.length < 7) return res.status(400).json({ error: "Please enter your name and a valid phone number." });
  try {
    const port = Number(MAIL_PORT);
    const useTls = ["true", "1", "yes"].includes(String(MAIL_USE_TLS || "").trim().toLowerCase());
    const transporter = nodemailer.createTransport({
      host: MAIL_SERVER, port, secure: port === 465, requireTLS: useTls && port !== 465,
      auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
    });
    await transporter.sendMail({
      from: MAIL_DEFAULT_SENDER, to: CONTACT_EMAIL || MAIL_USERNAME, replyTo: MAIL_USERNAME,
      subject: "Mobile Clinic website enquiry — " + type,
      text: ["New enquiry from the Mobile Clinic website", "", "Name: " + name, "Phone: " + phone, "Enquiry: " + type, "", "Message:", message || "No additional message"].join("\n")
    });
    return res.status(200).json({ ok: true });
  } catch (error) {
    const code = error && error.code ? String(error.code) : "UNKNOWN";
    console.error("Mail delivery failed:", code, error && error.message ? error.message : "Unknown mail error");
    let userMessage = "Email delivery failed (" + code + "). Please call or WhatsApp us.";
    if (code === "EAUTH") userMessage = "Gmail rejected the login. Check MAIL_USERNAME and use a Gmail App Password in MAIL_PASSWORD.";
    else if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET") userMessage = "Could not connect to Gmail SMTP. Check MAIL_SERVER, MAIL_PORT and MAIL_USE_TLS.";
    return res.status(502).json({ error: userMessage });
  }
}
