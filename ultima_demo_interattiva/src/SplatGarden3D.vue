<script setup>
// Giardino da gaussian splat in scala insetto: il joystick del dispositivo guida l'insetto.
// Il punto «usmaradio» e' una scritta bianca sulla casa del laboratorio: posizione e raggio in public/splat/scene.json (chiave `usmaradio`)
// o dal pannello Tweakpane del totem (tasto t). Vicino al punto «Interagisci» diventa «Entra nel laboratorio».
// Gli oggetti depositati dagli utenti (archivio condiviso, /api/oggetti) galleggiano nel giardino, ognuno con la FORMA che ha
// ottenuto nel Sound Lab al momento della conferma (campo `forma`, vedi forma.js): vicino a uno,
// «Interagisci» lo seleziona (il totem suona la melodia di chi l'ha creato): l'oggetto si alza e viene in primo piano davanti alla camera,
// l'insetto sparisce (dissolvenza) e resta fermo dov'e' finche' dura l'ascolto; poi sfera e insetto tornano com'erano.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as T from 'three/webgpu'
import { GpuArrays, SplatCollection, SplatRenderer, createRenderer, loadSplats } from '@sparkjsdev/radix'
import { buildInsect, poseInsect, insettiPronti } from './insects3d/index.js'
import { BATTITO } from './insects3d/catalogo.js'
import { createSkin } from './splat/skinNode.js'
import { Ground } from './garden.js'
import { createGrade } from './splat/grade.js'
import { createScritta } from './splat/scritta.js'
import { creaFormaGeo } from './formaGeo.js'
import { creaMaterialiLab } from './materialiLab.js'

const props = defineProps({
  // insetto scelto dal dispositivo: uno o due insetti (ibrido) e sfumatura 0-9
  ids: { type: Array, default: () => ['ape'] },
  g: { type: Number, default: 0 },
  name: { type: String, default: '' },
  params: { type: Object, default: () => ({ speed: 3, camDist: 3.4, scale: 2.5 }) },
  resetKey: { type: Number, default: 0 },
  ctrl: { type: Object, default: () => ({ x: 0, y: 0, z: 0, t: 0 }) },
  active: { type: Boolean, default: true },
  // punto usmaradio (coordinate del giardino, in metri): x, y (altezza del suolo), z e raggio r. Se manca vale quello di scene.json
  usma: { type: Object, default: null },
})
const emit = defineEmits(['near', 'ready', 'status', 'failed', 'usma-default', 'ascolta'])
// materiali degli oggetti: quelli del Sound Lab (src/materialiLab.js), nell'ordine acciaio, corteccia, cemento, vetro, pelo
const OBJ_R = 0.55 // raggio della sfera a riposo (m): le forme sono in scala con questo
const NEAR_IN = 4, NEAR_OUT = 4.6 // distanza a cui una sfera diventa «vicina» (con isteresi)
const FRONT_D = 3.0, FRONT_S = 1.6 // in ascolto: distanza dalla camera (m) e ingrandimento massimo (le forme con spine lunghe si ingrandiscono meno: ~1,5 m di raggio al massimo)
const LISTEN_MS = 20000 // l'ascolto si ferma da solo dopo 20 s
// carattere della deformazione per materiale: quanto si lascia deformare (il metallo meno, il pelo di piu')
const MAT_DEF = [0.7, 1, 0.8, 0.9, 1.3]
const strHash = s => { let h = 7; for (const c of String(s)) h = (h * 33 + c.charCodeAt(0)) % 9973; return h / 9973 }
const hashPh = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 997; return h / 997 * Math.PI * 2 }
// funzioni che il totem chiama (si riempiono quando il giardino e' pronto)
const api = { refresh() {}, toggle() {}, deposito() { return null }, stop() {}, livelli() {} }
defineExpose({ refresh: () => api.refresh(), toggle: () => api.toggle(), deposito: () => api.deposito(), stop: () => api.stop(), livelli: p => api.livelli(p) })

const BASE = '/splat/'
const SCALE = 10 // a 65 cm insect model in a garden ten times bigger reads as a 6 cm insect
const CELL = 0.2 * SCALE
const FLY = 0.45
const MAX_ALT = 12
const CAM_R = 0.35
const wrap = ref(null)
const hudLabel = ref(null)
const hudObj = ref(null)
const loaded = ref(false)
const failed = ref(false)
let dispose = () => {}

