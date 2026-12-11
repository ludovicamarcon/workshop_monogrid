<script setup>
// Schermo grande: QR code -> scena 3D dell'insetto -> giardino (di base lo splat, in cui l'insetto vola libero; oppure il giardino 3D con la guida verso usmaradio, con ?giardino=3d o dal pannello) -> laboratorio (il totem suona la soundtrack scelta dal dispositivo).
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { Pane } from 'tweakpane'
import Insect3D from './Insect3D.vue'
import Garden3D from './Garden3D.vue'
import SplatGarden3D from './SplatGarden3D.vue'
import Laboratorio from './Laboratorio.vue'
import { loadGarden } from './garden.js'
import { useRoom } from './useRoom.js'
import { INSECT0, insectDesc } from './insects3d/catalogo.js'
import { TRACCE } from './sound.js'
import { OGGETTI_PROVA } from './oggettiProva.js'

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(4))
  return 'MONOGRID-' + [...b].map(x => CHARS[x % CHARS.length]).join('')
}
const room = ref(sessionStorage.getItem('totem-room') || newCode())
sessionStorage.setItem('totem-room', room.value)

const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)
const debug = new URLSearchParams(location.search).has('debug')   // ?debug mostra le note di servizio sul totem
// Il totem si apre su localhost (contesto sicuro: serve per lo splat con WebGPU); il QR porta il dispositivo all'indirizzo di rete del Mac.
const qrOrigin = isLocal && typeof __LAN_ORIGIN__ !== 'undefined' && __LAN_ORIGIN__ ? __LAN_ORIGIN__ : location.origin
const joinUrl = computed(() => `${qrOrigin}/console?room=${room.value}`)
const qr = ref('')
watch(joinUrl, async u => { qr.value = await QRCode.toDataURL(u, { margin: 1, width: 720, errorCorrectionLevel: 'M' }) }, { immediate: true })

// quale giardino: 'splat' (di base) o '3d' (giardino da Blender con guida e porta di usmaradio). ?giardino=3d lo sceglie, il pannello lo cambia.
const q = new URLSearchParams(location.search).get('giardino')
const giardino = reactive({ modo: q === '3d' || q === 'splat' ? q : (localStorage.getItem('totem-giardino') === '3d' ? '3d' : 'splat') })
const isSplat = computed(() => giardino.modo === 'splat')
const guideStart = () => ({ stato: giardino.modo === 'splat' ? 'libero' : 'va', dist: 0 })

// direzione del joystick (arriva dal dispositivo) e punto di interesse vicino
const { status, state, peers, send, reconnect } = useRoom(() => room.value, 'totem', (m) => onMessage(m))
const ctrl = { x: 0, y: 0, z: 0, t: 0 }
// punto usmaradio nel giardino splat: parte da public/splat/scene.json, si sposta dal pannello (t)
const usma = reactive({ x: 0, y: 0, z: 0, r: 3.5 })
const near = ref(null)
const splat = ref(null)
const toast = ref('')
let toastTimer = 0
function onMessage(m) {
  if (m.type === 'reset' || (m.type === 'error' && m.code === 'ended')) restart()
  if (m.type === 'input') { ctrl.x = Number(m.x) || 0; ctrl.y = Number(m.y) || 0; ctrl.z = Number(m.z) || 0; ctrl.t = performance.now() }
  if (m.type === 'interact') interact()
  if (m.type === 'deposit') { // il dispositivo vuole depositare l'oggetto: il totem dice dove si trova l'insetto, il Worker fa il resto
    const pos = splat.value && splat.value.deposito()
    if (pos) send({ type: 'deposit', pos })
  }
  if (m.type === 'deposited' && m.ok) splat.value && splat.value.refresh() // l'oggetto compare subito nel giardino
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
  if (g.stato === 'arrivata' || near.value?.tipo === 'laboratorio') return 'Sei arrivato al laboratorio usmaradio'
  if (g.stato === 'libero') return 'Verso usmaradio' + m
  if (g.stato === 'attesa') return 'La guida ti aspetta' + m
  return 'Segui la guida verso usmaradio' + m
})
// il giardino cambia a caldo: si riparte dall'ingresso e si dice al dispositivo come va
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

