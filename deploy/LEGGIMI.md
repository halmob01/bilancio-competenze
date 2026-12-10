# Il portale dello studente sul server della scuola

Guida passo per passo: installazione, aggiornamento, ritorno indietro, disinstallazione. Scritta il 10 dicembre 2026, dopo l'installazione di prova su `afolmet-rozzano.sytes.net` (Debian 13.7, Apache 2.4).

**Fase di prova, solo dati finti.** Sullo stesso nome di dominio gli studenti pubblicano pagine PHP e JavaScript: una loro pagina potrebbe leggere quello che il portale salva nel browser e chiamare l'API a nome di chi la apre. I dati veri arrivano solo con un nome di dominio dedicato al portale, senza PHP, e con il parere del DPO (§9).

Nessuna password, passphrase o chiave va scritta in questo file, nei commit o nei comandi salvati.

---

## 0. Che cosa c'è e dove

| Cosa | Dove | Di chi |
|---|---|---|
| Siti (pubblici) | `/var/www/html/gcatalfamo/` → `https://afolmet-rozzano.sytes.net/gcatalfamo/` | sviluppatore, gruppo `webdev`, 755/644 |
| Pannello docenti | `https://afolmet-rozzano.sytes.net/gcatalfamo/docenti/` (nessun link dalla home degli studenti) | |
| Programma Node | `/opt/portale/app/` (solo i file che servono, vedi `deploy/elenco-programma.cjs`) | sviluppatore, gruppo `portale`, 2750/640 |
| Node.js v26.13.1 | `/opt/portale/node-v26.13.1/`, collegamento `/opt/portale/node` | root |
| Repository clonato | `/opt/portale/sorgente/` (mai sotto `/var/www/html`) | sviluppatore |
| Versioni messe da parte | `/opt/portale/versioni/` | root, 700 |
| Script di aggiornamento | `/opt/portale/aggiorna.sh` | root, 755 |
| Dati: database, foto, file, backup | `/var/lib/portale/` | solo l'utente `portale`, 700 |
| Configurazione | `/etc/portale/portale.env` | root:portale, 640 |
| Servizio | `/etc/systemd/system/portale.service`, `portale-backup.service`, `portale-backup.timer` | root |
| Inoltro di `/gcatalfamo/api/` | `/etc/apache2/portale/portale-api.conf`, incluso con una riga nel `<VirtualHost *:443>` | root |
| Registro degli aggiornamenti | `/var/log/portale-aggiorna.log` | root |

Il programma ascolta **solo su `127.0.0.1:3100`**: da fuori si raggiunge solo attraverso Apache, in HTTPS.

## 1. Prima di cominciare

