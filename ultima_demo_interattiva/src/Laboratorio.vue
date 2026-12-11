<script setup>
// Totem: scena del laboratorio. Il Sound Lab (public/lab, in un iframe in modalita' «schermo») suona la musica e disegna la sfera;
// qui si inoltra lo stato che arriva dalla stanza e si scrivono i testi sopra. Il collegamento con l'iframe e' un ponte postMessage.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { TRACCE } from './sound.js'

const props = defineProps({
  lab: { type: Object, default: () => ({ s: null, conf: false }) }, // `lab` come arriva dalla stanza
  name: { type: String, default: '' },
  master: { type: Number, default: 1 }, // volume master 0-1 (pannello Tweakpane)
  peers: { type: Object, default: () => ({ console: 1 }) },
  audioOn: { type: Boolean, default: false }, // l'audio del Sound Lab sta davvero suonando (running)
})
const emit = defineEmits(['audio', 'forma'])

const frame = ref(null)
const win = () => frame.value && frame.value.contentWindow
const post = m => { const w = win(); if (w) w.postMessage({ sl: 1, ...m }, location.origin) }
let ready = false, last = ''
function pushState() {
  const s = props.lab.s
  if (!ready || !s) return
  const j = JSON.stringify(s)
  if (j === last) return
  last = j
  post({ t: 's', s })
}
function onMsg(e) {
  if (e.source !== win() || e.origin !== location.origin) return
  const m = e.data
  if (!m || m.sl !== 1) return
  if (m.t === 'ready') { ready = true; last = ''; post({ t: 'master', v: props.master }); pushState() }
  else if (m.t === 'audio') emit('audio', m.on === true)
  else if (m.t === 'forma') { if (typeof m.f === 'string') emit('forma', m.f) } // la sfera congelata al momento della conferma
}
// il browser permette l'audio solo dopo un gesto: i gesti li ascolta il Totem fin dal QR e chiama gesture(); se l'audio e' ancora fermo
// si riprova ogni 500 ms (finche' c'e' stato un gesto) e, se nessuno ha mai toccato il totem, compare l'invito «Tocca lo schermo»
let toccato = false
const gesture = () => { toccato = true; post({ t: 'gesture' }) }
const attivato = () => toccato || (navigator.userActivation && navigator.userActivation.hasBeenActive)
const invito = ref(false)
let retry, graceT
const tick = () => { if (!props.audioOn && attivato()) post({ t: 'gesture' }) }
// l'invito compare solo se l'audio resta fermo per un attimo (con l'autoplay consentito non si vede mai) e sparisce appena suona
watch(() => props.audioOn, on => {
  clearTimeout(graceT)
  if (on) invito.value = false
  else graceT = setTimeout(() => { invito.value = true }, 1500)
}, { immediate: true })
watch(() => props.lab.s, pushState)
// oggetto confermato: si chiede al Sound Lab un'istantanea della forma della sfera, che il Worker salva con l'oggetto
watch(() => props.lab.conf, c => { if (c) post({ t: 'cattura' }) })
watch(() => props.master, v => post({ t: 'master', v }))
onMounted(() => {
  window.addEventListener('message', onMsg)
  retry = setInterval(tick, 500)
})
onBeforeUnmount(() => {
  window.removeEventListener('message', onMsg)
  clearInterval(retry); clearTimeout(graceT)
})
defineExpose({ gesture })

const s = computed(() => props.lab.s)
const T = computed(() => TRACCE.find(t => t.name === s.value?.traccia) || TRACCE[0])
const playing = computed(() => s.value?.play === true)
</script>

<template>
  <section class="lab">
    <iframe ref="frame" class="sl" src="/lab/index.html?ponte=schermo" allow="autoplay" title="Sound Lab" />

    <header class="top">
      <p class="eyebrow">usmaradio</p>
      <p class="user">{{ name || 'Senza nome' }}</p>
    </header>

    <p v-if="s && playing" class="info"><b>{{ T.name }}</b> · {{ s.bpm }} BPM</p>
    <p v-else class="info wait">Scegli la musica dal dispositivo</p>

    <div v-if="lab.conf" class="done">
      <p class="ok">Oggetto confermato</p>
      <p v-if="s" class="sub">{{ name || 'Senza nome' }} · {{ T.name }} · {{ s.bpm }} BPM</p>
    </div>

    <p v-if="invito && !audioOn" class="tocca">Tocca lo schermo per attivare l'audio</p>

    <p v-if="peers.console === 0" class="reco">Dispositivo scollegato. In attesa che si ricolleghi…</p>
  </section>
</template>

<style scoped>
.lab{position:absolute;inset:0;background:#000;color:#f2f2f2;--mute:#9a9a9a}
.sl{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#000}
.top{position:absolute;left:4vh;top:3.5vh;pointer-events:none}
.eyebrow{margin:0;font:500 clamp(14px,2.2vh,24px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:.14em;color:#fff}
.user{margin:.1em 0 0;font:700 clamp(28px,6vh,72px)/1.05 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.info{position:absolute;right:4vh;top:3.5vh;margin:0;pointer-events:none;font:500 clamp(16px,3vh,34px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;color:var(--mute);font-variant-numeric:tabular-nums}
.info b{color:#fff;font-weight:700}
.info.wait{font-size:clamp(14px,2.4vh,26px)}
.done{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);text-align:center;padding:3.4vh 6vh;border-radius:28px;background:rgba(0,0,0,.78);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.25)}
.ok{margin:0;font:700 clamp(28px,6vh,64px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.sub{margin:.4em 0 0;font-size:clamp(14px,2.4vh,26px);color:var(--mute);font-variant-numeric:tabular-nums}
.tocca{position:absolute;left:50%;bottom:3vh;transform:translateX(-50%);margin:0;padding:1.1vh 2.4vh;border-radius:999px;background:#000;color:#fff;border:1px solid rgba(255,255,255,.35);font:500 clamp(14px,2.2vh,24px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:.02em;pointer-events:none}
.reco{position:absolute;left:4vh;bottom:2vh;margin:0;font-size:13px;color:var(--mute)}
</style>
