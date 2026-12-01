/* Mappa delle situazioni di lavoro: costrutto trasversale «Interazione professionale – team work», III EQF.
   CONTENUTO, non codice: il motore è js/situazioni.js. Si cambia questo file senza toccare il motore.

   Fonte: Regione Lombardia, Tavolo FFTP, «Ipotesi competenze trasversali – percorsi sperimentali quadriennali IeFP», bozza 5
   del 26/06/2025, Parte II, costrutto «Interazione professionale – team work», III EQF. È l'unico dei dieci costrutti con le
   casistiche già scritte (otto, con i loro indicatori), riprese dalle schede EUSALP del Friuli Venezia Giulia: la sperimentazione
   regionale adatta alle trasversali il metodo delle SST FVG (situazioni tipo con indicatori osservabili).
   Bozza regionale, non atto pubblicato: titoli e indicatori sono quelli del documento; i testi «docente» li riassumono.

   Si applica solo alle classi che partecipano alla sperimentazione delle filiere (C.trasversaliPer con filiera: true).

   Che cosa è del CFP e va confermato con i docenti:
   - le tre dimensioni: il documento elenca le casistiche senza raggrupparle; il raggruppamento serve alla scheda del docente;
   - il grado: il documento non ordina le casistiche per complessità, quindi valgono tutte 1; la complessità, nel costrutto,
     cresce con i criteri di costruzione (tipo di gruppo, apporto, obiettivo, oggetto, mandato), che passano dal III al IV livello;
   - testi per lo studente e lessico.
   La competenza non ha ADA: secondo il documento è sganciata da un processo di lavoro, sono le casistiche ad agganciarla ai settori.
   Sono comportamenti: la dichiarazione dello studente vale come autovalutazione; conta l'osservazione del docente o del tutor
   («osservata» nel quadro, con gli indicatori qui sotto). */
