// Il giardino 3D: caricamento (una volta sola) e suolo per le collisioni.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const BASE = '/models/'

// Suolo: griglia di altezze (una cella ogni 25 cm) calcolata da Blender sulla geometria originale.
// Vale come "superficie su cui si cammina": un gradino troppo ripido = muro = non si passa.
export class Ground {
  constructor(meta, data) {
    Object.assign(this, { x0: meta.x0, z0: meta.z0, cell: meta.cell, nx: meta.nx, nz: meta.nz, slope: meta.pendenzaMax })
    this.d = data
  }
  ij(x, z) { return [Math.floor((z - this.z0) / this.cell), Math.floor((x - this.x0) / this.cell)] }
  at(j, i) {
    if (j < 0 || i < 0 || j >= this.nz || i >= this.nx) return NaN
    const v = this.d[j * this.nx + i]
    return v === -32768 ? NaN : v / 100
  }
  // altezza della cella che contiene il punto (NaN = fuori dal giardino)
  h(x, z) { const [j, i] = this.ij(x, z); return this.at(j, i) }
  // altezza morbida (bilineare) per il movimento visivo; dove manca il suolo usa la cella vicina
  smooth(x, z) {
    const fx = (x - this.x0) / this.cell - 0.5, fz = (z - this.z0) / this.cell - 0.5
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    const c = this.h(x, z)
    if (Number.isNaN(c)) return NaN
    const g = (a, b) => { const h = this.at(a, b); return Number.isNaN(h) ? c : h }
    const a = g(j, i), b = g(j, i + 1), cc = g(j + 1, i), d = g(j + 1, i + 1)
    return (a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + d * u) * v
  }
  // si puo' passare dal punto (x0,z0) al punto (x1,z1)? Stessa regola usata da Blender per i punti raggiungibili.
  canStep(x0, z0, x1, z1) {
    const [j0, i0] = this.ij(x0, z0), [j1, i1] = this.ij(x1, z1)
    const h1 = this.at(j1, i1)
    if (Number.isNaN(h1)) return false
    if (j0 === j1 && i0 === i1) return true
    const h0 = this.at(j0, i0)
    if (Number.isNaN(h0)) return true // gia' fuori: lascia tornare dentro
    return Math.abs(h1 - h0) <= this.slope * this.cell * Math.hypot(j1 - j0, i1 - i0)
  }
  // sposta di (dx,dz) a piccoli passi, scivolando lungo i muri
  move(p, dx, dz) {
    const len = Math.hypot(dx, dz)
    const n = Math.max(1, Math.ceil(len / 0.08))
    const sx = dx / n, sz = dz / n
    for (let k = 0; k < n; k++) {
      if (this.canStep(p.x, p.z, p.x + sx, p.z + sz)) { p.x += sx; p.z += sz }
      else if (this.canStep(p.x, p.z, p.x + sx, p.z)) p.x += sx
      else if (this.canStep(p.x, p.z, p.x, p.z + sz)) p.z += sz
      else break
    }
  }
}

let cache = null
let progressCb = null

// Carica giardino, punti e suolo. Chiamarla piu' volte non scarica niente di nuovo.
export function loadGarden(onProgress) {
  if (onProgress) progressCb = onProgress
  if (cache) return cache
  cache = (async () => {
    const meta = await fetch(BASE + 'giardino-punti.json').then(r => { if (!r.ok) throw new Error('punti'); return r.json() })
    const buf = await fetch(BASE + meta.suolo.file).then(r => { if (!r.ok) throw new Error('suolo'); return r.arrayBuffer() })
    const ground = new Ground(meta.suolo, new Int16Array(buf))
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    const gltf = await new Promise((res, rej) => loader.load(BASE + 'giardino.glb', res,
      e => { if (e.lengthComputable && progressCb) progressCb(e.loaded / e.total) }, rej))
    const root = gltf.scene
    root.traverse(o => {
      if (!o.isMesh) return
      o.receiveShadow = true
      o.castShadow = true
      o.matrixAutoUpdate = false
      o.updateMatrix()
      const ms = Array.isArray(o.material) ? o.material : [o.material]
      ms.forEach(m => { if (m.vertexColors) m.color.multiplyScalar(1.12) }) // le variazioni nei vertici scuriscono un poco
    })
    root.updateMatrixWorld(true)
    return { root, meta, ground, punti: meta.punti, spawn: new T.Vector3(...meta.spawn) }
  })()
  cache.catch(() => { cache = null })
  return cache
}
