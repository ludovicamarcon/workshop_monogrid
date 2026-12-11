// Oggetti d'esempio per l'archivio del giardino splat: servono a provare la visita senza dover depositare niente.
// Li usano scripts/semina-oggetti.mjs e il pannello Tweakpane del totem. Sono 16, tra 15 e 45 m dalla partenza dell'insetto
// (circa -6.5, -10.4): una meta' lungo il percorso verso usmaradio, gli altri sparsi nel giardino. Le posizioni sono state
// scelte sul suolo del giardino, lontano da muri e da punti pieni (occupancy), e a piu' di 8 m una dall'altra.
// Materiali 0-4: acciaio, corteccia, cemento, vetro, pelo. Tracce 0-3: Pulse, Drift, Neon, Glass (4 oggetti per traccia):
// ognuno ha BPM, tonalita', equalizzatore (2-8 punti) e, in molti casi, un beat propri, cosi' suonano tutti diversi.
// I BPM stanno nei limiti di ogni traccia (Pulse 100-145, Drift 60-100, Neon 90-130, Glass 50-100).
// Ognuno ha anche la `forma` (vedi forma.js), generata in modo deterministico da EQ, BPM, tonalita', beat e materiale:
// stesse spine, macchie e onde della sfera del Sound Lab. Lo stesso modulo la calcola per lo script di semina e per il pannello Tweakpane.
import { formaDaParametri } from './forma.js'
const EQ = (...n) => n.map(([t, f, g, q]) => ({ t, f, g, q }))
// beat: 16 passi per cassa, rullante e charleston ('x' = colpo); stringa di 48 caratteri 0/1 come nell'archivio
const BEAT = (k, s, h) => [k, s, h].map(r => [...r].map(c => (c === 'x' ? '1' : '0')).join('')).join('')
const B4 = BEAT('x...x...x...x...', '....x.......x...', '..x...x...x...x.') // quattro quarti
const SPEZZATO = BEAT('x..x..x...x..x..', '....x......x....', 'x.x.x.x.x.x.x.xx')
const RADO = BEAT('x.......x.......', '............x...', '....x.......x...')
const DUB = BEAT('x.....x...x.....', '....x.......x...', 'x...x...x...x...')
const MEZZO = BEAT('x.......x..x....', '........x.......', 'x.x.x.x.x.x.x.x.')
const FITTO = BEAT('x.x...x...x.x...', '....x..x....x...', 'xxxxxxxxxxxxxxxx')

