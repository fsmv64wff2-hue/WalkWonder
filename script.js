const lettore = document.getElementById("lettore");
const bottone = document.getElementById("play-pausa");
const volume = document.getElementById("volume");
const successivo = document.getElementById("successivo");
const precedente = document.getElementById("precedente");
const titolo = document.getElementById("titolo");
const avanzamento = document.getElementById("avanzamento");
const canvas = document.getElementById("visualizzatore");
const pennello = canvas.getContext("2d");
const tempoAttuale = document.getElementById("tempo-attuale");
const tempoTotale = document.getElementById("tempo-totale");
const bottonePlaylist = document.getElementById("scegli-playlist");
const pannello = document.getElementById("pannello-playlist");
const elencoPlaylist = document.getElementById("elenco-playlist");
const chiudiPannello = document.getElementById("chiudi-pannello");

// LE PLAYLIST: ogni sottocartella di "musica" è una playlist.
// Ogni playlist è un oggetto con un nome e il suo array di brani:
//   { nome: "Palestra", brani: [ {src, nome}, {src, nome}, ... ] }
// "brani" è sempre la playlist che stai ascoltando adesso.
// Ogni brano è un "oggetto" con due campi:
//   src  = l'indirizzo da cui il lettore legge la musica
//   nome = il titolo da mostrare sullo schermo
// È come un array di struct in C:  struct Brano { char *src; char *nome; } brani[];
let playlist = [];
let playlistAttuale = 0;
let brani = [];
let indice = 0;
let studio = null;
let analizzatore = null;
let fruscio = null;

// Sull'iPhone le pagine web non possono cambiare il volume (si usano i tasti laterali):
// proviamo a cambiarlo su un lettore di prova; se resta a 1, il volume è bloccato.
// Lo usiamo anche per capire se siamo su un iPhone/iPad.
// (Per provare la "modalità iPhone" sul PC: aggiungi ?iphone all'indirizzo.)
const volumeBloccato = location.search.includes("iphone") || (function () {
    const prova = new Audio();
    prova.volume = 0.5;
    return prova.volume === 1;
})();

// L'OMBRA: una copia muta della canzone, che serve SOLO al visualizzatore "vero".
// La musica la suona sempre il lettore normale; lo studio audio "ascolta" l'ombra, sincronizzata.
// SULL'IPHONE NIENTE OMBRA: due lettori audio insieme "litigano" (uno ferma l'altro),
// e la musica si bloccava in pausa e tornando alla Home. Lì le barre sono animate
// senza analizzare la musica (vedi disegna).
const visualizzatoreVero = !volumeBloccato;

// il numero di versione, scritto in fondo al pannello delle playlist (deve combaciare con sw.js)
const VERSIONE_APP = "v6";
document.getElementById("versione").textContent =
    "WALKWONDER " + VERSIONE_APP + (visualizzatoreVero ? "" : " · modalità iPhone");
const ombra = new Audio();
ombra.preload = "auto";

// Sull'iPhone (Safari 17 e successivi) diciamo esplicitamente che questa è un'app che
// SUONA MUSICA: così iOS la tratta come Musica o Spotify e la lascia suonare in background.
if ("audioSession" in navigator) {
    navigator.audioSession.type = "playback";
}

// toglie l'estensione: "Ciao.mp3" -> "Ciao"
function nomeSenzaEstensione(nomeFile) {
    const punto = nomeFile.lastIndexOf(".");
    return nomeFile.slice(0, punto);
}

function caricaBrano() {
    if (brani.length === 0) {
        return;                       // playlist vuota: non c'è niente da caricare
    }
    lettore.src = brani[indice].src;
    if (visualizzatoreVero) {
        ombra.src = brani[indice].src;    // anche la copia per il visualizzatore cambia canzone
    }
    titolo.textContent = brani[indice].nome;
    aggiornaSchermataBlocco();
}

// trasforma dei secondi (es. 83.6) in un testo "minuti:secondi" (es. "1:23")
function formattaTempo(secondi) {
    const minuti = Math.floor(secondi / 60);        // quanti minuti interi: 83 / 60 = 1
    const resto = Math.floor(secondi % 60);         // i secondi che avanzano: 83 % 60 = 23
    return minuti + ":" + String(resto).padStart(2, "0");   // "1:23" (e "1:05", non "1:5")
}

