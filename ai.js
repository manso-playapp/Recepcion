// Transformación con IA: recibe un JPEG (Buffer) y devuelve { buffer, mime }.
const fs = require('fs');

const PROMPT = process.env.AI_PROMPT || `Edit this photo: transform EVERY person into an adorable baby version of themselves, a toddler 12 to 18 months old, with a very chubby baby face.
Keep for each person: their position in the frame, pose, expression, hair color and hair texture (short baby hair), skin tone, eye color and recognizable facial features, and the same clothes resized to fit a baby body.
Baby proportions: large head, round chubby cheeks, small button nose, soft baby skin, no beard, no wrinkles, no adult features.
Keep exactly the same number of people, the same background, lighting and camera angle.
Photorealistic, warm and joyful. Do not add or remove people. Do not add any text.`;

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-image';
const ASPECT = process.env.GEMINI_ASPECT || '16:9';

async function gemini(input) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('Falta GEMINI_API_KEY');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: PROMPT },
          { inline_data: { mime_type: 'image/jpeg', data: input.toString('base64') } },
        ],
      }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        // ASPECT=auto respeta la proporción de la foto original
        ...(ASPECT !== 'auto' && { imageConfig: { aspectRatio: ASPECT } }),
      },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${json.error?.message || 'error'}`);
  const parts = json.candidates?.[0]?.content?.parts || [];
  const img = parts.find(p => p.inlineData || p.inline_data);
  if (!img) {
    const reason = json.candidates?.[0]?.finishReason || json.promptFeedback?.blockReason || 'sin imagen';
    throw new Error(`Gemini no devolvió imagen (${reason})`);
  }
  const d = img.inlineData || img.inline_data;
  return { buffer: Buffer.from(d.data, 'base64'), mime: d.mimeType || d.mime_type || 'image/png' };
}

// OpenAI (créditos de la API de ChatGPT): endpoint de edición de imágenes.
const OPENAI_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
const OPENAI_QUALITY = process.env.OPENAI_QUALITY || 'low';   // low = más rápido y barato
async function openai(input) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('Falta OPENAI_API_KEY');
  const fd = new FormData();
  fd.append('model', OPENAI_MODEL);
  fd.append('prompt', PROMPT);
  fd.append('image', new Blob([input], { type: 'image/jpeg' }), 'foto.jpg');
  fd.append('size', '1536x1024');          // horizontal para la pantalla
  fd.append('quality', OPENAI_QUALITY);
  fd.append('n', '1');
  const res = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: fd,
    signal: AbortSignal.timeout(90_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${json.error?.message || 'error'}`);
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new Error('OpenAI no devolvió imagen');
  return { buffer: Buffer.from(b64, 'base64'), mime: 'image/png' };
}

// Modo de prueba sin IA: devuelve la misma foto después de unos segundos.
async function mock(input) {
  await new Promise(r => setTimeout(r, Number(process.env.MOCK_DELAY || 8000)));
  return { buffer: input, mime: 'image/jpeg' };
}

const providers = { gemini, openai, mock };

async function transform(input) {
  const name = process.env.AI_PROVIDER || 'openai';
  const fn = providers[name];
  if (!fn) throw new Error(`AI_PROVIDER desconocido: ${name}`);
  return fn(input);
}

module.exports = { transform, PROMPT, MODEL };
