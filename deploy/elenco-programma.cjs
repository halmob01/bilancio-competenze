#!/usr/bin/env node
/* Portale dello studente: elenco dei file che servono al programma sul server (/opt/portale/app).
   Parte da server/*.js e segue i require con un percorso relativo (per esempio ../js/cv.js), una riga per file,
   con il percorso relativo alla cartella del progetto. Lo usano deploy/aggiorna.sh e i test.

   Uso:  node deploy/elenco-programma.cjs [CARTELLA_DEL_PROGETTO]
   Si ferma con un errore se un require relativo non è una stringa fissa o punta a un file che non c'è:
   meglio non pubblicare che pubblicare un programma a cui manca un pezzo. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function elenco(radice) {
  const visti = new Set();
  const coda = fs.readdirSync(path.join(radice, 'server'))
    .filter(function (f) { return f.endsWith('.js'); })
    .map(function (f) { return 'server/' + f; });
  while (coda.length) {
    const file = coda.shift();
    if (visti.has(file)) continue;
    visti.add(file);
    const testo = fs.readFileSync(path.join(radice, file), 'utf8');
    for (const m of testo.matchAll(/\brequire\(\s*([^)]*?)\s*\)/g)) {
      const arg = m[1];
      const fisso = /^(['"])([^'"]+)\1$/.exec(arg);
      if (!fisso) {
        // require(variabile): accettato solo se non può essere relativo (moduli di Node scritti per esteso).
        throw new Error('require non fisso in ' + file + ': ' + arg);
      }
      const nome = fisso[2];
      if (!nome.startsWith('.')) continue; // node:fs, node:sqlite…: fanno parte di Node
      let dest = path.posix.normalize(path.posix.join(path.posix.dirname(file), nome));
      if (!/\.(c?js|json)$/.test(dest)) dest += '.js';
      if (dest.startsWith('..')) throw new Error('require fuori dal progetto in ' + file + ': ' + nome);
      if (!fs.existsSync(path.join(radice, dest))) throw new Error('manca ' + dest + ' (richiesto da ' + file + ')');
      coda.push(dest);
    }
  }
  return Array.from(visti).sort();
}

if (require.main === module) {
  try {
    process.stdout.write(elenco(path.resolve(process.argv[2] || path.join(__dirname, '..'))).join('\n') + '\n');
  } catch (e) {
    console.error('elenco-programma: ' + e.message);
    process.exit(1);
  }
}

module.exports = { elenco };