// il "timer" del cambio brano: lo salviamo per poterlo annullare se premi ▶▶ tante volte di fila
let attesaBrano = null;

function suonaBrano() {
    if (studio === null) {
        preparaAudio();               // così il visualizzatore parte anche se premi prima ▶▶ o ◀◀
    }
    svegliaStudio();

    // con l'app in secondo piano (o lo schermo bloccato) niente effetti: la canzone dopo
    // deve partire SUBITO, altrimenti l'iPhone potrebbe non lasciarla partire
    if (document.hidden) {
        clearTimeout(attesaBrano);
        caricaBrano();
        lettore.play();
        return;
    }

    // effetto mangianastri: la canzone si ferma, si sente il fruscio del nastro
    // e le bobine girano veloci; dopo 0,45 secondi parte la nuova canzone
    lettore.pause();
    clearTimeout(attesaBrano);
    suonaRumore(0.55, 0.25, 3000);
    document.body.classList.add("riavvolge");

    attesaBrano = setTimeout(function () {
        document.body.classList.remove("riavvolge");
        caricaBrano();
        lettore.play();
    }, 450);
}

function prossimoBrano() {
    indice = indice + 1;
    if (indice >= brani.length) {
        indice = 0;
    }
    suonaBrano();
}

let disegnoPartito = false;

function preparaAudio() {
    // SULL'IPHONE niente studio audio: anche solo il fruscio e il clic, suonati dallo studio,
    // possono "interrompere" la musica del lettore (iOS gestisce un solo audio alla volta).
    // Lì facciamo partire solo le barre animate.
    if (!visualizzatoreVero) {
        if (!disegnoPartito) {
            disegnoPartito = true;
            disegna();
        }
        return;
    }

    studio = new AudioContext();

    // lo studio ascolta l'OMBRA, non il lettore: il lettore resta libero di suonare in background.
    //      ombra → analizzatore → silenzio (volume 0) → casse
    // Il "silenzio" serve perché l'analizzatore lavora solo se è collegato fino alle casse,
    // ma noi non vogliamo sentire l'ombra (la musica vera la suona già il lettore).
    analizzatore = studio.createAnalyser();
    analizzatore.fftSize = 256;
    const silenzio = studio.createGain();
    silenzio.gain.value = 0;
    analizzatore.connect(silenzio);
    silenzio.connect(studio.destination);

    if (visualizzatoreVero) {
        const sorgente = studio.createMediaElementSource(ombra);
        sorgente.connect(analizzatore);
    }

    creaFruscio();
    disegna();
}

// Sull'iPhone lo studio audio a volte si "addormenta" (ad esempio dopo aver bloccato lo schermo
// o ricevuto una chiamata): prima di suonare lo risvegliamo.
function svegliaStudio() {
    if (studio !== null && studio.state !== "running") {
        studio.resume();
    }
}

// ===== L'OMBRA SEGUE IL LETTORE =====
// Ogni volta che il lettore parte, si ferma o salta, l'ombra fa lo stesso.
function allineaOmbra() {
    if (Math.abs(ombra.currentTime - lettore.currentTime) > 0.3) {
        ombra.currentTime = lettore.currentTime;
    }
}

lettore.addEventListener("play", function () {
    aggiornaStatoBlocco();
    if (studio === null || !visualizzatoreVero) {
        return;
    }
    allineaOmbra();
    ombra.play().catch(function () {});
});

lettore.addEventListener("pause", function () {
    aggiornaStatoBlocco();
    if (visualizzatoreVero) {
        ombra.pause();
    }
});

lettore.addEventListener("seeked", function () {
    if (visualizzatoreVero) {
        allineaOmbra();
    }
});

// quando torni nell'app dopo averla messa in secondo piano, risvegliamo lo studio
// e rimettiamo l'ombra al punto giusto, così le barre ripartono a tempo
document.addEventListener("visibilitychange", function () {
    if (!document.hidden && studio !== null) {
        svegliaStudio();
        if (visualizzatoreVero) {
            allineaOmbra();
            if (!lettore.paused) {
                ombra.play().catch(function () {});
            }
        }
    }
});

function creaFruscio() {
    const durata = 0.6;                                   // secondi di fruscio
    const lunghezza = studio.sampleRate * durata;         // quanti campioni servono
    fruscio = studio.createBuffer(1, lunghezza, studio.sampleRate);
    const campioni = fruscio.getChannelData(0);           // l'array di numeri da riempire

    for (let i = 0; i < lunghezza; i++) {
        campioni[i] = Math.random() * 2 - 1;
    }
}

