// Costruzione e posa degli insetti: gli altri file chiedono un insetto e lo mettono in posa da qui.
// I modelli sono quelli di holyyvia (vedi modelli.js). Un ibrido ha corpo, testa, antenne e zampe del primo
// insetto; ali del secondo (con le elitre se il secondo e' la coccinella).
import * as THREE from 'three'
import { modelli, caricaInsetti, insettiPronti } from './modelli.js'

export { caricaInsetti, insettiPronti }

const FLAP_HZ = { ape: 5, farfalla: 1.6, coccinella: 1.2, libellula: 4 }      // battiti al secondo, a battito 100%
const FLAPS_PER_LOOP = { ape: 12, farfalla: 3, coccinella: 1, libellula: 12 } // battiti per giro: il loop e' perfetto
const DEFAULTS = { ape: { battito: 14, inclinazione: 8 }, farfalla: { battito: 45, inclinazione: 6 }, coccinella: { battito: 14, inclinazione: 8 }, libellula: { battito: 8, inclinazione: 0 } }
const FIT = { ape: 1, farfalla: 1.05, coccinella: 1.3, libellula: 0.92 }       // margine nell'inquadratura
const ELEV = { libellula: 24 }                                                 // elevazione della camera (gradi)

const rad = THREE.MathUtils.degToRad
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// misura il contenuto: lo centra sull'asse verticale e trova il raggio vero di rotazione
function fitContent(content) {
  content.position.set(0, 0, 0)
  content.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(content)
  const c = box.getCenter(new THREE.Vector3())
  content.position.set(-c.x, -c.y, -c.z)
  let radius = 0.01
  const v = new THREE.Vector3()
  content.traverse(o => {
    const pa = o.geometry && o.geometry.attributes.position
    if (!pa) return
    for (let i = 0; i < pa.count; i += 2) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); radius = Math.max(radius, Math.hypot(v.x - c.x, v.z - c.z)) }
  })
  return { radius, height: box.max.y - box.min.y }
}

// aggancia un'ala (o elitra) con il perno sulla sua radice; in un ibrido la radice va sul corpo del primo insetto
function attach(parent, skin, piece, { pos, scale }) {
  const pivot = new THREE.Group()
  pivot.position.copy(pos); pivot.scale.setScalar(scale)
  const mesh = new THREE.Mesh(piece.geometry, skin.wing)
  mesh.position.copy(piece.root).negate()
  mesh.renderOrder = 10
  pivot.add(mesh); parent.add(pivot)
  return { g: pivot, side: piece.side, fore: piece.fore }
}

