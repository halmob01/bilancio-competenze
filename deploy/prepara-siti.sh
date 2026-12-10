#!/usr/bin/env bash
# Portale dello studente — crea il pacchetto dei siti da pubblicare sul server della scuola.
# Mette dentro solo i file che servono ai siti (niente docs, test, script del foglio, programma del server)
# e svuota l'invio al Foglio Google.
#
# Uso (dalla cartella del progetto):  bash deploy/prepara-siti.sh
# Risultato: dist/siti/ e dist/siti-AAAA-MM-GG-<commit>.tar.gz

set -euo pipefail
cd "$(dirname "$0")/.."

# Variabili facoltative (le usa deploy/aggiorna.sh):
#   PORTALE_DIST      dove creare siti/ (predefinito: dist)
#   PORTALE_PERCORSO  cartella dei siti nell'indirizzo, la stessa del server (predefinito: /gcatalfamo/)
#   PORTALE_URL_API   indirizzo dell'API scritto in js/config.js; vuoto = siti senza server, lavoro solo
#                     sul dispositivo (predefinito: PORTALE_PERCORSO + api/)
#   PORTALE_COMMIT    commit da scrivere in versione.txt quando non c'è git (predefinito: git rev-parse)
#   PORTALE_SOLO_CARTELLA=1  non crea il .tar.gz
DIST="${PORTALE_DIST:-dist}"
PERCORSO="${PORTALE_PERCORSO:-/gcatalfamo/}"
URL_API="${PORTALE_URL_API-${PERCORSO}api/}"
rm -rf "$DIST/siti"
mkdir -p "$DIST/siti"

cp -R index.html bilancio cv diario portfolio orientamento docenti js css fonts img "$DIST/siti/"

# Il Foglio Google non si usa più: senza indirizzo il pulsante «Invia al docente» non compare.
cat > "$DIST/siti/js/config.js" <<EOF
/* Configurazione dei siti sul server della scuola.
   urlInvio: vuoto, il Foglio Google non si usa più (il pulsante «Invia al docente» non compare). */
window.BC_CONFIG = {
  urlApi: '${URL_API}',
  urlInvio: ''
};
EOF

COMMIT="${PORTALE_COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo "sconosciuto")}"
DATA=$(date +%Y-%m-%d)
echo "$DATA $COMMIT" > "$DIST/siti/versione.txt"

find "$DIST/siti" -type d -exec chmod 755 {} +
find "$DIST/siti" -type f -exec chmod 644 {} +

if [ "${PORTALE_SOLO_CARTELLA:-0}" = 1 ]; then
  echo "Siti pronti in $DIST/siti ($(find "$DIST/siti" -type f | wc -l) file)"
  exit 0
fi

PACCHETTO="$DIST/siti-$DATA-$COMMIT.tar.gz"
tar -czf "$PACCHETTO" -C "$DIST/siti" --owner=0 --group=0 .
echo "Pacchetto pronto: $PACCHETTO ($(du -h "$PACCHETTO" | cut -f1), $(find "$DIST/siti" -type f | wc -l) file)"
