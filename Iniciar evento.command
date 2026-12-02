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

CF_LOG="$(mktemp)"
cloudflared tunnel --url http://localhost:3000 > "$CF_LOG" 2>&1 &
CF_PID=$!
trap 'kill $CF_PID $SRV_PID 2>/dev/null' EXIT

echo "Abriendo túnel..."
URL=""
for _ in $(seq 1 40); do
  URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$CF_LOG" | head -1)"
  [ -n "$URL" ] && break
  sleep 1
done
if [ -z "$URL" ]; then
  echo "No se pudo abrir el túnel. ¿Hay internet?"; cat "$CF_LOG"
  read -r -p "Enter para cerrar"; exit 1
fi
echo "Túnel listo: $URL"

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
