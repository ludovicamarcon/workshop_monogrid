// Pezzi comuni a tutti gli insetti: parti del corpo, zampe, ali, centratura.
// I modelli non hanno materiali propri: usano quelli di "skin" (vedi skin.js).
import * as THREE from 'three'
import { createBuilder, add, sub, mul, dot, cross, nrm, lerp3, bez3, smoothstep, ts, uni, capprof } from './geometry.js'

export { createBuilder, add, sub, mul, dot, cross, nrm, lerp3, bez3, smoothstep, ts, uni, capprof }

// parte opaca (corpo, testa, zampe...)
export function makePart(skin, builder) {
  const m = new THREE.Mesh(builder.geometry(), skin.body)
  m.castShadow = true
  return m
}

// zampa articolata generica: att = attacco, joints = punti successivi, rad = raggi (r0,r1) per segmento
export function addLeg(b, att, joints, rad, o = {}) {
  const { nv = 10, group = 'zampa', claw = true } = o
  const pts = [att, ...joints]
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1], n = i < 3 ? 8 : 5
    const A = ts(n).map((t) => lerp3(a, c, t))
    const [r0, r1] = rad[Math.min(i, rad.length - 1)]
    const rx = uni(n).map((u) => (r0 + (r1 - r0) * u) * capprof(u, 0.16))
    const ref = Math.abs(nrm(sub(c, a))[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1]
    b.loft(A, rx, rx.slice(), ref, nv, { group, name: 'seg' })
  }
  if (claw) {
    const e = pts[pts.length - 1], d = nrm(sub(pts[pts.length - 1], pts[pts.length - 2]))
    for (const q of [-1, 1]) {
      const side = Math.abs(d[0]) < 0.9 ? nrm(cross(d, [1, 0, 0])) : [0, 0, 1]
      const c1 = add(e, add(mul(d, 7), mul(side, q * 5))), c2 = add(e, add(mul(d, 12), mul(side, q * 1.5)))
      const A = ts(5).map((t) => { const u = 1 - t; return add(add(mul(e, u * u), mul(c1, 2 * u * t)), mul(c2, t * t)) })
      const r = uni(5).map((t) => 2 * (1 - t) + 0.3)
      b.loft(A, r, r.slice(), [1, 0, 0], 6, { name: 'artiglio' })
    }
  }
}

// ala "a nastro" parametrica come quella dell'ape: pos(u,fr) relativo alla radice
export function stripWing({ s, base, L, Wd, el, sweep, bow, h, front = 0.4, back = 0.6, name = '' }) {
  const d = nrm([-sweep, Math.sin(el * Math.PI / 180), s * Math.cos(el * Math.PI / 180)])
  const c = nrm(sub([1, 0, 0], mul(d, dot([1, 0, 0], d))))
  const n = cross(d, c)
  const hh = h || ((u) => { const pk = 0.42; const z = (u - pk) / (u < pk ? pk : 1 - pk); return Math.sqrt(Math.max(0, 1 - Math.abs(z) ** 2.2)) })
  const pos = (u, fr) => {
    const t = hh(u) * (fr > 0 ? front * fr : back * fr) * Wd
    return add(add(mul(d, L * u), mul(c, t)), mul(n, s * bow * L * u * u * 0.5 + 0.05 * t * t / Wd))
  }
  return { s, base, L, Wd, name, h: hh, pos }
}

// griglia (u,fr) -> membrana; aU = distanza dalla radice (0..1)
export function gridMembrane(pos, nu = 30, nv = 24) {
  const P = [], au = [], idx = []
  for (let i = 0; i < nu; i++) {
    const u = i / (nu - 1)
    for (let j = 0; j < nv; j++) {
      const fr = -1 + 2 * j / (nv - 1)
      P.push(...pos(u, fr)); au.push(u)
    }
  }
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = (i + 1) * nv + j, c = (i + 1) * nv + j + 1, d = i * nv + j + 1
    idx.push(a, b, c, a, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1))
  g.setIndex(idx)
  return g
}

// raccoglitore di nervature (segmenti di linea con luminosita' per vertice)
export function veinCollector() {
  const vp = [], va = []
  const poly = (pts, a0, a1 = a0) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const t0 = k / (pts.length - 1), t1 = (k + 1) / (pts.length - 1)
      vp.push(...pts[k], ...pts[k + 1]); va.push(a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1)
    }
  }
  const curve = (fn, u0, u1, n) => Array.from({ length: n + 1 }, (_, i) => fn(u0 + (u1 - u0) * i / n))
  const geometry = () => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(va.flatMap((x) => [x, x, x]), 3))
    return g
  }
  return { poly, curve, geometry }
}

// ala completa: membrana (traslucida) + nervature, pivot nel punto base
export function makeWingObject(skin, membraneGeo, veinGeo) {
  membraneGeo.computeVertexNormals()
  const g = new THREE.Group()
  const m = new THREE.Mesh(membraneGeo, skin.wing); m.renderOrder = 10
  const v = new THREE.LineSegments(veinGeo, skin.vein); v.renderOrder = 11
  g.add(m, v)
  return g
}

// aggancia gruppi: root(rotY) > tilt > content(scala .01) ; centra su asse verticale
export function finalize(content, extras) {
  const root = new THREE.Group(), tilt = new THREE.Group()
  root.add(tilt); tilt.add(content)
  content.scale.setScalar(0.01)
  content.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(content)
  const c = box.getCenter(new THREE.Vector3())
  content.position.set(-c.x, -c.y, -c.z)
  // raggio vero di rotazione: il vertice piu' lontano dall'asse verticale
  let radius = 1
  const v = new THREE.Vector3()
  content.traverse((o) => {
    const pa = o.geometry && o.geometry.attributes.position
    if (!pa) return
    for (let i = 0; i < pa.count; i += 2) {
      v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld)
      radius = Math.max(radius, Math.hypot(v.x - c.x, v.z - c.z))
    }
  })
  return {
    root, tilt, content, radius, height: box.max.y - box.min.y,
    // libera solo la geometria: i materiali sono della skin e restano
    dispose() { root.traverse((o) => { if (o.geometry) o.geometry.dispose() }) },
    ...extras
  }
}
