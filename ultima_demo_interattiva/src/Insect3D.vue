<script setup>
// Scena 3D di un insetto cromato (totem). Si aggiorna quando cambiano le proprietà.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as T from 'three'
import { buildInsect, poseInsect } from './insects3d/index.js'
import { createSkin } from './insects3d/skin.js'

const props = defineProps({
  id: { type: String, default: 'ape' },
  g: { type: Number, default: 0 },
  b: { type: Number, default: 60 },
  o: { type: Number, default: 80 },
  r: { type: Number, default: 60 },
  size: { type: Number, default: 1 },
  speed: { type: Number, default: 1 },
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
  const skin = createSkin(renderer)
  skin.setGradient(props.g); skin.setLook(props)

  const scene = new T.Scene()
  scene.environment = null
  const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 3, 2); scene.add(sun)
  const FOV = 30
  const cam = new T.PerspectiveCamera(FOV, 1, 0.1, 100)
  const holder = new T.Group()
  scene.add(holder)

  const cache = {}      // i modelli già costruiti
  let model = null, pop = performance.now()
  let phase = 0, angle = 0.6, last = performance.now(), raf = 0

  // la camera lascia l'insetto intero a ogni angolo (come nello strumento originale)
  function fit() {
    const m = model
    if (!m) return
    const fovT = Math.tan(T.MathUtils.degToRad(FOV / 2)), k = Math.min(1, cam.aspect || 1)
    const elev = T.MathUtils.degToRad(m.elevDeg || 14)
    const dist = Math.max(m.radius, m.height / 2 + m.radius * 0.25) * (m.fit || 1) / (fovT * k) + m.radius * 0.12
    cam.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist)
    cam.lookAt(0, 0, 0)
    cam.near = dist / 20; cam.far = dist * 5; cam.updateProjectionMatrix()
  }
  function show() {
    if (model) holder.remove(model.root)
    model = cache[props.id] || (cache[props.id] = buildInsect(props.id, skin))
    holder.add(model.root)
    pop = performance.now()
    fit()
  }
  show()

  function frame(tm) {
    raf = requestAnimationFrame(frame)
    if (document.hidden) { last = tm; return }
    const dt = Math.min(0.064, (tm - last) / 1000); last = tm
    const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches
    if (!reduce) { angle += 0.21 * props.speed * dt; phase += dt * model.flapHz * (0.35 + 1.1 * props.b / 100) * (props.b > 0 ? 1 : 0) }
    skin.update(dt)
    poseInsect(model, { angle, phase, battito: props.b / 100, floatAmp: 0.09 })
    const k = Math.min(1, (tm - pop) / 350), e = 0.88 + 0.12 * (1 - Math.pow(1 - k, 3))
    holder.scale.setScalar(e * props.size)
    renderer.render(scene, cam)
  }

  function resize() {
    const el = wrap.value, w = el.clientWidth, h = el.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
    renderer.setSize(w, h, false)
    cam.aspect = w / h
    fit()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(wrap.value)
  resize()

  watch(() => props.id, show)
  watch(() => props.g, v => skin.setGradient(v))
  watch(() => [props.o, props.r], () => skin.setLook(props))

  raf = requestAnimationFrame(frame)
  dispose = () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    Object.values(cache).forEach(m => m.dispose())
    skin.dispose()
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
