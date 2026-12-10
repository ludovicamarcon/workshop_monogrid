<script setup>
// Totem: scena del laboratorio. Visualizzatore a schermo intero che segue la musica; la musica la suona il totem (vedi Totem.vue).
import { onBeforeUnmount, onMounted, ref, computed } from 'vue'
import { createVisualizer } from './audio/visualizer.js'
import { TR } from './audio/tracks.js'

const props = defineProps({
  lab: { type: Object, required: true },
  name: { type: String, default: '' },
  audioOn: Boolean, // l'audio e' sbloccato
  analyser: { type: Object, default: null },
  sens: { type: Number, default: 1 },
  stile: { type: Number, default: 2 },
  peers: { type: Object, default: () => ({ console: 1 }) },
})
const emit = defineEmits(['unlock', 'back', 'edit'])

const cv = ref(null)
const T = computed(() => TR[props.lab.traccia] || TR[0])
let viz, raf = 0
function frame(t) {
  raf = requestAnimationFrame(frame)
  viz.draw(t / 1000, { analyser: props.analyser, playing: props.lab.playing && props.audioOn, traccia: props.lab.traccia, sens: props.sens, stile: props.stile })
  if (import.meta.env.DEV) window.__labLevel = viz.level // lettura per i test in sviluppo
}
onMounted(() => { viz = createVisualizer(cv.value); raf = requestAnimationFrame(frame) })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <section class="lab" :style="{ '--c': T.c }">
    <canvas ref="cv" class="viz" />

    <header class="top">
      <p class="eyebrow">Laboratorio USMA Radio</p>
      <p class="user">{{ name || 'Senza nome' }}</p>
    </header>

    <footer v-if="lab.scelta" class="info">
      <p class="tname">{{ T.name }}</p>
      <p class="meta">{{ T.genre }} · <b>{{ lab.bpm }}</b> BPM</p>
    </footer>
    <p v-else class="info wait">Scegli la tua soundtrack dal telefono</p>

    <button v-if="!audioOn" class="audio" type="button" @click="emit('unlock')">Attiva audio</button>

    <div v-if="lab.confermata" class="done">
      <p class="ok">Traccia confermata</p>
      <p class="sub">L'oggetto arriva nel prossimo passo</p>
      <div class="btns">
        <button type="button" @click="emit('edit')">Modifica ancora</button>
        <button type="button" @click="emit('back')">Torna al giardino</button>
      </div>
    </div>

    <p v-if="peers.console === 0" class="reco">Telefono scollegato. In attesa che si ricolleghi…</p>
  </section>
</template>

<style scoped>
.lab{position:absolute;inset:0;background:#07080c;color:#f2f2f2;--mute:#9a9fb3}
.viz{position:absolute;inset:0;width:100%;height:100%;display:block}
.top{position:absolute;left:4vh;top:3.5vh;pointer-events:none}
.eyebrow{margin:0;font-size:clamp(12px,1.6vh,16px);color:var(--mute);letter-spacing:.04em}
.user{margin:.1em 0 0;font:600 clamp(28px,6vh,72px)/1.05 Inter,sans-serif;letter-spacing:-.03em}
.info{position:absolute;left:4vh;bottom:4vh;pointer-events:none}
.tname{margin:0;font:600 clamp(40px,10vh,120px)/1 Inter,sans-serif;letter-spacing:-.04em;color:var(--c)}
.meta{margin:.3em 0 0;font-size:clamp(14px,2.4vh,26px);color:var(--mute);font-variant-numeric:tabular-nums}
.meta b{color:#f2f2f2;font-weight:600}
.wait{margin:0;font:500 clamp(18px,3vh,32px) Inter,sans-serif;color:var(--mute)}
.audio{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-height:64px;padding:0 44px;border:0;border-radius:999px;background:#fff;color:#111;font:600 clamp(18px,3vh,30px) Inter,sans-serif;cursor:pointer;box-shadow:0 0 0 8px rgba(255,255,255,.14)}
.done{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;padding:3.4vh 5vh;border-radius:28px;background:rgba(7,8,12,.78);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14)}
.ok{margin:0;font:600 clamp(26px,5vh,56px)/1.1 Inter,sans-serif;letter-spacing:-.03em;color:var(--c)}
.sub{margin:.4em 0 0;font-size:clamp(14px,2.4vh,26px);color:var(--mute)}
.btns{display:flex;gap:14px;justify-content:center;margin-top:3vh}
.btns button{min-height:52px;padding:0 28px;border-radius:999px;border:1px solid #f2f2f2;background:none;color:#f2f2f2;font:500 clamp(15px,2.2vh,22px) Inter,sans-serif;cursor:pointer}
.btns button:last-child{background:#f2f2f2;color:#111}
.reco{position:absolute;top:2vh;right:2vh;margin:0;font-size:13px;color:var(--mute)}
</style>
