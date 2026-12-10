<script setup>
// Scena 3D di un insetto. Si aggiorna quando cambiano le proprietà.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as T from 'three'
import { MK, disposeObject } from './insects.js'

const props = defineProps({
  cur: { type: Number, default: 0 },
  h: { type: Number, default: 0 },
  w: { type: Number, default: 1 },
  a: { type: Number, default: 0 },
  size: { type: Number, default: 1 },
  speed: { type: Number, default: 1 },
  tilt: { type: Number, default: 0.2 },
})

const wrap = ref(null)
const canvas = ref(null)
const noGl = ref(false)
let dispose = () => {}

onMounted(() => {
  let renderer
  try { renderer = new T.WebGLRenderer({ canvas: canvas.value, antialias: true, alpha: true }) } catch { renderer = null }
  if (!renderer) { noGl.value = true; return }
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.8
  renderer.shadowMap.enabled = true

  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(30, 1, 0.1, 100)

  // ambiente: sfumatura + luci morbide, per riflessi sui gusci
  {
    const s = new T.Scene(), c = document.createElement('canvas')
    c.width = 4; c.height = 256
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#dfe3e8'); gr.addColorStop(0.52, '#b9bdc2'); gr.addColorStop(1, '#6f7378')
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256)
    const tx = new T.CanvasTexture(c)
    tx.colorSpace = T.SRGBColorSpace
    s.add(new T.Mesh(new T.SphereGeometry(40, 32, 16), new T.MeshBasicMaterial({ map: tx, side: T.BackSide })))
    ;[[-12, 14, 10, 9, 3], [14, 9, -8, 6, 1.8], [0, 16, -12, 10, 2]].forEach(([x, y, z, w, k]) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, w * 0.6), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide }))
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
    })
    const pm = new T.PMREMGenerator(renderer)
    scene.environment = pm.fromScene(s, 0.03).texture
    scene.environmentIntensity = 0.55
    pm.dispose()
  }
  // in three recente le luci sono "fisiche": valori moltiplicati per PI rispetto a r128
  const key = new T.DirectionalLight(0xffffff, 1.1 * Math.PI)
  key.position.set(-4, 9, 5); key.castShadow = true
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 7; key.shadow.bias = -0.0005
  scene.add(key, key.target)
  scene.add(new T.HemisphereLight(0xffffff, 0xbbbbbb, 0.25 * Math.PI))
  const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.13 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)

  const holder = new T.Group()
  scene.add(holder)
  let curModel = null, R = 3, pitch = props.tilt, yaw = 0.6, pop = performance.now()
  let lastCur = -1, last = performance.now(), raf = 0, rebuildReq = 0
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches

  function build() {
    if (curModel) { holder.remove(curModel.root); disposeObject(curModel.root) }
    const p = { h: props.h, w: props.w, a: props.a }
    const g = MK[props.cur](p), root = new T.Group()
    root.add(g)
    const bb = new T.Box3().setFromObject(g), c = bb.getCenter(new T.Vector3()), sz = bb.getSize(new T.Vector3())
    g.position.sub(c)
    holder.add(root)
    curModel = { root, g }
    R = Math.max(sz.x * 0.5, sz.z * 0.5, sz.y) * 1.02
    const d = R / Math.sin(T.MathUtils.degToRad(cam.fov / 2)) * (cam.aspect < 1.2 ? 1.32 : 1.02)
    cam.position.set(0, d * 0.5, d * 0.86); cam.lookAt(0, -R * 0.05, 0)
    cam.near = d / 20; cam.far = d * 5; cam.updateProjectionMatrix()
    floor.position.y = -R * 0.42 - sz.y * 0.1
    key.position.set(-R * 0.5, R * 3.4, R * 0.9); key.target.position.set(0, 0, 0)
    const sc = key.shadow.camera
    sc.left = sc.bottom = -R * 1.6; sc.right = sc.top = R * 1.6; sc.near = 0.1; sc.far = R * 8; sc.updateProjectionMatrix()
    if (props.cur !== lastCur) { pop = performance.now(); lastCur = props.cur }
  }

  function frame(tm) {
    raf = requestAnimationFrame(frame)
    if (document.hidden) { last = tm; return }
    const dt = Math.min(64, tm - last); last = tm
    if (!reduce) yaw += 0.0035 * props.speed * dt / 16.7
    if (!curModel) { renderer.render(scene, cam); return }
    curModel.root.rotation.set(pitch, yaw, 0)
    const k = Math.min(1, (tm - pop) / 350), e = 0.88 + 0.12 * (1 - Math.pow(1 - k, 3))
    holder.scale.setScalar(e * props.size)
    curModel.g.userData.wings.forEach(w => {
      w.pv.rotation.z = w.s * (w.base + (reduce ? 0 : 0.2 * Math.sin(tm * 0.0042 + w.ph)))
    })
    renderer.render(scene, cam)
  }

  function resize() {
    const el = wrap.value, w = el.clientWidth, h = el.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
    renderer.setSize(w, h, false)
    cam.aspect = w / h
    build()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(wrap.value)

  // più cambiamenti nello stesso istante = una sola ricostruzione
  watch(() => [props.cur, props.h, props.w, props.a], () => {
    if (rebuildReq) return
    rebuildReq = requestAnimationFrame(() => { rebuildReq = 0; build() })
  })
  watch(() => props.tilt, v => { pitch = v })

  raf = requestAnimationFrame(frame)
  dispose = () => {
    cancelAnimationFrame(raf); cancelAnimationFrame(rebuildReq)
    ro.disconnect()
    if (curModel) disposeObject(curModel.root)
    renderer.dispose()
  }
})
onBeforeUnmount(() => dispose())
</script>

<template>
  <div ref="wrap" class="i3d">
    <canvas ref="canvas" />
    <div v-if="noGl" class="nogl">Il tuo browser non supporta WebGL.</div>
  </div>
</template>

<style scoped>
.i3d{position:relative;width:100%;height:100%}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.nogl{position:absolute;inset:0;display:grid;place-items:center;color:var(--mute);text-align:center;padding:24px}
</style>
