<script setup>
// Giardino da gaussian splat in scala insetto: il joystick del dispositivo guida l'insetto, che in FORCE spinge casse e palle.
// Il punto «usmaradio» e' un faro (colonna di luce) sulla casa del laboratorio: posizione e raggio in public/splat/scene.json (chiave `usmaradio`)
// o dal pannello Tweakpane del totem (tasto t). Vicino al faro «Interagisci» diventa «Entra nel laboratorio».
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as T from 'three/webgpu'
import { GpuArrays, SplatCollection, SplatRenderer, createRenderer, loadSplats } from '@sparkjsdev/radix'
import { buildInsect, poseInsect, insettiPronti } from './insects3d/index.js'
import { BATTITO } from './insects3d/catalogo.js'
import { createSkin } from './splat/skinNode.js'
import { Ground } from './garden.js'
import { createGrade } from './splat/grade.js'
import { createPhysics } from './splat/physics.js'
import { createBeacon } from './splat/beacon.js'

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
const emit = defineEmits(['near', 'ready', 'status', 'failed', 'usma-default'])

const BASE = '/splat/'
const SCALE = 10 // a 65 cm insect model in a garden ten times bigger reads as a 6 cm insect
const CELL = 0.2 * SCALE
const FLY = 0.45
const MAX_ALT = 12
const R = 0.25
const STEP = R * 1.7
const CAM_R = 0.35
const wrap = ref(null)
const hudLabel = ref(null)
const hudArrow = ref(null)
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

