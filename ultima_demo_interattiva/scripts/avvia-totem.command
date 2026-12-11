#!/bin/bash
# Apre il totem in Google Chrome a schermo intero, con l'audio che parte da solo.
#
# Perche' serve: il browser blocca l'audio finche' qualcuno non tocca la pagina. Il totem e' uno schermo
# senza nessuno che lo tocca, quindi Chrome va aperto con --autoplay-policy=no-user-gesture-required.
# Con questo avvio l'invito «Tocca lo schermo per attivare l'audio» non compare mai: la musica parte da sola.
# In un Chrome normale (senza flag) l'invito compare una volta sola, e il primo tocco sul totem sblocca l'audio per tutta la sessione.
# Il flag vale solo per una finestra nuova di Chrome: per questo uso un profilo dedicato (--user-data-dir)
# e il flag funziona anche se Chrome e' gia' aperto per altro.
#
# Come si usa:
#   doppio clic sul file                         -> apre http://localhost:5173/ (il progetto in locale: npm run dev)
#   ./avvia-totem.command https://indirizzo...   -> apre quell'indirizzo (per esempio il link online del Worker)
#   TOTEM_URL=https://indirizzo... ./avvia-totem.command   -> come sopra, con una variabile
# Per uscire dallo schermo intero: Cmd+Ctrl+F oppure chiudi la finestra (Cmd+Q).

URL="${1:-${TOTEM_URL:-http://localhost:5173/}}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILO="$HOME/.usmaradio-totem-chrome"

if [ ! -x "$CHROME" ]; then
  echo "Non trovo Google Chrome in /Applications. Installalo da https://www.google.com/chrome/ e riprova."
  exit 1
fi

mkdir -p "$PROFILO"
echo "Apro il totem: $URL"
exec "$CHROME" \
  --user-data-dir="$PROFILO" \
  --autoplay-policy=no-user-gesture-required \
  --start-fullscreen \
  --no-first-run \
  --no-default-browser-check \
  --new-window "$URL"
