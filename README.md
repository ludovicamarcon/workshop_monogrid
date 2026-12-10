# Guida installazione · Università di San Marino, Dipartimento di Design

Passo 1: scelta e personalizzazione della guida (farfalla, coccinella, ape, libellula) con modelli 3D in tempo reale.

## Avvio
Servi la cartella con un server locale (non aprire il file con doppio clic, per via dei moduli del browser):

    cd guida-installazione
    python3 -m http.server 8080

Poi apri http://localhost:8080 (consigliato Chrome o Safari, a schermo intero per l'installazione).

## File
- `index.html`: pagina completa (HTML, CSS, JS e modelli 3D generati da codice).
- `three.min.js`: three.js r128 (MIT), copia locale, nessuna rete necessaria tranne il font Inter (ha un fallback di sistema).

## Personalizzazione
- Insetti e valori di partenza: array `A` nello script (nome, specie latina, colore/ali/antenne iniziali).
- Controlli: array `SL` (colore, numero di ali, stile antenne).
- Modelli: funzioni `mkButterfly`, `mkLadybug`, `mkBee`, `mkDragonfly`.

## Per collegare il passo successivo
Alla conferma la scelta viene salvata in `localStorage` con chiave `guida-unirsm5`:
`{cur, done, P:[{h,w,a,name} x4]}`. `cur` è l'indice dell'insetto (0 farfalla, 1 coccinella, 2 ape, 3 libellula), `h` il colore (0-359), `w` le ali (0,1,2 = 2,4,6), `a` lo stile antenne (0-3).

## Demo «Personalizza la tua guida» (insetti 3D iridescenti)
Cartella `demo-personalizza-guida/`: guida su iPad + schermo 9:16 con l'insetto finale (anche ibridi di due insetti), effetto cromato con morphing dei colori. `sito/` è la versione pronta (online su `/demo-personalizza-guida/sito/`), `progetto/` il codice (Vue 3 + Vite + Three.js). Istruzioni in `demo-personalizza-guida/LEGGIMI.txt`.
