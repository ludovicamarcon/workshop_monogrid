<script setup>
// Telefono (in orizzontale): pannello di controllo. Passi: nome -> insetto -> personalizza -> conferma -> joystick.
// Nel giardino il joystick muove l'utente; l'insetto scelto e' la guida che fa strada verso il laboratorio USMA Radio.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import Joystick from './Joystick.vue'
import LabConsole from './LabConsole.vue'
import { useRoom } from './useRoom.js'
import { A, ANT } from './insects.js'

const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase()
const step = ref(room ? 'name' : 'error') // name | pick | custom | play | ended | error
const local = reactive({ username: '', insect: { cur: 0, h: 8, w: 1, a: 3 } })
let inited = false
const errorMsg = ref(room ? '' : 'Manca il codice. Inquadra di nuovo il QR del totem.')

const audioOn = ref(false) // il totem ha sbloccato l'audio (lo dice lui)
const near = ref(null) // punto di interesse vicino all'utente, o la porta del laboratorio (lo dice il totem)
function onMessage(m) {
  if (m.type === 'near') near.value = m.near
  if (m.type === 'audio') audioOn.value = m.on === true
  if (m.type === 'reset') step.value = 'ended'
  if (m.type === 'error') { step.value = m.code === 'no-room' ? 'ended' : 'error'; errorMsg.value = m.message; stopped = true }
}
let stopped = false
const { status, state, send, sendInput } = useRoom(() => room, 'console', onMessage)

