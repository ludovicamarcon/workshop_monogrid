// Coccinella a 7 punti: cupola lucida, elitre sollevabili, ali membranose sotto.
import * as THREE from 'three'
import { createBuilder, makePart, addLeg, veinCollector, finalize, makeWingObject, stripWing, gridMembrane, bez3, ts, uni, capprof, smoothstep } from './common.js'

const PIV = [70, 100, 0]            // cerniera delle elitre (davanti, sul dorso)
const DC = [-20, 10, 0], RX = 150, RY = 115, RZ = 125
// i 7 punti neri sulle elitre: [x, z, raggio] nelle coordinate dell'elitra (z vale per entrambi i lati)
const PUNTI = [[15, 0, 18], [-30, 78, 25], [-90, 40, 26], [-155, 75, 24]]
const punto = (p) => PUNTI.reduce((m, q) => Math.max(m, 1 - smoothstep(0.9, 1, Math.hypot(p[0] - q[0], Math.abs(p[2]) - q[1]) / q[2])), 0)

// mezza cupola (un'elitra) in coordinate relative alla cerniera
function elytron(s) {
  const b = createBuilder()
  const nu = 44, nv = 36, P = [], C = []
  for (let i = 0; i < nu; i++) {
    const th = 0.2 + (Math.PI - 0.2) * i / (nu - 1), row = []
    for (let j = 0; j < nv; j++) {
      const ph = (Math.PI / 2 + 0.55) * j / (nv - 1)
      row.push([DC[0] + RX * Math.cos(th) - PIV[0], DC[1] + RY * Math.sin(th) * Math.cos(ph) - PIV[1], s * RZ * Math.sin(th) * Math.sin(ph)])
    }
    P.push(row); C.push([DC[0] - PIV[0], DC[1] - PIV[1], 0])
  }
  b.surface(P, C, { closed: false, dark: punto, name: 'elitra' })
  return b
}

function bodyParts() {
  const b = createBuilder()
  // pronotum con due macchie chiare davanti, il resto scuro
  const pale = (p) => 0.88 * (1 - smoothstep(30, 20, Math.hypot(p[0] - 150, Math.abs(p[2]) - 60)))
  b.ellipsoid([108, 4, 0], 52, 78, 92, 36, 48, { dark: (p) => 0.88 - pale(p) + 0.0, ru: 8, rv: 10, name: 'pronoto' })
  // testa piccola, occhi
  const HC = [168, -10, 0]
  b.ellipsoid(HC, 28, 34, 52, 26, 36, { fur: 0.3, furLen: [4, 7], dark: 0.5, ru: 5, rv: 8, name: 'testa' })
  for (const s of [1, -1]) b.ellipsoid([HC[0] + 8, HC[1] + 8, s * 40], 14, 20, 12, 22, 28, { kind: 1, name: 'occhio' })
  // antenne a clava, corte
  for (const s of [1, -1]) {
    const A = uni(10).map((t) => bez3([192, 0, s * 16], [216, 10, s * 28], [236, -6, s * 46], t))
    const rx = A.map((_, i) => (i < 6 ? 2.6 : 2.6 + 3.8 * Math.sin((i - 5) / 5 * Math.PI * 0.8)))
    rx[9] *= 0.35
    b.loft(A, rx, rx.slice(), [0, 0, 1], 8, { kind: 2, w: 0.6, ru: 9, rv: 0, name: 'antenna' })
  }
  // parte inferiore (addome ventrale), scura
  b.ellipsoid([-20, -42, 0], 140, 46, 96, 34, 44, { dark: 0.85, ru: 6, rv: 8, name: 'ventre' })
  // zampe corte e robuste
  const rad = [[12, 10], [10, 8], [7, 6], [5, 5], [5, 4.5]]
  for (const s of [1, -1]) {
    const L = (att, j) => addLeg(b, att, j.map((p) => [p[0], p[1], p[2] * s]), rad, { fur: 0.4, furLen: [4, 7], w: 0.9, nv: 12 })
    L([95, -58, s * 46], [[120, -85, 80], [140, -118, 98], [150, -134, 104], [157, -146, 108], [163, -154, 112]])
    L([15, -72, s * 66], [[15, -100, 105], [20, -138, 130], [26, -154, 136], [31, -164, 140], [36, -172, 144]])
    L([-60, -70, s * 66], [[-75, -97, 110], [-95, -135, 135], [-103, -150, 140], [-110, -160, 144], [-117, -168, 148]])
  }
  return b
}

function hindWing(skin, s) {
  const w = stripWing({ s, base: [0, 0, 0], L: 190, Wd: 70, el: 0, sweep: 30, bow: 0.05, name: 'posteriore' })
  const mg = gridMembrane(w.pos, 22, 14)
  const vc = veinCollector()
  vc.poly([...vc.curve((u) => w.pos(u, 1), 0, 1, 30), ...vc.curve((u) => w.pos(u, -1), 1, 0, 30)], 0.9)
  for (const fr of [-0.6, -0.15, 0.3, 0.7]) vc.poly(vc.curve((u) => w.pos(u, fr), 0.02, 0.92, 24), 0.7, 0.35)
  for (let k = 0; k < 8; k++) { const u = 0.18 + k * 0.09; vc.poly([w.pos(u, -0.6), w.pos(u + 0.02, 0.7)], 0.4) }
  const g = makeWingObject(skin, mg, vc.geometry())
  g.position.set(30, 84, s * 18)
  return g
}

export function createCoccinella(skin) {
  const content = new THREE.Group()
  content.add(makePart(skin, bodyParts()))
  const ely = [], wings = []
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.add(makePart(skin, elytron(s)))
    e.position.set(...PIV)
    content.add(e); ely.push({ g: e, s })
    const w = hindWing(skin, s); content.add(w); wings.push({ g: w, s })
  }
  const api = finalize(content, { name: 'coccinella', defaults: { battito: 14, inclinazione: 8 }, fit: 1.3, flapsPerLoop: 1 })
  api.pose = ({ angle, loop, tiltDeg, floatAmp = 0.09, open = 14 }) => {
    api.root.rotation.y = angle
    api.tilt.rotation.z = THREE.MathUtils.degToRad(tiltDeg)
    api.root.position.y = Math.sin(loop * Math.PI * 2 * 2) * floatAmp * 0.6
    const th = THREE.MathUtils.degToRad(open)
    for (const e of ely) { e.g.rotation.z = -th; e.g.rotation.x = -e.s * th * 0.35 }
    // le ali membranose si aprono verso i lati quando le elitre si sollevano
    const psi = THREE.MathUtils.degToRad(Math.max(0, open - 6) * 1.5)
    for (const w of wings) { w.g.rotation.y = w.s * psi; w.g.rotation.z = -th * 0.5 }
  }
  return api
}