// ===== EFFETTI DA MANGIANASTRI (scritti da Claude) =====
// Suona un pezzetto del tuo fruscio, passando per altri due dispositivi dello studio:
//   filtro   = lascia passare solo alcune frequenze (cambia il "colore" del rumore)
//   guadagno = una manopola del volume che possiamo muovere nel tempo
//                  fruscio → filtro → guadagno → casse
//                                              ↘ analizzatore (così le barre si muovono pure sul fruscio!)
function suonaRumore(durata, volumeMassimo, frequenzaFiltro) {
    if (studio === null) {
        return;                       // niente studio (sull'iPhone): niente fruscio
    }
    const nastro = studio.createBufferSource();
    nastro.buffer = fruscio;

    const filtro = studio.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.frequency.value = frequenzaFiltro;
    filtro.Q.value = 0.8;

    // il volume sale in fretta e poi scende piano fino a zero (dissolvenza)
    const guadagno = studio.createGain();
    const adesso = studio.currentTime;
    guadagno.gain.setValueAtTime(0, adesso);
    guadagno.gain.linearRampToValueAtTime(volumeMassimo * volume.value, adesso + durata * 0.15);
    guadagno.gain.linearRampToValueAtTime(0, adesso + durata);

    nastro.connect(filtro);
    filtro.connect(guadagno);
    guadagno.connect(studio.destination);   // il fruscio si sente...
    guadagno.connect(analizzatore);         // ...e muove anche le barre

    // parte da un punto a caso del fruscio, così ogni volta suona un po' diverso
    const partenza = Math.random() * Math.max(0, fruscio.duration - durata);
    nastro.start(adesso, partenza, durata);
}

// le "frequenze finte" per l'iPhone: si muovono da sole quando la musica suona
const datiFinti = new Uint8Array(128);
let tempoFinto = 0;

function inventaFrequenze() {
    tempoFinto = tempoFinto + 0.06;
    for (let i = 0; i < datiFinti.length; i++) {
        let obiettivo = 0;
        if (!lettore.paused) {
            // onde lente diverse per ogni fascia + un po' di caso: sembra musica che pulsa.
            // I bassi (a sinistra) sono più alti degli acuti, come nella musica vera.
            const onda = Math.sin(tempoFinto * (1.3 + i * 0.07) + i) * 0.5 + 0.5;
            const battito = Math.pow(Math.sin(tempoFinto * 4.2) * 0.5 + 0.5, 3);
            obiettivo = (120 + 100 * onda + 50 * battito + Math.random() * 40) * (1 - i / 160);
        }
        // si avvicina piano all'obiettivo, così le barre non scattano
        datiFinti[i] = datiFinti[i] + (Math.min(255, obiettivo) - datiFinti[i]) * 0.25;
    }
    return datiFinti;
}

