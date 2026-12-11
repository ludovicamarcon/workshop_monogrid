<script setup>
// Dispositivo (in orizzontale): pannello di controllo. Passi: nome -> insetto -> personalizza -> conferma -> joystick.
// Nel giardino il joystick muove l'utente; l'insetto scelto e' la guida che fa strada verso il laboratorio usmaradio.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import Joystick from './Joystick.vue'
import LabConsole from './LabConsole.vue'
import { useRoom } from './useRoom.js'
import InsectPicker from './InsectPicker.vue'
import { GRADIENTS } from './insects3d/gradients.js'
import { INSETTI, INSECT0, N_GRADIENTI, MAX_IBRIDO, insectNome, insettoInfo } from './insects3d/catalogo.js'

const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase()
const step = ref(room ? 'name' : 'error') // name | custom | play | ended | error
const local = reactive({ username: '', insect: { ids: [...INSECT0.ids], g: INSECT0.g } })
let inited = false
const errorMsg = ref(room ? '' : 'Manca il codice. Inquadra di nuovo il QR del totem.')

const audioOn = ref(null) // il totem ha sbloccato l'audio? (lo dice lui; null = non lo so ancora)
const near = ref(null) // punto di interesse vicino all'utente, o la porta del laboratorio (lo dice il totem)
function onMessage(m) {
  if (m.type === 'near') near.value = m.near
  if (m.type === 'audio') audioOn.value = m.on === true
  if (m.type === 'deposited') {
    attesa.value = false
    if (m.ok) { depMsg.value = 'Oggetto depositato'; clearTimeout(depTimer); depTimer = setTimeout(() => { depMsg.value = '' }, 3500) }
  }
  if (m.type === 'reset') step.value = 'ended'
  if (m.type === 'error') { step.value = m.code === 'no-room' ? 'ended' : 'error'; errorMsg.value = m.message; stopped = true }
}
let stopped = false
// deposito nel giardino: dopo CONFERMA, tornati al giardino splat, compare «Deposita qui»
const attesa = ref(false)
const depMsg = ref('')
let depTimer = 0
const { status, state, send, sendInput } = useRoom(() => room, 'console', onMessage)

watch(state, s => {
  if (!s || stopped) return
  if (!inited) {
    inited = true
    local.username = s.username
    local.insect.ids = [...s.insect.ids]; local.insect.g = s.insect.g
    if (s.done) step.value = 'play'
    else if (s.username) step.value = 'custom'
  } else if (s.done && step.value === 'custom') step.value = 'play'
  if (!s.done) near.value = null
})

// invio dei cambiamenti: al massimo uno ogni 40 ms
let pending = null, timer = 0
function patch(p) {
  pending = { ...(pending || {}), ...p, insect: { ...(pending?.insect || {}), ...(p.insect || {}) } }
  if (!pending.insect || !Object.keys(pending.insect).length) delete pending.insect
  if (timer) return
  timer = setTimeout(flush, 40)
}
function flush() {
  timer = 0
  if (pending) { send({ type: 'patch', ...pending }); pending = null }
}
const nameOk = computed(() => local.username.trim().length > 0)
function onName(e) { local.username = e.target.value; patch({ username: local.username }) }
function setIns(k, v) { local.insect[k] = v; patch({ insect: { [k]: v } }) }
function setIds(ids) { local.insect.ids = ids; patch({ insect: { ids } }) }
function casuale() {
  const pool = INSETTI.map(x => x.id).sort(() => Math.random() - 0.5)
  local.insect.ids = pool.slice(0, 1 + Math.floor(Math.random() * MAX_IBRIDO))
  local.insect.g = Math.floor(Math.random() * N_GRADIENTI)
  patch({ insect: { ids: [...local.insect.ids], g: local.insect.g } })
}
function ripristina() { local.insect.ids = [...INSECT0.ids]; local.insect.g = INSECT0.g; patch({ insect: { ids: [...INSECT0.ids], g: INSECT0.g } }) }
const prevEl = ref(null)
const nomeIbrido = computed(() => insectNome(local.insect.ids))
const dettaglio = computed(() => local.insect.ids.length > 1 ? `corpo ${insettoInfo(local.insect.ids[0]).nome} · ali ${insettoInfo(local.insect.ids[1]).nome}` : 'insetto puro')
function confirm() { flush(); send({ type: 'done' }) }
function edit() { stopStick(); step.value = 'custom'; patch({ insect: { ids: [...local.insect.ids], g: local.insect.g } }) }

