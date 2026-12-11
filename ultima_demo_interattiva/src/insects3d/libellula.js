// Libellula: testa con occhi enormi, torace con strisce oblique, addome lungo a segmenti diversi,
// zampe spinose raccolte, 4 ali lunghe con nervature irregolari, nodo e pterostigma.
import * as THREE from 'three'
import { createBuilder, makePart, addLeg, veinCollector, finalize, makeWingObject, gridMembrane, add, sub, mul, dot, cross, nrm, bez3, ts, uni, capprof, smoothstep } from './common.js'
import { makeRng } from './geometry.js'

const FLAPS_PER_LOOP = 12

// strisce oblique scure sui fianchi del torace
const thoraxDark = (p) => {
  const q = p[0] * 0.8 + p[1] * 0.6
  const lat = smoothstep(0.25, 0.6, Math.abs(p[2]) / 62)
  let d = 0
  for (const c of [100, 150, 200]) d = Math.max(d, smoothstep(13, 8, Math.abs(q - c)))
  return 0.92 * d * lat
}

function buildBody() {
  const b = createBuilder()
  // testa grande, occhi enormi quasi a contatto, faccia con labbro e mandibole
  const HC = [292, 2, 0]
  b.ellipsoid(HC, 38, 36, 50, 30, 40, { fur: 0.2, furLen: [4, 8], dark: 0.35, ru: 6, rv: 8, name: 'testa' })
  for (const s of [1, -1]) b.ellipsoid([HC[0] + 2, HC[1] + 24, s * 36], 42, 42, 35, 44, 54, { kind: 1, name: 'occhio' })
  b.ellipsoid([326, -6, 0], 16, 26, 38, 18, 28, { fur: 0.3, furLen: [3, 6], dark: 0.15, ru: 4, rv: 6, name: 'faccia' })
  b.ellipsoid([340, -28, 0], 9, 11, 24, 12, 18, { dark: 0.35, ru: 3, rv: 4, name: 'labbro' })
  for (const s of [1, -1]) {
    const A = ts(7).map((t) => [330 + 14 * t, -30 - 14 * t, s * (26 - 14 * t)])
    const r = uni(7).map((t) => 6 * capprof(t, 0.2) + 0.5)
    b.loft(A, r, r.map((x) => x * 0.8), [0, 0, 1], 8, { kind: 2, w: 0.7, name: 'mandibola' })
    const B = ts(6).map((t) => [318 + 30 * t, 34 + 14 * t, s * (9 + 5 * t)])
    const rr = uni(6).map((t) => 2.2 * (1 - 0.4 * t))
    b.loft(B, rr, rr.slice(), [0, 0, 1], 6, { kind: 2, w: 0.5, name: 'antenna' })
  }
  // torace robusto, inclinato in avanti, con strisce oblique
  b.ellipsoid([170, 12, 0], 92, 70, 62, 66, 88, { fur: 0.5, furLen: [7, 12], dark: thoraxDark, ru: 8, rv: 10, name: 'torace' },
    (p) => [p[0], p[1] + 0.14 * p[0], p[2]])
  // addome: 10 segmenti diversi, con strozzatura al 3o e clava in fondo
  const A0 = [95, 8, 0], A1 = [-150, 14, 0], A2 = [-485, -6, 0]
  const ax = (t) => bez3(A0, A1, A2, t)
  const Rr = (t) => {
    let r = 9.5 + 24 * Math.exp(-((t / 0.1) ** 1.5))
    r *= 1 - 0.28 * Math.exp(-(((t - 0.17) / 0.035) ** 2))
    r += 5 * smoothstep(0.78, 0.9, t) * (1 - smoothstep(0.95, 1, t))
    return r
  }
  const bnds = [0, 0.07, 0.15, 0.27, 0.38, 0.49, 0.6, 0.7, 0.8, 0.9, 1]
  for (let k = 0; k < 10; k++) {
    const t0 = bnds[k] - (k > 0 ? 0.004 : 0), t1 = bnds[k + 1], n = 12
    const A = [], rx = []
    ts(n).forEach((u) => {
      const t = t0 + (t1 - t0) * u; A.push(ax(t))
      const cp = k === 9 && u > 0.5 ? capprof(u, 0.1) : 1
      const joint = 0.80 + 0.20 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.5 // restringimento ai giunti
      rx.push(Rr(t) * joint * cp)
    })
    const dk = k < 2 ? 0 : (k % 2 === 0 ? 0.6 : 0.15)
    b.loft(A, rx, rx.map((x) => x * 0.94), [0, 1, 0], 26, { dark: dk, fur: k < 2 ? 0.4 : 0.1, furLen: [4, 7], ru: 2, rv: 0, name: 'tergito' })
  }
  // cerci: due superiori lunghi e uno inferiore corto
  for (const s of [1, -1]) {
    const A = ts(8).map((t) => [-483 - 44 * t, -6 + 3 * t, s * (3 + 12 * t * t + 2 * t)])
    const r = uni(8).map((t) => 3.2 * (1 - 0.75 * t) + 0.35)
    b.loft(A, r, r.slice(), [0, 1, 0], 6, { kind: 2, w: 0.5, name: 'cerco' })
  }
  {
    const A = ts(6).map((t) => [-481 - 22 * t, -12 - 10 * t, 0])
    const r = uni(6).map((t) => 3 * (1 - 0.7 * t) + 0.3)
    b.loft(A, r, r.slice(), [0, 0, 1], 6, { kind: 2, w: 0.5, name: 'cerco' })
  }
  // zampe sottili raccolte sotto il torace
  const rad = [[4.2, 3.8], [3.4, 2.8], [2.4, 1.8], [1.7, 1.5], [1.5, 1.3]]
  const legs = [
    [[205, -48, 22], [[232, -80, 34], [248, -118, 38], [270, -134, 42], [280, -140, 42], [288, -146, 42]]],
    [[175, -52, 24], [[198, -92, 38], [212, -138, 46], [244, -158, 50], [256, -164, 50], [264, -170, 50]]],
    [[145, -54, 24], [[158, -98, 40], [172, -148, 50], [212, -176, 54], [226, -182, 54], [236, -188, 54]]]
  ]
  for (const s of [1, -1]) for (const [att, j] of legs) {
    const A = [att[0], att[1], att[2] * s], J = j.map((p) => [p[0], p[1], p[2] * s])
    addLeg(b, A, J, rad, { nv: 8 })
  }
  return b
}

