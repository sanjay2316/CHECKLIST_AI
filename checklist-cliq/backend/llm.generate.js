const fetch = require('node-fetch');
const crypto = require('crypto');

const CACHE_TTL_MS = 1000 * 60 * 60;
const cache = new Map();

function hashKey(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function cacheGet(key) {
  const e = cache.get(key);
  if (!e) return null;
  if (Date.now() - e.ts > CACHE_TTL_MS) { cache.delete(key); return null; }
  return e.value;
}

function cacheSet(key, value) {
  cache.set(key, { ts: Date.now(), value });
}

// minimal PII removal
function redactPII(s) {
  if (!s) return s;
  return s
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/ig, "[email]")
    .replace(/\+?\d[\d\s-]{7,}/g, "[phone]")
    .replace(/https?:\/\/\S+/g, "[url]");
}

// parse list from LLM output
function tryParseArray(text) {
  try {
    const json = JSON.parse(text);
    if (Array.isArray(json)) return json;
  } catch (_) {}

  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start !== -1 && end !== -1) {
    try {
      const sliced = JSON.parse(text.slice(start, end + 1));
      if (Array.isArray(sliced)) return sliced;
    } catch (_) {}
  }

  return null;
}

function sanitizeItems(items, max) {
  return items
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => (s.length > 200 ? s.slice(0, 200) : s))
    .slice(0, max);
}

async function callLLM(system, user, max_items) {
  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ],
      temperature: 0,
      max_tokens: parseInt(process.env.OPENAI_MAX_TOKENS || "300")
    })
  });

  const data = await resp.json();
  return data.choices?.[0]?.message?.content || "";
}

async function generateChecklist({ plan, user_prompt = "", max_items = 6 }) {
  const safePlan = redactPII(plan);
  const key = hashKey({ plan: safePlan, user_prompt, max_items });

  const cached = cacheGet(key);
  if (cached) return { items: cached, fromCache: true };

  const system = `Return ONLY a JSON array.
Each item must be 3–12 words.
No explanation.`;

  const user = `${safePlan}\nExtra: ${user_prompt}`;

  const raw = await callLLM(system, user, max_items);

  let arr = tryParseArray(raw);
  if (!arr) {
    arr = raw.split("\n").map(l => l.replace(/^[0-9\-\.\)]+/, "").trim());
  }

  const items = sanitizeItems(arr, max_items);

  cacheSet(key, items);

  return { items, fromCache: false, raw };
}

module.exports = { generateChecklist };
