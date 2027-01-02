const crypto = require("node:crypto");

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    const expected = process.env.WA_VERIFY_TOKEN;

    if (mode === "subscribe" && expected && token === expected && challenge) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Webhook verification failed");
  }

  if (req.method === "POST") {
    // Acknowledge promptly; Meta delivers message/status events here.
    // Do not log message bodies or access tokens.
    const body = req.body || {};
    if (body.object === "whatsapp_business_account") {
      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          const value = change.value || {};
          const statuses = value.statuses || [];
          for (const status of statuses) {
            console.log("WhatsApp message status:", {
              id: status.id,
              status: status.status,
              timestamp: status.timestamp,
              recipient_id: status.recipient_id
            });
          }
          if (value.messages?.length) {
            console.log("WhatsApp incoming message event received", {
              count: value.messages.length,
              phone_number_id: value.metadata?.phone_number_id
            });
          }
        }
      }
      return res.status(200).send("EVENT_RECEIVED");
    }
    return res.status(404).send("Not Found");
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).send("Method Not Allowed");
};