function buildWing(skin, s, hind) {
  const rng = makeRng(hind ? 31 : 29)
  const L = hind ? 415 : 430, Fw = hind ? 26 : 23, Bw = hind ? 72 : 40
  const el = 12, sweep = hind ? 0.2 : -0.12
  const d = nrm([-sweep, Math.sin(el * Math.PI / 180), s * Math.cos(el * Math.PI / 180)])
  const c = nrm(sub([1, 0, 0], mul(d, dot([1, 0, 0], d))))
  const n = cross(d, c)
  const tipR = (u) => (u > 0.93 ? Math.sqrt(Math.max(0, 1 - ((u - 0.93) / 0.07) ** 2)) : 1)
  const Hf = (u) => Fw * tipR(u) * (0.12 + 0.88 * smoothstep(0, 0.1, u))
  const Hb = (u) => (hind
    ? Bw * (0.1 + 0.9 * smoothstep(0, 0.16, u)) * (1 - 0.55 * smoothstep(0.22, 0.92, u)) * tipR(u)
    : Bw * (0.12 + 0.88 * smoothstep(0, 0.16, u)) * (1 - 0.38 * smoothstep(0.3, 0.92, u)) * tipR(u))
  // curvatura leggera: punta che si inarca e profilo a gobba
  const pos = (u, fr) => {
    const t = fr > 0 ? fr * Hf(u) : fr * Hb(u)
    return add(add(mul(d, L * u), mul(c, t)), mul(n, s * 0.12 * L * u * u * 0.5 + 0.02 * t * t - 6 * Math.sin(Math.PI * u) * (fr > 0 ? 0.3 : 0)))
  }
  const mg = gridMembrane(pos, 56, 29)
  const vc = veinCollector()
  const P = pos
  // contorno e costa spessa (tre linee ravvicinate)
  vc.poly([...vc.curve((u) => P(u, 1), 0.005, 0.999, 70), ...vc.curve((u) => P(u, -1), 0.999, 0.005, 70)], 0.9)
  vc.poly(vc.curve((u) => P(u, 0.94), 0.01, 0.97, 50), 0.95)
  vc.poly(vc.curve((u) => P(u, 0.88), 0.01, 0.96, 50), 0.8)
  // vene longitudinali principali: subcosta, radio, settore, media, cubito, anale
  const longi = [0.82, 0.66, 0.46, 0.22, -0.04, -0.34]
  const rows = [0.94, ...longi, -0.72, -1]
  longi.forEach((fr, i) => {
    const ph = rng() * 6, end = 0.9 + rng() * 0.08, thick = i === 1
    const f = (u) => fr + 0.012 * Math.sin(u * 7 + ph) * (1 + u)
    vc.poly(vc.curve((u) => P(u, f(u)), 0.02, end, 46), thick ? 0.95 : 0.8, 0.5)
    if (thick) vc.poly(vc.curve((u) => P(u, f(u) + 0.035), 0.02, end, 46), 0.7, 0.4)
  })
  // vene trasversali irregolari: celle piccole verso punta e bordo, larghe alla radice
  for (let i = 0; i < rows.length - 1; i++) {
    const fa = rows[i], fb = rows[i + 1]
    let u = 0.04 + rng() * 0.03
    while (u < 0.95) {
      const gapScale = i < 2 ? 0.8 : 1
      const step = (0.075 - 0.052 * u) * (0.5 + 1.0 * rng()) * gapScale
      u += step
      if (u > 0.95) break
      vc.poly([P(u, fa + (rng() - 0.5) * 0.03), P(u + (rng() - 0.5) * 0.02, fb + (rng() - 0.5) * 0.03)], 0.4 + 0.2 * rng())
    }
    // celle larghe (zona posteriore): linea intermedia spezzata con collegamenti
    if (fa - fb > 0.27) {
      const mid = (fa + fb) / 2
      let uu = 0.1 + rng() * 0.15
      while (uu < 0.93) {
        const seg = 0.05 + rng() * 0.07
        const m1 = mid + (rng() - 0.5) * 0.08, m2 = mid + (rng() - 0.5) * 0.08
        vc.poly([P(uu, m1), P(Math.min(0.95, uu + seg), m2)], 0.35)
        vc.poly([P(uu, m1), P(uu + (rng() - 0.5) * 0.02, fa - 0.02)], 0.3)
        if (rng() < 0.7) vc.poly([P(Math.min(0.95, uu + seg), m2), P(uu + seg + (rng() - 0.5) * 0.02, fb + 0.02)], 0.3)
        uu += seg + 0.01
      }
    }
  }
  // nodo (sul bordo d'attacco a meta') e pterostigma vicino alla punta
  vc.poly([P(0.46, 0.97), P(0.455, 0.66)], 1)
  vc.poly([P(0.465, 0.97), P(0.46, 0.66)], 0.8)
  vc.poly([P(0.46, 1), P(0.46, 0.94)], 0.9)
  vc.poly([P(0.5, 0.82), P(0.5, 0.66)], 0.7)
  const q = [P(0.83, 0.74), P(0.89, 0.74), P(0.89, 0.97), P(0.83, 0.97), P(0.83, 0.74)]
  vc.poly(q, 0.95)
  const g = makeWingObject(skin, mg, vc.geometry())
  g.position.set(hind ? 142 : 205, hind ? 70 : 74, s * 22)
  return g
}

export function createLibellula(skin) {
  const content = new THREE.Group()
  content.add(makePart(skin, buildBody()))
  const wings = []
  for (const s of [1, -1]) for (const hind of [false, true]) {
    const g = buildWing(skin, s, hind); content.add(g); wings.push({ g, s, hind })
  }
  const api = finalize(content, { name: 'libellula', defaults: { battito: 8, inclinazione: 0 }, fit: 0.92, elevDeg: 24, flapsPerLoop: FLAPS_PER_LOOP })
  api.pose = ({ angle, loop, flapAmp, tiltDeg, floatAmp = 0.09 }) => {
    api.root.rotation.y = angle
    api.tilt.rotation.z = THREE.MathUtils.degToRad(tiltDeg)
    api.root.position.y = Math.sin(loop * Math.PI * 2 * 2) * floatAmp
    const amp = THREE.MathUtils.degToRad(flapAmp)
    for (const w of wings) {
      const ph = loop * Math.PI * 2 * FLAPS_PER_LOOP + (w.hind ? Math.PI : 0)
      w.g.rotation.x = -w.s * amp * Math.sin(ph)
    }
  }
  return api
}
