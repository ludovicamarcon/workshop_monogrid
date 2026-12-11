<script setup>
// Telefono: i 4 insetti in 3D, in una sola scena WebGL (una sola, per non pesare sul telefono).
// Si tocca un insetto per sceglierlo; ognuno gira piano e prende la sfumatura scelta.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as T from 'three'
import { buildInsect, poseInsect } from './insects3d/index.js'
import { createSkin } from './insects3d/skin.js'
import { INSETTI } from './insects3d/catalogo.js'

const props = defineProps({ modelValue: { type: String, default: 'ape' }, g: { type: Number, default: 0 } })
const emit = defineEmits(['update:modelValue'])
const wrap = ref(null), canvas = ref(null), slots = ref([])
const noGl = ref(false)
let dispose = () => {}

onMounted(() => {
  let renderer
  try { renderer = new T.WebGLRenderer({ canvas: canvas.value, antialias: true, alpha: true }) } catch { renderer = null }
  if (!renderer) { noGl.value = true; return }
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.setScissorTest(true)
  const skin = createSkin(renderer)
  skin.setGradient(props.g)
  const FOV = 30
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 3, 2); scene.add(sun)
  const cam = new T.PerspectiveCamera(FOV, 1, 0.1, 100)
  const items = INSETTI.map(x => { const m = buildInsect(x.id, skin); m.root.visible = false; scene.add(m.root); return m })
  let raf = 0, last = performance.now(), phase = 0, angle = 0.6

  function frame(tm) {
    raf = requestAnimationFrame(frame)
    if (document.hidden) { last = tm; return }
    const dt = Math.min(0.064, (tm - last) / 1000); last = tm
    angle += 0.5 * dt; phase += dt * 1.5
    skin.update(dt)
    const box = wrap.value.getBoundingClientRect(), W = canvas.value.clientWidth, H = canvas.value.clientHeight
    const pr = Math.min(2, devicePixelRatio || 1)
    if (canvas.value.width !== Math.round(W * pr) || canvas.value.height !== Math.round(H * pr)) { renderer.setPixelRatio(pr); renderer.setSize(W, H, false) }
    renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true)
    items.forEach((m, i) => {
      const el = slots.value[i]
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) return
      cam.aspect = r.width / r.height
      const fovT = Math.tan(T.MathUtils.degToRad(FOV / 2)), k = Math.min(1, cam.aspect)
      const dist = Math.max(m.radius, m.height / 2 + m.radius * 0.25) * (m.fit || 1) / (fovT * k) + m.radius * 0.12
      const elev = T.MathUtils.degToRad(m.elevDeg || 14)
      cam.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist); cam.lookAt(0, 0, 0)
      cam.near = dist / 20; cam.far = dist * 5; cam.updateProjectionMatrix()
      poseInsect(m, { angle: angle + i, phase, battito: 0.5, floatAmp: 0.06 })
      items.forEach(o => { o.root.visible = o === m })
      const x = r.left - box.left, y = H - (r.bottom - box.top)
      renderer.setViewport(x, y, r.width, r.height); renderer.setScissor(x, y, r.width, r.height)
      renderer.render(scene, cam)
    })
  }
  raf = requestAnimationFrame(frame)
  watch(() => props.g, v => skin.setGradient(v))
  dispose = () => { cancelAnimationFrame(raf); items.forEach(m => m.dispose()); skin.dispose(); renderer.dispose() }
})
onBeforeUnmount(() => dispose())
</script>

<template>
  <div ref="wrap" class="pick">
    <canvas ref="canvas" />
    <button v-for="(x, i) in INSETTI" :key="x.id" :ref="el => { if (el) slots[i] = el }" class="slot" type="button"
            :aria-pressed="modelValue === x.id" :aria-label="x.nome" @click="emit('update:modelValue', x.id)">
      <span>{{ x.nome }}</span>
    </button>
    <p v-if="noGl" class="nogl">Anteprima 3D non disponibile.</p>
  </div>
</template>

<style scoped>
.pick{position:relative;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;height:100%}
canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}
.slot{position:relative;background:#0b0b0b;border:2px solid transparent;border-radius:14px;cursor:pointer;color:#fff;padding:0;display:flex;align-items:flex-end;justify-content:center}
.slot[aria-pressed=true]{border-color:var(--ink);outline:2px solid var(--bg);outline-offset:-4px}
.slot span{position:relative;z-index:2;font-size:12px;font-weight:500;padding-bottom:4px}
.nogl{position:absolute;inset:0;margin:0;display:grid;place-items:center;color:var(--mute)}
</style>