// FORCE has no mesh collider: the ground and the low walls become a skin of held particles
const buildShell = (quads, fly, box) => {
  const pts = []
  for (let z = box.z0; z < box.z1; z += STEP) for (let x = box.x0; x < box.x1; x += STEP) {
    const y = fly.smooth(x, z)
    if (!Number.isNaN(y)) pts.push(x, y - R, z, 0)
  }
  const u = new T.Vector3(), v = new T.Vector3(), p = new T.Vector3()
  for (const q of quads) {
    if (q.floor || q.c.y > 2 * SCALE) continue
    u.subVectors(q.v[1], q.v[0]); v.subVectors(q.v[3], q.v[0])
    const nu = Math.ceil(u.length() / STEP), nv = Math.ceil(v.length() / STEP)
    for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
      p.copy(q.v[0]).addScaledVector(u, a / nu).addScaledVector(v, b / nv)
      pts.push(p.x, p.y, p.z, 0)
    }
  }
  return new Float32Array(pts)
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

    const shell = buildShell(quads, fly, box)
    const floorMin = Math.min(...quads.filter(q => q.floor).map(q => q.c.y))
    const walls = [
      { normal: [1, 0, 0], constant: -box.x0 }, { normal: [-1, 0, 0], constant: box.x1 },
      { normal: [0, 0, 1], constant: -box.z0 }, { normal: [0, 0, -1], constant: box.z1 },
      { normal: [0, 1, 0], constant: -(floorMin - 1) },
    ]
    const usma = { x: 0, y: 0, z: 0, r: 3.5 }
    {
      const d = meta.usmaradio || {}
      const [x, y, z] = Array.isArray(d.pos) ? d.pos : [spawn.x, 0, spawn.z + 12]
      Object.assign(usma, { x, y, z, r: Number(d.raggio) || 3.5 })
      emit('usma-default', { ...usma })
    }
    const beacon = createBeacon(T, scene)
    const placeBeacon = () => {
      const u = props.usma || usma
      const gy = fly.smooth(u.x, u.z)
      beacon.place(u.x, Number.isNaN(gy) ? u.y : gy, u.z)
    }
    placeBeacon()
    watch(() => props.usma && [props.usma.x, props.usma.y, props.usma.z], placeBeacon)
    const physics = await createPhysics({ renderer, scene, shell, walls, radius: R, start: P.toArray() })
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
    const pile = (x, z) => {
      const y = fly.smooth(x, z) || 0
      for (let k = 0; k < 6; k++) physics.throwCrate([x + (k % 3 - 1) * 0.5, y + 0.3 + Math.floor(k / 3) * 0.5, z], [0, 0, 0])
      for (let k = 0; k < 8; k++) physics.throwBall([x + (Math.random() - 0.5) * 2, y + 1.5 + k * 0.3, z + 1 + Math.random()], [0, 0, 0])
    }
    const restart = () => {
      P.set(spawn.x, (fly.smooth(spawn.x, spawn.z) || 0) + FLY, spawn.z)
      vel.set(0, 0)
      alt = Math.min(MAX_ALT, Math.max(0, props.params.startH ?? 0)) // parte in alto: si vede bene il giardino
      P.y += alt
      pile(P.x, P.z + 2.5)
    }
    restart()
    watch(() => props.resetKey, restart)

    let sentKey = '', nearNow = false
    const frame = tm => {
      const dt = Math.min(0.05, Math.max(0, tm - last) / 1000); last = tm
      if (!props.active) return
      simT += dt
      beacon.update(simT)
      const c = props.ctrl, fresh = performance.now() - c.t < 600
      const ix = fresh ? c.x : 0, iy = fresh ? c.y : 0, iz = fresh ? c.z || 0 : 0
      const mag = Math.min(1, Math.hypot(ix, iy))
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw)
      let dx = fx * iy - fz * ix, dz = fz * iy + fx * ix
      const dl = Math.hypot(dx, dz)
      if (dl > 1e-4) { dx /= dl; dz /= dl }
      const k = 1 - Math.exp(-dt * 6)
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
      physics.moveInsect(P.toArray())
      physics.update(dt)

      const sp = Math.min(1, vel.length() / Math.max(0.5, props.params.speed))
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
        if (nowNear !== nearNow) { nearNow = nowNear; emit('near', nowNear ? { id: 'laboratorio', nome: 'usmaradio', tipo: 'laboratorio' } : null) }
        beacon.hud(cam, wrap.value, hudLabel.value, hudArrow.value, km, nowNear)
      }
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
    if (import.meta.env.DEV) window.__splat = { P, solid, usma, beacon, ctrl: props.ctrl, physics, cam, renderer, box, shellCount: shell.length / 4, get armLen() { return armLen }, get simT() { return simT } }
    dispose = () => {
      renderer.setAnimationLoop(null)
      ro.disconnect()
      beacon.dispose()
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
    <div ref="hudLabel" class="u-label"><b>usmaradio</b><span /></div>
    <div ref="hudArrow" class="u-arrow"><i /><span /></div>
  </div>
</template>

<style scoped>
.g3d{position:absolute;inset:0;background:#cfe0ee}
.g3d :deep(canvas){position:absolute;inset:0;width:100%;height:100%;display:block}
.loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--bg,#fff);color:var(--ink,#111)}
.u-label,.u-arrow{position:absolute;left:0;top:0;display:none;pointer-events:none;color:#fff;font:700 clamp(14px,2.4vh,26px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap}
.u-label{flex-direction:column;align-items:center;gap:2px;transform:translate(-50%,-100%)}
.u-label b{padding:.15em .7em;border-radius:999px;background:#000;color:#fff;border:1px solid rgba(255,255,255,.6);letter-spacing:.04em}
.u-label span,.u-arrow span{font-weight:500;font-size:.8em;font-variant-numeric:tabular-nums}
.u-arrow{align-items:center;gap:8px}
.u-arrow i{display:block;width:clamp(26px,4.4vh,44px);height:clamp(26px,4.4vh,44px);background:#fff;clip-path:polygon(0 12%,100% 50%,0 88%,22% 50%);filter:drop-shadow(0 1px 4px rgba(0,0,0,.7))}
.t{margin:0;font:700 clamp(22px,4vh,44px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.02em}
</style>