const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }
const pct = (arr, q) => arr.slice().sort((a, b) => a - b)[Math.floor(q * (arr.length - 1))]

const readProxy = buf => {
  const nVerts = new Uint32Array(buf, 0, 1)[0]
  const rows = new Float32Array(buf, 8, nVerts * 4)
  const quads = []
  for (let q = 0; q < nVerts; q += 4) {
    const v = [0, 1, 2, 3].map(k => new T.Vector3(rows[(q + k) * 4], rows[(q + k) * 4 + 1], rows[(q + k) * 4 + 2]).multiplyScalar(SCALE))
    const c = v.reduce((s, p) => s.add(p), new T.Vector3()).multiplyScalar(0.25)
    quads.push({ v, c, floor: rows[q * 4 + 3] === 1 })
  }
  const fx = quads.filter(q => q.floor).map(q => q.c.x), fz = quads.filter(q => q.floor).map(q => q.c.z)
  const box = { x0: pct(fx, 0.01), x1: pct(fx, 0.99), z0: pct(fz, 0.01), z1: pct(fz, 0.99) }
  return { quads, box }
}

// two heightfields: one to fly over (walls flattened), one to move in (walls as cliffs); nothing outside the box
const buildGrounds = (quads, box) => {
  const x0 = box.x0 - CELL, z0 = box.z0 - CELL
  const nx = Math.ceil((box.x1 - x0) / CELL) + 2, nz = Math.ceil((box.z1 - z0) / CELL) + 2
  const idx = (x, z) => Math.floor((z - z0) / CELL) * nx + Math.floor((x - x0) / CELL)
  const inside = (x, z) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1
  const h = new Float32Array(nx * nz).fill(NaN)
  const wall = new Uint8Array(nx * nz)
  for (const q of quads) {
    if (!inside(q.c.x, q.c.z)) continue
    if (q.floor) { const i = idx(q.c.x, q.c.z); if (!(h[i] >= q.c.y)) h[i] = q.c.y; continue }
    if (q.c.y > 2 * SCALE) continue
    for (const p of [...q.v, q.c]) if (inside(p.x, p.z)) wall[idx(p.x, p.z)] = 1
  }
  for (let pass = 0; pass < 12; pass++) {
    const next = h.slice()
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const c = j * nx + i
      if (!Number.isNaN(h[c]) || !inside(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL)) continue
      let s = 0, n = 0
      for (const d of [-1, 1, -nx, nx]) if (!Number.isNaN(h[c + d])) { s += h[c + d]; n++ }
      if (n >= 2) next[c] = s / n
    }
    h.set(next)
  }
  const fly = new Int16Array(nx * nz), move = new Int16Array(nx * nz)
  for (let c = 0; c < h.length; c++) {
    fly[c] = Number.isNaN(h[c]) ? -32768 : Math.round(h[c] * 100)
    move[c] = wall[c] ? fly[c] + 300 : fly[c]
  }
  const meta = { x0, z0, cell: CELL, nx, nz, pendenzaMax: 2.4 }
  return { fly: new Ground(meta, fly), move: new Ground(meta, move) }
}

const readOccupancy = buf => {
  const [nx, ny, nz] = new Uint32Array(buf, 0, 3)
  const [lx, ly, lz, vox] = new Float32Array(buf, 12, 4)
  const bits = new Uint8Array(buf, 28)
  return (x, y, z) => {
    const i = Math.floor((x / SCALE - lx) / vox), j = Math.floor((y / SCALE - ly) / vox), k = Math.floor((z / SCALE - lz) / vox)
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return false
    const n = (k * ny + j) * nx + i
    return (bits[n >> 3] >> (n & 7) & 1) === 1
  }
}

