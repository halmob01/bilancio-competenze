/* Motore delle situazioni di lavoro (SST): associa un'attività dello studente alle situazioni di una mappa.
   Logica pura: nessun accesso al DOM, nessuna richiesta di rete, nessun servizio esterno. I contenuti (le mappe) stanno
   in js/contenuti/ e si passano al motore: lo stesso motore vale per ogni indirizzo e per ogni SST.

   Lo studente non vede niente di tutto questo: scrive che cosa ha fatto e, se vuole, conferma il suggerimento.
   Esiti:
   - «scelta»      lo studente ha scelto o confermato la situazione, e niente la contraddice;
   - «automatica»  nessuna scelta, ma il testo indica la situazione con un segnale netto;
   - «proposta»    segnale debole: si mostra «È questo?»; se resta senza risposta diventa un caso dubbio per il docente;
   - «dubbio»      il docente deve guardare (motivi: nessuna, negazione, ambigua, contrasto, contesto, livello, vuota).
   Oltre all'associazione: il lessico del CFP approvato dai docenti si passa a compila() senza toccare le mappe, e quadro()
   riassume le attività di uno studente nella scheda SST (dichiarata, documentata, osservata) e per competenza lombarda.
   Associare non vuol dire validare: «osservata» resta un atto del docente, fuori da questo motore. */