// costruisce un insetto e ne misura la lunghezza a riposo.
// ids = un id (insetto puro) oppure [id] / [id1, id2]: con due, ibrido (corpo del primo, ali del secondo)
export function buildInsect(ids, skin) {
  const list = Array.isArray(ids) ? ids : [ids]
  const A = modelli[list[0]]
  if (!A) throw new Error('modelli degli insetti non ancora caricati')
  const B = list.length > 1 && modelli[list[1]] ? modelli[list[1]] : A
  const hybrid = B !== A
  const flapId = B.id

  const content = new THREE.Group(), model = new THREE.Group()
  model.rotation.y = Math.PI / 2 // i modelli guardano +Z; nel contenitore l'insetto guarda +X
  content.add(model)
  for (const p of A.body) { const m = new THREE.Mesh(p.geometry, skin.body); m.castShadow = true; model.add(m) }

  // scala delle ali del secondo in proporzione al corpo del primo (limitata: ne' monconi ne' ali enormi)
  let k = 1
  if (hybrid) {
    const lenRatio = clamp(A.bodyLen / Math.max(B.bodyLen, 0.01), 0.5, 1.6)
    k = clamp(lenRatio, 0.7 * A.bodyLen / B.wingDim, 1.3 * A.bodyLen / B.wingDim)
  }
  // dove attaccare: la radice di B (relativa al suo centro) in scala k, portata sul torace di A; lateralmente sulla sua larghezza
  const aw = A.wings.length ? A.wings : A.elytra
  const sideX = aw.length ? aw.reduce((s, p) => s + Math.abs(p.root.x), 0) / aw.length : 0.3
  const place = (p, kk) => hybrid
    ? { pos: new THREE.Vector3(p.side * Math.max(sideX, 0.05), A.anchor.y + (p.root.y - B.anchor.y) * kk, A.anchor.z + (p.root.z - B.anchor.z) * kk), scale: kk }
    : { pos: p.root.clone(), scale: 1 }

  const wings = B.wings.map(p => attach(model, skin, p, place(p, k)))
  // elitre: quelle del primo; se il primo non le ha e il secondo si, arrivano quelle del secondo (guscio sul dorso)
  let elytraSrc = A.elytra, ke = 1, elytraB = false
  if (!A.elytra.length && B.elytra.length) { elytraSrc = B.elytra; elytraB = true; ke = clamp(0.62 * A.bodyLen / Math.max(B.elytraLen, 0.01), 0.4, 1.5) }
  const elytra = elytraSrc.map(p => attach(model, skin, p, elytraB ? place(p, ke) : { pos: p.root.clone(), scale: 1 }))
  // nel guscio del secondo i perni vanno anche tra un'elitra e l'altra: la x ha gia' il segno giusto
  // (con ibridi a elitre il corpo del primo e' coperto: le ali stanno sotto, piu' in basso)

  const root = new THREE.Group(), tilt = new THREE.Group()
  root.add(tilt); tilt.add(content)
  const api = {
    root, tilt, content, id: list.slice(0, 2).join('+'), flapHz: FLAP_HZ[flapId],
    defaults: { battito: DEFAULTS[flapId].battito, inclinazione: DEFAULTS[A.id].inclinazione },
    flapsPerLoop: FLAPS_PER_LOOP[flapId],
    fit: hybrid ? Math.max(FIT[A.id] === 1.3 ? 1.1 : FIT[A.id], FIT[B.id] === 1.3 ? 1.1 : FIT[B.id]) : FIT[A.id], elevDeg: Math.max(ELEV[A.id] || 14, ELEV[B.id] || 14),
    // le geometrie sono condivise da tutte le copie: non si liberano qui
    dispose() {},
    refit() { Object.assign(api, fitContent(content)) },
    // pose deterministica: loop in [0,1) per il battito e il fluttuare, angle in radianti
    pose({ angle, loop, flapAmp, tiltDeg, floatAmp = 0.09, open = 14 }) {
      root.rotation.y = angle
      tilt.rotation.z = rad(tiltDeg)
      root.position.y = Math.sin(loop * Math.PI * 2 * 2) * floatAmp * (flapId === 'farfalla' ? 1.5 : flapId === 'coccinella' ? 0.6 : 1)
      const ph0 = loop * Math.PI * 2 * FLAPS_PER_LOOP[flapId]
      for (const w of wings) {
        const s = w.side
        if (flapId === 'ape') {
          const ph = ph0 + (w.fore ? 0 : 0.5)
          w.g.rotation.z = s * (rad(8) + rad(flapAmp) * 1.9 * Math.sin(ph))
          w.g.rotation.y = -s * rad(flapAmp) * 0.3 * Math.sin(ph)
        } else if (flapId === 'farfalla') {
          const ph = ph0 - (w.fore ? 0 : 0.35)
          w.g.rotation.z = s * rad(-8 + 1.15 * flapAmp * (0.5 + 0.5 * Math.sin(ph)) * 1.2)
          w.g.rotation.y = -s * rad(flapAmp) * 0.12 * Math.sin(ph)
        } else if (flapId === 'libellula') {
          const ph = ph0 + (w.fore ? 0 : Math.PI)
          w.g.rotation.z = s * (rad(4) + rad(flapAmp) * 2.6 * Math.sin(ph))
        } else { // coccinella: le ali membranose si aprono quando le elitre si sollevano
          w.g.rotation.z = s * rad(Math.max(0, open - 4) * 2.2)
        }
      }
      const th = rad(open) * 1.7
      for (const e of elytra) e.g.rotation.z = e.side * th
    }
  }
  api.pose({ angle: -Math.PI / 2, loop: 0, flapAmp: 0, tiltDeg: 0, floatAmp: 0, open: 0 })
  api.refit()
  root.updateMatrixWorld(true)
  return api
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
