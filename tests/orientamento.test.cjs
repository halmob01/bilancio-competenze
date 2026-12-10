'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const O = require('../orientamento/js/orientamento.js');
const B = require('../js/bilancio.js');

test('lo stato si ripulisce: chiavi sconosciute, strade non valide, tetti', () => {
  const s = O.normalizza({ versione: 1, extra: 'x', profilo: { indirizzo: 'elettrico', anno: 'anno9' }, uscita: {
    piace: 'x'.repeat(5000), imparare: 7, attivita: ['a12345', 'a12345', 'sbagliato', 'a22222', 'a33333', 'a44444'],
    strade: [{ id: 'lavoro', perche: 'soldi' }, { id: 'lavoro', perche: 'doppia' }, { id: 'inventata' }, { id: 'its' }, { id: 'quinto' }],
    passi: [{ id: 'p1', cosa: 'Chiedere', entro: '2027-02-30x' }, { cosa: 'b' }, { cosa: 'c' }, { cosa: 'd' }] } });
  assert.deepEqual(s.profilo, { indirizzo: 'elettrico', anno: '' });
  assert.equal(s.uscita.piace.length, 2000); assert.equal(s.uscita.imparare, '');
  assert.deepEqual(s.uscita.attivita, ['a12345', 'a22222', 'a33333']);
  assert.deepEqual(s.uscita.strade.map((x) => x.id), ['lavoro', 'its'], 'max 2, nessun doppione, solo strade vere');
  assert.equal(s.uscita.passi.length, 3); assert.equal(s.uscita.passi[0].entro, '');
  assert.ok(s.uscita.passi.every((p) => p.id), 'ogni passo ha un id (serve all\'unione e al cestino)');
  assert.deepEqual(O.normalizza(null), O.statoVuoto());
  assert.deepEqual(O.normalizza(JSON.parse(JSON.stringify(s))), O.normalizza(s), 'normalizzare due volte non cambia niente');
});

