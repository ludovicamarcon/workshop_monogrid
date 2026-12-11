import { createBee } from './bee.js'
import { createFarfalla } from './farfalla.js'
import { createCoccinella } from './coccinella.js'
import { createLibellula } from './libellula.js'

export const INSECTS = { ape: createBee, farfalla: createFarfalla, coccinella: createCoccinella, libellula: createLibellula }

// Costruzione e posa degli insetti: gli altri file chiedono un insetto e lo mettono in posa da qui.
const FLAP_HZ = { ape: 5, farfalla: 1.6, coccinella: 1.2, libellula: 4 } // battiti al secondo, a battito 100%

// costruisce un insetto (con la skin data) e ne misura la lunghezza a riposo
export function buildInsect(id, skin) {
  const m = INSECTS[id](skin)
  m.id = id
  m.flapHz = FLAP_HZ[id]
  m.pose({ angle: -Math.PI / 2, loop: 0, flapAmp: 0, tiltDeg: 0, floatAmp: 0 })
  m.root.updateMatrixWorld(true)
  return m
}

// mette in posa l'insetto. phase = battiti fatti finora (cresce di continuo); battito = 0..1
// angle = rotazione sull'asse verticale (con -PI/2 guarda verso +Z)
export function poseInsect(m, { angle, phase, battito, floatAmp = 0, tiltDeg = m.defaults.inclinazione }) {
  const loop = (phase / m.flapsPerLoop) % 1
  const b = Math.max(0, Math.min(1, battito))
  const wave = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2)
  m.pose({
    angle, loop, tiltDeg, floatAmp,
    flapAmp: m.defaults.battito * b * 1.6,          // al 60% (valore di base) = ampiezza del modello
    open: 5 + 18 * b * wave                          // elitre della coccinella
  })
}
