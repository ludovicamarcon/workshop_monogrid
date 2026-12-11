<script setup>
// Dispositivo (in orizzontale): pannello del Sound Lab. Il tool (public/lab, in un iframe in modalita' «telecomando») ha i controlli;
// qui c'e' il ponte postMessage verso la stanza: ogni modifica va al totem, che suona e mostra la sfera.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { TRACCE } from './sound.js'

const props = defineProps({
  server: { type: Object, default: () => ({}) }, // `lab` come arriva dalla stanza
  audioOn: { default: null }, // il totem ha l'audio sbloccato (null = non lo so ancora)
  send: { type: Function, required: true },
  name: { type: String, default: '' },
})
const emit = defineEmits(['back'])

const frame = ref(null)
const win = () => frame.value && frame.value.contentWindow
const post = m => { const w = win(); if (w) w.postMessage({ sl: 1, ...m }, location.origin) }
let ready = false, restored = false
let sentAt = 0, lastJson = '' // ultimo stato mandato alla stanza (per non rimandarlo e per non farsi sovrascrivere da uno piu' vecchio)

// invio alla stanza: al massimo 8 volte al secondo, l'ultimo valore passa sempre
let pending = null, timer = 0
function flush() {
  clearTimeout(timer); timer = 0
  if (!pending) return
  const s = pending; pending = null
  const j = JSON.stringify(s)
  if (j === lastJson) return
  lastJson = j; sentAt = performance.now()
  props.send({ type: 'lab:set', s })
}
function queue(s) { pending = s; if (!timer) timer = setTimeout(flush, 120) }

function restore() {
  if (!ready || !props.server) return
  restored = true
  const s = props.server.s || null
  if (s) lastJson = JSON.stringify(s)
  post({ t: 'restore', s })
  post({ t: 'audio', on: props.audioOn })
}
function onMsg(e) {
  if (e.source !== win() || e.origin !== location.origin) return
  const m = e.data
  if (!m || m.sl !== 1) return
  if (m.t === 'ready') { ready = true; restore() }
  else if (m.t === 's') queue(m.s)
  else if (m.t === 'confirm') { pending = m.s; lastJson = ''; flush(); props.send({ type: 'lab:confirm', s: m.s }) }
  else if (m.t === 'back') emit('back')
}
// stato che arriva dalla stanza (per esempio da un altro dispositivo): si applica solo se non e' appena stato modificato qui
watch(() => props.server.s, s => {
  if (!ready || !restored || !s) return
  const j = JSON.stringify(s)
  if (j === lastJson || performance.now() - sentAt < 1500 || pending) return
  lastJson = j
  post({ t: 'restore', s })
})
watch(() => props.audioOn, on => post({ t: 'audio', on }))
onMounted(() => window.addEventListener('message', onMsg))
onBeforeUnmount(() => { window.removeEventListener('message', onMsg); flush() })

const s = computed(() => props.server.s)
const T = computed(() => TRACCE.find(t => t.name === s.value?.traccia) || TRACCE[0])
</script>

<template>
  <section class="lab">
    <iframe ref="frame" class="sl" src="/lab/index.html?ponte=telecomando" allow="autoplay" title="Sound Lab" />
    <div v-if="server.conf" class="done" role="status">
      <p class="ok">Oggetto confermato</p>
      <p v-if="s" class="sub">{{ name || 'Senza nome' }} · {{ T.name }} · {{ s.bpm }} BPM</p>
      <p class="sub">Torno al giardino…</p>
    </div>
  </section>
</template>

<style scoped>
.lab{position:relative;flex:1;min-height:0}
.sl{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#000;color-scheme:dark}
.done{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(6*var(--u));background:rgba(0,0,0,.92);text-align:center}
.ok{margin:0;font:700 clamp(calc(24*var(--u)),9svh,calc(42*var(--u)))/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.sub{margin:0;color:var(--mute);font-size:calc(15*var(--u))}
</style>