// ---- laboratorio: il Sound Lab (iframe) suona e mostra la sfera. L'audio parte da solo se il totem e' aperto con avvia-totem.command;
// altrimenti riparte al primo gesto sul totem, e il dispositivo mostra un avviso discreto.
const lab = computed(() => state.value?.lab || { s: null, conf: false })
const audioOn = ref(false)
const sendAudio = () => send({ type: 'audio', on: audioOn.value })
watch(audioOn, sendAudio)
const onAudio = on => { audioOn.value = on }
const audioTimer = setInterval(() => { if (inLab.value) sendAudio() }, 3000)
watch(inGarden, g => { if (!g) { near.value = null; ctrl.x = ctrl.y = ctrl.z = 0 } })
const desc = computed(() => insectDesc(ins.value))

// «Interagisci»: alla porta si entra nel laboratorio; vicino a un oggetto se ne mostra il nome
function interact() {
  const p = near.value
  if (!p || scene.value !== 'giardino' || !done.value) return
  if (p.tipo === 'laboratorio') { send({ type: 'scene', scene: 'laboratorio' }); return }
  if (p.tipo === 'oggetto' || p.tipo === 'ascolto') { splat.value && splat.value.toggle(); return } // il secondo clic ferma l'ascolto
  toast.value = p.nome
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2500)
}
function onNear(p) { near.value = p; sendNear() }
function sendNear() { send({ type: 'near', near: near.value ? { id: near.value.id, nome: near.value.nome, tipo: near.value.tipo } : null }) }
const nearTimer = setInterval(() => { if (near.value) sendNear() }, 1500) // il dispositivo si puo' ricollegare in qualsiasi momento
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

// ---- ascolto degli oggetti del giardino: un iframe nascosto con il motore audio del Sound Lab (?ponte=ascolto) suona la melodia salvata ----
const ascoltando = ref(null) // oggetto in ascolto (dall'archivio)
const ascoltoMontato = ref(false) // l'iframe si crea solo al primo ascolto
const ascoltoFrame = ref(null)
let ascoltoReady = false, ascoltoPending = null
const postAscolto = m => { const w = ascoltoFrame.value && ascoltoFrame.value.contentWindow; if (w) w.postMessage({ sl: 1, ...m }, location.origin) }
const beatDa = b => (typeof b === 'string' && b.length === 48 ? { k: [...b.slice(0, 16)].map(c => c === '1'), s: [...b.slice(16, 32)].map(c => c === '1'), h: [...b.slice(32)].map(c => c === '1') } : null)
function onAscolta(o) {
  ascoltando.value = o
  if (!o) { ascoltoPending = null; if (ascoltoReady) postAscolto({ t: 'stop' }); return }
  const msg = { t: 'ascolta', s: { traccia: (TRACCE[o.traccia] || TRACCE[0]).name, bpm: o.bpm, tonalita: o.tonalita, eq: o.eq, beat: beatDa(o.beat) } }
  if (!ascoltoMontato.value) { ascoltoMontato.value = true; ascoltoPending = msg; return }
  if (!ascoltoReady) { ascoltoPending = msg; return }
  postAscolto(msg)
}
function onAscoltoMsg(e) {
  if (!ascoltoFrame.value || e.source !== ascoltoFrame.value.contentWindow || e.origin !== location.origin) return
  if (e.data && e.data.sl === 1 && e.data.t === 'livelli') { splat.value && splat.value.livelli(e.data); return }
  if (e.data && e.data.sl === 1 && e.data.t === 'ready') {
    ascoltoReady = true
    postAscolto({ t: 'master', v: params.volume / 100 })
    if (ascoltoPending) { postAscolto(ascoltoPending); ascoltoPending = null }
  }
}
// ---- sblocco dell'audio: il browser lo permette solo dopo un gesto sulla pagina del totem. Si ascolta fin dalla schermata QR:
// il primo tocco/tasto sblocca un AudioContext del totem e avvisa gli iframe del Sound Lab, cosi' la musica parte da sola.
const labRef = ref(null)
let actx = null
function ascoltoGesto(e) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)()
    if (actx.state !== 'running') {
      actx.resume().catch(() => {})
      const n = actx.createBufferSource(); n.buffer = actx.createBuffer(1, 1, 22050); n.connect(actx.destination); n.start(0)
    }
  } catch {}
  if (e && e.type === 'visibilitychange' && document.visibilityState !== 'visible') return
  if (ascoltoReady) postAscolto({ t: 'gesture' })
  labRef.value && labRef.value.gesture()
}
const GESTI = ['pointerdown', 'keydown', 'touchstart', 'touchend', 'click']
watch(inGarden, g => { if (!g) { ascoltoPending = null; splat.value && splat.value.stop() } })

