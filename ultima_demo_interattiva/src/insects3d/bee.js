// Ape: corpo a segmenti, testa con occhi composti, zampe con cestello, 4 ali con nervature.
import * as THREE from 'three'
import { buildBody, buildWing, WING_DEFS } from './geometry.js'
import { makePart, makeWingObject, finalize } from './common.js'

const FLAPS_PER_LOOP = 12 // battiti d'ala per giro: cosi' il loop e' perfetto

export function createBee(skin) {
  const content = new THREE.Group()
  content.add(makePart(skin, buildBody()))
  const wings = []
  for (const w of WING_DEFS) {
    const { membrane, veins } = buildWing(w)
    const g = makeWingObject(skin, membrane, veins)
    g.position.set(...w.base)
    content.add(g)
    wings.push({ g, s: w.s, big: w.big })
  }
  const api = finalize(content, { name: 'ape', defaults: { battito: 14, inclinazione: 8 }, flapsPerLoop: FLAPS_PER_LOOP })
  // pose deterministica: loop in [0,1) per il battito e il fluttuare, angle in radianti
  api.pose = ({ angle, loop, flapAmp, tiltDeg, floatAmp = 0.09 }) => {
    api.root.rotation.y = angle
    api.tilt.rotation.z = THREE.MathUtils.degToRad(tiltDeg)
    api.root.position.y = Math.sin(loop * Math.PI * 2 * 2) * floatAmp
    const amp = THREE.MathUtils.degToRad(flapAmp)
    for (const w of wings) {
      const ph = loop * Math.PI * 2 * FLAPS_PER_LOOP + (w.big ? 0 : 0.5)
      // battito oscillante attorno a una posa a riposo leggermente sollevata
      w.g.rotation.x = -w.s * amp * Math.sin(ph)
      w.g.rotation.y = w.s * amp * 0.25 * Math.sin(ph)
    }
  }
  return api
}