function disegna() {
    // 1. richiama questa funzione al prossimo fotogramma (ciclo infinito)
    requestAnimationFrame(disegna);

    // 2. chiedi all'analizzatore i numeri delle frequenze (da 0 a 255).
    //    Sull'iPhone non c'è niente da analizzare (niente ombra): usiamo le frequenze "finte"
    let dati;
    if (visualizzatoreVero) {
        dati = new Uint8Array(analizzatore.frequencyBinCount);
        analizzatore.getByteFrequencyData(dati);
    } else {
        dati = inventaFrequenze();
    }

    // 3. cancella il disegno del fotogramma precedente
    pennello.clearRect(0, 0, canvas.width, canvas.height);

    // 4. calcola quanto è larga ogni barra (con 4 pixel di spazio tra una e l'altra)
    const numeroBarre = 24;
    const spazio = 4;
    const larghezzaBarra = (canvas.width - spazio * (numeroBarre - 1)) / numeroBarre;
    const raggio = larghezzaBarra / 2;              // angoli tondi come una pillola

    // la "linea del pavimento": le barre stanno sopra, il riflesso sotto
    const pavimento = canvas.height * 0.72;

    // sfumature di colore (gradienti): le barre vanno dal bianco al grigio,
    // il riflesso parte bianco trasparente e svanisce del tutto
    const coloreBarre = pennello.createLinearGradient(0, 0, 0, pavimento);
    coloreBarre.addColorStop(0, "#ffffff");
    coloreBarre.addColorStop(1, "#9a9aa0");

    const coloreRiflesso = pennello.createLinearGradient(0, pavimento, 0, canvas.height);
    coloreRiflesso.addColorStop(0, "rgba(255, 255, 255, 0.25)");
    coloreRiflesso.addColorStop(1, "rgba(255, 255, 255, 0)");

    // 5. disegna le barre una per una: è un for identico a quello del C!
    for (let i = 0; i < numeroBarre; i++) {
        // quale fascia di frequenza mostra questa barra: le prime barre sono vicine tra loro
        // (i bassi, dove c'è più musica), le ultime fanno salti più grandi verso gli acuti
        const fascia = 1 + i + Math.floor(Math.pow(i / numeroBarre, 2.2) * 80);

        // altezza minima = larghezza della barra, così nel silenzio restano dei puntini tondi
        const altezza = Math.max(larghezzaBarra, (dati[fascia] / 255) * pavimento);
        const x = i * (larghezzaBarra + spazio);
        const y = pavimento - altezza;

        // la barra
        pennello.fillStyle = coloreBarre;
        pennello.beginPath();
        pennello.roundRect(x, y, larghezzaBarra, altezza, raggio);
        pennello.fill();

        // il riflesso sul "vetro", più corto e trasparente
        pennello.fillStyle = coloreRiflesso;
        pennello.beginPath();
        pennello.roundRect(x, pavimento + 3, larghezzaBarra, altezza * 0.4, raggio);
        pennello.fill();
    }
}

// ===== LE PLAYLIST DALLA CARTELLA "musica" =====
// Il server (Live Server o Live Preview), se gli chiedi una cartella, risponde con una
// paginetta che elenca il suo contenuto. Qui la scarichiamo (fetch) e leggiamo i link.
// "async" e "await" servono perché scaricare richiede un attimo: "await" vuol dire
// "aspetta che arrivi la risposta, poi vai avanti".

const estensioniAudio = /\.(mp3|wav|m4a|ogg|flac|aac)$/i;

// legge una cartella e restituisce due elenchi di nomi: i file audio e le sottocartelle
async function leggiCartella(percorso) {
    const risultato = { file: [], cartelle: [] };
    const nomeQuestaCartella = decodeURIComponent(percorso).replace(/\/+$/, "").split("/").pop();

    const risposta = await fetch(percorso);
    if (!risposta.ok) {
        return risultato;
    }
    const pagina = new DOMParser().parseFromString(await risposta.text(), "text/html");

    for (const link of pagina.querySelectorAll("a")) {
        // Live Server scrive i percorsi con "/", Live Preview con "\": li rendiamo tutti "/"
        const indirizzo = decodeURIComponent(link.getAttribute("href") || "").replace(/\\/g, "/");
        const nome = indirizzo.replace(/\/+$/, "").split("/").pop();

        if (nome === "" || nome === ".." || nome === nomeQuestaCartella || nome.startsWith(".")) {
            continue;                 // link "indietro" o alla cartella stessa: li saltiamo
        }
        if (estensioniAudio.test(nome)) {
            risultato.file.push(nome);
        } else if (indirizzo.endsWith("/") || !/\.[a-z0-9]{2,4}$/i.test(nome)) {
            risultato.cartelle.push(nome);      // niente estensione: probabilmente è una cartella
        }
    }

    // togliamo eventuali doppioni
    risultato.file = [...new Set(risultato.file)];
    risultato.cartelle = [...new Set(risultato.cartelle)];
    return risultato;
}

// crea l'oggetto brano a partire dalla cartella e dal nome del file
function creaBrano(cartella, nomeFile) {
    return { src: cartella + encodeURIComponent(nomeFile), nome: nomeSenzaEstensione(nomeFile) };
}