onMounted(async () => {
  let renderer, alive = true
  dispose = () => { alive = false }
  try {
    renderer = await createRenderer()
    const [meta, proxyBuf, occBuf, env] = await Promise.all([
      fetch(BASE + 'scene.json').then(r => r.json()),
      fetch(BASE + 'proxy.bin').then(r => r.arrayBuffer()),
      fetch(BASE + 'occupancy.bin').then(r => r.arrayBuffer()),
      new T.TextureLoader().loadAsync(BASE + 'env.png'),
      insettiPronti,
    ])
    if (!alive) return renderer.dispose()
    wrap.value.prepend(renderer.domElement)

    const scene = new T.Scene()
    env.mapping = T.EquirectangularReflectionMapping
    env.colorSpace = T.SRGBColorSpace
    scene.background = env
    scene.backgroundBlurriness = 0.6
    scene.environment = env
    const cam = new T.PerspectiveCamera(60, 1, 0.05, 2000)

    const splats = GpuArrays.fromData(renderer, await loadSplats(BASE + 'export.spz'))
    const matrixWorld = new T.Matrix4().makeScale(SCALE, SCALE, SCALE).multiply(new T.Matrix4().fromArray(meta.matrix))
    scene.add(new SplatRenderer({ renderer, collection: new SplatCollection([SplatCollection.arrays(splats, { matrixWorld })]) }))

    const { quads, box } = readProxy(proxyBuf)
    const { fly, move } = buildGrounds(quads, box)
    const solid = readOccupancy(occBuf)
    const flip = new T.Matrix4().makeRotationX(Math.PI)
    const spawn = new T.Vector3(0.4, -0.5, -1).applyMatrix4(flip).applyMatrix4(matrixWorld)
    const P = new T.Vector3(spawn.x, (fly.smooth(spawn.x, spawn.z) || 0) + FLY, spawn.z)

    const usma = { x: 0, y: 0, z: 0, r: 3.5 }
    {
      const d = meta.usmaradio || {}
      const [x, y, z] = Array.isArray(d.pos) ? d.pos : [spawn.x, 0, spawn.z + 12]
      Object.assign(usma, { x, y, z, r: Number(d.raggio) || 3.5 })
      emit('usma-default', { ...usma })
    }
    const scritta = createScritta()
    const placeBeacon = () => {
      const u = props.usma || usma
      const gy = fly.smooth(u.x, u.z)
      scritta.place(u.x, Number.isNaN(gy) ? u.y : gy, u.z)
    }
    placeBeacon()
    watch(() => props.usma && [props.usma.x, props.usma.y, props.usma.z], placeBeacon)
    // luci per le sfere e l'insetto
    const sun = new T.DirectionalLight(0xffffff, 2.5)
    sun.position.set(3, 6, 4)
    scene.add(new T.HemisphereLight(0xffffff, 0x445566, 1.2), sun)
    const grade = createGrade({ renderer, scene, camera: cam, whiteBalance: meta.whiteBalance })

    // insetto: stessi modelli e stessa pelle cromata del resto dell'installazione (pelle in versione WebGPU)
    const holder = new T.Group()
    scene.add(holder)
    const skin = createSkin({ gain: 2 })
    skin.setGradient(props.g)
    const cache = {}
    let model = null, flapPhase = 0
    const build = () => {
      if (model) holder.remove(model.root)
      const key = props.ids.join('+')
      model = cache[key] || (cache[key] = buildInsect(props.ids, skin))
      model.root.scale.setScalar(1)
      const sz = new T.Box3().setFromObject(model.root).getSize(new T.Vector3())
      model.base = 0.65 / Math.max(sz.x, sz.z, 0.01)
      model.root.scale.setScalar(model.base)
      holder.add(model.root)
    }
    build()
    watch(() => props.ids.join('+'), build)
    watch(() => props.g, v => skin.setGradient(v))
    // dissolvenza dell'insetto (1 = visibile, 0 = nascosto): durante l'ascolto di una sfera l'insetto non si vede
    let vis = 1, visApplicata = -1, visModello = null
    const applicaVis = () => {
      if (vis === visApplicata && model === visModello) return
      visApplicata = vis; visModello = model
      const fine = vis >= 1
      model.root.traverse(m => {
        for (const mat of [].concat(m.material || [])) {
          if (!('opacity' in mat)) continue
          if (mat.userData.trasp === undefined) mat.userData.trasp = mat.transparent
          const t = fine ? mat.userData.trasp : true
          if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true }
          mat.opacity = fine ? 1 : vis
        }
      })
      holder.visible = vis > 0.01
    }

    // spring arm: sweep a small sphere from the insect toward the wanted camera spot through the splat's voxels
    const OFFS = [[0, 0, 0], [CAM_R, 0, 0], [-CAM_R, 0, 0], [0, CAM_R, 0], [0, -CAM_R, 0], [0, 0, CAM_R], [0, 0, -CAM_R]]
    const blocked = p => OFFS.some(o => solid(p.x + o[0], p.y + o[1], p.z + o[2]))
    const _p = new T.Vector3()
    // the insect flies inside the grass: skip the solid stretch it starts in, stop at the next one
    const sweep = (from, dir, len) => {
      let t = CAM_R
      while (t <= len && blocked(_p.copy(from).addScaledVector(dir, t))) t += 0.1
      for (; t <= len; t += 0.1) if (blocked(_p.copy(from).addScaledVector(dir, t))) return Math.max(0.3, t - 0.15)
      return len
    }

    let simT = 0 // tempo simulato (solo per le misure in sviluppo)
    let heading = 0, camYaw = 0, armLen = 1, alt = 0, last = performance.now()
    const vel = new T.Vector2()
    const pivot = new T.Vector3(), armDir = new T.Vector3()
    const restart = () => {
      P.set(spawn.x, (fly.smooth(spawn.x, spawn.z) || 0) + FLY, spawn.z)
      vel.set(0, 0)
      alt = Math.min(MAX_ALT, Math.max(0, props.params.startH ?? 0)) // parte in alto: si vede bene il giardino
      P.y += alt
    }
    restart()
    watch(() => props.resetKey, restart)

    // ---- oggetti depositati dagli altri utenti ----
    const fg = creaFormaGeo(OBJ_R) // modello condiviso: da qui ogni oggetto ricava la sua geometria
    const matLab = creaMaterialiLab(env) // materiali e texture del Sound Lab, caricati una volta sola e condivisi
    const sfMats = matLab.mats
    const oggetti = new Map() // id -> { dati, mesh, home, k (0-1: quanto e' venuta in primo piano), ph, d }
    let sel = null, selT = 0, nearObj = null, nearKey = ''
    // ---- livelli della musica (dall'iframe d'ascolto, ~30 al secondo): la sfera in ascolto pulsa, si deforma e cambia ----
    const liv = { b: 0, m: 0, a: 0, v: 0, bat: 0, bpm: 100, tono: 0, eq: [1, 1, 1], tr: '', ts: -1e9 }
    const sm = { b: 0, m: 0, a: 0, v: 0, bat: 0 } // versione addolcita, usata a ogni frame
    api.livelli = p => {
      if (!p || !sel) return
      liv.b = +p.bassi || 0; liv.m = +p.medi || 0; liv.a = +p.acuti || 0; liv.v = +p.volume || 0; liv.bat = +p.battito || 0
      liv.bpm = +p.bpm || 100; liv.tono = +p.tono || 0; liv.tr = p.tr || p.traccia || ''
      if (Array.isArray(p.eq)) { liv.eq[0] = +p.eq[0] || 1; liv.eq[1] = +p.eq[1] || 1; liv.eq[2] = +p.eq[2] || 1 }
      liv.ts = performance.now()
      window.__livelli = (window.__livelli || 0) + 1 // contatore per le verifiche
      window.__ultimiLivelli = p
    }
    // geometria e materiale PROPRI della sfera in ascolto (le altre continuano a condividere quelli comuni)
    const preparaDef = o => {
      if (o.geo) return
      o.geo = o.geoForma.clone() // parte dalla forma dell'oggetto, non da una sfera
      o.base = Float32Array.from(o.geo.attributes.position.array)
      o.mat = o.mesh.material.clone()
      o.mesh.geometry = o.geo; o.mesh.material = o.mat
      o.col0 = o.mat.color.clone(); o.em0 = o.mat.emissive.clone(); o.ei0 = o.mat.emissiveIntensity
    }
    const rilasciaDef = o => {
      if (!o.geo) return
      o.mesh.geometry = o.geoForma; o.mesh.material = sfMats[o.dati.materiale] || sfMats[0]
      o.geo.dispose(); o.mat.dispose(); o.geo = o.mat = o.base = null
    }
    const _tc = new T.Color()
    const deforma = (o, T_) => {
      const pos = o.geo.attributes.position.array, b = o.base, n = pos.length / 3
      const mx = o.mx, k = MAT_DEF[o.dati.materiale] ?? 1, dr = fg.dirs
      // il carattere dipende dalla musica: bassi nell'EQ = lobi larghi; medi = onde; acuti nell'EQ = increspature fini piu' veloci
      const h = strHash(liv.tr) * 6.28, spd = 0.6 + liv.bpm / 60 * 0.9
      const aB = k * 0.55 * liv.eq[0] * (0.4 + 1.4 * sm.b), aM = k * 0.3 * liv.eq[1] * (0.3 + 1.6 * sm.m), aA = k * 0.22 * liv.eq[2] * (0.2 + 2 * sm.a)
      const fA = 6 + sm.a * 6 + (liv.tono + 6) * 0.3 // frequenza spaziale delle increspature: segue gli acuti e la tonalita'
      const t1 = T_ * spd + h, t2 = T_ * spd * 1.7 + h * 2, t3 = T_ * spd * 3.1
      for (let i = 0; i < n; i++) {
        const x = dr[i * 3], y = dr[i * 3 + 1], z = dr[i * 3 + 2] // direzione (raggio 1)
        const d = aB * Math.sin(x * 1.7 + y * 1.1 + t1) * Math.cos(z * 1.9 - t1 * 0.6)
          + aM * Math.sin(y * 3.6 + z * 2.4 + t2)
          + aA * Math.sin(x * fA + z * fA * 0.8 + t3) * Math.sin(y * fA * 0.7 - t3)
        const r = 1 + mx * d * 0.3 // si somma alla forma congelata: scala la posizione di base
        pos[i * 3] = b[i * 3] * r; pos[i * 3 + 1] = b[i * 3 + 1] * r; pos[i * 3 + 2] = b[i * 3 + 2] * r
      }
      o.geo.attributes.position.needsUpdate = true
      o.geo.computeVertexNormals()
      fg.fixNormals(o.geo)
      // emissivo e colore: volume e acuti; il materiale resta riconoscibile (si sposta solo un poco verso la tinta)
      _tc.setHSL((0.08 + (liv.tono + 6) / 12 * 0.8 + sm.a * 0.15) % 1, 0.85, 0.6)
      o.mat.emissiveIntensity = o.ei0 + mx * (sm.v * 0.3 + sm.bat * 0.25)
      o.mat.emissive.copy(o.em0).lerp(_tc, mx * (0.15 + 0.35 * sm.a))
      o.mat.color.copy(o.col0).lerp(_tc, mx * sm.a * 0.15)
    }
    const _a = new T.Vector3(), _b = new T.Vector3(), _f = new T.Vector3()
    const sync = lista => {
      const ids = new Set(lista.map(o => o.id))
      for (const [id, o] of oggetti) if (!ids.has(id)) {
        if (sel === o) deselect()
        rilasciaDef(o); scene.remove(o.mesh); o.geoForma.dispose(); oggetti.delete(id)
      }
      for (const d of lista) {
        if (oggetti.has(d.id)) continue
        const geoForma = fg.geometria(d)
        const mesh = new T.Mesh(geoForma, sfMats[d.materiale] || sfMats[0])
        mesh.frustumCulled = false
        scene.add(mesh)
        const gy = fly.smooth(d.pos.x, d.pos.z)
        const base = Number.isNaN(gy) ? d.pos.y : gy
        oggetti.set(d.id, { dati: d, mesh, geoForma, ext: geoForma.userData.ext, fs: Math.min(FRONT_S, 1.5 / geoForma.userData.ext), home: new T.Vector3(d.pos.x, base + OBJ_R + 0.4, d.pos.z), k: 0, ph: hashPh(d.id), d: 1e9 })
      }
    }
    const carica = async () => {
      try {
        const r = await fetch('/api/oggetti', { cache: 'no-store' })
        if (!r.ok) return
        const j = await r.json()
        if (alive && Array.isArray(j.oggetti)) sync(j.oggetti)
      } catch {}
    }
    function deselect() { if (sel) { sel = null; emit('ascolta', null) } }
    const objTimer = setInterval(() => { if (props.active) carica() }, 15000)
    carica()
    watch(() => props.active, a => { if (a) carica(); else deselect() })
    api.refresh = carica
    api.stop = deselect
    api.toggle = () => {
      if (sel) { deselect(); return }
      if (nearObj) { sel = nearObj; selT = performance.now(); emit('ascolta', { ...nearObj.dati }) }
    }
    api.deposito = () => {
      // davanti all'insetto, appoggiato a terra
      const x = P.x + Math.sin(heading) * 1.8, z = P.z + Math.cos(heading) * 1.8
      let y = fly.smooth(x, z)
      if (Number.isNaN(y)) y = fly.smooth(P.x, P.z)
      if (Number.isNaN(y)) y = P.y - FLY - alt
      return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100 }
    }
    let labTxt = ''
    const aggiornaOggetti = (dt, nearLab) => {
      let best = null, bd = 1e9
      for (const o of oggetti.values()) {
        o.d = Math.hypot(P.x - o.home.x, P.z - o.home.z)
        if (o.d < bd) { bd = o.d; best = o }
      }
      nearObj = best && bd <= (best === nearObj ? NEAR_OUT : NEAR_IN) ? best : null
      if (sel && performance.now() - selT > LISTEN_MS) deselect() // l'insetto e' fermo: l'allontanamento non serve
      // «vicino»: il faro/porta ha la precedenza sugli oggetti
      const nr = sel ? { id: 'asc:' + sel.dati.id, nome: 'di ' + sel.dati.username, tipo: 'ascolto' } // in ascolto: il tasto del dispositivo diventa «Torna al giardino»
        : nearLab ? { id: 'laboratorio', nome: 'usmaradio', tipo: 'laboratorio' }
        : nearObj ? { id: 'ogg:' + nearObj.dati.id, nome: 'di ' + nearObj.dati.username, tipo: 'oggetto' } : null
      const key = nr ? nr.id : ''
      if (key !== nearKey) { nearKey = key; emit('near', nr) }
      cam.getWorldDirection(_f)
      // livelli addolciti (attacco veloce, rilascio morbido); se i pacchetti smettono di arrivare tornano a zero
      const fresco = performance.now() - liv.ts < 400
      const ka = Math.min(1, dt * 14), kr = Math.min(1, dt * 5)
      for (const q of ['b', 'm', 'a', 'v']) { const tg = fresco ? liv[q] : 0; sm[q] += (tg - sm[q]) * (tg > sm[q] ? ka : kr) }
      sm.bat = Math.max(fresco ? liv.bat : 0, sm.bat * Math.exp(-dt * 8))
      for (const o of oggetti.values()) {
        const target = o === sel ? 1 : 0
        o.k += Math.sign(target - o.k) * Math.min(Math.abs(target - o.k), dt) // ~1 s verso la camera
        const e = o.k * o.k * (3 - 2 * o.k)
        _a.set(o.home.x, o.home.y + Math.sin(simT * 1.3 + o.ph) * 0.1, o.home.z)
        if (e > 0) {
          _b.copy(cam.position).addScaledVector(_f, FRONT_D); _b.y += 0.12 * Math.sin(simT * 1.7)
          const cg = fly.smooth(_b.x, _b.z)
          if (!Number.isNaN(cg)) _b.y = Math.max(_b.y, cg + o.ext * o.fs + 0.2) // grande e mai dentro il suolo
          _a.lerp(_b, e); _a.y += Math.sin(e * Math.PI) * 0.8 // si alza da terra e poi arriva
        }
        // intensita' dell'effetto musicale: sale se questa sfera e' in ascolto e arrivano livelli, scende morbida quando la musica si ferma
        const vivo = o === sel && fresco
        o.mx = (o.mx || 0) + ((vivo ? 1 : 0) - (o.mx || 0)) * Math.min(1, dt * (vivo ? 4 : 2.5))
        if (vivo && !o.geo) preparaDef(o)
        const mx = o.mx
        o.mesh.position.copy(_a)
        o.mesh.position.y += mx * sm.bat * 0.08 // piccolo saltello sul battito
        o.mesh.scale.setScalar(1 + e * (o.fs - 1) + mx * (sm.bat * 0.12 + sm.b * 0.06))
        o.mesh.rotation.y += dt * (0.3 + e * 0.5 + mx * (liv.bpm / 120 * 0.9 + sm.a * 2.5))
        o.mesh.rotation.x += dt * mx * (0.15 + sm.m * 1.2)
        if (o.geo) {
          if (o.mx > 0.004 || vivo) deforma(o, simT)
          else rilasciaDef(o)
        } else if (o.mesh.rotation.x) o.mesh.rotation.x *= Math.max(0, 1 - dt * 4)
      }
      // etichetta con lo username: solo vicino a una sfera
      const el = hudObj.value
      if (el) {
        const o = best && bd < 7 && best !== sel ? best : null
        if (o) {
          _b.copy(o.mesh.position); _b.y += o.ext + 0.3; _b.project(cam)
          if (_b.z < 1 && Math.abs(_b.x) < 1.1 && Math.abs(_b.y) < 1.1) {
            if (labTxt !== o.dati.username) { labTxt = o.dati.username; el.textContent = labTxt }
            el.style.display = 'block'
            el.style.transform = `translate(${(_b.x * 0.5 + 0.5) * wrap.value.clientWidth}px,${(0.5 - _b.y * 0.5) * wrap.value.clientHeight}px) translate(-50%,-100%)`
            return
          }
        }
        el.style.display = 'none'
      }
    }

    let sentKey = '', nearNow = false
    const frame = tm => {
      const dt = Math.min(0.05, Math.max(0, tm - last) / 1000); last = tm
      if (!props.active) return
      simT += dt
      const c = props.ctrl, fresh = performance.now() - c.t < 600
      const ferma = !!sel // durante l'ascolto i comandi di movimento sono sospesi: l'insetto resta dov'e'
      const ix = fresh && !ferma ? c.x : 0, iy = fresh && !ferma ? c.y : 0, iz = fresh && !ferma ? c.z || 0 : 0
      const mag = Math.min(1, Math.hypot(ix, iy))
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw)
      let dx = fx * iy - fz * ix, dz = fz * iy + fx * ix
      const dl = Math.hypot(dx, dz)
      if (dl > 1e-4) { dx /= dl; dz /= dl }
      const k = 1 - Math.exp(-dt * 6)
      if (ferma) vel.set(0, 0)
      vel.x += (dx * mag * props.params.speed - vel.x) * k
      vel.y += (dz * mag * props.params.speed - vel.y) * k
      move.move(P, vel.x * dt, vel.y * dt)
      P.x = Math.min(box.x1 - 0.5, Math.max(box.x0 + 0.5, P.x))
      P.z = Math.min(box.z1 - 0.5, Math.max(box.z0 + 0.5, P.z))
      alt = Math.min(MAX_ALT, Math.max(0, alt + iz * props.params.speed * 0.7 * dt))
      const gy = fly.smooth(P.x, P.z)
      if (!Number.isNaN(gy)) P.y += (gy + FLY + alt + Math.sin(tm / 400) * 0.04 - P.y) * (1 - Math.exp(-dt * 8))
      if (mag > 0.05 && dl > 1e-4) heading += angDiff(Math.atan2(dx, dz), heading) * (1 - Math.exp(-dt * 9))
      // auto-follow: the camera swings behind the insect, faster while it moves
      camYaw += angDiff(heading, camYaw) * (1 - Math.exp(-dt * (0.4 + 1.6 * mag)))

      const sp = Math.min(1, vel.length() / Math.max(0.5, props.params.speed))
      vis += Math.sign((sel ? 0 : 1) - vis) * Math.min(Math.abs((sel ? 0 : 1) - vis), dt / 0.35) // dissolvenza breve
      applicaVis()
      holder.position.copy(P)
      holder.rotation.set(0.35 * sp, heading, 0, 'YXZ')
      // ali: battono di piu' quando l'insetto si muove
      flapPhase += dt * model.flapHz * (0.5 + 0.9 * Math.min(1, sp * 2))
      skin.update(dt)
      poseInsect(model, { angle: -Math.PI / 2, phase: flapPhase, battito: Math.min(1, BATTITO * (0.6 + 0.4 * Math.min(1, sp * 2))), floatAmp: 0 })

      const want = props.params.camDist * 0.75
      pivot.set(P.x, P.y + 0.25, P.z)
      // piu' in alto si e', piu' la camera guarda dall'alto (all'avvio inquadra il giardino sotto)
      const up = 0.42 + 0.55 * Math.min(1, alt / 6)
      armDir.set(-Math.sin(camYaw) * 0.9, up, -Math.cos(camYaw) * 0.9).normalize()
      const free = sweep(pivot, armDir, want)
      armLen = free < armLen ? free : armLen + (free - armLen) * (1 - Math.exp(-dt * 1.5))
      cam.position.copy(pivot).addScaledVector(armDir, armLen)
      const cg = fly.smooth(cam.position.x, cam.position.z)
      if (!Number.isNaN(cg)) cam.position.y = Math.max(cam.position.y, cg + 0.2)
      cam.lookAt(P.x, P.y + 0.15, P.z)
      if (import.meta.env.DEV && window.__splat?.camTo) { const c = window.__splat.camTo; cam.position.set(c.x, c.y, c.z); cam.lookAt(c.lx, c.ly, c.lz) } // solo in sviluppo: telecamera libera per cercare i punti nel giardino
      // usmaradio: distanza, «vicino» con un po' di isteresi, etichetta o freccia a bordo schermo
      {
        const u = props.usma || usma
        const dist = Math.hypot(P.x - u.x, P.z - u.z)
        const km = Math.round(dist)
        const key = String(km)
        if (key !== sentKey) { sentKey = key; emit('status', { stato: 'libero', dist: km }) }
        const nowNear = dist <= u.r * (nearNow ? 1.15 : 1)
        nearNow = nowNear
        scritta.hud(cam, wrap.value, hudLabel.value)
      }
      aggiornaOggetti(dt, nearNow)
      grade.render()
    }

    if (!alive || !wrap.value) return renderer.dispose() // il componente e' stato chiuso mentre caricava
    const resize = () => {
      const el = wrap.value, w = el.clientWidth, hh = el.clientHeight
      if (!w || !hh) return
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
      renderer.setSize(w, hh, false)
      cam.aspect = w / hh
      cam.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap.value)
    resize()
    renderer.setAnimationLoop(frame)
    loaded.value = true
    emit('ready')
    if (import.meta.env.DEV) window.__splat = { P, solid, usma, scritta, oggetti, ctrl: props.ctrl, cam, renderer, box, fly, move, spawn, get armLen() { return armLen }, get simT() { return simT } }
    dispose = () => {
      renderer.setAnimationLoop(null)
      ro.disconnect()
      clearInterval(objTimer)
      for (const o of oggetti.values()) { rilasciaDef(o); scene.remove(o.mesh); o.geoForma.dispose() }
      oggetti.clear()
      matLab.dispose()
      Object.values(cache).forEach(m => m.dispose())
      skin.dispose()
      renderer.dispose()
    }
  } catch (e) {
    console.error('Giardino splat non caricato', e)
    failed.value = true
    emit('failed')
  }
})
onBeforeUnmount(() => dispose())
</script>

<template>
  <div ref="wrap" class="g3d">
    <div v-if="!loaded" class="loading" role="status">
      <p class="t">{{ failed ? 'Non riesco a caricare il giardino.' : 'Carico il giardino…' }}</p>
    </div>
    <div ref="hudLabel" class="u-label">usmaradio</div>
    <div ref="hudObj" class="o-label" />
  </div>
</template>

<style scoped>
.g3d{position:absolute;inset:0;background:#cfe0ee}
.g3d :deep(canvas){position:absolute;inset:0;width:100%;height:100%;display:block}
.loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--bg,#fff);color:var(--ink,#111)}
.u-label,.o-label{position:absolute;left:0;top:0;display:none;pointer-events:none;color:#fff;font-family:'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;white-space:nowrap;text-shadow:0 1px 8px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.8)}
.u-label{font-weight:700;font-size:clamp(22px,4.6vh,52px);letter-spacing:-.01em}
.o-label{font-weight:500;font-size:clamp(12px,1.9vh,20px)}
.t{margin:0;font:700 clamp(22px,4vh,44px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.02em}
</style>
