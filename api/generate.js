// Gemini JSON 생성 API: 모델 체인 우회 + 503/429 짧은 재시도
// env: GEMINI_API_KEY
const MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function parseJSONText(raw) {
  const s = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(s);
}

async function callModel(model, apiKey, prompt, temperature, image) {
  const parts = [];
  if (typeof image === 'string') {
    const m = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
  }
  parts.push({ text: prompt });
  const r = await fetch(`${BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseMimeType: 'application/json', temperature },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j.error?.message || `Gemini HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  const text = j?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini 응답 본문이 비어 있어요');
  return parseJSONText(text);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST만 돼요' });
  const { kind = 'post', prompt = '', image = null } = req.body || {};
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) return res.status(400).json({ ok: false, error: 'prompt가 필요해요' });

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return res.status(503).json({ ok: false, error: 'GEMINI_API_KEY가 설정되지 않았어요' });

  const temperature = kind === 'chat' ? 0.5 : 0.7;
  let lastError = 'Gemini 호출에 실패했어요';

  for (let i = 0; i < MODELS.length; i++) {
    const model = MODELS[i];
    const maxAttempts = i === 0 ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const result = await callModel(model, apiKey, cleanPrompt, temperature, image);
        return res.status(200).json({ ok: true, model, result });
      } catch (e) {
        lastError = e.message || String(e);
        if (i === 0 && attempt === 0 && (e.status === 503 || e.status === 429)) {
          await sleep(700);
          continue;
        }
        break;
      }
    }
  }

  return res.status(502).json({ ok: false, error: lastError });
}
