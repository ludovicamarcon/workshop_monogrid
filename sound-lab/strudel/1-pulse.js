// PULSE · House · La minore
// ---- VALORI MODIFICABILI DALL'UTENTE ----
const bpm = 124      // 100 – 145
const beats = 4      // 2 – 8  (colpi di kick nella battuta)
const tono = 0       // -6 – +6 semitoni
const filtro = 4000  // 400 – 8000 Hz (scuro → brillante)
// -----------------------------------------
setcpm(bpm / 4)
stack(
  s("bd").euclid(beats, 8).gain(1),
  s("~ cp").gain(.7),
  s("hh*8").gain(.35),
  note("a1 ~ a1 a1 ~ a1 ~ a1").transpose(tono).s("sawtooth").lpf(filtro / 4).decay(.15).sustain(0).gain(.6),
  note("<[a3,c4,e4] [a3,c4,e4] [f3,a3,c4] [g3,b3,d4]>").struct("~ x ~ ~ ~ x ~ ~")
    .transpose(tono).s("sawtooth").lpf(filtro).decay(.12).sustain(0).gain(.35)
)
