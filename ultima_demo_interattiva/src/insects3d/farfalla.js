// Farfalla (stile macaone): corpo sottile peloso, 4 ali grandi con nervature, coda sulle posteriori.
import * as THREE from 'three'
import { createBuilder, makePart, addLeg, veinCollector, finalize, makeWingObject, bez3, ts, uni, capprof, smoothstep } from './common.js'

const FLAPS_PER_LOOP = 3

function buildBody() {
  const b = createBuilder()
  // torace
  b.ellipsoid([0, 0, 0], 62, 48, 46, 36, 44, { fur: 1.0, furLen: [12, 20], dark: 0.55, ru: 8, rv: 10, name: 'torace' })
  // testa e occhi composti
  const HC = [92, -2, 0]
  b.ellipsoid(HC, 24, 28, 28, 28, 36, { fur: 0.8, furLen: [5, 9], dark: 0.4, ru: 6, rv: 8, name: 'testa' })
  for (const s of [1, -1]) b.ellipsoid([HC[0] + 5, HC[1] + 5, s * 20], 14, 19, 13, 28, 34, { kind: 1, name: 'occhio' })
  // palpi
  for (const s of [1, -1]) {
    const A = ts(6).map((t) => [108 + 28 * t, -12 - 12 * t, s * (10 - 2 * t)])
    const r = uni(6).map((t) => 4.5 * capprof(t, 0.2))
    b.loft(A, r, r.slice(), [0, 0, 1], 8, { kind: 2, fur: 1.5, furLen: [4, 8], w: 0.6, name: 'palpo' })
  }
  // proboscide arrotolata (spirale)
  {
    const n = 26, A = []
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), ang = Math.PI * 0.9 + Math.PI * 2 * 2.2 * t, r = 3 + 13 * (1 - 0.8 * t)
      A.push([116 + r * Math.cos(ang) * 0.9, -22 + r * Math.sin(ang), 0])
    }
    const r = A.map(() => 1.8)
    b.loft(A, r, r.slice(), [0, 0, 1], 8, { kind: 2, w: 0.5, name: 'proboscide' })
  }
  // antenne con clava finale
  for (const s of [1, -1]) {
    const P0 = [108, 24, s * 8], P1 = [170, 95, s * 32], E = [220, 128, s * 62]
    const A = uni(22).map((t) => bez3(P0, P1, E, t))
    const rx = A.map((_, i) => { const t = i / 21; return (1.6 + 0.4 * Math.sin(i * 1.3) * 0) + 4.2 * smoothstep(0.78, 0.93, t) * (1 - 0.6 * smoothstep(0.95, 1, t)) })
    rx[21] *= 0.4
    b.loft(A, rx, rx.slice(), [0, 0, 1], 8, { kind: 2, w: 0.6, ru: 21, rv: 0, name: 'antenna' })
  }
  // addome affusolato a segmenti
  const A0 = [-50, 0, 0], A1 = [-190, 6, 0], A2 = [-340, -28, 0]
  const ax = (t) => bez3(A0, A1, A2, t)
  const Rr = (t) => 31 * Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * t)) ** 0.5 * (1 - 0.6 * t)
  const nseg = 10
  for (let k = 0; k < nseg; k++) {
    const t0 = k / nseg - (k > 0 ? 0.012 : 0), t1 = (k + 1) / nseg, n = 12
    const A = [], rx = []
    ts(n).forEach((u) => {
      const t = t0 + (t1 - t0) * u; A.push(ax(t))
      const cp = k === nseg - 1 && u > 0.5 ? capprof(u, 0.05) : 1
      rx.push(Rr(t) * (k === 0 ? 1 : 0.92 + 0.10 * u ** 1.5) * cp)
    })
    b.loft(A, rx, rx.map((x) => x * 0.95), [0, 1, 0], 30, { dark: k % 2 === 0 ? 0.55 : 0, fur: 0.6, furLen: [7, 13], ru: 3, rv: 0, name: 'tergito' })
  }
  // zampe sottili articolate
  const rad = [[5, 4], [4, 3.2], [3, 2.4], [2.2, 2], [2, 1.8]]
  for (const s of [1, -1]) {
    const L = (att, j) => addLeg(b, att, j.map((p) => [p[0], p[1], p[2] * s]), rad, { fur: 0.6, furLen: [3, 6], w: 0.55 })
    L([55, -36, s * 16], [[80, -60, 30], [110, -72, 36], [122, -95, 40], [128, -110, 42], [133, -125, 43]])
    L([5, -40, s * 20], [[25, -75, 45], [50, -120, 62], [58, -150, 66], [66, -170, 68], [72, -185, 69]])
    L([-40, -38, s * 20], [[-60, -80, 50], [-95, -130, 70], [-110, -165, 75], [-124, -190, 78], [-135, -205, 80]])
  }
  return b
}

