// Geometria procedurale degli insetti (costruttore di superfici + corpo e ali dell'ape).
// Assi: x avanti (testa), y su, z lato sinistro. Unita' "originali" (~700 di lunghezza);
// il gruppo finale viene scalato di 0.01.
import * as THREE from 'three'

// ---------- piccoli aiuti sui vettori (array [x,y,z]) ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.sqrt(dot(a, a))
const nrm = (a) => { const l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0] }
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const bez3 = (p0, p1, p2, t) => add(add(mul(p0, (1 - t) ** 2), mul(p1, 2 * (1 - t) * t)), mul(p2, t * t))
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const ts = (n) => Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(Math.PI * i / (n - 1)))
const uni = (n) => Array.from({ length: n }, (_, i) => i / (n - 1))
function capprof(t, e = 0.07) {
  if (t < e) return Math.sin(t / e * Math.PI / 2) ** 0.7
  if (t > 1 - e) return Math.sin((1 - t) / e * Math.PI / 2) ** 0.7
  return 1
}

// generatore pseudo-casuale con seme (stesso risultato a ogni avvio)
export function makeRng(seed = 3) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// parti che restano nere (occhi, antenne, artigli, proboscide...)
const NERO = /occhio|ocello|antenn|artiglio|pungiglione|proboscide|mandibola|palpo/

// ---------- costruttore di superfici ----------
// dark: 0..1 (numero o funzione del punto) = zona scura. Le parti con nomi come occhio/antenna restano nere.
export function createBuilder() {
  const pos = [], nor = [], dark = [], blk = [], idx = []
  const surfaces = []
  function surface(P, C, o = {}) {
    const { closed = true, dark: dk = 0, name = '', group = 'corpo' } = o
    const nu = P.length, nv = P[0].length
    const N = []
    for (let i = 0; i < nu; i++) {
      const row = []
      for (let j = 0; j < nv; j++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(nu - 1, i + 1)
        let j0, j1
        if (closed) { j0 = (j - 1 + nv) % nv; j1 = (j + 1) % nv } else { j0 = Math.max(0, j - 1); j1 = Math.min(nv - 1, j + 1) }
        let n = cross(sub(P[i1][j], P[i0][j]), sub(P[i][j1], P[i][j0]))
        if (len(n) < 1e-6) n = sub(P[i][j], C[i])
        n = nrm(n)
        if (dot(n, sub(P[i][j], C[i])) < 0) n = mul(n, -1)
        row.push(n)
      }
      N.push(row)
    }
    const base = pos.length / 3
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const p = P[i][j]
        pos.push(p[0], p[1], p[2]); nor.push(...N[i][j])
        dark.push(typeof dk === 'function' ? dk(p) : dk); blk.push(NERO.test(name) ? 1 : 0)
      }
    }
    const i0 = idx.length
    const jr = closed ? nv : nv - 1
    const vid = (i, j) => base + i * nv + (j % nv)
    for (let i = 0; i < nu - 1; i++) {
      for (let j = 0; j < jr; j++) {
        for (const tri of [[vid(i, j), vid(i + 1, j), vid(i + 1, j + 1)], [vid(i, j), vid(i + 1, j + 1), vid(i, j + 1)]]) {
          // orienta il triangolo in modo che la faccia guardi verso l'esterno
          const p = tri.map((k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]])
          const fn = cross(sub(p[1], p[0]), sub(p[2], p[0]))
          const nn = [0, 1, 2].reduce((acc, q) => add(acc, [nor[tri[q] * 3], nor[tri[q] * 3 + 1], nor[tri[q] * 3 + 2]]), [0, 0, 0])
          if (len(fn) < 1e-12) continue
          if (dot(fn, nn) < 0) idx.push(tri[0], tri[2], tri[1]); else idx.push(tri[0], tri[1], tri[2])
        }
      }
    }
    surfaces.push({ name, group, iStart: i0, iCount: idx.length - i0 })
  }
  function ellipsoid(c, rx, ry, rz, nu, nv, o = {}, deform = null) {
    const P = [], C = []
    for (let i = 0; i < nu; i++) {
      const th = Math.PI * i / (nu - 1), row = []
      for (let j = 0; j < nv; j++) {
        const ph = 2 * Math.PI * j / nv
        let p = [rx * Math.cos(th), ry * Math.sin(th) * Math.cos(ph), rz * Math.sin(th) * Math.sin(ph)]
        if (deform) p = deform(p)
        row.push(add(c, p))
      }
      P.push(row); C.push(c)
    }
    surface(P, C, o)
  }
  function loft(A, rxs, rys, ref, nv, o = {}) {
    const n = A.length, P = []
    for (let i = 0; i < n; i++) {
      const T = nrm(sub(A[Math.min(n - 1, i + 1)], A[Math.max(0, i - 1)]))
      const B = nrm(cross(T, ref)), Nn = cross(B, T), row = []
      for (let j = 0; j < nv; j++) {
        const ph = 2 * Math.PI * j / nv
        row.push(add(A[i], add(mul(B, rxs[i] * Math.cos(ph)), mul(Nn, rys[i] * Math.sin(ph)))))
      }
      P.push(row)
    }
    surface(P, A, o)
  }
  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('aDark', new THREE.Float32BufferAttribute(dark, 1))   // 0..1: quanto la zona e' scura (strisce, macchie)
    g.setAttribute('aBlk', new THREE.Float32BufferAttribute(blk, 1))     // 1: parte sempre nera (occhi, antenne, artigli...)
    g.setIndex(idx)
    return g
  }
  return { surface, ellipsoid, loft, geometry, surfaces }
}

