// Teddy's Cafe order notification Worker
// Configure secrets/variables in Cloudflare:
// SEMAPHORE_API_KEY (secret)
// CAFE_PHONE = "09173022201" (variable)
// ALLOWED_ORIGIN = your deployed cafe website origin (variable)

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary: Origin"
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) {
      return new Response(JSON.stringify({ error: "Origin not allowed" }), {
        status: 403, headers: { "Content-Type": "application/json" }
      });
    }

    const cors = corsHeaders(origin);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405, headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    try {
      const data = await request.json();
      const customer = String(data.customer || "").trim().slice(0, 80);
      const customerPhone = String(data.phone || "").trim().slice(0, 20);
      const fulfillment = ["Pickup", "Delivery"].includes(data.fulfillment) ? data.fulfillment : "Pickup";
      const payment = ["Cash", "GCash"].includes(data.payment) ? data.payment : "Cash";
      const notes = String(data.notes || "").trim().slice(0, 300);
      const items = Array.isArray(data.items) ? data.items.slice(0, 30) : [];

      if (!customer || !/^09\d{9}$/.test(customerPhone) || items.length === 0) {
        return new Response(JSON.stringify({ error: "Please check customer details and order items." }), {
          status: 400, headers: { ...cors, "Content-Type": "application/json" }
        });
      }

      const lines = items.map(item => {
        const name = String(item.name || "Drink").trim().slice(0, 60);
        const qty = Math.max(1, Math.min(50, Math.floor(Number(item.qty) || 1)));
        return `${qty} x ${name} — FREE`;
      });
      const message = [
        "TEDDY'S CAFE NEW ORDER",
        `Name: ${customer}`,
        `Customer mobile: ${customerPhone}`,
        `Type: ${fulfillment}`,
        `Payment: ${payment}`,
        ...lines,
        "TOTAL: FREE",
        `Notes: ${notes || "None"}`
      ].join("\n");

      const form = new URLSearchParams({
        apikey: env.SEMAPHORE_API_KEY,
        number: env.CAFE_PHONE || "09173022201",
        message
      });

      const smsResponse = await fetch("https://api.semaphore.co/api/v4/messages", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form
      });
      const smsResult = await smsResponse.text();
      if (!smsResponse.ok) {
        return new Response(JSON.stringify({ error: "Semaphore rejected the SMS request." }), {
          status: 502, headers: { ...cors, "Content-Type": "application/json" }
        });
      }

      return new Response(JSON.stringify({ ok: true, result: smsResult }), {
        status: 200, headers: { ...cors, "Content-Type": "application/json" }
      });
    } catch {
      return new Response(JSON.stringify({ error: "Invalid request." }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" }
      });
    }
  }
};
