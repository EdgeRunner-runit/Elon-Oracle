import { ELON_SYSTEM_PROMPT } from "../../lib/elon";

const RETRY_DELAYS_MS = [2000, 6000, 15000];

async function callAnthropic(apiKey, messages, attempt = 0) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-opus-4-5",
      max_tokens: 1024,
      system: ELON_SYSTEM_PROMPT,
      messages,
    }),
  });

  if (res.status === 429 && attempt < RETRY_DELAYS_MS.length) {
    const retryAfterMs =
      parseInt(res.headers.get("retry-after") || "0") * 1000;
    const delay = Math.max(retryAfterMs, RETRY_DELAYS_MS[attempt]);
    await new Promise((r) => setTimeout(r, delay));
    return callAnthropic(apiKey, messages, attempt + 1);
  }

  if (!res.ok) {
    const err = new Error(`Anthropic ${res.status}`);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed" });

  const { messages } = req.body;
  if (!messages || !Array.isArray(messages))
    return res.status(400).json({ error: "Invalid messages" });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey)
    return res.status(500).json({ error: "ANTHROPIC_API_KEY not set" });

  try {
    const data = await callAnthropic(apiKey, messages);
    const reply = data.content?.find((b) => b.type === "text")?.text ?? "";
    const usage = data.usage ?? {};
    return res.status(200).json({
      reply,
      usage: {
        input: usage.input_tokens ?? 0,
        output: usage.output_tokens ?? 0,
      },
    });
  } catch (err) {
    console.error(err);
    if (err.status === 429) {
      return res.status(429).json({ error: "rate_limited", retryAfter: 60 });
    }
    return res.status(500).json({ error: "Internal error" });
  }
}
