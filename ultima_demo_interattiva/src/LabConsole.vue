<script setup>
// Telefono (in orizzontale): sceglie la soundtrack e la modifica. Ogni modifica va subito al totem, che suona.
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { TR, LIVELLI, RIGHE, STEPS, TONO, defaultLab, safeLab } from './audio/tracks.js'

const props = defineProps({
  server: { type: Object, default: () => ({}) }, // `lab` come arriva dalla stanza
  audioOn: Boolean, // il totem ha l'audio sbloccato
  send: { type: Function, required: true },
})
const emit = defineEmits(['back'])

const L = reactive(safeLab(props.server)) // copia locale: gli slider restano fluidi mentre si trascina
const picking = ref(!props.server.scelta)
const T = computed(() => TR[L.traccia])
const playing = computed(() => props.server.playing === true)
const confirmed = computed(() => props.server.confermata === true && !picking.value)

// invio: al massimo uno ogni 40 ms, i campi vicini si uniscono
let pending = null, timer = 0
function patch(p) {
  pending = { ...(pending || {}), ...p }
  if (!timer) timer = setTimeout(flush, 40)
}
function flush() {
  clearTimeout(timer); timer = 0
  if (pending) { props.send({ type: 'lab:patch', lab: pending }); pending = null }
}
onBeforeUnmount(flush)

function pick(n) {
  Object.assign(L, defaultLab(n), { scelta: true })
  picking.value = false
  const { traccia, bpm, tono, filtro, livelli, griglia } = L
  patch({ traccia, bpm, tono, filtro, livelli: [...livelli], griglia: [...griglia], playing: true })
  flush()
}
const setBpm = v => { L.bpm = +v; patch({ bpm: L.bpm }) }
const setTono = v => { L.tono = +v; patch({ tono: L.tono }) }
const setFiltro = v => { L.filtro = +v; patch({ filtro: L.filtro }) }
const setLivello = (i, v) => { L.livelli[i] = +v; patch({ livelli: [...L.livelli] }) }
const toggle = i => { L.griglia[i] = L.griglia[i] ? 0 : 1; patch({ griglia: [...L.griglia] }) }
const togglePlay = () => { flush(); props.send({ type: 'lab:patch', lab: { playing: !playing.value } }) }
const confirm = () => { flush(); props.send({ type: 'lab:confirm' }) }
const editAgain = () => props.send({ type: 'lab:edit' })
const sign = v => (v > 0 ? '+' : '') + v
const pct = (v, min, max) => ((v - min) / (max - min) * 100) + '%'
</script>

<template>
  <!-- a. scelta della traccia -->
  <section v-if="picking" class="two" :style="{ '--c': T.c }">
    <div class="col">
      <h1>Scegli la tua soundtrack</h1>
      <p class="sub">Parte subito sul totem. Poi puoi cambiarla.</p>
      <p v-if="!audioOn" class="hint">Tocca il totem per attivare l'audio</p>
      <button class="link" type="button" @click="emit('back')">Torna al giardino</button>
    </div>
    <div class="tracks">
      <button v-for="(t, n) in TR" :key="t.name" class="trk" type="button" :style="{ '--c': t.c }" @click="pick(n)">
        <b>{{ t.name }}</b>
        <span>{{ t.genre }}</span>
        <i>{{ t.min }}–{{ t.max }} BPM</i>
      </button>
    </div>
  </section>

  <!-- c. conferma -->
  <section v-else-if="confirmed" class="center" :style="{ '--c': T.c }">
    <h1 class="okt">Traccia confermata</h1>
    <p class="sub">L'oggetto arriva nel prossimo passo</p>
    <div class="actions">
      <button class="btn" type="button" @click="editAgain">Modifica ancora</button>
      <button class="btn go" type="button" @click="emit('back')">Torna al giardino</button>
    </div>
  </section>

  <!-- b. modifica -->
  <section v-else class="edit" :style="{ '--c': T.c }">
    <div class="left">
      <div class="head">
        <h1>{{ T.name }}</h1>
        <span class="genre">{{ T.genre }}</span>
        <button class="link" type="button" @click="picking = true">Cambia</button>
      </div>
      <div class="sl">
        <label for="l-bpm">BPM</label>
        <input id="l-bpm" type="range" :min="T.min" :max="T.max" step="1" :value="L.bpm" :style="{ '--v': pct(L.bpm, T.min, T.max) }" @input="setBpm($event.target.value)" />
        <output>{{ L.bpm }}</output>
      </div>
      <div class="sl">
        <label for="l-tono">Tonalità</label>
        <input id="l-tono" type="range" :min="TONO[0]" :max="TONO[1]" step="1" :value="L.tono" :style="{ '--v': pct(L.tono, TONO[0], TONO[1]) }" @input="setTono($event.target.value)" />
        <output>{{ sign(L.tono) }}</output>
      </div>
      <div class="sl">
        <label for="l-filtro">Filtro</label>
        <input id="l-filtro" type="range" min="0" max="100" step="1" :value="L.filtro" :style="{ '--v': L.filtro + '%' }" @input="setFiltro($event.target.value)" />
        <output>{{ L.filtro }}%</output>
      </div>
      <div class="lv">
        <div v-for="(n, i) in LIVELLI" :key="n" class="mini">
          <label :for="'l-lv' + i">{{ n }}</label>
          <input :id="'l-lv' + i" type="range" min="0" max="100" step="1" :value="L.livelli[i]" :style="{ '--v': L.livelli[i] + '%' }" @input="setLivello(i, $event.target.value)" />
        </div>
      </div>
    </div>

    <div class="right">
      <div class="seq" role="group" aria-label="Ritmo, 16 step">
        <template v-for="(r, row) in RIGHE" :key="r">
          <span class="rl" :title="r">{{ r[0] }}</span>
          <button v-for="s in STEPS" :key="s" class="st" :class="{ on: L.griglia[row * STEPS + s - 1], q: (s - 1) % 4 === 0 }" type="button"
                  :aria-label="r + ' step ' + s" :aria-pressed="!!L.griglia[row * STEPS + s - 1]" @click="toggle(row * STEPS + s - 1)" />
        </template>
      </div>
      <p v-if="!audioOn" class="hint">Tocca il totem per attivare l'audio</p>
      <div class="actions">
        <button class="btn play" type="button" @click="togglePlay">{{ playing ? 'Stop' : 'Play' }}</button>
        <button class="btn go" type="button" @click="confirm">Conferma traccia</button>
        <button class="btn" type="button" @click="emit('back')">Torna al giardino</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
