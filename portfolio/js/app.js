/* Le mie attività (portfolio) — interfaccia.
   Costruisce il DOM con nodi e textContent: i testi dello studente non sono mai interpretati come HTML.
   Viste: home (fascia e miniature) · attività in quattro passi · scheda di un'attività · proposte dal diario. */
(function () {
  'use strict';

  const A = window.BC_ATTIVITA;
  const C = window.BC_COMPETENZE;
  const F = window.BC_FOTO;
  const FILE = window.BC_FILE;
  const L = window.BC_LOGICA;

  const PASSI = [
    { id: 'foto', titolo: 'Foto e file' },
    { id: 'fatto', titolo: 'Che cosa hai fatto' },
    { id: 'dove', titolo: 'Dove e quando' },
    { id: 'competenze', titolo: 'Che cosa sai fare' }
  ];
  const CHIAVE_DIARIO = 'diario-tirocinio-v1';
  const CHIAVE_BILANCIO = 'bilancio-competenze-v1';

  // Esempi di frase per indirizzo: si comincia con un verbo e si dice che cosa, con che cosa, per chi.
  const ESEMPI = {
    elettrico: 'Ho cablato un quadro con due interruttori differenziali seguendo lo schema, poi ho controllato le tensioni con il multimetro.',
    informatica: 'Ho installato il sistema operativo su un PC del laboratorio e ho configurato la stampante di rete.',
    estetica: 'Ho eseguito una manicure completa: ho preparato la postazione, scelto il prodotto adatto alle unghie della cliente e applicato lo smalto.'
  };

  let stato = A.statoVuoto();
  let vista = null; // null = home; { modo: 'passo', id, k } | { modo: 'vedi', id } | { modo: 'diario' }
  let filtro = { luogo: '', competenza: '', anno: null }; // anno: null = quello del profilo (o tutti), '' = tutti, 'anno1'… = quell'anno
  let archivioDisponibile = true;
  let fotoDisponibili = true;
  let timerSalva = null;
  let entrata = false;
  let inLavorazione = 0; // foto in preparazione
  let annoDaCambiare = false; // nel passo 3 l'anno già noto si mostra in una riga; «Cambia» apre le scelte
  let appenaSalvata = false; // dopo «Salva l'attività» la scheda lo conferma una volta
  const urlFoto = {}; // id -> { mini, grande } URL degli oggetti, per non rileggere IndexedDB a ogni disegno

  const $ = function (id) { return document.getElementById(id); };
  const principale = $('principale');
  const pieno = A.pieno;
  // M: come localStorage, ma separato per studente e copiato sul server quando lo studente è entrato (js/archivio.js).
  const ARCH = window.BC_ARCHIVIO;
  const M = ARCH.memoria;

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

  // ---------- Messaggi ----------
  function messaggio(testoMsg, o) {
    const d = $('dialogo-messaggio');
    const opz = o || {};
    if (d.open) d.close();
    $('messaggio-testo').textContent = testoMsg;
    $('messaggio-ok').textContent = opz.ok || 'Va bene';
    $('messaggio-annulla').textContent = opz.annulla || 'Annulla';
    $('messaggio-annulla').hidden = !opz.conferma;
    $('messaggio-ok').onclick = function () { d.close(); if (opz.conferma) opz.conferma(); };
    $('messaggio-annulla').onclick = function () { d.close(); };
    d.showModal();
  }
  function avvisa(t) { messaggio(t); }
  function chiedi(t, ok, conferma) { messaggio(t, { ok: ok, conferma: conferma }); }

  function adattaAltezza(el) {
    el.style.height = 'auto';
    if (el.scrollHeight > el.clientHeight) el.style.height = (el.scrollHeight + 2) + 'px';
  }

  // ---------- Archivio locale (testi nel localStorage, foto in IndexedDB) ----------
  function caricaArchivio() {
    try {
      const grezzo = M.getItem(A.CHIAVE);
      if (grezzo) stato = A.normalizza(JSON.parse(grezzo));
    } catch (e) { archivioDisponibile = false; }
    // Indirizzo e anno già detti al server o in un altro sito non si chiedono di nuovo.
    const comune = ARCH.profiloComune ? ARCH.profiloComune() : {};
    if (!stato.profilo.indirizzo && comune.indirizzo) stato.profilo.indirizzo = comune.indirizzo;
    if (!stato.profilo.anno && comune.anno) stato.profilo.anno = comune.anno;
  }
  function scriviArchivio() {
    timerSalva = null;
    stato.aggiornato = new Date().toISOString();
    try {
      M.setItem(A.CHIAVE, JSON.stringify(stato));
      archivioDisponibile = true;
      $('salvato').textContent = 'Salvato alle ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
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
  window.addEventListener('pagehide', function () { if (timerSalva) { clearTimeout(timerSalva); scriviArchivio(); } });

  function leggiAltro(chiave) {
    try { const g = M.getItem(chiave); return g ? JSON.parse(g) : null; } catch (e) { return null; }
  }

  // ---------- Foto: URL per le immagini ----------
  function urlDi(id, grande) {
    const u = urlFoto[id];
    if (u && (grande ? u.grande : u.mini)) return Promise.resolve(grande ? u.grande : u.mini);
    return F.leggi(id).then(function (rec) {
      if (!rec) return '';
      urlFoto[id] = urlFoto[id] || {};
      if (!urlFoto[id].mini) urlFoto[id].mini = URL.createObjectURL(rec.mini);
      if (grande && !urlFoto[id].grande) urlFoto[id].grande = URL.createObjectURL(rec.jpeg);
      return grande ? urlFoto[id].grande : urlFoto[id].mini;
    }).catch(function () { return ''; });
  }
  function dimentica(id) {
    const u = urlFoto[id];
    if (u) { if (u.mini) URL.revokeObjectURL(u.mini); if (u.grande) URL.revokeObjectURL(u.grande); delete urlFoto[id]; }
  }
  // Un'immagine che si riempie quando la foto è letta dall'archivio.
  // Se la foto non è su questo dispositivo e si è entrati, si prende dal server.
  function immagine(id, alt, grande, classe) {
    const img = h('img', { class: classe || null, alt: alt, decoding: 'async' });
    const mancante = function () { img.replaceWith(h('span', { class: classe ? classe + ' foto-mancante' : 'foto-mancante', text: 'Foto non trovata' })); };
    urlDi(id, grande).then(function (u) {
      if (u) { img.src = u; return; }
      const server = F.urlServer(id, !grande);
      if (!server) { mancante(); return; }
      img.addEventListener('error', mancante, { once: true });
      img.src = server;
    });
    return img;
  }

  // ---------- Selezione ----------
  function trova(id) { return stato.attivita.find(function (a) { return a.id === id; }) || null; }
  function corrente() { return vista && vista.id ? trova(vista.id) : null; }
  function vuota(a) { return !a.foto.length && !a.file.length && !pieno(a.fatto) && !pieno(a.dove) && !a.competenze.length && !pieno(a.difficolta) && !pieno(a.aiuto); }

  // Uscendo da un'attività rimasta del tutto vuota, non la si conserva.
  function lasciaAttivita() {
    const a = corrente();
    if (a && vuota(a)) { stato.attivita = stato.attivita.filter(function (x) { return x.id !== a.id; }); modificato(); }
  }

  // ---------- Navigazione ----------
  function vai(v) {
    if (vista && vista.modo === 'passo' && (!v || v.id !== vista.id)) lasciaAttivita();
    vista = v;
    entrata = true; disegna(); entrata = false;
    window.scrollTo(0, 0);
    const titolo = principale.querySelector('h1, h2');
    if (titolo) { titolo.setAttribute('tabindex', '-1'); titolo.focus({ preventScroll: true }); }
  }
  function ridisegna(idFocus) {
    const y = window.scrollY;
    disegna();
    window.scrollTo(0, y);
    if (idFocus && $(idFocus)) $(idFocus).focus({ preventScroll: true });
  }

  function statoPasso(a, k) {
    if (!a) return 'vuota';
    if (k === 0) return a.foto.length ? 'completa' : 'vuota';
    if (k === 1) return pieno(a.fatto) ? 'completa' : 'vuota';
    if (k === 2) return a.luogo && a.data ? 'completa' : (a.luogo || pieno(a.dove) ? 'in_corso' : 'vuota');
    return a.competenze.length ? 'completa' : 'vuota';
  }
  const STATO_TESTO = { vuota: 'Da fare', in_corso: 'In corso', completa: 'Fatto' };
  function vociIndice(classe) {
    const a = corrente();
    return PASSI.map(function (p, i) {
      const st = statoPasso(a, i);
      return h('li', null, h('button', {
        type: 'button', class: classe, 'data-stato': st,
        'aria-current': vista && vista.modo === 'passo' && vista.k === i ? 'step' : null,
        onclick: function () { if ($('dialogo-indice').open) $('dialogo-indice').close(); vai({ modo: 'passo', id: vista.id, k: i }); }
      },
        h('span', { class: 'meta rail__num', text: String(i + 1).padStart(2, '0') }),
        h('span', { class: 'rail__nome', text: p.titolo }),
        h('span', { class: 'meta rail__stato', text: STATO_TESTO[st] })));
    });
  }
  function aggiornaIndice() {
    const inPasso = vista && vista.modo === 'passo';
    const rail = $('rail-elenco');
    if (rail) { rail.textContent = ''; if (inPasso) aggiungi(rail, vociIndice('rail__voce')); }
    const el = $('indice-elenco'); el.textContent = '';
    if (inPasso) {
      aggiungi(el, vociIndice('indice-dialogo__voce'));
      $('tappa-stato').textContent = STATO_TESTO[statoPasso(corrente(), vista.k)];
    }
  }
  function aggiornaTestata() {
    const inPasso = vista && vista.modo === 'passo';
    $('tappa-mobile').hidden = !inPasso;
    $('avanzamento').hidden = !inPasso;
    if (!inPasso) return;
    $('barra').style.width = ((vista.k + 1) / PASSI.length * 100) + '%';
    const av = $('avanzamento');
    av.querySelectorAll('.avanzamento__nodo').forEach(function (n) { n.remove(); });
    PASSI.forEach(function (_, i) {
      const nodo = document.createElement('span');
      nodo.className = 'avanzamento__nodo' + (i === vista.k ? ' avanzamento__nodo--attivo' : i < vista.k ? ' avanzamento__nodo--completato' : '');
      nodo.style.left = (i / (PASSI.length - 1) * 100) + '%';
      nodo.setAttribute('aria-hidden', 'true');
      av.appendChild(nodo);
    });
    $('tappa-nome').textContent = PASSI[vista.k].titolo;
  }

  // ---------- Elementi ricorrenti ----------
  function campo(o) {
    const sugg = o.suggerimento ? h('p', { class: 'campo__suggerimento', id: o.id + '-sugg', text: o.suggerimento }) : null;
    const controllo = o.area
      ? h('textarea', { id: o.id, maxlength: o.max || 4000, 'aria-describedby': sugg ? o.id + '-sugg' : null, value: o.valore || '', class: o.classe || null,
        oninput: function (e) { o.aggiorna(e.target.value); adattaAltezza(e.target); modificato(); } })
      : h('input', { type: o.tipo || 'text', id: o.id, maxlength: o.max || 200, autocomplete: 'off', list: o.lista || null,
        'aria-describedby': sugg ? o.id + '-sugg' : null, value: o.valore || '',
        oninput: function (e) { o.aggiorna(e.target.value); modificato(); } });
    return h('div', { class: 'campo' }, h('label', { for: o.id, text: o.etichetta, class: o.nascosta ? 'visivamente-nascosto' : null }), sugg, controllo, o.dopo || null);
  }
  function gruppoScelte(o) {
    return h('fieldset', { class: 'campo' },
      h('legend', { text: o.legenda }),
      o.suggerimento ? h('p', { class: 'campo__suggerimento', text: o.suggerimento }) : null,
      h('div', { class: 'scelte' + (o.riga ? ' scelte--riga' : '') }, o.opzioni.map(function (op) {
        const id = o.nome + '-' + op.id;
        const sel = o.multipla ? o.valore.indexOf(op.id) !== -1 : o.valore === op.id;
        return h('label', { class: 'scelta', for: id },
          h('input', { type: o.multipla ? 'checkbox' : 'radio', name: o.nome, id: id, value: op.id, checked: sel,
            disabled: o.multipla && !sel && o.max && o.valore.length >= o.max,
            onchange: function (e) { o.aggiorna(op.id, e.target.checked); } }),
          h('span', { text: op.testo }));
      })));
  }
  function aiuto() {
    return h('div', { class: 'aiuto' }, Array.prototype.slice.call(arguments).map(function (t) { return typeof t === 'string' ? h('p', { text: t }) : t; }));
  }
  function testa(meta, titolo) {
    return h('div', { class: 'schermata__testa' },
      h('span', { class: 'meta' }, h('span', { class: 'segno', 'aria-hidden': 'true' }), meta),
      h('h2', { id: 'titolo-schermata', text: titolo }));
  }
  function corpo(intro, risposta) {
    return h('div', { class: 'schermata__corpo' },
      intro ? h('div', { class: 'colonna-intro' }, intro) : null,
      h('div', { class: 'colonna-risposta' }, risposta));
  }
  function avvisoFoto() {
    const ind = stato.profilo.indirizzo;
    return aiuto(
      h('p', null, h('strong', { text: 'Fotografa il lavoro, non le persone.' })),
      ind === 'estetica' || !ind ? 'Per un trattamento: solo la zona trattata, mai il viso.' : null,
      'In azienda chiedi prima al tutor.');
  }

  // ---------- Home ----------
  function proposteDiario() { return A.proposteDalDiario(leggiAltro(CHIAVE_DIARIO), stato); }

  // L'anno di una nuova attività: quello della scheda aperta, altrimenti quello del profilo.
  function annoProposto() { const x = annoMostrato(); return x || stato.profilo.anno || ''; }
  function nuovaAttivita(daProposta) {
    const a = daProposta ? A.attivitaDaProposta(daProposta, annoProposto()) : A.attivitaVuota(A.oggiIso(), annoProposto());
    stato.attivita.push(a);
    modificato();
    vai({ modo: 'passo', id: a.id, k: 0 });
  }

  function disegnaHome() {
    const n = stato.attivita.length;
    const dalDiario = proposteDiario().filter(function (p) { return !p.gia; }).length;
    return h('div', { class: 'home' },
      h('div', { class: 'home__fascia' }, h('div', { class: 'home__fascia-dentro' },
        h('h1', { text: 'Le mie attività' }),
        h('p', { class: 'home__sottotitolo', text: 'Fotografa quello che fai. Scrivi due righe.' }),
        h('div', { class: 'home__azioni' },
          h('button', { type: 'button', class: 'pulsante pulsante--grande', id: 'nuova', disabled: n >= A.MAX_ATTIVITA, onclick: function () { nuovaAttivita(); } }, '+ Nuova attività'),
          dalDiario ? h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: function () { vai({ modo: 'diario' }); } },
            'Prendi dal diario (' + dalDiario + ')') : null),
        )),
      h('section', { class: 'home__sotto', 'aria-labelledby': 'titolo-galleria' },
        h('h2', { id: 'titolo-galleria', class: 'meta occhiello', text: n ? (n === 1 ? 'Un\'attività' : n + ' attività') : 'Ancora nessuna attività' }),
        n ? galleria() : h('div', { class: 'galleria-vuota' },
          h('p', { text: 'Qui compariranno le tue attività, dalla più recente.' }))));
  }

  // L'anno mostrato nella home: la scelta fatta, altrimenti l'anno del profilo se ha attività, altrimenti tutti.
  function annoMostrato() {
    if (filtro.anno !== null) return filtro.anno;
    const p = stato.profilo.anno;
    return p && stato.attivita.some(function (a) { return a.anno === p; }) ? p : '';
  }

  function carta(a) {
    const manca = A.mancanti(a);
    return h('li', null, h('button', { type: 'button', class: 'carta', id: 'carta-' + a.id, onclick: function () { vai({ modo: 'vedi', id: a.id }); } },
      h('span', { class: 'carta__foto' }, a.foto.length ? immagine(a.foto[0], '', false) : h('span', { class: 'carta__senza carta__senza--' + (a.file.length ? 'file' : 'foto'), text: a.file.length ? (a.file.length === 1 ? '1 file' : a.file.length + ' file') : 'Senza foto' }),
        a.foto.length > 1 ? h('span', { class: 'carta__conta', text: '+' + (a.foto.length - 1) }) : null,
        a.foto.length && a.file.length ? h('span', { class: 'carta__file', text: a.file.length === 1 ? '1 file' : a.file.length + ' file' }) : null),
      h('span', { class: 'carta__testo' },
        h('span', { class: 'meta', text: A.riassunto(a) }),
        h('span', { class: 'carta__titolo', text: A.titolo(a) }),
        manca.length ? h('span', { class: 'meta carta__manca', text: 'Manca ' + manca.join(', ') }) : null)));
  }

  function galleria() {
    const usate = {};
    stato.attivita.forEach(function (a) { a.competenze.forEach(function (c) { usate[c] = true; }); });
    const anno = annoMostrato();
    const gruppi = A.perAnno(stato);
    const conta = function (g) { return g.attivita.length; };
    const passa = function (a) { return (!filtro.luogo || a.luogo === filtro.luogo) && (!filtro.competenza || a.competenze.indexOf(filtro.competenza) !== -1); };
    const opzComp = Object.keys(usate).map(function (id) { return C.trova(id); }).filter(Boolean);
    // Le schede: tutte, poi un anno per volta (quelli senza attività restano, spenti; «senza anno» solo se serve).
    const schede = [{ id: '', testo: 'Tutte', n: stato.attivita.length }].concat(gruppi.filter(function (g) { return g.id || conta(g); }).map(function (g) { return { id: g.id, testo: g.testo, n: conta(g) }; }));
    const mostrare = anno === '' ? gruppi.filter(function (g) { return conta(g); }) : gruppi.filter(function (g) { return g.id === anno; });
    const sezioni = mostrare.map(function (g) {
      const el = g.attivita.filter(passa);
      return { g: g, el: el };
    }).filter(function (x) { return x.el.length; });
    return [
      h('div', { class: 'anni-schede', role: 'tablist', 'aria-label': 'Anno di corso' }, schede.map(function (x) {
        return h('button', { type: 'button', role: 'tab', class: 'anno-scheda', 'aria-selected': anno === x.id ? 'true' : 'false', id: 'anno-' + (x.id || 'tutte'),
          onclick: function () { filtro.anno = x.id; ridisegna('anno-' + (x.id || 'tutte')); } },
          x.testo, h('span', { class: 'anno-scheda__n', text: String(x.n) }));
      })),
      h('div', { class: 'filtri', role: 'group', 'aria-label': 'Mostra' },
        [{ id: '', testo: 'Tutti i luoghi' }].concat(A.LUOGHI.map(function (l) { return { id: l.id, testo: l.breve }; })).map(function (l) {
          return h('button', { type: 'button', class: 'filtro', 'aria-pressed': filtro.luogo === l.id ? 'true' : 'false',
            onclick: function () { filtro.luogo = l.id; ridisegna(); } }, l.testo);
        }),
        opzComp.length ? h('label', { class: 'filtri__comp' },
          h('span', { class: 'visivamente-nascosto', text: 'Che cosa sai fare' }),
          h('select', { onchange: function (e) { filtro.competenza = e.target.value; ridisegna(); } },
            h('option', { value: '', text: 'Tutto quello che sai fare' }),
            opzComp.map(function (c) { return h('option', { value: c.id, text: c.semplice, selected: filtro.competenza === c.id ? 'selected' : null }); }))) : null),
      sezioni.length ? sezioni.map(function (x) {
        return h('section', { class: 'anno-sezione', 'aria-label': x.g.testo },
          anno === '' ? h('h3', { class: 'anno-sezione__titolo' }, x.g.testo, h('span', { class: 'meta', text: x.el.length === 1 ? '1 attività' : x.el.length + ' attività' })) : null,
          h('ul', { class: 'galleria' }, x.el.map(carta)));
      }) : h('p', { class: 'vuoto', text: anno ? 'Nessuna attività per il ' + A.etichettaAnno(anno) + '.' : 'Nessuna attività con questo filtro.' })
    ];
  }

  // ---------- Passo 1: foto e file ----------
  // Messaggi per un file rifiutato (il motivo lo dà FILE.controlla).
  function motivoFile(nome, motivo) {
    return motivo === 'vuoto' ? '«' + nome + '» è vuoto.'
      : motivo === 'grande' ? '«' + nome + '» è troppo grande: il massimo è 25 MB.'
        : '«' + nome + '» è un programma. Mettilo in un file ZIP.';
  }

  function elencoFile(a, conAzioni) {
    if (!a.file.length) return null;
    const entrato = !!ARCH.sessione();
    return h('ul', { class: 'file-elenco', 'aria-label': 'I file di questa attività' }, a.file.map(function (f) {
      const nota = h('span', { class: 'meta file__nota' });
      FILE.stato(f.id).then(function (st) {
        if (st.errore) nota.textContent = st.errore === 'quota' ? 'Spazio finito: non è sul server.' : st.errore === 'programma' ? 'Non si può caricare.' : 'Troppo grande per il server.';
        else if (!st.locale && !entrato) { nota.textContent = 'Non è su questo dispositivo.'; const b = nota.parentNode && nota.parentNode.querySelector('.file__scarica'); if (b) b.disabled = true; }
      });
      return h('li', { class: 'file' },
        h('span', { class: 'file__icona', 'aria-hidden': 'true' }),
        h('span', { class: 'file__testo' }, h('span', { class: 'file__nome', text: f.nome }), h('span', { class: 'meta', text: A.formatoByte(f.byte) }), nota),
        h('span', { class: 'file__azioni' },
          h('button', { type: 'button', class: 'pulsante pulsante--testo file__scarica', 'aria-label': 'Scarica ' + f.nome, onclick: function () {
            FILE.scarica(f.id, f.nome).then(function (ok) { if (!ok) avvisa('Il file non è su questo dispositivo.'); });
          } }, 'Scarica'),
          conAzioni ? h('button', { type: 'button', class: 'pulsante pulsante--testo', 'aria-label': 'Togli ' + f.nome, onclick: function () { togliFile(a, f); } }, 'Togli') : null));
    }));
  }

  function passoFoto(a) {
    const scegli = function (cattura) {
      const input = h('input', { type: 'file', accept: 'image/*', multiple: cattura ? null : true, capture: cattura ? 'environment' : null, hidden: true,
        onchange: function (e) { aggiungiFoto(a, Array.prototype.slice.call(e.target.files || [])); input.remove(); } });
      document.body.appendChild(input);
      input.click();
    };
    const scegliFile = function () {
      const input = h('input', { type: 'file', multiple: true, hidden: true,
        onchange: function (e) { aggiungiFile(a, Array.prototype.slice.call(e.target.files || [])); input.remove(); } });
      document.body.appendChild(input);
      input.click();
    };
    const intro = [
      h('p', { text: 'Tutte le foto e i file che vuoi: documenti Word, disegni CAD, codice.' }),
      avvisoFoto()
    ];
    const risposta = [
      fotoDisponibili ? null : h('p', { class: 'avviso', text: 'Qui non si possono salvare foto né file. Scrivi l\'attività e aggiungili da un altro browser.' }),
      h('div', { class: 'home__azioni' },
        h('button', { type: 'button', class: 'pulsante', id: 'scatta', disabled: !fotoDisponibili, onclick: function () { scegli(true); } }, 'Scatta una foto'),
        h('button', { type: 'button', class: 'pulsante pulsante--secondario', id: 'galleria', disabled: !fotoDisponibili, onclick: function () { scegli(false); } }, 'Scegli dalla galleria'),
        h('button', { type: 'button', class: 'pulsante pulsante--secondario', id: 'aggiungi-file', disabled: !fotoDisponibili || a.file.length >= A.MAX_FILE, onclick: scegliFile }, 'Aggiungi un file')),
      inLavorazione ? h('p', { class: 'meta', role: 'status', text: inLavorazione === 1 ? 'Sto preparando…' : 'Sto preparando ' + inLavorazione + ' elementi…' }) : null,
      a.foto.length ? h('ul', { class: 'striscia', 'aria-label': 'Le foto di questa attività' }, a.foto.map(function (id, i) {
        return h('li', { class: 'striscia__foto' },
          immagine(id, 'Foto ' + (i + 1), false),
          h('div', { class: 'striscia__azioni' },
            i > 0 ? h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { a.foto.splice(i, 1); a.foto.unshift(id); modificato(); ridisegna(); } }, 'Metti per prima') : h('span', { class: 'meta', text: 'In copertina' }),
            h('button', { type: 'button', class: 'pulsante pulsante--testo', 'aria-label': 'Togli la foto ' + (i + 1), onclick: function () { togliFoto(a, id); } }, 'Togli')));
      })) : null,
      elencoFile(a, true),
      !a.foto.length && !a.file.length ? h('p', { class: 'vuoto', text: 'Ancora niente. Puoi aggiungere anche dopo.' }) : null
    ];
    return [testa('01 / 04', 'Foto e file'), corpo(intro, risposta)];
  }

  function aggiungiFoto(a, files) {
    const scelti = files.filter(function (f) { return /^image\//.test(f.type || 'image/'); }).slice(0, Math.max(0, A.MAX_FOTO - a.foto.length));
    if (!scelti.length) return;
    inLavorazione += scelti.length; ridisegna();
    scelti.reduce(function (p, file) {
      return p.then(function () {
        const id = A.nuovoIdFoto();
        return F.riduci(file, id).then(F.salva).then(function () {
          if (a.foto.length < A.MAX_FOTO) a.foto.push(id);
          modificato();
          F.sincronizza();
        }).catch(function () {
          avvisa('Una foto non va. Prova con un\'altra.');
        }).then(function () { inLavorazione--; ridisegna(); });
      });
    }, Promise.resolve()).then(function () { scriviArchivio(); });
  }

  // Un file allegato resta com'è: si controlla soltanto che non sia vuoto, troppo grande o un programma compilato.
  function aggiungiFile(a, files) {
    const posto = Math.max(0, A.MAX_FILE - a.file.length);
    const scelti = files.slice(0, posto);
    if (!scelti.length) return;
    inLavorazione += scelti.length; ridisegna();
    const problemi = [];
    scelti.reduce(function (p, file) {
      return p.then(function () {
        const nome = A.nomeFile(file.name);
        return FILE.controlla(file).then(function (motivo) {
          if (motivo) { problemi.push(motivoFile(nome, motivo)); return; }
          const id = A.nuovoIdFile();
          return FILE.salva({ id: id, nome: nome, byte: file.size, blob: file, creato: new Date().toISOString() }).then(function () {
            a.file.push({ id: id, nome: nome, byte: file.size });
            modificato();
            FILE.sincronizza();
          });
        }).catch(function () { problemi.push('«' + nome + '» non si è salvato.'); }).then(function () { inLavorazione--; ridisegna(); });
      });
    }, Promise.resolve()).then(function () {
      scriviArchivio();
      if (problemi.length) avvisa(problemi.join(' '));
    });
  }

  function togliFile(a, f) {
    chiedi('Togliere «' + f.nome + '»?', 'Togli', function () {
      a.file = a.file.filter(function (x) { return x.id !== f.id; });
      scriviArchivio();
      FILE.elimina(f.id).catch(function () { /* resta un avanzo, lo toglie la pulizia */ });
      FILE.togliDalServer(f.id);
      ridisegna('aggiungi-file');
    });
  }

  function togliFoto(a, id) {
    chiedi('Togliere questa foto?', 'Togli', function () {
      a.foto = a.foto.filter(function (x) { return x !== id; });
      scriviArchivio();
      F.elimina(id).catch(function () { /* resta un avanzo, lo toglie la pulizia */ });
      F.togliDalServer(id);
      dimentica(id);
      ridisegna('galleria');
    });
  }

  // ---------- Passo 2: che cosa hai fatto ----------
  function passoFatto(a) {
    const ind = stato.profilo.indirizzo;
    const esempi = ind ? [ESEMPI[ind]] : [ESEMPI.elettrico, ESEMPI.informatica, ESEMPI.estetica];
    const avviso = h('p', { class: 'suggerimento-vivo', id: 'avviso-fatto', role: 'status', 'aria-live': 'polite', hidden: true });
    const controlla = function () {
      const c = L.vaghezza(a.fatto);
      avviso.hidden = !c;
      avviso.textContent = c === 'generica'
        ? 'Così dici dove eri. Scrivi che cosa hai fatto: «Ho cablato…».'
        : c === 'corta' ? 'Aggiungi qualcosa: con che cosa? Com\'è andata?' : '';
    };
    const intro = [
      h('p', { text: 'Una o due frasi. Comincia con un verbo.' }),
      h('details', { class: 'esempio' }, h('summary', { text: esempi.length > 1 ? 'Vedi degli esempi' : 'Vedi un esempio' }),
        h('div', { class: 'esempio__corpo' }, esempi.map(function (e) { return h('p', { text: e }); }))),
      h('p', { class: 'nota', text: 'Puoi dettare con il microfono della tastiera.' })
    ];
    const risposta = [
      campo({ id: 'f-fatto', etichetta: 'Che cosa hai fatto?', nascosta: true, area: true, classe: 'lungo', valore: a.fatto, max: 4000,
        aggiorna: function (v) { if (a.fatto !== v) { a.sst = []; a.sstRifiutata = false; } a.fatto = v; clearTimeout(controlla.t); controlla.t = setTimeout(controlla, 600); }, dopo: avviso })
    ];
    setTimeout(controlla, 0);
    return [testa('02 / 04', 'Che cosa hai fatto'), corpo(intro, risposta)];
  }

  // ---------- Passo 3: dove e quando ----------
  function passoDove(a) {
    const diario = leggiAltro(CHIAVE_DIARIO);
    const aziende = diario && Array.isArray(diario.tirocini)
      ? diario.tirocini.map(function (t) { return t && typeof t.azienda === 'string' ? t.azienda.trim() : ''; }).filter(function (x, i, arr) { return x && arr.indexOf(x) === i; }) : [];
    const etichettaDove = a.luogo === 'tirocinio' ? 'In quale azienda?' : a.luogo === 'scuola' ? 'In quale laboratorio o materia?' : 'Dove?';
    const risposta = [
      gruppoScelte({ legenda: 'Dove è successo?', nome: 'f-luogo', opzioni: A.LUOGHI, valore: a.luogo,
        aggiorna: function (id) { a.luogo = id; a.sst = []; a.sstRifiutata = false; modificato(); ridisegna('f-luogo-' + id); } }),
      a.luogo ? campo({ id: 'f-dove', etichetta: etichettaDove, valore: a.dove, max: 200, lista: a.luogo === 'tirocinio' && aziende.length ? 'aziende-diario' : null,
        suggerimento: a.luogo === 'tirocinio' && aziende.length ? 'Puoi scegliere un\'azienda del tuo diario.' : 'Facoltativo.',
        aggiorna: function (v) { a.dove = v; } }) : null,
      aziende.length ? h('datalist', { id: 'aziende-diario' }, aziende.map(function (x) { return h('option', { value: x }); })) : null,
      campo({ id: 'f-data', etichetta: 'Quando?', tipo: 'date', valore: a.data, max: 10, aggiorna: function (v) { a.data = v; } }),
      a.anno && !annoDaCambiare
        ? h('p', { class: 'campo' }, 'Anno di corso: ', h('strong', { text: A.etichettaAnno(a.anno) }), ' · ',
          h('button', { type: 'button', class: 'pulsante pulsante--testo', id: 'f-anno-cambia', onclick: function () { annoDaCambiare = true; ridisegna('f-anno-corso-' + a.anno); } }, 'Cambia'))
        : gruppoScelte({ legenda: 'In che anno di corso?', nome: 'f-anno-corso', opzioni: A.ANNI, valore: a.anno, riga: true,
          aggiorna: function (id) {
            a.anno = id; a.sst = []; a.sstRifiutata = false;
            if (!stato.profilo.anno) stato.profilo.anno = id;
            annoDaCambiare = false; modificato(); ridisegna('f-anno-cambia');
          } })
    ];
    return [testa('03 / 04', 'Dove e quando'), corpo(null, risposta)];
  }

  // ---------- Passo 4: che cosa sai fare ----------
  // Il motore propone le situazioni di lavoro più vicine al testo. Lo studente spunta solo quelle vere:
  // spuntarne una segna anche la competenza a cui appartiene, che lo studente può sempre togliere.
  function propostaSST(a, p) {
    const S = window.BC_SST;
    if (!S || !p.indirizzo || !a.fatto.trim()) return null;
    const esito = S.analizza(a, p.indirizzo);
    const scelte = S.scelte(a, p.indirizzo);
    const lista = [...new Map(esito.situazioni.concat(esito.candidati).map(x => [x.id, x])).values()];
    if (!lista.length && !a.sstRifiutata) return null;
    const perId = {};
    lista.forEach(function (x) { perId[x.id] = x; });
    return h('section', { class: 'avviso proposta-sst' },
      a.sstRifiutata
        ? h('p', { text: 'Va bene: scegli tu qui sotto che cosa sai fare.' })
        : gruppoScelte({ legenda: 'È questo che hai fatto?', suggerimento: 'Spunta solo quello che hai fatto davvero.', nome: 'f-sst', multipla: true, max: 3,
          opzioni: lista.map(function (x) { return { id: x.id, testo: x.studente }; }), valore: scelte,
          aggiorna: function (id, attiva) {
            a.sst = scelte.filter(function (x) { return x !== id; });
            if (attiva && a.sst.length < 3) a.sst.push(id);
            const comp = perId[id] && perId[id].competenza;
            if (comp && C.trova(comp)) {
              if (attiva && a.competenze.indexOf(comp) === -1 && a.competenze.length < A.MAX_COMPETENZE) a.competenze.push(comp);
              // Togliendo l'ultima situazione di quella competenza, si toglie anche la spunta messa insieme.
              if (!attiva && !a.sst.some(function (x) { return perId[x] && perId[x].competenza === comp; })) a.competenze = a.competenze.filter(function (x) { return x !== comp; });
            }
            a.sstRifiutata = false; modificato(); ridisegna('f-sst-' + id);
          } }),
      h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () {
        if (!a.sstRifiutata) a.sst = [];
        a.sstRifiutata = !a.sstRifiutata; modificato(); ridisegna();
      } }, a.sstRifiutata ? 'Rivedi le proposte' : 'Non è niente di questo'));
  }

  function passoCompetenze(a) {
    const p = stato.profilo;
    // L'anno del profilo, se manca, è quello dell'attività: non si chiede di nuovo.
    if (!p.anno && a.anno) p.anno = a.anno;
    const profiloCompleto = p.indirizzo && p.anno;
    const intro = [
      h('p', { text: 'Scegline da una a tre. Puoi anche saltare questo passo.' })
    ];
    const profilo = h('div', { class: 'profilo-breve' },
      profiloCompleto ? h('p', { class: 'meta' }, 'Competenze di: ', h('strong', { text: C.figuraPer(p.indirizzo, p.anno) }), ' · ',
        h('button', { type: 'button', class: 'pulsante pulsante--testo', onclick: function () { p.anno = ''; p.indirizzo = ''; modificato(); ridisegna(); } }, 'Cambia')) : [
        p.indirizzo ? null : gruppoScelte({ legenda: 'Quale indirizzo frequenti?', suggerimento: 'Te lo chiedo una volta sola.', nome: 'f-indirizzo', opzioni: A.INDIRIZZI, valore: p.indirizzo, riga: true,
          aggiorna: function (id) { p.indirizzo = id; modificato(); ridisegna('f-indirizzo-' + id); } }),
        p.anno ? null : gruppoScelte({ legenda: 'Che anno frequenti?', nome: 'f-anno', opzioni: A.ANNI, valore: p.anno, riga: true,
          aggiorna: function (id) { p.anno = id; modificato(); ridisegna('f-anno-' + id); } })
      ]);
    const gruppi = profiloCompleto ? C.gruppiPer(p.indirizzo, p.anno) : [];
    // I gruppi «Se lavori su…», le competenze di base e quelle su come lavori e impari restano chiusi,
    // come nel bilancio: si aprono da soli se contengono una voce già scelta.
    const scelte = gruppi.map(function (g) {
      const elenco = scelteGruppo(g);
      if (!g.chiuso) return elenco;
      const toccato = g.competenze.some(function (c) { return a.competenze.indexOf(c.id) !== -1; });
      return h('details', { class: 'dettagli', open: toccato ? 'open' : null }, h('summary', { text: g.titolo }), h('div', { class: 'dettagli__corpo' }, elenco));
    });
    function scelteGruppo(g) {
      return gruppoScelte({ legenda: g.titolo, nome: 'f-comp-' + g.id, multipla: true, max: A.MAX_COMPETENZE,
        opzioni: g.competenze.map(function (c) { return { id: c.id, testo: c.semplice }; }), valore: a.competenze,
        aggiorna: function (id, attiva) {
          a.competenze = a.competenze.filter(function (x) { return x !== id; });
          if (attiva && a.competenze.length < A.MAX_COMPETENZE) a.competenze.push(id);
          modificato(); ridisegna('f-comp-' + g.id + '-' + id);
        } });
    }
    // Competenze scelte che non sono più tra quelle mostrate (anno o indirizzo cambiati): restano visibili e si possono togliere.
    const mostrate = {};
    gruppi.forEach(function (g) { g.competenze.forEach(function (c) { mostrate[c.id] = true; }); });
    const altre = a.competenze.filter(function (id) { return !mostrate[id]; }).map(C.trova).filter(Boolean);
    const risposta = [
      profilo,
      propostaSST(a, p),
      profiloCompleto && a.competenze.length ? h('p', { class: 'meta', role: 'status', text: 'Scelte: ' + a.competenze.length + ' di ' + A.MAX_COMPETENZE }) : null,
      altre.length ? gruppoScelte({ legenda: 'Già scelte prima', nome: 'f-comp-altre', multipla: true, opzioni: altre.map(function (c) { return { id: c.id, testo: c.semplice }; }), valore: a.competenze,
        aggiorna: function (id) { a.competenze = a.competenze.filter(function (x) { return x !== id; }); modificato(); ridisegna(); } }) : null,
      scelte,
      h('details', { class: 'dettagli', open: pieno(a.difficolta) || pieno(a.aiuto) ? 'open' : null },
        h('summary', { text: 'Vuoi aggiungere altro? (facoltativo)' }),
        h('div', { class: 'dettagli__corpo' },
          campo({ id: 'f-difficolta', etichetta: 'Che cosa è stato difficile?', area: true, valore: a.difficolta, aggiorna: function (v) { a.difficolta = v; } }),
          campo({ id: 'f-aiuto', etichetta: 'Chi o che cosa ti ha aiutato?', area: true, valore: a.aiuto, aggiorna: function (v) { a.aiuto = v; } })))
    ];
    return [testa('04 / 04', 'Che cosa sai fare'), corpo(intro, risposta)];
  }

  function navigazionePassi() {
    const k = vista.k;
    return h('nav', { class: 'navigazione', 'aria-label': 'Navigazione tra i passi' },
      h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: function () { k === 0 ? vai(null) : vai({ modo: 'passo', id: vista.id, k: k - 1 }); } }, 'Indietro'),
      k < PASSI.length - 1
        ? h('button', { type: 'button', class: 'pulsante navigazione__avanti', onclick: function () { vai({ modo: 'passo', id: vista.id, k: k + 1 }); } }, 'Avanti')
        : h('button', { type: 'button', class: 'pulsante navigazione__avanti navigazione__avanti--fine', onclick: function () {
          const id = vista.id;
          clearTimeout(timerSalva); scriviArchivio();
          appenaSalvata = true;
          vai({ modo: 'vedi', id: id });
          appenaSalvata = false;
          $('salvato').textContent = 'Attività salvata';
        } }, 'Salva l\'attività'));
  }

  // ---------- Scheda di un'attività ----------
  function schedaAttivita(a) {
    const comp = a.competenze.map(C.trova).filter(Boolean);
    const senzaFoto = !a.foto.length && !a.file.length;
    const manca = A.mancanti(a).filter(function (x) { return x !== 'una foto o un file'; });
    const breve = A.titolo(a);
    const titolo = breve.charAt(0).toUpperCase() + breve.slice(1);
    // Le situazioni di lavoro confermate dallo studente nel passo 4.
    const S = window.BC_SST;
    const ind = stato.profilo.indirizzo;
    const lavori = S && ind ? S.scelte(a, ind).map(function (id) { const x = S.elenco(ind).find(function (y) { return y.id === id; }); return x ? x.studente : ''; }).filter(Boolean) : [];
    return h('div', { class: 'schermata' + (entrata ? ' schermata--entra' : '') },
      h('button', { type: 'button', class: 'pulsante pulsante--testo ed__torna-sempre', onclick: function () { vai(null); } }, '← Tutte le attività'),
      appenaSalvata ? h('p', { class: 'avviso avviso--ok', role: 'status', text: 'Attività salvata.' }) : null,
      h('div', { class: 'schermata__testa' },
        h('span', { class: 'meta' }, h('span', { class: 'segno', 'aria-hidden': 'true' }),
          [a.data ? A.formatoData(a.data) : '', A.luogo(a.luogo) ? A.luogo(a.luogo).breve : '', a.dove.trim(), A.etichettaAnno(a.anno)].filter(Boolean).join(' · ') || 'Attività'),
        h('h2', { id: 'titolo-schermata', text: titolo })),
      h('div', { class: 'scheda-attivita' },
        a.foto.length ? h('ul', { class: 'foto-grandi' + (a.foto.length === 1 ? ' foto-grandi--una' : '') }, a.foto.map(function (id, i) {
          return h('li', null, immagine(id, 'Foto ' + (i + 1) + ' dell\'attività', true));
        })) : null,
        senzaFoto ? h('div', { class: 'avviso' },
          h('p', { text: 'Manca ancora una foto o un file.' }),
          h('button', { type: 'button', class: 'pulsante pulsante--secondario pulsante--piccolo', onclick: function () { vai({ modo: 'passo', id: a.id, k: 0 }); } }, 'Aggiungi una foto')) : null,
        h('div', { class: 'scheda-attivita__testo' },
          a.file.length ? h('section', null, h('h3', { class: 'meta occhiello', text: a.file.length === 1 ? 'File' : 'File (' + a.file.length + ')' }), elencoFile(a, false)) : null,
          pieno(a.fatto) ? (a.fatto.trim() !== breve ? h('blockquote', { class: 'citazione', text: a.fatto }) : null) : null,
          lavori.length ? h('section', null, h('h3', { class: 'meta occhiello', text: 'Il lavoro' }),
            h('ul', { class: 'competenze' }, lavori.map(function (t) { return h('li', { text: t }); }))) : null,
          comp.length ? h('section', null, h('h3', { class: 'meta occhiello', text: 'Che cosa so fare' }),
            h('ul', { class: 'competenze' }, comp.map(function (c) { return h('li', { text: c.semplice }); }))) : null,
          pieno(a.difficolta) ? h('section', null, h('h3', { class: 'meta occhiello', text: 'Che cosa è stato difficile' }), h('p', { class: 'testo-libero', text: a.difficolta })) : null,
          pieno(a.aiuto) ? h('section', null, h('h3', { class: 'meta occhiello', text: 'Chi o che cosa mi ha aiutato' }), h('p', { class: 'testo-libero', text: a.aiuto })) : null,
          manca.length ? h('p', { class: 'nota', text: 'Manca ' + manca.join(', ') + '.' }) : null,
          h('div', { class: 'home__azioni' },
            h('button', { type: 'button', class: 'pulsante', id: 'modifica', onclick: function () { vai({ modo: 'passo', id: a.id, k: 1 }); } }, 'Modifica'),
            h('button', { type: 'button', class: 'pulsante pulsante--secondario', onclick: function () { eliminaAttivita(a); } }, 'Elimina')))));
  }

  function eliminaAttivita(a) {
    chiedi('Eliminare questa attività con le sue foto? Non si può annullare.', 'Elimina', function () {
      stato.attivita = stato.attivita.filter(function (x) { return x.id !== a.id; });
      a.foto.forEach(function (id) { F.elimina(id).catch(function () {}); F.togliDalServer(id); dimentica(id); });
      a.file.forEach(function (f) { FILE.elimina(f.id).catch(function () {}); FILE.togliDalServer(f.id); });
      clearTimeout(timerSalva); scriviArchivio();
      vista = null; vai(null);
    });
  }

  // ---------- Dal diario ----------
  function schermataDiario() {
    const proposte = proposteDiario();
    return h('div', { class: 'schermata' + (entrata ? ' schermata--entra' : '') },
      h('button', { type: 'button', class: 'pulsante pulsante--testo ed__torna-sempre', onclick: function () { vai(null); } }, '← Tutte le attività'),
      testa('Dal tuo diario di bordo', 'Prendi una settimana dal diario'),
      corpo([
        h('p', { text: 'Ogni settimana del diario può diventare un\'attività. Poi aggiungi le foto.' })
      ], proposte.length ? h('ul', { class: 'schede' }, proposte.map(function (p) {
        return h('li', { class: 'scheda' },
          h('div', { class: 'scheda__testa' },
            h('span', { class: 'meta', text: [p.data ? A.formatoData(p.data) : '', p.azienda].filter(Boolean).join(' · ') }),
            p.gia ? h('span', { class: 'meta', text: 'Già tra le tue attività' }) : null),
          h('p', { class: 'testo-libero', text: p.fatto.length > 280 ? p.fatto.slice(0, 278) + '…' : p.fatto }),
          h('div', { class: 'scheda__azioni' },
            h('button', { type: 'button', class: 'pulsante pulsante--piccolo' + (p.gia ? ' pulsante--secondario' : ''), onclick: function () { nuovaAttivita(p); } },
              p.gia ? 'Aggiungi di nuovo' : 'Aggiungi alle attività')));
      })) : h('p', { class: 'vuoto', text: 'Nel diario non ci sono settimane da usare.' })));
  }

  // ---------- Disegno ----------
  function disegna() {
    principale.textContent = '';
    if (vista && vista.id && !corrente()) vista = null;
    if (!vista) aggiungi(principale, disegnaHome());
    else if (vista.modo === 'vedi') aggiungi(principale, h('div', { class: 'lavoro lavoro--singolo' }, schedaAttivita(corrente())));
    else if (vista.modo === 'diario') aggiungi(principale, h('div', { class: 'lavoro lavoro--singolo' }, schermataDiario()));
    else {
      const a = corrente();
      const k = vista.k;
      const contenuto = k === 0 ? passoFoto(a) : k === 1 ? passoFatto(a) : k === 2 ? passoDove(a) : passoCompetenze(a);
      aggiungi(principale, h('div', { class: 'lavoro' },
        h('nav', { class: 'rail', 'aria-label': 'Passi dell\'attività' }, h('ol', { id: 'rail-elenco' })),
        h('div', null, h('section', { class: 'schermata' + (entrata ? ' schermata--entra' : ''), 'aria-labelledby': 'titolo-schermata' }, contenuto), navigazionePassi())));
    }
    aggiornaTestata(); aggiornaIndice();
    principale.querySelectorAll('textarea').forEach(adattaAltezza);
    // La scheda dell'anno scelto resta in vista quando le schede scorrono di lato (telefono).
    const sel = principale.querySelector('.anno-scheda[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // ---------- Copia, PDF, cancellazione ----------
  function scaricaFile(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: nome });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function dataFile() { return new Date().toISOString().slice(0, 10); }

  function scaricaCopia() {
    clearTimeout(timerSalva); scriviArchivio();
    $('salvato').textContent = 'Preparo la copia…';
    const ids = Object.keys(A.fotoUsate(stato));
    F.esporta(ids).catch(function () { return {}; }).then(function (foto) {
      const copia = Object.assign({}, stato, { foto: foto });
      scaricaFile(new Blob([JSON.stringify(copia)], { type: 'application/json' }), 'le-mie-attivita-' + dataFile() + '.json');
      $('salvato').textContent = 'Copia scaricata';
    });
  }
  function caricaCopia(file) {
    const lettore = new FileReader();
    lettore.onload = function () {
      let dati;
      try { dati = JSON.parse(lettore.result); } catch (e) { avvisa('Il file non è una copia valida delle tue attività.'); return; }
      if (!dati || dati.versione !== A.VERSIONE || !Array.isArray(dati.attivita)) { avvisa('Il file non è una copia valida delle tue attività.'); return; }
      const applica = function () {
        $('salvato').textContent = 'Carico la copia…';
        F.importa(dati.foto || {}, A.ID_FOTO).catch(function () { return 0; }).then(function () {
          stato = A.normalizza(dati);
          scriviArchivio();
          F.pulisci(A.fotoUsate(stato)).catch(function () {});
          FILE.pulisci(A.fileUsati(stato)).catch(function () {});
          if ($('dialogo-salva').open) $('dialogo-salva').close();
          vista = null; vai(null);
        });
      };
      if (stato.attivita.length) chiedi('Sostituire le tue attività con quelle del file? Quelle di adesso si cancellano.', 'Sostituisci', applica);
      else applica();
    };
    lettore.readAsText(file);
  }

  function leggiFont(nomi) {
    return Promise.all(nomi.map(function (n) {
      return fetch('../fonts/ttf/' + n + '.ttf').then(function (r) {
        if (!r.ok) throw new Error('font');
        return r.arrayBuffer();
      }).then(function (b) { return new Uint8Array(b); });
    }));
  }
  function scaricaPdf() {
    clearTimeout(timerSalva); scriviArchivio();
    $('salvato').textContent = 'Preparo il PDF…';
    const ids = Object.keys(A.fotoUsate(stato));
    const foto = {};
    Promise.all([
      leggiFont(['firasans-regular', 'firasans-semibold']),
      Promise.all(ids.map(function (id) {
        return F.jpegGrande(id).then(function (b) { if (b) foto[id] = b; }).catch(function () {});
      }))
    ]).then(function (r) {
      const bilancio = leggiAltro(CHIAVE_BILANCIO);
      const nome = bilancio && bilancio.profilo && typeof bilancio.profilo.nome === 'string' ? bilancio.profilo.nome.trim().slice(0, 80) : '';
      return window.BC_PDF.creaPdf(A.modelloPdf(stato, foto, { nome: nome }), { f: r[0][0], fs: r[0][1] });
    }).then(function (byte) {
      scaricaFile(new Blob([byte], { type: 'application/pdf' }), 'le-mie-attivita-' + dataFile() + '.pdf');
      $('salvato').textContent = 'PDF scaricato';
    }).catch(function () {
      $('salvato').textContent = '';
      avvisa('Il PDF non è riuscito. Riprova.');
    });
  }

  function cancellaTutto() {
    chiedi('Cancellare tutte le attività e le foto? Se non hai una copia, le perdi.', 'Cancella tutto', function () {
      clearTimeout(timerSalva); timerSalva = null;
      try { M.removeItem(A.CHIAVE); } catch (e) { /* niente da fare */ }
      Object.keys(A.fotoUsate(stato)).forEach(function (id) { F.togliDalServer(id); });
      Object.keys(A.fileUsati(stato)).forEach(function (id) { FILE.togliDalServer(id); });
      FILE.svuota().catch(function () {});
      F.svuota().catch(function () {});
      Object.keys(urlFoto).forEach(dimentica);
      stato = A.statoVuoto(); $('salvato').textContent = 'Attività cancellate';
      $('dialogo-salva').close(); vista = null; vai(null);
    });
  }

  // ---------- Avvio ----------
  caricaArchivio();
  disegna();
  if (!archivioDisponibile) $('salvato').textContent = 'Salvataggio non disponibile: scarica una copia';
  else if (stato.aggiornato) $('salvato').textContent = 'Salvato';
  // Le foto che nessuna attività usa più (per esempio dopo un'uscita a metà) si tolgono all'avvio.
  F.pulisci(A.fotoUsate(stato)).catch(function () { fotoDisponibili = false; if (vista) ridisegna(); });
  // Da entrati le foto vanno anche sul server (e si prendono da lì se non sono su questo dispositivo).
  F.avviaSincronizzazione(function () { return Object.keys(A.fotoUsate(stato)); });
  FILE.pulisci(A.fileUsati(stato)).catch(function () {});
  FILE.avviaSincronizzazione(function () { return Object.keys(A.fileUsati(stato)); });
  $('vai-home').addEventListener('click', function () { vai(null); });
  $('apri-salva').addEventListener('click', function () { $('dialogo-salva').showModal(); });
  $('chiudi-salva').addEventListener('click', function () { $('dialogo-salva').close(); });
  $('apri-indice').addEventListener('click', function () { $('dialogo-indice').showModal(); });
  $('chiudi-indice').addEventListener('click', function () { $('dialogo-indice').close(); });
  $('scarica').addEventListener('click', scaricaCopia);
  $('scarica-pdf').addEventListener('click', function () { $('dialogo-salva').close(); scaricaPdf(); });
  $('carica').addEventListener('click', function () { $('file-copia').click(); });
  $('file-copia').addEventListener('change', function (e) { if (e.target.files[0]) caricaCopia(e.target.files[0]); e.target.value = ''; });
  $('cancella').addEventListener('click', cancellaTutto);

  // Dal server può arrivare una versione più nuova (altro dispositivo): si ricarica.
  ARCH.quandoCambia(function (tipo) {
    if (tipo === 'portfolio') { stato = A.statoVuoto(); caricaArchivio(); }
    ridisegna();
  });
  ARCH.mostraUtente();
  ARCH.avvio();
})();
