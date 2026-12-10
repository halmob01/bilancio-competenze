#!/usr/bin/env bash
# Portale dello studente — pubblicazione dal repository clonato sul server (piano §3 bis).
#
# Uso (sul server, da un utente con sudo; lo script sta in /opt/portale/aggiorna.sh):
#   sudo /opt/portale/aggiorna.sh --prepara          una volta sola: clona il repository in /opt/portale/sorgente
#   sudo /opt/portale/aggiorna.sh                    pubblica l'ultima versione di main (chiede conferma)
#   sudo /opt/portale/aggiorna.sh --indietro         rimette la versione pubblicata prima dell'ultimo aggiornamento
#   sudo /opt/portale/aggiorna.sh --prova RAMO       pubblica i soli siti di RAMO in /var/www/html/gcatalfamo-prova/,
#                                                    senza server (il lavoro resta sul dispositivo): per vedere una modifica
#   sudo /opt/portale/aggiorna.sh --stato            che cosa è pubblicato e quali versioni si possono rimettere
#   aggiungere --si per non rispondere alle domande.
#
# Che cosa fa un aggiornamento:
#   1. scarica le novità di main in /opt/portale/sorgente (git, come lo sviluppatore proprietario della cartella:
#      il codice scaricato non viene mai eseguito come root);
#   2. prende quel commit in una cartella di lavoro ed esegue i test con il Node del portale: se uno fallisce si ferma
#      e non pubblica niente;
#   3. prepara i siti (deploy/prepara-siti.sh) e il programma (i file di deploy/elenco-programma.cjs);
#   4. mette da parte la versione pubblicata (siti e programma, in /opt/portale/versioni) e una copia del database;
#   5. copia siti e programma; riavvia il servizio solo se il programma è cambiato;
#   6. controlla che /api/stato risponda: se no, rimette da solo la versione di prima;
#   7. scrive una riga nel registro /var/log/portale-aggiorna.log.
# Nella cartella dei siti tocca solo i file che ha pubblicato lui (elenco in /opt/portale/versioni/siti.elenco):
# gli altri file della cartella restano dove sono.

set -euo pipefail
umask 022

# ---------------------------------------------------------------- impostazioni (si possono cambiare dall'ambiente)
REPOSITORY="${PORTALE_REPOSITORY:-https://github.com/halmob01/bilancio-competenze.git}"
RAMO_PRINCIPALE="${PORTALE_RAMO:-main}"
BASE="${PORTALE_BASE:-/opt/portale}"
SORGENTE="$BASE/sorgente"
APP="$BASE/app"
VERSIONI="$BASE/versioni"
NODE_BIN="$BASE/node/bin"
CONFIG="${PORTALE_CONFIG:-/etc/portale/portale.env}"
SITI="${PORTALE_SITI:-/var/www/html/gcatalfamo}"
SITI_PROVA="${PORTALE_SITI_PROVA:-/var/www/html/gcatalfamo-prova}"
REGISTRO="${PORTALE_REGISTRO:-/var/log/portale-aggiorna.log}"
SERVIZIO="portale"
UTENTE_SERVIZIO="portale"
TENERE=5   # versioni messe da parte e copie del database prima degli aggiornamenti

MODO="aggiorna"; RAMO="$RAMO_PRINCIPALE"; SI=0; SVILUPPATORE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --prepara) MODO="prepara" ;;
    --indietro) MODO="indietro" ;;
    --stato) MODO="stato" ;;
    --prova) MODO="prova"; RAMO="${2:-}"; [ -n "$RAMO" ] || { echo "Manca il nome del ramo: --prova RAMO"; exit 2; }; shift ;;
    --sviluppatore) SVILUPPATORE="${2:-}"; shift ;;
    --si) SI=1 ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "Opzione sconosciuta: $1 (vedi --help)"; exit 2 ;;
  esac
  shift
done

ok()    { printf '  [ok]  %s\n' "$*"; }
nota()  { printf '  [--]  %s\n' "$*"; }
ferma() { printf '  [NO]  %s\n' "$*" >&2; exit 1; }
chiedi() {
  [ "$SI" = 1 ] && return 0
  local r; read -r -p "  $1 Scrivi «si» per continuare: " r || r=""
  [ "$r" = "si" ] || { echo "  Annullato, nessuna modifica."; exit 0; }
}
registra() { printf '%s %s\n' "$(date '+%F %T')" "$*" >> "$REGISTRO"; }

