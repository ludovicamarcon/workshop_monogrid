// Le 4 tracce del laboratorio (dal prototipo sound-lab) e lo stato serializzabile `lab`.
// Se cambi limiti o ritmi di base, cambiali anche in worker/index.ts (stessi valori).
// prog: 4 battute, r = semitoni dalla tonica, t = intervalli dell'accordo
const m7 = [0, 3, 7, 10], M7 = [0, 4, 7, 11], mi = [0, 3, 7], ma = [0, 4, 7], d7 = [0, 4, 7, 10]
export const TR = [
  { name: 'Pulse', genre: 'House · energica', c: '#ff4d6d', bpm: 124, min: 100, max: 145, root: 45, swing: 0,
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
    prog: [{ r: 0, t: mi }, { r: 0, t: mi }, { r: -4, t: ma }, { r: -2, t: ma }],
    bass: '.x.x..x..x.x..x.', pad: '..x....x..x.....', padLen: 2, padA: .005, padV: .07, padW: 'sawtooth', padCut: 2200,
    lead: '0...1...2...1.4.', leadW: 'square', leadV: .06, leadOct: 36, leadLen: .12, bassW: 'sawtooth', send: .25 },
  { name: 'Drift', genre: 'Lo-fi · rilassata', c: '#ffb703', bpm: 80, min: 60, max: 100, root: 38, swing: .3,
    drums: { k: 'x......x..x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    prog: [{ r: 0, t: m7 }, { r: 5, t: m7 }, { r: -4, t: M7 }, { r: -5, t: d7 }],
    bass: 'x.....x...x.....', pad: 'x.......x.......', padLen: 6, padA: .02, padV: .07, padW: 'triangle', padCut: 1400,
    lead: '..4...3...5.....', leadW: 'sine', leadV: .12, leadOct: 36, leadLen: .35, bassW: 'sine', send: .35 },
  { name: 'Neon', genre: 'Synthwave · notturna', c: '#b388ff', bpm: 108, min: 90, max: 130, root: 40, swing: 0,
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    prog: [{ r: 0, t: mi }, { r: -4, t: ma }, { r: 3, t: ma }, { r: -2, t: ma }],
    bass: 'x.x.x.x.x.x.x.x.', pad: 'x...............', padLen: 16, padA: .15, padV: .06, padW: 'sawtooth', padCut: 1800,
    lead: '0.1.2.4.2.1.0.1.', leadW: 'sawtooth', leadV: .06, leadOct: 36, leadLen: .16, bassW: 'sawtooth', send: .3 },
  { name: 'Glass', genre: 'Ambient · sospesa', c: '#4dd0e1', bpm: 72, min: 50, max: 100, root: 36, swing: 0,
    drums: { k: 'x.......x.......', s: '................', h: '..x...x...x...x.' },
    prog: [{ r: 0, t: M7 }, { r: -3, t: m7 }, { r: -7, t: M7 }, { r: -5, t: ma }],
    bass: 'x...............', pad: 'x...............', padLen: 16, padA: .8, padV: .07, padW: 'triangle', padCut: 1600,
    lead: '0..2..4..3..1..5', leadW: 'sine', leadV: .12, leadOct: 48, leadLen: .6, bassW: 'sine', send: .5 },
]
export const LIVELLI = ['Batteria', 'Basso', 'Armonia', 'Melodia']
export const RIGHE = ['Kick', 'Snare', 'Hi-hat']
export const STEPS = 16
export const TONO = [-6, 6]

// ritmo di base di una traccia: 48 valori 0/1 (kick 0-15, snare 16-31, hi-hat 32-47)
export const defaultGrid = n => [TR[n].drums.k, TR[n].drums.s, TR[n].drums.h].flatMap(s => [...s].map(c => (c === 'x' ? 1 : 0)))

export function defaultLab(n = 0) {
  return { traccia: n, bpm: TR[n].bpm, tono: 0, filtro: 100, livelli: [100, 100, 100, 100], griglia: defaultGrid(n), playing: false, confermata: false, scelta: false }
}

const num = (v, min, max, def) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def }
// rende sicuro un `lab` qualsiasi (stanza vecchia, dati mancanti): valori sempre dentro i limiti
export function safeLab(l) {
  const t = num(l?.traccia, 0, 3, 0), d = defaultLab(t)
  return {
    traccia: t,
    bpm: num(l?.bpm, TR[t].min, TR[t].max, d.bpm),
    tono: num(l?.tono, TONO[0], TONO[1], 0),
    filtro: num(l?.filtro, 0, 100, 100),
    livelli: d.livelli.map((v, i) => num(l?.livelli?.[i], 0, 100, v)),
    griglia: Array.isArray(l?.griglia) && l.griglia.length === 48 ? l.griglia.map(v => (v ? 1 : 0)) : d.griglia,
    playing: l?.playing === true,
    confermata: l?.confermata === true,
    scelta: l?.scelta === true,
  }
}