const PROVA = [
  // lungo il percorso verso usmaradio
  { username: 'Marta', materiale: 0, traccia: 0, bpm: 142, tonalita: 4, g: 2, pos: { x: -16, y: 0.01, z: 1.7 }, beat: B4, eq: EQ(['lowshelf', 90, 10, 0.7], ['peaking', 250, 4, 1], ['highshelf', 9000, -3, 0.7]) }, // bassi forti
  { username: 'Luca', materiale: 1, traccia: 1, bpm: 66, tonalita: -3, g: 5, pos: { x: -9, y: -0.09, z: 10.7 }, eq: EQ(['lowshelf', 100, 5, 0.7], ['peaking', 600, -7, 1.1], ['peaking', 1200, -8, 1.4], ['highshelf', 6500, 6, 0.7]) }, // «scooped»
  { username: 'Sofia', materiale: 3, traccia: 2, bpm: 96, tonalita: 2, g: 7, pos: { x: -20, y: -0.03, z: 10.7 }, beat: DUB, eq: EQ(['lowshelf', 100, 0, 0.7], ['highshelf', 8000, 0, 0.7]) }, // piatta
  { username: 'Davide', materiale: 2, traccia: 3, bpm: 58, tonalita: 0, g: 0, pos: { x: -28, y: -0.9, z: 13.7 }, eq: EQ(['highshelf', 4500, 9, 0.7], ['peaking', 11000, 4, 2]) }, // acuta, brillante
  { username: 'Giulia', materiale: 4, traccia: 0, bpm: 118, tonalita: -5, g: 9, pos: { x: -14, y: -0.48, z: 23.7 }, beat: SPEZZATO, eq: EQ(['lowshelf', 400, -12, 0.7], ['peaking', 1800, 8, 2.5], ['highshelf', 4000, -10, 0.7]) }, // «telefono»
  { username: 'Yuki', materiale: 3, traccia: 2, bpm: 124, tonalita: 6, g: 3, pos: { x: -23, y: -0.27, z: 23.7 }, beat: FITTO, eq: EQ(['lowshelf', 70, 6, 0.7], ['peaking', 400, -5, 1.5], ['peaking', 2500, 4, 1.2], ['peaking', 6000, -4, 2], ['highshelf', 12000, 6, 0.7]) },
  // sparsi nel giardino
  { username: 'Amara', materiale: 0, traccia: 1, bpm: 88, tonalita: 1, g: 6, pos: { x: 6, y: -0.23, z: -19.3 }, beat: MEZZO, eq: EQ(['lowshelf', 220, 6, 0.7], ['peaking', 3000, -4, 1.5], ['highshelf', 8000, -8, 0.7]) }, // calda, scura
  { username: 'Noor', materiale: 4, traccia: 3, bpm: 78, tonalita: -6, g: 1, pos: { x: 1, y: -4.5, z: -31.3 }, eq: EQ(['lowshelf', 60, 5, 0.7], ['peaking', 150, -4, 2], ['peaking', 400, 3, 3], ['peaking', 900, -6, 4], ['peaking', 2000, 5, 3], ['peaking', 4000, -3, 2.5], ['peaking', 8000, 6, 3], ['highshelf', 12000, -5, 0.7]) }, // 8 punti
  { username: 'Jonas', materiale: 2, traccia: 0, bpm: 128, tonalita: 0, g: 4, pos: { x: 32, y: -0.15, z: 12.7 }, beat: RADO, eq: EQ(['peaking', 80, 8, 3], ['peaking', 5000, 3, 1]) },
  { username: 'Elodie', materiale: 3, traccia: 1, bpm: 74, tonalita: 3, g: 8, pos: { x: -34, y: 5.07, z: -39.3 }, eq: EQ(['lowshelf', 150, 3, 0.7], ['highshelf', 3000, -9, 0.7]) }, // ovattata
  { username: 'Kofi', materiale: 1, traccia: 2, bpm: 110, tonalita: -2, g: 2, pos: { x: 34, y: -0.54, z: -21.3 }, beat: B4, eq: EQ(['lowshelf', 100, -6, 0.7], ['peaking', 1000, 9, 1.8], ['highshelf', 9000, -4, 0.7]) }, // nasale
  { username: 'Mei', materiale: 0, traccia: 3, bpm: 90, tonalita: 5, g: 5, pos: { x: 12, y: -0.7, z: 29.7 }, beat: DUB, eq: EQ(['lowshelf', 80, -10, 0.7], ['peaking', 6000, 5, 1.5], ['peaking', 15000, 3, 1], ['highshelf', 11000, 7, 0.7]) }, // aerea
  { username: 'Tomas', materiale: 1, traccia: 0, bpm: 104, tonalita: -4, g: 7, pos: { x: -36, y: -0.7, z: -14.3 }, beat: MEZZO, eq: EQ(['lowshelf', 200, 8, 0.7], ['peaking', 500, -4, 1], ['peaking', 2200, 3, 1.2], ['peaking', 7000, -5, 1.5]) },
  { username: 'Ines', materiale: 4, traccia: 1, bpm: 97, tonalita: 2, g: 0, pos: { x: 23, y: -0.95, z: -43.3 }, eq: EQ(['peaking', 300, -8, 2], ['peaking', 1500, -5, 1.5], ['highshelf', 5000, 4, 0.7]) },
  { username: 'Rafa', materiale: 2, traccia: 2, bpm: 128, tonalita: -1, g: 9, pos: { x: 12, y: 0.19, z: 2.7 }, beat: SPEZZATO, eq: EQ(['lowshelf', 140, 4, 0.7], ['peaking', 1600, 6, 3], ['peaking', 3200, -6, 3], ['highshelf', 9000, 5, 0.7]) },
  { username: 'Aya', materiale: 0, traccia: 3, bpm: 64, tonalita: -3, g: 3, pos: { x: -1, y: -1.79, z: -53.3 }, beat: RADO, eq: EQ(['peaking', 120, 7, 2], ['peaking', 950, -4, 1], ['peaking', 5500, 6, 2.5], ['highshelf', 14000, -8, 0.7]) },
]

export const OGGETTI_PROVA = PROVA.map(o => ({ ...o, forma: formaDaParametri(o) }))
