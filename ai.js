// Transformación con IA: recibe un JPEG (Buffer) y devuelve { buffer, mime }.
const fs = require('fs');

// Prompt de "regresión de edad": prioriza que cada persona sea reconocible (probado contra
// la versión anterior, que generaba bebés lindos pero genéricos).
const PROMPT = process.env.AI_PROMPT || `Age-regression edit of this exact photo: show each person as THEMSELVES at 1 to 2 years old, as if this were a real childhood photo of that same person. The result must be instantly recognizable as the same individual.

IDENTITY IS THE TOP PRIORITY. For each person keep their distinctive features, only scaled to a baby face:
- eye shape, eye color, eye spacing and eyelids
- eyebrow shape and position
- nose shape (bridge and tip), ears
- mouth shape and their EXACT expression and smile (same mouth openness, same asymmetry, same look in the eyes)
- face shape proportions, skin tone, freckles and moles
- hair color and hair texture (curly stays curly, straight stays straight), hairline
- glasses, caps and accessories, and the same clothes resized to a baby body

Baby traits: chubby cheeks, soft smooth skin, short limbs, baby-length hair. Remove beards, stubble and wrinkles. No tattoos.
Keep exactly the same pose, head angle, gaze direction, framing, camera angle, background and lighting. Change nothing else.
Photorealistic photograph, natural skin texture. Same number of people. Do not add or remove people. No text.`;

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-image';
const ASPECT = process.env.GEMINI_ASPECT || 'auto';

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
// Si el filtro de seguridad de OpenAI rechaza la foto, se reintenta enseguida con este otro modelo
// ("none" para desactivar).
const OPENAI_FALLBACK = process.env.OPENAI_FALLBACK_MODEL || 'gpt-image-2';
const isSafetyRejection = e => /safety system|moderation|content policy/i.test(e.message);

async function openai(input) {
  try {
    return await openaiModel(input, OPENAI_MODEL);
  } catch (e) {
    if (!isSafetyRejection(e) || OPENAI_FALLBACK === 'none' || OPENAI_FALLBACK === OPENAI_MODEL) throw e;
    console.warn(`  filtro de seguridad con ${OPENAI_MODEL}: reintento con ${OPENAI_FALLBACK}`);
    return openaiModel(input, OPENAI_FALLBACK);
  }
}

async function openaiModel(input, model) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('Falta OPENAI_API_KEY');
  const fd = new FormData();
  fd.append('model', model);
  fd.append('prompt', PROMPT);
  fd.append('image', new Blob([input], { type: 'image/jpeg' }), 'foto.jpg');
  fd.append('size', process.env.OPENAI_SIZE || 'auto');   // auto = respeta la orientación de la foto (reencuadrar empeora el parecido)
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