- Il server è del collega: **avvisarlo prima** di ogni passo che tocca Apache, systemd o pacchetti, e fare una copia datata di ogni file di configurazione prima di cambiarlo.
- Servono: un account con `sudo` (qui `gcatalfamo`), `git`, `rsync`, `tar`, `xz` e `curl` **oppure** `wget` (sul server della scuola c'è solo `wget`: lo script lo usa da solo).
- Dal PC: `ssh scuola` (alias in `%USERPROFILE%\.ssh\config`, chiave con passphrase). Due segreti diversi, da non confondere:
  - la **passphrase della chiave**, chiesta dal PC («Enter passphrase for key…»);
  - la **password dell'account sul server**, chiesta da sudo («[sudo] password for gcatalfamo»).
  Il server chiude il collegamento se la passphrase non arriva entro circa due minuti.
- Gli script si copiano nella **home** (`scp deploy/installa-portale.sh scuola:`), **mai** in `/var/www/html`, dove chiunque potrebbe scaricarli.
- Su Windows la copia del repository deve avere gli a capo Linux, altrimenti gli script non partono sul server: `git config core.autocrlf false` e `git config core.eol lf` prima di clonare o di ricaricare i file.

## 2. Installazione (una volta sola)

### Passo 1. Node, utente e cartelle

```sh
sudo bash ~/installa-portale.sh --controlla                   # solo controlli
sudo bash ~/installa-portale.sh --sviluppatore gcatalfamo     # installa (chiede «si»)
```

Scarica Node controllando l'impronta SHA-256 scritta nello script (presa da `SHASUMS256.txt` di nodejs.org, con la firma verificata), crea l'utente `portale`, `/opt/portale`, `/var/lib/portale`, `/etc/portale/portale.env`. Non tocca Apache, systemd o pacchetti.

**Aggiornare Node** (solo versioni di sicurezza della linea 26 LTS): nuovo `NODE_VERSIONE` e nuove impronte nello script, controllando la firma di `SHASUMS256.txt` con le chiavi dell'elenco dei rilasci di Node; poi si rilancia lo script, che crea la cartella nuova e sposta il collegamento `/opt/portale/node`; infine `sudo systemctl restart portale`.

### Passo 2. Configurazione

In `/etc/portale/portale.env` (prima: `sudo cp -p /etc/portale/portale.env /etc/portale/portale.env.AAAA-MM-GG`):

```
PORTALE_ORIGINE=https://afolmet-rozzano.sytes.net
PORTALE_PERCORSO=/gcatalfamo/
```

`PORTALE_ORIGINE` è l'indirizzo dei siti senza la barra finale: le richieste che scrivono, se arrivano da un'altra origine, ricevono 403.

### Passo 3. Il servizio

```sh
sudo install -o root -g root -m 644 portale.service portale-backup.service portale-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now portale portale-backup.timer
systemctl status portale
sudo ss -ltnp | grep 3100            # deve dire 127.0.0.1:3100
```

Il servizio parte come utente `portale`, con al massimo 400 MB di memoria e il 50% del processore, e può scrivere solo in `/var/lib/portale`.

Il programma si copia con `aggiorna.sh` (passo 8). Per la primissima prova, prima di `aggiorna.sh`, si possono copiare a mano i file elencati da `node deploy/elenco-programma.cjs`, mantenendo i percorsi relativi.

### Passo 4. Copia notturna

È il timer del passo 3: ogni notte alle 2:17, con un ritardo casuale fino a 10 minuti. Tiene 7 copie giornaliere, 4 settimanali e 12 mensili in `/var/lib/portale/backup/` e specchia foto e allegati. Le copie **restano sullo stesso server**: vedi §9.

```sh
sudo systemctl start portale-backup.service     # copia subito
sudo ls -la /var/lib/portale/backup
systemctl list-timers portale-backup.timer       # prossima copia
```

### Passo 5. Apache

```sh
sudo a2enmod proxy proxy_http
sudo mkdir -p /etc/apache2/portale
sed 's/PERCORSO/gcatalfamo/g' apache-portale-api.conf > portale-api.conf
sudo install -o root -g root -m 644 portale-api.conf /etc/apache2/portale/portale-api.conf
sudo cp -p /etc/apache2/sites-available/000-default-le-ssl.conf /etc/apache2/sites-available/000-default-le-ssl.conf.AAAA-MM-GG
```

Poi aggiungere **una riga** subito prima di `</VirtualHost>` nel blocco `<VirtualHost *:443>` (non in `conf-enabled`, che varrebbe anche per la porta 80):

```
Include /etc/apache2/portale/portale-api.conf
```

E infine:

```sh
sudo apache2ctl configtest        # deve dire «Syntax OK»: altrimenti rimettere la copia e fermarsi
sudo systemctl reload apache2     # ricarica senza interrompere chi sta usando il sito
```

Prova: `https://afolmet-rozzano.sytes.net/gcatalfamo/api/stato` risponde `{"ok":true,…}`; `…/api/io` risponde 401.

### Passo 6. I siti

Con `aggiorna.sh` (passo 8). In alternativa, senza git sul server: `bash deploy/prepara-siti.sh` sul PC (in Git Bash) crea `dist/siti-AAAA-MM-GG-<commit>.tar.gz` con `urlApi` = `/gcatalfamo/api/` e `urlInvio` vuoto; si carica nella cartella e si estrae:

```sh
scp dist/siti-*.tar.gz scuola:
ssh scuola
cd /var/www/html/gcatalfamo && tar -xzf ~/siti-*.tar.gz --no-same-owner && rm ~/siti-*.tar.gz
find . -mindepth 1 -type d -exec chmod 755 {} + ; find . -type f -user "$USER" -exec chmod 644 {} +
```

`tar` avvisa che non può cambiare i permessi della cartella principale (è di un altro utente): è normale, i file sono estratti.

### Passo 7. Il primo docente amministratore

Lo lancia il docente, perché la password provvisoria compare solo nel suo terminale:

```sh
ssh -t scuola "sudo -u portale /opt/portale/node/bin/node --disable-warning=ExperimentalWarning /opt/portale/app/server/amministra.js crea-docente nome.cognome@esempio.it 'Nome Cognome' --admin"
```

La password provvisoria si cambia al primo accesso al pannello. Gli altri docenti li crea l'amministratore dal pannello. Altri comandi di `amministra.js`: `reimposta-password EMAIL`, `disattiva-docente EMAIL`, `elenco-docenti`, `stato`.

## 3. Aggiornare: `aggiorna.sh` (passo 8)

Una volta sola:

```sh
sudo install -o root -g root -m 755 ~/aggiorna.sh /opt/portale/aggiorna.sh
sudo /opt/portale/aggiorna.sh --prepara        # clona il repository in /opt/portale/sorgente
```

Poi, ogni volta che `main` ha una versione nuova (dopo la pull request):

```sh
sudo /opt/portale/aggiorna.sh
```

Che cosa fa, in ordine:
1. `git fetch` di `main` in `/opt/portale/sorgente`, come lo sviluppatore (il codice scaricato non gira mai come root);
2. esegue i test con il Node del portale: **se uno fallisce si ferma** e non pubblica niente;
3. prepara i siti (`prepara-siti.sh`) e il programma (`elenco-programma.cjs`, più un `package.json` con `"type": "commonjs"`);
4. mostra le novità e chiede conferma (`--si` per non chiederla);
5. copia il database in `/var/lib/portale/backup/prima-aggiornamento-AAAAMMGG-HHMMSS.sqlite` e mette da parte siti e programma pubblicati in `/opt/portale/versioni/salvate/` (ne tiene 5);
6. copia siti e programma; riavvia il servizio **solo se il programma è cambiato** (qualche secondo di interruzione);
7. controlla `/api/stato`: **se non risponde rimette da solo la versione di prima**;
8. scrive una riga in `/var/log/portale-aggiorna.log`.

Nella cartella dei siti tocca solo i file che ha pubblicato lui (elenco in `/opt/portale/versioni/siti.elenco`): gli altri file e la cartella stessa (proprietario, permessi) restano come sono.

Altre opzioni:

| Comando | Che cosa fa |
|---|---|
| `sudo /opt/portale/aggiorna.sh --stato` | versione pubblicata, versioni messe da parte, ultime righe del registro |
| `sudo /opt/portale/aggiorna.sh --indietro` | rimette l'ultima versione messa da parte (siti e programma) e riavvia. I dati non si toccano. Se nel frattempo lo schema del database è cambiato lo dice: la copia di prima è in `backup/prima-aggiornamento-*.sqlite` |
| `sudo /opt/portale/aggiorna.sh --prova RAMO` | pubblica i soli siti di un ramo in `/var/www/html/gcatalfamo-prova/`, **senza server** (`urlApi` vuoto: il lavoro resta sul dispositivo). Crea una cartella pubblica nuova: prima avvisare il collega |
| `sudo sh -c 'PORTALE_RAMO=RAMO /opt/portale/aggiorna.sh'` | pubblica un ramo diverso da `main` come versione vera (solo per prove) |

Se `deploy/aggiorna.sh` cambia, lo script lo dice alla fine: `sudo install -m 755 /opt/portale/sorgente/deploy/aggiorna.sh /opt/portale/aggiorna.sh`.

**Provato il 10/12/2026 sul server:** aggiornamento (188 test superati sul server, riavvio, controllo), `--indietro` (tornata la versione installata a mano il 3/12, file estranei e cartella intatti) e di nuovo aggiornamento. `--prova` non è ancora stato provato.

## 4. Ripristinare il database da una copia

**Non ancora provato.** Si fa solo se il database è rovinato: si perde tutto quello che è stato scritto dopo la copia.

```sh
sudo systemctl stop portale
sudo -u portale cp -p /var/lib/portale/portale.sqlite /var/lib/portale/portale-rovinato-AAAAMMGG.sqlite
sudo -u portale cp -p /var/lib/portale/backup/portale-AAAA-MM-GG.sqlite /var/lib/portale/portale.sqlite
sudo -u portale rm -f /var/lib/portale/portale.sqlite-wal /var/lib/portale/portale.sqlite-shm
sudo systemctl start portale
```

Le foto e i file allegati si rimettono copiando `backup/foto` e `backup/allegati` in `foto` e `allegati`.

## 5. Fermare o togliere tutto

Fermare (i file restano, si riaccende con `enable --now`):

```sh
sudo systemctl disable --now portale portale-backup.timer
```

Togliere l'inoltro di Apache: cancellare la riga `Include /etc/apache2/portale/portale-api.conf` dal VirtualHost (oppure rimettere la copia `000-default-le-ssl.conf.2026-12-03`), poi `sudo apache2ctl configtest && sudo systemctl reload apache2`. I moduli si spengono con `sudo a2dismod proxy_http proxy` (solo se nessun altro li usa).

Togliere tutto il resto:

```sh
sudo rm /etc/systemd/system/portale.service /etc/systemd/system/portale-backup.service /etc/systemd/system/portale-backup.timer
sudo systemctl daemon-reload
sudo bash ~/installa-portale.sh --disinstalla                   # programma, configurazione, utente; i dati restano
sudo bash ~/installa-portale.sh --disinstalla --anche-i-dati    # anche i dati: IRREVERSIBILE
```

I siti in `/var/www/html/gcatalfamo/` si tolgono a mano, guardando prima che cosa c'è.

## 6. Problemi già incontrati

| Sintomo | Causa e rimedio |
|---|---|
| `manca il comando curl` (vecchie versioni dello script) | lo script ora usa `wget` se `curl` non c'è |
| `Connection closed by … port 22` dopo «Enter passphrase» | la passphrase non è arrivata entro circa due minuti: rilanciare e scriverla subito |
| `Sorry, try again` da sudo | è stata scritta la passphrase della chiave al posto della password del server (o il contrario) |
| `Cannot read package config /home/…/package.json: permission denied` | Node lanciato come `portale` da una cartella che `portale` non legge: `aggiorna.sh` ora lavora da `/` |
| Script che non partono (`$'\r': command not found`) | a capo di Windows: vedi §1 |
| Una pagina vuota nel browser alla prima apertura | il browser ha bloccato il caricamento: ricaricare. Il pannello docenti ha un indirizzo suo (`/gcatalfamo/docenti/`) |

## 7. Prima dei dati veri

Condizioni (piano §16, `docs/RIPRESA-BACKEND.md` §7), nessuna ancora soddisfatta:

1. **nome di dominio dedicato** al portale, con un VirtualHost senza PHP e il suo certificato (la configurazione `apache-portale-vhost.conf` è ancora da scrivere);
2. **secondo fattore** per i docenti (TOTP) oppure pannello raggiungibile solo dalla rete della scuola;
3. **backup fuori dal server**, con una prova di ripristino fatta davvero;
4. **aggiornamenti automatici di sicurezza** sul server (`unattended-upgrades`, da decidere con il collega);
5. **parere del DPO**: base giuridica, accesso di tutti i docenti con registro, richieste dei genitori, frase per le aziende, tempi di conservazione.

Con il nome di dominio nuovo cambiano anche `PORTALE_ORIGINE`, `PORTALE_PERCORSO`, la cartella dei siti e i QR dei cartellini (vanno ristampati).
