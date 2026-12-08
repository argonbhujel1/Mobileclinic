const nodemailer = require("nodemailer");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed." }); }

  // Accept both the SMTP_* names configured in Vercel and the older MAIL_* names.
  const host = process.env.SMTP_HOST || process.env.MAIL_SERVER;
  const portValue = process.env.SMTP_PORT || process.env.MAIL_PORT || "587";
  const username = process.env.SMTP_USER || process.env.MAIL_USERNAME;
  const password = process.env.SMTP_PASS || process.env.MAIL_PASSWORD;
  const sender = process.env.SMTP_FROM || process.env.MAIL_DEFAULT_SENDER || username;
  const recipient = process.env.CONTACT_EMAIL || username;
  const tlsValue = process.env.MAIL_USE_TLS;
  if (![host, portValue, username, password, sender, recipient].every(Boolean)) {
    console.error("SMTP configuration incomplete", { host: !!host, port: !!portValue, username: !!username, password: !!password, sender: !!sender, recipient: !!recipient });
    return res.status(500).json({ error: "Email service configuration is incomplete. Check SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM and CONTACT_EMAIL in Vercel." });
  }

  const body = req.body || {};
  const name = String(body.name || "").trim().slice(0, 100);
  const phone = String(body.phone || "").trim().slice(0, 40);
  const type = String(body.type || "Other enquiry").trim().slice(0, 100);
  const message = String(body.message || "").trim().slice(0, 4000);
  if (name.length < 2 || !phone || phone.length < 7) return res.status(400).json({ error: "Please enter your name and a valid phone number." });

  try {
    const port = Number(portValue);
    const useTls = tlsValue == null ? port !== 465 : ["true", "1", "yes"].includes(String(tlsValue).trim().toLowerCase());
    const transporter = nodemailer.createTransport({
      host, port, secure: port === 465, requireTLS: useTls && port !== 465,
      auth: { user: username, pass: password },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
    });
    await transporter.sendMail({
      from: sender, to: recipient, replyTo: username,
      subject: "Mobile Clinic website enquiry — " + type,
      text: ["New enquiry from the Mobile Clinic website", "", "Name: " + name, "Phone: " + phone, "Enquiry: " + type, "", "Message:", message || "No additional message"].join("\n")
    });
    return res.status(200).json({ ok: true });
  } catch (error) {
    const code = error && error.code ? String(error.code) : "UNKNOWN";
    console.error("Mail delivery failed:", code, error && error.message ? error.message : "Unknown mail error");
    let userMessage = "Email delivery failed (" + code + "). Please call or WhatsApp us.";
    if (code === "EAUTH") userMessage = "Gmail rejected the login. Use a Gmail App Password in SMTP_PASS, not your normal Gmail password.";
    else if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET") userMessage = "Could not connect to Gmail SMTP. Check SMTP_HOST and SMTP_PORT (usually smtp.gmail.com and 587).";
    return res.status(502).json({ error: userMessage });
  }
};