// ---- archivio di prova (solo in locale o con ?debug) ----
const chiaveAdmin = () => (isLocal ? 'dev' : window.prompt('Chiave amministratore') || '')
async function seminaProva() {
  const k = chiaveAdmin()
  if (!k) return
  for (const o of OGGETTI_PROVA) await fetch('/api/oggetti?chiave=' + encodeURIComponent(k), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
  splat.value && splat.value.refresh()
}
async function svuotaArchivio() {
  const k = chiaveAdmin()
  if (!k) return
  await fetch('/api/oggetti?chiave=' + encodeURIComponent(k), { method: 'DELETE' })
  splat.value && splat.value.refresh()
}

// ---- pannello Tweakpane (tasto "t") ----
const params = reactive({ speed: 1, size: 1, bg: '#0a0a0a', walk: 3, splatSpeed: 4, startH: 9, camDist: 3.4, guideScale: 2.5, guideFlap: 1, waitD: 6, guideSpeed: 2.5, guideH: 1.2, volume: 100 })
try { // dei valori salvati si tengono solo quelli ancora in uso
  const saved = JSON.parse(localStorage.getItem('totem-params-v2') || '{}')
  for (const k of Object.keys(params)) if (typeof saved[k] === typeof params[k]) params[k] = saved[k]
} catch {}
watch(() => params.volume, v => { if (ascoltoReady) postAscolto({ t: 'master', v: v / 100 }) })
const lum = c => { const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
const dark = computed(() => /^#[0-9a-f]{6}$/i.test(params.bg) && lum(params.bg) < 0.5)
let pane
const paneBox = ref(null)
onMounted(() => {
  loadGarden().catch(() => {}) // scarica il giardino mentre si aspetta il dispositivo
  pane = new Pane({ title: 'Totem', container: paneBox.value })
  pane.addBinding(params, 'speed', { label: 'rotazione', min: 0, max: 4, step: 0.05 })
  pane.addBinding(params, 'size', { label: 'dimensione', min: 0.4, max: 1.6, step: 0.05 })
  pane.addBinding(params, 'bg', { label: 'sfondo' })
  const g = pane.addFolder({ title: 'Giardino' })
  g.addBinding(giardino, 'modo', { label: 'giardino', options: { 'splat': 'splat', '3D guida usmaradio': '3d' } })
    .on('change', e => { if (e.last) localStorage.setItem('totem-giardino', giardino.modo) })
  const u = pane.addFolder({ title: 'usmaradio (giardino splat)', expanded: false })
  u.addBinding(usma, 'x', { label: 'x (m)', step: 0.1 })
  u.addBinding(usma, 'y', { label: 'y (m)', step: 0.1 })
  u.addBinding(usma, 'z', { label: 'z (m)', step: 0.1 })
  u.addBinding(usma, 'r', { label: 'raggio (m)', min: 1, max: 12, step: 0.1 })
  g.addBinding(params, 'walk', { label: 'velocità utente (m/s)', min: 0.5, max: 10, step: 0.1 })
  g.addBinding(params, 'splatSpeed', { label: 'velocità insetto splat (m/s)', min: 0.5, max: 10, step: 0.1 })
  g.addBinding(params, 'startH', { label: 'altezza iniziale splat (m)', min: 0, max: 12, step: 0.5 })
  g.addBinding(params, 'waitD', { label: 'distanza di attesa D (m)', min: 2, max: 20, step: 0.5 })
  g.addBinding(params, 'guideSpeed', { label: 'velocità guida (m/s)', min: 0.5, max: 8, step: 0.1 })
  g.addBinding(params, 'guideH', { label: 'altezza di volo guida (m)', min: 0.2, max: 4, step: 0.05 })
  g.addBinding(params, 'camDist', { label: 'distanza camera (m)', min: 1.2, max: 10, step: 0.1 })
  g.addBinding(params, 'guideScale', { label: 'dimensione guida', min: 0.5, max: 4, step: 0.05 })
  g.addBinding(params, 'guideFlap', { label: 'battito ali guida', min: 0.2, max: 2.5, step: 0.05 })
  const l = pane.addFolder({ title: 'Laboratorio' })
  l.addBinding(params, 'volume', { label: 'volume master', min: 0, max: 100, step: 1 })
  if (isLocal || debug) {
    const a = pane.addFolder({ title: 'Archivio' })
    a.addButton({ title: `Semina ${OGGETTI_PROVA.length} oggetti di prova` }).on('click', seminaProva)
    a.addButton({ title: 'Svuota archivio' }).on('click', svuotaArchivio)
  }
  pane.on('change', () => localStorage.setItem('totem-params-v2', JSON.stringify(params)))
  pane.hidden = true
  window.addEventListener('keydown', onKey)
  window.addEventListener('message', onAscoltoMsg)
  for (const ev of GESTI) window.addEventListener(ev, ascoltoGesto, true)
  document.addEventListener('visibilitychange', ascoltoGesto)
})
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 't' || e.key === 'T') pane.hidden = !pane.hidden
  if (e.key === 'n' || e.key === 'N') endSession()
}
onBeforeUnmount(() => { clearInterval(audioTimer); clearInterval(nearTimer); clearInterval(guidaTimer); clearTimeout(toastTimer); window.removeEventListener('keydown', onKey); window.removeEventListener('message', onAscoltoMsg); for (const ev of GESTI) window.removeEventListener(ev, ascoltoGesto, true); document.removeEventListener('visibilitychange', ascoltoGesto); actx && actx.close().catch(() => {}); pane && pane.dispose() })
</script>

<template>
  <main class="totem" :class="{ dark }" :style="{ background: params.bg }">
    <div ref="paneBox" class="pane" />

    <!-- 1. QR -->
    <section v-if="!joined" class="qrview">
      <h1>SOUND GARDEN ARCHIVE</h1>
      <div class="qrcard"><img v-if="qr" :src="qr" alt="QR code per collegare il dispositivo" /></div>
      <!-- testi di servizio: non si vedono, restano per lettori di schermo e per i test -->
      <p class="sr-only">{{ room }} · {{ status === 'open' ? 'In attesa del dispositivo' : 'Mi collego' }}</p>
      <p v-if="debug" class="note">{{ joinUrl }}</p>
    </section>

    <!-- 2. scena dell'insetto (si sceglie e si personalizza dal dispositivo) -->
    <section v-else-if="!done" class="scene">
      <div class="stage">
        <Insect3D :ids="ins.ids" :g="ins.g" :size="params.size" :speed="params.speed" />
      </div>
      <div class="caption">
        <p class="user">{{ name || 'Senza nome' }}</p>
        <p class="mute">{{ desc }}</p>
      </div>
      <p v-if="peers.console === 0" class="reco">Dispositivo scollegato. In attesa che si ricolleghi…</p>
    </section>

    <!-- 3. giardino 3D -->
    <section v-if="joined && everDone" v-show="inGarden" class="garden">
      <SplatGarden3D v-if="isSplat" ref="splat" @ascolta="onAscolta" :ids="ins.ids" :g="ins.g" :name="name" :ctrl="ctrl" :active="inGarden"
                     :reset-key="resetKey" :usma="usma" @near="onNear" @status="guide = $event" @usma-default="d => { Object.assign(usma, d); pane && pane.refresh() }"
                     :params="{ speed: params.splatSpeed, camDist: params.camDist, startH: params.startH }" @failed="splatFailed" />
      <Garden3D v-else :ids="ins.ids" :g="ins.g" :name="name" :ctrl="ctrl" :active="inGarden"
                :reset-key="resetKey"
                :params="{ speed: params.walk, camDist: params.camDist, scale: params.guideScale, flap: params.guideFlap, guideSpeed: params.guideSpeed, guideH: params.guideH, waitD: params.waitD }"
                @near="onNear" @status="guide = $event" />
      <p class="route" :class="{ here: guide.stato === 'arrivata' || near?.tipo === 'laboratorio' }">{{ guideTxt }}</p>
      <p v-if="peers.console === 0 && inGarden" class="reco gr">Dispositivo scollegato. In attesa che si ricolleghi…</p>
      <div v-if="toast" class="toast">{{ toast }}</div>
      <div v-else-if="ascoltando" class="toast">di {{ ascoltando.username }}</div>
      <!-- motore audio del Sound Lab, nascosto: suona la melodia dell'oggetto scelto -->
      <iframe v-if="ascoltoMontato" ref="ascoltoFrame" class="ascolto" src="/lab/index.html?ponte=ascolto" allow="autoplay" title="Ascolto" tabindex="-1" aria-hidden="true" />
    </section>

    <!-- 4. laboratorio: visualizzatore + musica -->
    <Laboratorio v-if="inLab" ref="labRef" :audio-on="audioOn" :lab="lab" :name="name" :master="params.volume / 100" :peers="peers" @audio="onAudio" @forma="f => send({ type: 'lab:forma', f })" />

    <button class="end" type="button" @click="endSession">Termina sessione</button>
  </main>
</template>

<style scoped>
.totem{position:fixed;inset:0;overflow:hidden;--ink:#111;--mute:#6b6b6b;color:var(--ink)}
.totem.dark{--ink:#f2f2f2;--mute:#9a9a9a}
.pane{position:fixed;top:12px;right:12px;width:280px;z-index:20}
.qrview{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(8px,1.8vh,20px);padding:24px;text-align:center}
.sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
h1{margin:0;font:700 clamp(24px,4.4vh,52px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.qrcard{background:#fff;padding:clamp(10px,2vh,24px);border-radius:24px;box-shadow:0 0 0 1px #e4e4e4}
.qrcard img{display:block;width:min(52vh,80vw);height:min(52vh,80vw);image-rendering:pixelated}
.code{margin:0;font:700 clamp(28px,6vh,72px)/1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:.06em;font-variant-numeric:tabular-nums}
.mute{margin:0;color:var(--mute);font-size:clamp(14px,2vh,22px)}
.note{margin:0;color:var(--mute);font-size:12px;max-width:44ch}
.scene{position:absolute;inset:0}
.stage{position:absolute;inset:11vh 0 18vh 0}
.caption{position:absolute;left:0;right:0;bottom:4vh;text-align:center}
.user{margin:0;font:700 clamp(32px,8vh,96px)/1.05 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.garden{position:absolute;inset:0}
.ascolto{position:absolute;left:0;top:0;width:320px;height:240px;border:0;opacity:0;pointer-events:none;z-index:-1}
.reco.gr{z-index:3;background:rgba(255,255,255,.8);padding:.3em .8em;border-radius:999px;color:#111}
.route{position:absolute;left:50%;top:2.5vh;transform:translateX(-50%);margin:0;padding:.3em 1em;border-radius:999px;background:rgba(17,17,17,.72);color:#fff;font:500 clamp(12px,1.9vh,20px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums}
.route.here{background:#ffb800;color:#111;font-weight:700}
.toast{position:absolute;left:50%;bottom:7vh;transform:translateX(-50%);padding:.5em 1.4em;border-radius:999px;background:#111;color:#fff;font:700 clamp(18px,3.4vh,40px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;white-space:nowrap}
.reco{position:absolute;top:2vh;left:2vh;margin:0;font-size:13px;color:var(--mute)}
.end{position:fixed;right:16px;bottom:12px;background:none;border:1px solid var(--mute);color:var(--mute);border-radius:999px;padding:6px 14px;font-size:12px;cursor:pointer;opacity:.6}
.end:hover{opacity:1}
</style>
