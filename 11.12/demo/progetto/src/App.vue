<script setup>
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import { createDemo } from './demo/demo.js'
import { GRADIENTS } from './demo/gradients.js'
import freccia from './assets/freccia.svg'

const FW = 2360, FH = 1640
const pos = (x, y, w, h) => ({
  left: (x / FW * 100) + '%', top: (y / FH * 100) + '%',
  ...(w ? { width: (w / FW * 100) + '%' } : {}), ...(h ? { height: (h / FH * 100) + '%' } : {})
})

const INSETTI = [
  { id: 'farfalla', nome: 'Farfalla', cx: 1449 },
  { id: 'coccinella', nome: 'Coccinella', cx: 1653 },
  { id: 'ape', nome: 'Ape', cx: 1858 },
  { id: 'libellula', nome: 'Libellula', cx: 2087 }
]
const COLX = [200, 373, 546, 717, 893]
const swatches = GRADIENTS.map((_, i) => ({ i, ...pos(COLX[i % 5], i < 5 ? 797 : 926, 90, 90) }))

const canvas = ref(null)
const thumbEls = {}
const stageEls = []
const gradiente = ref(0)
const scelti = ref(['ape'])
const confermato = ref(false)
let demo = null

onMounted(() => {
  demo = createDemo(canvas.value, { thumbs: thumbEls, stage: stageEls })
  demo.setGradient(gradiente.value); demo.setSelection(scelti.value)
})
onBeforeUnmount(() => demo && demo.dispose())
watch(gradiente, (v) => { demo && demo.setGradient(v); confermato.value = false })
watch(scelti, (v) => { demo && demo.setSelection([...v]); confermato.value = false }, { deep: true })

function toggle(id) {
  const k = scelti.value.indexOf(id)
  if (k >= 0) scelti.value.splice(k, 1)
  else { scelti.value.push(id); if (scelti.value.length > 2) scelti.value.shift() } // massimo 2
}
// clic = scegli; trascinamento = ruota (non scegliere)
let down = null
const onDown = (e) => { down = { x: e.clientX, y: e.clientY } }
const onUp = (e, id) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) toggle(id); down = null }

function casuale() {
  gradiente.value = Math.floor(Math.random() * GRADIENTS.length)
  const ids = INSETTI.map((x) => x.id).sort(() => Math.random() - 0.5)
  scelti.value = ids.slice(0, 1 + Math.floor(Math.random() * 2))
}
function ripristina() {
  gradiente.value = 0; scelti.value = ['ape']; confermato.value = false; demo && demo.resetViews()
}
const riepilogo = computed(() => scelti.value.map((id) => INSETTI.find((x) => x.id === id).nome).join(' + '))

</script>

<template>
  <canvas ref="canvas" class="gl"></canvas>
  <div class="viewport">
    <div class="frame">
      <div class="t small" :style="pos(1043, 115, 274)">UNIRSMDESIGN</div>
      <div class="t big" :style="pos(824, 338, 712)">Personalizza la tua guida</div>

      <div class="t label" :style="pos(200, 701)">SCEGLI IL GRADIENTE COLORE</div>
      <button v-for="s in swatches" :key="s.i" class="sw" :class="{ on: gradiente === s.i }"
        :style="{ left: s.left, top: s.top, width: s.width, height: s.height }"
        :aria-label="'Gradiente ' + (s.i + 1)" @click="gradiente = s.i">
        <i :style="{ backgroundImage: 'url(' + GRADIENTS[s.i].url + ')', transform: 'rotate(' + GRADIENTS[s.i].rot + 'deg)' }"></i>
      </button>

      <div class="t label" :style="pos(1383, 701)">IBRIDA GUIDE (MAX 2)</div>
      <div v-for="x in INSETTI" :key="x.id" class="slot" :class="{ on: scelti.includes(x.id) }"
        :ref="(el) => { if (el) thumbEls[x.id] = el }" :title="x.nome"
        :style="pos(x.cx - 85, 764, 170, 170)"
        @pointerdown="onDown" @pointerup="onUp($event, x.id)"></div>

      <div v-if="confermato" class="t note" :style="pos(1383, 1368, 777)">Guida confermata: {{ riepilogo }} · gradiente {{ gradiente + 1 }}</div>

      <button class="btn fill" :style="pos(1027, 1421, 308, 70)" @click="confermato = true">
        <span class="bt" style="left:10.1%">CONFERMA</span>
        <img class="arrow" :src="freccia" alt="" />
      </button>
      <button class="btn line" :style="pos(1707, 1416, 196, 75)" @click="casuale"><span class="bt light" style="left:14.3%">Casuale</span></button>
      <button class="btn line" :style="pos(1944, 1416, 216, 75)" @click="ripristina"><span class="bt light" style="left:13.4%">Ripristina</span></button>
    </div>

    <!-- secondo schermo 9:16: l'insetto finale -->
    <div class="screen">
      <div class="stage" :ref="(el) => { if (el) stageEls[0] = el }"></div>
      <div class="stage hidden" :ref="(el) => { if (el) stageEls[1] = el }"></div>
    </div>
  </div>
