// NEON · Synthwave · Mi minore
// ---- VALORI MODIFICABILI DALL'UTENTE ----
const bpm = 108      // 90 – 130
const beats = 4      // 2 – 8  (colpi di kick nella battuta)
const tono = 0       // -6 – +6 semitoni
const filtro = 3500  // 500 – 7000 Hz (scuro → brillante)
// -----------------------------------------
setcpm(bpm / 4)
stack(
  s("bd").euclid(beats, 8).gain(1),
  s("~ sd").gain(.7),
  s("hh*8").gain(.3),
  note("<e2 c2 g2 d2>*8").transpose(tono).s("sawtooth").lpf(filtro / 4).decay(.12).sustain(0).gain(.55),
  note("<[e3,g3,b3] [c3,e3,g3] [g3,b3,d4] [d3,f#3,a3]>").transpose(tono).s("sawtooth").lpf(filtro).attack(.2).release(.5).gain(.22),
  note("<[e4 g4 b4 g4] [c4 e4 g4 e4] [g4 b4 d5 b4] [d4 f#4 a4 f#4]>*2").transpose(tono).s("square").lpf(filtro).decay(.1).sustain(0).gain(.2)
)
