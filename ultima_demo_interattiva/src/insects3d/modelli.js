// Modelli 3D degli insetti: i file .glb sono i modelli OBJ di holyyvia (cartella 11.12/insetti),
// ridotti con scripts/converti-insetti.mjs. Si caricano una sola volta; le geometrie sono condivise
// da tutte le copie (anteprime, totem, giardino): ogni scena aggiunge i propri materiali (vedi skin.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const IDS_INSETTI = ['ape', 'farfalla', 'coccinella', 'libellula']
export const modelli = {} // id -> { body, wings, elytra, thorax, anchor, bodyLen, ... }

const tmp = new THREE.Vector3()

function prepara(id, scene) {
  scene.updateMatrixWorld(true)
  const pezzi = []
  scene.traverse(o => {
    if (!o.isMesh) return
    const src = o.geometry, pa = src.attributes.position, na = src.attributes.normal
    const P = new Float32Array(pa.count * 3), N = new Float32Array(pa.count * 3)
    for (let i = 0; i < pa.count; i++) {
      tmp.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3)
      tmp.fromBufferAttribute(na, i).normalize().toArray(N, i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(P, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
    g.setIndex(new THREE.BufferAttribute(src.index.array, 1))
    g.computeBoundingBox(); g.computeBoundingSphere()
    const kind = /^ali_/.test(o.name) ? 'wing' : /^elitra_/.test(o.name) ? 'elytra' : 'body'
    pezzi.push({ name: o.name, kind, dark: !!(o.userData && o.userData.dark), geometry: g })
  })
  const body = pezzi.filter(p => p.kind === 'body')
  const wings = pezzi.filter(p => p.kind === 'wing')
  const elytra = pezzi.filter(p => p.kind === 'elytra')
  // parametri per la cromatura: parti nere (occhi, antenne, strisce...) e opacita' delle ali verso la punta
  for (const p of body) {
    const n = p.geometry.attributes.position.count
    p.geometry.setAttribute('aDark', new THREE.BufferAttribute(new Float32Array(n), 1))
    p.geometry.setAttribute('aBlk', new THREE.BufferAttribute(new Float32Array(n).fill(p.dark ? 1 : 0), 1))
  }
  // centro del torace: dove le ali si attaccano
  const thoraxPieces = body.filter(p => /^(torace|pronoto)_/.test(p.name))
  const tb = new THREE.Box3()
  for (const p of thoraxPieces.length ? thoraxPieces : body) tb.union(p.geometry.boundingBox)
  const thorax = tb.getCenter(new THREE.Vector3())
  // radice di ogni ala = vertice piu' vicino al torace; lato = segno di x
  for (const p of [...wings, ...elytra]) {
    const pa = p.geometry.attributes.position
    let best = Infinity, root = new THREE.Vector3(), far = 0
    for (let i = 0; i < pa.count; i++) { tmp.fromBufferAttribute(pa, i); const d = tmp.distanceToSquared(thorax); if (d < best) { best = d; root.copy(tmp) } }
    const au = new Float32Array(pa.count)
    for (let i = 0; i < pa.count; i++) { tmp.fromBufferAttribute(pa, i); au[i] = tmp.distanceTo(root); far = Math.max(far, au[i]) }
    for (let i = 0; i < au.length; i++) au[i] /= far || 1
    p.geometry.setAttribute('aU', new THREE.BufferAttribute(au, 1))
    p.root = root
    p.side = p.geometry.boundingBox.getCenter(new THREE.Vector3()).x >= 0 ? 1 : -1
  }
  const mean = (l, k) => l.reduce((s, p) => s + p.root[k], 0) / Math.max(1, l.length)
  const rootsL = wings.length ? wings : elytra
  const anchor = new THREE.Vector3(mean(rootsL, 'x'), mean(rootsL, 'y'), mean(rootsL, 'z'))
  // ali anteriori e posteriori (con due sole ali: tutte anteriori), dal centro dell'ala lungo z
  const cz = p => p.geometry.boundingBox.getCenter(new THREE.Vector3()).z
  const zm = wings.reduce((s, p) => s + cz(p), 0) / Math.max(1, wings.length)
  for (const p of wings) p.fore = wings.length > 2 ? cz(p) > zm : true
  const bb = new THREE.Box3()
  for (const p of body) bb.union(p.geometry.boundingBox)
  const eb = new THREE.Box3(), wbx = new THREE.Box3()
  for (const p of elytra) eb.union(p.geometry.boundingBox)
  for (const p of wings) wbx.union(p.geometry.boundingBox)
  const sz = b => b.isEmpty() ? new THREE.Vector3() : b.getSize(new THREE.Vector3())
  return { id, body, wings, elytra, thorax, anchor,
    bodyLen: sz(bb).z, elytraLen: sz(eb).z, wingDim: Math.max(sz(wbx).x, sz(wbx).z, 0.01) }
}

let avviato = null
// da chiamare (e attendere) prima di costruire un insetto; carica una volta sola
export function caricaInsetti() {
  if (!avviato) {
    const loader = new GLTFLoader()
    avviato = Promise.all(IDS_INSETTI.map(async id => {
      const r = await fetch(`${import.meta.env.BASE_URL}models/insetti/${id}.glb`)
      if (!r.ok) throw new Error('modello ' + id + ' non trovato')
      const gltf = await loader.parseAsync(await r.arrayBuffer(), '')
      modelli[id] = prepara(id, gltf.scene)
    })).then(() => true)
  }
  return avviato
}
export const insettiPronti = typeof window !== 'undefined' ? caricaInsetti() : Promise.resolve(false)
