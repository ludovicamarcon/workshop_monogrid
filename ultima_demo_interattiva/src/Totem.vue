<script setup>
// Schermo grande: QR code -> scena 3D dell'insetto -> giardino (di base lo splat, in cui l'insetto vola libero; oppure il giardino 3D con la guida verso USMA Radio, con ?giardino=3d o dal pannello) -> laboratorio (il totem suona la soundtrack scelta dal telefono).
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { Pane } from 'tweakpane'
import Insect3D from './Insect3D.vue'
import Garden3D from './Garden3D.vue'
import SplatGarden3D from './SplatGarden3D.vue'
import Laboratorio from './Laboratorio.vue'
import { createEngine } from './audio/engine.js'
import { safeLab, defaultLab } from './audio/tracks.js'
import { STILI } from './audio/visualizer.js'
import { loadGarden } from './garden.js'
import { useRoom } from './useRoom.js'
import { INSECT0, insettoInfo } from './insects3d/catalogo.js'

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(4))
  return 'MONOGRID-' + [...b].map(x => CHARS[x % CHARS.length]).join('')
}
const room = ref(sessionStorage.getItem('totem-room') || newCode())
sessionStorage.setItem('totem-room', room.value)

const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)
const joinUrl = computed(() => `${location.origin}/console?room=${room.value}`)
const qr = ref('')
watch(joinUrl, async u => { qr.value = await QRCode.toDataURL(u, { margin: 1, width: 720, errorCorrectionLevel: 'M' }) }, { immediate: true })

// quale giardino: 'splat' (di base) o '3d' (giardino da Blender con guida e porta di USMA Radio). ?giardino=3d lo sceglie, il pannello lo cambia.
const q = new URLSearchParams(location.search).get('giardino')
const giardino = reactive({ modo: q === '3d' || q === 'splat' ? q : (localStorage.getItem('totem-giardino') === '3d' ? '3d' : 'splat') })
const isSplat = computed(() => giardino.modo === 'splat')
const guideStart = () => ({ stato: giardino.modo === 'splat' ? 'libero' : 'va', dist: 0 })

// direzione del joystick (arriva dal telefono) e punto di interesse vicino
const { status, state, peers, send, reconnect } = useRoom(() => room.value, 'totem', (m) => onMessage(m))
const ctrl = { x: 0, y: 0, z: 0, t: 0 }
const near = ref(null)
const toast = ref('')
let toastTimer = 0
function onMessage(m) {
  if (m.type === 'reset' || (m.type === 'error' && m.code === 'ended')) restart()
  if (m.type === 'input') { ctrl.x = Number(m.x) || 0; ctrl.y = Number(m.y) || 0; ctrl.z = Number(m.z) || 0; ctrl.t = performance.now() }
  if (m.type === 'interact') interact()
}

function restart() {
  guide.value = guideStart(); near.value = null; resetKey.value++
  room.value = newCode()
  sessionStorage.setItem('totem-room', room.value)
  reconnect()
}
// ---- guida: il giardino 3D dice come va (va | attesa | arrivata) e quanti metri mancano alla porta; qui si copia nella stanza.
const guide = ref(guideStart())
const resetKey = ref(0) // cambia quando si torna dal laboratorio: si riparte dall'ingresso
const guideTxt = computed(() => {
  const g = guide.value, m = g.dist > 0 ? ` · ${g.dist} m` : ''
  if (g.stato === 'arrivata') return 'Sei arrivato al laboratorio USMA Radio'
  if (g.stato === 'attesa') return 'La guida ti aspetta' + m
  return 'Segui la guida verso USMA' + m
})
// il giardino cambia a caldo: si riparte dall'ingresso e si dice al telefono come va
watch(() => giardino.modo, () => { guide.value = guideStart(); near.value = null; resetKey.value++; sendGuida(true) })
// se il browser non riesce a caricare lo splat (serve WebGPU) si passa al giardino 3D, senza salvare la scelta
function splatFailed() {
  if (giardino.modo !== 'splat') return
  giardino.modo = '3d'
  pane && pane.refresh()
  toast.value = 'Lo splat non parte su questo schermo: uso il giardino 3D'
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 5000)
}
const endSession = () => { send({ type: 'reset' }) || restart() }