[ "$(id -u)" = 0 ] || ferma "Serve sudo: sudo $0"
# Si lavora da / : con sudo la cartella corrente è la home di chi lo lancia, che gli utenti portale e
# sviluppatore possono non poter leggere (Node vi cerca un package.json e si ferma).
QUESTO_SCRIPT="$(readlink -f "$0")"
cd /
case "$RAMO" in -*|*..*|*[!A-Za-z0-9._/-]*) ferma "nome di ramo non valido: $RAMO" ;; esac

# Un aggiornamento alla volta.
exec 9>/run/portale-aggiorna.lock
flock -n 9 || ferma "c'è già un aggiornamento in corso"

# Lo sviluppatore: chi possiede il repository (o il programma, la prima volta). Git, test e preparazione dei siti
# girano come lui, mai come root.
if [ -z "$SVILUPPATORE" ]; then
  if [ -d "$SORGENTE" ]; then SVILUPPATORE=$(stat -c %U "$SORGENTE"); else SVILUPPATORE=$(stat -c %U "$APP" 2>/dev/null || echo root); fi
fi
[ "$SVILUPPATORE" != root ] || ferma "indica l'utente sviluppatore: --sviluppatore NOME (git e test non girano come root)"
id "$SVILUPPATORE" >/dev/null 2>&1 || ferma "l'utente $SVILUPPATORE non esiste"
CASA_SVILUPPATORE=$(getent passwd "$SVILUPPATORE" | cut -d: -f6)
come_sviluppatore() {
  runuser -u "$SVILUPPATORE" -- env -i HOME="$CASA_SVILUPPATORE" PATH="$NODE_BIN:/usr/bin:/bin" LANG=C.UTF-8 "$@"
}

PORTA=3100; PERCORSO=/gcatalfamo/; DATI=/var/lib/portale
if [ -r "$CONFIG" ]; then
  PORTA=$(sed -n 's/^PORTALE_PORTA=//p' "$CONFIG" | tail -1); PORTA=${PORTA:-3100}
  PERCORSO=$(sed -n 's/^PORTALE_PERCORSO=//p' "$CONFIG" | tail -1); PERCORSO=${PERCORSO:-/gcatalfamo/}
  DATI=$(sed -n 's/^PORTALE_DATI=//p' "$CONFIG" | tail -1); DATI=${DATI:-/var/lib/portale}
fi

# ---------------------------------------------------------------- funzioni comuni
stato_api() {   # stampa la risposta di /api/stato oppure niente
  "$NODE_BIN/node" -e "fetch('http://127.0.0.1:$PORTA/api/stato').then(r=>r.json()).then(j=>{if(j.ok)console.log(JSON.stringify(j))}).catch(()=>{})" 2>/dev/null || true
}
schema_api() { stato_api | sed -n 's/.*"schema":\([0-9]*\).*/\1/p'; }

controlla_servizio() {   # aspetta fino a 20 secondi che il programma risponda
  local i s
  for i in $(seq 1 20); do
    s=$(stato_api)
    if [ -n "$s" ]; then ok "il programma risponde: $s"; return 0; fi
    sleep 1
  done
  return 1
}

elenco_valido() {   # un elenco di file pubblicati: solo percorsi relativi, senza «..»
  grep -v -E '^(/|\.\./)|/\.\./' "$1" || true
}

