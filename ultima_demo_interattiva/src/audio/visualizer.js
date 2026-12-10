// Visualizzatore del laboratorio (dal prototipo sound-lab): 4 stili in stile neon morbido, che seguono lo spettro dell'AnalyserNode.
// Uso: const v = createVisualizer(canvas); a ogni frame v.draw(tempoInSecondi, { analyser, playing, traccia, sens, stile })
export const STILI = ['Onde neon', 'Sfera', 'Echi', 'Barre a puntini']

const NB = 64
const PINK = '#ff3cac', VIO = '#8f5bff', CYA = '#2bd2ff', ORA = '#ff9a3c'
// colori degli Echi per traccia: [cuore chiaro, cuore, bordo medio, bordo esterno, sfondo]
const PAL = [
  ['#ffa0ae', '#ff5a6e', '#ff3cac', '#6a4bff', 'rgba(40,14,30,.45)'],
  ['#ffe08a', '#ffb03c', '#ff6a4a', '#d93a8a', 'rgba(38,26,16,.45)'],
  ['#e2ccff', '#b388ff', '#ff4fd8', '#3a6bff', 'rgba(20,14,44,.45)'],
  ['#b8f8ff', '#4dd0e1', '#3aa0ff', '#6a6bff', 'rgba(10,34,44,.45)']]

