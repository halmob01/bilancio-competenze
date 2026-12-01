/* Bilancio di competenze — logica pura (stato, completamento, dossier).
   Nessun accesso al DOM: usato dal browser (window.BC_LOGICA) e dai test Node. */
(function (radice) {
  'use strict';

  const DATI = (typeof module !== 'undefined' && module.exports)
    ? require('./dati.js')
    : radice.BC_DATI;

  // Le competenze regionali del catalogo (js/competenze.js): si leggono solo quando servono, così le pagine che non le caricano restano com'erano.
  function catalogo() {
    return (typeof module !== 'undefined' && module.exports) ? require('./competenze.js') : (radice.BC_COMPETENZE || null);
  }

  const VERSIONE = 1;
  const MAX_BREVE = 200;
  const MAX_LUNGO = 4000;
  const MAX_ESPERIENZE = 30;

  const CAMPI_ESPERIENZA = ['titolo', 'quando', 'contesto', 'azione', 'prova', 'difficolta', 'aiuto', 'autonomia'];

  function statoVuoto() {
    const sofare = {};
    DATI.SITUAZIONI.forEach(function (s) {
      sofare[s.id] = { livello: '', esempio: '', esperienze: [], come: '' };
    });
    const sguardo = {};
    DATI.SGUARDO.forEach(function (g) { sguardo[g.id] = ''; });
    const orientamento = { testo: '' };
    DATI.ORIENTAMENTO.forEach(function (o) { orientamento[o.id] = ''; });
    return {
      versione: VERSIONE,
      codice: nuovoCodice(),
      aggiornato: '',
      inviato: '',
      profilo: { nome: '', classe: '', indirizzo: '', anno: '', articolazioni: { qualifica: '', diploma: '' } },
      anni: { anno1: '', anno2: '', anno3: '', anno4: '', tirocinio: '' },
      esperienze: [],
      sofare: sofare,
      regionali: {},
      sguardo: sguardo,
      orientamento: orientamento
    };
  }

  function testo(v, max) {
    return typeof v === 'string' ? v.slice(0, max) : '';
  }

  function inElenco(v, elenco) {
    return elenco.some(function (x) { return x.id === v; }) ? v : '';
  }

  // Codice anonimo del compilatore: permette al foglio del docente di
  // aggiornare la stessa riga quando lo studente invia di nuovo.
  function nuovoCodice() {
    let c = '';
    while (c.length < 20) c += Math.random().toString(36).slice(2);
    return c.slice(0, 20);
  }

  function nuovoId() {
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function esperienzaVuota() {
    const e = { id: nuovoId(), situazioni: [] };
    CAMPI_ESPERIENZA.forEach(function (c) { e[c] = ''; });
    return e;
  }

  // Ricostruisce uno stato valido da dati salvati o importati: scarta chiavi
  // sconosciute, tipi errati e riferimenti a esperienze inesistenti.
  function normalizza(grezzo) {
    const s = statoVuoto();
    if (!grezzo || typeof grezzo !== 'object') return s;

    if (/^[a-z0-9]{12,40}$/.test(grezzo.codice)) s.codice = grezzo.codice;
    s.aggiornato = testo(grezzo.aggiornato, 40);
    s.inviato = testo(grezzo.inviato, 40);

    const p = grezzo.profilo || {};
    s.profilo.nome = testo(p.nome, 80);
    s.profilo.classe = testo(p.classe, 40);
    s.profilo.indirizzo = inElenco(p.indirizzo, DATI.INDIRIZZI);
    s.profilo.anno = inElenco(p.anno, DATI.ANNI);
    // L'indirizzo del Repertorio (articolazione della figura) che segue la classe: solo id presenti nel catalogo per quell'indirizzo e anno.
    const C0 = catalogo();
    const ar = p.articolazioni && typeof p.articolazioni === 'object' ? p.articolazioni : {};
    if (C0 && C0.articolazioniPer) {
      const possibili = C0.articolazioniPer(s.profilo.indirizzo, s.profilo.anno);
      ['qualifica', 'diploma'].forEach(function (liv) {
        s.profilo.articolazioni[liv] = possibili[liv].some(function (x) { return x.id === ar[liv]; }) ? ar[liv] : '';
      });
    }

    const a = grezzo.anni || {};
    Object.keys(s.anni).forEach(function (k) { s.anni[k] = testo(a[k], MAX_LUNGO); });
    // Una versione precedente aveva un secondo campo per i tirocini: il testo confluisce nell'unico campo, senza perdere nulla.
    if (pieno(a.tirocinio2)) s.anni.tirocinio = [s.anni.tirocinio, testo(a.tirocinio2, MAX_LUNGO)].filter(pieno).join('\n\n').slice(0, MAX_LUNGO);

    const visti = {};
    (Array.isArray(grezzo.esperienze) ? grezzo.esperienze : []).slice(0, MAX_ESPERIENZE).forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      let id = testo(e.id, 40);
      if (!id || visti[id]) id = nuovoId();
      visti[id] = true;
      const n = { id: id };
      n.titolo = testo(e.titolo, MAX_BREVE);
      n.quando = inElenco(e.quando, DATI.QUANDO);
      n.contesto = testo(e.contesto, MAX_LUNGO);
      n.azione = testo(e.azione, MAX_LUNGO);
      n.prova = testo(e.prova, MAX_LUNGO);
      n.difficolta = testo(e.difficolta, MAX_LUNGO);
      n.aiuto = testo(e.aiuto, MAX_LUNGO);
      n.autonomia = inElenco(e.autonomia, DATI.AUTONOMIA);
      n.situazioni = (Array.isArray(e.situazioni) ? e.situazioni : [])
        .filter(function (x) { return inElenco(x, DATI.SITUAZIONI); });
      // Riferimento all'attività di «Le mie attività» da cui la cosa è stata presa (solo per riconoscerla, mai per modificarla).
      const rifAtt = testo(e.attivita, 40);
      if (/^a[a-z0-9]{4,39}$/.test(rifAtt)) n.attivita = rifAtt;
      s.esperienze.push(n);
    });

    const sf = grezzo.sofare || {};
    DATI.SITUAZIONI.forEach(function (sit) {
      const g = sf[sit.id] || {};
      s.sofare[sit.id] = {
        livello: inElenco(g.livello, DATI.AUTONOMIA),
        esempio: testo(g.esempio, MAX_LUNGO),
        esperienze: (Array.isArray(g.esperienze) ? g.esperienze : [])
          .filter(function (id) { return visti[id]; }),
        come: testo(g.come, MAX_LUNGO)
      };
    });

    // Competenze regionali: lo studente vede una frase semplice, qui resta solo l'identificativo del catalogo con la sua risposta.
    const C = catalogo();
    const rg = grezzo.regionali && typeof grezzo.regionali === 'object' && !Array.isArray(grezzo.regionali) ? grezzo.regionali : {};
    Object.keys(rg).slice(0, 80).forEach(function (id) {
      const g = rg[id];
      if (!g || typeof g !== 'object' || (C && !C.esiste(id)) || !/^[a-z0-9-]{2,40}$/.test(id)) return;
      const n = { livello: inElenco(g.livello, DATI.AUTONOMIA), nota: testo(g.nota, MAX_LUNGO) };
      if (n.livello || n.nota) s.regionali[id] = n;
    });

    const sg = grezzo.sguardo || {};
    Object.keys(s.sguardo).forEach(function (k) { s.sguardo[k] = testo(sg[k], MAX_LUNGO); });

    const o = grezzo.orientamento || {};
    Object.keys(s.orientamento).forEach(function (k) { s.orientamento[k] = testo(o[k], MAX_LUNGO); });

    return s;
  }

  // Quello che parte per il foglio del docente. Il curriculum non fa più parte del bilancio (è il sito cv/, con i suoi dati);
  // la riga resta per le copie e gli stati di una versione precedente, che lo conservavano qui: recapiti e foto non partono mai.
  function statoPerIlFoglio(stato) {
    const copia = Object.assign({}, stato);
    delete copia.cv;
    return copia;
  }

  // Anni da mostrare in base all'anno frequentato: se non è stato scelto, tutti.
  function anniDelPercorso(anno) {
    const ids = DATI.ANNI.map(function (x) { return x.id; });
    const i = ids.indexOf(anno);
    return i === -1 ? ids : ids.slice(0, i + 1);
  }

  function pieno(v) {
    return typeof v === 'string' && v.trim() !== '';
  }

  function trovaEsperienza(stato, id) {
    return stato.esperienze.find(function (e) { return e.id === id; }) || null;
  }

  function livello(id) {
    return DATI.AUTONOMIA.find(function (a) { return a.id === id; }) || null;
  }

  // Una competenza dichiarata richiede almeno un esempio (design.md §9):
  // un testo scritto o un'esperienza collegata.
  function haProva(stato, sitId) {
    const r = stato.sofare[sitId];
    if (!r) return false;
    if (pieno(r.esempio)) return true;
    return r.esperienze.some(function (id) { return trovaEsperienza(stato, id); });
  }

  // Controllo di vaghezza delle risposte sulle esperienze. Non blocca niente e non riscrive niente: serve a far comparire
  // un suggerimento mentre lo studente scrive. Restituisce '' se la risposta va bene, altrimenti un codice:
  // 'generica' («tirocinio», «ho fatto lo stage»: dice dove, non che cosa), 'corta' (meno di sei parole).
  const PAROLE_GENERICHE = ['tirocinio', 'stage', 'alternanza', 'esperienza', 'scuola', 'laboratorio', 'lavoro', 'azienda', 'officina', 'salone', 'ufficio'];
  const FRASE_GENERICA = /^((ho|abbiamo) (fatto|svolto|frequentato|lavorato|imparato|aiutato)|sono stat[oa]|ero|siamo stati)( (il|lo|la|un|una|l'|in|a|da|nel|nella|presso|di|del|della|tutto|tanto|molto|varie|cose|roba|tirocinio|stage|alternanza|esperienza|scuola|laboratorio|lavoro|azienda|officina|salone|ufficio))*$/;

  function parole(v) {
    return String(v || '').toLowerCase().replace(/[’]/g, "'").replace(/\b(l|un|dell|nell|all|dall|sull)'/g, '$1 ').replace(/[^a-zàèéìòù0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function vaghezza(valore) {
    const p = parole(valore);
    if (!p) return '';
    const n = p.split(' ').length;
    if (n <= 3 && p.split(' ').every(function (x) { return PAROLE_GENERICHE.indexOf(x) !== -1 || /^(il|lo|la|un|una|in|a|di|del|della|nel|nella|presso|ho|fatto|svolto|stat[oa]|l')$/.test(x); })) return 'generica';
    if (FRASE_GENERICA.test(p)) return 'generica';
    if (n < 6) return 'corta';
    return '';
  }

  // Un titolo che dice solo dove («Tirocinio», «Scuola») non aiuta a riconoscere l'esperienza.
  function titoloGenerico(valore) {
    const p = parole(valore);
    if (!p) return false;
    return p.split(' ').length <= 3 && p.split(' ').every(function (x) { return PAROLE_GENERICHE.indexOf(x) !== -1 || /^(il|lo|la|un|una|in|a|di|l')$/.test(x); });
  }

  function esperienzaCompleta(e) {
    return pieno(e.titolo) && pieno(e.azione) && e.quando !== '';
  }

  // Stato di una sezione: 'vuota' | 'in_corso' | 'completa'. Il bilancio è
  // un documento derivato: è completo quando lo sono le tre sezioni che lo alimentano.
  function statoSezione(stato, sezId) {
    let fatti = 0;
    let totale = 0;
    function conta(ok) { totale++; if (ok) fatti++; }

    if (sezId === 'percorso') {
      conta(stato.profilo.indirizzo !== '');
      Object.keys(stato.anni).forEach(function (k) { conta(pieno(stato.anni[k])); });
      // Un anno o il tirocinio possono restare vuoti: bastano tre righe, o una per ogni anno già vissuto se sono meno di tre.
      const anniPieni = Object.keys(stato.anni).filter(function (k) { return pieno(stato.anni[k]); }).length;
      const servono = Math.min(3, anniDelPercorso(stato.profilo.anno).length);
      if (stato.profilo.indirizzo !== '' && anniPieni >= servono) return 'completa';
    } else if (sezId === 'esperienze') {
      const complete = stato.esperienze.filter(esperienzaCompleta).length;
      if (complete >= 2) return 'completa';
      return stato.esperienze.length ? 'in_corso' : 'vuota';
    } else if (sezId === 'sofare') {
      let toccate = 0;
      DATI.SITUAZIONI.forEach(function (sit) {
        const r = stato.sofare[sit.id];
        const l = livello(r.livello);
        conta(l !== null && (!l.dichiara || haProva(stato, sit.id)));
        if (l !== null || pieno(r.esempio) || pieno(r.come) || r.esperienze.length) toccate++;
      });
      if (fatti === totale) return 'completa';
      return toccate ? 'in_corso' : 'vuota';
    } else if (sezId === 'sguardo') {
      Object.keys(stato.sguardo).forEach(function (k) { conta(pieno(stato.sguardo[k])); });
    } else if (sezId === 'bilancio') {
      const parti = ['esperienze', 'sofare', 'sguardo'].map(function (id) { return statoSezione(stato, id); });
      if (parti.every(function (x) { return x === 'completa'; })) return 'completa';
      return parti.some(function (x) { return x !== 'vuota'; }) ? 'in_corso' : 'vuota';
    } else if (sezId === 'orientamento') {
      if (pieno(stato.orientamento.testo)) return 'completa';
      DATI.ORIENTAMENTO.forEach(function (o) { conta(pieno(stato.orientamento[o.id])); });
      return fatti ? 'in_corso' : 'vuota';
    }

    if (totale && fatti === totale) return 'completa';
    return fatti ? 'in_corso' : 'vuota';
  }

  function nomeQuando(id) {
    const q = DATI.QUANDO.find(function (x) { return x.id === id; });
    return q ? q.testo : '';
  }

  // Dossier non valutativo (design.md §7 «Bilancio»): So fare / Ho imparato così /
  // Posso dimostrarlo / Devo ancora imparare. Riporta soltanto le parole dello
  // studente; ogni voce ha un rimando («rif») alla schermata di origine.
  // Le competenze del catalogo per questo studente (indirizzo e anno), senza doppioni, poi quelle già risposte e non più in elenco.
  // opz.filiera: la classe partecipa alla sperimentazione delle filiere (lo decide il docente, non si deduce da indirizzo e anno).
  function regionaliPer(stato, opz) {
    const C = catalogo();
    if (!C) return [];
    const viste = {};
    const out = [];
    C.gruppiPer(stato.profilo.indirizzo, stato.profilo.anno, { articolazioni: stato.profilo.articolazioni, filiera: !!(opz && opz.filiera) }).forEach(function (g) {
      g.competenze.forEach(function (x) {
        if (!viste[x.id]) {
          viste[x.id] = true;
          out.push({ id: x.id, semplice: x.semplice, ufficiale: x.ufficiale, gruppo: g.id, gruppoTitolo: g.titolo, area: g.area || 'tecnica', fonte: g.fonte || '', chiuso: !!g.chiuso });
        }
      });
    });
    Object.keys(stato.regionali || {}).forEach(function (id) {
      const x = !viste[id] && C.trova(id);
      if (x) { viste[id] = true; out.push({ id: x.id, semplice: x.semplice, ufficiale: x.ufficiale, gruppo: '', gruppoTitolo: 'Già scelte prima', area: '', fonte: '', chiuso: false }); }
    });
    return out;
  }

  // Le attività del portfolio (come salvato) che lo studente ha collegato a una competenza: la prova arriva da lì, senza doppio lavoro.
  function attivitaPer(portfolio, id) {
    if (!portfolio || typeof portfolio !== 'object' || !Array.isArray(portfolio.attivita)) return [];
    return portfolio.attivita.filter(function (a) { return a && typeof a === 'object' && Array.isArray(a.competenze) && a.competenze.indexOf(id) !== -1; })
      .slice(0, 50).map(function (a) {
        const prima = testo(a.fatto, MAX_LUNGO).trim().split('\n')[0];
        return prima ? (prima.length > 80 ? prima.slice(0, 78).replace(/\s+\S*$/, '') + '…' : prima) : 'Attività senza descrizione';
      });
  }
  function haProvaRegionale(stato, id, portfolio) {
    const r = stato.regionali[id];
    if (!r) return false;
    return pieno(r.nota) || attivitaPer(portfolio, id).length > 0;
  }

  // Che cosa dire ai documenti e ai docenti: per ogni competenza con una risposta, la frase semplice e il testo ufficiale della Regione.
  function riferimentiRegionali(stato, opz) {
    const C = catalogo();
    const info = C ? C.infoPer(stato.profilo.indirizzo, stato.profilo.anno, stato.profilo.articolazioni) : null;
    const voci = regionaliPer(stato, opz).filter(function (x) { return stato.regionali[x.id] && stato.regionali[x.id].livello; }).map(function (x) {
      return { id: x.id, semplice: x.semplice, ufficiale: x.ufficiale, livello: livello(stato.regionali[x.id].livello).breve, area: x.area, fonte: x.fonte };
    });
    // Le sei situazioni comuni con una risposta, e a quali riferimenti normativi corrispondono (js/dati.js).
    const situazioni = DATI.SITUAZIONI.filter(function (sit) { return stato.sofare[sit.id] && livello(stato.sofare[sit.id].livello); }).map(function (sit) {
      return { id: sit.id, verbo: sit.verbo, livello: livello(stato.sofare[sit.id].livello).breve, riferimenti: (sit.riferimenti || []).slice() };
    });
    return { info: info, voci: voci, situazioni: situazioni };
  }

  function componiBilancio(stato, portfolio, opz) {
    const b = {
      soFare: [],
      daDocumentare: [],
      hoImparato: [],
      possoDimostrarlo: [],
      devoImparare: [],
      maiAffrontato: []
    };

    DATI.SITUAZIONI.forEach(function (sit) {
      const r = stato.sofare[sit.id];
      const l = livello(r.livello);
      const rif = { sezione: 'sofare', schermata: sit.id };
      const collegate = r.esperienze.map(function (id) { return trovaEsperienza(stato, id); }).filter(Boolean);

      if (l && l.dichiara) {
        if (haProva(stato, sit.id)) {
          b.soFare.push({ situazione: sit.verbo, livello: l.breve, esempio: r.esempio.trim(), esperienze: collegate.map(function (e) { return e.titolo || 'Esperienza senza titolo'; }), rif: rif });
        } else {
          b.daDocumentare.push({ situazione: sit.verbo, livello: l.breve, rif: rif });
        }
        if (pieno(r.come)) b.hoImparato.push({ testo: r.come.trim(), fonte: sit.verbo, rif: rif });
        if (pieno(r.esempio)) b.possoDimostrarlo.push({ testo: r.esempio.trim(), fonte: sit.verbo, rif: rif });
      } else if (l && l.id === 'non_ancora') {
        // Per chi non lo sa ancora fare, «come» raccoglie che cosa gli servirebbe.
        b.devoImparare.push({ testo: pieno(r.come) ? r.come.trim() : '', fonte: sit.verbo, rif: rif });
      } else if (l && l.id === 'mai') {
        b.maiAffrontato.push({ situazione: sit.verbo, nota: r.come.trim(), rif: rif });
      }
    });

    // Le competenze regionali stanno negli stessi quattro elenchi: lo studente legge la sua frase semplice.
    regionaliPer(stato, opz).forEach(function (x) {
      const r = stato.regionali[x.id];
      const l = r ? livello(r.livello) : null;
      if (!l) return;
      const rif = { sezione: 'sofare', schermata: 'regionali' };
      const attivita = attivitaPer(portfolio, x.id);
      if (l.dichiara) {
        if (haProvaRegionale(stato, x.id, portfolio)) {
          b.soFare.push({ situazione: x.semplice, livello: l.breve, esempio: r.nota.trim(), esperienze: attivita, rif: rif, regionale: x.id });
          if (pieno(r.nota)) b.possoDimostrarlo.push({ testo: r.nota.trim(), fonte: x.semplice, rif: rif });
        } else b.daDocumentare.push({ situazione: x.semplice, livello: l.breve, rif: rif, regionale: x.id });
      } else if (l.id === 'non_ancora') {
        b.devoImparare.push({ testo: pieno(r.nota) ? r.nota.trim() : '', fonte: x.semplice, rif: rif });
      } else if (l.id === 'mai') {
        b.maiAffrontato.push({ situazione: x.semplice, nota: r.nota.trim(), rif: rif });
      }
    });

    stato.esperienze.forEach(function (e) {
      const rif = { sezione: 'esperienze', schermata: 'elenco', esperienza: e.id };
      const fonte = [e.titolo || 'Esperienza senza titolo', nomeQuando(e.quando)].filter(Boolean).join(' · ');
      if (pieno(e.difficolta)) b.hoImparato.push({ testo: e.difficolta.trim(), fonte: fonte + ' — la difficoltà', rif: rif });
      if (pieno(e.aiuto)) b.hoImparato.push({ testo: e.aiuto.trim(), fonte: fonte + ' — l\'aiuto', rif: rif });
      if (pieno(e.prova)) b.possoDimostrarlo.push({ testo: e.prova.trim(), fonte: fonte, rif: rif });
    });

    if (pieno(stato.sguardo.ancora)) {
      b.devoImparare.push({ testo: stato.sguardo.ancora.trim(), fonte: 'Uno sguardo critico', rif: { sezione: 'sguardo', schermata: 'ancora' } });
    }

    return b;
  }

  // Bozza del testo per l'open day: le risposte dello studente in ordine,
  // senza alcuna riscrittura (design.md §7 «Orientamento»).
  function componiOrientamento(stato) {
    return DATI.ORIENTAMENTO
      .map(function (o) { return (stato.orientamento[o.id] || '').trim(); })
      .filter(Boolean)
      .join('\n\n');
  }

  // Frasi per il campo «competenze»: solo per le situazioni che lo studente dice
  // di saper fare E ha documentato con un esempio, come nel bilancio.
  function suggerisciCompetenze(stato) {
    return DATI.SITUAZIONI.filter(function (sit) {
      const l = livello(stato.sofare[sit.id].livello);
      return l && l.dichiara && haProva(stato, sit.id);
    }).map(function (sit) { return sit.cv; });
  }

  // Proposte di schede esperienza a partire dal diario di bordo (sito collegato, stessa origine).
  // Legge solo i campi di testo che il contratto prevede (docs/DIARIO.md) e non si fida di nient'altro.
  function esperienzeDalDiario(grezzo) {
    if (!grezzo || typeof grezzo !== 'object' || !Array.isArray(grezzo.tirocini)) return [];
    const t = function (v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
    const data = function (iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof iso === 'string' ? iso : '');
      return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
    };
    const proposte = grezzo.tirocini.slice(0, 12).map(function (tir) {
      if (!tir || typeof tir !== 'object') return null;
      const settimane = (Array.isArray(tir.settimane) ? tir.settimane : []).slice(0, 80).filter(function (x) { return x && typeof x === 'object'; });
      const azienda = t(tir.azienda, MAX_BREVE);
      const raccogli = function (campo) {
        return settimane.map(function (x) {
          const testoCampo = t(x[campo], MAX_LUNGO);
          return testoCampo ? 'Settimana dal ' + (data(x.dal) || '…') + ': ' + testoCampo : '';
        }).filter(Boolean).join('\n\n').slice(0, MAX_LUNGO);
      };
      const periodo = [data(tir.dal) ? 'dal ' + data(tir.dal) : '', data(tir.al) ? 'al ' + data(tir.al) : ''].filter(Boolean).join(' ');
      const mese = function (iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(0, 7) : ''; };
      const proposta = {
        id: t(tir.id, 40),
        azienda: azienda,
        citta: t(tir.citta, 80),
        dalMese: mese(tir.dal),
        alMese: mese(tir.al),
        // Per il curriculum: le cose fatte, una per settimana, da accorciare.
        compiti: settimane.map(function (x) { return t(x.fatto, MAX_LUNGO); }).filter(Boolean).join('\n').slice(0, 1000),
        titolo: ('Tirocinio' + (azienda ? ' presso ' + azienda : '')).slice(0, MAX_BREVE),
        contesto: [azienda, t(tir.citta, 80), periodo].filter(Boolean).join(', ').slice(0, MAX_LUNGO),
        azione: raccogli('fatto'),
        difficolta: raccogli('difficolta'),
        aiuto: raccogli('aiuto'),
        settimane: settimane.length
      };
      return (azienda || proposta.azione || proposta.difficolta) ? proposta : null;
    }).filter(Boolean);
    // Due tirocini nella stessa azienda (anni diversi) non devono scambiarsi per lo stesso: si distinguono dal periodo.
    const conteggio = {};
    proposte.forEach(function (p) { conteggio[p.titolo] = (conteggio[p.titolo] || 0) + 1; });
    const visti = {};
    proposte.forEach(function (p) {
      if (conteggio[p.titolo] < 2) return;
      visti[p.titolo] = (visti[p.titolo] || 0) + 1;
      const inizio = p.dalMese ? p.dalMese.slice(5) + '/' + p.dalMese.slice(0, 4) : '';
      p.titolo = (p.titolo + ' (' + (inizio ? 'dal ' + inizio : visti[p.titolo]) + ')').slice(0, MAX_BREVE);
    });
    return proposte;
  }

  // Dalle attività del portfolio («Le mie attività», sola lettura): una proposta per ogni attività descritta.
  // Il testo è dello studente e viene copiato com'è; le foto restano nel portfolio, qui si dice solo che ci sono.
  function esperienzeDalPortfolio(grezzo) {
    if (!grezzo || typeof grezzo !== 'object' || !Array.isArray(grezzo.attivita)) return [];
    const t = function (v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
    const data = function (iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof iso === 'string' ? iso : '');
      return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
    };
    const anno = grezzo.profilo && inElenco(grezzo.profilo.anno, DATI.ANNI);
    const LUOGHI = { scuola: 'A scuola o in laboratorio', tirocinio: 'In tirocinio o alternanza', fuori: 'Fuori da scuola' };
    return grezzo.attivita.slice(0, 300).map(function (a) {
      if (!a || typeof a !== 'object') return null;
      const id = t(a.id, 40);
      const fatto = t(a.fatto, MAX_LUNGO);
      if (!/^a[a-z0-9]{4,39}$/.test(id) || !fatto) return null;
      const luogo = LUOGHI[a.luogo] ? a.luogo : '';
      const quando = luogo === 'tirocinio' ? 'tirocinio' : luogo === 'fuori' ? 'fuori' : (luogo === 'scuola' && anno ? anno : '');
      const prima = fatto.split('\n')[0];
      const nFoto = Array.isArray(a.foto) ? Math.min(a.foto.length, 100) : 0;
      const nFile = Array.isArray(a.file) ? Math.min(a.file.length, 50) : 0;
      const parti = [nFoto ? (nFoto === 1 ? 'una foto' : nFoto + ' foto') : '', nFile ? (nFile === 1 ? 'un file' : nFile + ' file') : ''].filter(Boolean).join(' e ');
      return {
        id: id,
        data: /^\d{4}-\d{2}-\d{2}$/.test(a.data) ? a.data : '',
        titolo: (prima.length > 120 ? prima.slice(0, 118).replace(/\s+\S*$/, '') + '…' : prima).slice(0, MAX_BREVE),
        quando: quando,
        contesto: [LUOGHI[luogo] || '', t(a.dove, MAX_BREVE), data(a.data)].filter(Boolean).join(', ').slice(0, MAX_LUNGO),
        azione: fatto,
        difficolta: t(a.difficolta, MAX_LUNGO),
        aiuto: t(a.aiuto, MAX_LUNGO),
        prova: parti ? parti.charAt(0).toUpperCase() + parti.slice(1) + ' in «Le mie attività»' + (data(a.data) ? ', attività del ' + data(a.data) : '') + '.' : '',
        foto: nFoto,
        file: nFile
      };
    }).filter(Boolean).sort(function (x, y) { return x.data < y.data ? 1 : x.data > y.data ? -1 : 0; });
  }

  function avanzamento(stato) {
    const stati = DATI.SEZIONI.map(function (s) { return statoSezione(stato, s.id); });
    return {
      stati: stati,
      complete: stati.filter(function (x) { return x === 'completa'; }).length,
      totale: stati.length
    };
  }

  const LOGICA = {
    VERSIONE: VERSIONE,
    MAX_ESPERIENZE: MAX_ESPERIENZE,
    statoVuoto: statoVuoto,
    esperienzaVuota: esperienzaVuota,
    normalizza: normalizza,
    haProva: haProva,
    esperienzaCompleta: esperienzaCompleta,
    vaghezza: vaghezza,
    titoloGenerico: titoloGenerico,
    statoSezione: statoSezione,
    componiBilancio: componiBilancio,
    regionaliPer: regionaliPer,
    attivitaPer: attivitaPer,
    haProvaRegionale: haProvaRegionale,
    riferimentiRegionali: riferimentiRegionali,
    componiOrientamento: componiOrientamento,
    suggerisciCompetenze: suggerisciCompetenze,
    anniDelPercorso: anniDelPercorso,
    esperienzeDalDiario: esperienzeDalDiario,
    esperienzeDalPortfolio: esperienzeDalPortfolio,
    testo: testo,
    inElenco: inElenco,
    pieno: pieno,
    statoPerIlFoglio: statoPerIlFoglio,
    avanzamento: avanzamento,
    nomeQuando: nomeQuando
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = LOGICA;
  else radice.BC_LOGICA = LOGICA;
})(typeof window !== 'undefined' ? window : globalThis);