// Costruisce l'elenco di tutte le playlist, da due fonti:
//   1. le playlist SALVATE NELL'APP (quelle create dal pannello: funzionano anche sul telefono)
//   2. le sottocartelle di "musica" (funzionano solo sul PC, con Live Server o Live Preview)
// "nomeDaScegliere" (facoltativo) = quale playlist mostrare dopo, ad esempio quella appena creata
async function caricaPlaylist(nomeDaScegliere) {
    playlist = [];

    // 1. playlist salvate nell'app
    try {
        const salvate = await leggiCanzoniSalvate();
        for (const canzone of salvate) {
            let lista = playlist.find(p => p.salvata && p.nome === canzone.playlist);
            if (!lista) {
                lista = { nome: canzone.playlist, brani: [], salvata: true };
                playlist.push(lista);
            }
            // URL.createObjectURL crea un indirizzo temporaneo che punta al file salvato
            lista.brani.push({ src: URL.createObjectURL(canzone.file), nome: canzone.nome });
        }
    } catch (errore) {
        console.log("Archivio delle canzoni non disponibile:", errore);
    }

    // 2. sottocartelle di "musica" (se ci sono)
    try {
        const radice = await leggiCartella("musica/");

        for (const cartella of radice.cartelle) {
            const percorso = "musica/" + encodeURIComponent(cartella) + "/";
            const dentro = await leggiCartella(percorso);
            if (dentro.file.length > 0) {
                playlist.push({ nome: cartella, brani: dentro.file.map(f => creaBrano(percorso, f)), salvata: false });
            }
        }

        // le canzoni messe direttamente in "musica" (fuori dalle sottocartelle) formano una playlist a parte
        if (radice.file.length > 0) {
            playlist.push({ nome: "Altri brani", brani: radice.file.map(f => creaBrano("musica/", f)), salvata: false });
        }
    } catch (errore) {
        // normale sul telefono: lì la cartella "musica" non c'è
    }

    console.log("Playlist trovate:", playlist.map(p => p.nome + " (" + p.brani.length + ")"));

    if (playlist.length === 0) {
        svuotaLettore();
    } else {
        let numero = playlist.findIndex(p => p.nome === nomeDaScegliere);
        if (numero === -1) {
            numero = 0;
        }
        scegliPlaylist(numero, false);
    }
    disegnaElencoPlaylist();
}

// quando non c'è nessuna playlist: lettore fermo e schermo "di benvenuto"
function svuotaLettore() {
    brani = [];
    indice = 0;
    lettore.pause();
    lettore.removeAttribute("src");
    titolo.textContent = "WALKWONDER";
    bottonePlaylist.textContent = "Playlist ▾";
    tempoAttuale.textContent = "0:00";
    tempoTotale.textContent = "0:00";
    avanzamento.value = 0;
}

// passa alla playlist numero "numero"; se "faiPartire" è vero, parte subito la musica
function scegliPlaylist(numero, faiPartire) {
    playlistAttuale = numero;
    brani = playlist[numero].brani;
    indice = 0;
    bottonePlaylist.textContent = playlist[numero].nome + " ▾";
    disegnaElencoPlaylist();

    if (faiPartire) {
        suonaBrano();
    } else {
        caricaBrano();
    }
}

// riempie il pannello con una riga (un pulsante) per ogni playlist
function disegnaElencoPlaylist() {
    elencoPlaylist.innerHTML = "";

    if (playlist.length === 0) {
        elencoPlaylist.innerHTML = '<li class="vuoto">Non hai ancora nessuna playlist. Scrivi un nome qui sotto e tocca "+ Canzoni" per sceglierle dal telefono.</li>';
        return;
    }

    playlist.forEach(function (lista, numero) {
        const riga = document.createElement("li");
        const pulsante = document.createElement("button");
        pulsante.innerHTML = "<span class='nome-playlist'></span><span class='quante'></span>";
        pulsante.children[0].textContent = lista.nome;
        pulsante.children[1].textContent = lista.brani.length + (lista.brani.length === 1 ? " brano" : " brani");
        if (numero === playlistAttuale) {
            pulsante.classList.add("attiva");
        }
        pulsante.addEventListener("click", function () {
            chiudiIlPannello();
            scegliPlaylist(numero, true);
        });
        riga.appendChild(pulsante);

        // le playlist salvate nell'app si possono eliminare (quelle delle cartelle no: sono file del PC)
        if (lista.salvata) {
            const cestino = document.createElement("button");
            cestino.className = "elimina";
            cestino.textContent = "✕";
            cestino.setAttribute("aria-label", "Elimina la playlist " + lista.nome);
            cestino.addEventListener("click", async function () {
                if (confirm('Eliminare la playlist "' + lista.nome + '" e le sue canzoni dall\'app?')) {
                    await eliminaPlaylistSalvata(lista.nome);
                    await caricaPlaylist();
                }
            });
            riga.appendChild(cestino);
        }

        elencoPlaylist.appendChild(riga);
    });
}

