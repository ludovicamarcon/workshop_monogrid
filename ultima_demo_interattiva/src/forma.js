// Forma congelata degli oggetti del giardino: la sfera del Sound Lab (con le spine che seguono lo spettro) fotografata
// nel momento della CONFERMA. Vale come «un frame» dell'oggetto modificato da BPM, beat, equalizzatore, tonalita' e materiale.
//
// Formato: FORMA_N raggi, uno per ogni punto di un reticolo di Fibonacci sulla sfera (stesse direzioni nel lab e nel giardino),
// ognuno in un byte (0-255 -> FORMA_RMIN..FORMA_RMAX = 0,2..3,4; 0.85 e' la sfera a riposo) e il tutto in base64: 684 caratteri.
// Usato da: public/lab/index.html (cattura, ha una copia del reticolo), worker/index.ts (validazione),
// src/formaGeo.js (geometria), src/oggettiProva.js (forme degli oggetti di prova) e dal giardino (ripiego per gli oggetti vecchi).
export const FORMA_N = 512
export const FORMA_RMIN = 0.2
export const FORMA_RMAX = 3.4
export const FORMA_REST = 0.85 // raggio della sfera a riposo nel lab
export const FORMA_B64 = 4 * Math.ceil(FORMA_N / 3) // lunghezza della stringa base64

// direzioni del reticolo (x, y, z per punto; y verso l'alto). Stessa formula nel lab: se la cambi, cambia anche li'.
export const reticolo = () => {
  const d = new Float32Array(FORMA_N * 3)
  for (let k = 0; k < FORMA_N; k++) {
    const y = 1 - 2 * (k + 0.5) / FORMA_N, rr = Math.sqrt(1 - y * y), a = k * 2.399963
    d[k * 3] = Math.cos(a) * rr; d[k * 3 + 1] = y; d[k * 3 + 2] = Math.sin(a) * rr
  }
  return d
}

