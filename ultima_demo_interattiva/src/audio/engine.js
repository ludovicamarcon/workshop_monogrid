// Motore audio del laboratorio (WebAudio, nessuna dipendenza). Portato dal prototipo sound-lab: stesso suono.
// Uso: const e = createEngine(); await e.unlock() (dopo un gesto); e.set(lab, true) a ogni cambio di stato.
import { TR, defaultLab } from './tracks.js'

const hz = m => 440 * Math.pow(2, (m - 69) / 12)

export function createEngine() {
  let ctx = null, out, filt, dly, noise, an, fd
  let lab = defaultLab(0)
  let master = 70 // 0-100, come il "Volume" del prototipo
  let running = false, step = 0, nextT = 0, timer = 0
  const listeners = new Set()

  function init() {
    if (ctx) return
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    ctx.onstatechange = () => { sync(); listeners.forEach(f => f(ctx.state)) }
    out = ctx.createGain(); filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = .8
    const comp = ctx.createDynamicsCompressor()
    out.connect(filt); filt.connect(comp); comp.connect(ctx.destination)
    an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = .8; comp.connect(an)
    fd = new Uint8Array(an.frequencyBinCount)
    dly = ctx.createDelay(1); const fb = ctx.createGain(); fb.gain.value = .38
    dly.connect(fb); fb.connect(dly); dly.connect(out)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    applyMix()
  }
  function applyMix() {
    if (!ctx) return
    const t = ctx.currentTime
    filt.frequency.setTargetAtTime(250 * Math.pow(16000 / 250, lab.filtro / 100), t, .03)
    out.gain.setTargetAtTime(Math.pow(master / 100, 1.5), t, .03)
    dly.delayTime.setTargetAtTime(60 / lab.bpm * .75, t, .05)
  }

  // ---- strumenti ----
  function tone(type, f, t, o) {
    const a = o.a ?? .005, d = o.d ?? .2, v = o.v ?? .2
    const os = ctx.createOscillator(); os.type = type; os.frequency.value = f; os.detune.value = o.det || 0
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t)
    g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d)
    let n = os
    if (o.cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.cut; os.connect(lp); n = lp }
    n.connect(g); g.connect(out)
    if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(dly) }
    os.start(t); os.stop(t + a + d + .05)
  }
  function kick(t, lv) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .12)
    g.gain.setValueAtTime(.9 * lv, t); g.gain.exponentialRampToValueAtTime(.001, t + .35)
    o.connect(g); g.connect(out); o.start(t); o.stop(t + .4)
  }
  function nz(t, type, f, d, v) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f
    const g = ctx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d)
    s.connect(b); b.connect(g); g.connect(out); s.start(t); s.stop(t + d + .02)
  }
  const snare = (t, lv) => { nz(t, 'bandpass', 1800, .18, .45 * lv); tone('triangle', 190, t, { d: .1, v: .25 * lv }) }
  const hat = (t, sd, lv) => nz(t, 'highpass', 7500, sd ? .09 : .045, (sd ? .2 : .15) * lv)

  // un passo della sequenza (16 per battuta, 4 battute). I livelli 0-100 moltiplicano il volume di ogni strato (100 = prototipo).
  function play(s, t) {
    const T = TR[lab.traccia], g = lab.griglia, i = s % 16, bar = Math.floor(s / 16) % 4, ch = T.prog[bar]
    const lv = lab.livelli.map(v => v / 100)
    const sd = 60 / lab.bpm / 4
    const tt = (i % 2 && T.swing) ? t + T.swing * sd : t
    if (lv[0] > 0) {
      if (g[i]) kick(tt, lv[0])
      if (g[16 + i]) snare(tt, lv[0])
      if (g[32 + i]) hat(tt, i % 4 === 2, lv[0])
    }
    const base = T.root + lab.tono + ch.r
    if (lv[1] > 0 && T.bass[i] === 'x') tone(T.bassW, hz(base), tt, { d: sd * 1.6, v: .3 * lv[1], cut: T.bassW === 'sine' ? 0 : 500 })
    if (lv[2] > 0 && T.pad[i] === 'x')
      ch.t.forEach((x, k) => tone(T.padW, hz(base + 24 + x), tt, { a: T.padA, d: T.padLen * sd, v: T.padV * lv[2], cut: T.padCut, det: k % 2 ? 6 : -6, send: T.send * .5 }))
    const L = T.lead[i]
    if (lv[3] > 0 && L !== '.') {
      const n = +L, len = ch.t.length, note = base + (T.leadOct - T.root) + ch.t[n % len] + 12 * Math.floor(n / len)
      tone(T.leadW, hz(note), tt, { d: T.leadLen, v: T.leadV * lv[3], cut: T.leadW === 'sine' ? 0 : 3000, send: T.send })
    }
  }
  function sched() {
    while (nextT < ctx.currentTime + .12) {
      play(step, nextT)
      nextT += 60 / lab.bpm / 4; step++
    }
  }
  function start() { if (running) return; running = true; step = 0; nextT = ctx.currentTime + .08; applyMix(); timer = setInterval(sched, 25) }
  function stop() { if (!running) return; running = false; clearInterval(timer) }

  let wantPlay = false
  // parte o si ferma secondo `wantPlay` e lo stato del contesto (se e' sospeso non suona)
  function sync() {
    const go = wantPlay && ctx && ctx.state === 'running'
    if (go) start(); else stop()
  }

  return {
    // da chiamare in un gesto (clic, tasto, tocco): crea il contesto audio e lo avvia
    async unlock() {
      init()
      try { await ctx.resume() } catch {}
      sync()
      return ctx.state === 'running'
    },
    // prova a creare il contesto senza gesto (funziona solo se il browser lo permette)
    prepare() { init(); return ctx.state === 'running' },
    // nuovo stato del laboratorio; `active` = siamo nella scena del laboratorio
    set(l, active = true) {
      lab = l; wantPlay = !!(active && l.playing)
      applyMix(); sync()
    },
    setMaster(v) { master = Math.max(0, Math.min(100, +v || 0)); applyMix() },
    onState(f) { listeners.add(f); return () => listeners.delete(f) },
    get state() { return ctx ? ctx.state : 'none' },
    get analyser() { return an || null },
    get running() { return running },
  }
}