const joined = computed(() => !!state.value?.joined)
const ins = computed(() => state.value?.insect || INSECT0)
const name = computed(() => (state.value?.username || '').trim())
const done = computed(() => !!state.value?.done)
const scene = computed(() => state.value?.scene || 'giardino')
const everDone = ref(false) // il giardino resta in memoria anche se si torna a modificare l'insetto
watch(done, d => { if (d) everDone.value = true }, { immediate: true })
watch(done, d => { if (d) sendGuida(true) })
const inGarden = computed(() => done.value && scene.value === 'giardino')
const inLab = computed(() => done.value && scene.value === 'laboratorio')

// ---- laboratorio: il totem suona. Il browser blocca l'audio finche' non c'e' un gesto (clic o tasto): l'utente preme «Attiva audio».
const lab = computed(() => state.value?.lab ? safeLab(state.value.lab) : defaultLab())
const engine = createEngine()
const audioOn = ref(false)
if (import.meta.env.DEV) window.__lab = { engine, get lab() { return lab.value } } // solo in sviluppo: per i test
let unlockedBefore = sessionStorage.getItem('totem-audio') === '1'
function refreshAudio() {
  audioOn.value = engine.state === 'running'
  if (audioOn.value) { sessionStorage.setItem('totem-audio', '1'); unlockedBefore = true }
}
const unlockAudio = async () => { await engine.unlock(); refreshAudio() }
const onGesture = () => { if (!audioOn.value) unlockAudio() } // tasto o clic qualsiasi
function applyLab() { engine.set(lab.value, inLab.value) }
watch([lab, inLab], applyLab, { immediate: true })
const sendAudio = () => send({ type: 'audio', on: audioOn.value })
watch(audioOn, sendAudio)
const audioTimer = setInterval(() => { if (inLab.value) sendAudio() }, 3000)
watch(inGarden, g => { if (!g) { near.value = null; ctrl.x = ctrl.y = ctrl.z = 0 } })
const desc = computed(() => { const x = insettoInfo(ins.value.id); return `${x.nome} · ${x.desc} · sfumatura ${ins.value.g + 1}` })

// «Interagisci»: alla porta si entra nel laboratorio; vicino a un oggetto se ne mostra il nome
function interact() {
  const p = near.value
  if (!p || scene.value !== 'giardino' || !done.value) return
  if (p.tipo === 'laboratorio') { send({ type: 'scene', scene: 'laboratorio' }); return }
  toast.value = p.nome
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2500)
}
const backToGarden = () => send({ type: 'scene', scene: 'giardino' })
const editAgain = () => send({ type: 'lab:edit' })
function onNear(p) { near.value = p; sendNear() }
function sendNear() { send({ type: 'near', near: near.value ? { id: near.value.id, nome: near.value.nome, tipo: near.value.tipo } : null }) }
const nearTimer = setInterval(() => { if (near.value) sendNear() }, 1500) // il telefono si puo' ricollegare in qualsiasi momento
watch(peers, (n, o) => { if (n.console > 0 && (!o || o.console === 0)) { sendNear(); sendGuida(true); sendAudio() } })
// la guida va nella stanza: subito se cambia lo stato, al massimo una volta al secondo se cambia la distanza
let sentGuida = ''
function sendGuida(force) {
  const g = guide.value, k = g.stato + '|' + g.dist
  if (!done.value || (!force && k === sentGuida)) return
  if (send({ type: 'guida', stato: g.stato, dist: g.dist })) sentGuida = k
}
watch(() => guide.value.stato, () => sendGuida())
const guidaTimer = setInterval(() => sendGuida(), 1000)
watch(scene, (n, o) => { if (o === 'laboratorio' && n === 'giardino') { resetKey.value++; guide.value = guideStart() } })

