// Teddy's Cafe order notification Worker (Telegram)
// Cloudflare bindings required:
// TELEGRAM_BOT_TOKEN (secret)
// TELEGRAM_CHAT_ID (text variable)
// ALLOWED_ORIGIN (text variable; website origin)

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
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
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405, headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    try {
      const data = await request.json();
      const customer = String(data.customer || "").trim().slice(0, 80);
      const fulfillment = ["Pick up at the Counter", "Served to You"].includes(data.fulfillment)
        ? data.fulfillment : "Pick up at the Counter";
      const notes = String(data.notes || "").trim().slice(0, 300);
      const items = Array.isArray(data.items) ? data.items.slice(0, 30) : [];

      if (!customer || !items.length) {
        return new Response(JSON.stringify({ error: "Please check customer details and order items." }), {
          status: 400, headers: { ...cors, "Content-Type": "application/json" }
        });
      }
      const missingTelegramBindings = [];
      if (!env.TELEGRAM_BOT_TOKEN) missingTelegramBindings.push("TELEGRAM_BOT_TOKEN");
      if (!env.TELEGRAM_CHAT_ID) missingTelegramBindings.push("TELEGRAM_CHAT_ID");
      if (missingTelegramBindings.length) {
        // Report binding NAMES only. Never log or return secret values.
        console.error("Telegram configuration missing:", missingTelegramBindings.join(", "));
        return new Response(JSON.stringify({
          ok: false,
          error: "Telegram configuration is missing: " + missingTelegramBindings.join(", ") + ". Check the Worker bindings/secrets.",
          missing: missingTelegramBindings
        }), {
          status: 500, headers: { ...cors, "Content-Type": "application/json" }
        });
      }

      const lines = items.map(item => {
        const name = String(item.name || "Drink").trim().slice(0, 60);
        const qty = Math.max(1, Math.min(50, Math.floor(Number(item.quantity ?? item.qty) || 1)));
        return `• ${qty} × ${name} — FREE`;
      });
      const message = [
        "☕ TEDDY'S CAFE — NEW ORDER",
        "",
        `👤 Customer: ${customer}`,
        `📍 Order type: ${fulfillment}`,
        "",
        "🧾 Items:",
        ...lines,
        "",
        "💵 TOTAL: FREE",
        `📝 Notes: ${notes || "None"}`
      ].join("\n");

      const telegramResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: message })
      });
      const telegramResult = await telegramResponse.json().catch(() => ({}));
      console.log("Telegram API result:", JSON.stringify({ httpStatus: telegramResponse.status, ok: telegramResult.ok, errorCode: telegramResult.error_code, description: telegramResult.description }));
      if (!telegramResponse.ok || telegramResult.ok !== true) {
        return new Response(JSON.stringify({ ok: false, error: telegramResult.description || `Telegram API returned HTTP ${telegramResponse.status} but did not confirm delivery.`, telegramHttpStatus: telegramResponse.status, telegramErrorCode: telegramResult.error_code || null }), {
          status: 502, headers: { ...cors, "Content-Type": "application/json" }
        });
      }

      return new Response(JSON.stringify({ ok: true, notified: "telegram" }), {
        status: 200, headers: { ...cors, "Content-Type": "application/json" }
      });
    } catch {
      return new Response(JSON.stringify({ error: "Invalid request." }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" }
      });
    }
  }
};