// ---------- il corpo dell'ape ----------
export function buildBody() {
  const b = createBuilder()
  // torace
  const thDark = (p) => smoothstep(-0.1, -0.55, p[1] / 98) * 0.9
  b.ellipsoid([0, 0, 0], 108, 97, 98, 46, 60,
    { fur: 1.0, furLen: [11, 22], dark: thDark, ru: 12, rv: 16, name: 'torace' },
    (p) => [p[0], p[1] * (1 + 0.06 * (p[0] / 105)), p[2] * (1 - 0.08 * Math.max(0, p[0] / 105))])
  // testa
  const HC = [150, -4, 0]
  b.ellipsoid(HC, 58, 78, 70, 36, 48, { fur: 0.8, furLen: [6, 12], ru: 9, rv: 12, name: 'testa' },
    (p) => [p[0], p[1], p[2] * (1 - 0.32 * smoothstep(0, 1, -p[1] / 80))])
  // occhi composti
  for (const s of [1, -1]) b.ellipsoid([HC[0] + 6, HC[1] + 14, s * 48], 30, 58, 26, 36, 44, { kind: 1, name: 'occhio' })
  // ocelli
  for (const c of [[160, 66, -17], [160, 66, 17], [167, 70, 0]]) b.ellipsoid(c, 7, 7, 7, 12, 14, { name: 'ocello', ru: 2, rv: 3 })
  // mandibole e proboscide
  for (const s of [1, -1]) {
    const A = ts(10).map((t) => [205 + 14 * t + 8 * t * t, -52 - 34 * t, s * (20 - 9 * t)])
    b.loft(A, uni(10).map((t) => 5 * capprof(t)), uni(10).map((t) => 4 * capprof(t)), [0, 0, 1], 12, { w: 0.7, kind: 2, name: 'mandibola' })
  }
  {
    const A = ts(14).map((t) => [212 + 60 * t, -58 - 36 * t * t - 14 * t, 0])
    b.loft(A, uni(14).map((t) => 5 * capprof(t, 0.15) * (1 - 0.35 * t)), uni(14).map((t) => 4 * capprof(t, 0.15) * (1 - 0.35 * t)), [0, 0, 1], 12, { w: 0.7, kind: 2, name: 'proboscide' })
  }
  // antenne a gomito, segmentate
  for (const s of [1, -1]) {
    const P0 = [196, 16, s * 13], P1 = [236, 62, s * 20], E = [262, 92, s * 28]
    let A = uni(7).map((t) => bez3(P0, P1, E, t))
    for (let k = 1; k <= 11; k++) {
      const t = k / 11
      A.push([E[0] + 90 * t + 10 * t * t, E[1] + 30 * t - 50 * t * t, E[2] + s * (70 * t - 6 * t * t)])
    }
    const n = A.length, rx = []
    for (let i = 0; i < n; i++) rx.push(i < 7 ? 4.6 : 3.4 - 1.0 * (i - 7) / (n - 8) + 0.55 * Math.abs(Math.sin((i - 7) * Math.PI * 0.5)))
    rx[n - 1] *= 0.5
    b.loft(A, rx, rx.slice(), [0, 1, 0], 10, { kind: 2, w: 0.6, ru: n - 1, rv: 0, name: 'antenna' })
  }
  // addome: 6 tergiti + punta
  const A0 = [-92, 2, 0], A1 = [-250, 12, 0], A2 = [-408, -88, 0]
  const ax = (t) => bez3(A0, A1, A2, t)
  const Rz = (t) => 93 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * t)) ** 0.62
  const Ry = (t) => 84 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * t)) ** 0.62
  const bnds = [0, 0.19, 0.34, 0.48, 0.62, 0.75, 0.88, 1.0]
  for (let k = 0; k < 7; k++) {
    const t0 = bnds[k] - (k > 0 ? 0.035 : 0), t1 = bnds[k + 1], n = 22
    const A = [], rx = [], ry = []
    ts(n).forEach((u) => {
      const t = t0 + (t1 - t0) * u; A.push(ax(t))
      let sc = k < 6 ? 0.93 + 0.09 * u ** 1.5 : 1.0
      if (k === 0) sc = 1.0
      const cp = (k === 6 && u > 0.5) ? capprof(u, 0.05) : 1
      rx.push(Rz(t) * sc * cp); ry.push(Ry(t) * sc * cp)
    })
    const dk = [2, 4, 6].includes(k) ? 1 : 0
    b.loft(A, rx, ry, [0, 1, 0], 44, { dark: dk, fur: k % 2 === 0 ? 0.9 : 0.35, furLen: [6, 13], ru: 5, rv: 0, name: 'tergito' + (k + 1) })
  }
  {
    const A = ts(8).map((t) => add(ax(0.98), [-24 * t, -8 * t - 12 * t * t, 0]))
    const r = uni(8).map((t) => 4 * (1 - t) + 0.8)
    b.loft(A, r, r.slice(), [0, 0, 1], 10, { kind: 2, w: 0.7, name: 'pungiglione' })
  }
  // zampe
  const names = ['coxa', 'femore', 'tibia', 'tarso1', 'tarso2', 'tarso3', 'tarso4']
  function leg(s, att, joints, rad, basket) {
    const pts = [att, ...joints]
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], bb = pts[i + 1], n = i < 3 ? 8 : 6
      const A = ts(n).map((t) => lerp3(a, bb, t))
      const [r0, r1] = rad[i]
      let rx = uni(n).map((u) => (r0 + (r1 - r0) * u) * capprof(u, 0.14))
      let ry = rx.slice()
      let ref = Math.abs(nrm(sub(bb, a))[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1]
      if (basket && i === 2) { ry = rx.map((x) => x * 0.38); rx = rx.map((x) => x * 1.7); ref = [0, 0, 1] }
      b.loft(A, rx, ry, ref, 12, { kind: 2, w: i < 3 ? 0.75 : 0.5, fur: i < 3 ? 0.5 : 0.1, furLen: [5, 9], group: 'zampa', ru: 0, rv: 0, name: names[i] })
    }
    const e = pts[pts.length - 1], d = nrm(sub(pts[pts.length - 1], pts[pts.length - 2]))
    for (const q of [-1, 1]) {
      const side = Math.abs(d[0]) < 0.9 ? nrm(cross(d, [1, 0, 0])) : [0, 0, 1]
      const c1 = add(e, add(mul(d, 10), mul(side, q * 7))), c2 = add(e, add(mul(d, 16), mul(side, q * 2)))
      const A = ts(6).map((t) => bez3(e, c1, c2, t))
      const r = uni(6).map((t) => 2.6 * (1 - t) + 0.4)
      b.loft(A, r, r.slice(), [1, 0, 0], 8, { kind: 2, w: 0.4, name: 'artiglio' })
    }
  }
  for (const s of [1, -1]) {
    leg(s, [52, -72, s * 40], [[96, -112, s * 66], [150, -128, s * 76], [176, -150, s * 76], [190, -170, s * 74], [200, -186, s * 72], [208, -200, s * 70]],
      [[12, 10], [10, 8], [7, 6], [5.5, 5], [5, 4.6], [4.6, 4.2]], false)
    leg(s, [-4, -84, s * 50], [[14, -140, s * 86], [-14, -224, s * 106], [-26, -260, s * 110], [-34, -284, s * 112], [-40, -304, s * 113], [-45, -320, s * 114]],
      [[13, 11], [11, 9], [8, 7], [5.5, 5], [5, 4.6], [4.6, 4.2]], false)
    leg(s, [-62, -80, s * 52], [[-104, -130, s * 88], [-176, -196, s * 104], [-206, -228, s * 110], [-232, -256, s * 112], [-250, -276, s * 113], [-262, -290, s * 114]],
      [[14, 12], [12, 10], [8, 7], [5.5, 5], [5, 4.6], [4.6, 4.2]], true)
  }
  return b
}

