# Competenze trasversali: la linea della sperimentazione regionale

Scritto il 1° dicembre 2026. Il portale segue la sperimentazione che Regione Lombardia sta conducendo sulle competenze trasversali dei percorsi quadriennali di filiera, costruita sul metodo delle SST del Friuli Venezia Giulia.

## A chi si applica

Al CFP tutti i corsi sono quadriennali nel percorso ordinario 3+1. Alla sperimentazione delle filiere (DM 240/2023) partecipano solo alcune classi: nel 2026/27 la I e la II di Informatica.

- **Classi in sperimentazione:** i cinque costrutti regionali, al III livello EQF fino al terzo anno, al IV al quarto. La DGR 2954/2024 (Allegato B, punto 2) chiede per queste competenze valutazione e certificazione distinte.
- **Tutte le altre classi:** le quattro competenze dell'Accordo Regioni del 18/12/2019, Allegato 2, come oggi, in autovalutazione.

La partecipazione non si deduce da indirizzo e anno, perché le classi coinvolte avanzano ogni anno: è un attributo della classe. Nel catalogo la scelta la fa `C.trasversaliPer(anno, { filiera })`.

Lo stesso vale per la curvatura del profilo verso l'ITS (DGR 2954/2024, Allegato B, punto 5): `C.gruppiPer` la mostra solo con `{ filiera: true }`. Prima valeva per tutti gli studenti di Informatica, in tutti e quattro gli anni.

## Le fonti

Nessuna di queste è un atto pubblicato. Al 1° dicembre 2026 le pagine regionali sulla filiera e sul Repertorio non riportano SST, SEA o modelli per le trasversali; l'ultimo aggiornamento del Repertorio resta la DGR 4615/2025.

- **Documento metodologico.** Tavolo FFTP Lombardia, «Ipotesi competenze trasversali – percorsi sperimentali quadriennali IeFP», bozza 5 del 26/06/2025. Declina il punto 1.5 delle Indicazioni (Decreto 12267/2024).
- **Presentazione.** Incontro di accompagnamento del 14/05/2026, bozza 1. Propone tre strade: quadri europei, costrutto regionale così com'è, costrutto regionale come riferimento sintetico.

Il portale adotta il costrutto regionale (seconda strada), nella forma delle SST FVG: situazioni tipo con indicatori osservabili. Quando la Regione pubblicherà il testo definitivo, catalogo e mappe vanno riallineati.

## I cinque costrutti

Nel catalogo (`C.COSTRUTTI_TRASVERSALI`, id `tf3-*` e `tf4-*`), ognuno al III e al IV livello:

| Costrutto | Corrispondente nell'Accordo 2019 | Stato delle casistiche nel documento regionale |
|---|---|---|
| Comunicazione e relazione professionale | nessuno | solo criteri di costruzione |
| Imparare a imparare | Gestire il proprio apprendimento | vuote |
| Task performance – problem solving | Agire in modo imprenditoriale | solo criteri di costruzione |
| Interazione professionale – team work | Lavorare con gli altri | **III: otto casistiche con indicatori** (schede EUSALP FVG); IV: criteri |
| Cittadinanza | nessuno (nel Repertorio è una competenza di base) | casistiche dal quadro per una cultura della democrazia, senza indicatori |

Il benessere fisico ed emotivo dell'Accordo 2019 non ha un costrutto. La cittadinanza ha lo stesso testo delle competenze di base `base3-cittadinanza` e `base4-cittadinanza`: in filiera diventa trasversale.

## La prima mappa: team work, III livello

File `js/contenuti/sst-tr-team-3.js`, stesso formato e stesso motore delle mappe tecniche. Le otto casistiche hanno titolo e indicatori del documento regionale; il motore le associa dal testo dello studente e il quadro le mostra al docente con gli indicatori.

Differenze dalle mappe tecniche:
- **`tipo: 'trasversale'`, nessuna ADA:** il documento precisa che la competenza è sganciata da un processo di lavoro; sono le casistiche ad agganciarla ai settori.
- **Indicatori obbligatori** per ogni situazione (`verificaMappa` lo controlla).
- **Criteri di costruzione** del III livello nel campo `criteri`: descrivono il contesto in cui le casistiche valgono (gruppo collaudato, obiettivo assegnato, mandato delimitato). Nel IV livello cambiano: gruppo misto, obiettivo da costruire, margini di libertà.
- **Conta l'osservazione.** Sono comportamenti: quello che dichiara lo studente resta autovalutazione; l'esito che pesa è «osservata», segnata dal docente o dal tutor.

Vanno usate in un indice separato da quello delle mappe tecniche: una stessa attività («ho chiesto aiuto al tutor per cablare il quadro») può dare una situazione tecnica e una trasversale, e i due quadri si leggono distinti.

**Da confermare con i docenti:**
- le tre dimensioni (gruppo, compito, informazioni): il documento elenca le casistiche senza raggrupparle;
- il grado, che vale 1 per tutte perché il documento non le ordina per complessità;
- testi per lo studente e lessico.

## Il campo «filiera» sulla classe

Fatto il 1° dicembre 2026.

- **Server:** migrazione 10, colonna `classi.filiera` (0 o 1, di default 0). Si imposta solo con un vero `true` in `POST /api/classi` e `PATCH /api/classi/:id`; una modifica che non nomina il campo non lo cambia.
- **Pannello docenti:** casella «Partecipa alla sperimentazione della filiera quadriennale» nel modulo della classe; nell'elenco le classi in sperimentazione portano l'etichetta «Filiera». Il docente la aggiorna ogni settembre, insieme all'anno di corso.
- **Profilo dello studente:** `filiera` (booleano) in `profilo` di `/api/io` e dell'accesso; il portale lo legge da `BC_ARCHIVIO.sessione().profilo` in `opzioniClasse()` e lo passa a `regionaliPer`, `componiBilancio` e `riferimentiRegionali`. Senza accesso al server non c'è classe: valgono i percorsi ordinari 3+1.
- **Vista docenti sulle competenze:** gli endpoint `/api/classi/:id/competenze` e `/api/studenti/:id/competenze` usano lo stesso flag, così il docente vede l'elenco che vede lo studente.

## Prossimi passi

1. **Costrutti nell'interfaccia dello studente.** Il campo `filiera` sulla classe c'è (vedi sotto) e arriva al portale, ma oggi lo usa solo la curvatura, che ha l'elenco vuoto. `C.trasversaliPer` non è ancora chiamata dalle schermate: va collegata quando le casistiche regionali saranno complete e la mappa del team work III sarà confermata dai docenti.
2. **Altre mappe**, man mano che la Regione completa le casistiche: team work IV e cittadinanza (manca l'aggancio degli indicatori), poi comunicazione e task performance; imparare a imparare per ultimo.
3. **SEA.** Nessun documento regionale disponibile. Nel frattempo l'osservazione del docente può registrare la forma di accertamento secondo il Quadro 4 della Scheda di correlazione (Decreto 17944/2024).