// ---- pannello Tweakpane (tasto "t") ----
const params = reactive({ speed: 1, size: 1, bg: '#0a0a0a', walk: 3, camDist: 3.4, guideScale: 2.5, guideFlap: 1, waitD: 6, guideSpeed: 2.5, guideH: 1.2, volume: 70, sens: 1, stile: 2 })
try { // dei valori salvati si tengono solo quelli ancora in uso
  const saved = JSON.parse(localStorage.getItem('totem-params') || '{}')
  for (const k of Object.keys(params)) if (typeof saved[k] === typeof params[k]) params[k] = saved[k]
} catch {}
watch(() => params.volume, v => engine.setMaster(v), { immediate: true })
const lum = c => { const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
const dark = computed(() => /^#[0-9a-f]{6}$/i.test(params.bg) && lum(params.bg) < 0.5)
let pane
const paneBox = ref(null)
onMounted(() => {
  loadGarden().catch(() => {}) // scarica il giardino mentre si aspetta il telefono
  pane = new Pane({ title: 'Totem', container: paneBox.value })
  pane.addBinding(params, 'speed', { label: 'rotazione', min: 0, max: 4, step: 0.05 })
  pane.addBinding(params, 'size', { label: 'dimensione', min: 0.4, max: 1.6, step: 0.05 })
  pane.addBinding(params, 'bg', { label: 'sfondo' })
  const g = pane.addFolder({ title: 'Giardino' })
  g.addBinding(giardino, 'modo', { label: 'giardino', options: { 'splat': 'splat', '3D guida USMA': '3d' } })
    .on('change', e => { if (e.last) localStorage.setItem('totem-giardino', giardino.modo) })
  g.addBinding(params, 'walk', { label: 'velocità utente (m/s)', min: 0.5, max: 10, step: 0.1 })
  g.addBinding(params, 'waitD', { label: 'distanza di attesa D (m)', min: 2, max: 20, step: 0.5 })
  g.addBinding(params, 'guideSpeed', { label: 'velocità guida (m/s)', min: 0.5, max: 8, step: 0.1 })
  g.addBinding(params, 'guideH', { label: 'altezza di volo guida (m)', min: 0.2, max: 4, step: 0.05 })
  g.addBinding(params, 'camDist', { label: 'distanza camera (m)', min: 1.2, max: 10, step: 0.1 })
  g.addBinding(params, 'guideScale', { label: 'dimensione guida', min: 0.5, max: 4, step: 0.05 })
  g.addBinding(params, 'guideFlap', { label: 'battito ali guida', min: 0.2, max: 2.5, step: 0.05 })
  const l = pane.addFolder({ title: 'Laboratorio' })
  l.addBinding(params, 'volume', { label: 'volume master', min: 0, max: 100, step: 1 })
  l.addBinding(params, 'sens', { label: 'sensibilità visualizzatore', min: 0.2, max: 3, step: 0.05 })
  l.addBinding(params, 'stile', { label: 'visualizzatore', options: Object.fromEntries(STILI.map((n, i) => [n, i])) })
  pane.on('change', () => localStorage.setItem('totem-params', JSON.stringify(params)))
  pane.hidden = true
  window.addEventListener('keydown', onKey)
  window.addEventListener('keydown', onGesture)
  window.addEventListener('pointerdown', onGesture)
  if (unlockedBefore) { engine.prepare(); refreshAudio() } // dopo un ricaricamento: riparte da solo se il browser lo permette
  engine.onState(refreshAudio)
})
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 't' || e.key === 'T') pane.hidden = !pane.hidden
  if (e.key === 'n' || e.key === 'N') endSession()
}
onBeforeUnmount(() => { clearInterval(audioTimer); window.removeEventListener('keydown', onGesture); window.removeEventListener('pointerdown', onGesture); clearInterval(nearTimer); clearInterval(guidaTimer); clearTimeout(toastTimer); window.removeEventListener('keydown', onKey); pane && pane.dispose() })
</script>