function apriIlPannello() {
    pannello.hidden = false;
    bottonePlaylist.setAttribute("aria-expanded", "true");
}

function chiudiIlPannello() {
    pannello.hidden = true;
    bottonePlaylist.setAttribute("aria-expanded", "false");
}

caricaPlaylist();

// ===== APP PER IL TELEFONO: attiva il service worker (sw.js) =====
// Sul tuo PC (localhost / 127.0.0.1) lo teniamo spento: altrimenti, mentre modifichi i file,
// potresti vedere la copia vecchia salvata invece di quella nuova.
// Per provarlo comunque sul PC aggiungi ?sw all'indirizzo (es. http://127.0.0.1:3000/?sw).
const sulMioPC = ["localhost", "127.0.0.1"].includes(location.hostname);
if ("serviceWorker" in navigator && (!sulMioPC || location.search.includes("sw"))) {
    navigator.serviceWorker.register("sw.js");
}

// ===== SCHERMATA DI BLOCCO DEL TELEFONO =====
// Sui telefoni (e nella barra di Windows) mostra titolo e playlist, con i tasti
// play/pausa/avanti/indietro anche a schermo bloccato.
function aggiornaSchermataBlocco() {
    if (!("mediaSession" in navigator) || brani.length === 0) {
        return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
        title: brani[indice].nome,
        artist: playlist[playlistAttuale] ? playlist[playlistAttuale].nome : "WALKWONDER",
        album: "WALKWONDER",
        artwork: [{ src: "icone/icona-512.png", sizes: "512x512", type: "image/png" }]
    });
}

// dice al telefono se stiamo suonando o siamo in pausa (per il tasto giusto sulla schermata di blocco)
function aggiornaStatoBlocco() {
    if ("mediaSession" in navigator) {
        navigator.mediaSession.playbackState = lettore.paused ? "paused" : "playing";
    }
}

// I comandi della schermata di blocco fanno ESATTAMENTE quello che dicono:
// "play" fa partire, "pausa" mette in pausa (prima entrambi "cliccavano" il tasto ▶❚❚,
// che inverte: se il telefono mandava due comandi di fila, la musica si impallava)
if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", function () {
        svegliaStudio();
        lettore.play();
    });
    navigator.mediaSession.setActionHandler("pause", function () {
        lettore.pause();
    });
    navigator.mediaSession.setActionHandler("nexttrack", function () { successivo.click(); });
    navigator.mediaSession.setActionHandler("previoustrack", function () { precedente.click(); });
}

// ===== EVENTI =====

bottonePlaylist.addEventListener("click", function () {
    if (pannello.hidden) {
        apriIlPannello();
    } else {
        chiudiIlPannello();
    }
});

chiudiPannello.addEventListener("click", chiudiIlPannello);

// ===== CREARE UNA PLAYLIST DAL TELEFONO =====
// Tocchi "+ Canzoni" → si apre la scelta dei file del telefono → le canzoni scelte
// vengono salvate nell'app con il nome che hai scritto.
// Se scrivi il nome di una playlist che esiste già, le canzoni si aggiungono a quella.
const nomeNuova = document.getElementById("nome-nuova");
const aggiungiCanzoni = document.getElementById("aggiungi-canzoni");
const fileCanzoni = document.getElementById("file-canzoni");

aggiungiCanzoni.addEventListener("click", function () {
    fileCanzoni.click();              // "clicca" per noi il pulsante nascosto che apre i file
});

fileCanzoni.addEventListener("change", async function () {
    if (fileCanzoni.files.length === 0) {
        return;
    }

    // teniamo solo le canzoni: file con un tipo "audio" oppure con un'estensione audio
    const canzoni = [...fileCanzoni.files].filter(f => f.type.startsWith("audio/") || estensioniAudio.test(f.name));
    const scartati = fileCanzoni.files.length - canzoni.length;
    if (canzoni.length === 0) {
        alert("Nessuno dei file scelti è una canzone (servono file mp3, m4a, wav...).");
        fileCanzoni.value = "";
        return;
    }
    if (scartati > 0) {
        alert(scartati + (scartati === 1 ? " file non era una canzone ed è stato saltato." : " file non erano canzoni e sono stati saltati."));
    }

    const nome = nomeNuova.value.trim() || "Playlist " + (playlist.filter(p => p.salvata).length + 1);

    aggiungiCanzoni.disabled = true;
    aggiungiCanzoni.textContent = "Salvo...";
    try {
        await salvaCanzoni(nome, canzoni);
        nomeNuova.value = "";
        await caricaPlaylist(nome);
    } catch (errore) {
        alert("Non sono riuscito a salvare le canzoni. Forse la memoria del telefono è piena.");
        console.log(errore);
    }
    aggiungiCanzoni.disabled = false;
    aggiungiCanzoni.textContent = "+ Canzoni";
    fileCanzoni.value = "";           // così puoi riscegliere gli stessi file un'altra volta
});

