// =========================================================
// sw.js: il "service worker" (scritto da Claude)
//
// È un piccolo programma che il telefono tiene sempre pronto, anche ad app chiusa.
// Si mette in mezzo tra l'app e internet: salva una copia dei file dell'app
// (HTML, CSS, JS, icone), così WALKWONDER si apre anche SENZA connessione.
//
// Le canzoni NON passano da qui: stanno nell'archivio (archivio.js).
//
// Quando cambi qualcosa nei file e la rimetti online, aumenta il numero della
// versione qui sotto (v1 → v2): così i telefoni scaricano i file nuovi.
// =========================================================

const VERSIONE = "walkwonder-v6";

const FILE_DELL_APP = [
    "./",
    "index.html",
    "style.css",
    "script.js",
    "archivio.js",
    "effetti.js",
    "manifest.webmanifest",
    "icone/icona-192.png",
    "icone/icona-512.png",
    "icone/icona-180.png"
];

// 1. installazione: salva una copia di tutti i file dell'app
self.addEventListener("install", function (evento) {
    evento.waitUntil(
        caches.open(VERSIONE).then(function (cassetto) {
            return cassetto.addAll(FILE_DELL_APP);
        })
    );
    self.skipWaiting();
});

// 2. attivazione: butta via le copie delle versioni vecchie
self.addEventListener("activate", function (evento) {
    evento.waitUntil(
        caches.keys().then(function (nomi) {
            return Promise.all(
                nomi.filter(n => n !== VERSIONE).map(n => caches.delete(n))
            );
        })
    );
    self.clients.claim();
});

// 3. ogni richiesta: prima prova internet (così vedi sempre la versione più nuova),
//    se non c'è connessione usa la copia salvata
self.addEventListener("fetch", function (evento) {
    const richiesta = evento.request;
    if (richiesta.method !== "GET" || richiesta.headers.has("range") || richiesta.url.includes("/musica/")) {
        return;                       // audio e cartella musica: lasciali passare normalmente
    }

    evento.respondWith(
        fetch(richiesta)
            .then(function (risposta) {
                // salva una copia aggiornata (anche dei caratteri di Google Fonts)
                if (risposta.ok || risposta.type === "opaque") {
                    const copia = risposta.clone();
                    caches.open(VERSIONE).then(c => c.put(richiesta, copia));
                }
                return risposta;
            })
            .catch(function () {
                return caches.match(richiesta, { ignoreSearch: true });
            })
    );
});