// ---------- ali ----------
export const WING_DEFS = (() => {
  const mk = (s, base, L, Wd, el, sweep, bow, name) => {
    const d = nrm([-sweep, Math.sin(el * Math.PI / 180), s * Math.cos(el * Math.PI / 180)])
    const c = nrm(sub([1, 0, 0], mul(d, dot([1, 0, 0], d))))
    const n = cross(d, c)
    const h = (u) => { const pk = 0.42; const z = (u - pk) / (u < pk ? pk : 1 - pk); return Math.sqrt(Math.max(0, 1 - Math.abs(z) ** 2.2)) }
    // posizione relativa alla base della ala
    const pos = (u, fr) => {
      const t = h(u) * (fr > 0 ? 0.4 * fr : 0.6 * fr) * Wd
      return add(add(mul(d, L * u), mul(c, t)), mul(n, s * bow * L * u * u * 0.5 + 0.05 * t * t / Wd))
    }
    return { s, base, L, Wd, name, h, pos, big: name === 'anteriore' }
  }
  const out = []
  for (const s of [1, -1]) {
    out.push(mk(s, [-8, 88, s * 36], 330, 125, 54, 0.5, 0.18, 'anteriore'))
    out.push(mk(s, [-40, 85, s * 34], 240, 86, 38, 0.55, 0.2, 'posteriore'))
  }
  return out
})()

