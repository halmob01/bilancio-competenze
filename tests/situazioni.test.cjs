'use strict';
// Motore delle situazioni (js/situazioni.js) e prima mappa: SST-ICT-05 (Informatica).
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/situazioni.js');
const MAPPA = require('../js/contenuti/sst-ict-05.js');
const C = require('../js/competenze.js');
const { valuta, riepilogo } = require('../strumenti/prova-mappa.cjs');
const FRASI = require('./dati/frasi-informatica.json');

test('la mappa SST-ICT-05 è completa: fonte, dimensioni, situazioni, competenze del catalogo, lessico', () => {
  assert.deepEqual(S.verificaMappa(MAPPA, C), []);
  assert.equal(MAPPA.eqf, 3);
  assert.deepEqual(MAPPA.fonte.ada, ['ADA.16.239.782']);
  assert.deepEqual(MAPPA.dimensioni.map((d) => d.numero), [1, 2, 3, 4]);
  // Le situazioni FVG sono quelle della scheda: 1.1-1.4, 2.1-2.3, 3.1-3.3, 4.1-4.3
  assert.deepEqual(MAPPA.situazioni.filter((s) => s.origine === 'FVG').map((s) => s.codice),
    ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '4.1', '4.2', '4.3']);
  // Le aggiunte del CFP sono dichiarate come tali e citano l'Allegato B2
  MAPPA.situazioni.filter((s) => s.origine === 'CFP').forEach((s) => assert.match(s.docente, /Allegato B2/));
  // Tutte le competenze stanno sulla stessa ADA della figura
  MAPPA.situazioni.forEach((s) => assert.ok(['inf-installare', 'inf-manutenzione'].includes(s.competenza), s.id));
  assert.equal(MAPPA.soglia, null, 'la soglia di autonomia va letta sulla scheda originale, non inventata');
});

test('verificaMappa trova gli errori di contenuto', () => {
  const rotta = JSON.parse(JSON.stringify(MAPPA));
  rotta.situazioni[0].competenza = 'inventata';
  rotta.situazioni[1].id = rotta.situazioni[2].id;
  rotta.situazioni[3].lessico.forte = [];
  rotta.situazioni[4].dimensione = 'nessuna';
  const e = S.verificaMappa(rotta, C).join(' | ');
  ['competenza', 'doppio', 'lessico', 'dimensione'].forEach((x) => assert.match(e, new RegExp(x)));
});

test('il testo si normalizza: maiuscole, accenti, apostrofi', () => {
  assert.deepEqual(S.parole("Ho configurato l'IP. Perché? Città!"), ['ho', 'configurato', 'l', 'ip', 'perche', 'citta']);
});

test('frasi già presenti nella repo: nessuna associazione automatica sbagliata', () => {
  const righe = valuta(FRASI.filter((f) => f.tipo === 'repo'), [MAPPA]);
  const r = riepilogo(righe);
  assert.equal(r.sbagliata || 0, 0, JSON.stringify(righe.filter((x) => x.giudizio === 'sbagliata').map((x) => x.frase.testo)));
  assert.ok((r.giusta || 0) >= 15);
});

test('frasi scritte per la prova: al massimo un errore automatico (caso noto: montare la RAM in assemblaggio)', () => {
  const righe = valuta(FRASI.filter((f) => f.tipo === 'sintetica'), [MAPPA]);
  assert.ok((riepilogo(righe).sbagliata || 0) <= 1);
});

