// Scelte possibili per la guida e valori sicuri. Gli stessi limiti sono in worker/index.ts (tienili uguali).
export const INSETTI = [
  { id: 'farfalla', nome: 'Farfalla', lat: 'Aglais io', desc: 'ali ampie e leggere' },
  { id: 'coccinella', nome: 'Coccinella', lat: 'Coccinella septempunctata', desc: 'guscio lucido a sette punti' },
  { id: 'ape', nome: 'Ape', lat: 'Apis mellifera', desc: 'quattro ali veloci' },
  { id: 'libellula', nome: 'Libellula', lat: 'Anax imperator', desc: 'quattro ali lunghe e trasparenti' },
]
export const N_GRADIENTI = 10
export const MAX_IBRIDO = 2 // al massimo due insetti mescolati
// ids = uno o due insetti (con due: corpo del primo, ali del secondo); g = sfumatura (0-9)
export const INSECT0 = { ids: ['ape'], g: 0 }
export const LIMITI = { g: [0, N_GRADIENTI - 1] }
export const BATTITO = 0.6 // battito delle ali nel giardino: fisso (0-1)
const VECCHI = ['farfalla', 'coccinella', 'ape', 'libellula'] // vecchio stato: cur = posizione in questo elenco

const num = (v, [min, max], def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def }

// elenco di id valido: solo insetti noti, senza doppioni, al massimo MAX_IBRIDO; vuoto se non c'e' nulla di valido
export const idsSafe = l => (Array.isArray(l) ? l : []).filter((x, i, a) => INSETTI.some(y => y.id === x) && a.indexOf(x) === i).slice(0, MAX_IBRIDO)

// rende sicuro uno stato qualsiasi: nuovo {ids,g}, ma anche vecchi {id,g,b,o,r} e {cur,h,w,a}
export function insectSafe(i) {
  const o = i && typeof i === 'object' ? i : {}
  let ids = idsSafe(o.ids)
  if (!ids.length) ids = [INSETTI.some(x => x.id === o.id) ? o.id : VECCHI[num(o.cur, [0, 3], 2)]]
  const g = 'g' in o ? num(o.g, LIMITI.g, 0) : Math.floor(num(o.h, [0, 359], 0) / 36)
  return { ids, g }
}
export const insettoInfo = id => INSETTI.find(x => x.id === id) || INSETTI[2]
export const insectKey = ids => ids.join('+')
// «Ape × Libellula» oppure «Ape»
export const insectNome = ids => ids.map(id => insettoInfo(id).nome).join(' × ')
// descrizione per il totem
export const insectDesc = ins => ins.ids.length > 1
  ? `${insectNome(ins.ids)} · sfumatura ${ins.g + 1}`
  : `${insettoInfo(ins.ids[0]).nome} · ${insettoInfo(ins.ids[0]).desc} · sfumatura ${ins.g + 1}`