test('la mappa dipende dal percorso: 3+1 oppure quattro anni (solo Informatica I e II nel 2026/27)', () => {
  assert.equal(O.eQuadriennale({ indirizzo: 'informatica', anno: 'anno1' }), true);
  assert.equal(O.eQuadriennale({ indirizzo: 'informatica', anno: 'anno2' }), true);
  assert.equal(O.eQuadriennale({ indirizzo: 'informatica', anno: 'anno3' }), false);
  assert.equal(O.eQuadriennale({ indirizzo: 'elettrico', anno: 'anno1' }), false);
  const classico = O.mappa({ indirizzo: 'elettrico', anno: 'anno3' });
  assert.deepEqual(classico.map((t) => t.id), ['anno1', 'apprendistato', 'anno2', 'anno3', 'qualifica']);
  const tutte = O.fermate(classico);
  assert.deepEqual(tutte.filter((t) => t.qui).map((t) => t.id), ['anno3'], 'una sola fermata è «Sei qui»');
  assert.deepEqual(new Set(tutte.map((t) => t.id)).size, tutte.length, 'nessun id doppio');
  // Dopo la qualifica: fermarsi e lavorare, oppure il quarto anno
  const qual = classico.find((t) => t.id === 'qualifica');
  assert.deepEqual(qual.rami.map((r) => r.tappe[0].id), ['lavoro', 'anno4']);
  // Dopo il diploma: lavoro, IFTS e poi ITS, quinto anno e maturità; dopo la maturità università o ITS
  const diploma = tutte.find((t) => t.id === 'diploma');
  assert.deepEqual(diploma.rami.map((r) => r.tappe.map((x) => x.id)), [['lavoro4'], ['ifts', 'its', 'its-universita'], ['quinto', 'maturita']]);
  assert.deepEqual(tutte.find((t) => t.id === 'maturita').rami.map((r) => r.tappe[0].strada), ['universita', 'its']);
  // L'apprendistato è una corsia durante il CFP e si dice che è un contratto di lavoro
  const corsia = tutte.find((t) => t.id === 'apprendistato');
  assert.equal(corsia.tipo, 'corsia'); assert.match(corsia.testo, /contratto di lavoro/); assert.match(O.strada('apprendistato').testo, /contratto di lavoro/);
  // A ogni fine percorso c'è una domanda da fare ai docenti
  tutte.filter((t) => t.tipo === 'traguardo').forEach((t) => assert.ok(t.domanda, t.id));
  assert.match(O.DOCENTI, /docenti/);
  // Nello schema su schermo largo ogni fermata ha un nome corto
  tutte.forEach((t) => assert.ok(t.breve && t.breve.length <= 22, 'nome corto: ' + t.id));
  // IFTS e ITS (anche dopo la maturità) hanno il link alla pagina della Regione con l'ultimo catalogo
  assert.deepEqual(tutte.filter((t) => t.catalogo).map((t) => t.id), ['ifts', 'its', 'its-maturita']);
  tutte.filter((t) => t.catalogo).forEach((t) => assert.match(t.catalogo.url, /^https:\/\/www\.regione\.lombardia\.it\//));
  const quad = O.mappa({ indirizzo: 'informatica', anno: 'anno2' });
  // DGR 2954/2024, All. B, punto 3: anche nel quadriennale di filiera la qualifica al terzo anno è garantita.
  assert.deepEqual(quad.map((t) => t.id), ['anni', 'apprendistato', 'anno3', 'qualifica']);
  assert.ok(quad[0].qui);
  assert.match(quad[3].testo, /quattro anni/);
  // Legge 99/2022, art. 1 c. 2: dal diploma professionale all'ITS si passa con il certificato IFTS.
  [classico, quad].forEach((m) => assert.match(O.fermate(m).find((t) => t.id === 'diploma').testo, /IFTS/));
  assert.match(O.strada('its').testo, /IFTS/);
  // Decreto 12550/2013, §4.6: crediti e anno di inserimento li decide la scuola che accoglie.
  assert.ok(!/riconoscono/.test(O.strada('scuola').testo) && /decide/.test(O.strada('scuola').testo));
  assert.ok(!O.fermate(quad).some((t) => t.strada === 'quarto'), 'chi fa quattro anni non ha «il quarto anno» come scelta');
  // Ogni strada segnabile sulla mappa esiste
  [classico, quad].forEach((m) => O.fermate(m).forEach((t) => assert.ok(!t.strada || O.strada(t.strada), t.id)));
});

test('le note non promettono scorciatoie a chi non è nella filiera, e le strade dipendono dal percorso', () => {
  assert.ok(!O.note({ indirizzo: 'elettrico', anno: 'anno3' }).some((n) => n.id === 'riforma'));
  const r = O.note({ indirizzo: 'informatica', anno: 'anno1' }).find((n) => n.id === 'riforma');
  // SETT 2025, par. III: in Lombardia l'accesso diretto a ITS ed Esame di Stato non rientra nella sperimentazione IeFP di filiera.
  assert.ok(r && /Chiedi ai docenti/.test(r.testo) && /non vale ancora/.test(r.testo), 'la riforma non promette scorciatoie oggi non attive');
  // DGR 2954/2024, All. B, punto 6: passaggi in ingresso nei quadriennali fino al secondo anno.
  assert.ok(O.note({ indirizzo: 'informatica', anno: 'anno1' }).some((n) => n.id === 'passaggi4'));
  assert.ok(!O.note({ indirizzo: 'elettrico', anno: 'anno1' }).some((n) => n.id === 'passaggi4'));
  assert.deepEqual(O.stradeDisponibili({ indirizzo: 'elettrico', anno: 'anno2' }).map((x) => x.id), ['apprendistato', 'lavoro', 'quarto', 'lavoro4', 'ifts', 'its', 'quinto', 'universita', 'nonso']);
  assert.deepEqual(O.stradeDisponibili({ indirizzo: 'informatica', anno: 'anno1' }).map((x) => x.id), ['apprendistato', 'lavoro', 'lavoro4', 'ifts', 'its', 'quinto', 'universita', 'nonso']);
  assert.deepEqual(O.stradeDisponibili({}).map((x) => x.id), O.stradeDisponibili({ indirizzo: 'estetica', anno: 'anno4' }).map((x) => x.id), 'senza profilo: la mappa 3+1');
  // «scuola» non è più sulla mappa, ma i documenti già salvati restano validi
  assert.deepEqual(O.normalizza({ uscita: { strade: [{ id: 'scuola', perche: 'x' }] } }).uscita.strade, [{ id: 'scuola', perche: 'x' }]);
});

test('avanzamento: stessa forma di bilancio e curriculum', () => {
  assert.deepEqual(O.avanzamento(null), { stati: new Array(9).fill('vuota'), complete: 0, totale: 9 }, 'tre passi di «Racconto il CFP» e sei di «Che cosa posso fare dopo»');
  const s = O.statoVuoto();
  s.profilo = { indirizzo: 'elettrico', anno: 'anno3' };
  s.uscita.piace = 'Mi piacciono i quadri'; s.uscita.attivita = ['a12345'];
  s.uscita.imparare = 'Gli schemi';
  s.uscita.strade = [{ id: 'quarto', perche: 'Voglio il diploma' }];
  s.uscita.passi = [{ id: 'p1', cosa: 'Chiedere al docente', con: '', entro: '' }];
  const a = O.avanzamento(s);
  assert.deepEqual([a.complete, a.totale], [6, 9], 'la parte «Che cosa posso fare dopo» è tutta completa, l\'altra no');
  s.uscita.strade = [{ id: 'nonso', perche: '' }];
  assert.equal(O.statoPasso(s, 'dove'), 'completa', '«Non lo so ancora» è una risposta valida');
  s.uscita.strade = [{ id: 'its', perche: '' }];
  assert.equal(O.statoPasso(s, 'dove'), 'in_corso');
});

test('il promemoria legge il bilancio senza modificarlo', () => {
  assert.deepEqual(O.promemoria(null, B), { soFare: [], devoImparare: [] });
  const b = B.statoVuoto();
  b.sofare.capire = { livello: 'solo', esempio: 'Leggo uno schema.', esperienze: [], come: '' };
  const copia = JSON.stringify(b);
  const pm = O.promemoria(b, B);
  assert.equal(JSON.stringify(b), copia);
  assert.ok(Array.isArray(pm.soFare) && Array.isArray(pm.devoImparare));
});

test('i testi della mappa sono corti e senza emoji (per chi legge con fatica)', () => {
  const testi = [].concat(O.STRADE.map((s) => s.testo), O.fermate(O.mappa({ indirizzo: 'elettrico', anno: 'anno1' })).map((t) => t.testo), O.fermate(O.mappa({ indirizzo: 'informatica', anno: 'anno1' })).map((t) => t.testo),
    O.note({ indirizzo: 'informatica', anno: 'anno1' }).map((n) => n.testo));
  testi.forEach((t) => {
    assert.ok(t.length <= 220, 'troppo lungo: ' + t);
    assert.ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(t), 'emoji: ' + t);
  });
});

test('la pagina carica gli script giusti e i fatti sulla filiera hanno un documento con le fonti', () => {
  const f = fs.readFileSync(path.join(__dirname, '../docs/FILIERA.md'), 'utf8');
  assert.match(f, /legge 8 agosto 2024, n\. 121|Legge 8 agosto 2024, n\. 121/);
  assert.match(f, /Da verificare/);
});

test('Racconto il CFP: le vecchie risposte del bilancio si portano una volta sola, e il testo si compone senza riscrivere', () => {
  const s = O.statoVuoto();
  const vecchie = { presentati: ' Sono Sara. ', racconto: '', difficile: 'Gli schemi.', consiglio: 'Venite a vedere i laboratori.', testo: 'Il mio testo per l\'open day.', extra: 'x' };
  assert.equal(O.importaDalBilancio(s, vecchie), true);
  assert.equal(s.entrata.presentati.trim(), 'Sono Sara.'); assert.equal(s.entrata.testo, 'Il mio testo per l\'open day.');
  assert.equal(s.entrata.importato, true);
  s.entrata.consiglio = 'Cambiato.';
  assert.equal(O.importaDalBilancio(s, vecchie), false, 'la seconda volta non copia più niente');
  assert.equal(s.entrata.consiglio, 'Cambiato.');
  // Se lo studente ha già scritto qui, non si sovrascrive
  const t = O.statoVuoto(); t.entrata.presentati = 'Già scritto.';
  assert.equal(O.importaDalBilancio(t, vecchie), false); assert.equal(t.entrata.presentati, 'Già scritto.');
  assert.equal(O.importaDalBilancio(O.statoVuoto(), null), false);
  const c = O.statoVuoto(); c.entrata.presentati = ' Sono Sara. '; c.entrata.consiglio = 'Venite.';
  assert.equal(O.componiTesto(c), 'Sono Sara.\n\nVenite.');
  assert.equal(O.componiTesto(O.statoVuoto()), '');
});

test('Racconto il CFP: le domande dei ragazzi, lo stato dei passi e le strade scelte', () => {
  assert.deepEqual(O.MEDIE.map((m) => m.id), ['giornata', 'pratica', 'iscriversi', 'prof', 'dopo', 'rifaresti']);
  const s = O.normalizza({ entrata: { presentati: 'x', medie: { giornata: 'Una giornata.', inventata: 'no', pratica: 5 } } });
  assert.deepEqual(Object.keys(s.entrata.medie), O.MEDIE.map((m) => m.id), 'solo le domande vere');
  assert.equal(s.entrata.medie.giornata, 'Una giornata.'); assert.equal(s.entrata.medie.pratica, '');
  assert.equal(O.statoPasso(s, 'racconto'), 'in_corso'); assert.equal(O.statoPasso(s, 'medie'), 'in_corso'); assert.equal(O.statoPasso(s, 'testo'), 'vuota');
  s.entrata.medie.pratica = 'A'; s.entrata.medie.prof = 'B';
  assert.equal(O.statoPasso(s, 'medie'), 'completa', 'bastano tre risposte');
  s.uscita.strade = [{ id: 'quarto', perche: '' }, { id: 'lavoro', perche: '' }];
  assert.equal(O.fraseStrade(s), 'Dopo il CFP io penso di: Quarto anno, Lavorare con la qualifica.');
  s.uscita.strade = [{ id: 'nonso', perche: '' }];
  assert.equal(O.fraseStrade(s), '');
  assert.deepEqual(O.PARTI.map((p) => p.id), ['entrata', 'uscita']);
  assert.deepEqual(O.normalizza(JSON.parse(JSON.stringify(s))), O.normalizza(s));
});
