# Fiesta Bebés 👶

Foto grupal desde el celular → la IA convierte a todos en bebés → aprobación del operador → pantalla grande con revelado antes/después.

## Piezas

| URL | Dónde se abre | Qué hace |
|---|---|---|
| `/captura.html` | Celular en el trípode (horizontal) | Cámara en vivo, botón, cuenta 3‑2‑1, sube la foto |
| `/operador.html` | Celular o tablet del operador (opcional) | Ver resultados, descartar o regenerar. Por defecto se aprueba solo (prioridad velocidad) |
| `/pantalla.html` | Notebook conectada a la pantalla (doble clic = pantalla completa) | Apenas llega la foto muestra la **original con un reloj que corre hacia atrás** ("rebobinando"), y cuando la IA termina revela la versión bebé con confeti. En espera, loop de las anteriores. **Tecla Q** = QR "Agregar cámara" |

El título y subtítulo de la pantalla se cambian por URL:
`/pantalla.html?titulo=¡Chau 7mo grado!&sub=Así eran de bebés`

## Día del evento (Mac): doble clic

1. La primera vez: abrí `config.env` (lo crea el script) y pegá tu key: `OPENAI_API_KEY=sk-...`. Ese archivo **no** se sube a GitHub.
2. Doble clic en **`Iniciar evento.command`**: abre el túnel, arranca la app y abre la pantalla con el QR "Agregar cámara".
3. Escaneás el QR con el celular del trípode. El QR se oculta solo con la primera foto (tecla Q para volver a mostrarlo).
4. Para terminar, cerrá la ventana de Terminal.

Requisitos (ya instalados en la notebook del evento): Node, `cloudflared` (`brew install cloudflared`).

## Puesta en marcha manual

1. Instalar Node 18+ y en esta carpeta correr `npm install`.
2. Tener una API key de OpenAI (https://platform.openai.com/api-keys) o de Gemini.
3. Arrancar (OpenAI es el proveedor por defecto):
   ```bash
   OPENAI_API_KEY=tu_key OPERATOR_PIN=4321 PUBLIC_URL=https://xxxx.trycloudflare.com npm start
   ```
   (En Windows PowerShell: `$env:OPENAI_API_KEY="tu_key"; $env:PUBLIC_URL="https://xxxx.trycloudflare.com"; npm start`)
   Con Gemini: `AI_PROVIDER=gemini GEMINI_API_KEY=tu_key npm start`
4. En la notebook abrir `http://localhost:3000/pantalla.html` y hacer doble clic para pantalla completa.
5. **Para el celular hace falta HTTPS** (si no, el navegador no deja usar la cámara en vivo). Lo más simple es un túnel gratuito de Cloudflare:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
   Te da una URL `https://xxxx.trycloudflare.com`: pasala en `PUBLIC_URL` y en la pantalla tocá **Q**: aparece el QR "Agregar cámara". Lo escaneás con el celular del trípode y queda como cámara.
   Sin HTTPS la captura igual funciona, pero abriendo la cámara nativa del teléfono en lugar de la vista en vivo.

### Probar sin IA
`npm run mock`: devuelve la misma foto a los 3 segundos. Sirve para ensayar el circuito.

## Variables

| Variable | Default | |
|---|---|---|
| `AI_PROVIDER` | `openai` | `openai`, `gemini` o `mock` (pruebas) |
| `OPENAI_API_KEY` | — | obligatoria con `openai` |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2` | `gpt-image-2` (≈11–14 s) o `gpt-image-2.6-sunburst` (≈15–18 s, algo más fiel) |
| `OPENAI_FALLBACK_MODEL` | `gpt-image-2` | si el filtro de seguridad rechaza la foto, se reintenta con este modelo (`none` = sin respaldo) |
| `OPENAI_QUALITY` | `low` | `low` (~11 s) es el más rápido; `medium` (~24 s) da algo más de detalle |
| `OPENAI_SIZE` | `auto` | `auto` respeta la orientación de la foto (mejor parecido) |
| `GEMINI_API_KEY` | — | obligatoria con `gemini` |
| `PUBLIC_URL` | — | URL https del túnel (para el QR) |
| `AUTO_APPROVE` | `true` | `false` = el operador aprueba cada foto |
| `ETA_SECONDS` | `12` | duración inicial del reloj; después se ajusta solo al promedio real |
| `GEMINI_MODEL` | `gemini-2.5-flash-image` | modelo de edición de imagen |
| `AI_PROMPT` | ver `ai.js` | prompt de la transformación |
| `OPERATOR_PIN` | `1234` | PIN del panel de operador |
| `PORT` | `3000` | |

## Checklist día del evento
- [ ] Internet en el lugar + hotspot 4G de respaldo
- [ ] Celular del trípode: brillo alto, sin bloqueo de pantalla, cargador conectado
- [ ] Aro de luz de frente, sin contraluz (nada de ventanas detrás del grupo)
- [ ] Marcar en el piso dónde se paran (3–5 chicos, cuerpo medio/entero)
- [ ] Prueba con fotos reales de grupo antes de abrir
- [ ] Después del evento: borrar la carpeta `data/` (fotos de menores)

## Privacidad
Las fotos quedan sólo en `data/` de la notebook y se envían a la API de Gemini para procesarlas. Con la API paga de Google, los datos no se usan para entrenar; con la capa gratuita **sí pueden usarse**, así que para fotos de menores conviene activar facturación en el proyecto de la key.
