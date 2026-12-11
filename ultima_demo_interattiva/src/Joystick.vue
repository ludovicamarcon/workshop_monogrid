<script setup>
// Joystick virtuale: si trascina il dito dentro il cerchio. Dice la direzione con x,y tra -1 e 1 (y > 0 = avanti).
import { ref } from 'vue'

const emit = defineEmits(['move'])
const pad = ref(null)
const knob = ref({ x: 0, y: 0 })
const active = ref(false)
let id = null
const DEAD = 0.1 // zona morta al centro

function read(e) {
  const r = pad.value.getBoundingClientRect()
  const R = r.width / 2
  let x = (e.clientX - (r.left + R)) / R
  let y = (e.clientY - (r.top + R)) / R
  const len = Math.hypot(x, y)
  if (len > 1) { x /= len; y /= len }
  knob.value = { x, y }
  const m = Math.hypot(x, y)
  if (m < DEAD) { emit('move', { x: 0, y: 0 }); return }
  const s = (m - DEAD) / (1 - DEAD) / m // riparte da zero appena fuori dalla zona morta
  emit('move', { x: x * s, y: -y * s })
}
function down(e) {
  if (id !== null) return
  id = e.pointerId
  pad.value.setPointerCapture(id)
  active.value = true
  read(e)
}
function moveEv(e) { if (e.pointerId === id) read(e) }
function up(e) {
  if (e.pointerId !== id) return
  id = null
  active.value = false
  knob.value = { x: 0, y: 0 }
  emit('move', { x: 0, y: 0 })
}
</script>

<template>
  <div ref="pad" class="pad" :class="{ on: active }" role="application" aria-label="Joystick: trascina per muoverti"
       @pointerdown.prevent="down" @pointermove.prevent="moveEv" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent>
    <span class="ring" />
    <span class="knob" :style="{ transform: `translate(${knob.x * 85}%, ${knob.y * 85}%)` }" />
  </div>
</template>

<style scoped>
.pad{position:relative;width:min(62svh,34vw);aspect-ratio:1;margin:0 auto;border-radius:50%;border:2px solid var(--ink);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab}
.pad.on{background:color-mix(in srgb,var(--ink) 6%,transparent)}
.ring{position:absolute;inset:22%;border-radius:50%;border:1px dashed var(--line)}
.knob{position:absolute;left:32%;top:32%;width:36%;height:36%;border-radius:50%;background:var(--ink);transition:transform .06s linear}
.pad:not(.on) .knob{transition:transform .18s ease-out}
</style>