(function (radice) {
  'use strict';

  const MAPPA = {
    id: 'RL-TR-TEAM-3',
    titolo: 'Interazione professionale – team work',
    tipo: 'trasversale',
    indirizzo: null,
    eqf: 3,
    stato: 'bozza',
    versione: '0.1 del 01/12/2026',
    fonte: {
      sst: 'Regione Lombardia, Tavolo FFTP, Ipotesi competenze trasversali quadriennali IeFP, bozza 5 del 26/06/2025, Parte II',
      casistiche: 'Schede EUSALP del Friuli Venezia Giulia, riprese nel documento regionale',
      lombardia: 'Costrutto «Interazione professionale – team work», III EQF; Accordo Regioni 18/12/2019: «Lavorare con gli altri in maniera costruttiva»',
      quadri: ['EntreComp, area In azione, Lavorare con gli altri (intermedio 1)', 'LifeComp P1.1, P1.2, S1.1, S1.2, S3.1'],
      ada: []
    },
    soglia: null,
    // Criteri di costruzione delle casistiche al III livello, dal documento regionale: descrivono il contesto in cui vale.
    criteri: {
      gruppo: 'specifico; con competenze omogenee; interno al settore o alla funzione; collaudato',
      apporto: 'operativo; specifico',
      obiettivo: 'dato o assegnato; interno al proprio ambito',
      oggetto: 'in rapporto all\'area di attività',
      mandato: 'specifico; delimitato'
    },
    dimensioni: [
      { id: 'gruppo', numero: 1, titolo: 'Partecipare al gruppo e alle riunioni' },
      { id: 'compito', numero: 2, titolo: 'Portare a termine la propria parte' },
      { id: 'informazioni', numero: 3, titolo: 'Informazioni e strumenti condivisi' }
    ],
    situazioni: [
      // ---------- 1. Gruppo ----------
      { id: 'tw3-intervento', codice: 'TW3.1', origine: 'RL', dimensione: 'gruppo', grado: 1, competenza: 'tf3-team',
        titolo: 'Intervento pertinente',
        docente: 'Intervenire rispettando il proprio turno, esprimendo le proprie opinioni in modo chiaro e pertinente con il tema della discussione.',
        studente: 'Ho detto la mia in una discussione di gruppo, aspettando il mio turno',
        indicatori: ['Intervenire almeno una volta durante il meeting', 'Rispettare il proprio turno di intervento, senza sovrapporsi ad altri', 'Intervento di contenuto pertinente alla discussione'],
        lessico: { forte: ['detto la mia', 'mia opinione', 'mio parere', 'mio turno', 'intervenut*', 'proposto * idea', 'propost*', 'discussione', 'confronto * gruppo'],
          debole: ['gruppo', 'squadra', 'parlat*', 'spiegat*'] } },
      { id: 'tw3-riunioni', codice: 'TW3.2', origine: 'RL', dimensione: 'gruppo', grado: 1, competenza: 'tf3-team',
        titolo: 'Partecipazione a riunioni',
        docente: 'Partecipare all\'incontro programmato rispettando gli orari, dopo aver eventualmente esaminato la documentazione inviata in anticipo e il programma di lavoro.',
        studente: 'Ho partecipato a una riunione di lavoro, preparato e in orario',
        indicatori: ['Utilizzo corretto di termini tecnici', 'Adeguata preparazione del meeting (es. lettura documenti preparatori, raccolta informazioni)', 'Puntualità'],
        lessico: { forte: ['riunion*', 'meeting', 'briefing', 'incontro * lavoro', 'incontro * cliente'],
          debole: ['puntual*', 'in orario', 'preparat*', 'program*'] } },
      { id: 'tw3-rispetto', codice: 'TW3.8', origine: 'RL', dimensione: 'gruppo', grado: 1, competenza: 'tf3-team',
        titolo: 'Mutuo rispetto',
        docente: 'Nei rapporti con i membri del gruppo trattare le persone con gentilezza e cortesia, evitando insulti, denigrazioni, critiche o giudizi pubblici non richiesti, umiliazioni.',
        studente: 'Ho trattato con rispetto i compagni o i colleghi, anche quando non ero d\'accordo',
        indicatori: ['Cortesia e gentilezza nei confronti degli altri membri del team', 'Evitare atteggiamenti/interventi di insulto, denigrazione o umiliazione dei membri del team'],
        lessico: { forte: ['rispett* * compagn*', 'rispett* * collegh*', 'gentil*', 'cortes*', 'educazione', 'litigi*', 'discussione accesa', 'non ero d accordo', 'calm*'],
          debole: ['rispett*', 'compagn*', 'collegh*', 'tranquill*'] } },
      // ---------- 2. Compito ----------
      { id: 'tw3-compiti', codice: 'TW3.4', origine: 'RL', dimensione: 'compito', grado: 1, competenza: 'tf3-team',
        titolo: 'Esecuzione semplici compiti',
        docente: 'Nell\'ambito di un lavoro di gruppo, portare a termine i compiti assegnati relativi ad attività semplici o di routine, rispettando i termini di consegna e le specifiche tecniche e metodologiche definite.',
        studente: 'In un lavoro di gruppo ho finito la mia parte nei tempi e come richiesto',
        indicatori: ['Rispetto dei tempi di esecuzione del compito', 'Rispetto delle specifiche tecniche e metodologiche date', 'Completezza di esecuzione del compito'],
        lessico: { forte: ['mia parte', 'mio compito', 'compito assegnat*', 'divis* * compiti', 'diviso * lavoro', 'nei tempi', 'in tempo', 'rispettat* * tempi', 'rispettat* * consegn*', 'scadenz*'],
          debole: ['gruppo', 'squadra', 'insieme', 'finit*', 'consegnat*', 'complet*'] } },
      { id: 'tw3-aiuto', codice: 'TW3.3', origine: 'RL', dimensione: 'compito', grado: 1, competenza: 'tf3-team',
        titolo: 'Richiesta di aiuto',
        docente: 'In caso di difficoltà o dubbi, richiedere aiuto o spiegazioni individuando la persona referente, formulando in maniera chiara la richiesta di supporto e restituendo un feedback per verificare di aver compreso correttamente il compito.',
        studente: 'Quando non sapevo come fare ho chiesto aiuto alla persona giusta',
        indicatori: ['Richiedere aiuto/supporto se necessario', 'Corretta individuazione del referente', 'Chiarezza nella richiesta di supporto', 'Restituzione di un feedback sul supporto ottenuto'],
        lessico: { forte: ['chiest* aiuto', 'chiedere aiuto', 'chiest* * aiuto', 'chiest* spiegazion*', 'chiest* * spiegazion*', 'chiest* * tutor', 'chiest* * prof*', 'chiest* * responsabil*', 'chiest* * capo', 'chiest* * collega', 'chiest* come', 'farmi spiegare', 'fatto spiegare', 'dubbi*'],
          debole: ['aiut*', 'non sapevo', 'non capivo', 'tutor', 'responsabil*'] } },
      // ---------- 3. Informazioni e strumenti ----------
      { id: 'tw3-piattaforma', codice: 'TW3.5', origine: 'RL', dimensione: 'informazioni', grado: 1, competenza: 'tf3-team',
        titolo: 'Piattaforma di collaborazione',
        docente: 'Accedere alla piattaforma digitale di collaborazione in uso (es. Google Workspace, Microsoft Teams), utilizzandone le funzioni base: messaggistica, videoconferenza, materiali condivisi, calendari condivisi.',
        studente: 'Ho usato Teams, Classroom o un\'altra piattaforma per lavorare con gli altri',
        indicatori: ['Accesso periodico alla piattaforma di collaborazione in uso (indicativamente almeno una volta alla settimana)', 'Corretto utilizzo delle funzionalità di base (es. messaggistica, videoconferenza, materiali e calendario condivisi)'],
        lessico: { forte: ['teams', 'classroom', 'google workspace', 'workspace', 'google drive', 'drive condivis*', 'cartella condivis*', 'documento condivis*', 'file condivis*', 'calendario condivis*', 'videochiamat*', 'videoconferenz*', 'meet', 'zoom', 'slack', 'piattaform*'],
          debole: ['condivis*', 'chat', 'messagg*', 'online'] } },
      { id: 'tw3-selezione', codice: 'TW3.6', origine: 'RL', dimensione: 'informazioni', grado: 1, competenza: 'tf3-team',
        titolo: 'Selezione informazioni',
        docente: 'Sulla base del compito assegnato, individuare le informazioni importanti per il lavoro di gruppo e le relative fonti, distinguendo tra informazioni irrilevanti e importanti, tra fatti e opinioni o giudizi.',
        studente: 'Ho scelto le informazioni utili per il lavoro del gruppo, separando i fatti dalle opinioni',
        indicatori: ['Distinguere le informazioni importanti da quelle poco significanti', 'Distinguere i fatti dalle opinioni/giudizi'],
        lessico: { forte: ['selezionat* * informazion*', 'scelt* * informazion*', 'informazioni importanti', 'informazioni utili', 'fatti * opinion*', 'fonti affidabil*', 'fonte affidabil*', 'verificat* * fonte', 'verificat* * fonti'],
          debole: ['informazion*', 'fonte', 'fonti', 'importanti', 'utili'] } },
      { id: 'tw3-raccolta', codice: 'TW3.7', origine: 'RL', dimensione: 'informazioni', grado: 1, competenza: 'tf3-team',
        titolo: 'Raccolta informazioni',
        docente: 'Sulla base del compito assegnato, raccogliere le informazioni necessarie per la sua esecuzione usando le fonti disponibili nell\'organizzazione (archivi, manuali, altri colleghi).',
        studente: 'Ho cercato da solo le informazioni che mi servivano, nei manuali o chiedendo ai colleghi',
        indicatori: ['Corretta individuazione e utilizzo delle fonti di informazione disponibili', 'Completezza delle informazioni raccolte'],
        lessico: { forte: ['raccolt* * informazion*', 'cercat* * informazion*', 'trovat* * informazion*', 'consultat*', 'manuale', 'manuali', 'archivio', 'istruzioni * produttore', 'scheda tecnica', 'schede tecniche', 'documentazione * azienda'],
          debole: ['informazion*', 'cercat*', 'lett*', 'letto'] } }
    ]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MAPPA;
  else (radice.BC_MAPPE = radice.BC_MAPPE || []).push(MAPPA);
})(typeof window !== 'undefined' ? window : globalThis);
