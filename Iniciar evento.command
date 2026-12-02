#!/bin/bash
# Doble clic para arrancar todo el evento en la Mac:
# túnel HTTPS (para el celular) + app + pantalla en el navegador.
cd "$(dirname "$0")" || exit 1

if [ ! -f config.env ] || grep -q "PEGAR_ACA" config.env; then
  echo "Falta la key de OpenAI: abrí el archivo config.env y pegá tu key en lugar de PEGAR_ACA."
  [ -f config.env ] || echo "OPENAI_API_KEY=PEGAR_ACA" > config.env
  open -e config.env
  read -r -p "Enter para cerrar"
  exit 1
fi

trap 'kill $CF_PID $SRV_PID 2>/dev/null' EXIT

# Túnel HTTPS (cámara en vivo en el celular). Cloudflare limita los túneles gratis
# si se abren muchos seguidos (error 429): se reintenta varias veces.
URL=""
for intento in 1 2 3 4 5; do
  echo "Abriendo túnel (intento $intento de 5)..."
  CF_LOG="$(mktemp)"
  cloudflared tunnel --url http://localhost:3000 > "$CF_LOG" 2>&1 &
  CF_PID=$!
  for _ in $(seq 1 30); do
    URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$CF_LOG" | head -1)"
    [ -n "$URL" ] && break
    kill -0 $CF_PID 2>/dev/null || break   # cloudflared terminó con error
    sleep 1
  done
  [ -n "$URL" ] && break
  kill $CF_PID 2>/dev/null
  grep -q "429" "$CF_LOG" && echo "  Cloudflare pide esperar (429)."
  [ $intento -lt 5 ] && sleep $((intento * 15))
done

if [ -n "$URL" ]; then
  echo "Túnel listo: $URL"
else
  # Plan B: red wifi local. El celular tiene que estar en la MISMA wifi que la Mac.
  # Sin HTTPS el celular usa su cámara nativa en lugar de la vista en vivo (funciona igual).
  IP="$(ipconfig getifaddr en0 || ipconfig getifaddr en1)"
  URL="http://$IP:3000"
  echo "No se pudo abrir el túnel. PLAN B por wifi local: $URL"
  echo "El celular tiene que estar conectado a la MISMA red wifi que esta Mac."
fi

PUBLIC_URL="$URL" node --env-file=config.env server.js &
SRV_PID=$!
sleep 2
open "http://localhost:3000/pantalla.html?qr"

echo
echo "================================================================"
echo " App corriendo. En la pantalla aparece el QR 'Agregar cámara':"
echo " escanealo con el celular del trípode. Tecla Q = mostrar/ocultar."
echo " Panel del operador: http://localhost:3000/operador.html"
echo " Para terminar: cerrá esta ventana."
echo "================================================================"
wait $SRV_PID