(function (radice) {
  'use strict';

  const PESO = { forte: 3, debole: 1 };
  const SOGLIE = {
    automatica: 3,   // almeno un segnale forte
    proposta: 2,     // due segnali deboli
    margine: 2,      // nella stessa dimensione, la seconda situazione deve stare almeno 2 punti sotto la prima
    maxDeboli: 2,    // i segnali deboli non possono pesare più di così
    maxSituazioni: 3,
    distanza: 3,     // parole al massimo fra un termine e il successivo, nei termini di più parole
    negazione: 6     // parole dopo «non» o «mai» che la negazione può coprire, dentro la stessa frase
  };
  const LUOGHI = ['scuola', 'tirocinio', 'fuori'];
  const TIPI = ['forte', 'debole', 'generico', 'escludi'];

  // Negazione: «non ho ancora installato windows» non è un'installazione. La negazione copre le parole che seguono, fino a
  // SOGLIE.negazione, e si ferma alla fine della frase (punteggiatura), a una congiunzione o a un nuovo verbo ausiliare
  // («la rete non andava, ho risolto»: «risolto» non è negato). Se «non» apre un termine del lessico («non funzion*»),
  // descrive un guasto e non nega niente; lo stesso dopo «che» («ho controllato che non ci fosse tensione»).
  const NEGAZIONI = ['non', 'mai', 'nemmeno', 'neanche', 'neppure'];
  const FINE_NEGAZIONE = ['e', 'ed', 'ma', 'pero', 'poi', 'quindi', 'allora', 'invece', 'mentre', 'perche', 'dopo', 'cosi'];
  const AUSILIARI = ['ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno', 'sono', 'siamo'];

  // Parole che non dicono niente del lavoro: non si propongono mai come lessico nuovo.
  const VUOTE = ('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma che non piu poi anche come quando dove ' +
    'ho hai ha abbiamo avete hanno era erano sono stato stata stati fatto fare fatta mio mia miei mie suo sua tutto tutti tutta ' +
    'del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle ' +
    'sul sullo sulla sui sugli sulle questo questa quello quella cosa cose volta volte prima dopo molto poco ancora gia solo ' +
    'mi ci si ti vi ne lui lei noi voi loro me te se perche quindi allora oggi ieri settimana giorno giorni lavoro tutor scuola ' +
    'laboratorio tirocinio compagno compagni docente prof mai nemmeno neanche neppure').split(' ');

  // Minuscole, senza accenti, senza punteggiatura: «Ho configurato l'IP» → ['ho', 'configurato', 'l', 'ip'].
  function parole(testo) {
    return String(typeof testo === 'string' ? testo : '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  }

  function parte(p) {
    return p.slice(-1) === '*' ? { prefisso: p.slice(0, -1) } : { uguale: p };
  }
  function combacia(p, w) { return p.prefisso !== undefined ? w.indexOf(p.prefisso) === 0 && w.length >= p.prefisso.length : w === p.uguale; }

  // Un termine del lessico: «stampante di rete», «aggiorn* * pc». Il «*» da solo è un posto libero e si ignora:
  // fra una parte e la successiva sono comunque ammesse fino a SOGLIE.distanza parole.
  function compilaTermine(t) {
    const parti = [];
    String(t).split(/\s+/).forEach(function (p) {
      if (!p || p === '*') return;
      const stella = p.slice(-1) === '*';
      parole(p).forEach(function (w, i, tutte) { parti.push(parte(stella && i === tutte.length - 1 ? w + '*' : w)); });
    });
    return { testo: t, parti: parti };
  }

  // Restituisce le posizioni delle parole del testo usate dal termine, oppure null se il termine non c'è.
  // «salta»: posizioni da cui il termine non può partire (le parole negate).
  function posizioni(termine, w, salta) {
    const pp = termine.parti;
    if (!pp.length) return null;
    for (let i = 0; i < w.length; i++) {
      if (salta && salta[i]) continue;
      if (!combacia(pp[0], w[i])) continue;
      const usate = [i];
      let ok = true;
      for (let k = 1; k < pp.length && ok; k++) {
        ok = false;
        const da = usate[usate.length - 1];
        for (let j = da + 1; j <= Math.min(w.length - 1, da + 1 + SOGLIE.distanza); j++) {
          if (combacia(pp[k], w[j])) { usate.push(j); ok = true; break; }
        }
      }
      if (ok) return usate;
    }
    return null;
  }
  function trovato(termine, w, salta) { return posizioni(termine, w, salta) !== null; }

  // Le parole del testo con il numero della frase a cui appartengono: la punteggiatura chiude la frase.
  // La sequenza delle parole è la stessa di parole(testo).
  function paroleInFrasi(testo) {
    const w = [];
    const frase = [];
    String(typeof testo === 'string' ? testo : '').split(/[,.;:!?\n()]+/).forEach(function (pezzo, n) {
      parole(pezzo).forEach(function (x) { w.push(x); frase.push(n); });
    });
    return { w: w, frase: frase };
  }

  // Posizioni delle parole negate. «descrittivi»: i termini del lessico che cominciano con una negazione («non funzion*»):
  // dove compaiono, la negazione descrive un guasto e non copre le parole seguenti.
  function negate(t, descrittivi) {
    const w = t.w;
    const out = {};
    for (let i = 0; i < w.length; i++) {
      if (NEGAZIONI.indexOf(w[i]) === -1) continue;
      // «ho controllato che non ci fosse tensione», «ho visto che non funzionava»: la negazione sta in una subordinata
      // che descrive uno stato, non nega l'attività.
      if (i > 0 && w[i - 1] === 'che') continue;
      if (descrittivi.some(function (d) { const p = posizioni(d, w.slice(i)); return p && p[0] === 0; })) continue;
      for (let j = i + 1; j <= Math.min(w.length - 1, i + SOGLIE.negazione); j++) {
        if (t.frase[j] !== t.frase[i] || FINE_NEGAZIONE.indexOf(w[j]) !== -1) break;
        // «non ho mai fatto»: l'ausiliare subito dopo la negazione fa parte della frase negata; uno successivo apre un'altra azione.
        if (AUSILIARI.indexOf(w[j]) !== -1 && j - i > 1 && NEGAZIONI.indexOf(w[j - 1]) === -1) break;
        out[j] = true;
      }
    }
    return out;
  }

  // Prepara una o più mappe per l'uso: per ogni situazione, i termini già scomposti.
  // aggiunte (facoltative): il lessico del CFP approvato dai docenti, tenuto fuori dalle mappe, così le mappe restano
  // la riformulazione delle schede e le parole del laboratorio si aggiornano senza toccare i file dei contenuti.
  // Formato: { 'ict05-3.1': { forte: ['settat* * ip'], debole: [], generico: [], escludi: [] } }.
  // «escludi»: termini che, se compaiono, tolgono la situazione dai candidati («stampato i documenti» non è documentazione).
  function compila(mappe, aggiunte) {
    const elenco = [];
    const piu = aggiunte && typeof aggiunte === 'object' ? aggiunte : {};
    function lista(s, tipo) {
      const base = (s.lessico && s.lessico[tipo]) || [];
      const extra = (piu[s.id] && Array.isArray(piu[s.id][tipo])) ? piu[s.id][tipo] : [];
      return base.concat(extra.filter(function (t) { return typeof t === 'string' && t.trim() && base.indexOf(t) === -1; })).map(compilaTermine);
    }
    (Array.isArray(mappe) ? mappe : [mappe]).filter(Boolean).forEach(function (m) {
      m.situazioni.forEach(function (s) {
        elenco.push({ mappa: m, sit: s, forte: lista(s, 'forte'), debole: lista(s, 'debole'), generico: lista(s, 'generico'), escludi: lista(s, 'escludi') });
      });
    });
    const descrittivi = [];
    elenco.forEach(function (x) {
      x.forte.concat(x.debole, x.generico).forEach(function (t) {
        if (t.parti[0] && NEGAZIONI.indexOf(t.parti[0].uguale) !== -1) descrittivi.push(t);
      });
    });
    return { elenco: elenco, perId: elenco.reduce(function (o, x) { o[x.sit.id] = x; return o; }, {}), descrittivi: descrittivi };
  }

  // Punteggio di ogni situazione per un testo, dalla più probabile. Ogni termine conta una volta.
  // Lessico «generico»: il nome del servizio («pedicure», «ceretta»). Indica la situazione base della dimensione solo se
  // il testo non nomina una situazione più precisa della stessa dimensione («pedicure con il micromotore» → solo 2.4).
  // Le parole negate non contano: un termine forte o generico trovato solo in una parte negata finisce in «negati».
  function punteggi(testo, indice) {
    const t = paroleInFrasi(testo);
    const w = t.w;
    const neg = negate(t, indice.descrittivi || []);
    const righe = indice.elenco.filter(function (x) {
      return !(x.escludi || []).some(function (e) { return trovato(e, w, neg); });
    }).map(function (x) {
      // Per ogni termine forte trovato, le parole del testo che usa: servono a non contare due volte la stessa parola.
      const parolePerForte = [];
      const negati = [];
      const forti = x.forte.filter(function (t) {
        const p = posizioni(t, w, neg);
        if (p) parolePerForte.push(p); else if (trovato(t, w)) negati.push(t.testo);
        return !!p;
      }).map(function (t) { return t.testo; });
      const deboli = x.debole.filter(function (t) { return trovato(t, w, neg); }).map(function (t) { return t.testo; });
      const generici = [];
      x.generico.forEach(function (t) {
        const p = posizioni(t, w, neg);
        if (p) generici.push({ testo: t.testo, parole: p }); else if (trovato(t, w)) negati.push(t.testo);
      });
      return { x: x, forti: forti, parole: parolePerForte, deboli: deboli, generici: generici, negati: negati };
    });
    const conForte = {};
    righe.forEach(function (r) { if (r.forti.length) (conForte[r.x.mappa.id + '|' + r.x.sit.dimensione] = conForte[r.x.mappa.id + '|' + r.x.sit.dimensione] || []).push(r.x.sit.id); });
    return righe.map(function (r) {
      const altre = (conForte[r.x.mappa.id + '|' + r.x.sit.dimensione] || []).filter(function (id) { return id !== r.x.sit.id; });
      const forti = r.forti.slice();
      const parolePerForte = r.parole.slice();
      if (!altre.length) r.generici.forEach(function (g) { forti.push(g.testo); parolePerForte.push(g.parole); });
      const punteggio = forti.length * PESO.forte + Math.min(SOGLIE.maxDeboli, r.deboli.length * PESO.debole);
      return { id: r.x.sit.id, dimensione: r.x.sit.dimensione, mappa: r.x.mappa.id, punteggio: punteggio, forti: forti, parole: parolePerForte, termini: forti.concat(r.deboli), negati: r.negati };
    }).filter(function (r) { return r.punteggio > 0 || r.negati.length; })
      .sort(function (a, b) { return b.punteggio - a.punteggio || a.id.localeCompare(b.id); });
  }

  // Livello atteso per anno: qualifica (III EQF) fino al terzo anno, diploma (IV) al quarto.
  function eqfAtteso(anno) { return anno === 'anno4' ? 4 : 3; }

  // Controlli di coerenza su una situazione associata: luogo ammesso e livello della scheda rispetto all'anno.
  function controlli(x, att) {
    const m = [];
    const contesti = x.sit.contesti || LUOGHI;
    if (att.luogo && contesti.indexOf(att.luogo) === -1) m.push('contesto');
    if (att.anno && x.mappa.eqf > eqfAtteso(att.anno)) m.push('livello');
    return m;
  }

  // att = { testo, luogo, anno, scelte: [id] }. Restituisce { esito, situazioni: [{ id, origine }], motivi, candidati }.
  function associa(att, indice) {
    const a = att || {};
    const tutti = punteggi(a.testo, indice);
    const candidati = tutti.filter(function (c) { return c.punteggio > 0; });
    // Termini forti trovati solo in una parte negata: «non ho mai fatto il backup».
    const negati = tutti.some(function (c) { return c.negati.length; });
    const scelte = (Array.isArray(a.scelte) ? a.scelte : []).filter(function (id) { return indice.perId[id]; });
    const risultato = function (esito, sit, motivi) {
      return { esito: esito, situazioni: sit, motivi: motivi || [], candidati: candidati.slice(0, 3) };
    };

    if (scelte.length) {
      const motivi = [];
      const top = candidati[0];
      const sostegno = candidati.filter(function (c) { return scelte.indexOf(c.id) !== -1; });
      // Lo studente ha scelto una situazione che il testo non sostiene, mentre ne indica con forza un'altra.
      if (top && top.punteggio >= SOGLIE.automatica && scelte.indexOf(top.id) === -1 && !sostegno.length) motivi.push('contrasto');
      scelte.forEach(function (id) { controlli(indice.perId[id], a).forEach(function (x) { if (motivi.indexOf(x) === -1) motivi.push(x); }); });
      return risultato(motivi.length ? 'dubbio' : 'scelta', scelte.map(function (id) { return { id: id, origine: 'studente' }; }), motivi);
    }

    if (!parole(a.testo).length) return risultato('dubbio', [], ['vuota']);

    const forti = candidati.filter(function (c) { return c.punteggio >= SOGLIE.automatica; });
    // Lo studente dice di non averlo fatto (o non ancora): niente associazione e niente proposta, decide il docente.
    if (!forti.length && negati) {
      const r = risultato('dubbio', [], ['negazione']);
      r.candidati = tutti.filter(function (c) { return c.negati.length; }).slice(0, 3);
      return r;
    }
    if (!forti.length) {
      // Una proposta ha senso solo se non è a pari merito con un'altra.
      if (candidati.length && candidati[0].punteggio >= SOGLIE.proposta && !(candidati[1] && candidati[1].punteggio === candidati[0].punteggio)) {
        return risultato('proposta', [{ id: candidati[0].id, origine: 'proposta' }]);
      }
      return risultato('dubbio', [], ['nessuna']);
    }

    // Per ogni dimensione si tiene la migliore. Un'altra situazione della stessa dimensione si tiene anche lei se ha un
    // segnale forte tutto suo (l'attività ha coperto due cose: un backup e una formattazione); se invece è vicina alla
    // prima senza prove proprie, la dimensione è ambigua e non si associa. Dimensioni diverse non si escludono.
    const perDimensione = {};
    candidati.forEach(function (c) { (perDimensione[c.mappa + '|' + c.dimensione] = perDimensione[c.mappa + '|' + c.dimensione] || []).push(c); });
    const nette = [];
    let ambigue = 0;
    Object.keys(perDimensione).forEach(function (k) {
      const l = perDimensione[k];
      if (l[0].punteggio < SOGLIE.automatica) return;
      const top = l[0];
      const proprie = l.slice(1).filter(function (c) {
        return c.punteggio >= SOGLIE.automatica && c.forti.some(function (t) { return top.forti.indexOf(t) === -1; });
      });
      const vicine = l.slice(1).filter(function (c) { return proprie.indexOf(c) === -1 && top.punteggio - c.punteggio < SOGLIE.margine; });
      if (vicine.length) { ambigue++; return; }
      nette.push(top);
      proprie.forEach(function (c) { nette.push(c); });
    });
    if (!nette.length) return risultato('dubbio', [], ['ambigua']);
    nette.sort(function (x, y) { return y.punteggio - x.punteggio; });
    // Ogni parola dello studente vale per una sola situazione: dopo la migliore, un'altra si tiene solo se ha un segnale
    // forte fatto di parole non ancora usate («quadro trifase del condominio» è un quadro, non anche cavi condominiali).
    const usate = {};
    const scelti = [];
    nette.forEach(function (c) {
      if (scelti.length >= SOGLIE.maxSituazioni) return;
      const libere = c.parole.filter(function (p) { return p.every(function (i) { return !usate[i]; }); });
      if (scelti.length && !libere.length) return;
      scelti.push(c);
      c.parole.forEach(function (p) { p.forEach(function (i) { usate[i] = true; }); });
    });
    const motivi = [];
    scelti.forEach(function (c) { controlli(indice.perId[c.id], a).forEach(function (x) { if (motivi.indexOf(x) === -1) motivi.push(x); }); });
    if (motivi.length) return risultato('dubbio', scelti.map(function (c) { return { id: c.id, origine: 'automatica' }; }), motivi);
    const r = risultato('automatica', scelti.map(function (c) { return { id: c.id, origine: 'automatica' }; }));
    if (ambigue) r.note = ['in_parte_ambigua'];
    return r;
  }

  // Per il docente: quando aggancia un caso dubbio a una situazione, le parole del testo che il lessico di quella
  // situazione non conosce ancora, da proporre come lessico nuovo (il docente le accetta o le scarta).
  function paroleNuove(testo, indice, id) {
    const x = indice.perId[id];
    if (!x) return [];
    const termini = x.forte.concat(x.debole, x.generico);
    const w = parole(testo);
    // Parole già coperte da un termine di più parole trovato nel testo («settat* * ip» copre «settato» e «ip»).
    const coperte = {};
    termini.forEach(function (t) { if (t.parti.length > 1) (posizioni(t, w) || []).forEach(function (i) { coperte[i] = true; }); });
    const viste = {};
    return w.filter(function (p, i) {
      if (p.length < 3 || /^\d+$/.test(p) || VUOTE.indexOf(p) !== -1 || viste[p] || coperte[i]) return false;
      viste[p] = true;
      return !termini.some(function (t) { return t.parti.length === 1 && combacia(t.parti[0], p); });
    });
  }

  // Per il docente: aggiunge termini al lessico del CFP e restituisce un nuovo oggetto (quello di partenza non cambia).
  // tipo: forte, debole, generico o escludi. I doppioni si ignorano.
  function aggiungiLessico(aggiunte, id, tipo, termini) {
    const out = JSON.parse(JSON.stringify(aggiunte && typeof aggiunte === 'object' ? aggiunte : {}));
    if (!id || TIPI.indexOf(tipo) === -1) return out;
    const voce = out[id] = out[id] || {};
    const l = voce[tipo] = Array.isArray(voce[tipo]) ? voce[tipo] : [];
    (Array.isArray(termini) ? termini : [termini]).forEach(function (t) {
      const x = typeof t === 'string' ? t.trim().toLowerCase() : '';
      if (x && parole(x).length && l.indexOf(x) === -1) l.push(x);
    });
    return out;
  }

  // Controlli sul lessico del CFP: situazioni esistenti nelle mappe dell'indice, tipi ammessi, termini non vuoti.
  function verificaAggiunte(aggiunte, indice) {
    const errori = [];
    if (!aggiunte || typeof aggiunte !== 'object' || Array.isArray(aggiunte)) return ['struttura'];
    Object.keys(aggiunte).forEach(function (id) {
      if (!indice.perId[id]) errori.push(id + ': situazione inesistente');
      const v = aggiunte[id] || {};
      Object.keys(v).forEach(function (tipo) {
        if (TIPI.indexOf(tipo) === -1) errori.push(id + ': tipo ' + tipo);
        else if (!Array.isArray(v[tipo]) || v[tipo].some(function (t) { return typeof t !== 'string' || !parole(t).length; })) errori.push(id + ': termini ' + tipo);
      });
    });
    return errori;
  }

  // Quadro SST di uno studente: per ogni situazione delle mappe, se è dichiarata, documentata, osservata, e da quali attività.
  // È la scheda in formato FVG per l'area docenti e la base per bilancio e curriculum.
  // attivita: [{ id, fatto, luogo, anno, foto, file, scelte, sst, prova, osservate }] (il formato del portfolio, più):
  //   sst       l'esito di associa() già salvato; se manca si calcola dal testo («fatto» o «testo»);
  //   prova     true se l'attività ha una prova; se manca vale la presenza di foto o file;
  //   osservate gli id delle situazioni che il docente ha osservato in questa attività (atto del docente).
  // Regole: «dichiarata» solo con esito scelta o automatica; le proposte senza risposta e i casi dubbi non contano e
  // finiscono in «proposte» e «dubbi»; «documentata» = dichiarata in almeno un'attività con prova; «osservata» solo se il
  // docente l'ha segnata. Nessuna regola deduce l'osservazione dall'associazione: associare non è validare.
  function quadro(attivita, indice) {
    const stato = {};
    indice.elenco.forEach(function (x) { stato[x.sit.id] = { dichiarata: false, documentata: false, osservata: false, attivita: [] }; });
    const dubbi = [];
    const proposte = [];
    (Array.isArray(attivita) ? attivita : []).forEach(function (att, n) {
      const a = att || {};
      const id = a.id || 'attivita-' + (n + 1);
      const r = a.sst && a.sst.esito ? a.sst : associa({ testo: a.fatto || a.testo, luogo: a.luogo, anno: a.anno, scelte: a.scelte }, indice);
      const prova = typeof a.prova === 'boolean' ? a.prova : !!((a.foto && a.foto.length) || (a.file && a.file.length));
      const sit = (r.situazioni || []).map(function (x) { return x.id; }).filter(function (x) { return stato[x]; });
      if (r.esito === 'scelta' || r.esito === 'automatica') {
        sit.forEach(function (x) {
          const s = stato[x];
          s.dichiarata = true;
          if (prova) s.documentata = true;
          if (s.attivita.indexOf(id) === -1) s.attivita.push(id);
        });
      } else if (r.esito === 'proposta') {
        proposte.push({ attivita: id, situazione: sit[0] || null });
      } else {
        dubbi.push({ attivita: id, motivi: r.motivi || [], situazioni: sit, candidati: (r.candidati || []).map(function (c) { return c.id; }) });
      }
      (Array.isArray(a.osservate) ? a.osservate : []).forEach(function (x) {
        if (!stato[x]) return;
        stato[x].osservata = true;
        if (stato[x].attivita.indexOf(id) === -1) stato[x].attivita.push(id);
      });
    });

    const LIVELLI = ['dichiarata', 'documentata', 'osservata'];
    function vuoto() { return { situazioni: 0, dichiarata: 0, documentata: 0, osservata: 0 }; }
    function conta(t, s) { t.situazioni++; LIVELLI.forEach(function (l) { if (s[l]) t[l]++; }); }
    const competenze = {};
    const mappe = [];
    indice.elenco.forEach(function (x) {
      let m = mappe.find(function (y) { return y.id === x.mappa.id; });
      if (!m) {
        m = { id: x.mappa.id, titolo: x.mappa.titolo, tipo: x.mappa.tipo || 'tecnica', eqf: x.mappa.eqf, soglia: x.mappa.soglia === undefined ? null : x.mappa.soglia, totale: vuoto(),
          dimensioni: (x.mappa.dimensioni || []).map(function (d) { return { id: d.id, numero: d.numero, titolo: d.titolo, totale: vuoto(), gradoMassimo: { dichiarata: null, documentata: null, osservata: null }, situazioni: [] }; }) };
        mappe.push(m);
      }
      const s = stato[x.sit.id];
      const d = m.dimensioni.find(function (y) { return y.id === x.sit.dimensione; });
      const voce = { id: x.sit.id, codice: x.sit.codice, grado: x.sit.grado, origine: x.sit.origine, competenza: x.sit.competenza, docente: x.sit.docente,
        titolo: x.sit.titolo || null, indicatori: x.sit.indicatori || [],
        dichiarata: s.dichiarata, documentata: s.documentata, osservata: s.osservata,
        stato: s.osservata ? 'osservata' : s.documentata ? 'documentata' : s.dichiarata ? 'dichiarata' : null, attivita: s.attivita };
      if (d) {
        d.situazioni.push(voce);
        conta(d.totale, s);
        LIVELLI.forEach(function (l) { if (s[l] && (d.gradoMassimo[l] === null || x.sit.grado > d.gradoMassimo[l])) d.gradoMassimo[l] = x.sit.grado; });
      }
      conta(m.totale, s);
      conta(competenze[x.sit.competenza] = competenze[x.sit.competenza] || vuoto(), s);
    });
    mappe.forEach(function (m) { m.dimensioni.forEach(function (d) { d.situazioni.sort(function (a, b) { return a.grado - b.grado || a.id.localeCompare(b.id); }); }); });
    return { mappe: mappe, competenze: competenze, dubbi: dubbi, proposte: proposte };
  }

  // Controlli sui contenuti di una mappa (usati dai test): campi obbligatori, id unici, competenze esistenti, lessico presente.
  function verificaMappa(m, competenze) {
    const errori = [];
    if (!m || !m.id || !m.eqf || !Array.isArray(m.dimensioni) || !Array.isArray(m.situazioni)) return ['struttura'];
    // Le mappe trasversali non hanno ADA: la competenza è sganciata da un processo di lavoro (documento regionale, Parte II).
    if (!m.fonte || !m.fonte.sst || !Array.isArray(m.fonte.ada) || (m.tipo !== 'trasversale' && !m.fonte.ada.length)) errori.push('fonte');
    const dim = m.dimensioni.map(function (d) { return d.id; });
    const ids = {};
    m.situazioni.forEach(function (s) {
      const dove = s.id || '(senza id)';
      if (!s.id || ids[s.id]) errori.push(dove + ': id mancante o doppio');
      ids[s.id] = true;
      if (dim.indexOf(s.dimensione) === -1) errori.push(dove + ': dimensione');
      if (['FVG', 'CFP', 'RL'].indexOf(s.origine) === -1) errori.push(dove + ': origine');
      if (!s.codice || typeof s.grado !== 'number') errori.push(dove + ': codice o grado');
      if (!s.docente || !s.studente) errori.push(dove + ': testi');
      if (s.studente && s.studente.length > 90) errori.push(dove + ': testo studente troppo lungo');
      if (competenze && !competenze.esiste(s.competenza)) errori.push(dove + ': competenza');
      if (!s.lessico || !((s.lessico.forte && s.lessico.forte.length) || (s.lessico.generico && s.lessico.generico.length))) errori.push(dove + ': lessico');
      if (s.lessico && Object.keys(s.lessico).some(function (t) { return TIPI.indexOf(t) === -1; })) errori.push(dove + ': tipo di lessico');
      if (s.contesti && s.contesti.some(function (c) { return LUOGHI.indexOf(c) === -1; })) errori.push(dove + ': contesti');
      if (s.indicatori !== undefined && (!Array.isArray(s.indicatori) || !s.indicatori.length || s.indicatori.some(function (t) { return typeof t !== 'string' || !t.trim(); }))) errori.push(dove + ': indicatori');
      if (m.tipo === 'trasversale' && !s.indicatori) errori.push(dove + ': indicatori');
    });
    return errori;
  }

  const SITUAZIONI = { SOGLIE: SOGLIE, parole: parole, compila: compila, punteggi: punteggi, associa: associa, paroleNuove: paroleNuove,
    aggiungiLessico: aggiungiLessico, verificaAggiunte: verificaAggiunte, quadro: quadro, verificaMappa: verificaMappa, eqfAtteso: eqfAtteso };
  if (typeof module !== 'undefined' && module.exports) module.exports = SITUAZIONI;
  else radice.BC_SITUAZIONI = SITUAZIONI;
})(typeof window !== 'undefined' ? window : globalThis);