test('casi dubbi: niente testo, fuori mappa, pari merito, contrasto con la scelta', () => {
  const ind = S.compila([MAPPA]);
  assert.deepEqual(S.associa({ testo: '  ' }, ind).motivi, ['vuota']);
  assert.equal(S.associa({ testo: 'Ho fatto le fotocopie.' }, ind).esito, 'dubbio');
  // Tre situazioni a pari merito: niente proposta
  assert.equal(S.associa({ testo: 'prime configurazioni di rete' }, ind).esito, 'dubbio');
  // Scelta dello studente sostenuta dal testo: resta sua
  const ok = S.associa({ testo: 'Ho configurato la stampante di rete', scelte: ['ict05-3.1'] }, ind);
  assert.equal(ok.esito, 'scelta'); assert.equal(ok.situazioni[0].origine, 'studente');
  // Scelta che il testo non sostiene, mentre indica con forza un'altra situazione: dubbio
  const no = S.associa({ testo: 'Ho crimpato i cavi di rete', scelte: ['ict05-2.2'] }, ind);
  assert.equal(no.esito, 'dubbio'); assert.deepEqual(no.motivi, ['contrasto']);
  // Scelta senza testo: si rispetta
  assert.equal(S.associa({ testo: '', scelte: ['ict05-2.2'] }, ind).esito, 'scelta');
  // Id inesistenti nella scelta si ignorano
  assert.equal(S.associa({ testo: 'Ho crimpato i cavi', scelte: ['inventata'] }, ind).esito, 'automatica');
});

test('segnale debole: proposta, che lo studente conferma con un tocco', () => {
  const ind = S.compila([MAPPA]);
  const r = S.associa({ testo: 'installato l\'antivirus su tutti i pc' }, ind);
  assert.equal(r.esito, 'proposta'); assert.equal(r.situazioni[0].origine, 'proposta');
});

test('due cose diverse nella stessa attività: si associano entrambe', () => {
  const ind = S.compila([MAPPA]);
  const r = S.associa({ testo: 'Prima di modificare la rete faccio una copia di sicurezza e dopo provo che tutto funzioni.' }, ind);
  assert.deepEqual(r.situazioni.map((x) => x.id).sort(), ['ict05-1.3', 'ict05-4.2']);
});

test('controlli di contesto e di livello', () => {
  const finta = JSON.parse(JSON.stringify(MAPPA));
  finta.id = 'SST-FINTA'; finta.eqf = 4;
  finta.situazioni = [Object.assign({}, MAPPA.situazioni.find((s) => s.id === 'ict05-c3'), { id: 'finta-1', contesti: ['tirocinio'] })];
  const ind = S.compila([finta]);
  assert.deepEqual(S.associa({ testo: 'Ho crimpato i cavi', luogo: 'scuola', anno: 'anno4' }, ind).motivi, ['contesto']);
  assert.deepEqual(S.associa({ testo: 'Ho crimpato i cavi', luogo: 'tirocinio', anno: 'anno2' }, ind).motivi, ['livello']);
  assert.equal(S.associa({ testo: 'Ho crimpato i cavi', luogo: 'tirocinio', anno: 'anno4' }, ind).esito, 'automatica');
});

test('per il docente: le parole nuove da proporre al lessico quando aggancia un caso dubbio', () => {
  const ind = S.compila([MAPPA]);
  const p = S.paroleNuove('Ho settato l\'ip del pc a mano', ind, 'ict05-3.1');
  assert.ok(p.includes('settato') && p.includes('mano'));
  assert.ok(!p.includes('ho') && !p.includes('del'), 'niente parole vuote');
  assert.deepEqual(S.paroleNuove('x', ind, 'inventata'), []);
});

test('il motore non tocca il DOM e non fa richieste di rete', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  ['js/situazioni.js', 'js/contenuti/sst-ict-05.js'].forEach((f) => {
    const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.ok(!/document\.|fetch\(|XMLHttpRequest|innerHTML/.test(t), f);
  });
});

// ---------- Elettrico ed Estetica ----------
const { perIndirizzo, INDIRIZZI } = require('../strumenti/prova-mappa.cjs');