// joystick: la direzione parte a 20 volte al secondo finche' il dito e' sul cerchio
const stick = { x: 0, y: 0, z: 0 }
let stickTimer = 0
function pushStick() {
  if (!stickTimer) stickTimer = setInterval(() => sendInput(stick.x, stick.y, stick.z), 50)
  sendInput(stick.x, stick.y, stick.z)
  if (!stick.x && !stick.y && !stick.z) { clearInterval(stickTimer); stickTimer = 0 }
}
function onStick(v) { stick.x = v.x; stick.y = v.y; pushStick() }
const onLift = z => { stick.z = z; pushStick() }
function stopStick() { stick.x = stick.y = stick.z = 0; clearInterval(stickTimer); stickTimer = 0; sendInput(0, 0) }
watch(status, s => { if (s === 'open') sendInput(0, 0) })
onBeforeUnmount(() => clearInterval(stickTimer))
const puoDepositare = computed(() => step.value === 'play' && state.value?.pendente === true && state.value?.scene === 'giardino' && state.value?.guida?.stato === 'libero')
function deposita() {
  if (attesa.value) return
  attesa.value = true
  send({ type: 'deposit' })
  setTimeout(() => { attesa.value = false }, 6000) // se non risponde nessuno si puo' riprovare
}
const interact = () => { if (near.value) send({ type: 'interact' }) }
const inLab = computed(() => step.value === 'play' && state.value?.scene === 'laboratorio')
watch(inLab, v => { if (v) audioOn.value = null }) // ad ogni ingresso il totem ridice com'e' l'audio
const guida = computed(() => state.value?.guida || { stato: 'va', dist: 0 })
const inAscolto = computed(() => near.value?.tipo === 'ascolto') // sta suonando una sfera: il tasto diventa «Torna al giardino»
const atLab = computed(() => near.value?.tipo === 'laboratorio') // alla porta: «Interagisci» diventa «Entra nel laboratorio»
const guidaTxt = computed(() => {
  const g = guida.value, m = g.dist > 0 ? ` · ${g.dist} m` : ''
  if (atLab.value) return 'Sei arrivato al laboratorio usmaradio'
  if (g.stato === 'libero') return g.dist > 0 ? 'Verso usmaradio' + m : 'Esplora il giardino'
  if (g.stato === 'attesa') return 'La guida ti aspetta. Avvicinati!' + m
  return 'Segui la guida verso usmaradio' + m
})
const poiTxt = computed(() => (inAscolto.value ? 'Stai ascoltando la sfera ' + near.value.nome : near.value && !atLab.value ? 'Qui vicino: ' + near.value.nome : ''))
// prova a bloccare lo schermo in orizzontale (su iPhone non funziona: c'e' l'avviso «Ruota il dispositivo»)
function lockLandscape() {
  try { const r = screen.orientation?.lock?.('landscape'); r && r.catch && r.catch(() => {}) } catch {}
}
onMounted(() => { lockLandscape(); window.addEventListener('pointerdown', lockLandscape, { once: true }) })
const backToGarden = () => send({ type: 'scene', scene: 'giardino' })
function endSession() { send({ type: 'reset' }); step.value = 'ended' }

const rot = i => 'rotate(' + GRADIENTS[i].rot + 'deg)'
</script>