// ala polare: rho (0..1 dalla radice) e sn (0..1 dal bordo anteriore a quello interno)
function wingSpec(kind) {
  const fore = kind === 'fore'
  const phi0 = fore ? 22 : 8, phi1 = fore ? -100 : -112
  const R = (sn) => {
    if (fore) return 380 * (0.84 + 0.16 * smoothstep(0, 0.1, sn)) * (1 - 0.5 * smoothstep(0.3, 1, sn)) * (1 + 0.014 * Math.sin(sn * 46))
    const sc = 1 + 0.05 * Math.cos(sn * Math.PI * 14)
    return (300 * (0.78 + 0.22 * smoothstep(0, 0.15, sn)) * (1 - 0.55 * smoothstep(0.35, 1, sn)) + 125 * Math.exp(-(((sn - 0.64) / 0.05) ** 2))) * sc
  }
  return { fore, phi0, phi1, R }
}

function buildButterflyWing(skin, s, kind) {
  const sp = wingSpec(kind)
  const base = kind === 'fore' ? [20, 38, s * 14] : [-15, 34, s * 14]
  const phi = (sn) => (sp.phi0 + (sp.phi1 - sp.phi0) * sn) * Math.PI / 180
  const P = (rho, sn) => {
    const f = phi(sn), r = rho * sp.R(sn)
    return [r * Math.sin(f), -0.05 * r * rho, s * r * Math.cos(f)]
  }
  // griglia: u=rho (0..1 dalla radice), v=sn
  const nu = 26, nv = 80
  const pos = [], au = [], idx = []
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const rho = i / (nu - 1), sn = j / (nv - 1)
    pos.push(...P(rho, sn)); au.push(rho)
  }
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = (i + 1) * nv + j, c = (i + 1) * nv + j + 1, d = i * nv + j + 1
    idx.push(a, b, c, a, c, d)
  }
  const mg = new THREE.BufferGeometry()
  mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  mg.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1))
  mg.setIndex(idx)

  const vc = veinCollector()
  const V = kind === 'fore' ? 9 : 8
  // contorno e margine doppio (seguono il bordo ondulato)
  vc.poly(vc.curve((sn) => P(1, sn), 0, 1, 120), 0.95)
  vc.poly([P(0.02, 0), P(1, 0)], 0.9)
  vc.poly([P(0.02, 1), P(1, 1)], 0.8)
  const bs = kind === 'fore' ? 0.8 : 0.78
  vc.poly(vc.curve((sn) => P(0.93, sn), 0.02, 0.98, 90), 0.55)
  vc.poly(vc.curve((sn) => P(bs, sn), 0.02, 0.98, 60), 0.6)
  // nervature radiali (leggere curve) con biforcazioni verso il margine
  for (let k = 1; k < V; k++) {
    const sn0 = k / V
    vc.poly(vc.curve((rho) => P(rho, sn0 + 0.012 * Math.sin(rho * 6 + k)), 0.05, 0.99, 28), 0.85, 0.55)
    const fk = sn0 + 0.012 * Math.sin(0.55 * 6 + k)
    for (const sg of [-1, 1]) vc.poly(vc.curve((rho) => P(rho, fk + sg * 0.035 * (rho - 0.55) / 0.45), 0.55, 0.97, 10), 0.5)
  }
  // cellula discale e nervature trasversali
  for (const rho of [0.28, 0.42, 0.6]) vc.poly(vc.curve((sn) => P(rho, sn), 0.06, 0.94, 40), 0.35)
  // pelo alla radice
  for (let k = 0; k < 30; k++) {
    const rho = 0.02 + (k * 0.618 % 1) * 0.14, sn = (k * 0.381 % 1)
    vc.poly([P(rho, sn), P(rho + 0.03, sn + 0.01)], 0.45)
  }
  const g = makeWingObject(skin, mg, vc.geometry())
  g.position.set(...base)
  return g
}

export function createFarfalla(skin) {
  const body = buildBody()
  const content = new THREE.Group()
  content.add(makePart(skin, body))
  const wings = []
  for (const s of [1, -1]) {
    for (const kind of ['fore', 'hind']) {
      const g = buildButterflyWing(skin, s, kind)
      content.add(g); wings.push({ g, s, lag: kind === 'fore' ? 0 : 0.35 })
    }
  }
  const api = finalize(content, { name: 'farfalla', defaults: { battito: 45, inclinazione: 6 }, fit: 1.05, flapsPerLoop: FLAPS_PER_LOOP })
  api.pose = ({ angle, loop, flapAmp, tiltDeg, floatAmp = 0.09 }) => {
    api.root.rotation.y = angle
    api.tilt.rotation.z = THREE.MathUtils.degToRad(tiltDeg)
    api.root.position.y = Math.sin(loop * Math.PI * 2 * 2) * floatAmp * 1.5
    for (const w of wings) {
      const ph = loop * Math.PI * 2 * FLAPS_PER_LOOP - w.lag
      const th = THREE.MathUtils.degToRad(8 + flapAmp * (0.5 + 0.5 * Math.sin(ph)))
      w.g.rotation.x = -w.s * th
      w.g.rotation.y = w.s * th * 0.25
    }
  }
  return api
}
