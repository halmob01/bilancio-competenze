/* Bilancio di competenze — interfaccia.
   Costruisce il DOM con nodi e textContent: i testi dello studente non sono mai interpretati come HTML. */
(function () {
  'use strict';

  const D = window.BC_DATI;
  const L = window.BC_LOGICA;
  const URL_INVIO = ((window.BC_CONFIG || {}).urlInvio || '').trim();

  const CHIAVE = 'bilancio-competenze-v1';
  const CHIAVE_POSIZIONE = 'bilancio-competenze-posizione-v1';
  const STATO_TESTO = { vuota: 'Da iniziare', in_corso: 'In corso', completa: 'Completa' };
  // Il bilancio è autovalutazione: non è valutazione né validazione o certificazione delle competenze (D.Lgs. 13/2013).
  // L'unico formato regionale approvato per la correlazione degli esiti è l'Allegato 1 al Decreto 17944/2024.
  const AVVERTENZA = 'Autovalutazione dello studente: non è una valutazione né una certificazione delle competenze (D.Lgs. 13/2013).';

  // Sequenza piatta delle schermate: [indice sezione, indice schermata].
  const SEQUENZA = [];
  D.SEZIONI.forEach(function (s, i) { s.schermate.forEach(function (_, j) { SEQUENZA.push([i, j]); }); });

  let stato = L.statoVuoto();
  let vista = null; // null = home; altrimenti { s, k }
  let ripresa = null; // ultima schermata di lavoro, per «Riprendi»
  let esperienzaAperta = null;
  let archivioDisponibile = true;
  let timerSalva = null;
  let entrata = false; // animazione d'ingresso solo quando si cambia schermata

  const $ = function (id) { return document.getElementById(id); };
  const principale = $('principale');

  // Messaggi e conferme in un dialogo dell'app, al posto di alert e confirm del browser.
  function messaggio(testo, o) {
    const d = $('dialogo-messaggio');
    const opz = o || {};
    if (d.open) d.close();
    $('messaggio-testo').textContent = testo;
    $('messaggio-ok').textContent = opz.ok || 'Va bene';
    $('messaggio-annulla').textContent = opz.annulla || 'Annulla';
    $('messaggio-annulla').hidden = !opz.conferma;
    $('messaggio-ok').onclick = function () { d.close(); if (opz.conferma) opz.conferma(); };
    $('messaggio-annulla').onclick = function () { d.close(); };
    d.showModal();
  }
  function avvisa(testo) { messaggio(testo); }
  function chiedi(testo, ok, conferma, annulla) { messaggio(testo, { ok: ok, conferma: conferma, annulla: annulla }); }

  // Il campo di testo cresce con quello che si scrive.
  function adattaAltezza(el) {
    el.style.height = 'auto';
    if (el.scrollHeight > el.clientHeight) el.style.height = (el.scrollHeight + 2) + 'px';
  }

  // ---------- Costruzione del DOM ----------
  function h(tag, props) {
    const el = document.createElement(tag);
    const p = props || {};
    Object.keys(p).forEach(function (k) {
      const v = p[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) aggiungi(el, arguments[i]);
    return el;
  }
  function aggiungi(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { aggiungi(el, x); }); return; }
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }

  function pieno(v) { return typeof v === 'string' && v.trim() !== ''; }

  // ---------- Archivio locale ----------
  // M: come localStorage, ma separato per studente e copiato sul server quando lo studente è entrato (js/archivio.js).
  const ARCH = window.BC_ARCHIVIO;
  const M = ARCH.memoria;
  function caricaArchivio() {
    try {
      const grezzo = M.getItem(CHIAVE);
      if (grezzo) {
        const dati = JSON.parse(grezzo);
        portaIlCurriculum(dati);
        stato = L.normalizza(dati);
      }
      // Indirizzo, anno, nome e classe già detti al server o in un altro sito non si chiedono di nuovo.
      const comune = ARCH.profiloComune ? ARCH.profiloComune() : {};
      ['indirizzo', 'anno', 'nome', 'classe'].forEach(function (k) { if (!stato.profilo[k] && comune[k]) stato.profilo[k] = comune[k]; });
      const pos = JSON.parse(M.getItem(CHIAVE_POSIZIONE) || 'null');
      if (pos && D.SEZIONI[pos.s] && D.SEZIONI[pos.s].schermate[pos.k]) ripresa = { s: pos.s, k: pos.k };
    } catch (e) {
      archivioDisponibile = false;
    }
  }

  // Una versione precedente conservava il curriculum dentro il bilancio. Prima che il bilancio lo lasci cadere salvandosi,
  // lo si mette al sicuro nel salvataggio del sito del curriculum (una volta sola: se c'è già, non si tocca).
  function portaIlCurriculum(dati) {
    try {
      if (!window.BC_CV || M.getItem(window.BC_CV.CHIAVE)) return;
      const vecchio = window.BC_CV.daBilancioVecchio(dati);
      if (vecchio) M.setItem(window.BC_CV.CHIAVE, JSON.stringify(vecchio));
    } catch (e) { /* il curriculum resta nella copia scaricata */ }
  }

  function scriviArchivio() {
    stato.aggiornato = new Date().toISOString();
    try {
      M.setItem(CHIAVE, JSON.stringify(stato));
      archivioDisponibile = true;
      const ora = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
      $('salvato').textContent = 'Salvato alle ' + ora;
    } catch (e) {
      archivioDisponibile = false;
      $('salvato').textContent = 'Non salvato: scarica una copia';
    }
  }

  function modificato() {
    $('salvato').textContent = 'Modifiche in corso';
    clearTimeout(timerSalva);
    timerSalva = setTimeout(scriviArchivio, 500);
    aggiornaIndice();
  }

  function salvaPosizione() {
    try { M.setItem(CHIAVE_POSIZIONE, JSON.stringify(ripresa)); } catch (e) { /* facoltativo */ }
  }

  window.addEventListener('pagehide', function () {
    if (timerSalva) { clearTimeout(timerSalva); scriviArchivio(); }
  });

  // ---------- Navigazione ----------
  function posizione() {
    if (!vista) return -1;
    return SEQUENZA.findIndex(function (x) { return x[0] === vista.s && x[1] === vista.k; });
  }

  function vai(s, k, opzioni) {
    vista = (s === null) ? null : { s: s, k: k || 0 };
    if (vista) { ripresa = vista; salvaPosizione(); }
    if (!opzioni || !opzioni.tieniEsperienza) esperienzaAperta = null;
    entrata = true;
    disegna();
    entrata = false;
    window.scrollTo(0, 0);
    const titolo = principale.querySelector('h1, h2');
    if (titolo) { titolo.setAttribute('tabindex', '-1'); titolo.focus({ preventScroll: true }); }
  }

  function vaiA(sezioneId, schermataId, esperienzaId) {
    const s = D.SEZIONI.findIndex(function (x) { return x.id === sezioneId; });
    let trovata = D.SEZIONI[s].schermate.findIndex(function (x) { return x.id === schermataId; });
    // Una situazione di «Che cosa so fare» si apre nel secondo tempo, quello degli esempi.
    if (sezioneId === 'sofare' && trovata === -1 && D.SITUAZIONI.some(function (x) { return x.id === schermataId; })) {
      trovata = D.SEZIONI[s].schermate.findIndex(function (x) { return x.id === 'esempi'; });
      situazioneAperta = schermataId;
    }
    const k = Math.max(0, trovata);
    esperienzaAperta = esperienzaId || null;
    vai(s, k, { tieniEsperienza: true });
    // Una domanda dello sguardo critico è un blocco della schermata: ci si porta lì.
    const ancora = trovata === -1 ? $('blocco-sg-' + schermataId) : null;
    if (ancora) { ancora.scrollIntoView(); ancora.focus({ preventScroll: true }); }
  }

  function passo(delta) {
    const i = posizione() + delta;
    if (i < 0) vai(null);
    else if (i < SEQUENZA.length) vai(SEQUENZA[i][0], SEQUENZA[i][1]);
  }

  // Ridisegna la schermata corrente mantenendo il punto di lavoro.
  function ridisegna(idFocus) {
    const y = window.scrollY;
    disegna();
    window.scrollTo(0, y);
    if (idFocus && $(idFocus)) $(idFocus).focus({ preventScroll: true });
  }

  // Sul telefono la voce aperta sta sotto l'elenco: ci si porta lì, così si vede subito.
  function dettaglioInVista() {
    if (largo()) return;
    const d = principale.querySelector('.ed--aperto .ed__dettaglio');
    if (d && d.scrollIntoView) d.scrollIntoView({ block: 'start' });
  }

  // ---------- Indice (rail e dialogo) ----------
  function vociIndice(classe) {
    const av = L.avanzamento(stato);
    return D.SEZIONI.map(function (s, i) {
      return h('li', null, h('button', {
        type: 'button', class: classe,
        'aria-current': vista && vista.s === i ? 'step' : null,
        'data-stato': av.stati[i],
        onclick: function () { if ($('dialogo-indice').open) $('dialogo-indice').close(); vai(i, 0); }
      },
        h('span', { class: 'meta rail__num', text: String(i + 1).padStart(2, '0') }),
        h('span', { class: 'rail__nome', text: s.titolo }),
        h('span', { class: 'meta rail__stato', text: STATO_TESTO[av.stati[i]] })
      ));
    });
  }

  function aggiornaIndice() {
    const rail = $('rail-elenco');
    if (rail) { rail.textContent = ''; aggiungi(rail, vociIndice('rail__voce')); }
    const el = $('indice-elenco');
    el.textContent = '';
    aggiungi(el, vociIndice('indice-dialogo__voce'));
    if (vista) $('tappa-stato').textContent = STATO_TESTO[L.statoSezione(stato, D.SEZIONI[vista.s].id)];
  }

  function aggiornaTestata() {
    $('tappa-mobile').hidden = !vista;
    // La traccia con i cerchi c'è anche nella prima pagina (nessun cerchio pieno finché non si comincia).
    $('avanzamento').hidden = false;
    const i = posizione();
    $('barra').style.width = vista ? ((i + 1) / SEQUENZA.length * 100) + '%' : '0%';
    // Nodi circolari in corrispondenza delle sezioni, senza alterare la navigazione.
    const avanzamento = $('avanzamento');
    avanzamento.querySelectorAll('.avanzamento__nodo').forEach(function (n) { n.remove(); });
    D.SEZIONI.forEach(function (sezione, indice) {
      const primaSchermata = SEQUENZA.findIndex(function (t) { return t[0] === indice; });
      const percentuale = D.SEZIONI.length === 1 ? 50 : (primaSchermata / (SEQUENZA.length - 1)) * 100;
      const nodo = document.createElement('span');
      nodo.className = 'avanzamento__nodo' + (vista && indice === vista.s ? ' avanzamento__nodo--attivo' : vista && indice < vista.s ? ' avanzamento__nodo--completato' : '');
      nodo.style.left = percentuale + '%';
      nodo.setAttribute('aria-hidden', 'true');
      avanzamento.appendChild(nodo);
    });
    if (vista) $('tappa-nome').textContent = D.SEZIONI[vista.s].titolo;
  }

  // ---------- Elementi ricorrenti ----------
  function campo(o) {
    const id = o.id;
    const sugg = o.suggerimento ? h('p', { class: 'campo__suggerimento', id: id + '-sugg', text: o.suggerimento }) : null;
    let controllo;
    if (o.area) {
      controllo = h('textarea', {
        id: id, class: [o.lungo ? 'lungo' : '', o.libro ? 'libro' : ''].join(' ').trim() || null,
        rows: o.righe || null, maxlength: o.max || 4000,
        'aria-describedby': sugg ? id + '-sugg' : null,
        'aria-labelledby': o.etichettaDa || null,
        value: o.valore || '',
        oninput: function (e) { o.aggiorna(e.target.value); adattaAltezza(e.target); modificato(); }
      });
    } else {
      controllo = h('input', {
        type: o.tipo || 'text', id: id, maxlength: o.max || 200, autocomplete: o.autocomplete || 'off',
        'aria-describedby': sugg ? id + '-sugg' : null,
        value: o.valore || '',
        oninput: function (e) { o.aggiorna(e.target.value); modificato(); }
      });
    }
    return h('div', { class: 'campo' },
      o.etichetta ? h('label', { for: id, text: o.etichetta }) : null,
      sugg, controllo);
  }

  function gruppoScelte(o) {
    return h('fieldset', { class: 'campo' },
      h('legend', { text: o.legenda }),
      h('div', { class: 'scelte' + (o.riga ? ' scelte--riga' : '') + (o.quattro ? ' scelte--quattro' : '') },
        o.opzioni.map(function (op) {
          const id = o.nome + '-' + op.id;
          const selezionata = o.multipla ? o.valore.indexOf(op.id) !== -1 : o.valore === op.id;
          return h('label', { class: 'scelta', for: id },
            h('input', {
              type: o.multipla ? 'checkbox' : 'radio', name: o.nome, id: id, value: op.id, checked: selezionata,
              onchange: function (e) { o.aggiorna(op.id, e.target.checked, id); }
            }),
            h('span', { text: op.testo }));
        })));
  }

  function casella(o) {
    return h('label', { class: 'scelta', for: o.id },
      h('input', { type: 'checkbox', id: o.id, checked: o.valore, onchange: function (e) { o.aggiorna(e.target.checked); } }),
      h('span', { text: o.testo }));
  }

  function aiuto() {
    return h('div', { class: 'aiuto' }, Array.prototype.slice.call(arguments).map(function (t) {
      return typeof t === 'string' ? h('p', { text: t }) : t;
    }));
  }

  function esempio(titolo, corpo) {
    return h('details', { class: 'esempio' },
      h('summary', { text: titolo }),
      h('div', { class: 'esempio__corpo' }, corpo));
  }

  function indirizziVisibili() {
    const scelto = stato.profilo.indirizzo;
    return scelto ? D.INDIRIZZI.filter(function (x) { return x.id === scelto; }) : D.INDIRIZZI;
  }

  function esempiPerIndirizzo(mappa) {
    const vis = indirizziVisibili();
    return vis.map(function (ind) {
      return h('div', null,
        vis.length > 1 ? h('p', { class: 'meta', text: ind.nome }) : null,
        h('p', { text: mappa[ind.id] }));
    });
  }

  function testa(meta, titolo) {
    return h('div', { class: 'schermata__testa' },
      h('span', { class: 'meta' }, h('span', { class: 'segno', 'aria-hidden': 'true' }), meta),
      h('h2', { id: 'titolo-schermata', text: titolo }));
  }

  // «02 / 05», e se la sezione ha più schermate anche «parte 2 di 3»: così si vede che si va avanti.
  function metaSchermata(extra) {
    const n = D.SEZIONI[vista.s].schermate.length;
    return String(vista.s + 1).padStart(2, '0') + ' / ' + String(D.SEZIONI.length).padStart(2, '0') +
      (n > 1 ? ' · parte ' + (vista.k + 1) + ' di ' + n : '') + (extra ? ' · ' + extra : '');
  }

  function corpo(intro, risposta, pieno) {
    return h('div', { class: 'schermata__corpo' + (pieno ? ' schermata__corpo--pieno' : '') },
      intro ? h('div', { class: 'colonna-intro' }, intro) : null,
      h('div', { class: 'colonna-risposta' }, risposta));
  }

  // Schermata a tutta larghezza: la spiegazione in una fascia in alto e il lavoro sotto, senza colonna stretta.
  function corpoLargo(intro, risposta) {
    return h('div', { class: 'schermata__corpo schermata__corpo--largo' },
      intro ? h('div', { class: 'fascia' }, intro) : null,
      h('div', { class: 'lavoro-largo' }, risposta));
  }

  // Da 900px c'è spazio per affiancare l'elenco e la voce aperta; sotto, una cosa per volta.
  function largo() { return window.matchMedia('(min-width: 900px)').matches; }

  // Elenco + dettaglio. gruppi: [{ id, titolo, azioni }] (facoltativi); voci: [{ id, gruppo, titolo, nota, stato }];
  // aperta: id della voce aperta; dettaglio: il nodo della voce aperta; apri(id), chiudi(): azioni.
  function elencoDettaglio(o) {
    const gruppi = o.gruppi || [{ id: '' }];
    const elenco = h('div', { class: 'ed__elenco', role: 'group', 'aria-label': o.aria },
      gruppi.map(function (g) {
        const voci = o.voci.filter(function (v) { return (v.gruppo || '') === g.id; });
        return h('section', { class: 'ed__gruppo' },
          g.titolo ? h('h3', { class: 'ed__titolo-gruppo', text: g.titolo }) : null,
          voci.length ? h('ul', { class: 'ed__voci' }, voci.map(function (v) {
            return h('li', null, h('button', {
              type: 'button', id: o.prefisso + v.id,
              class: 'ed__voce' + (v.id === o.aperta ? ' ed__voce--aperta' : '') + (v.stato === 'manca' ? ' ed__voce--manca' : ''),
              'aria-current': v.id === o.aperta ? 'true' : null,
              onclick: function () { o.apri(v.id); }
            },
              h('span', { class: 'ed__voce-titolo', text: v.titolo }),
              v.nota ? h('span', { class: 'meta ed__voce-nota', text: v.nota }) : null));
          })) : null,
          g.azioni || null);
      }));
    const dettaglio = h('div', { class: 'ed__dettaglio' },
      o.aperta ? h('button', { type: 'button', class: 'pulsante pulsante--testo ed__torna', onclick: o.chiudi }, 'Torna all\'elenco') : null,
      o.dettaglio || h('p', { class: 'vuoto ed__vuoto', text: o.vuoto }));
    return h('div', { class: 'ed' + (o.aperta ? ' ed--aperto' : '') }, elenco, dettaglio);
  }

  function navigazione() {
    const i = posizione();
    const ultima = i === SEQUENZA.length - 1;
    return h('nav', { class: 'navigazione', 'aria-label': 'Navigazione tra le schermate' },
      h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: function () { passo(-1); } }, 'Indietro'),
      ultima
        ? (URL_INVIO
          ? h('button', { type: 'button', class: 'pulsante navigazione__avanti', onclick: inviaAlDocente }, 'Invia al docente')
          : h('button', { type: 'button', class: 'pulsante navigazione__avanti', onclick: scaricaCopia }, 'Scarica una copia'))
        : h('button', { type: 'button', class: 'pulsante navigazione__avanti', onclick: function () { passo(1); } }, 'Avanti'));
  }

  // ---------- Home ----------
  function disegnaHome() {
    const iniziato = !!stato.aggiornato;
    return h('div', { class: 'home' },
      h('div', { class: 'home__fascia' }, h('div', { class: 'home__fascia-dentro' },
      h('h1', { text: 'Bilancio di competenze' }),
      h('p', { class: 'home__sottotitolo', text: 'Che cosa hai imparato finora?' }),
      h('p', { class: 'home__testo misura', text: 'Racconta che cosa hai fatto e che cosa sai fare. Alla fine hai il tuo bilancio.' }),
      h('div', { class: 'home__azioni' },
        h('button', { type: 'button', class: 'pulsante', onclick: function () {
          vai(ripresa ? ripresa.s : 0, ripresa ? ripresa.k : 0);
        } }, iniziato && ripresa ? 'Riprendi da dove eri' : 'Inizia'),
        iniziato ? h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: function () { vaiA('bilancio', 'dossier'); } }, 'Vai al bilancio') : null),
      )),
      h('section', { class: 'home__indice', 'aria-labelledby': 'home-indice' },
        h('h2', { id: 'home-indice', class: 'meta', text: 'Le sezioni del bilancio' }),
        h('ol', null, D.SEZIONI.map(function (s, i) {
          return h('li', null,
            h('span', { class: 'meta', text: String(i + 1).padStart(2, '0') }),
            h('span', { text: s.titolo }));
        }))));
  }

  // ---------- 01 Il tuo percorso ----------
  function schermataChi() {
    const intro = [
      h('p', { text: 'Scegli indirizzo e anno: vedrai esempi adatti a te.' })
    ];
    const risposta = [
      gruppoScelte({
        legenda: 'Quale indirizzo frequenti?', nome: 'indirizzo',
        opzioni: D.INDIRIZZI.map(function (x) { return { id: x.id, testo: x.nome }; }),
        valore: stato.profilo.indirizzo,
        aggiorna: function (id) { stato.profilo.indirizzo = id; modificato(); }
      }),
      gruppoScelte({
        legenda: 'Che anno frequenti?', nome: 'anno', riga: true, quattro: true,
        opzioni: D.ANNI.map(function (x) { return { id: x.id, testo: x.testo }; }),
        valore: stato.profilo.anno,
        aggiorna: function (id) { stato.profilo.anno = id; modificato(); }
      }),
      campo({ id: 'f-nome', etichetta: 'Nome e cognome', max: 80, autocomplete: 'name', valore: stato.profilo.nome, aggiorna: function (v) { stato.profilo.nome = v; } }),
      campo({ id: 'f-classe', etichetta: 'Classe', max: 40, valore: stato.profilo.classe, aggiorna: function (v) { stato.profilo.classe = v; } })
    ];
    return [testa(metaSchermata(), 'Da dove parti'), corpo(intro, risposta)];
  }

  // I tirocini variano da studente a studente (alternanza simulata o tirocinio al primo anno, uno o più negli anni
  // successivi, percorsi personalizzati): un solo campo, con parole che valgono per qualunque caso.
  function etichettaRicordo(k) {
    return k === 'tirocinio' ? 'Alternanza o tirocini' : L.nomeQuando(k);
  }

  function schermataAnni() {
    const nomi = { anno1: 'I anno', anno2: 'II anno', anno3: 'III anno', anno4: 'IV anno', tirocinio: etichettaRicordo('tirocinio') };
    // Si chiede solo degli anni già vissuti; quelli nascosti restano nei dati se lo studente cambia anno.
    const campi = L.anniDelPercorso(stato.profilo.anno).concat('tirocinio');
    const intro = [
      h('p', { text: stato.profilo.anno === 'anno1'
        ? 'Scrivi una cosa che ricordi di quest\'anno. Bastano poche parole.'
        : 'Per ogni anno scrivi una cosa che ricordi. Bastano poche parole.' }),
      esempio('Vedi un esempio', h('p', { text: '«I anno: il primo circuito con il deviatore su un pannello di prova. Ho sbagliato i collegamenti e li ho rifatti due volte.»' }))
    ];
    const risposta = h('div', { class: 'anni' }, campi.map(function (k) {
      return campo({ id: 'f-' + k, etichetta: nomi[k], suggerimento: k === 'tirocinio' ? 'Anche più di uno.' : null, area: true, righe: 3, valore: stato.anni[k], aggiorna: function (v) { stato.anni[k] = v; } });
    }));
    return [testa(metaSchermata(), stato.profilo.anno === 'anno1' ? 'Il tuo primo anno in poche righe' : 'Il tuo percorso in poche righe'), corpo(intro, risposta)];
  }

  // ---------- 02 Che cosa hai fatto ----------
  // Una cosa precisa per volta, raggruppata per contesto (scuola, tirocinio, fuori). Il dato salvato resta quello di sempre:
  // il contesto raggruppa i periodi (quando), non è un campo nuovo.
  const contestoNuovo = {}; // id esperienza → contesto scelto prima di avere il periodo («scuola» chiede ancora l'anno)

  function contestoDi(e) {
    const c = D.CONTESTI.find(function (x) { return x.quando.indexOf(e.quando) !== -1; });
    return c ? c.id : (contestoNuovo[e.id] || '');
  }

  function mancanti(e) {
    const m = [];
    if (!pieno(e.azione)) m.push('che cosa hai fatto');
    if (!pieno(e.titolo)) m.push('un nome');
    if (!e.quando) m.push('dove e quando');
    return m;
  }

  function riassunto(testo) {
    const s = String(testo || '').trim().replace(/\s+/g, ' ');
    return s.length > 46 ? s.slice(0, 44).trim() + '…' : s;
  }

  function titoloVoce(e) {
    return pieno(e.titolo) ? e.titolo.trim() : (pieno(e.azione) ? riassunto(e.azione) : 'Una cosa nuova');
  }

  function notaVoce(e) {
    const m = mancanti(e);
    return [L.nomeQuando(e.quando), m.length ? 'manca: ' + m[0] : 'completa'].filter(Boolean).join(' · ');
  }

  // Il periodo dell'esperienza: solo gli anni già vissuti, il tirocinio e «fuori da scuola».
  // Un valore già scelto resta sempre disponibile, anche se poi lo studente cambia anno.
  function opzioniQuando(attuale) {
    const visibili = L.anniDelPercorso(stato.profilo.anno);
    return D.QUANDO.filter(function (x) {
      return x.id === attuale || x.id === 'tirocinio' || x.id === 'fuori' || visibili.indexOf(x.id) !== -1;
    });
  }

  function nuovaEsperienza(contestoId) {
    const e = L.esperienzaVuota();
    if (contestoId === 'tirocinio' || contestoId === 'fuori') e.quando = contestoId;
    else { contestoNuovo[e.id] = 'scuola'; if (stato.profilo.anno) e.quando = stato.profilo.anno; }
    stato.esperienze.push(e);
    esperienzaAperta = e.id;
    modificato();
    ridisegna('f-esp-' + e.id + '-azione');
    dettaglioInVista();
  }

  function eliminaEsperienza(e) {
    chiedi('Eliminare «' + titoloVoce(e) + '»? Non si può annullare.', 'Elimina', function () {
      stato.esperienze = stato.esperienze.filter(function (x) { return x.id !== e.id; });
      Object.keys(stato.sofare).forEach(function (k) {
        stato.sofare[k].esperienze = stato.sofare[k].esperienze.filter(function (id) { return id !== e.id; });
      });
      esperienzaAperta = null;
      modificato();
      ridisegna();
    });
  }

  // Aggiorna nell'elenco il nome e lo stato della voce mentre si scrive, senza ridisegnare.
  function aggiornaVoce(e) {
    const b = $('esp-voce-' + e.id);
    if (!b) return;
    b.querySelector('.ed__voce-titolo').textContent = titoloVoce(e);
    b.querySelector('.ed__voce-nota').textContent = notaVoce(e);
    b.classList.toggle('ed__voce--manca', mancanti(e).length > 0);
  }

  const MESSAGGI_VAGHEZZA = {
    generica: 'Così dici dove eri. Scrivi che cosa hai fatto: «Ho montato…».',
    corta: 'Aggiungi qualcosa: con che cosa? Com\'è andata?'
  };

  function dettaglioEsperienza(e) {
    const p = 'f-esp-' + e.id + '-';
    const ctx = contestoDi(e);
    const testoCampo = function (chiave, etichetta, suggerimento, righe, dopo) {
      return campo({ id: p + chiave, etichetta: etichetta, suggerimento: suggerimento, area: true, righe: righe || 3, valore: e[chiave],
        aggiorna: function (v) { e[chiave] = v; aggiornaVoce(e); if (dopo) dopo(); } });
    };

    // Avvisi che compaiono mentre si scrive: non bloccano niente.
    const avvisoAzione = h('p', { class: 'suggerimento-vivo', id: p + 'azione-avviso', role: 'status', 'aria-live': 'polite', hidden: true });
    const controllaAzione = function () {
      const c = L.vaghezza(e.azione);
      avvisoAzione.hidden = !c;
      avvisoAzione.textContent = MESSAGGI_VAGHEZZA[c] || '';
    };
    const avvisoTitolo = h('p', { class: 'suggerimento-vivo', id: p + 'titolo-avviso', role: 'status', 'aria-live': 'polite', hidden: true });
    const controllaTitolo = function () {
      const g = L.titoloGenerico(e.titolo);
      avvisoTitolo.hidden = !g;
      avvisoTitolo.textContent = g ? '«' + e.titolo.trim() + '» dice solo dove. Dai un nome alla cosa: «Quadro elettrico».' : '';
    };

    const dove = gruppoScelte({
      legenda: 'Dove è successo?', nome: p + 'dove', riga: true,
      opzioni: D.CONTESTI.map(function (c) { return { id: c.id, testo: c.breve }; }), valore: ctx,
      aggiorna: function (id) {
        if (id === 'scuola') {
          contestoNuovo[e.id] = 'scuola';
          if (D.CONTESTI[0].quando.indexOf(e.quando) === -1) e.quando = stato.profilo.anno || '';
        } else { e.quando = id; delete contestoNuovo[e.id]; }
        modificato();
        ridisegna(p + 'dove-' + id);
      }
    });
    const anno = ctx === 'scuola' ? gruppoScelte({
      legenda: 'In che anno?', nome: p + 'anno', riga: true,
      opzioni: opzioniQuando(e.quando).filter(function (x) { return D.CONTESTI[0].quando.indexOf(x.id) !== -1; }), valore: e.quando,
      aggiorna: function (id) { e.quando = id; modificato(); aggiornaVoce(e); }
    }) : null;
    const luogo = ctx === 'tirocinio'
      ? testoCampo('contesto', 'Dove eri e con chi?', 'Azienda, città e tutor.', 2) : null;

    const esempioAzione = esempio('Vedi un esempio', esempiPerIndirizzo(Object.keys(D.ESEMPI_ESPERIENZA).reduce(function (m, k) { m[k] = '«' + D.ESEMPI_ESPERIENZA[k].azione + '»'; return m; }, {})));

    const forma = h('div', { class: 'ed__forma' },
      h('h3', { text: 'Una cosa che hai fatto' }),
      dove, anno, luogo,
      testoCampo('azione', 'Che cosa hai fatto tu, di preciso?', 'Una cosa sola. Comincia con un verbo: «Ho montato…».', 4, controllaAzione),
      avvisoAzione,
      esempioAzione,
      campo({ id: p + 'titolo', etichetta: 'Come la chiami? Poche parole', suggerimento: 'Per ritrovarla nell\'elenco.', max: 200, valore: e.titolo,
        aggiorna: function (v) { e.titolo = v; aggiornaVoce(e); controllaTitolo(); } }),
      avvisoTitolo,
      testoCampo('prova', 'Come potresti dimostrarlo?', 'Una foto, un lavoro finito, il giudizio del tutor.', 3),
      h('details', { class: 'dettagli', open: !!e.autonomia || pieno(e.difficolta) || pieno(e.aiuto) || (ctx !== 'tirocinio' && pieno(e.contesto)) },
        h('summary', { text: 'Altri dettagli (facoltativi)' }),
        h('div', { class: 'dettagli__corpo' },
          testoCampo('difficolta', 'Che cosa è stato difficile?', 'Che cosa non sapevi fare prima?', 3),
          testoCampo('aiuto', 'Chi o che cosa ti ha aiutato?', 'Un compagno, il tutor, un manuale, un video, un errore.', 3),
          ctx !== 'tirocinio' ? testoCampo('contesto', 'Dove eri e con chi?', null, 2) : null,
          gruppoScelte({
            legenda: 'Oggi, quanto sapresti rifarlo?', nome: p + 'autonomia', riga: true, opzioni: D.AUTONOMIA, valore: e.autonomia,
            aggiorna: function (id) { e.autonomia = id; modificato(); }
          }))),
      h('div', { class: 'ed__azioni-fine' },
        h('button', { type: 'button', class: 'pulsante', onclick: function () { esperienzaAperta = null; ridisegna('esp-voce-' + e.id); } }, 'Fatto'),
        h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { eliminaEsperienza(e); } }, 'Elimina')));
    controllaAzione();
    controllaTitolo();
    return forma;
  }

  // ---------- Diario di bordo del tirocinio ----------
  // Il diario è un sito a parte, sullo stesso indirizzo. Il bilancio ne importa i tirocini (anche il curriculum, che è un altro sito):
  // dal salvataggio dello stesso browser oppure da una copia del diario caricata da file (per esempio da un altro dispositivo).
  let diarioCaricato = null; // letto da file, resta in memoria e non viene salvato nel bilancio

  function proposteDalDiario() {
    try {
      const g = diarioCaricato || JSON.parse(M.getItem('diario-tirocinio-v1') || 'null');
      return L.esperienzeDalDiario(g);
    } catch (e) { return []; }
  }

  function scegliFileDiario() {
    const inp = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: function (e) {
      const f = e.target.files[0];
      inp.remove();
      if (!f) return;
      const lettore = new FileReader();
      lettore.onload = function () {
        let d;
        try { d = JSON.parse(lettore.result); } catch (x) { avvisa('Il file non è una copia valida del diario.'); return; }
        if (!d || d.versione !== 1 || !Array.isArray(d.tirocini)) { avvisa('Il file non è una copia valida del diario.'); return; }
        diarioCaricato = d;
        ridisegna();
      };
      lettore.readAsText(f);
    } });
    document.body.appendChild(inp);
    inp.click();
  }

  // Il riquadro «Dal tuo diario di bordo». azione: { intro, pulsante(pr), gia(pr), crea(pr) }
  function riquadroDiario(azione) {
    const proposte = proposteDalDiario();
    const carica = h('button', { type: 'button', class: 'pulsante pulsante--secondario pulsante--piccolo', onclick: scegliFileDiario }, 'Carica la copia di un diario');
    if (!proposte.length) {
      return h('details', { class: 'esempio' },
        h('summary', { text: 'Hai scritto un diario di bordo dei tirocini?' }),
        h('div', { class: 'esempio__corpo' },
          h('p', { text: 'Se il diario è su questo dispositivo, compare qui. Altrimenti carica la sua copia.' }),
          h('p', null, carica)));
    }
    return aiuto(
      h('p', { class: 'meta', text: 'Dal tuo diario di bordo' }),
      h('p', { text: azione.intro }),
      proposte.map(function (pr) {
        const gia = azione.gia(pr);
        return h('p', null,
          h('button', { type: 'button', class: 'pulsante pulsante--secondario pulsante--piccolo', disabled: gia, onclick: function () { azione.crea(pr); } }, gia ? 'Già inserito: ' + azione.nome(pr) : azione.pulsante(pr)),
          ' ', h('span', { class: 'meta', text: pr.settimane + (pr.settimane === 1 ? ' settimana' : ' settimane') }));
      }),
      diarioCaricato ? h('p', null, h('span', { class: 'meta', text: 'Diario caricato da file. ' }),
        h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { diarioCaricato = null; ridisegna(); } }, 'Dimentica il file'))
        : h('p', null, h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: scegliFileDiario }, 'Carica la copia di un altro diario')));
  }

  // ---------- Le mie attività (portfolio) ----------
  // Un altro sito sullo stesso indirizzo: il bilancio legge le attività salvate in questo browser, solo quando lo studente
  // sceglie, e non le modifica mai. Nel bilancio passano il testo e un riferimento; le foto restano nelle attività.
  function proposteDalPortfolio() {
    try { return L.esperienzeDalPortfolio(JSON.parse(M.getItem('portfolio-attivita-v1') || 'null')); } catch (e) { return []; }
  }

  function riquadroAttivita(pieneAbbastanza) {
    const proposte = proposteDalPortfolio();
    if (!proposte.length) return null;
    const usa = function (pr) {
      const e = L.esperienzaVuota();
      e.titolo = pr.titolo; e.quando = pr.quando; e.contesto = pr.contesto; e.azione = pr.azione;
      e.difficolta = pr.difficolta; e.aiuto = pr.aiuto; e.prova = pr.prova; e.attivita = pr.id;
      stato.esperienze.push(e);
      esperienzaAperta = e.id;
      modificato();
      ridisegna('f-esp-' + e.id + '-azione');
      dettaglioInVista();
    };
    const riga = function (pr) {
      const gia = stato.esperienze.some(function (x) { return x.attivita === pr.id; });
      return h('li', null,
        h('button', { type: 'button', class: 'pulsante pulsante--secondario pulsante--piccolo', disabled: gia || pieneAbbastanza, onclick: function () { usa(pr); } },
          (gia ? 'Già inserita: ' : 'Usa: ') + pr.titolo),
        ' ', h('span', { class: 'meta', text: [pr.data ? pr.data.split('-').reverse().join('/') : '', (pr.foto || pr.file) ? [pr.foto ? (pr.foto === 1 ? 'una foto' : pr.foto + ' foto') : '', pr.file ? (pr.file === 1 ? 'un file' : pr.file + ' file') : ''].filter(Boolean).join(' e ') : 'senza foto'].filter(Boolean).join(' · ') }));
    };
    const prime = proposte.slice(0, 5);
    const altre = proposte.slice(5);
    return aiuto(
      h('p', { text: 'Dalle tue attività: tocca quella che vuoi usare.' }),
      h('ul', { class: 'elenco-proposte' }, prime.map(riga)),
      altre.length ? h('details', null, h('summary', { text: 'Mostra le altre ' + altre.length }), h('ul', { class: 'elenco-proposte' }, altre.map(riga))) : null);
  }

  function schermataEsperienze() {
    const anni = Object.keys(stato.anni).filter(function (k) { return pieno(stato.anni[k]); });
    const pieneAbbastanza = stato.esperienze.length >= L.MAX_ESPERIENZE;
    const intro = [
      h('p', { text: 'Racconta due o tre cose che hai fatto, una alla volta.' }),
      anni.length ? esempio('I tuoi appunti sul percorso', h('dl', null, anni.map(function (k) {
        return [h('dt', { text: etichettaRicordo(k) }), h('dd', { text: stato.anni[k] })];
      }))) : null,
      riquadroAttivita(pieneAbbastanza),
      riquadroDiario({
        intro: 'Dal tuo diario: un tirocinio alla volta.',
        nome: function (pr) { return pr.titolo; },
        pulsante: function (pr) { return 'Crea la scheda: ' + pr.titolo; },
        gia: function (pr) { return pieneAbbastanza || stato.esperienze.some(function (x) { return x.titolo === pr.titolo; }); },
        crea: function (pr) {
          const e = L.esperienzaVuota();
          e.titolo = pr.titolo; e.quando = 'tirocinio'; e.contesto = pr.contesto; e.azione = pr.azione; e.difficolta = pr.difficolta; e.aiuto = pr.aiuto;
          stato.esperienze.push(e);
          esperienzaAperta = e.id;
          modificato();
          ridisegna('f-esp-' + e.id + '-azione');
          dettaglioInVista();
        }
      })
    ];

    // Da desktop c'è sempre una voce aperta; sul telefono si parte dall'elenco.
    if (!esperienzaAperta && stato.esperienze.length && largo()) {
      const prima = stato.esperienze.find(function (x) { return mancanti(x).length; }) || stato.esperienze[0];
      esperienzaAperta = prima.id;
    }
    const aperta = stato.esperienze.find(function (x) { return x.id === esperienzaAperta; }) || null;
    if (!aperta) esperienzaAperta = null;

    const gruppi = D.CONTESTI.map(function (c) {
      return {
        id: c.id, titolo: c.titolo,
        azioni: h('p', { class: 'ed__azioni' }, h('button', { type: 'button', class: 'pulsante pulsante--secondario pulsante--piccolo', disabled: pieneAbbastanza,
          'aria-label': 'Aggiungi una cosa: ' + c.titolo.toLowerCase(), onclick: function () { nuovaEsperienza(c.id); } }, '+ Aggiungi'))
      };
    });
    const senza = stato.esperienze.filter(function (e) { return !contestoDi(e); });
    if (senza.length) gruppi.push({ id: 'senza', titolo: 'Da collocare' });

    const risposta = elencoDettaglio({
      aria: 'Le cose che hai fatto', prefisso: 'esp-voce-', aperta: esperienzaAperta,
      gruppi: gruppi,
      voci: stato.esperienze.map(function (e) {
        return { id: e.id, gruppo: contestoDi(e) || 'senza', titolo: titoloVoce(e), nota: notaVoce(e), stato: mancanti(e).length ? 'manca' : 'ok' };
      }),
      apri: function (id) { esperienzaAperta = id; ridisegna('f-esp-' + id + '-azione'); dettaglioInVista(); },
      chiudi: function () { const id = esperienzaAperta; esperienzaAperta = null; ridisegna('esp-voce-' + id); },
      dettaglio: aperta ? dettaglioEsperienza(aperta) : null,
      vuoto: 'Premi «+ Aggiungi» per raccontare una cosa.'
    });
    return [testa(metaSchermata(), 'Che cosa hai fatto'), corpoLargo(intro, risposta)];
  }

  // ---------- 03 Che cosa so fare (in due tempi) ----------
  // Primo tempo: il livello per ognuna delle sei situazioni. Secondo tempo: l'esempio, scegliendo tra le cose già raccontate
  // o scrivendolo, solo per le situazioni che si dichiarano di saper fare. Le regole non cambiano: senza esempio la voce resta
  // «da documentare»; «mai affrontato» è diverso da «non lo so ancora fare».
  let situazioneAperta = null;

  function livelloDi(sit) {
    return D.AUTONOMIA.find(function (a) { return a.id === stato.sofare[sit.id].livello; }) || null;
  }

  function rigaLivello(sit) {
    const r = stato.sofare[sit.id];
    const p = 'f-sf-' + sit.id + '-';
    // Scelta fatta: se era la prima risposta per questa situazione, si scorre alla prossima ancora senza risposta.
    const scegli = function (id, idFocus) {
      const prima = !r.livello;
      r.livello = id; modificato(); ridisegna(idFocus);
      if (!prima) return;
      const prossima = D.SITUAZIONI.find(function (s) { return !stato.sofare[s.id].livello; });
      const el = prossima ? $('blocco-' + prossima.id) : null;
      if (el) {
        const piano = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: piano ? 'auto' : 'smooth', block: 'start' });
      }
    };
    const radio = h('div', { class: 'livelli__scelte' }, D.AUTONOMIA.map(function (a) {
      const id = p + 'livello-' + a.id;
      return h('label', { class: 'livello', for: id },
        h('input', { type: 'radio', name: p + 'livello', id: id, value: a.id, checked: r.livello === a.id, onchange: function () { scegli(a.id, id); } }),
        h('span', { text: a.testo }));
    }));
    return h('div', { class: 'livelli__riga', role: 'group', 'aria-labelledby': 'blocco-' + sit.id },
      h('h3', { id: 'blocco-' + sit.id, tabindex: '-1', text: sit.domanda }),
      esempio('Vedi un esempio', [h('p', { text: sit.anche })].concat(esempiPerIndirizzo(sit.esempi))),
      radio);
  }

  function schermataLivelli() {
    const fatte = D.SITUAZIONI.filter(function (s) { return stato.sofare[s.id].livello; }).length;
    const intro = [
      h('p', { text: 'Per ogni situazione scegli la frase più vera per te. Non c\'è una risposta giusta.' }),
      h('p', { class: 'meta livelli__conta', role: 'status', text: fatte + ' situazioni su ' + D.SITUAZIONI.length + ' con una risposta' })
    ];
    const risposta = h('div', { class: 'livelli' }, D.SITUAZIONI.map(rigaLivello));
    return [testa(metaSchermata(), 'Quanto lo sai fare, oggi?'), corpoLargo(intro, risposta)];
  }

  function notaSituazione(sit) {
    const l = livelloDi(sit);
    if (!l) return { nota: 'scegli prima il livello', stato: 'manca' };
    if (l.dichiara) return L.haProva(stato, sit.id) ? { nota: 'so fare · con esempio', stato: 'ok' } : { nota: 'so fare · manca l\'esempio', stato: 'manca' };
    return { nota: l.breve + ' · facoltativo', stato: 'ok' };
  }

  function dettaglioSituazione(sit) {
    const r = stato.sofare[sit.id];
    const l = livelloDi(sit);
    const p = 'f-sf-' + sit.id + '-';
    const parti = [
      h('h3', { id: 'blocco-' + sit.id, tabindex: '-1', text: sit.domanda }),
      l
        ? h('p', { class: 'nota' }, 'Hai scelto: «' + l.testo + '». ',
          h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { vaiA('sofare', 'livelli'); } }, 'Cambia'))
        : h('p', { class: 'nota' }, 'Prima scegli quanto lo sai fare. ',
          h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { vaiA('sofare', 'livelli'); } }, 'Vai alla scelta'))
    ];
    if (l && l.dichiara) {
      const avviso = h('p', { class: 'avviso', id: p + 'avviso', role: 'note', hidden: L.haProva(stato, sit.id) },
        'Manca un esempio.');
      const aggiornaAvviso = function () {
        avviso.hidden = L.haProva(stato, sit.id);
        const b = $('sf-voce-' + sit.id);
        if (b) { const n = notaSituazione(sit); b.querySelector('.ed__voce-nota').textContent = n.nota; b.classList.toggle('ed__voce--manca', n.stato === 'manca'); }
      };
      parti.push(
        avviso,
        stato.esperienze.length
          ? gruppoScelte({
            legenda: 'Quando l\'hai fatto? Scegli tra le cose che hai raccontato', nome: p + 'esperienze', multipla: true,
            opzioni: stato.esperienze.map(function (e) { return { id: e.id, testo: titoloVoce(e) }; }),
            valore: r.esperienze,
            aggiorna: function (id, attiva) {
              r.esperienze = r.esperienze.filter(function (x) { return x !== id; });
              if (attiva) r.esperienze.push(id);
              modificato(); aggiornaAvviso();
            }
          })
          : h('p', { class: 'nota' }, 'Non hai ancora raccontato cose che hai fatto. ',
            h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { vaiA('esperienze', 'elenco'); } }, 'Vai a «Che cosa hai fatto»')),
        campo({ id: p + 'esempio', etichetta: 'Oppure scrivi un esempio', area: true, righe: 3, valore: r.esempio,
          aggiorna: function (v) { r.esempio = v; aggiornaAvviso(); } }),
        campo({ id: p + 'come', etichetta: 'Come l\'hai imparato? Chi o che cosa ti ha aiutato?', area: true, righe: 3, valore: r.come, aggiorna: function (v) { r.come = v; } }));
    } else if (l && l.id === 'non_ancora') {
      parti.push(campo({ id: p + 'come', etichetta: 'Che cosa ti servirebbe per impararlo?', area: true, righe: 3, valore: r.come, aggiorna: function (v) { r.come = v; } }));
    } else if (l && l.id === 'mai') {
      parti.push(campo({ id: p + 'come', etichetta: 'Ti piacerebbe affrontarlo? In quale occasione?', area: true, righe: 3, valore: r.come, aggiorna: function (v) { r.come = v; } }));
    }
    parti.push(esempio('Vedi un esempio', esempiPerIndirizzo(sit.esempi)));
    parti.push(h('div', { class: 'ed__azioni-fine' },
      h('button', { type: 'button', class: 'pulsante', onclick: function () { situazioneAperta = null; ridisegna('sf-voce-' + sit.id); } }, 'Fatto')));
    return h('div', { class: 'ed__forma', role: 'group', 'aria-labelledby': 'blocco-' + sit.id }, parti);
  }

  function schermataEsempi() {
    const dichiarate = D.SITUAZIONI.filter(function (s) { const l = livelloDi(s); return l && l.dichiara; });
    const senzaProva = dichiarate.filter(function (s) { return !L.haProva(stato, s.id); });
    const intro = [
      h('p', { text: dichiarate.length
        ? (senzaProva.length ? 'Per quello che sai fare serve un esempio. Ne mancano ' + senzaProva.length + '.' : 'Hai tutti gli esempi.')
        : 'Qui non serve nessun esempio. Puoi andare avanti.' })
    ];
    if (!situazioneAperta && largo()) situazioneAperta = (senzaProva[0] || dichiarate[0] || D.SITUAZIONI[0]).id;
    const aperta = D.SITUAZIONI.find(function (s) { return s.id === situazioneAperta; }) || null;
    if (!aperta) situazioneAperta = null;
    const risposta = elencoDettaglio({
      aria: 'Le sei situazioni', prefisso: 'sf-voce-', aperta: situazioneAperta,
      voci: D.SITUAZIONI.map(function (s) { const n = notaSituazione(s); return { id: s.id, titolo: s.verbo, nota: n.nota, stato: n.stato }; }),
      apri: function (id) { situazioneAperta = id; ridisegna('blocco-' + id); dettaglioInVista(); },
      chiudi: function () { const id = situazioneAperta; situazioneAperta = null; ridisegna('sf-voce-' + id); },
      dettaglio: aperta ? dettaglioSituazione(aperta) : null,
      vuoto: 'Scegli una situazione dall\'elenco.'
    });
    return [testa(metaSchermata(), 'Un esempio per ogni «so fare»'), corpoLargo(intro, risposta)];
  }

  // ---------- Le competenze del tuo indirizzo (catalogo regionale) ----------
  // Lo studente legge frasi semplici; il documento tiene l'identificativo della competenza del catalogo regionale (js/competenze.js).
  // La prova di una competenza viene dalle attività di «Le mie attività» collegate a quella competenza, oppure da una frase.
  function portfolioGrezzo() {
    try { return JSON.parse(M.getItem('portfolio-attivita-v1') || 'null'); } catch (e) { return null; }
  }
  function regionale(id) { return stato.regionali[id] || (stato.regionali[id] = { livello: '', nota: '' }); }

  function cartaRegionale(x) {
    const r = stato.regionali[x.id] || { livello: '', nota: '' };
    const l = D.AUTONOMIA.find(function (a) { return a.id === r.livello; }) || null;
    const p = 'f-rg-' + x.id + '-';
    const att = L.attivitaPer(portfolioGrezzo(), x.id);
    const parti = [
      h('h4', { class: 'regionale__frase', id: 'blocco-rg-' + x.id, text: x.semplice }),
      h('div', { class: 'livelli__scelte', role: 'radiogroup', 'aria-labelledby': 'blocco-rg-' + x.id }, D.AUTONOMIA.map(function (a) {
        const id = p + 'livello-' + a.id;
        return h('label', { class: 'livello', for: id },
          h('input', { type: 'radio', name: p + 'livello', id: id, value: a.id, checked: r.livello === a.id,
            onchange: function () { regionale(x.id).livello = a.id; modificato(); ridisegna(id); } }),
          h('span', { text: a.testo }));
      }))
    ];
    if (l && l.dichiara) {
      parti.push(att.length
        ? h('div', { class: 'aiuto' }, h('p', { class: 'meta', text: att.length === 1 ? 'Lo mostra questa attività:' : 'Lo mostrano queste attività:' }),
          h('ul', { class: 'voci' }, att.map(function (t) { return h('li', { class: 'voce', text: t }); })))
        : h('p', { class: 'nota', text: 'Nessuna attività lo mostra ancora. Scrivi un esempio, oppure collega la competenza a un\'attività in «Le mie attività».' }));
      parti.push(campo({ id: p + 'nota', etichetta: att.length ? 'Se vuoi, aggiungi un esempio' : 'Scrivi un esempio', area: true, righe: 3, valore: r.nota, aggiorna: function (v) { regionale(x.id).nota = v; } }));
    } else if (l && l.id === 'non_ancora') {
      parti.push(campo({ id: p + 'nota', etichetta: 'Che cosa ti servirebbe per impararlo?', area: true, righe: 3, valore: r.nota, aggiorna: function (v) { regionale(x.id).nota = v; } }));
    } else if (l && l.id === 'mai') {
      parti.push(campo({ id: p + 'nota', etichetta: 'Ti piacerebbe affrontarlo? In quale occasione?', area: true, righe: 3, valore: r.nota, aggiorna: function (v) { regionale(x.id).nota = v; } }));
    }
    return h('li', { class: 'regionale' }, parti);
  }

  function schermataRegionali() {
    const p = stato.profilo;
    if (!p.indirizzo || !p.anno) {
      return [testa(metaSchermata(), 'Le competenze del tuo percorso'), corpoLargo([h('p', { text: 'Per vedere le competenze del tuo percorso serve sapere indirizzo e anno.' })],
        h('div', null, h('button', { type: 'button', class: 'pulsante', onclick: function () { vaiA('percorso', 'chi'); } }, 'Scegli indirizzo e anno')))];
    }
    const C = window.BC_COMPETENZE || null;
    const info = C ? C.infoPer(p.indirizzo, p.anno, p.articolazioni) : null;
    const tutte = L.regionaliPer(stato, opzioniClasse());
    // Lo standard è la figura più l'indirizzo scelto (Decreto 12550/2013, §3.2): chi sa su che cosa lavora la classe lo sceglie qui.
    const possibili = C && C.articolazioniPer ? C.articolazioniPer(p.indirizzo, p.anno) : { qualifica: [], diploma: [] };
    const sceltaIndirizzo = ['diploma', 'qualifica'].filter(function (liv) { return possibili[liv].length > 1; }).map(function (liv) {
      // «Se lavori sullo sviluppo di programmi» → «Sullo sviluppo di programmi»
      const opzioni = possibili[liv].map(function (x) { const t = x.titolo.replace(/^Se lavori /, ''); return { id: x.id, testo: t.charAt(0).toUpperCase() + t.slice(1) }; }).concat([{ id: '', testo: 'Non lo so ancora: mostrali tutti' }]);
      return gruppoScelte({ legenda: liv === 'diploma' ? 'Per il diploma, su che cosa lavora la tua classe?' : 'Su che cosa lavora la tua classe?', nome: 'f-art-' + liv,
        opzioni: opzioni, valore: p.articolazioni[liv] || '',
        aggiorna: function (id) { p.articolazioni[liv] = id; modificato(); ridisegna('f-art-' + liv + '-' + id); } });
    });
    // Il conteggio riguarda le competenze del mestiere; quelle di base e quelle su come lavori e impari sono facoltative.
    const delMestiere = tutte.filter(function (x) { return x.area === 'tecnica' || x.area === 'curvatura'; });
    const fatte = delMestiere.filter(function (x) { return stato.regionali[x.id] && stato.regionali[x.id].livello; }).length;
    const intro = [
      h('p', { text: 'Queste sono le cose che si imparano nel tuo percorso. Per ognuna scegli la frase più vera per te.' }),
      info ? h('p', { class: 'meta', text: info.figura + ' · ' + info.titolo }) : null,
      h('p', { class: 'meta livelli__conta', role: 'status', text: fatte + ' su ' + delMestiere.length + ' del tuo mestiere con una risposta' })
    ].concat(sceltaIndirizzo);
    const gruppi = [];
    tutte.forEach(function (x) {
      let g = gruppi.find(function (y) { return y.id === x.gruppo + '|' + x.gruppoTitolo; });
      if (!g) { g = { id: x.gruppo + '|' + x.gruppoTitolo, titolo: x.gruppoTitolo, chiuso: x.chiuso, voci: [] }; gruppi.push(g); }
      g.voci.push(x);
    });
    const risposta = gruppi.map(function (g) {
      const toccato = g.voci.some(function (x) { return stato.regionali[x.id] && stato.regionali[x.id].livello; });
      const elenco = h('ul', { class: 'regionali' }, g.voci.map(cartaRegionale));
      // «Se lavori su…», competenze di base e trasversali: restano chiusi finché non si tocca una voce.
      return g.chiuso
        ? h('details', { class: 'dettagli', open: toccato ? 'open' : null }, h('summary', { text: g.titolo }), h('div', { class: 'dettagli__corpo' }, elenco))
        : h('section', { class: 'regionali__gruppo' }, h('h3', { text: g.titolo }), elenco);
    });
    return [testa(metaSchermata(), 'Le competenze del tuo percorso'), corpoLargo(intro, risposta)];
  }

  // ---------- 04 Uno sguardo critico ----------
  // Le tre domande stanno insieme: gli id delle risposte (scuola, tirocinio, ancora) restano quelli di sempre.
  function schermataSguardo() {
    const intro = [
      h('p', { text: 'Tre domande sul tuo percorso. Puoi dire anche quello che non va.' })
    ];
    const risposta = h('div', { class: 'blocchi blocchi--tre' }, D.SGUARDO.map(function (g) {
      return h('section', { class: 'blocco', 'aria-labelledby': 'blocco-sg-' + g.id },
        h('h3', { id: 'blocco-sg-' + g.id, tabindex: '-1', text: g.domanda }),
        h('p', { class: 'blocco__nota', text: g.aiuto }),
        campo({ id: 'f-sg-' + g.id, etichettaDa: 'blocco-sg-' + g.id, area: true, righe: 6, valore: stato.sguardo[g.id], aggiorna: function (v) { stato.sguardo[g.id] = v; } }),
        esempio('Vedi un esempio', h('p', { text: g.esempio })));
    }));
    return [testa(metaSchermata(), 'Uno sguardo critico'), corpoLargo(intro, risposta)];
  }

  // ---------- 05 Bilancio ----------
  function voce(testo, fonte, rif, conPulsante) {
    return h('li', { class: 'voce' },
      testo ? h('blockquote', { text: testo }) : null,
      h('p', { class: 'voce__fonte' },
        h('span', { class: 'meta', text: fonte }),
        conPulsante && rif ? h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { vaiA(rif.sezione, rif.schermata, rif.esperienza); } }, 'Torna alla risposta') : null));
  }

  function parte(titolo, contenuto, vuoto) {
    const pieno = Array.isArray(contenuto) ? contenuto.length : contenuto;
    return h('section', { class: 'dossier__parte' },
      h('h3', { text: titolo }),
      pieno ? contenuto : h('p', { class: 'vuoto', text: vuoto }));
  }

  // Che cosa sa il server della classe dello studente: oggi solo se partecipa alla sperimentazione delle filiere.
  // Senza accesso al server (lavoro solo sul dispositivo) non c'è classe: valgono i percorsi ordinari 3+1.
  function opzioniClasse() {
    const s = ARCH.sessione();
    return { filiera: !!(s && s.profilo && s.profilo.filiera) };
  }

  function dossier(interattivo) {
    const b = L.componiBilancio(stato, portfolioGrezzo(), opzioniClasse());
    const ind = D.INDIRIZZI.find(function (x) { return x.id === stato.profilo.indirizzo; });
    const data = stato.aggiornato ? new Date(stato.aggiornato).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const annoScelto = D.ANNI.find(function (x) { return x.id === stato.profilo.anno; });
    const intestazione = [ind ? 'Indirizzo ' + ind.nome : '', annoScelto ? annoScelto.testo : '', stato.profilo.classe, data ? 'Aggiornato il ' + data : ''].filter(Boolean).join(' · ');
    const infoRif = window.BC_COMPETENZE ? window.BC_COMPETENZE.infoPer(stato.profilo.indirizzo, stato.profilo.anno, stato.profilo.articolazioni) : null;

    const soFare = b.soFare.map(function (x) {
      return h('li', { class: 'voce' },
        h('p', null, h('strong', { text: x.situazione }), ' — ' + x.livello),
        x.esempio ? h('blockquote', { text: x.esempio }) : null,
        x.esperienze.length ? h('p', { class: 'meta', text: 'Esperienze: ' + x.esperienze.join(' · ') }) : null,
        interattivo ? h('p', { class: 'voce__fonte' }, h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { vaiA(x.rif.sezione, x.rif.schermata); } }, 'Torna alla risposta')) : null);
    });
    const daDoc = b.daDocumentare.length ? [
      h('h4', { text: 'Manca ancora un esempio' }),
      h('p', { class: 'nota', text: 'Hai indicato di saperlo fare, ma manca ancora un esempio.' }),
      h('ul', { class: 'voci' }, b.daDocumentare.map(function (x) { return voce('', x.situazione + ' — ' + x.livello, x.rif, interattivo); }))
    ] : [];

    const devo = b.devoImparare.map(function (x) { return voce(x.testo, x.fonte + (x.rif.sezione === 'sofare' ? ' — non lo so ancora fare' : ''), x.rif, interattivo); });
    const mai = b.maiAffrontato.length ? [
      h('h4', { text: 'Non mi è mai capitato' }),
      h('p', { class: 'nota', text: 'Cose che non hai ancora provato.' }),
      h('ul', { class: 'voci' }, b.maiAffrontato.map(function (x) { return voce(x.nota, x.situazione, x.rif, interattivo); }))
    ] : [];

    return h('article', { class: 'dossier', 'aria-label': 'Il tuo bilancio' },
      h('header', { class: 'dossier__testa' },
        h('p', { class: 'meta', text: 'Bilancio di competenze' }),
        h('p', { class: 'dossier__titolo', text: pieno(stato.profilo.nome) ? stato.profilo.nome : 'Il mio bilancio' }),
        intestazione ? h('p', { class: 'meta', text: intestazione }) : null,
        infoRif && infoRif.indirizzi.length ? h('p', { class: 'meta', text: 'Indirizzo del Repertorio: ' + infoRif.indirizzi.join('; ') }) : null,
        h('p', { class: 'meta', text: AVVERTENZA })),
      parte('So fare', (soFare.length ? [h('ul', { class: 'voci' }, soFare)] : []).concat(daDoc), 'Ancora nulla.'),
      parte('Ho imparato così', b.hoImparato.length ? h('ul', { class: 'voci' }, b.hoImparato.map(function (x) { return voce(x.testo, x.fonte, x.rif, interattivo); })) : null,
        'Ancora nulla.'),
      parte('Posso dimostrarlo', b.possoDimostrarlo.length ? h('ul', { class: 'voci' }, b.possoDimostrarlo.map(function (x) { return voce(x.testo, x.fonte, x.rif, interattivo); })) : null,
        'Ancora nulla.'),
      parte('Devo ancora imparare', (devo.length ? [h('ul', { class: 'voci' }, devo)] : []).concat(mai),
        'Ancora nulla.'),
      riferimentiRegionali(interattivo));
  }

  // In fondo: a quali competenze regionali corrispondono le frasi del bilancio, con il testo ufficiale. Nella stampa è aperto.
  function riferimentiRegionali(interattivo) {
    const r = L.riferimentiRegionali(stato, opzioniClasse());
    if (!r.voci.length && !r.situazioni.length) return null;
    const elenco = h('ul', { class: 'voci' }, r.voci.map(function (v) {
      return h('li', { class: 'voce' }, h('p', null, h('strong', { text: v.semplice })), h('p', { class: 'meta', text: 'Riferimento: ' + v.ufficiale + '.' + (v.fonte ? ' Fonte: ' + v.fonte + '.' : '') }));
    }));
    const sit = r.situazioni.length ? [h('h4', { text: 'Le sei situazioni comuni' }), h('ul', { class: 'voci' }, r.situazioni.map(function (x) {
      return h('li', { class: 'voce' }, h('p', null, h('strong', { text: x.verbo })),
        x.riferimenti.map(function (y) { return h('p', { class: 'meta', text: 'Riferimento: ' + y.testo + '. Fonte: ' + y.fonte + '.' }); }));
    }))] : [];
    // Il livello EQF è quello del titolo di riferimento, non un livello raggiunto dallo studente.
    const titolo = 'Le competenze di riferimento' + (r.info ? ' · ' + r.info.figura + ', ' + r.info.titolo : '');
    const nota = r.info ? h('p', { class: 'meta', text: 'Titolo di riferimento: ' + r.info.figura + ', ' + r.info.titolo + ', livello EQF ' + r.info.eqf + ' del titolo (Regione Lombardia, Repertorio IeFP, ' + r.info.fonte + '). '
      + (r.info.indirizzi.length ? 'Indirizzo: ' + r.info.indirizzi.join('; ') + '. ' : '') + AVVERTENZA }) : h('p', { class: 'meta', text: AVVERTENZA });
    return interattivo
      ? h('details', { class: 'dossier__parte dettagli' }, h('summary', { text: titolo }), h('div', { class: 'dettagli__corpo' }, [nota, elenco].concat(sit)))
      : h('section', { class: 'dossier__parte' }, [h('h3', { text: titolo }), nota, elenco].concat(sit));
  }

  function schermataBilancio() {
    const intro = null;
    const risposta = [
      h('p', { class: 'misura', text: 'Qui ci sono solo le tue parole. Non è un voto.' }),
      h('div', { class: 'home__azioni' },
        URL_INVIO ? h('button', { type: 'button', class: 'pulsante', onclick: inviaAlDocente }, 'Invia al docente') : null,
        h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: stampa }, 'Stampa o salva in PDF')),
      notaInvio(),
      dossier(true)
    ];
    return [testa(metaSchermata(), 'Il tuo bilancio'), corpo(intro, risposta, true)];
  }

  // ---------- Disegno ----------
  function schermataCorrente() {
    const sez = D.SEZIONI[vista.s];
    const sch = sez.schermate[vista.k];
    switch (sez.id) {
      case 'percorso': return sch.id === 'chi' ? schermataChi() : schermataAnni();
      case 'esperienze': return schermataEsperienze();
      case 'sofare': return sch.id === 'livelli' ? schermataLivelli() : sch.id === 'regionali' ? schermataRegionali() : schermataEsempi();
      case 'sguardo': return schermataSguardo();
      case 'bilancio': return schermataBilancio();
    }
    return [];
  }

  function disegna() {
    principale.textContent = '';
    if (!vista) {
      aggiungi(principale, disegnaHome());
    } else {
      aggiungi(principale, h('div', { class: 'lavoro' },
        h('nav', { class: 'rail', 'aria-label': 'Sezioni del bilancio' }, h('ol', { id: 'rail-elenco' })),
        h('div', null,
          h('section', { class: 'schermata' + (entrata ? ' schermata--entra' : ''), 'aria-labelledby': 'titolo-schermata' }, schermataCorrente()),
          navigazione())));
    }
    aggiornaTestata();
    aggiornaIndice();
    principale.querySelectorAll('textarea').forEach(adattaAltezza);
  }

  // ---------- Copia, stampa, cancellazione ----------
  function nomeFile() {
    const nome = (stato.profilo.nome || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const oggi = new Date().toISOString().slice(0, 10);
    return 'bilancio-competenze' + (nome ? '-' + nome : '') + '-' + oggi + '.json';
  }

  // ---------- Invio al Foglio Google del docente ----------
  function dataOra(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) + ' alle ' +
      d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }

  function notaInvio() {
    if (!URL_INVIO) return null;
    if (!stato.inviato) return h('p', { class: 'nota', text: 'Non hai ancora inviato le risposte al docente.' });
    const modificato = stato.aggiornato && stato.aggiornato > stato.inviato;
    return h('p', { class: modificato ? 'avviso' : 'nota', text: 'Ultimo invio: ' + dataOra(stato.inviato) + '.' +
      (modificato ? ' Hai modificato qualcosa dopo: invia di nuovo per aggiornare.' : '') });
  }

  // Quello che parte per il foglio: lo stato del bilancio (il curriculum è un altro sito e non è mai incluso).
  function senzaCV(st) {
    return L.statoPerIlFoglio(st);
  }

  let invioInCorso = false;

  function inviaAlDocente() {
    if (!URL_INVIO || invioInCorso) return;
    if (!pieno(stato.profilo.nome) || !stato.profilo.indirizzo) {
      chiedi('Per inviare servono nome e indirizzo. Sono nella prima schermata.', 'Vai alla prima schermata', function () {
        if ($('dialogo-risposte').open) $('dialogo-risposte').close();
        vaiA('percorso', 'chi');
      }, 'Più tardi');
      return;
    }
    chiedi('Inviare le risposte al docente? Potrai correggerle e inviarle di nuovo.', 'Invia', eseguiInvio);
  }

  // Il contenuto e il modo dell'invio sono quelli di sempre: lo script del docente non cambia.
  function eseguiInvio() {
    if (invioInCorso) return;
    clearTimeout(timerSalva);
    scriviArchivio();
    invioInCorso = true;
    $('salvato').textContent = 'Invio in corso…';
    // text/plain evita la richiesta preliminare CORS, che Apps Script non gestisce.
    fetch(URL_INVIO, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(senzaCV(stato)),
      redirect: 'follow'
    })
      .then(function (r) { return r.json(); })
      .then(function (esito) {
        if (!esito || !esito.ok) throw new Error((esito && esito.errore) || 'risposta');
        stato.inviato = new Date().toISOString(); // ora del dispositivo, confrontabile con «aggiornato»
        try { M.setItem(CHIAVE, JSON.stringify(stato)); } catch (e) { /* resta in memoria */ }
        $('salvato').textContent = 'Inviato alle ' + new Date(stato.inviato).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
        if ($('dialogo-risposte').open) aggiornaDialogo();
        if (vista) ridisegna();
        avvisa('Risposte inviate al docente.');
      })
      .catch(function (err) {
        $('salvato').textContent = 'Invio non riuscito';
        avvisa(err && err.message === 'nome'
          ? 'Invio non riuscito: manca il nome.'
          : 'Invio non riuscito. Riprova. Se non va, scarica una copia.');
      })
      .then(function () { invioInCorso = false; });
  }

  function aggiornaDialogo() {
    const el = $('esito-dialogo');
    el.textContent = '';
    aggiungi(el, notaInvio());
  }

  function scaricaCopia() {
    clearTimeout(timerSalva);
    scriviArchivio();
    scaricaFile(new Blob([JSON.stringify(stato, null, 2)], { type: 'application/json' }), nomeFile());
    $('salvato').textContent = 'Copia scaricata';
  }

  function scaricaFile(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: nome });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function caricaCopia(file) {
    const lettore = new FileReader();
    lettore.onload = function () {
      let dati;
      try { dati = JSON.parse(lettore.result); } catch (e) {
        avvisa('Il file non è una copia valida del bilancio.');
        return;
      }
      if (dati && dati.tipo === 'cv') {
        avvisa('Questa è la copia di un curriculum, non di un bilancio. La carichi nel sito del curriculum.');
        return;
      }
      if (!dati || dati.versione !== L.VERSIONE || !dati.profilo) {
        avvisa('Il file non è una copia valida del bilancio.');
        return;
      }
      const applica = function () {
        portaIlCurriculum(dati);
        stato = L.normalizza(dati);
        scriviArchivio();
        $('dialogo-risposte').close();
        vai(null);
      };
      if (stato.aggiornato) chiedi('Sostituire le risposte attuali con quelle del file?', 'Sostituisci', applica);
      else applica();
    };
    lettore.readAsText(file);
  }

  function preparaStampa() {
    const s = $('stampa');
    s.textContent = '';
    s.appendChild(dossier(false));
  }

  function stampa() {
    preparaStampa();
    window.print();
  }

  function cancellaTutto() {
    chiedi('Cancellare tutte le risposte? Se non hai una copia, le perdi.', 'Cancella tutto', function () {
      clearTimeout(timerSalva);
      timerSalva = null;
      try { M.removeItem(CHIAVE); M.removeItem(CHIAVE_POSIZIONE); } catch (e) { /* niente da fare */ }
      stato = L.statoVuoto();
      ripresa = null;
      $('salvato').textContent = 'Risposte cancellate';
      $('dialogo-risposte').close();
      vai(null);
    });
  }

  // ---------- Avvio ----------
  caricaArchivio();
  disegna();
  if (!archivioDisponibile) $('salvato').textContent = 'Salvataggio non disponibile: scarica una copia';
  else if (stato.aggiornato) $('salvato').textContent = 'Salvato';

  $('vai-home').addEventListener('click', function () { vai(null); });
  $('apri-risposte').addEventListener('click', function () { aggiornaDialogo(); $('dialogo-risposte').showModal(); });
  if (URL_INVIO) {
    $('invia').hidden = false;
    $('invia').addEventListener('click', inviaAlDocente);
    $('scarica').className = 'pulsante pulsante--secondario';
    $('testo-dialogo').textContent = 'Arrivano al docente quando premi «Invia al docente».';
  }
  $('chiudi-risposte').addEventListener('click', function () { $('dialogo-risposte').close(); });
  $('apri-indice').addEventListener('click', function () { $('dialogo-indice').showModal(); });
  $('chiudi-indice').addEventListener('click', function () { $('dialogo-indice').close(); });
  $('scarica').addEventListener('click', scaricaCopia);
  $('carica').addEventListener('click', function () { $('file-copia').click(); });
  $('file-copia').addEventListener('change', function (e) {
    if (e.target.files[0]) caricaCopia(e.target.files[0]);
    e.target.value = '';
  });
  $('stampa-dialogo').addEventListener('click', function () { $('dialogo-risposte').close(); stampa(); });
  $('cancella').addEventListener('click', cancellaTutto);
  window.addEventListener('beforeprint', preparaStampa);

  // Dal server può arrivare una versione più nuova (altro dispositivo, correzione di un docente): si ricarica.
  ARCH.quandoCambia(function (tipo) {
    if (tipo === 'bilancio') { stato = L.statoVuoto(); caricaArchivio(); }
    ridisegna();
  });
  ARCH.mostraUtente();
  ARCH.avvio();
})();