// restituisce { membrane, veins } per una ala (coordinate relative alla radice)
export function buildWing(w) {
  const rng = makeRng(w.s > 0 ? 11 : 17)
  const nu = 30, nv = 24
  const pos = [], au = [], idx = []
  for (let i = 0; i < nu; i++) {
    const u = i / (nu - 1)
    for (let j = 0; j < nv; j++) {
      const fr = -1 + 2 * j / (nv - 1)
      pos.push(...w.pos(u, fr)); au.push(u)
    }
  }
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = (i + 1) * nv + j, c = (i + 1) * nv + j + 1, d = i * nv + j + 1
    idx.push(a, b, c, a, c, d)
  }
  const mg = new THREE.BufferGeometry()
  mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  mg.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1))
  mg.setIndex(idx)

  // nervature: lista di polilinee [{pts, a}]
  const vp = [], va = []
  const poly = (pts, a0, a1 = a0) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const t0 = k / (pts.length - 1), t1 = (k + 1) / (pts.length - 1)
      vp.push(...pts[k], ...pts[k + 1]); va.push(a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1)
    }
  }
  const curve = (fn, u0, u1, n) => Array.from({ length: n + 1 }, (_, i) => fn(u0 + (u1 - u0) * i / n))
  const big = w.big
  // contorno
  const outl = [...curve((u) => w.pos(u, 1), 0, 1, 50), ...curve((u) => w.pos(u, -1), 1, 0, 50)]
  poly(outl, 0.95)
  // costa (bordo anteriore, piu' spessa: due linee affiancate)
  poly(curve((u) => w.pos(u, 0.93), 0.02, 0.95, 40), 0.9)
  poly(curve((u) => w.pos(u, 0.88), 0.02, 0.93, 40), 0.55)
  const rows = big ? [-0.78, -0.45, -0.12, 0.2, 0.5, 0.78] : [-0.65, -0.2, 0.25, 0.65]
  rows.forEach((fr, ri) => {
    const ue = Math.abs(fr) < 0.7 ? 0.95 : 0.9
    poly(curve((u) => w.pos(u, fr + 0.03 * Math.sin(7 * u + ri)), 0.02, ue, 36), 0.85, 0.5)
    const e = w.pos(ue, fr)
    for (const sg of [-1, 1]) {
      const q = w.pos(Math.min(0.985, ue + 0.06), Math.max(-0.98, Math.min(0.98, fr + sg * 0.16)))
      poly([e, q], 0.55)
    }
  })
  const allr = [...new Set([0.93, ...rows])].sort((a, b) => a - b)
  for (let i = 0; i < allr.length - 1; i++) {
    ;[0.1, 0.24, 0.38, 0.5, 0.62, 0.74, 0.84].forEach((u, k) => {
      const uu = u + ((k + i) % 2 ? 0.05 : -0.02)
      if (w.h(uu) < 0.3) return
      if ((k + i) % 3 === 2 && !big) return
      poly([w.pos(uu, allr[i]), w.pos(uu + 0.012 * (i % 2 ? 1 : -1), allr[i + 1])], 0.6)
    })
  }
  // peli alla radice
  for (let k = 0; k < (big ? 40 : 25); k++) {
    const u = rng() * 0.16, fr = (rng() - 0.5) * 1.8
    poly([w.pos(u, fr), w.pos(u + 0.02 + rng() * 0.03, fr + (rng() - 0.5) * 0.1)], 0.5)
  }
  const vg = new THREE.BufferGeometry()
  vg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3))
  vg.setAttribute('color', new THREE.Float32BufferAttribute(va.flatMap((x) => [x, x, x]), 3)) // luminosita' di ogni tratto
  return { membrane: mg, veins: vg }
}

export { add, sub, mul, dot, cross, len, nrm, lerp3, bez3, smoothstep, ts, uni, capprof }