# Mette da parte la versione pubblicata: programma intero, siti secondo l'elenco, commit e schema.
metti_da_parte() {
  local dest="$VERSIONI/salvate/$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$dest/siti"
  [ -d "$APP" ] && cp -a "$APP" "$dest/app"
  local elenco="$VERSIONI/siti.elenco"
  if [ ! -f "$elenco" ]; then
    # Prima volta (siti caricati a mano): si salvano i file con lo stesso nome di quelli nuovi.
    (cd "$1" && find . -type f) | sed 's|^\./||' | while read -r f; do if [ -f "$SITI/$f" ]; then echo "$f"; fi; done > "$dest/siti.elenco"
  else
    elenco_valido "$elenco" > "$dest/siti.elenco"
  fi
  (cd "$SITI" && while read -r f; do if [ -f "$f" ]; then printf '%s\0' "$f"; fi; done < "$dest/siti.elenco" | xargs -0 -r cp -a --parents -t "$dest/siti")
  cat "$VERSIONI/pubblicata" > "$dest/pubblicata" 2>/dev/null || echo "sconosciuta (installazione a mano)" > "$dest/pubblicata"
  schema_api > "$dest/schema"
  # Si tengono le ultime $TENERE.
  ls -1d "$VERSIONI"/salvate/*/ 2>/dev/null | sort | head -n -"$TENERE" | xargs -r rm -rf || true
  echo "$dest"
}

# Copia i siti nella cartella pubblica e toglie i file pubblicati prima che non ci sono più.
copia_siti() {   # $1 cartella con i siti nuovi, $2 elenco dei file nuovi
  local gruppo; gruppo=$(stat -c %G "$SITI")
  # Si copiano le voci DENTRO la cartella (non «$1/»): così la cartella dei siti, che può essere di un altro
  # utente, non cambia proprietario né permessi.
  ( shopt -s dotglob nullglob; voci=("$1"/*); [ ${#voci[@]} -eq 0 ] || \
    rsync -rlptog --chown="$SVILUPPATORE:$gruppo" --chmod=D755,F644 -- "${voci[@]}" "$SITI/" )
  if [ -f "$VERSIONI/siti.elenco" ]; then
    elenco_valido "$VERSIONI/siti.elenco" | sort > "$VERSIONI/.vecchio"
    sort "$2" > "$VERSIONI/.nuovo"
    comm -23 "$VERSIONI/.vecchio" "$VERSIONI/.nuovo" | while read -r f; do rm -f -- "$SITI/$f"; done
    rm -f "$VERSIONI/.vecchio" "$VERSIONI/.nuovo"
  fi
  cp "$2" "$VERSIONI/siti.elenco"
}

copia_programma() {   # $1 cartella con il programma nuovo
  rsync -rlptog --delete --chown="$SVILUPPATORE:$UTENTE_SERVIZIO" --chmod=D2750,F640 "$1/" "$APP/"
}

# Rimette una versione messa da parte.
rimetti() {   # $1 cartella in $VERSIONI/salvate
  local v="$1"
  (cd "$v/siti" && find . -type f) | sed 's|^\./||' | sort > "$VERSIONI/.salvati"
  copia_siti "$v/siti" "$VERSIONI/.salvati"
  rm -f "$VERSIONI/.salvati"
  if [ -d "$v/app" ]; then copia_programma "$v/app"; fi
  cp "$v/pubblicata" "$VERSIONI/pubblicata"
  systemctl restart "$SERVIZIO"
}

# ---------------------------------------------------------------- --prepara
prepara() {
  echo "Preparazione"
  command -v git >/dev/null || ferma "manca git (apt install git, da concordare con il collega)"
  command -v rsync >/dev/null || ferma "manca rsync"
  [ -x "$NODE_BIN/node" ] || ferma "manca il Node del portale: prima deploy/installa-portale.sh"
  mkdir -p "$VERSIONI/salvate"; chmod 700 "$VERSIONI"
  touch "$REGISTRO"; chmod 640 "$REGISTRO"
  if [ -d "$SORGENTE/.git" ]; then nota "il repository c'è già in $SORGENTE"; else
    mkdir -p "$SORGENTE"; chown "$SVILUPPATORE:$SVILUPPATORE" "$SORGENTE"; chmod 750 "$SORGENTE"
    come_sviluppatore git clone --quiet --branch "$RAMO_PRINCIPALE" "$REPOSITORY" "$SORGENTE"
    ok "repository clonato in $SORGENTE (proprietario $SVILUPPATORE)"
  fi
  ok "pronto: sudo $0 per pubblicare"
}

# ---------------------------------------------------------------- --stato
stato() {
  echo "Pubblicata: $(cat "$VERSIONI/pubblicata" 2>/dev/null || echo 'niente da aggiorna.sh')"
  echo "Programma: $(stato_api || true)"
  echo "Versioni messe da parte (--indietro rimette l'ultima):"
  local v
  for v in $(ls -1d "$VERSIONI"/salvate/*/ 2>/dev/null | sort -r || true); do echo "  $(basename "$v")  $(cat "$v/pubblicata")"; done
  echo "Ultime righe del registro:"
  tail -n 5 "$REGISTRO" 2>/dev/null | sed 's/^/  /' || true
}