watch(state, s => {
  if (!s || stopped) return
  if (!inited) {
    inited = true
    local.username = s.username
    Object.assign(local.insect, s.insect)
    if (s.done) step.value = 'play'
    else if (s.username) step.value = 'pick'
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
function pick(i) {
  local.insect.cur = i
  Object.assign(local.insect, A[i].d)
  patch({ insect: { ...local.insect } })
  step.value = 'custom'
}
function setIns(k, v) { local.insect[k] = +v; patch({ insect: { [k]: +v } }) }
function confirm() { flush(); send({ type: 'done' }) }
function edit() { stopStick(); step.value = 'custom'; patch({ insect: { cur: local.insect.cur } }) }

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
const inLab = computed(() => step.value === 'play' && state.value?.scene === 'laboratorio')
const guida = computed(() => state.value?.guida || { stato: 'va', dist: 0 })
const atLab = computed(() => near.value?.tipo === 'laboratorio') // alla porta: «Interagisci» diventa «Entra nel laboratorio»
const guidaTxt = computed(() => {
  const g = guida.value, m = g.dist > 0 ? ` · ${g.dist} m` : ''
  if (atLab.value) return 'Sei arrivato al laboratorio USMA Radio'
  if (g.stato === 'attesa') return 'La guida ti aspetta. Avvicinati!' + m
  return 'Segui la guida verso USMA' + m
})
const poiTxt = computed(() => (near.value && !atLab.value ? 'Qui vicino: ' + near.value.nome : ''))
// prova a bloccare lo schermo in orizzontale (su iPhone non funziona: c'e' l'avviso «Ruota il telefono»)
function lockLandscape() {
  try { const r = screen.orientation?.lock?.('landscape'); r && r.catch && r.catch(() => {}) } catch {}
}
onMounted(() => { lockLandscape(); window.addEventListener('pointerdown', lockLandscape, { once: true }) })
const backToGarden = () => send({ type: 'scene', scene: 'giardino' })
function endSession() { send({ type: 'reset' }); step.value = 'ended' }

const steps = ['name', 'pick', 'custom', 'play']
const idx = computed(() => steps.indexOf(step.value))
const sliders = [
  { k: 'h', l: 'Colore', max: 359, hue: true, fmt: v => v + '°' },
  { k: 'w', l: 'Numero di ali', max: 2, fmt: v => (v + 1) * 2 + ' ali' },
  { k: 'a', l: 'Stile antenne', max: 3, fmt: v => ANT[v] },
]
</script>

<template>
  <main class="con">
    <header>
      <span>Università di San Marino</span>
      <ol v-if="idx >= 0" class="dots" aria-hidden="true">
        <li v-for="(s, i) in steps" :key="s" :class="{ on: i <= idx }" />
      </ol>
      <span v-if="status !== 'open' && step !== 'ended' && step !== 'error'" class="off">Riconnessione…</span>
      <span v-else class="code">{{ room }}</span>
    </header>

    <!-- a. nome -->
    <section v-if="step === 'name'" class="two">
      <div class="col">
        <h1>Come ti chiami?</h1>
        <p class="sub">Il tuo nome comparirà sullo schermo grande.</p>
      </div>
      <div class="col">
        <input class="txt" type="text" :value="local.username" maxlength="14" autocomplete="off" autofocus
               placeholder="Il tuo nome" @input="onName" @keyup.enter="nameOk && (step = 'pick')" />
        <button class="btn go" type="button" :disabled="!nameOk" @click="step = 'pick'">Avanti</button>
      </div>
    </section>

    <!-- b. insetto -->
    <section v-else-if="step === 'pick'" class="two">
      <div class="col">
        <h1>Scegli il tuo insetto</h1>
        <p class="sub">Ciao {{ local.username }}. Sarà la tua guida.</p>
        <button class="btn" type="button" @click="step = 'name'">Indietro</button>
      </div>
      <div class="grid">
        <button v-for="(a, i) in A" :key="a.it" class="big" type="button" :aria-pressed="local.insect.cur === i" @click="pick(i)">
          {{ a.it }}
        </button>
      </div>
    </section>

    <!-- c. personalizza -->
    <section v-else-if="step === 'custom'" class="two">
      <div class="col">
        <h1>{{ A[local.insect.cur].it }}</h1>
        <p class="sub">Guarda lo schermo grande mentre cambi.</p>
        <div class="actions">
          <button class="btn" type="button" @click="step = 'pick'">Indietro</button>
          <button class="btn go" type="button" @click="confirm">Conferma</button>
        </div>
      </div>
      <div class="sliders">
        <div v-for="s in sliders" :key="s.k" class="row">
          <label :for="'s-' + s.k">{{ s.l }}</label>
          <output>{{ s.fmt(local.insect[s.k]) }}</output>
          <input :id="'s-' + s.k" type="range" min="0" :max="s.max" step="1" :class="{ hue: s.hue }"
                 :value="local.insect[s.k]" :style="{ '--v': (local.insect[s.k] / s.max * 100) + '%' }"
                 @input="setIns(s.k, $event.target.value)" />
        </div>
      </div>
    </section>

    <!-- d. laboratorio: scelta e modifica della soundtrack -->
    <LabConsole v-else-if="inLab" :server="state.lab || {}" :audio-on="audioOn" :send="send" @back="backToGarden" />

    <!-- e. controller: joystick a sinistra, informazioni al centro, «Interagisci» a destra -->
    <section v-else-if="step === 'play'" class="play">
      <div class="left"><Joystick @move="onStick" /></div>
      <div class="mid">
        <p class="near" :class="{ on: atLab }">{{ guidaTxt }}</p>
        <p class="poi" :class="{ on: poiTxt }">{{ poiTxt }}</p>
        <p class="who">{{ local.username }} · guida: {{ A[local.insect.cur].it }}</p>
        <div class="mini">
          <button class="link" type="button" @click="edit">Modifica insetto</button>
          <button class="link" type="button" @click="endSession">Termina sessione</button>
        </div>
      </div>
      <div class="right lift">
        <button v-for="b in [{ z: 1, t: 'Su' }, { z: -1, t: 'Giù' }]" :key="b.z" class="btn go act" type="button"
                @pointerdown="onLift(b.z)" @pointerup="onLift(0)" @pointercancel="onLift(0)" @pointerleave="onLift(0)" @contextmenu.prevent>{{ b.t }}</button>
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

    <!-- telefono in verticale: copre tutto -->
    <div class="rotate" role="alert">
      <svg viewBox="0 0 64 64" width="96" height="96" aria-hidden="true">
        <rect class="ph" x="22" y="8" width="20" height="36" rx="4" fill="none" stroke="currentColor" stroke-width="3" />
        <path d="M14 52 A22 22 0 0 0 50 52 M50 52 l-1 -7 M50 52 l-7 1" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
      </svg>
      <p>Ruota il telefono in orizzontale</p>
    </div>
  </main>
</template>

<style scoped>
.con{height:100vh;height:100dvh;display:flex;flex-direction:column;overflow:hidden;padding:max(8px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:13px;color:var(--mute);min-height:24px}
.code{font-variant-numeric:tabular-nums;letter-spacing:.04em}
.off{color:#c0392b}
.dots{display:flex;gap:6px;list-style:none;padding:0;margin:0;flex:1;max-width:240px}
.dots li{flex:1;height:3px;border-radius:2px;background:var(--line)}
.dots li.on{background:var(--ink)}
section{flex:1;min-height:0;padding-top:6px}
section.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(16px,4vw,48px);align-items:center}
section.center{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:12px}
.col{display:flex;flex-direction:column;gap:12px;justify-content:center}
h1{margin:0;font:600 clamp(24px,7svh,38px)/1.1 Inter,sans-serif;letter-spacing:-.03em}
.sub{margin:0 0 4px;color:var(--mute);font-size:clamp(14px,4svh,16px)}
.txt{width:100%;font-size:22px;color:var(--ink);background:none;border:0;border-bottom:2px solid var(--ink);padding:8px 0;min-height:52px;border-radius:0}
.btn{min-height:56px;padding:0 22px;border:1px solid var(--ink);background:none;color:var(--ink);font-weight:500;font-size:18px;border-radius:999px;cursor:pointer}
.btn:active{background:color-mix(in srgb,var(--ink) 10%,transparent)}
.btn.go{background:var(--ink);color:var(--bg)}
.btn:disabled{opacity:.3}
.grid{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,1fr);gap:12px;align-self:stretch;padding:4px 0 8px}
.big{border:1px solid var(--line);border-radius:20px;background:none;color:var(--ink);font-size:20px;font-weight:500;cursor:pointer}
.big:active,.big[aria-pressed=true]{border:2px solid var(--ink)}
.sliders{display:flex;flex-direction:column;justify-content:center;gap:4px}
.row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;column-gap:12px}
.row label{font-weight:500}
.row output{color:var(--mute);white-space:nowrap}
.row input{grid-column:1/-1}
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:52px;background:none;margin:0;cursor:pointer;touch-action:pan-y}
input[type=range]::-webkit-slider-runnable-track{height:4px;background:linear-gradient(var(--ink),var(--ink)) 0/var(--v,0%) 100% no-repeat,var(--line)}
input[type=range]::-moz-range-track{height:4px;background:linear-gradient(var(--ink),var(--ink)) 0/var(--v,0%) 100% no-repeat,var(--line)}
input[type=range].hue::-webkit-slider-runnable-track{height:10px;border-radius:5px;background:linear-gradient(90deg,hsl(0 80% 55%),hsl(60 85% 55%),hsl(120 60% 45%),hsl(180 70% 45%),hsl(240 75% 60%),hsl(300 70% 55%),hsl(360 80% 55%))}
input[type=range].hue::-moz-range-track{height:10px;border-radius:5px;background:linear-gradient(90deg,hsl(0 80% 55%),hsl(60 85% 55%),hsl(120 60% 45%),hsl(180 70% 45%),hsl(240 75% 60%),hsl(300 70% 55%),hsl(360 80% 55%))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:32px;height:32px;margin-top:-14px;border-radius:50%;background:var(--bg);border:3px solid var(--ink)}
input[type=range].hue::-webkit-slider-thumb{margin-top:-11px}
input[type=range]::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:var(--bg);border:3px solid var(--ink)}
.actions{display:flex;gap:10px;padding-top:8px}
.actions .go{flex:1}
/* controller: pollice sinistro sul joystick, pollice destro su «Interagisci» */
.play{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(130px,.55fr);gap:clamp(12px,3vw,32px);align-items:center;overscroll-behavior:none;touch-action:none}
.left,.right{display:flex;align-items:center;justify-content:center;height:100%}
.right .act{width:100%;height:min(100%,72svh);max-height:220px;font-size:clamp(18px,5svh,24px);border-radius:32px}
.right.lift{flex-direction:column;justify-content:space-between;gap:12px;padding:8px 0}
.right.lift .act{height:auto;flex:1;max-height:none}
.mid{display:flex;flex-direction:column;gap:6px;text-align:center;align-items:center;justify-content:center;min-width:0}
.near{margin:0;font:600 clamp(18px,6svh,24px)/1.2 Inter,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums}
.poi{margin:0;min-height:1.3em;font-size:14px;color:var(--mute)}
.act.enter{font-size:clamp(20px,6.4svh,28px);font-weight:600;line-height:1.15;box-shadow:0 0 0 4px var(--bg),0 0 0 7px var(--ink);animation:pulsa 1.6s ease-in-out infinite}
@keyframes pulsa{50%{box-shadow:0 0 0 4px var(--bg),0 0 0 11px color-mix(in srgb,var(--ink) 35%,transparent)}}
@media (prefers-reduced-motion:reduce){.act.enter{animation:none}}
.who{margin:0;color:var(--mute);font-size:13px}
.mini{display:flex;gap:16px;margin-top:6px}
.link{background:none;border:0;color:var(--mute);font-size:13px;text-decoration:underline;padding:10px 4px;cursor:pointer}
/* avviso: telefono in verticale */
.rotate{display:none}
@media (orientation:portrait){
  .rotate{position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;text-align:center;background:var(--bg);color:var(--ink)}
  .rotate p{margin:0;font:600 24px/1.2 Inter,sans-serif;letter-spacing:-.02em}
  .rotate .ph{transform-origin:32px 26px;animation:ruota 2.6s ease-in-out infinite}
}
@keyframes ruota{0%,25%{transform:rotate(0)}65%,100%{transform:rotate(-90deg)}}
@media (prefers-reduced-motion:reduce){.rotate .ph{animation:none}}
</style>
