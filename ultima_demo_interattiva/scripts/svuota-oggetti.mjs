// Cancella tutti gli oggetti dall'archivio del giardino.
// Uso: node scripts/svuota-oggetti.mjs [URL] [CHIAVE]   (in locale la chiave e' "dev", da .dev.vars; in produzione serve la variabile ADMIN_KEY del Worker)
const base = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '')
const chiave = process.argv[3] || process.env.ADMIN_KEY || (base.includes('localhost') ? 'dev' : '')
const r = await fetch(`${base}/api/oggetti?chiave=${encodeURIComponent(chiave)}`, { method: 'DELETE' })
console.log(r.ok ? 'Archivio svuotato' : 'ERRORE ' + r.status)
if (!r.ok) process.exitCode = 1