# ---------------------------------------------------------------- --indietro
indietro() {
  local v; v=$(ls -1d "$VERSIONI"/salvate/*/ 2>/dev/null | sort | tail -1 || true)
  [ -n "$v" ] || ferma "non c'è nessuna versione messa da parte"
  v="${v%/}"
  echo "Pubblicata ora:   $(cat "$VERSIONI/pubblicata" 2>/dev/null || echo sconosciuta)"
  echo "Si rimette:       $(cat "$v/pubblicata") (messa da parte il $(basename "$v"))"
  local s_ora s_prima; s_ora=$(schema_api); s_prima=$(cat "$v/schema" 2>/dev/null || true)
  if [ -n "$s_ora" ] && [ -n "$s_prima" ] && [ "$s_ora" != "$s_prima" ]; then
    echo "ATTENZIONE: il database è già allo schema $s_ora, la versione da rimettere usava lo schema $s_prima."
    echo "Il programma vecchio potrebbe non partire. La copia del database di prima è in $DATI/backup/prima-aggiornamento-*.sqlite."
  fi
  chiedi "I dati degli studenti non vengono toccati."
  rimetti "$v"
  if controlla_servizio; then
    rm -rf "$v"
    registra "indietro ok: $(cat "$VERSIONI/pubblicata")"
    ok "rimessa la versione $(cat "$VERSIONI/pubblicata")"
  else
    registra "indietro FALLITO: il programma non risponde"
    ferma "il programma non risponde: guarda journalctl -u $SERVIZIO -n 50"
  fi
}

# ---------------------------------------------------------------- aggiornamento e prova
prendi_commit() {   # scarica il ramo e prepara la cartella di lavoro: imposta COMMIT, CORTO, LAVORO
  [ -d "$SORGENTE/.git" ] || ferma "manca il repository: sudo $0 --prepara"
  echo "Scarico le novità di $RAMO..."
  come_sviluppatore git -C "$SORGENTE" fetch --quiet origin "+refs/heads/$RAMO:refs/remotes/origin/$RAMO" \
    || ferma "git fetch non riuscito (rete? nome del ramo?)"
  COMMIT=$(come_sviluppatore git -C "$SORGENTE" rev-parse "refs/remotes/origin/$RAMO")
  CORTO=$(come_sviluppatore git -C "$SORGENTE" rev-parse --short "$COMMIT")
  if [ "$RAMO" = "$RAMO_PRINCIPALE" ]; then
    come_sviluppatore git -C "$SORGENTE" merge --quiet --ff-only "$COMMIT" \
      || ferma "in $SORGENTE ci sono modifiche fatte a mano: il repository sul server non si modifica"
  fi
  LAVORO=$(mktemp -d /tmp/portale-aggiorna.XXXXXX)
  chown "$SVILUPPATORE" "$LAVORO"; chmod 700 "$LAVORO"
  come_sviluppatore sh -c "mkdir '$LAVORO/src' && git -C '$SORGENTE' archive '$COMMIT' | tar -x -C '$LAVORO/src'"
  ok "commit $CORTO di $RAMO"
}

esegui_test() {
  echo "Test..."
  if come_sviluppatore sh -c "cd '$LAVORO/src' && node --disable-warning=ExperimentalWarning --test tests/*.test.cjs" > "$LAVORO/test.txt" 2>&1; then
    ok "test: $(sed -n 's/^ℹ pass //p' "$LAVORO/test.txt") superati"
  else
    tail -n 30 "$LAVORO/test.txt"
    registra "$MODO $RAMO $CORTO FERMATO: test non superati"
    ferma "i test non passano: non pubblico niente"
  fi
}

prepara_siti() {   # $1 percorso nell'indirizzo, $2 indirizzo dell'API (vuoto = senza server)
  come_sviluppatore env PORTALE_DIST="$LAVORO/dist" PORTALE_PERCORSO="$1" PORTALE_URL_API="$2" PORTALE_COMMIT="$CORTO" \
    PORTALE_SOLO_CARTELLA=1 bash "$LAVORO/src/deploy/prepara-siti.sh" > /dev/null
  (cd "$LAVORO/dist/siti" && find . -type f) | sed 's|^\./||' | sort > "$LAVORO/siti.elenco"
  ok "siti pronti: $(wc -l < "$LAVORO/siti.elenco") file"
}

prepara_programma() {
  come_sviluppatore node "$LAVORO/src/deploy/elenco-programma.cjs" "$LAVORO/src" > "$LAVORO/programma.elenco" \
    || ferma "elenco dei file del programma non valido"
  mkdir -p "$LAVORO/app"
  (cd "$LAVORO/src" && xargs -a "$LAVORO/programma.elenco" -d '\n' cp --parents -t "$LAVORO/app")
  # Il programma è CommonJS: un package.json con "type" in una cartella più in alto non deve cambiarlo.
  printf '{ "type": "commonjs", "private": true }\n' > "$LAVORO/app/package.json"
  ok "programma pronto: $(wc -l < "$LAVORO/programma.elenco") file"
}

aggiorna() {
  echo "Pubblicazione di $RAMO in $SITI e $APP"
  [ -d "$SITI" ] || ferma "manca la cartella dei siti $SITI"
  prendi_commit
  local prima; prima=$(sed -n '1s/ .*//p' "$VERSIONI/pubblicata" 2>/dev/null || true)
  if [[ "$prima" =~ ^[0-9a-f]{7,40}$ ]]; then
    echo "  Novità da $prima:"
    come_sviluppatore git -C "$SORGENTE" log --oneline --no-decorate "$prima..$COMMIT" 2>/dev/null | head -20 | sed 's/^/    /' || true
  fi
  esegui_test
  prepara_siti "$PERCORSO" "${PERCORSO}api/"
  prepara_programma
  chiedi "Pubblico il commit $CORTO?"

  echo "Pubblicazione"
  # Copia del database prima di cambiare il programma (le migrazioni cambiano lo schema).
  local copia="$DATI/backup/prima-aggiornamento-$(date +%Y%m%d-%H%M%S).sqlite"
  if [ -f "$DATI/portale.sqlite" ]; then
    runuser -u "$UTENTE_SERVIZIO" -- "$NODE_BIN/node" --disable-warning=ExperimentalWarning -e \
      "const DB=require('$APP/server/db.js');const db=DB.apri('$DATI/portale.sqlite');DB.copia(db,'$copia').then(()=>db.close())" \
      || ferma "copia del database non riuscita: non pubblico niente"
    ls -1 "$DATI"/backup/prima-aggiornamento-*.sqlite 2>/dev/null | sort | head -n -"$TENERE" | xargs -r rm -f || true
    ok "database copiato in $copia"
  fi
  local salvata; salvata=$(metti_da_parte "$LAVORO/dist/siti")
  ok "versione di prima messa da parte in $salvata"

  local cambiato=1
  diff -rq "$LAVORO/app" "$APP" >/dev/null 2>&1 && cambiato=0
  copia_siti "$LAVORO/dist/siti" "$LAVORO/siti.elenco"
  ok "siti copiati"
  copia_programma "$LAVORO/app"
  echo "$CORTO $RAMO $(date '+%F %T')" > "$VERSIONI/pubblicata"
  if [ "$cambiato" = 1 ]; then systemctl restart "$SERVIZIO"; ok "programma cambiato: servizio riavviato"; else nota "programma uguale: niente riavvio"; fi

  if controlla_servizio; then
    registra "aggiornamento $RAMO $CORTO ok"
    if ! cmp -s "$LAVORO/src/deploy/aggiorna.sh" "$QUESTO_SCRIPT"; then
      nota "deploy/aggiorna.sh è cambiato: per usarlo  sudo install -m 755 $SORGENTE/deploy/aggiorna.sh $QUESTO_SCRIPT"
    fi
    ok "pubblicato $CORTO"
  else
    echo "  Il programma non risponde: rimetto la versione di prima."
    rimetti "$salvata"
    if controlla_servizio; then
      rm -rf "$salvata"
      registra "aggiornamento $RAMO $CORTO FALLITO, rimessa la versione di prima"
      ferma "aggiornamento non riuscito, rimessa la versione di prima (journalctl -u $SERVIZIO -n 50)"
    fi
    registra "aggiornamento $RAMO $CORTO FALLITO e ripristino FALLITO"
    ferma "anche la versione di prima non risponde: journalctl -u $SERVIZIO -n 50"
  fi
}

prova() {
  echo "Prova del ramo $RAMO in $SITI_PROVA (solo i siti, senza server)"
  prendi_commit
  esegui_test
  local nome; nome=$(basename "$SITI_PROVA")
  prepara_siti "/$nome/" ""
  chiedi "Pubblico i siti di $RAMO ($CORTO) in $SITI_PROVA?"
  mkdir -p "$SITI_PROVA"
  rsync -rlptog --delete --chown="$SVILUPPATORE:$(stat -c %G "$(dirname "$SITI_PROVA")")" --chmod=D755,F644 \
    "$LAVORO/dist/siti/" "$SITI_PROVA/"
  chown "$SVILUPPATORE:$(stat -c %G "$(dirname "$SITI_PROVA")")" "$SITI_PROVA"; chmod 755 "$SITI_PROVA"
  registra "prova $RAMO $CORTO ok"
  ok "pubblicato: ${SITI_PROVA#/var/www/html}/ (il lavoro resta sul dispositivo, nessun dato sul server)"
}

LAVORO=""
trap '[ -n "$LAVORO" ] && rm -rf "$LAVORO"' EXIT

case "$MODO" in
  prepara) prepara ;;
  stato) stato ;;
  indietro) indietro ;;
  prova) prova ;;
  aggiorna) aggiorna ;;
esac
