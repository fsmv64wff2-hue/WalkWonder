// =========================================================
// archivio.js: salva le tue canzoni DENTRO l'app (scritto da Claude)
//
// Il browser ha un piccolo "database" personale per ogni sito, chiamato IndexedDB.
// Lì dentro salviamo i file audio, così restano sul telefono anche se chiudi l'app
// o spegni il telefono, e funzionano anche senza internet.
//
// Ogni canzone salvata è un oggetto così:
//   { id: 7, playlist: "Palestra", nome: "Titolo canzone", file: <il file audio> }
// =========================================================

const NOME_ARCHIVIO = "walkwonder";

// apre (o crea, la prima volta) l'archivio
function apriArchivio() {
    return new Promise(function (riuscito, fallito) {
        const richiesta = indexedDB.open(NOME_ARCHIVIO, 1);

        // succede solo la prima volta: creiamo il "cassetto" delle canzoni
        richiesta.onupgradeneeded = function () {
            const archivio = richiesta.result;
            const cassetto = archivio.createObjectStore("brani", { keyPath: "id", autoIncrement: true });
            cassetto.createIndex("playlist", "playlist");
        };

        richiesta.onsuccess = function () { riuscito(richiesta.result); };
        richiesta.onerror = function () { fallito(richiesta.error); };
    });
}

// salva tanti file audio dentro una playlist (se la playlist esiste già, si aggiungono in fondo)
async function salvaCanzoni(nomePlaylist, files) {
    const archivio = await apriArchivio();
    return new Promise(function (riuscito, fallito) {
        const operazione = archivio.transaction("brani", "readwrite");
        const cassetto = operazione.objectStore("brani");
        for (const file of files) {
            cassetto.add({
                playlist: nomePlaylist,
                nome: nomeSenzaEstensione(file.name),
                file: file,
                aggiunto: Date.now()
            });
        }
        operazione.oncomplete = function () { riuscito(); };
        operazione.onerror = function () { fallito(operazione.error); };
    });
}

// legge tutte le canzoni salvate
async function leggiCanzoniSalvate() {
    const archivio = await apriArchivio();
    return new Promise(function (riuscito, fallito) {
        const richiesta = archivio.transaction("brani").objectStore("brani").getAll();
        richiesta.onsuccess = function () { riuscito(richiesta.result); };
        richiesta.onerror = function () { fallito(richiesta.error); };
    });
}

// cancella dal telefono tutte le canzoni di una playlist
async function eliminaPlaylistSalvata(nomePlaylist) {
    const archivio = await apriArchivio();
    return new Promise(function (riuscito, fallito) {
        const operazione = archivio.transaction("brani", "readwrite");
        const indice = operazione.objectStore("brani").index("playlist");
        const cursore = indice.openCursor(IDBKeyRange.only(nomePlaylist));
        cursore.onsuccess = function () {
            const posizione = cursore.result;
            if (posizione) {
                posizione.delete();
                posizione.continue();
            }
        };
        operazione.oncomplete = function () { riuscito(); };
        operazione.onerror = function () { fallito(operazione.error); };
    });
}

// chiede al telefono di NON cancellare l'archivio quando la memoria si riempie
if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist();
}