<template>
  <main class="totem" :class="{ dark }" :style="{ background: params.bg }">
    <div ref="paneBox" class="pane" />

    <!-- 1. QR -->
    <section v-if="!joined" class="qrview">
      <p class="eyebrow">Università di San Marino · Dipartimento di Design</p>
      <h1>Inquadra il codice con il telefono</h1>
      <div class="qrcard"><img v-if="qr" :src="qr" alt="QR code per collegare il telefono" /></div>
      <p class="code">{{ room }}</p>
      <p class="mute">{{ status === 'open' ? 'In attesa del telefono…' : 'Mi collego…' }}</p>
      <p v-if="isLocal" class="note">Apri il totem usando l'IP della rete per scansionare dal telefono.</p>
    </section>

    <!-- 2. scena dell'insetto (si sceglie e si personalizza dal telefono) -->
    <section v-else-if="!done" class="scene">
      <div class="stage">
        <Insect3D :id="ins.id" :g="ins.g" :b="ins.b" :o="ins.o" :r="ins.r" :size="params.size" :speed="params.speed" />
      </div>
      <div class="caption">
        <p class="user">{{ name || 'Senza nome' }}</p>
        <p class="mute">{{ desc }}</p>
      </div>
      <p v-if="peers.console === 0" class="reco">Telefono scollegato. In attesa che si ricolleghi…</p>
    </section>

    <!-- 3. giardino 3D -->
    <section v-if="joined && everDone" v-show="inGarden" class="garden">
      <SplatGarden3D v-if="isSplat" :id="ins.id" :g="ins.g" :b="ins.b" :o="ins.o" :r="ins.r" :name="name" :ctrl="ctrl" :active="inGarden"
                     :reset-key="resetKey" :params="{ speed: params.walk, camDist: params.camDist }" @failed="splatFailed" />
      <Garden3D v-else :id="ins.id" :g="ins.g" :b="ins.b" :o="ins.o" :r="ins.r" :name="name" :ctrl="ctrl" :active="inGarden"
                :reset-key="resetKey"
                :params="{ speed: params.walk, camDist: params.camDist, scale: params.guideScale, flap: params.guideFlap, guideSpeed: params.guideSpeed, guideH: params.guideH, waitD: params.waitD }"
                @near="onNear" @status="guide = $event" />
      <p v-if="!isSplat" class="route" :class="{ here: guide.stato === 'arrivata' }">{{ guideTxt }}</p>
      <p v-if="peers.console === 0 && inGarden" class="reco gr">Telefono scollegato. In attesa che si ricolleghi…</p>
      <div v-if="toast" class="toast">{{ toast }}</div>
    </section>

    <!-- 4. laboratorio: visualizzatore + musica -->
    <Laboratorio v-if="inLab" :lab="lab" :name="name" :audio-on="audioOn" :analyser="engine.analyser" :sens="params.sens" :stile="params.stile"
                 :peers="peers" @unlock="unlockAudio" @back="backToGarden" @edit="editAgain" />

    <button class="end" type="button" @click="endSession">Termina sessione</button>
  </main>
</template>

<style scoped>
.totem{position:fixed;inset:0;overflow:hidden;--ink:#111;--mute:#6b6b6b;color:var(--ink)}
.totem.dark{--ink:#f2f2f2;--mute:#9a9a9a}
.pane{position:fixed;top:12px;right:12px;width:280px;z-index:20}
.qrview{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(8px,1.8vh,20px);padding:24px;text-align:center}
.eyebrow{margin:0;font-size:clamp(12px,1.6vh,16px);color:var(--mute)}
h1{margin:0;font:600 clamp(24px,4.4vh,52px)/1.1 Inter,sans-serif;letter-spacing:-.03em}
.qrcard{background:#fff;padding:clamp(10px,2vh,24px);border-radius:24px;box-shadow:0 0 0 1px #e4e4e4}
.qrcard img{display:block;width:min(52vh,80vw);height:min(52vh,80vw);image-rendering:pixelated}
.code{margin:0;font:600 clamp(28px,6vh,72px)/1 Inter,sans-serif;letter-spacing:.06em;font-variant-numeric:tabular-nums}
.mute{margin:0;color:var(--mute);font-size:clamp(14px,2vh,22px)}
.note{margin:0;color:var(--mute);font-size:12px;max-width:44ch}
.scene{position:absolute;inset:0}
.stage{position:absolute;inset:11vh 0 18vh 0}
.caption{position:absolute;left:0;right:0;bottom:4vh;text-align:center}
.user{margin:0;font:600 clamp(32px,8vh,96px)/1.05 Inter,sans-serif;letter-spacing:-.03em}
.garden{position:absolute;inset:0}
.reco.gr{z-index:3;background:rgba(255,255,255,.8);padding:.3em .8em;border-radius:999px;color:#111}
.route{position:absolute;left:50%;top:2.5vh;transform:translateX(-50%);margin:0;padding:.3em 1em;border-radius:999px;background:rgba(17,17,17,.72);color:#fff;font:500 clamp(12px,1.9vh,20px) Inter,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums}
.route.here{background:#ffb800;color:#111;font-weight:600}
.toast{position:absolute;left:50%;bottom:7vh;transform:translateX(-50%);padding:.5em 1.4em;border-radius:999px;background:#111;color:#fff;font:600 clamp(18px,3.4vh,40px) Inter,sans-serif;white-space:nowrap}
.reco{position:absolute;top:2vh;left:2vh;margin:0;font-size:13px;color:var(--mute)}
.end{position:fixed;right:16px;bottom:12px;background:none;border:1px solid var(--mute);color:var(--mute);border-radius:999px;padding:6px 14px;font-size:12px;cursor:pointer;opacity:.6}
.end:hover{opacity:1}
</style>
