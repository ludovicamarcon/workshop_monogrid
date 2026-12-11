// Geometria degli oggetti del giardino a partire dalla loro `forma` (vedi forma.js). Il modello (direzioni dei vertici, quali punti
// del reticolo li influenzano, indice dei triangoli) si calcola una volta sola e vale per tutti gli oggetti; ogni oggetto ha poi i
// suoi soli vettori posizione e normali. Senza `forma` (oggetti vecchi) la forma viene dai loro parametri: sempre la stessa.
import * as T from 'three/webgpu'
import { FORMA_N, FORMA_REST, formaDaParametri, raggi, reticolo } from './forma.js'

const K = 5 // punti del reticolo che contano per ogni vertice
const SIGMA = 0.17 // ampiezza (rad) della sfumatura tra punti vicini: poco piu' della distanza tra i punti (0,157)
const MAX_EXT = 2.8 // l'oggetto non esce da un raggio di MAX_EXT x objR (con le spine lunghe la camera resta fuori)

export function creaFormaGeo(objR) {
  const tpl = new T.SphereGeometry(1, 48, 32)
  const nv = tpl.attributes.position.count
  const dirs = new Float32Array(nv * 3)
  const p = tpl.attributes.position.array
  for (let i = 0; i < nv; i++) {
    const l = Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) || 1
    dirs[i * 3] = p[i * 3] / l; dirs[i * 3 + 1] = p[i * 3 + 1] / l; dirs[i * 3 + 2] = p[i * 3 + 2] / l
  }
  const index = tpl.index.array, uv = tpl.attributes.uv.array // uv condivise: servono alle texture dei materiali
  tpl.dispose()
  // per ogni vertice, i K punti del reticolo piu' vicini e i loro pesi
  const lat = reticolo()
  const nb = new Uint16Array(nv * K), wt = new Float32Array(nv * K)
  const bd = new Float32Array(K), bi = new Int32Array(K)
  for (let i = 0; i < nv; i++) {
    bd.fill(-2); bi.fill(0)
    const x = dirs[i * 3], y = dirs[i * 3 + 1], z = dirs[i * 3 + 2]
    for (let j = 0; j < FORMA_N; j++) {
      const d = x * lat[j * 3] + y * lat[j * 3 + 1] + z * lat[j * 3 + 2]
      if (d <= bd[K - 1]) continue
      let k = K - 1
      while (k > 0 && bd[k - 1] < d) { bd[k] = bd[k - 1]; bi[k] = bi[k - 1]; k-- }
      bd[k] = d; bi[k] = j
    }
    let s = 0
    for (let k = 0; k < K; k++) { const a = Math.acos(Math.min(1, bd[k])); const w = Math.exp(-(a / SIGMA) * (a / SIGMA)); wt[i * K + k] = w; nb[i * K + k] = bi[k]; s += w }
    for (let k = 0; k < K; k++) wt[i * K + k] /= s || 1
  }
  // vertici nello stesso punto (cucitura e poli della sfera): le normali vanno mediate, altrimenti si vede la linea
  const gruppi = new Map()
  for (let i = 0; i < nv; i++) {
    const key = `${Math.round(dirs[i * 3] * 1e4)},${Math.round(dirs[i * 3 + 1] * 1e4)},${Math.round(dirs[i * 3 + 2] * 1e4)}`
    const g = gruppi.get(key); g ? g.push(i) : gruppi.set(key, [i])
  }
  const cuciture = [...gruppi.values()].filter(g => g.length > 1)

  const fixNormals = geo => {
    const n = geo.attributes.normal.array
    for (const g of cuciture) {
      let sx = 0, sy = 0, sz = 0
      for (const i of g) { sx += n[i * 3]; sy += n[i * 3 + 1]; sz += n[i * 3 + 2] }
      const l = Math.hypot(sx, sy, sz) || 1
      for (const i of g) { n[i * 3] = sx / l; n[i * 3 + 1] = sy / l; n[i * 3 + 2] = sz / l }
    }
    geo.attributes.normal.needsUpdate = true
  }
  // geometria di un oggetto depositato { forma?, materiale, traccia, bpm, tonalita, beat, eq }. ext = raggio massimo (m)
  const geometria = dati => {
    const r = raggi(dati.forma) || raggi(formaDaParametri(dati)) // forma assente o non valida: ripiego dai parametri
    const pos = new Float32Array(nv * 3), rv = new Float32Array(nv)
    let mx = 0
    for (let i = 0; i < nv; i++) {
      let s = 0
      for (let k = 0; k < K; k++) s += wt[i * K + k] * r[nb[i * K + k]]
      rv[i] = s; if (s > mx) mx = s
    }
    const sc = Math.min(objR / FORMA_REST, objR * MAX_EXT / mx) // la sfera a riposo del lab vale objR; le spine lunghe si comprimono
    for (let i = 0; i < nv; i++) {
      const q = rv[i] * sc
      pos[i * 3] = dirs[i * 3] * q; pos[i * 3 + 1] = dirs[i * 3 + 1] * q; pos[i * 3 + 2] = dirs[i * 3 + 2] * q
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(new T.BufferAttribute(index, 1)) // la lista dei triangoli e' la stessa per tutti
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(nv * 3), 3))
    geo.computeVertexNormals()
    fixNormals(geo)
    geo.computeBoundingSphere()
    geo.userData.ext = mx * sc
    return geo
  }
  return { dirs, geometria, fixNormals }
}
