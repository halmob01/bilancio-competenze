'use strict';
// Test della pubblicazione: l'elenco dei file del programma (deploy/elenco-programma.cjs) basta davvero al server.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RADICE = path.join(__dirname, '..');
const { elenco } = require('../deploy/elenco-programma.cjs');

test('elenco del programma: tutti i file di server/ e i moduli condivisi che usano', function () {
  const file = elenco(RADICE);
  for (const f of fs.readdirSync(path.join(RADICE, 'server')).filter(function (x) { return x.endsWith('.js'); })) {
    assert.ok(file.includes('server/' + f), 'manca server/' + f);
  }
  for (const f of ['js/dati.js', 'js/bilancio.js', 'js/cv.js', 'js/competenze.js', 'diario/js/diario.js',
    'portfolio/js/attivita.js', 'orientamento/js/orientamento.js']) {
    assert.ok(file.includes(f), 'manca ' + f);
  }
  // Niente siti interi, test o documenti: solo moduli JavaScript.
  assert.ok(file.every(function (f) { return /\.(c?js|json)$/.test(f) && !f.startsWith('tests/') && !f.startsWith('docs/'); }));
});

test('elenco del programma: copiati da soli, i file bastano per caricare il server', function () {
  // realpath: su Windows os.tmpdir() può avere un nome corto (GIANLU~1) che confonde il caricamento dei moduli.
  const dest = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'portale-app-')));
  try {
    for (const f of elenco(RADICE)) {
      fs.mkdirSync(path.join(dest, path.dirname(f)), { recursive: true });
      fs.copyFileSync(path.join(RADICE, f), path.join(dest, f));
    }
    // Come fa deploy/aggiorna.sh: un package.json con "type" in una cartella più in alto non deve cambiare il programma.
    fs.writeFileSync(path.join(dest, 'package.json'), '{ "type": "commonjs", "private": true }\n');
    const prova = "for (const m of ['portale', 'api', 'backup', 'amministra', 'cestino']) require('./server/' + m + '.js'); console.log('ok')";
    const uscita = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', prova], { cwd: dest, encoding: 'utf8' });
    assert.equal(uscita.trim(), 'ok');
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

test('elenco del programma: un require relativo verso un file che non c\'è ferma la pubblicazione', function () {
  const finta = fs.mkdtempSync(path.join(os.tmpdir(), 'portale-finto-'));
  try {
    fs.mkdirSync(path.join(finta, 'server'));
    fs.writeFileSync(path.join(finta, 'server', 'a.js'), "require('../js/non-esiste.js');");
    assert.throws(function () { elenco(finta); }, /manca js\/non-esiste\.js/);
  } finally {
    fs.rmSync(finta, { recursive: true, force: true });
  }
});