<template>
  <main class="con">
    <header :data-room="room" :class="{ off: status !== 'open' && step !== 'ended' && step !== 'error' }">SOUND GARDEN ARCHIVE</header>

    <!-- a. nome -->
    <section v-if="step === 'name'" class="two">
      <div class="col">
        <h1>Come ti chiami?</h1>
        <p class="sub">Il tuo nome comparirà sullo schermo grande.</p>
      </div>
      <div class="col">
        <input class="txt" type="text" :value="local.username" maxlength="14" autocomplete="off" autofocus
               placeholder="Il tuo nome" @input="onName" @keyup.enter="nameOk && (step = 'custom')" />
        <button class="btn go arr" type="button" :disabled="!nameOk" @click="step = 'custom'">Avanti</button>
      </div>
    </section>

    <!-- b. personalizza il tuo insetto: ibrido di due insetti e sfumatura -->
    <section v-else-if="step === 'custom'" class="cust">
      <h1 class="ct">Personalizza il tuo insetto</h1>
      <div class="cl">
        <p class="lab">Ibrida insetti</p>
        <InsectPicker class="pk" :model-value="local.insect.ids" :g="local.insect.g" :preview="prevEl" @update:model-value="setIds" />
        <p class="lab">Scegli il gradiente</p>
        <div class="sws">
          <button v-for="(gr, i) in GRADIENTS" :key="i" class="sw" type="button" :class="{ on: local.insect.g === i }"
                  :aria-label="'Sfumatura ' + (i + 1)" :aria-pressed="local.insect.g === i" @click="setIns('g', i)">
            <i :style="{ backgroundImage: 'url(' + gr.url + ')', transform: rot(i) }" />
          </button>
        </div>
      </div>
      <div class="cr">
        <div ref="prevEl" class="prev" aria-label="Anteprima dell'ibrido" />
        <p class="pname">{{ nomeIbrido }}</p>
        <p class="pdet">{{ dettaglio }}</p>
        <div class="two-b">
          <button class="btn sm" type="button" @click="casuale">Casuale</button>
          <button class="btn sm" type="button" @click="ripristina">Ripristina</button>
        </div>
        <button class="btn go arr" type="button" @click="confirm">Conferma</button>
      </div>
    </section>

    <!-- d. laboratorio: scelta e modifica della soundtrack -->
    <LabConsole v-else-if="inLab" :server="state.lab || {}" :audio-on="audioOn" :send="send" :name="local.username" @back="backToGarden" />

    <!-- e. controller: joystick a sinistra, informazioni al centro, «Interagisci» a destra -->
    <section v-else-if="step === 'play'" class="play">
      <div class="left"><Joystick @move="onStick" /></div>
      <div class="mid">
        <p class="near" :class="{ on: atLab }">{{ guidaTxt }}</p>
        <p class="poi" :class="{ on: poiTxt }">{{ poiTxt }}</p>
        <button v-if="puoDepositare" class="btn go dep" type="button" :disabled="attesa" @click="deposita">Deposita qui</button>
        <p v-else-if="depMsg" class="depok">{{ depMsg }}</p>
        <p class="who"><img v-for="id in local.insect.ids" :key="id" class="ico" :src="'/insetti/' + id + '-fronte.svg'" alt="" />{{ local.username }} · {{ nomeIbrido }}</p>
        <div class="mini">
          <button class="link" type="button" @click="edit">Modifica insetto</button>
          <button class="link" type="button" @click="endSession">Termina sessione</button>
        </div>
      </div>
      <div class="right lift">
        <button class="btn go act arr" :class="{ enter: atLab }" type="button" :disabled="!near" @click="interact">{{ atLab ? 'Entra nel laboratorio' : inAscolto ? 'Torna al giardino' : 'Interagisci' }}</button>
        <div class="updown">
        <button v-for="b in [{ z: 1, t: 'Su' }, { z: -1, t: 'Giù' }]" :key="b.z" class="btn go act" type="button"
                @pointerdown="onLift(b.z)" @pointerup="onLift(0)" @pointercancel="onLift(0)" @pointerleave="onLift(0)" @contextmenu.prevent>{{ b.t }}</button>
        </div>
      </div>
    </section>

    <section v-else-if="step === 'ended'" class="center">
      <h1>Sessione terminata</h1>
      <p class="sub">Per ricominciare, inquadra il nuovo QR sul totem.</p>
    </section>

    <section v-else class="center">
      <h1>Non riesco a collegarmi</h1>
      <p class="sub">{{ errorMsg }}</p>
    </section>

    <!-- dispositivo in verticale: copre tutto -->
    <div class="rotate" role="alert">
      <svg viewBox="0 0 120 128" aria-hidden="true">
        <rect class="land" x="24" y="54" width="56" height="32" rx="6" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="4 5" stroke-linecap="round" opacity=".55" />
        <g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M52 30 A40 40 0 0 1 92 70" />
          <path d="M97.5 60.5 L92 70 L86.5 60.5" />
        </g>
        <g class="ph" fill="none" stroke="currentColor" stroke-linecap="round">
          <rect x="36" y="42" width="32" height="56" rx="6" stroke-width="4" />
          <path d="M46 51 H58 M46 89 H58" stroke-width="3" />
        </g>
      </svg>
      <p>Ruota il dispositivo in orizzontale</p>
    </div>
  </main>
