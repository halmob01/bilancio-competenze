/* Adattatore SST pilota: associazioni distinte da dichiarazioni e osservazioni. Nessun servizio esterno. */
(function (radice) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const S = node ? require('./situazioni.js') : radice.BC_SITUAZIONI;
  const mappe = node ? [require('./contenuti/sst-ict-05.js'), require('./contenuti/sst-imp-03.js'), require('./contenuti/sst-ben-13.js'), require('./contenuti/sst-ben-14.js')] : radice.BC_MAPPE;
  const indici = {};
  function indice(indirizzo) {
    if (!Object.hasOwn(indici, indirizzo)) indici[indirizzo] = S.compila(mappe.filter(m => m.indirizzo === indirizzo));
    return indici[indirizzo];
  }
  function scelte(a, ind) {
    const ix = indice(ind);
    return Array.isArray(a.sst) ? [...new Set(a.sst)].filter(id => Object.hasOwn(ix.perId, id)).slice(0, 3) : [];
  }
  function descrivi(ix, id) {
    const x = ix.perId[id];
    return { id, mappa: x.mappa.id, dimensione: x.sit.dimensione, codice: x.sit.codice, grado: x.sit.grado, soglia: x.sit.soglia ?? null, origine: x.sit.origine, competenza: x.sit.competenza, studente: x.sit.studente, docente: x.sit.docente };
  }
  function analizza(a, ind) {
    const ix = indice(ind);
    if (!ix.elenco.length) return { esito: 'fuori-pilota', motivi: [], situazioni: [], candidati: [] };
    const r = S.associa({ testo: a.fatto, luogo: a.luogo, anno: a.anno, scelte: scelte(a, ind) }, ix);
    if (a.sstRifiutata && !scelte(a, ind).length) { r.esito = 'dubbio'; r.motivi = [...new Set(r.motivi.concat('rifiutata'))]; }
    return { esito: r.esito, motivi: r.motivi.concat(r.note || []), situazioni: r.situazioni.map(x => ({ ...descrivi(ix, x.id), da: x.origine })), candidati: r.candidati.map(x => descrivi(ix, x.id)) };
  }
  function elenco(ind) { const ix = indice(ind); return ix.elenco.map(x => descrivi(ix, x.sit.id)); }
  function paroleNuove(a, ind, id) { return Object.hasOwn(indice(ind).perId, id) ? S.paroleNuove(a.fatto, indice(ind), id).slice(0, 20) : []; }
  const api = { analizza, elenco, scelte, paroleNuove };
  if (node) module.exports = api; else radice.BC_SST = api;
})(typeof window !== 'undefined' ? window : globalThis);
