// GLASS · Ambient · Do maggiore
// ---- VALORI MODIFICABILI DALL'UTENTE ----
const bpm = 72       // 50 – 100
const beats = 2      // 1 – 4  (colpi di kick nella battuta)
const tono = 0       // -6 – +6 semitoni
const filtro = 2500  // 300 – 6000 Hz (scuro → brillante)
// -----------------------------------------
setcpm(bpm / 4)
stack(
  s("bd").euclid(beats, 8).gain(.6),
  s("hh*4").gain(.15),
  note("<[c3,e3,g3,b3] [a2,c3,e3,g3] [f2,a2,c3,e3] [g2,b2,d3,f3]>").transpose(tono).s("triangle").lpf(filtro).attack(.8).release(1.5).gain(.35),
  note("c5 ~ e5 ~ g5 ~ d5 ~").transpose(tono).s("sine").decay(1).sustain(0).gain(.3).room(.8)
)