bottone.addEventListener("click", function () {
    if (brani.length === 0) {
        return;                       // niente canzoni: il tasto non fa niente
    }
    if (studio === null) {
        preparaAudio();
    }
    svegliaStudio();

    if (lettore.paused) {
        lettore.play();
    } else {
        lettore.pause();
    }
});

volume.addEventListener("input", function () {
    lettore.volume = volume.value;
});

// sull'iPhone il cursore non potrebbe funzionare: lo nascondiamo (si usano i tasti laterali)
if (volumeBloccato) {
    document.querySelector(".fader").hidden = true;
}

successivo.addEventListener("click", function () {
    if (brani.length > 0) {
        prossimoBrano();
    }
});

precedente.addEventListener("click", function () {
    if (brani.length === 0) {
        return;
    }
    indice = indice - 1;
    if (indice < 0) {
        indice = brani.length - 1;
    }
    suonaBrano();
});

lettore.addEventListener("loadedmetadata", function () {
    avanzamento.max = lettore.duration;
    tempoTotale.textContent = formattaTempo(lettore.duration);
});

lettore.addEventListener("timeupdate", function () {
    avanzamento.value = lettore.currentTime;
    tempoAttuale.textContent = formattaTempo(lettore.currentTime);
});

avanzamento.addEventListener("input", function () {
    lettore.currentTime = avanzamento.value;
});

lettore.addEventListener("ended", function () {
    prossimoBrano();
});

// clic meccanico: ogni tasto rotondo, quando lo premi, fa un "tic" brevissimo.
// È lo stesso fruscio, ma lungo solo 3 centesimi di secondo e più acuto.
// Sui telefoni Android il tasto fa anche vibrare leggermente il telefono.
for (const tasto of document.querySelectorAll(".tasto")) {
    tasto.addEventListener("click", function () {
        if (studio !== null) {
            suonaRumore(0.03, 0.6, 1800);
        }
        if (navigator.vibrate) {
            navigator.vibrate(8);
        }
    });
}

// ===== GESTI TOUCH (funzionano anche con il mouse) =====
// "pointer" è un evento unico per dito, mouse e penna.
// Quando il dito si appoggia salviamo la posizione; quando si alza guardiamo quanto si è spostato:
//   - spostato tanto in orizzontale  → scorrimento: verso sinistra = brano dopo, verso destra = brano prima
//   - quasi fermo sulla cassetta     → tocco: play / pausa
function aggiungiGesti(elemento, toccoFaPlay) {
    let inizioX = 0;
    let inizioY = 0;

    elemento.addEventListener("pointerdown", function (evento) {
        inizioX = evento.clientX;
        inizioY = evento.clientY;
    });

    elemento.addEventListener("pointerup", function (evento) {
        const dx = evento.clientX - inizioX;
        const dy = evento.clientY - inizioY;

        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            if (dx < 0) {
                successivo.click();
            } else {
                precedente.click();
            }
        } else if (toccoFaPlay && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
            bottone.click();
        }
    });
}

aggiungiGesti(document.querySelector(".finestra"), true);
aggiungiGesti(titolo, false);
aggiungiGesti(canvas, false);

// ===== TASTIERA (per quando usi il computer) =====
// barra spaziatrice = play/pausa, frecce destra/sinistra = brano dopo/prima, Esc = chiudi playlist
document.addEventListener("keydown", function (evento) {
    const dentroUnCampo = evento.target.matches("input, button");
    if (evento.key === " " && !dentroUnCampo) {
        evento.preventDefault();
        bottone.click();
    } else if (evento.key === "ArrowRight" && !dentroUnCampo) {
        successivo.click();
    } else if (evento.key === "ArrowLeft" && !dentroUnCampo) {
        precedente.click();
    } else if (evento.key === "Escape") {
        chiudiIlPannello();
    }
});
