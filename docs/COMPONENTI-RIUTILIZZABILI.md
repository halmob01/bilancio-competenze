# Inventario dei componenti riutilizzabili — Portale dello studente e bilancio di competenze

Analisi 2026-12-01 del ramo main (istantanea di origine del ramo della PR). Richiesta del docente: inventario trasversale. Solo documentazione, nessuna modifica a runtime, deploy o dati.

Cinque applicazioni autonome sullo stesso indirizzo, con backend opzionale e area docente. Inventario orientato a strumenti per competenze, portfolio, documenti, salvataggi e gestione scolastica. Il server scolastico non risulta installato secondo lo stato del 30 novembre; nessun servizio, dato o configurazione operativa viene copiato.

## Legenda

P = portabile dopo verifica; E = estrarre/adattare; D = riferimento progettuale o dati; X = non riutilizzare l'implementazione. A = prioritario, B = utile, C = solo se necessario. I riferimenti sono ai sorgenti presenti o, quando dichiarato, a contratti/documentazione; non equivalgono a test eseguiti.

## Componenti

| ID | Sorgente | API/elementi | Funzione | Applicazione | Valutazione e vincoli |
|---|---|---|---|---|---|
| BC01 | [js/bilancio.js](../js/bilancio.js) | statoVuoto, normalizza, esperienzaVuota | Normalizzazione di profili, esperienze e autovalutazioni | Dossier e compilazioni guidate | E/A: schema specifico, limiti input e ID stabili; preservare dati esistenti |
| BC02 | [js/bilancio.js](../js/bilancio.js) | vaghezza, titoloGenerico, parole | Segnala formule troppo generiche senza bloccare o riscrivere | Feedback su diari, riflessioni e portfolio | P/A: lista e soglie da adattare alla materia; non misura qualità da sola |
| BC03 | [js/bilancio.js](../js/bilancio.js) | haProva, statoSezione, regionaliPer | Distingue dichiarazione, prova e completamento | Dashboard di evidenze di apprendimento | E/A: non inferire competenze certificate dalla sola autovalutazione |
| BC04 | [js/competenze.js](../js/competenze.js) | FIGURE, BASE, TRASVERSALI, CURVATURE | Catalogo di competenze con ID, formulazioni semplici/ufficiali, anno e indirizzo | Portfolio IeFP, orientamento, rubrica di attività | D/A: fonti regionali e versioni da verificare prima di riuso; RIVISTO=false, curvatura da PFP |
| BC05 | [js/unione.js](../js/unione.js) | unisci(base,locale,server,preferenza), uguali | Merge a tre vie di JSON, oggetti ed elenchi con ID, conflitti espliciti | Sync di elaborati, bozze, diari | P/A: verificare delete vs modifica, ordine, prototipi e input ostili; non un CRDT universale |
| BC06 | [js/archivio.js](../js/archivio.js) | leggiSessione, leggiMeta, invia, quandoCambia | Storage per utente, revisioni, copia base e locale, invio differito, notifiche | Adattatore documenti con ripresa locale/server | E/A: dipende da configurazione, BC_UNIONE e DOM; separare core dalle porte, non importare sessioni |
| BC07 | [docs/PORTFOLIO.md](../docs/PORTFOLIO.md) | Attività, foto e allegati, competenze, import | Raccolta di evidenze di lavori reali, miniature e export | Portfolio per qualunque corso tecnico | D/A: contratto documentato, codice non esaminato integralmente; verifica privacy, MIME, quote e autorizzazioni |
| BC08 | [docs/DIARIO.md](../docs/DIARIO.md) | Settimane, tirocini, import su richiesta | Diario cronologico e import in sola lettura | Diario di progetto e attività pratiche | D/B: isolare schema, ID, date e deduplicazione; non replicare campi specifici di tirocinio |
| BC09 | [js/cv.js](../js/cv.js) | normalizza, periodoLavoro, lingueEuropass | Normalizzazione CV, esperienze, periodo e competenze linguistiche | Documenti orientamento, profili professionali | E/B: dipendenze da dati e bilancio, verificare standard attuali |
| BC10 | [docs/STATO-PROTOTIPO.md](../docs/STATO-PROTOTIPO.md) | Word, PDF, stampa, tre modelli | Output nativo e anteprima da dati del CV | Generazione di elaborati consegnabili | D/B: implementazione descritta, non verificata in questa analisi; test Word e PDF |
| BC11 | [docs/STATO-PROTOTIPO.md](../docs/STATO-PROTOTIPO.md) | SST e mappe delle situazioni | Associazione proposta tra testo libero e competenze | Supporto alla raccolta di evidenze tecniche | E/A: motore indicato come puro ma non letto qui; validazione su frasi reali e docenti necessaria; niente classificazione automatica come certificazione |
| BC12 | [docs/RIPRESA-BACKEND.md](../docs/RIPRESA-BACKEND.md) | Accessi, revisioni, sessioni, QR, permessi, allegati | Architettura di portale scolastico autenticato | Gestione documenti e account studenti | D/A: codice server da esaminare prima di estrazione; no dati, endpoint, account o credenziali copiati; DPO e controllo ruoli |
| BC13 | [docs/STATO-PROTOTIPO.md](../docs/STATO-PROTOTIPO.md) | Area docenti, storico e feedback | Feedback firmati distinti dalle dichiarazioni studente | Cruscotto insegnante e valutazione formativa | D/A: separare ruoli e registri, non sovrascrivere evidenze; verificare stato nel ramo effettivo |
| BC14 | [design.md](../design.md) | Token AFOL, tipografia, testata e linguaggio semplice | Identità istituzionale accessibile e coerente | Interfacce di orientamento e attività IeFP | D/B: attenersi alla skill brand corrente, niente logo/asset privati; non riusare marchio in progetti non autorizzati |
| BC15 | [docs/DIARIO.md](../docs/DIARIO.md) | Import inter-app su richiesta, sola lettura | Passaggio validato senza scrivere nello storage altrui | Collegare strumenti indipendenti in un portale | D/A: separare scope e versione, validare dati importati; stessa origine non equivale ad autorizzazione |

## Adozione

Primi candidati da isolare: merge a tre vie, validatori degli elaborati, avvisi di vaghezza e contratto delle evidenze. Il catalogo regionale e SST sono moduli di dominio, non scoring universale; confrontare con il motore evidenze di Autocorso. Il backend è un progetto autonomo con dati personali: nessun riuso diretto finché accesso, segregazione, conflitti, backup e deployment non sono verificati.

## Limiti e manutenzione

Analisi statica di sorgenti e contratti selezionati; non eseguiti test, browser, partite, verifiche di licenza, sicurezza o servizi remoti. Prima di importare fissare commit, licenze, dipendenze, schema, API e test; preferire moduli canonici condivisi a fork divergenti. Registrare adattamenti ed evidenze nel progetto ricevente. Aggiornare questo inventario quando cambiano le componenti.
