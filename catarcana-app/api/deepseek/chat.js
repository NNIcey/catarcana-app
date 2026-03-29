/**
 * DeepSeek 代理：Key 只放在 Vercel 环境变量 DEEPSEEK_API_KEY，勿提交仓库。
 * 可选 CATARCANA_PUBLIC_TOKEN：若设置，请求头需带 X-Catarcana-Token 一致值，用于简单防刷。
 *
 * 前端 POST 与本应用直连 DeepSeek 相同 body：{ model, messages, temperature }
 * 返回：透传 DeepSeek JSON（与 OpenAI chat/completions 兼容）。
 */

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Catarcana-Token");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const publicToken = process.env.CATARCANA_PUBLIC_TOKEN;
  if (publicToken) {
    const sent = req.headers["x-catarcana-token"] || req.headers["X-Catarcana-Token"];
    if (sent !== publicToken) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    res.status(500).json({ error: "Server missing DEEPSEEK_API_KEY" });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body || "{}");
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }
  }

  if (!body || !Array.isArray(body.messages)) {
    res.status(400).json({ error: "Body must include messages[]" });
    return;
  }

  const payload = {
    model: body.model || "deepseek-chat",
    messages: body.messages,
    temperature: typeof body.temperature === "number" ? body.temperature : 0.7
  };

  try {
    const r = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    const text = await r.text();
    res.status(r.status);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.send(text);
  } catch (e) {
    res.status(502).json({ error: String(e?.message || e) });
  }
};