export function createVisualizer(cv) {
  const vc = cv.getContext('2d')
  const sp = new Float32Array(NB), tmp = new Float32Array(NB), peaks = new Float32Array(NB)
  const spark = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6.28 }))
  let fd = new Uint8Array(512)
  let cur = 0

  function size() {
    const d = Math.min(2, devicePixelRatio || 1)
    const w = Math.max(1, Math.round(cv.clientWidth * d)), h = Math.max(1, Math.round(cv.clientHeight * d))
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
    return d
  }
  function spectrum(ts, an, playing, sens) {
    const live = !!an && playing
    if (live) { if (fd.length !== an.frequencyBinCount) fd = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(fd) }
    else for (let i = 0; i < fd.length; i++) fd[i] *= .92
    for (let i = 0; i < NB; i++) {
      const idx = Math.floor(Math.pow(i / NB, 1.6) * fd.length * .6) + 1
      const idle = .06 * (1 + Math.sin(ts * 1.2 + i * .35))
      sp[i] = sp[i] * .82 + (Math.min(1.5, fd[idx] / 255 * sens) * (live ? 1 : 0) + idle) * .18
    }
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < NB; i++) tmp[i] = (sp[Math.max(0, i - 1)] + 2 * sp[i] + sp[Math.min(NB - 1, i + 1)]) / 4
      sp.set(tmp)
    }
    let s = 0; for (let i = 0; i < 5; i++) s += sp[i]; return Math.min(1, s / 5)
  }
  const envAt = x => { const p = Math.abs(x - .5) * 2 * (NB - 1) * .85; const i = Math.floor(p), f = p - i; return sp[i] * (1 - f) + sp[Math.min(NB - 1, i + 1)] * f }
  function curve(pts, close) {
    const n = pts.length
    vc.moveTo((pts[0][0] + pts[n - 1][0]) / 2 * (close ? 1 : 0) + (close ? 0 : pts[0][0]), (pts[0][1] + pts[n - 1][1]) / 2 * (close ? 1 : 0) + (close ? 0 : pts[0][1]))
    for (let i = 0; i < (close ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n]
      vc.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    }
    if (!close) { const l = pts[n - 1]; vc.lineTo(l[0], l[1]) }
  }

  function drawWaves(w, h, d, ts) {
    const cy = h / 2, N = 40
    const g = vc.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, CYA); g.addColorStop(.3, VIO); g.addColorStop(.55, PINK); g.addColorStop(.8, VIO); g.addColorStop(1, CYA)
    for (let pass = 0; pass < 2; pass++) {
      vc.filter = 'blur(' + (pass ? 1.2 : 16) * d + 'px)'
      for (let k = 0; k < 6; k++) {
        const f = 2.2 + k * 1.3, ph = ts * (.5 + k * .22) * (k % 2 ? -1 : 1), amp = h * (.3 - k * .035)
        const top = [], bot = []
        for (let i = 0; i <= N; i++) {
          const x = i / N, taper = Math.pow(Math.sin(Math.PI * x), 1.5)
          const a = envAt(x) * .8 * taper * (.6 + .4 * Math.sin(x * f * Math.PI + ph)) * amp
          top.push([x * w, cy - a]); bot.push([x * w, cy + a])
        }
        vc.beginPath(); curve(top.concat(bot.slice().reverse()), true)
        vc.globalAlpha = pass ? .03 : .09; vc.fillStyle = g; vc.fill()
        vc.globalAlpha = pass ? .7 : .22; vc.strokeStyle = g; vc.lineWidth = (pass ? 1.3 : 5) * d
        vc.beginPath(); curve(top, false); vc.stroke()
        vc.beginPath(); curve(bot, false); vc.stroke()
      }
    }
    vc.filter = 'blur(' + 10 * d + 'px)'
    const cg = vc.createLinearGradient(w * .1, 0, w * .9, 0)
    cg.addColorStop(0, 'rgba(255,255,255,0)'); cg.addColorStop(.5, 'rgba(255,200,240,.9)'); cg.addColorStop(1, 'rgba(255,255,255,0)')
    vc.globalAlpha = .3; vc.strokeStyle = cg; vc.lineWidth = 3 * d; vc.beginPath(); vc.moveTo(w * .1, cy); vc.lineTo(w * .9, cy); vc.stroke()
    vc.filter = 'none'; vc.globalAlpha = 1
  }
  function drawSphere(w, h, d, ts, b) {
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .2 * (1 + b * .2)
    vc.filter = 'none'
    const halo = vc.createRadialGradient(cx, cy, R * .5, cx, cy, R * 2.6)
    halo.addColorStop(0, 'rgba(143,91,255,.28)'); halo.addColorStop(1, 'rgba(143,91,255,0)')
    vc.fillStyle = halo; vc.fillRect(0, 0, w, h)
    vc.filter = 'blur(' + 14 * d + 'px)'
    const cr = R * (.6 + b * .3)
    const core = vc.createRadialGradient(cx, cy + cr * .15, 0, cx, cy, cr)
    core.addColorStop(0, '#ffd9a0'); core.addColorStop(.3, ORA); core.addColorStop(.6, PINK); core.addColorStop(.8, 'rgba(110,90,255,.7)'); core.addColorStop(1, 'rgba(110,90,255,0)')
    vc.globalAlpha = .8; vc.fillStyle = core; vc.beginPath(); vc.arc(cx, cy, cr, 0, 6.283); vc.fill(); vc.globalAlpha = 1
    vc.filter = 'blur(' + .6 * d + 'px)'; vc.lineWidth = 1 * d
    for (let i = 0; i < 16; i++) {
      const r0 = R * (.55 + i * .075), pts = []
      for (let j = 0; j < 48; j++) {
        const a = j / 48 * 6.283, r = r0 + sp[(j + i * 3) % NB] * R * .1 + Math.sin(a * 3 + ts * .8 + i * .4) * R * .012
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
      }
      vc.strokeStyle = 'hsl(' + (320 - i * 7) + ',90%,82%)'; vc.globalAlpha = Math.max(.1, .4 - i * .02)
      vc.beginPath(); curve(pts, true); vc.stroke()
    }
    vc.globalAlpha = 1; vc.filter = 'blur(' + .8 * d + 'px)'
    const S = 72
    for (let i = 0; i < S; i++) {
      const a = i / S * 6.283 + ts * .08, v = sp[Math.floor(i / S * NB * .8)], r0 = R * 1.85, L = v * R * 1.1
      vc.strokeStyle = i % 3 ? '#ffffff' : '#8ff3ff'; vc.globalAlpha = .18 + v * .5; vc.lineWidth = .8 * d
      vc.beginPath(); vc.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); vc.lineTo(cx + Math.cos(a) * (r0 + L), cy + Math.sin(a) * (r0 + L)); vc.stroke()
      vc.fillStyle = '#fff'; vc.globalAlpha = .5 + v * .4; vc.beginPath(); vc.arc(cx + Math.cos(a) * (r0 + L), cy + Math.sin(a) * (r0 + L), (1.2 + v * 2) * d, 0, 6.283); vc.fill()
    }
    vc.filter = 'none'; vc.globalAlpha = 1
  }
  function drawEchoes(w, h, d, ts, b) {
    const P = PAL[cur]
    vc.globalCompositeOperation = 'source-over'
    const cy = h / 2, N = 90
    // lobi: centro, larghezza, banda dello spettro (il centrale segue i bassi)
    const L = [[.5, .075, 2], [.335, .055, 9], [.665, .055, 11], [.2, .045, 18], [.8, .045, 22], [.09, .035, 30], [.91, .035, 34]]
    const H = x => {
      let s = 0; L.forEach(([c, wd, band], i) => {
        const a = (.12 + sp[band] * 1.5) * (1 + .08 * Math.sin(ts * 1.3 + i * 1.7))
        s += a * Math.exp(-Math.pow((x - c) / wd, 2))
      }); return s * h * .2
    }
    const outline = k => {
      const top = [], bot = []
      for (let i = 0; i <= N; i++) { const x = .02 + .96 * i / N, y = H(x) * k; top.push([x * w, cy - y]); bot.push([x * w, cy + y]) }
      return top.concat(bot.reverse())
    }
    const layers = [[1.12, 10, P[3], .9], [.9, 8, P[2], .95], [.66, 6, null, 1]]
    layers.forEach(([k, bl, col, al]) => {
      vc.filter = 'blur(' + bl * d + 'px)'
      let f = col
      if (!col) {
        const g = vc.createLinearGradient(0, cy - h * .3, 0, cy + h * .3)
        g.addColorStop(0, P[1]); g.addColorStop(.5, P[0]); g.addColorStop(1, P[1]); f = g
      }
      vc.globalAlpha = al; vc.fillStyle = f; vc.beginPath(); curve(outline(k), true); vc.fill()
    })
    // cuore scuro del lobo centrale
    vc.filter = 'blur(' + 7 * d + 'px)'; vc.globalAlpha = .8
    const cr = H(.5) * .5
    vc.fillStyle = '#2a1218'; vc.beginPath(); vc.ellipse(w / 2, cy, w * .012 * (1 + b * 1.5), Math.max(4 * d, cr), 0, 0, 6.283); vc.fill()
    // linea centrale luminosa
    vc.filter = 'blur(' + 1 * d + 'px)'; vc.globalAlpha = .95
    const lg = vc.createLinearGradient(w * .03, 0, w * .97, 0)
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.15, 'rgba(255,235,245,.9)'); lg.addColorStop(.85, 'rgba(255,235,245,.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)')
    vc.strokeStyle = lg; vc.lineWidth = 2 * d; vc.beginPath(); vc.moveTo(w * .03, cy); vc.lineTo(w * .97, cy); vc.stroke()
    vc.filter = 'blur(' + 6 * d + 'px)'; vc.globalAlpha = .7; vc.fillStyle = '#fff'
    vc.beginPath(); vc.arc(w / 2, cy, (3 + b * 8) * d, 0, 6.283); vc.fill()
    vc.filter = 'none'; vc.globalAlpha = 1
  }
  function drawDots(w, h, d, ts, b) {
    const cols = 44, cy = h / 2, dot = Math.max(5 * d, w / cols * .36), rows = Math.floor(h * .42 / (dot * 1.5))
    vc.filter = 'blur(' + .7 * d + 'px)'
    for (let i = 0; i < cols; i++) {
      const v = Math.min(1, sp[Math.floor(i / cols * NB * .85)] * 1.2), n = Math.floor(v * rows)
      peaks[i] = Math.max(n, peaks[i] - .12)
      const x = (i + .5) * (w / cols)
      for (let r = 0; r < n; r++) {
        const t = r / rows
        vc.fillStyle = 'hsl(' + (110 - t * 85) + ',100%,' + (52 + t * 12) + '%)'
        for (const s of [-1, 1]) { vc.globalAlpha = (s > 0 ? .5 : .95) * (1 - t * .2); vc.beginPath(); vc.arc(x, cy + s * (r + 1) * dot * 1.5, dot * .45 * (1 - t * .15), 0, 6.283); vc.fill() }
      }
      const pr = Math.floor(peaks[i]); vc.fillStyle = '#fff'; vc.globalAlpha = .85
      for (const s of [-1, 1]) { vc.beginPath(); vc.arc(x, cy + s * (pr + 2) * dot * 1.5, dot * .35, 0, 6.283); vc.fill() }
    }
    vc.filter = 'blur(' + 1.2 * d + 'px)'; vc.fillStyle = '#ffffff'
    spark.forEach(s => { vc.globalAlpha = (.15 + .85 * (.5 + .5 * Math.sin(ts * 2.5 + s.p))) * Math.min(1, b * 2 + .2); vc.beginPath(); vc.arc(s.x * w, s.y * h, 1.8 * d, 0, 6.283); vc.fill() })
    vc.filter = 'none'; vc.globalAlpha = 1
  }
  const DRAW = [drawWaves, drawSphere, drawEchoes, drawDots]
  let lastStile = -1

  return {
    draw(ts, { analyser = null, playing = false, traccia = 0, sens = 1, stile = 2 } = {}) {
      cur = Math.max(0, Math.min(3, traccia | 0))
      const vz = Math.max(0, Math.min(3, stile | 0))
      const d = size(), w = cv.width, h = cv.height
      if (vz !== lastStile) { lastStile = vz; vc.filter = 'none'; vc.clearRect(0, 0, w, h) }
      const b = spectrum(ts, analyser, playing, sens)
      vc.filter = 'none'; vc.globalCompositeOperation = 'source-over'; vc.globalAlpha = 1
      vc.fillStyle = vz === 2 ? PAL[cur][4] : 'rgba(0,0,0,.32)'; vc.fillRect(0, 0, w, h)
      vc.globalCompositeOperation = vz === 2 ? 'source-over' : 'lighter'
      DRAW[vz](w, h, d, ts, b)
      vc.globalCompositeOperation = 'source-over'; vc.filter = 'none'
    },
    // livello medio dello spettro (0-1): per i test e per eventuali effetti
    get level() { let s = 0; for (let i = 0; i < NB; i++) s += sp[i]; return s / NB },
  }
}
