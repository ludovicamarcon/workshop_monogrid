<script setup>
// TODO(USMA): in questo giardino non c'e' ancora la porta del laboratorio USMA Radio ne' la guida:
// quindi niente 'near' / 'status' e niente «Entra nel laboratorio». Per quel flusso c'e' il giardino 3D (?giardino=3d).
// Giardino da gaussian splat in scala insetto: il joystick del telefono guida l'insetto, che in FORCE spinge casse e palle.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as T from 'three/webgpu'
import { GpuArrays, SplatCollection, SplatRenderer, createRenderer, loadSplats } from '@sparkjsdev/radix'
import { buildInsect, poseInsect } from './insects3d/index.js'
import { createSkin } from './splat/skinNode.js'
import { Ground } from './garden.js'
import { createGrade } from './splat/grade.js'
import { createPhysics } from './splat/physics.js'

const props = defineProps({
  // insetto scelto dal telefono: modello, sfumatura 0-9, battito ali, opacita' ali, riflessi
  id: { type: String, default: 'ape' },
  g: { type: Number, default: 0 },
  b: { type: Number, default: 60 },
  o: { type: Number, default: 80 },
  r: { type: Number, default: 60 },
  name: { type: String, default: '' },
  params: { type: Object, default: () => ({ speed: 3, camDist: 3.4, scale: 2.5 }) },
  resetKey: { type: Number, default: 0 },
  ctrl: { type: Object, default: () => ({ x: 0, y: 0, z: 0, t: 0 }) },
  active: { type: Boolean, default: true },
})
const emit = defineEmits(['near', 'ready', 'status', 'failed'])

const BASE = '/splat/'
const SCALE = 10 // a 65 cm insect model in a garden ten times bigger reads as a 6 cm insect
const CELL = 0.2 * SCALE
const FLY = 0.45
const MAX_ALT = 12
const R = 0.25
const STEP = R * 1.7
const CAM_R = 0.35
const wrap = ref(null)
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
    const physics = await createPhysics({ renderer, scene, shell, walls, radius: R, start: P.toArray() })
    const grade = createGrade({ renderer, scene, camera: cam, whiteBalance: meta.whiteBalance })

    // insetto: stessi modelli e stessa pelle cromata del resto dell'installazione (pelle in versione WebGPU)
    const holder = new T.Group()
    scene.add(holder)
    const skin = createSkin({ gain: 2 })
    skin.setGradient(props.g); skin.setLook(props)
    const cache = {}
    let model = null, flapPhase = 0
    const build = () => {
      if (model) holder.remove(model.root)
      model = cache[props.id] || (cache[props.id] = buildInsect(props.id, skin))
      model.root.scale.setScalar(1)
      const sz = new T.Box3().setFromObject(model.root).getSize(new T.Vector3())
      model.base = 0.65 / Math.max(sz.x, sz.z, 0.01)
      model.root.scale.setScalar(model.base)
      holder.add(model.root)
    }
    build()
    watch(() => props.id, build)
    watch(() => props.g, v => skin.setGradient(v))
    watch(() => [props.o, props.r], () => skin.setLook(props))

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
      alt = 0
      pile(P.x, P.z + 2.5)
    }
    restart()
    watch(() => props.resetKey, restart)

    const frame = tm => {
      const dt = Math.min(0.05, Math.max(0, tm - last) / 1000); last = tm
      if (!props.active) return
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
      poseInsect(model, { angle: -Math.PI / 2, phase: flapPhase, battito: Math.min(1, props.b / 100 * (0.6 + 0.4 * Math.min(1, sp * 2))), floatAmp: 0 })

      const want = props.params.camDist * 0.75
      pivot.set(P.x, P.y + 0.25, P.z)
      armDir.set(-Math.sin(camYaw) * 0.9, 0.42, -Math.cos(camYaw) * 0.9).normalize()
      const free = sweep(pivot, armDir, want)
      armLen = free < armLen ? free : armLen + (free - armLen) * (1 - Math.exp(-dt * 1.5))
      cam.position.copy(pivot).addScaledVector(armDir, armLen)
      const cg = fly.smooth(cam.position.x, cam.position.z)
      if (!Number.isNaN(cg)) cam.position.y = Math.max(cam.position.y, cg + 0.2)
      cam.lookAt(P.x, P.y + 0.15, P.z)
      grade.render()
    }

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
    if (import.meta.env.DEV) window.__splat = { P, solid, ctrl: props.ctrl, physics, cam, renderer, box, shellCount: shell.length / 4, get armLen() { return armLen } }
    dispose = () => {
      renderer.setAnimationLoop(null)
      ro.disconnect()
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
  </div>
</template>

<style scoped>
.g3d{position:absolute;inset:0;background:#cfe0ee}
.g3d :deep(canvas){position:absolute;inset:0;width:100%;height:100%;display:block}
.loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--bg,#fff);color:var(--ink,#111)}
.t{margin:0;font:600 clamp(22px,4vh,44px)/1.1 Inter,sans-serif;letter-spacing:-.02em}
</style>