section{flex:1;min-height:0;padding-top:6px}
section.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(16px,4vw,48px);align-items:center}
section.center{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:12px}
.col{display:flex;flex-direction:column;gap:10px;justify-content:center;align-items:flex-start}
h1{margin:0;font:600 clamp(24px,7svh,38px)/1.1 Inter,sans-serif;letter-spacing:-.03em}
.okt{color:var(--c)}
.sub{margin:0 0 4px;color:var(--mute);font-size:clamp(14px,4svh,16px)}
.hint{margin:0;font-size:14px;font-weight:600;color:var(--ink);padding:6px 12px;border-radius:999px;border:1px dashed var(--mute)}
.link{background:none;border:0;color:var(--mute);font-size:13px;text-decoration:underline;padding:10px 4px;cursor:pointer}
.tracks{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,1fr);gap:12px;align-self:stretch;padding:4px 0 8px}
.trk{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:0 16px;text-align:left;border:2px solid var(--line);border-radius:20px;background:none;color:var(--ink);cursor:pointer}
.trk b{font-size:clamp(20px,6.5svh,26px);color:var(--c);letter-spacing:-.02em}
.trk span{font-size:13px;color:var(--mute)}
.trk i{font-style:normal;font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums}
.trk:active{border-color:var(--c);box-shadow:0 0 0 1px var(--c) inset}
.btn{min-height:50px;padding:0 18px;border:1px solid var(--ink);background:none;color:var(--ink);font-weight:500;font-size:16px;border-radius:999px;cursor:pointer;white-space:nowrap}
.btn:active{background:color-mix(in srgb,var(--ink) 10%,transparent)}
.btn.go{background:var(--ink);color:var(--bg)}
.btn.play{background:var(--c);border-color:var(--c);color:#111;font-weight:600;min-width:84px}
.actions{display:flex;gap:10px;padding-top:6px}
section.center .actions{padding-top:12px}
/* modifica: sliders a sinistra, ritmo e pulsanti a destra, tutto senza scorrere */
.edit{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:clamp(14px,3vw,32px);align-items:center}
.left,.right{display:flex;flex-direction:column;justify-content:center;gap:2px;min-height:0}
.right{gap:10px}
.head{display:flex;align-items:baseline;gap:10px;margin-bottom:2px}
.head h1{color:var(--c)}
.genre{color:var(--mute);font-size:13px;flex:1}
.sl{display:grid;grid-template-columns:62px minmax(0,1fr) 44px;align-items:center;column-gap:8px}
.sl label{font-weight:500;font-size:14px}
.sl output{text-align:right;color:var(--mute);font-size:14px;font-variant-numeric:tabular-nums}
.lv{display:grid;grid-template-columns:1fr 1fr;column-gap:14px;margin-top:2px}
.mini{display:flex;flex-direction:column}
.mini label{font-size:12px;color:var(--mute);margin-bottom:-6px}
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:36px;background:none;margin:0;cursor:pointer;touch-action:pan-y}
input[type=range]::-webkit-slider-runnable-track{height:4px;background:linear-gradient(var(--c),var(--c)) 0/var(--v,0%) 100% no-repeat,var(--line)}
input[type=range]::-moz-range-track{height:4px;background:linear-gradient(var(--c),var(--c)) 0/var(--v,0%) 100% no-repeat,var(--line)}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:26px;height:26px;margin-top:-11px;border-radius:50%;background:var(--bg);border:3px solid var(--c)}
input[type=range]::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:var(--bg);border:3px solid var(--c)}
.seq{display:grid;grid-template-columns:12px repeat(16,minmax(0,1fr));gap:6px 3px;align-items:center}
.rl{font-size:11px;color:var(--mute);text-align:center}
.st{height:clamp(30px,11svh,44px);padding:0;border:1px solid var(--line);border-radius:5px;background:color-mix(in srgb,var(--ink) 5%,transparent);cursor:pointer}
.st.q{background:color-mix(in srgb,var(--ink) 11%,transparent)}
.st.on{background:var(--c);border-color:var(--c)}
.right .hint{align-self:flex-start;padding:3px 10px;font-size:12px}
</style>