</template>

<style scoped>
.con{--u:clamp(1px,min(calc(100svh/375),calc(100vw/667)),1.8px);--bg:#000;--ink:#fff;--mute:#b3b3b3;--line:#444;background:#000;color:#fff;color-scheme:dark;height:100vh;height:100dvh;display:flex;flex-direction:column;overflow:hidden;padding:max(calc(8*var(--u)),env(safe-area-inset-top)) max(calc(20*var(--u)),env(safe-area-inset-right)) max(calc(8*var(--u)),env(safe-area-inset-bottom)) max(calc(20*var(--u)),env(safe-area-inset-left))}
header{font:700 calc(13*var(--u))/calc(24*var(--u)) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:.14em;color:#fff;min-height:calc(24*var(--u));white-space:nowrap}
header.off{opacity:.45}
section{flex:1;min-height:0;padding-top:calc(6*var(--u))}
section.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(calc(16*var(--u)),4vw,calc(48*var(--u)));align-items:center}
section.center{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:calc(12*var(--u))}
.col{display:flex;flex-direction:column;gap:calc(12*var(--u));justify-content:center}
h1{margin:0;font:700 clamp(calc(24*var(--u)),7svh,calc(38*var(--u)))/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.03em}
.sub{margin:0 0 calc(4*var(--u));color:var(--mute);font-size:clamp(calc(14*var(--u)),4svh,calc(16*var(--u)))}
.txt{width:100%;font-size:calc(22*var(--u));color:var(--ink);background:none;border:0;border-bottom:2px solid var(--ink);padding:calc(8*var(--u)) 0;min-height:calc(52*var(--u));border-radius:0}
.btn{min-height:calc(56*var(--u));padding:0 calc(22*var(--u));border:1px solid var(--ink);background:none;color:var(--ink);font-weight:500;font-size:calc(18*var(--u));border-radius:calc(999*var(--u));cursor:pointer}
.btn:active{background:color-mix(in srgb,var(--ink) 10%,transparent)}
.btn.go{background:var(--ink);color:var(--bg)}
.btn:disabled{opacity:.3}
/* personalizza: titolo in alto; a sinistra insetti e gradiente, a destra l'anteprima dell'ibrido e i pulsanti (tutto in una schermata, senza scorrere) */
section.cust{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);column-gap:clamp(calc(12*var(--u)),3vw,calc(32*var(--u)));row-gap:2px;padding-bottom:calc(4*var(--u))}
.cust .ct{grid-column:1/-1;font-size:clamp(calc(17*var(--u)),5.4svh,calc(22*var(--u)))}
.cust .cl{display:flex;flex-direction:column;gap:calc(4*var(--u));min-height:0}
.cust .pk{flex:1;min-height:0}
.lab{margin:2px 0 0;font-size:calc(12*var(--u));font-weight:500;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
.sws{display:grid;grid-template-columns:repeat(5,var(--sz));justify-content:space-between;gap:calc(8*var(--u));--sz:clamp(calc(30*var(--u)),10svh,calc(42*var(--u)))}
.sw{position:relative;width:var(--sz);height:var(--sz);padding:0;border:1px solid #555;border-radius:calc(10*var(--u));overflow:hidden;cursor:pointer;background:#000;outline:0 solid #fff;outline-offset:2px}
.sw.on{outline-width:3px;overflow:visible;border-color:#fff}
.sw i{position:absolute;inset:0;border-radius:calc(10*var(--u));background-size:100% 100%;display:block}
.cust .cr{display:flex;flex-direction:column;justify-content:center;gap:calc(4*var(--u));min-height:0}
.prev{flex:1;min-height:0;border:1px solid #444;border-radius:calc(14*var(--u));background:#000}
.pname{margin:0;font:700 clamp(calc(15*var(--u)),4.6svh,calc(18*var(--u)))/1.15 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;text-align:center}
.pdet{margin:-2px 0 0;font-size:calc(11*var(--u));color:var(--mute);text-align:center}
.two-b{display:grid;grid-template-columns:1fr 1fr;gap:calc(8*var(--u));margin-top:2px}
.cust .btn{min-height:clamp(calc(40*var(--u)),13svh,calc(50*var(--u)))}
.btn.sm{padding:0 calc(8*var(--u));font-size:calc(16*var(--u))}
/* controller: pollice sinistro sul joystick, pollice destro su «Interagisci» */
.play{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(calc(130*var(--u)),.7fr);gap:clamp(calc(12*var(--u)),3vw,calc(32*var(--u)));align-items:center;overscroll-behavior:none;touch-action:none}
.left,.right{display:flex;align-items:center;justify-content:center;height:100%}
.right .act{width:100%;height:min(100%,72svh);max-height:calc(220*var(--u));font-size:clamp(calc(18*var(--u)),5svh,calc(24*var(--u)));border-radius:calc(32*var(--u))}
.right.lift{flex-direction:column;justify-content:space-between;gap:calc(12*var(--u));padding:calc(8*var(--u)) 0}
.right.lift .act{height:auto;flex:1;max-height:none;font-size:clamp(calc(16*var(--u)),min(4.6svh,2.6vw),calc(22*var(--u)));border-radius:calc(28*var(--u))}
.right.lift .updown{display:flex;gap:calc(10*var(--u));flex:1;width:100%}
.right.lift .updown .act{flex:1;min-width:0;padding:0}
.mid{display:flex;flex-direction:column;gap:calc(6*var(--u));text-align:center;align-items:center;justify-content:center;min-width:0}
.near{margin:0;font:700 clamp(calc(18*var(--u)),6svh,calc(24*var(--u)))/1.2 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums}
.dep{min-height:calc(44*var(--u));font-size:calc(16*var(--u))}
.depok{margin:0;font:700 calc(16*var(--u))/1.2 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;color:var(--ink)}
.poi{margin:0;min-height:1.3em;font-size:calc(14*var(--u));color:var(--mute)}
.act.enter{font-size:clamp(calc(20*var(--u)),min(6.4svh,2.8vw),calc(28*var(--u)));font-weight:700;line-height:1.15;box-shadow:0 0 0 calc(4*var(--u)) var(--bg),0 0 0 calc(7*var(--u)) var(--ink);animation:pulsa 1.6s ease-in-out infinite}
@keyframes pulsa{50%{box-shadow:0 0 0 calc(4*var(--u)) var(--bg),0 0 0 calc(11*var(--u)) color-mix(in srgb,var(--ink) 35%,transparent)}}
@media (prefers-reduced-motion:reduce){.act.enter{animation:none}}
.who{display:flex;align-items:center;justify-content:center;gap:calc(4*var(--u));margin:0;color:var(--mute);font-size:calc(13*var(--u))}
.ico{height:calc(40*var(--u));width:calc(40*var(--u));flex:none;opacity:.9}
.mini{display:flex;gap:calc(16*var(--u));margin-top:calc(6*var(--u))}
.link{background:none;border:0;color:var(--mute);font-size:calc(13*var(--u));text-decoration:underline;padding:calc(10*var(--u)) calc(4*var(--u));cursor:pointer}
/* avviso: dispositivo in verticale */
.rotate{display:none}
@media (orientation:portrait){
  .rotate{position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:max(20px,3svh);padding:24px;text-align:center;background:var(--bg);color:var(--ink)}
  .rotate svg{display:block;height:clamp(150px,34svh,400px);width:auto;max-width:80vw}
  .rotate p{margin:0;font:700 clamp(20px,3svh,34px)/1.25 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.02em;max-width:18ch}
  .rotate .ph{transform-box:view-box;transform-origin:52px 70px;animation:gira 3.2s cubic-bezier(.65,0,.35,1) infinite}
}
@keyframes gira{0%,18%{transform:rotate(0)}48%,62%{transform:rotate(90deg)}92%,100%{transform:rotate(0)}}
@media (prefers-reduced-motion:reduce){.rotate .ph{animation:none}}
</style>