</template>

<style>
html, body, #app { margin: 0; height: 100%; background: #000; overflow: hidden; }
.gl { position: fixed; inset: 0; width: 100vw; height: 100vh; background: #000; display: block; }
.viewport { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; gap: calc(100 * var(--u)); color: #fff;
  --u: min(calc(100vw / 3480), calc(100vh / 1640));
  font-family: 'Helvetica Neue', HelveticaNeue, Helvetica, 'Nimbus Sans', Arial, sans-serif; font-weight: 400; }
/* 1cqw = 1% della larghezza del frame (2360 px in Figma): px Figma / 23.6 */
.frame { position: relative; flex: none; width: calc(2360 * var(--u)); height: calc(1640 * var(--u)); container-type: size; }
.screen { position: relative; flex: none; height: calc(1640 * var(--u)); aspect-ratio: 9 / 16; border: 1px solid #2a2a2a; border-radius: calc(24 * var(--u)); box-sizing: border-box; }
.t { position: absolute; white-space: nowrap; line-height: normal; }
.small { font-size: 1.525cqw; font-weight: 400; }
.big { font-size: 2.712cqw; font-weight: 400; transform: translateX(-50%); left: 50% !important; }
.label { font-size: 1.695cqw; font-weight: 500; }
.note { font-size: 1.2cqw; font-weight: 300; color: #bbb; text-align: center; }
.sw { position: absolute; border: 0; padding: 0; border-radius: .424cqw; cursor: pointer; overflow: hidden; background: #222;
  outline: 0 solid #fff; outline-offset: .2cqw; transition: outline-width .15s; }
.sw.on { outline-width: .13cqw; overflow: visible; }
.sw i { position: absolute; inset: 0; border-radius: .424cqw; background-size: 100% 100%; display: block; }
.slot { position: absolute; border-radius: 6%; cursor: grab; touch-action: none; outline: 0 solid #fff; outline-offset: -.1cqw; box-sizing: border-box; }
.slot.on { outline-width: .1cqw; background: rgba(255,255,255,.06); }
.stage { position: absolute; inset: 4%; touch-action: none; cursor: grab; }
.stage.hidden { display: none; }
.btn { position: absolute; border-radius: 999px; font: inherit; font-size: 1.695cqw; cursor: pointer; padding: 0;
  border: .085cqw solid #fff; box-sizing: border-box; }
.btn.fill { background: #fff; color: #000; font-size: 1.525cqw; border: 0; }
.btn.line { background: transparent; color: #fff; }
.bt { position: absolute; top: 50%; transform: translateY(-50%); white-space: nowrap; line-height: normal; font-weight: 400; }
.bt.light { font-weight: 300; }
.arrow { position: absolute; left: 86.2%; top: 31.2%; width: 8.02%; height: auto; transform: rotate(45deg); }
.tp-dfwv { z-index: 10; }
</style>
