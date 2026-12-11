// Deposita gli oggetti di prova (16, vedi src/oggettiProva.js) nell'archivio del giardino.
// Uso: node scripts/semina-oggetti.mjs [URL] [CHIAVE]   (URL di base: http://localhost:5173; CHIAVE: ADMIN_KEY, in locale "dev")
// Con la chiave il Worker non applica il limite di un deposito ogni 5 s (in locale la chiave e' «dev», messa in automatico).
// Senza chiave il limite c'e': lo script aspetta e riprova da solo (16 oggetti = circa 80 s).
import { OGGETTI_PROVA } from '../src/oggettiProva.js'

const base = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '')
const chiave = process.argv[3] || process.env.ADMIN_KEY || (base.includes('localhost') ? 'dev' : '')
const url = `${base}/api/oggetti${chiave ? '?chiave=' + encodeURIComponent(chiave) : ''}`
const pausa = ms => new Promise(r => setTimeout(r, ms))

for (const o of OGGETTI_PROVA) {
  for (let prova = 0; prova < 4; prova++) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
    if (r.status === 429) { await pausa(5200); continue }
    console.log(r.ok ? 'ok  ' : 'ERRORE ' + r.status, o.username)
    if (!r.ok) process.exitCode = 1
    break
  }
}
console.log(`Depositati ${OGGETTI_PROVA.length} oggetti di prova`)