test('tutte le mappe sono complete e agganciate a competenze del catalogo e a un\'ADA', () => {
  Object.keys(INDIRIZZI).forEach((ind) => perIndirizzo(ind).mappe.forEach((m) => {
    assert.deepEqual(S.verificaMappa(m, C), [], m.id);
    assert.equal(m.indirizzo, ind, m.id);
    assert.match(m.fonte.url, /^https:\/\/www\.regione\.fvg\.it\//, m.id);
    assert.ok(m.fonte.ada.every((a) => /^ADA\.\d+\.\d+\.\d+$/.test(a)), m.id);
  }));
  const el = require('../js/contenuti/sst-imp-03.js');
  assert.deepEqual(el.fonte.ada, ['ADA.7.56.165']);
  assert.deepEqual(Array.from(new Set(el.situazioni.map((s) => s.competenza))).sort(), ['el-civili', 'el-verifiche']);
  assert.equal(el.situazioni.filter((s) => s.origine === 'FVG').length, 19, 'SST-IMP-03: 4 + 5 + 4 + 2 + 4 situazioni');
  ['sst-ben-13.js', 'sst-ben-14.js'].forEach((f) => {
    const m = require('../js/contenuti/' + f);
    assert.deepEqual(m.fonte.ada, ['ADA.24.137.406']);
    assert.ok(m.situazioni.every((s) => s.competenza === 'est-trattamenti' && s.origine === 'FVG'), f);
  });
  // Gli id delle situazioni non si ripetono fra mappe diverse
  const ids = Object.keys(INDIRIZZI).flatMap((ind) => perIndirizzo(ind).mappe.flatMap((m) => m.situazioni.map((s) => s.id)));
  assert.equal(new Set(ids).size, ids.length);
});

test('frasi già nella repo, per ogni indirizzo: nessuna associazione automatica sbagliata', () => {
  Object.keys(INDIRIZZI).forEach((ind) => {
    const x = perIndirizzo(ind);
    const righe = valuta(x.frasi.filter((f) => f.tipo === 'repo'), x.mappe);
    assert.equal(riepilogo(righe).sbagliata || 0, 0, ind + ': ' + JSON.stringify(righe.filter((r) => r.giudizio === 'sbagliata').map((r) => r.frase.testo)));
  });
});

test('nome generico del servizio: vale solo se non c\'è una situazione più precisa nella stessa dimensione', () => {
  const ind = S.compila([require('../js/contenuti/sst-ben-13.js')]);
  assert.deepEqual(S.associa({ testo: 'Ho fatto una pedicure' }, ind).situazioni.map((x) => x.id), ['ben13-2.1']);
  assert.deepEqual(S.associa({ testo: 'pedicure con il micromotore e le frese' }, ind).situazioni.map((x) => x.id), ['ben13-2.4']);
  assert.deepEqual(S.associa({ testo: 'ceretta all\'inguine e al baffetto' }, ind).situazioni.map((x) => x.id), ['ben13-4.2']);
});

test('ogni parola dello studente vale per una sola situazione', () => {
  const ind = S.compila([require('../js/contenuti/sst-imp-03.js')]);
  assert.deepEqual(S.associa({ testo: 'quadro trifase del condominio' }, ind).situazioni.map((x) => x.id), ['imp03-4.2']);
  assert.deepEqual(S.associa({ testo: 'luce della cantina con la plafoniera stagna' }, ind).situazioni.map((x) => x.id), ['imp03-3.4']);
});

// ---------- Negazioni, lessico del CFP, quadro SST ----------
const IMP = require('../js/contenuti/sst-imp-03.js');
const BEN = [require('../js/contenuti/sst-ben-13.js'), require('../js/contenuti/sst-ben-14.js')];
const ids = (r) => r.situazioni.map((x) => x.id);

test('negazione: chi dice di non averlo fatto va al docente, con le situazioni negate come indizio', () => {
  const ind = S.compila([MAPPA]);
  ['non ho ancora installato windows', 'non sono riuscito a configurare il router', 'non ho mai fatto il backup'].forEach((t) => {
    const r = S.associa({ testo: t }, ind);
    assert.equal(r.esito, 'dubbio', t);
    assert.deepEqual(r.motivi, ['negazione'], t);
    assert.ok(r.candidati.length, t);
  });
  assert.equal(S.associa({ testo: 'non ho fatto la ceretta, ho solo guardato' }, S.compila(BEN)).motivi[0], 'negazione');
  assert.equal(S.associa({ testo: 'non ho usato il tester' }, S.compila([IMP])).motivi[0], 'negazione');
});

test('negazione: non copre oltre la frase, le congiunzioni e i guasti descritti dal lessico', () => {
  const ind = S.compila([MAPPA]);
  // «ma» chiude la negazione: il backup non c'è stato, la formattazione sì
  assert.deepEqual(ids(S.associa({ testo: 'non ho mai fatto il backup ma ho formattato il pc' }, ind)), ['ict05-1.1']);
  // «non funzion*» è un termine del lessico: descrive un guasto, non nega quel che segue
  assert.equal(S.associa({ testo: 'la rete non funzionava, ho risolto il problema' }, ind).esito, 'automatica');
  assert.ok(ids(S.associa({ testo: 'il pc non si accendeva: ho sostituito l\'alimentatore' }, ind)).length);
  // dopo «che» la negazione descrive uno stato: è una verifica
  assert.deepEqual(ids(S.associa({ testo: 'ho controllato che non ci fosse tensione con il tester' }, S.compila([IMP]))), ['imp03-c1']);
});

test('le frasi di prova non cambiano esito con la gestione delle negazioni', () => {
  // Nessuna frase di prova contiene una negazione che nega l'attività: il resoconto deve restare quello del pilota.
  Object.keys(INDIRIZZI).forEach((ind) => {
    const x = perIndirizzo(ind);
    valuta(x.frasi, x.mappe).forEach((r) => assert.ok(!r.esito.motivi.includes('negazione'), ind + ': ' + r.frase.testo));
  });
});

test('lessico del CFP: si aggiunge dal docente senza toccare la mappa', () => {
  const vuote = S.compila([MAPPA]);
  assert.equal(S.associa({ testo: 'settato l\'ip del pc a mano' }, vuote).esito, 'dubbio');
  const prima = {};
  let ag = S.aggiungiLessico(prima, 'ict05-3.1', 'forte', ['Settat* * IP', 'settat* * ip', '  ']);
  ag = S.aggiungiLessico(ag, 'ict05-4.1', 'escludi', 'stampat*');
  assert.deepEqual(prima, {}, 'l\'oggetto di partenza non cambia');
  assert.deepEqual(ag['ict05-3.1'].forte, ['settat* * ip'], 'minuscole, niente doppioni né termini vuoti');
  const ind = S.compila([MAPPA], ag);
  assert.deepEqual(S.verificaAggiunte(ag, ind), []);
  assert.deepEqual(ids(S.associa({ testo: 'settato l\'ip del pc a mano' }, ind)), ['ict05-3.1']);
  // «escludi»: un errore noto del pilota (la parola «documenti») si corregge senza togliere il termine dalla mappa
  assert.deepEqual(ids(S.associa({ testo: 'ho stampato i documenti per la segretaria' }, vuote)), ['ict05-4.1']);
  assert.ok(!ids(S.associa({ testo: 'ho stampato i documenti per la segretaria' }, ind)).includes('ict05-4.1'));
  assert.ok(!S.paroleNuove('settato l\'ip del pc a mano', ind, 'ict05-3.1').includes('settato'), 'parole già aggiunte non si ripropongono');
  // la mappa originale è intatta
  assert.ok(!MAPPA.situazioni.find((s) => s.id === 'ict05-3.1').lessico.forte.includes('settat* * ip'));
});

test('lessico del CFP: controlli', () => {
  const ind = S.compila([MAPPA]);
  assert.deepEqual(S.verificaAggiunte([], ind), ['struttura']);
  const e = S.verificaAggiunte({ 'inventata': { forte: ['x'] }, 'ict05-1.1': { forte: [''], strano: ['x'] } }, ind);
  assert.ok(e.includes('inventata: situazione inesistente'));
  assert.ok(e.includes('ict05-1.1: termini forte'));
  assert.ok(e.includes('ict05-1.1: tipo strano'));
  assert.deepEqual(S.aggiungiLessico({}, 'ict05-1.1', 'sbagliato', ['x']), {});
});

test('quadro SST: dichiarata, documentata, osservata, e i casi che restano fuori', () => {
  const ind = S.compila([MAPPA]);
  const q = S.quadro([
    { id: 'a1', fatto: 'Ho installato windows 11 su un pc nuovo', luogo: 'scuola', foto: ['f1'] },
    { id: 'a2', fatto: 'Ho configurato il router di casa', luogo: 'fuori', osservate: ['ict05-3.2'] },
    { id: 'a3', fatto: 'non ho fatto il backup' },
    { id: 'a4', fatto: 'ho aiutato' },
    { id: 'a5', fatto: 'qualcosa', sst: { esito: 'scelta', situazioni: [{ id: 'ict05-4.1', origine: 'studente' }] }, prova: true }
  ], ind);
  const voce = (id) => q.mappe[0].dimensioni.flatMap((d) => d.situazioni).find((s) => s.id === id);
  assert.equal(voce('ict05-1.1').stato, 'documentata');
  assert.deepEqual(voce('ict05-1.1').attivita, ['a1']);
  assert.equal(voce('ict05-3.2').stato, 'osservata');
  assert.equal(voce('ict05-3.2').documentata, false, 'l\'osservazione non inventa una prova');
  assert.equal(voce('ict05-4.1').stato, 'documentata', 'esito già salvato: non si ricalcola');
  assert.equal(voce('ict05-1.3').stato, null, 'una negazione non dichiara niente');
  assert.deepEqual(q.dubbi.map((d) => [d.attivita, d.motivi[0]]), [['a3', 'negazione'], ['a4', 'nessuna']]);
  const sistemi = q.mappe[0].dimensioni.find((d) => d.id === 'sistemi');
  assert.equal(sistemi.gradoMassimo.documentata, 1);
  assert.equal(sistemi.gradoMassimo.osservata, null);
  assert.deepEqual(sistemi.situazioni.map((s) => s.grado), sistemi.situazioni.map((s) => s.grado).slice().sort((a, b) => a - b), 'in ordine di grado, come nella scheda');
  // per competenza lombarda: le situazioni della mappa sono tutte contate una volta
  const tot = Object.values(q.competenze).reduce((n, c) => n + c.situazioni, 0);
  assert.equal(tot, MAPPA.situazioni.length);
  assert.equal(q.competenze['inf-installare'].osservata, 1);
  assert.equal(q.mappe[0].soglia, null, 'la soglia resta quella della mappa (da verificare sulle schede)');
});

test('quadro SST: le proposte senza risposta non contano', () => {
  const ind = S.compila([MAPPA]);
  const testo = 'configurato il dns e il gateway'; // frase del pilota con esito «proposta»
  const r = S.associa({ testo }, ind);
  assert.equal(r.esito, 'proposta');
  const q = S.quadro([{ id: 'p', fatto: testo }], ind);
  assert.deepEqual(q.proposte, [{ attivita: 'p', situazione: r.situazioni[0].id }]);
  assert.equal(q.mappe[0].totale.dichiarata, 0);
  // confermata dallo studente diventa una scelta e conta
  const q2 = S.quadro([{ id: 'p', fatto: testo, scelte: [r.situazioni[0].id] }], ind);
  assert.equal(q2.mappe[0].totale.dichiarata, 1);
  assert.deepEqual(S.quadro(null, ind).dubbi, []);
});

// ---------- Trasversali della sperimentazione regionale (metodo FVG) ----------
const TEAM = require('../js/contenuti/sst-tr-team-3.js');

test('costrutti trasversali regionali: solo per le classi in sperimentazione, al livello dell\'anno', () => {
  assert.equal(C.COSTRUTTI_TRASVERSALI.competenze.length, 10, 'cinque costrutti, III e IV livello');
  C.COSTRUTTI_TRASVERSALI.competenze.forEach((x) => assert.ok(C.esiste(x.id) && [3, 4].includes(x.eqf) && x.semplice && x.ufficiale, x.id));
  assert.equal(C.trasversaliPer('anno1').quadro, 'accordo-2019');
  assert.deepEqual(C.trasversaliPer('anno2', { filiera: false }).competenze, C.TRASVERSALI);
  const f = C.trasversaliPer('anno2', { filiera: true });
  assert.equal(f.quadro, 'filiera-rl');
  assert.ok(f.competenze.length === 5 && f.competenze.every((x) => x.eqf === 3));
  assert.ok(C.trasversaliPer('anno4', { filiera: true }).competenze.every((x) => x.eqf === 4));
  // i costrutti non entrano nell'interfaccia dello studente finché la classe non è segnata
  assert.ok(!C.gruppiPer('informatica', 'anno1').some((g) => g.competenze.some((x) => /^tf\d-/.test(x.id))));
});

test('mappa team work III: completa, senza ADA, con gli indicatori regionali', () => {
  assert.deepEqual(S.verificaMappa(TEAM, C), []);
  assert.equal(TEAM.tipo, 'trasversale');
  assert.deepEqual(TEAM.fonte.ada, []);
  assert.equal(TEAM.situazioni.length, 8, 'le otto casistiche del documento regionale');
  assert.ok(TEAM.situazioni.every((s) => s.competenza === 'tf3-team' && s.origine === 'RL' && s.indicatori.length));
  assert.equal(C.trova('tf3-team').eqf, TEAM.eqf);
  // una mappa trasversale senza indicatori non passa
  const senza = JSON.parse(JSON.stringify(TEAM));
  delete senza.situazioni[0].indicatori;
  assert.ok(S.verificaMappa(senza, C).includes('tw3-intervento: indicatori'));
  // una mappa tecnica senza ADA continua a non passare
  const tecnica = Object.assign({}, MAPPA, { fonte: Object.assign({}, MAPPA.fonte, { ada: [] }) });
  assert.ok(S.verificaMappa(tecnica, C).includes('fonte'));
});

test('mappa team work III: frasi di esempio', () => {
  const ind = S.compila([TEAM]);
  const casi = [
    ['quando non capivo come collegare il quadro ho chiesto aiuto al tutor', 'tw3-aiuto'],
    ['abbiamo diviso i compiti e ho finito la mia parte in tempo', 'tw3-compiti'],
    ['ho partecipato alla riunione del mattino con il capo', 'tw3-riunioni'],
    ['ho caricato la relazione nella cartella condivisa su Teams', 'tw3-piattaforma'],
    ['ho letto il manuale della stampante per capire come configurarla', 'tw3-raccolta'],
    ['nella discussione ho detto la mia aspettando il mio turno', 'tw3-intervento'],
    ['ho trattato con rispetto un compagno anche se non ero d\'accordo', 'tw3-rispetto'],
    ['ho scelto le informazioni utili dalle fonti affidabili', 'tw3-selezione']
  ];
  casi.forEach(([t, id]) => assert.deepEqual(ids(S.associa({ testo: t }, ind)), [id], t));
  assert.equal(S.associa({ testo: 'ho lavorato in gruppo' }, ind).esito, 'dubbio', 'troppo vaga: al docente');
  assert.deepEqual(S.associa({ testo: 'non ho chiesto aiuto e ho sbagliato' }, ind).motivi, ['negazione']);
});

test('quadro del team work: indicatori per il docente, osservazione solo sua', () => {
  const ind = S.compila([TEAM]);
  const q = S.quadro([
    { id: 'd1', fatto: 'ho chiesto aiuto al tutor quando non capivo il compito' },
    { id: 'd2', fatto: 'riunione di reparto', osservate: ['tw3-riunioni'] }
  ], ind);
  assert.equal(q.mappe[0].tipo, 'trasversale');
  const voci = q.mappe[0].dimensioni.flatMap((d) => d.situazioni);
  const aiuto = voci.find((v) => v.id === 'tw3-aiuto');
  assert.equal(aiuto.stato, 'dichiarata');
  assert.equal(aiuto.indicatori.length, 4);
  assert.equal(aiuto.titolo, 'Richiesta di aiuto');
  assert.equal(voci.find((v) => v.id === 'tw3-riunioni').stato, 'osservata');
  assert.equal(q.competenze['tf3-team'].situazioni, 8);
});

test('la mappa trasversale non tocca il DOM e non fa richieste di rete', () => {
  const t = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js/contenuti/sst-tr-team-3.js'), 'utf8');
  assert.ok(!/document\.|fetch\(|XMLHttpRequest|innerHTML/.test(t));
});
