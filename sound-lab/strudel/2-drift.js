// DRIFT · Lo-fi · Re minore
// ---- VALORI MODIFICABILI DALL'UTENTE ----
const bpm = 80       // 60 – 100
const beats = 3      // 2 – 6  (colpi di kick nella battuta)
const tono = 0       // -6 – +6 semitoni
const filtro = 2000  // 300 – 5000 Hz (scuro → brillante)
// -----------------------------------------
setcpm(bpm / 4)
stack(
  s("bd").euclid(beats, 8).gain(.9),
  s("~ sd").gain(.6),
  s("hh*8").gain(.25).swingBy(1/3, 4),
  note("<[d2] [g2] [bb1] [a1]>").transpose(tono).s("sine").decay(.8).sustain(0).gain(.8),
  note("<[d3,f3,a3,c4] [g3,bb3,d4,f4] [bb2,d3,f3,a3] [a2,c#3,e3,g3]>").struct("x ~ ~ ~ ~ ~ x ~")
    .transpose(tono).s("triangle").lpf(filtro).decay(.6).sustain(0).gain(.4)
)
