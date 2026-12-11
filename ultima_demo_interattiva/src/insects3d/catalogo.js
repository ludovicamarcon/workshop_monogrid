// Scelte possibili per la guida e valori sicuri. Gli stessi limiti sono in worker/index.ts (tienili uguali).
export const INSETTI = [
  { id: 'farfalla', nome: 'Farfalla', lat: 'Aglais io', desc: 'ali ampie e leggere' },
  { id: 'coccinella', nome: 'Coccinella', lat: 'Coccinella septempunctata', desc: 'guscio lucido a sette punti' },
  { id: 'ape', nome: 'Ape', lat: 'Apis mellifera', desc: 'quattro ali veloci' },
  { id: 'libellula', nome: 'Libellula', lat: 'Anax imperator', desc: 'quattro ali lunghe e trasparenti' },
]
export const N_GRADIENTI = 10
// g = sfumatura (0-9); b = battito delle ali, o = opacita' delle ali, r = riflessi (tutti 0-100)
export const INSECT0 = { id: 'ape', g: 0, b: 60, o: 80, r: 60 }
export const LIMITI = { g: [0, N_GRADIENTI - 1], b: [0, 100], o: [0, 100], r: [0, 100] }
const VECCHI = ['farfalla', 'coccinella', 'ape', 'libellula'] // vecchio stato: cur = posizione in questo elenco

const num = (v, [min, max], def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def }

// rende sicuro uno stato qualsiasi, anche di stanze vecchie ({cur,h,w,a})
export function insectSafe(i) {
  const o = i && typeof i === 'object' ? i : {}
  const id = INSETTI.some(x => x.id === o.id) ? o.id : VECCHI[num(o.cur, [0, 3], 2)]
  const g = 'g' in o ? num(o.g, LIMITI.g, 0) : Math.floor(num(o.h, [0, 359], 0) / 36)
  return { id, g, b: num(o.b, LIMITI.b, INSECT0.b), o: num(o.o, LIMITI.o, INSECT0.o), r: num(o.r, LIMITI.r, INSECT0.r) }
}
export const insettoInfo = id => INSETTI.find(x => x.id === id) || INSETTI[2]