const codifica = bytes => { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s) }
// base64 -> byte, oppure null se non e' una forma valida (lunghezza, caratteri, codifica non canonica)
export const decodifica = b64 => {
  if (typeof b64 !== 'string' || b64.length !== FORMA_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null
  let s
  try { s = atob(b64) } catch { return null }
  if (s.length !== FORMA_N) return null
  const b = new Uint8Array(FORMA_N)
  for (let i = 0; i < FORMA_N; i++) b[i] = s.charCodeAt(i)
  return codifica(b) === b64 ? b : null
}
// raggi (Float32Array) da una forma in base64; null se non valida
export const raggi = b64 => {
  const b = decodifica(b64)
  if (!b) return null
  const r = new Float32Array(FORMA_N)
  for (let i = 0; i < FORMA_N; i++) r[i] = FORMA_RMIN + b[i] / 255 * (FORMA_RMAX - FORMA_RMIN)
  return r
}
const quantizza = r => Math.max(0, Math.min(255, Math.round((r - FORMA_RMIN) / (FORMA_RMAX - FORMA_RMIN) * 255)))

// ---- forma ricostruita dai parametri (oggetti di prova e oggetti vecchi senza forma): stessa idea del lab, ma senza musica ----
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
// risposta dell'equalizzatore in dB (come nel lab)
const eqResp = (eq, f) => {
  const l = Math.log(f); let r = 0
  for (const o of eq) {
    const L = Math.log(o.f), g = +o.g || 0
    r += o.t === 'lowshelf' ? g / (1 + Math.exp((l - L) * 3.2)) : o.t === 'highshelf' ? g / (1 + Math.exp(-(l - L) * 3.2)) : g * Math.exp(-Math.pow(l - L, 2) / (2 * 0.25))
  }
  return r
}
const conta = (b, da) => { let n = 0; for (let i = da; i < da + 16; i++) if (b[i] === '1') n++; return n }
const SPIKES = 36
const MAT_SPINE = [0.85, 1, 0.9, 1, 1.15] // acciaio, corteccia, cemento, vetro, pelo: quanto escono le spine

// o: { materiale (0-4), traccia (0-3), bpm, tonalita, beat ('' o 48 caratteri 0/1), eq: [{t,f,g,q}] }. Deterministica: stessi parametri, stessa forma.
export function formaDaParametri(o) {
  const eq = Array.isArray(o.eq) ? o.eq : []
  const beat = typeof o.beat === 'string' && o.beat.length === 48 ? o.beat : ''
  const ma = Math.max(0, Math.min(4, o.materiale | 0)), bpm = +o.bpm || 100, to = +o.tonalita || 0
  const R = rng(hashStr([ma, o.traccia | 0, bpm, to, beat, eq.map(e => [e.t, e.f, e.g, e.q].join(',')).join(';')].join('|')))
  const eqF = f => Math.pow(2, clamp(eqResp(eq, f), -12, 12) / 22) // +12 dB = x1,5; -12 dB = x0,7
  const eB = eqF(100), eM = eqF(1000), eH = eqF(6000)
  const kC = beat ? Math.min(1, conta(beat, 0) / 8) : 0.5, sC = beat ? Math.min(1, conta(beat, 16) / 4) : 0.25, hC = beat ? Math.min(1, conta(beat, 32) / 8) : 0.5

  // spine: 36 punti di Fibonacci con altezza propria; ognuna segue una frequenza (in alto gli acuti, in basso i bassi)
  const pts = [], c0 = Math.cos(0.46)
  for (let k = 0; k < SPIKES; k++) {
    const y = 1 - 2 * (k + 0.5) / SPIKES, rr = Math.sqrt(1 - y * y), a = k * 2.399963, q = Math.sin((k + 1) * 78.233) * 43758.5453
    pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr, 0.55 + 0.65 * (q - Math.floor(q))])
  }
  const dens = clamp(0.5 + hC * 0.25 + 0.15 * Math.sin(bpm * 0.1), 0.35, 0.9)
  const gs = pts.map(() => (R() < dens ? 1 : 0))
  if (gs.reduce((a, b) => a + b, 0) < 8) for (let k = 0; k < SPIKES; k += 3) gs[k] = 1
  const spec = pts.map((_, k) => {
    const fr = 60 * Math.pow(200, 1 - k / (SPIKES - 1))
    const v = clamp((0.06 + 0.4 * R()) * Math.pow(2, eqResp(eq, fr) / 9), 0, 1)
    return Math.min(1, Math.pow(v, 1.4) * (0.8 + 1.7 * (1 - k / (SPIKES - 1))))
  })
  const spikeL = 0.65 * Math.min(1.3 * Math.max(1, eH), eH * ((0.3 * hC + 0.5) * 1.2 + 0.5)) * MAT_SPINE[ma]
  const expo = 2 + 5 * Math.min(1, 0.5 * hC + 0.6) + 1.2 * Math.sin(to * 0.9 + R() * 6.28)
  // macchie gonfie (bassi): 3 zone casuali
  const cs = []
  for (let j = 0; j < 3; j++) { const u = R() * 2 - 1, a = R() * 6.2832, r = Math.sqrt(1 - u * u); cs.push([Math.cos(a) * r, u, Math.sin(a) * r, 0.35 + R() * 0.35]) }
  const sizePulse = eB * (0.3 * (0.5 + 0.5 * kC) + 0.12)
  const rBase = 0.72 + 0.12 + 0.2 * kC + sizePulse * 0.2
  // onde (medi): due modi che si fondono
  const waveK = eM * ((0.2 * sC + 0.28) * 0.7 + 0.2), wm = R(), ph = bpm * 0.11 + to * 0.5 + R() * 6.28

  const d = reticolo(), out = new Uint8Array(FORMA_N)
  for (let i = 0; i < FORMA_N; i++) {
    const x = d[i * 3], y = d[i * 3 + 1], z = d[i * 3 + 2]
    let m = 0
    for (const c of cs) m = Math.max(m, sm(c[3], 0.95, x * c[0] + y * c[1] + z * c[2]))
    const wBot = sm(0.15, 0.85, -y), wMid = Math.exp(-(y / 0.4) * (y / 0.4))
    let r = rBase + m * sizePulse * 0.8 + wBot * m * 0.1
    let best = -1, h = 1, bk = 0
    for (let k = 0; k < SPIKES; k++) { const p = pts[k], dd = x * p[0] + y * p[1] + z * p[2]; if (dd > best) { best = dd; h = p[3]; bk = k } }
    const sN = Math.max(0, (best - c0) / (1 - c0))
    r += (spikeL * 1.25 * (0.45 + 0.55 * gs[bk]) * (0.35 + 1.4 * spec[bk]) + 0.2 * eH * spec[bk]) * h * Math.pow(sN, expo)
    const th = Math.atan2(z, x), la = Math.asin(y)
    r += wMid * waveK * 0.5 * ((1 - wm) * Math.sin(th * 4 + la * 3 + ph) + wm * Math.sin(th * 6 - la * 2 + ph * 0.7))
    out[i] = quantizza(r)
  }
  return codifica(out)
}
