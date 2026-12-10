/* Orientamento — logica pura: stato, normalizzazione, la mappa della filiera, le strade possibili, avanzamento.
   Nessun accesso al DOM: usato dal browser (window.BC_ORIENTAMENTO) e dai test Node (e dal server, per lo stato del pannello).
   Due parti: «Racconto il CFP» (per chi deve scegliere dopo la terza media) e «Che cosa posso fare dopo» (per te: la mappa dei percorsi).
   I fatti sulla filiera hanno la fonte in docs/FILIERA.md.
   Il documento resta indipendente: legge attività e bilancio solo su richiesta, e non li modifica mai. */
(function (radice) {
  'use strict';

  const CHIAVE = 'orientamento-v1';
  const VERSIONE = 1;
  const MAX_ATTIVITA = 3;
  const MAX_STRADE = 2;
  const MAX_PASSI = 3;
  const MAX_BREVE = 200;
  const MAX_LUNGO = 2000;
  const MAX_TESTO = 4000;

  // Racconto il CFP: le quattro domande dell'open day (gli id sono quelli che il bilancio aveva, per portare con sé le vecchie risposte)
  // e le domande che di solito fanno i ragazzi di terza media. Tutto facoltativo, tutto con le parole dello studente.
  const RACCONTO = [
    { id: 'presentati', etichetta: 'Chi sei e che cosa studi, in due righe.', esempio: '«Mi chiamo Sara e frequento Informatica.»' },
    { id: 'racconto', etichetta: 'Un\'esperienza da raccontare a chi è in terza media.', esempio: '«In un progetto di laboratorio abbiamo rimesso in funzione i computer di un\'associazione del quartiere…»' },
    { id: 'difficile', etichetta: 'Una cosa che è stata difficile e come l\'hai affrontata.', esempio: '«All\'inizio non capivo gli schemi. Mi è servito rifarli a mano, più volte.»' },
    { id: 'consiglio', etichetta: 'Un consiglio onesto per chi deve scegliere.', esempio: '«Venite a vedere i laboratori e chiedete agli studenti, non solo ai docenti.»' }
  ];
  const MEDIE = [
    { id: 'giornata', domanda: 'Com\'è una giornata al CFP?', esempio: '«Al mattino teoria, poi il laboratorio. Si finisce nel pomeriggio.»' },
    { id: 'pratica', domanda: 'Si fa solo pratica o anche studio?', esempio: '«Si fa tanta pratica, ma serve anche studiare: gli schemi si imparano prima sul quaderno.»' },
    { id: 'iscriversi', domanda: 'Devo essere bravo a scuola per iscrivermi?', esempio: '«No. Conta più la voglia di imparare un mestiere.»' },
    { id: 'prof', domanda: 'Come sono i professori?', esempio: '«Ti seguono da vicino, e in laboratorio lavorano con te.»' },
    { id: 'dopo', domanda: 'Che cosa si può fare dopo il CFP?', esempio: '«Si può lavorare, oppure fare il quarto anno.»' },
    { id: 'rifaresti', domanda: 'Rifaresti la stessa scelta?', esempio: '«Sì, perché …»' }
  ];

  const INDIRIZZI = [{ id: 'elettrico', testo: 'Elettrico' }, { id: 'informatica', testo: 'Informatica' }, { id: 'estetica', testo: 'Estetica' }];
  const ANNI = [{ id: 'anno1', testo: 'I anno' }, { id: 'anno2', testo: 'II anno' }, { id: 'anno3', testo: 'III anno' }, { id: 'anno4', testo: 'IV anno' }];

  // I percorsi di quattro anni della nuova filiera (riforma 4+2, legge 121/2024; in Lombardia DGR 2954/2024, Allegato B) al CFP:
  // nel 2026/27 solo Informatica, I e II anno. Anche in questi percorsi la qualifica al terzo anno è garantita (DGR 2954/2024, All. B, punto 3).
  // Da aggiornare a ogni settembre (vedi docs/FILIERA.md, «Da verificare»): chi non ci sta dentro segue il percorso 3+1.
  const PERCORSO_QUADRIENNALE = { informatica: ['anno1', 'anno2'] };

  // Le strade che lo studente può segnare sulla mappa («Mi interessa»). Frasi corte: le leggono anche ragazzi che fanno fatica a leggere.
  // Gli id restano quelli già salvati; «scuola» non è più sulla mappa (è nelle note) ma resta valida per i documenti già scritti.
  const STRADE = [
    { id: 'lavoro', titolo: 'Lavorare con la qualifica', testo: 'Finito il 3° anno, cerco lavoro con la qualifica.' },
    // D.Lgs. 81/2015, art. 43: apprendistato per la qualifica e il diploma professionale. È un contratto di lavoro.
    { id: 'apprendistato', titolo: 'Apprendistato', testo: 'È un contratto di lavoro: un\'azienda mi assume e mi paga. Vado a scuola un giorno alla settimana e prendo lo stesso titolo.' },
    { id: 'quarto', titolo: 'Quarto anno', testo: 'Faccio un anno in più e prendo il diploma professionale.' },
    // Il riconoscimento dei crediti e l'anno di inserimento li decide la scuola che accoglie (Decreto 12550/2013, Indicazioni regionali, §4.6).
    { id: 'scuola', titolo: 'Scuola professionale', testo: 'Passo a una scuola professionale. Quella scuola valuta quello che ho già fatto e decide in che anno inserirmi.' },
    { id: 'lavoro4', titolo: 'Lavorare con il diploma', testo: 'Finito il 4° anno, cerco lavoro con il diploma professionale.' },
    { id: 'ifts', titolo: 'Corso IFTS', testo: 'Dopo il diploma faccio un corso tecnico di un anno. Serve anche per entrare in un ITS Academy.' },
    // Con il diploma professionale si entra all'ITS insieme al certificato IFTS (legge 99/2022, art. 1 c. 2); l'accesso diretto
    // della legge 121/2024 (art. 25-bis c. 4 D.L. 144/2022) in Lombardia oggi non è attivo (SETT 2025, par. III).
    { id: 'its', titolo: 'ITS Academy', testo: 'Dopo il diploma e un anno di IFTS, oppure dopo la maturità, vado in una scuola di alta formazione tecnica.' },
    { id: 'quinto', titolo: 'Quinto anno e maturità', testo: 'Faccio un anno in più in un\'altra scuola, poi l\'Esame di Stato. Con la maturità posso andare all\'università.' },
    { id: 'universita', titolo: 'Università', testo: 'Dopo la maturità mi iscrivo all\'università.' },
    { id: 'nonso', titolo: 'Non lo so ancora', testo: 'Va bene così. Intanto guardo le strade e ne parlo con i docenti.' }
  ];
  // I cataloghi dei corsi della Regione Lombardia. Si collega la pagina della Regione e non il PDF: il PDF cambia nome ogni anno,
  // la pagina resta e in fondo ha sempre l'ultimo catalogo (verificato il 3/12/2026: ITS 2026/27; IFTS: «2025-2026» nel testo, «2026_2027» nel nome del file).
  const CATALOGHI = {
    ifts: { testo: 'Catalogo IFTS della Regione', url: 'https://www.regione.lombardia.it/istruzione-formazione-e-lavoro/formazione-professionale/percorsi-iefp-its-e-ifts/percorsi-di-istruzione-e-formazione-tecnica-superiore-%28ifts%29' },
    its: { testo: 'Catalogo ITS della Regione', url: 'https://www.regione.lombardia.it/istruzione-formazione-e-lavoro/formazione-professionale/percorsi-iefp-its-e-ifts/ser-26082024-its-ifl' }
  };
  // Alla fine di ogni percorso (e sulla corsia dell'apprendistato) la mappa ricorda a chi chiedere.
  const DOCENTI = 'Hai dubbi? Parlane con i docenti.';

  function testo(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
  function pieno(v) { return typeof v === 'string' && v.trim() !== ''; }
  function inElenco(v, elenco) { return elenco.some(function (x) { return x.id === v; }) ? v : ''; }
  function dataValida(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : ''; }
  function nuovoId(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function statoVuoto() {
    return { versione: VERSIONE, aggiornato: '', profilo: { indirizzo: '', anno: '' },
      uscita: { piace: '', attivita: [], imparare: '', strade: [], passi: [] },
      entrata: entrataVuota() };
  }
  function entrataVuota() {
    const e = { importato: false, testo: '', medie: {} };
    RACCONTO.forEach(function (r) { e[r.id] = ''; });
    MEDIE.forEach(function (m) { e.medie[m.id] = ''; });
    return e;
  }
  function passoVuoto() { return { id: nuovoId('p'), cosa: '', con: '', entro: '' }; }

  // Ricostruisce uno stato valido da dati salvati o caricati: scarta chiavi sconosciute e tipi errati.
  function normalizza(grezzo) {
    const s = statoVuoto();
    if (!grezzo || typeof grezzo !== 'object') return s;
    s.aggiornato = testo(grezzo.aggiornato, 40);
    const p = grezzo.profilo && typeof grezzo.profilo === 'object' ? grezzo.profilo : {};
    s.profilo.indirizzo = inElenco(p.indirizzo, INDIRIZZI);
    s.profilo.anno = inElenco(p.anno, ANNI);
    const u = grezzo.uscita && typeof grezzo.uscita === 'object' ? grezzo.uscita : {};
    s.uscita.piace = testo(u.piace, MAX_LUNGO);
    s.uscita.imparare = testo(u.imparare, MAX_LUNGO);
    s.uscita.attivita = (Array.isArray(u.attivita) ? u.attivita : [])
      .filter(function (x, i, arr) { return typeof x === 'string' && /^a[a-z0-9]{4,39}$/.test(x) && arr.indexOf(x) === i; }).slice(0, MAX_ATTIVITA);
    const viste = {};
    (Array.isArray(u.strade) ? u.strade : []).forEach(function (x) {
      if (!x || typeof x !== 'object' || !STRADE.some(function (st) { return st.id === x.id; }) || viste[x.id]) return;
      viste[x.id] = true;
      if (s.uscita.strade.length < MAX_STRADE) s.uscita.strade.push({ id: x.id, perche: testo(x.perche, MAX_LUNGO) });
    });
    const idP = {};
    (Array.isArray(u.passi) ? u.passi : []).slice(0, MAX_PASSI).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      let id = testo(x.id, 40);
      if (!id || idP[id]) id = nuovoId('p');
      idP[id] = true;
      s.uscita.passi.push({ id: id, cosa: testo(x.cosa, MAX_BREVE), con: testo(x.con, MAX_BREVE), entro: dataValida(x.entro) });
    });
    const en = grezzo.entrata && typeof grezzo.entrata === 'object' ? grezzo.entrata : {};
    s.entrata.importato = en.importato === true;
    s.entrata.testo = testo(en.testo, MAX_TESTO);
    RACCONTO.forEach(function (r) { s.entrata[r.id] = testo(en[r.id], MAX_LUNGO); });
    const me = en.medie && typeof en.medie === 'object' && !Array.isArray(en.medie) ? en.medie : {};
    MEDIE.forEach(function (m) { s.entrata.medie[m.id] = testo(me[m.id], MAX_LUNGO); });
    return s;
  }

  // Le risposte che lo studente aveva scritto nella sezione «Orientamento» del bilancio (ora tolta di lì): si portano qui una volta sola.
  // Ritorna true se ha copiato qualcosa. «legacy» è l'oggetto orientamento del bilancio come salvato.
  function importaDalBilancio(stato, legacy) {
    const e = stato.entrata;
    if (e.importato) return false;
    e.importato = true;
    if (!legacy || typeof legacy !== 'object') return false;
    const vuota = !pieno(e.testo) && RACCONTO.every(function (r) { return !pieno(e[r.id]); });
    if (!vuota) return false;
    let copiato = false;
    RACCONTO.forEach(function (r) { if (pieno(legacy[r.id])) { e[r.id] = testo(legacy[r.id], MAX_LUNGO); copiato = true; } });
    if (pieno(legacy.testo)) { e.testo = testo(legacy.testo, MAX_TESTO); copiato = true; }
    return copiato;
  }

  // La bozza del testo per l'open day: le risposte in ordine, senza riscriverle.
  function componiTesto(stato) {
    return RACCONTO.map(function (r) { return (stato.entrata[r.id] || '').trim(); }).filter(Boolean).join('\n\n');
  }
  // Le strade segnate in «Che cosa posso fare dopo», per rispondere a «che cosa si può fare dopo il CFP?».
  function fraseStrade(stato) {
    const t = stato.uscita.strade.filter(function (x) { return x.id !== 'nonso'; }).map(function (x) { return strada(x.id).titolo; });
    return t.length ? 'Dopo il CFP io penso di: ' + t.join(', ') + '.' : '';
  }

  // ---------- La mappa ----------
  function eQuadriennale(profilo) {
    const a = PERCORSO_QUADRIENNALE[profilo && profilo.indirizzo];
    return !!a && a.indexOf(profilo.anno) !== -1;
  }

  // La mappa è una linea della metropolitana: una lista di fermate; una fermata può aprirsi in «rami», ognuno con le sue fermate.
  // tipo: 'anno' (un anno di scuola), 'corsia' (l'apprendistato, parallelo agli anni), 'traguardo' (fine di un percorso: un titolo),
  // 'meta' (dove si arriva: lavoro, università), 'nota' (un avviso sulla linea).
  // «strada»: l'id della strada che lo studente può segnare lì. «qui»: la fermata in cui si trova. «domanda»: un esempio da chiedere ai docenti. «breve»: il nome nello schema.
  function fermata(id, tipo, titolo, testoF, o) {
    const n = { id: id, tipo: tipo, titolo: titolo, breve: BREVE[id] || titolo, testo: testoF, qui: false, strada: '', domanda: '', catalogo: null, rami: [] };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  // Il nome corto della fermata, per lo schema su schermo largo.
  const BREVE = { anni: '1° e 2° anno', apprendistato: 'Apprendistato', qualifica: 'Qualifica', diploma: 'Diploma professionale', lavoro4: 'Lavoro',
    'its-universita': 'E l\'università?', quinto: 'Quinto anno', 'its-maturita': 'ITS Academy' };
  function ramo(id, titolo, tappe) { return { id: id, titolo: titolo, tappe: tappe }; }

  function mappa(profilo) {
    const quad = eQuadriennale(profilo);
    const a = profilo && profilo.anno;
    // Legge 99/2022, art. 1 c. 2: all'ITS con la maturità, oppure con il diploma professionale insieme al certificato IFTS.
    const dopoMaturita = [
      ramo('r-universita', 'Università', [fermata('universita', 'meta', 'Università', 'Con la maturità puoi iscriverti all\'università.', { strada: 'universita' })]),
      ramo('r-its-maturita', 'ITS Academy', [fermata('its-maturita', 'meta', 'ITS Academy', 'Con la maturità entri all\'ITS senza fare l\'IFTS.', { strada: 'its', catalogo: CATALOGHI.its })])
    ];
    const dopoDiploma = [
      ramo('r-lavoro4', 'Lavoro', [fermata('lavoro4', 'meta', 'Lavoro', 'Cerchi lavoro con il diploma professionale.', { strada: 'lavoro4' })]),
      ramo('r-ifts', 'IFTS, poi ITS Academy', [
        fermata('ifts', 'traguardo', 'Corso IFTS', 'Un anno di corso tecnico. Ricevi un certificato di specializzazione tecnica.', { strada: 'ifts', domanda: 'Quali corsi IFTS ci sono per il mio settore?', catalogo: CATALOGHI.ifts }),
        fermata('its', 'traguardo', 'ITS Academy', 'Due o tre anni di alta formazione tecnica, con molte ore in azienda. Con il diploma professionale ci entri dopo l\'IFTS.', { strada: 'its', domanda: 'Quali ITS Academy ci sono per il mio settore?', catalogo: CATALOGHI.its }),
        // Da verificare (docs/FILIERA.md, punto 5): l'iscrizione all'università richiede il diploma di scuola secondaria superiore.
        fermata('its-universita', 'nota', 'E l\'università?', 'Per iscriverti all\'università serve la maturità. Se ce l\'hai, l\'università può riconoscerti dei crediti dell\'ITS. Chiedi ai docenti.')
      ]),
      // D.Lgs. 226/2005, art. 15 c. 6: corso annuale per l'Esame di Stato; in Lombardia autofinanziato (DGR 6315/2026, punto 3.16).
      ramo('r-quinto', 'Quinto anno e maturità', [
        fermata('quinto', 'anno', 'Quinto anno, in un\'altra scuola', 'Un anno per preparare l\'Esame di Stato. Non c\'è per tutti gli indirizzi e può costare.', { strada: 'quinto' }),
        fermata('maturita', 'traguardo', 'Maturità', 'Superi l\'Esame di Stato. Da qui puoi andare all\'università o in un ITS Academy.', { domanda: 'Il quinto anno c\'è per il mio indirizzo? Dove si fa e quanto costa?', rami: dopoMaturita })
      ])
    ];
    const diploma = fermata('diploma', 'traguardo', 'Fine del 4° anno: diploma professionale', 'Diventi tecnico. Per l\'ITS Academy serve anche un anno di IFTS, oppure la maturità.', { domanda: 'Quale strada fa per me dopo il diploma?', rami: dopoDiploma });
    // Nel quadriennale di filiera il quarto anno fa parte del percorso: non è una scelta da segnare.
    const anno4 = fermata('anno4', 'anno', '4° anno', quad ? 'Fa parte del tuo percorso di quattro anni.' : 'Un anno in più per diventare tecnico.', { strada: quad ? '' : 'quarto', qui: a === 'anno4' });
    // DGR 2954/2024, All. B, punto 3: anche nel quadriennale di filiera la qualifica al terzo anno è garantita.
    const qualifica = fermata('qualifica', 'traguardo', 'Fine del 3° anno: qualifica professionale',
      quad ? 'Anche nel percorso di quattro anni, alla fine del 3° anno ricevi la qualifica. Puoi fermarti o continuare.' : 'Hai un titolo per lavorare. Puoi fermarti o fare il 4° anno.',
      { domanda: quad ? 'Mi conviene fermarmi o finire i quattro anni?' : 'Mi conviene fermarmi o fare il quarto anno?', rami: [
        ramo('r-lavoro', 'Mi fermo e lavoro', [fermata('lavoro', 'meta', 'Lavoro', 'Cerchi lavoro con la qualifica.', { strada: 'lavoro' })]),
        ramo('r-quarto', quad ? 'Continuo' : 'Faccio il 4° anno', [anno4, diploma])
      ] });
    // D.Lgs. 81/2015, art. 43: apprendistato di primo livello, durante il percorso. Il CFP: dal 2° anno, un giorno alla settimana a scuola.
    const corsia = fermata('apprendistato', 'corsia', 'Dal 2° anno: apprendistato',
      'È un contratto di lavoro: un\'azienda ti assume e ti paga. Vai a scuola un giorno alla settimana e prendi lo stesso titolo degli altri.',
      { strada: 'apprendistato', domanda: 'Posso fare l\'apprendistato? Come si trova l\'azienda?' });
    const t = quad
      ? [fermata('anni', 'anno', '1° e 2° anno', 'Impari le basi del mestiere, in laboratorio e in azienda. Il tuo percorso dura quattro anni.', { qui: a === 'anno1' || a === 'anno2' }), corsia]
      : [fermata('anno1', 'anno', '1° anno', 'Impari le basi del mestiere, in classe e in laboratorio.', { qui: a === 'anno1' }), corsia,
        fermata('anno2', 'anno', '2° anno', 'Impari di più, in laboratorio e in azienda.', { qui: a === 'anno2' })];
    return t.concat([fermata('anno3', 'anno', '3° anno', 'Ti prepari alla qualifica.', { qui: a === 'anno3' }), qualifica]);
  }
  // Tutte le fermate della mappa, rami compresi, nell'ordine in cui si leggono.
  function fermate(nodi) {
    const out = [];
    (function giro(l) { l.forEach(function (n) { out.push(n); n.rami.forEach(function (r) { giro(r.tappe); }); }); })(nodi);
    return out;
  }

  // Le note da mostrare sotto la mappa. Solo fatti con fonte (docs/FILIERA.md); nessuna promessa.
  function note(profilo) {
    const n = [{ id: 'passaggi', testo: 'Puoi anche cambiare scuola. La scuola che ti accoglie guarda quello che hai già fatto e decide in che anno inserirti.' }];
    if (eQuadriennale(profilo)) {
      // Legge 121/2024 (art. 25-bis c. 4-5 D.L. 144/2022): accesso diretto a ITS ed Esame di Stato solo per percorsi «validati».
      // In Lombardia non rientra nella sperimentazione IeFP di filiera e resta la distinzione tra esame di diploma ed Esame di Stato (SETT 2025, par. III).
      n.unshift({ id: 'riforma', testo: 'Il tuo percorso è nella nuova filiera 4+2. La legge prevede un accesso più diretto a ITS ed Esame di Stato, ma in Lombardia oggi non vale ancora. Chiedi ai docenti.' });
      // Passaggi in ingresso nei quadriennali solo fino alla seconda annualità (DGR 2954/2024, All. B, punto 6).
      n.push({ id: 'passaggi4', testo: 'Nel percorso di quattro anni si può entrare da un\'altra scuola solo fino al 2° anno.' });
    }
    return n;
  }

  // Le strade che si possono segnare sulla mappa del percorso dello studente, nell'ordine della mappa, più «Non lo so ancora».
  function stradeDisponibili(profilo) {
    const ids = [];
    fermate(mappa(profilo)).forEach(function (n) { if (n.strada && ids.indexOf(n.strada) === -1) ids.push(n.strada); });
    ids.push('nonso');
    return ids.map(strada);
  }
  function strada(id) { return STRADE.find(function (x) { return x.id === id; }) || null; }

  // ---------- Avanzamento (stessa forma di bilancio e curriculum: serve anche al pannello dei docenti) ----------
  const PASSI_ENTRATA = [{ id: 'racconto', titolo: 'Che cosa racconteresti' }, { id: 'medie', titolo: 'Le domande dei ragazzi' }, { id: 'testo', titolo: 'Il testo per l\'open day' }];
  const PASSI_USCITA = [
    { id: 'strada', titolo: 'La mappa' }, { id: 'piace', titolo: 'Che cosa mi piace' }, { id: 'sofare', titolo: 'Che cosa so fare' },
    { id: 'dove', titolo: 'Dove vorrei andare' }, { id: 'prossimi', titolo: 'I prossimi passi' }, { id: 'foglio', titolo: 'Il mio foglio' }
  ];
  const PARTI = [
    { id: 'entrata', titolo: 'Racconto il CFP', per: 'Per chi deve scegliere dopo la terza media.', passi: PASSI_ENTRATA },
    { id: 'uscita', titolo: 'Che cosa posso fare dopo', per: 'Per te: la mappa dei percorsi, dal CFP al lavoro, all\'ITS o all\'università.', passi: PASSI_USCITA }
  ];
  const PASSI = PASSI_ENTRATA.concat(PASSI_USCITA);
  function statoPasso(stato, id) {
    const u = stato.uscita;
    const en = stato.entrata;
    if (id === 'racconto') {
      const n = RACCONTO.filter(function (r) { return pieno(en[r.id]); }).length;
      return n === RACCONTO.length ? 'completa' : (n ? 'in_corso' : 'vuota');
    }
    if (id === 'medie') {
      const n = MEDIE.filter(function (m) { return pieno(en.medie[m.id]); }).length;
      return n >= 3 ? 'completa' : (n ? 'in_corso' : 'vuota');
    }
    if (id === 'testo') return pieno(en.testo) ? 'completa' : 'vuota';
    if (id === 'strada') return stato.profilo.indirizzo && stato.profilo.anno ? 'completa' : (stato.profilo.indirizzo || stato.profilo.anno ? 'in_corso' : 'vuota');
    if (id === 'piace') return pieno(u.piace) && u.attivita.length ? 'completa' : (pieno(u.piace) || u.attivita.length ? 'in_corso' : 'vuota');
    if (id === 'sofare') return pieno(u.imparare) ? 'completa' : 'vuota';
    if (id === 'dove') return u.strade.length ? (u.strade.every(function (x) { return x.id === 'nonso' || pieno(x.perche); }) ? 'completa' : 'in_corso') : 'vuota';
    if (id === 'prossimi') {
      const scritti = u.passi.filter(function (x) { return pieno(x.cosa); });
      return scritti.length ? 'completa' : (u.passi.length ? 'in_corso' : 'vuota');
    }
    // Il foglio è un riepilogo: è completo quando gli altri passi lo sono (tranne «La strada», che non chiede niente di personale).
    const altri = ['piace', 'sofare', 'dove', 'prossimi'].map(function (x) { return statoPasso(stato, x); });
    if (altri.every(function (x) { return x === 'completa'; })) return 'completa';
    return altri.some(function (x) { return x !== 'vuota'; }) ? 'in_corso' : 'vuota';
  }
  function avanzamento(stato) {
    const s = normalizza(stato);
    const stati = PASSI.map(function (p) { return statoPasso(s, p.id); });
    return { stati: stati, complete: stati.filter(function (x) { return x === 'completa'; }).length, totale: stati.length };
  }

  // ---------- Promemoria dal bilancio (solo lettura) ----------
  // Dal bilancio dello studente: le cose che dice di saper fare (con un esempio) e quelle che deve ancora imparare.
  // «grezzo» è il bilancio come salvato; B è BC_LOGICA (js/bilancio.js). Senza bilancio le due liste sono vuote.
  function promemoria(grezzo, B) {
    if (!grezzo || typeof grezzo !== 'object' || !B) return { soFare: [], devoImparare: [] };
    const b = B.componiBilancio(B.normalizza(grezzo));
    return {
      soFare: b.soFare.map(function (x) { return x.situazione + (x.livello ? ' (' + x.livello + ')' : ''); }),
      devoImparare: b.devoImparare.map(function (x) { return x.testo || x.fonte; }).filter(Boolean)
    };
  }

  const ORIENTAMENTO = {
    CHIAVE: CHIAVE, VERSIONE: VERSIONE, MAX_ATTIVITA: MAX_ATTIVITA, MAX_STRADE: MAX_STRADE, MAX_PASSI: MAX_PASSI,
    INDIRIZZI: INDIRIZZI, ANNI: ANNI, STRADE: STRADE, PASSI: PASSI, PASSI_ENTRATA: PASSI_ENTRATA, PASSI_USCITA: PASSI_USCITA, PARTI: PARTI,
    RACCONTO: RACCONTO, MEDIE: MEDIE, MAX_TESTO: MAX_TESTO, importaDalBilancio: importaDalBilancio, componiTesto: componiTesto, fraseStrade: fraseStrade, PERCORSO_QUADRIENNALE: PERCORSO_QUADRIENNALE,
    statoVuoto: statoVuoto, passoVuoto: passoVuoto, normalizza: normalizza, pieno: pieno,
    eQuadriennale: eQuadriennale, mappa: mappa, fermate: fermate, DOCENTI: DOCENTI, CATALOGHI: CATALOGHI, note: note, stradeDisponibili: stradeDisponibili, strada: strada,
    statoPasso: statoPasso, avanzamento: avanzamento, promemoria: promemoria
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ORIENTAMENTO;
  else radice.BC_ORIENTAMENTO = ORIENTAMENTO;
})(typeof window !== 'undefined' ? window : globalThis);
