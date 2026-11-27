// =========================================================
// effetti.js: effetti puramente estetici (scritti da Claude)
// Il tuo codice del lettore resta in script.js.
// =========================================================

// ----- 1. Il lettore si inclina un po' seguendo il mouse -----
const radioScatola = document.querySelector(".radio");

// Solo su computer con il mouse, e solo se l'utente non ha chiesto
// di ridurre le animazioni nelle impostazioni del sistema.
const puoMuoversi = window.matchMedia(
    "(hover: hover) and (prefers-reduced-motion: no-preference)"
).matches;

if (puoMuoversi) {
    window.addEventListener("pointermove", function (evento) {
        // posizione del mouse da -0.5 (sinistra/alto) a +0.5 (destra/basso)
        const x = evento.clientX / window.innerWidth - 0.5;
        const y = evento.clientY / window.innerHeight - 0.5;

        radioScatola.style.setProperty("--ry", (x * 10) + "deg");
        radioScatola.style.setProperty("--rx", (-y * 8 + 2) + "deg");
        radioScatola.style.setProperty("--lx", (50 + x * 80) + "%");
        radioScatola.style.setProperty("--ly", (50 + y * 80) + "%");
    });
}

// ----- 2. Le bobine della cassetta girano solo quando c'è musica -----
// "play" e "pause" sono eventi che il lettore audio lancia da solo.
// (Il nome è diverso da "lettore" perché quella variabile esiste già in script.js)
const audioPerEffetti = document.getElementById("lettore");

audioPerEffetti.addEventListener("play", function () {
    document.body.classList.add("suona");
});

audioPerEffetti.addEventListener("pause", function () {
    document.body.classList.remove("suona");
});
