<script setup>
// Dispositivo: i 4 insetti in 3D e l'anteprima grande dell'ibrido, tutto in una sola scena WebGL (una sola, per non pesare sul dispositivo).
// Si toccano gli insetti per sceglierli (al massimo due: il primo da' il corpo, il secondo le ali). Ognuno gira piano e prende la sfumatura scelta.
// La tela copre tutta la pagina (senza intercettare i tocchi) e disegna solo nei riquadri: i quattro bottoni e il riquadro `preview`, che arriva da fuori.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as T from 'three'
import { buildInsect, poseInsect, insettiPronti } from './insects3d/index.js'
import { createSkin } from './insects3d/skin.js'
import { INSETTI, BATTITO, MAX_IBRIDO } from './insects3d/catalogo.js'

const props = defineProps({
  modelValue: { type: Array, default: () => ['ape'] }, // uno o due id
  g: { type: Number, default: 0 },
  preview: { type: Object, default: null }, // riquadro (elemento HTML) in cui disegnare l'ibrido
})
const emit = defineEmits(['update:modelValue'])
const canvas = ref(null), slots = ref([])
const noGl = ref(false)
let dispose = () => {}

// tocco: se c'e' lo toglie (ne resta sempre almeno uno), altrimenti lo aggiunge; il terzo fa uscire il primo
function toggle(id) {
  const cur = [...props.modelValue], k = cur.indexOf(id)
  if (k >= 0) { if (cur.length > 1) cur.splice(k, 1) }
  else { cur.push(id); if (cur.length > MAX_IBRIDO) cur.shift() }
  emit('update:modelValue', cur)
}
const posOf = id => props.modelValue.indexOf(id) + 1 // 0 = non scelto

let gone = false
onMounted(async () => {
  try { await insettiPronti } catch (e) { console.error('Modelli degli insetti non caricati', e); return }
  if (gone) return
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
  const hybrids = {} // ibridi gia' costruiti, per chiave «a+b»
  const modelFor = () => {
    const ids = props.modelValue
    if (ids.length < 2) return items[Math.max(0, INSETTI.findIndex(x => x.id === ids[0]))]
    const key = ids.join('+')
    if (!hybrids[key]) { const m = buildInsect(ids, skin); m.root.visible = false; scene.add(m.root); hybrids[key] = m }
    return hybrids[key]
  }
  let raf = 0, last = performance.now(), phase = 0, angle = 0.6

  function draw(m, el, i) {
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4) return
    cam.aspect = r.width / r.height
    const fovT = Math.tan(T.MathUtils.degToRad(FOV / 2)), k = Math.min(1, cam.aspect)
    const dist = Math.max(m.radius, m.height / 2 + m.radius * 0.25) * (m.fit || 1) / (fovT * k) + m.radius * 0.12
    const elev = T.MathUtils.degToRad(m.elevDeg || 14)
    cam.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist); cam.lookAt(0, 0, 0)
    cam.near = dist / 20; cam.far = dist * 5; cam.updateProjectionMatrix()
    poseInsect(m, { angle: angle + i, phase, battito: BATTITO, floatAmp: 0.06 })
    scene.children.forEach(o => { if (o.isGroup) o.visible = o === m.root })
    const W = canvas.value.clientWidth, H = canvas.value.clientHeight
    const x = r.left, y = H - r.bottom
    renderer.setViewport(x, y, r.width, r.height); renderer.setScissor(x, y, r.width, r.height)
    renderer.render(scene, cam)
  }

  function frame(tm) {
    raf = requestAnimationFrame(frame)
    if (document.hidden) { last = tm; return }
    const dt = Math.min(0.064, (tm - last) / 1000); last = tm
    angle += 0.5 * dt; phase += dt * 1.5
    skin.update(dt)
    const W = canvas.value.clientWidth, H = canvas.value.clientHeight
    const pr = Math.min(2, devicePixelRatio || 1)
    if (canvas.value.width !== Math.round(W * pr) || canvas.value.height !== Math.round(H * pr)) { renderer.setPixelRatio(pr); renderer.setSize(W, H, false) }
    renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true)
    items.forEach((m, i) => { const el = slots.value[i]; if (el) draw(m, el, i) })
    if (props.preview) draw(modelFor(), props.preview, 1)
  }
  raf = requestAnimationFrame(frame)
  watch(() => props.g, v => skin.setGradient(v))
  dispose = () => {
    cancelAnimationFrame(raf)
    items.forEach(m => m.dispose()); Object.values(hybrids).forEach(m => m.dispose())
    skin.dispose(); renderer.dispose()
  }
})
onBeforeUnmount(() => { gone = true; dispose() })
</script>

<template>
  <div class="pick">
    <canvas ref="canvas" />
    <button v-for="(x, i) in INSETTI" :key="x.id" :ref="el => { if (el) slots[i] = el }" class="slot" type="button"
            :aria-pressed="posOf(x.id) > 0" :aria-label="x.nome" @click="toggle(x.id)">
      <b v-if="posOf(x.id) > 0" class="n">{{ posOf(x.id) }}</b>
      <span>{{ x.nome }}</span>
    </button>
    <p v-if="noGl" class="nogl">Anteprima 3D non disponibile.</p>
  </div>
</template>

<style scoped>
.pick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:calc(8*var(--u));height:100%}
canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}
.slot{position:relative;background:#000;border:1px solid #444;border-radius:calc(14*var(--u));cursor:pointer;color:#fff;padding:0;display:flex;align-items:flex-end;justify-content:center}
.slot[aria-pressed=true]{border:2px solid #fff;background:#111}
.slot span{position:relative;z-index:6;font-size:calc(12*var(--u));font-weight:500;padding-bottom:calc(4*var(--u))}
.n{position:absolute;z-index:6;top:calc(5*var(--u));left:calc(5*var(--u));width:calc(20*var(--u));height:calc(20*var(--u));border-radius:50%;background:#fff;color:#000;font-size:calc(12*var(--u));line-height:calc(20*var(--u));text-align:center}
.nogl{position:absolute;inset:0;margin:0;display:grid;place-items:center;color:var(--mute)}
</style>
