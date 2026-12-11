// Worker + Durable Object "Room": una stanza per ogni sessione.
import { DurableObject } from 'cloudflare:workers'
import { decodifica, formaDaParametri } from '../src/forma.js'

interface Env {
  ROOM: DurableObjectNamespace<Room>
  ARCHIVE: DurableObjectNamespace<Archive>
  ADMIN_KEY?: string // chiave per svuotare l'archivio: in locale sta in .dev.vars, in produzione non c'e' (DELETE rifiutato)
}

type Role = 'totem' | 'console'

interface RoomState {
  room: string
  username: string
  insect: Insect
  done: boolean
  joined: boolean // il dispositivo si e' collegato almeno una volta
  scene: Scene // dove si trova l'utente: nel giardino o nel laboratorio
  guida: Guida // come va la guida verso il laboratorio (lo scrive il totem)
  lab: Lab // il Sound Lab del laboratorio (lo scrive solo il dispositivo)
  oggetti: Oggetto[] // oggetti confermati (ultimi MAX_OGGETTI)
  pendente?: boolean // l'ultimo oggetto confermato non e' ancora stato depositato nel giardino
}

// ---- guida: stessi limiti e valori di base di src/insects3d/catalogo.js ----
interface Insect {
  ids: string[] // 1 o 2 insetti tra farfalla | coccinella | ape | libellula (con due: corpo del primo, ali del secondo)
  g: number // sfumatura 0-9
}
const INSETTI = ['farfalla', 'coccinella', 'ape', 'libellula']
const MAX_IBRIDO = 2
const INSECT0: Insect = { ids: ['ape'], g: 0 }
// elenco di id valido: solo insetti noti, senza doppioni, al massimo MAX_IBRIDO
const idsSafe = (l: unknown): string[] =>
  (Array.isArray(l) ? l : []).filter((x, i, a) => INSETTI.includes(x) && a.indexOf(x) === i).slice(0, MAX_IBRIDO)
// rende sicuro un insetto qualsiasi: nuovo {ids,g}, ma anche vecchi {id,g,b,o,r} e {cur,h,w,a}
const insectSafe = (i: any): Insect => {
  const o = i && typeof i === 'object' ? i : {}
  let ids = idsSafe(o.ids)
  if (!ids.length) ids = [INSETTI.includes(o.id) ? o.id : INSETTI[clamp(o.cur, 0, 3, 2)]]
  return { ids, g: 'g' in o ? clamp(o.g, 0, 9, 0) : Math.floor(clamp(o.h, 0, 359, 0) / 36) }
}

// ---- laboratorio (Sound Lab): il dispositivo manda lo stato del tool, il totem lo suona e lo mostra ----
// Stessi nomi e limiti di public/lab/index.html. Ogni valore viene controllato e tenuto nei limiti.
const TRACCE = ['Pulse', 'Drift', 'Neon', 'Glass']
const BPM_LIM: [number, number][] = [[100, 145], [60, 100], [90, 130], [50, 100]]
const MATERIALI = ['acciaio', 'corteccia', 'cemento', 'vetro', 'pelo']
const VISUALIZZATORI = ['Barre']
const EQ_TIPI = ['lowshelf', 'peaking', 'highshelf']
const EQ_MAX = 8
const MAX_OGGETTI = 20 // oggetti confermati tenuti nella stanza
const CONFERMA_MS = 3000 // «Oggetto confermato» resta cosi' a lungo, poi si torna al giardino
const MAX_MSG = 8192 // byte: i messaggi piu' grandi vengono ignorati

interface EqNodo { t: string; f: number; g: number; q: number }
interface SL {
  traccia: string
  bpm: number
  tonalita: number // -6..6
  filtro: number // 0-100
  beat: { k: boolean[]; s: boolean[]; h: boolean[] } // 16 step ciascuno
  visualizzatore: string
  materiale: string
  eq: EqNodo[] // fino a 8 nodi
  zoom: number // 50-200
  play: boolean
}
interface Lab {
  s: SL | null // ultimo stato del Sound Lab (null = ancora niente: valori di base)
  conf: boolean // oggetto appena confermato: per qualche secondo, poi si torna al giardino
}
interface Oggetto { u: string; at: number; tr: number; b: number; to: number; fi: number; be: string; vz: number; ma: number; eq: [number, number, number, number][]; fo?: string /* forma congelata, vedi src/forma.js */ }

// numero con decimali in [min, max]
const num = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const pick = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : list[0])
const bools16 = (a: unknown, def: boolean[]) => (Array.isArray(a) && a.length === 16 ? a.map(v => !!v) : def)
const KICK0 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0].map(Boolean)
// equalizzatore sicuro: al massimo EQ_MAX nodi, ognuno con tipo, frequenza, guadagno e Q nei limiti (usato dal Sound Lab e dall'archivio)
const eqSafe = (a: unknown): EqNodo[] =>
  (Array.isArray(a) ? a : []).slice(0, EQ_MAX).filter((o: any) => o && typeof o === 'object').map((o: any): EqNodo => ({
    t: pick(o.t, EQ_TIPI),
    f: Math.round(num(o.f, 30, 16000, 1000)),
    g: Math.round(num(o.g, -12, 12, 0) * 2) / 2,
    q: Math.round(num(o.q, 0.1, 10, 1) * 100) / 100,
  }))
// rende sicuro lo stato di un Sound Lab: ritorna null se non e' un oggetto
const slSafe = (x: any): SL | null => {
  if (!x || typeof x !== 'object') return null
  const tr = Math.max(0, TRACCE.indexOf(x.traccia))
  const eq = eqSafe(x.eq)
  return {
    traccia: TRACCE[tr],
    bpm: Math.round(num(x.bpm, BPM_LIM[tr][0], BPM_LIM[tr][1], BPM_LIM[tr][0])),
    tonalita: Math.round(num(x.tonalita, -6, 6, 0)),
    filtro: Math.round(num(x.filtro, 0, 100, 100)),
    beat: { k: bools16(x.beat?.k, KICK0), s: bools16(x.beat?.s, new Array(16).fill(false)), h: bools16(x.beat?.h, new Array(16).fill(false)) },
    visualizzatore: pick(x.visualizzatore, VISUALIZZATORI),
    materiale: pick(x.materiale, MATERIALI),
    eq,
    zoom: Math.round(num(x.zoom, 50, 200, 100)),
    play: x.play === true,
  }
}
// rende sicuro il laboratorio salvato nella stanza (stanze vecchie: valori di base)
const labSafe = (l: any): Lab => ({ s: slSafe(l?.s), conf: l?.conf === true })
const bits = (a: boolean[]) => a.map(v => (v ? '1' : '0')).join('')
// forma compatta dell'oggetto confermato
// forma congelata: 512 raggi a 8 bit in base64 (684 caratteri, tetto 2 KB); stringa non valida = undefined
const FORMA_MAX = 2048
const formaSafe = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= FORMA_MAX && decodifica(v) ? v : undefined)
// `fo` parte dalla forma ricavata dai parametri: se il totem manda quella vera (lab:forma) la sostituisce
const oggetto = (s: SL, u: string): Oggetto => {
  const o: Oggetto = {
    u, at: Date.now(), tr: TRACCE.indexOf(s.traccia), b: s.bpm, to: s.tonalita, fi: s.filtro,
    be: bits(s.beat.k) + bits(s.beat.s) + bits(s.beat.h),  vz: VISUALIZZATORI.indexOf(s.visualizzatore), ma: MATERIALI.indexOf(s.materiale),
    eq: s.eq.map(o => [EQ_TIPI.indexOf(o.t), o.f, o.g, o.q] as [number, number, number, number]),
  }
  o.fo = formaDaParametri({ materiale: o.ma, traccia: o.tr, bpm: o.b, tonalita: o.to, beat: o.be, eq: s.eq })
  return o
}
const oggettiSafe = (o: unknown): Oggetto[] => (Array.isArray(o) ? o.filter(x => x && typeof x === 'object' && typeof x.be === 'string').slice(-MAX_OGGETTI) : [])
const lab0 = (): Lab => ({ s: null, conf: false })

interface Guida {
  stato: Stato
  dist: number // metri che mancano alla porta del laboratorio
}
type Stato = 'va' | 'attesa' | 'arrivata' | 'libero' // libero = giardino splat, senza guida
const STATI: Stato[] = ['va', 'attesa', 'arrivata', 'libero']
const GUIDA0: Guida = { stato: 'va', dist: 0 }
// stanze create con il vecchio modello (tappe): si tengono solo i campi ancora in uso
const guida = (g: any): Guida => ({
  stato: STATI.includes(g?.stato) ? g.stato : 'va',
  dist: clamp(g?.dist, 0, 9999, 0),
})

type Scene = 'giardino' | 'laboratorio'
const SCENES: Scene[] = ['giardino', 'laboratorio']

const ROOM_RE = /^MONOGRID-[A-Z0-9]{4}$/
const clamp = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
// numero decimale in [-1, 1] (joystick); valori non validi = 0
const unit = (v: unknown) => {
  const n = typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? Math.min(1, Math.max(-1, n)) : 0
}

// ---- archivio condiviso: gli oggetti depositati nel giardino da tutti gli utenti ----
const MAX_ARCHIVIO = 100 // oggetti tenuti in tutto: i piu' vecchi escono
const MAX_BODY = 8192 // byte
const RATE_MS = 5000 // un deposito ogni 5 s per IP (o per stanza)
const POS_XZ = 300 // limiti del giardino (metri): il giardino splat sta ben dentro
const POS_Y = 60

interface Pos { x: number; y: number; z: number }
// oggetto depositato nel giardino (forma completa, quella che arriva ai client)
interface Depositato {
  id: string
  username: string
  materiale: number // 0-4 (MATERIALI)
  traccia: number // 0-3 (TRACCE)
  bpm: number
  tonalita: number // -6..6
  beat: string // 48 caratteri 0/1 (kick, snare, hat) oppure '' = beat di base della traccia
  eq: EqNodo[]
  forma?: string // forma congelata del Sound Lab (base64, 684 caratteri); assente negli oggetti vecchi: il client la ricava dai parametri
  g?: number // sfumatura dell'insetto, 0-9 (facoltativa)
  pos: Pos
  creato: number
}

const nomeSafe = (v: unknown): string => {
  const t = (typeof v === 'string' ? v : '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim()
  return t || 'Anonimo'
}
// indice dentro una lista, da numero o da nome; valori non validi = null
const indice = (v: unknown, lista: string[]): number | null => {
  if (typeof v === 'string' && lista.includes(v)) return lista.indexOf(v)
  const n = typeof v === 'number' ? v : NaN
  return Number.isInteger(n) && n >= 0 && n < lista.length ? n : null
}
const finito = (v: unknown, lim: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 100) / 100 : null
// valida un oggetto in arrivo dal client; ritorna null se qualcosa non va
const depositatoSafe = (x: any): Omit<Depositato, 'id' | 'creato'> | null => {
  if (!x || typeof x !== 'object') return null
  const tr = indice(x.traccia, TRACCE), ma = indice(x.materiale, MATERIALI)
  const px = finito(x.pos?.x, POS_XZ), py = finito(x.pos?.y, POS_Y), pz = finito(x.pos?.z, POS_XZ)
  if (tr === null || ma === null || px === null || py === null || pz === null) return null
  const beat = typeof x.beat === 'string' && /^[01]{48}$/.test(x.beat) ? x.beat : ''
  const forma = formaSafe(x.forma)
  if (x.forma !== undefined && x.forma !== null && !forma) return null // c'e' ma non e' una forma valida: oggetto rifiutato
  const o: Omit<Depositato, 'id' | 'creato'> = {
    username: nomeSafe(x.username),
    materiale: ma,
    traccia: tr,
    bpm: Math.round(num(x.bpm, BPM_LIM[tr][0], BPM_LIM[tr][1], BPM_LIM[tr][0])),
    tonalita: Math.round(num(x.tonalita, -6, 6, 0)),
    beat,
    eq: eqSafe(x.eq),
    pos: { x: px, y: py, z: pz },
  }
  if (forma) o.forma = forma
  if (x.g !== undefined && x.g !== null) o.g = clamp(x.g, 0, 9, 0)
  return o
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
// confronto di stringhe a tempo costante
const uguali = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}
const archivio = (env: Env) => env.ARCHIVE.get(env.ARCHIVE.idFromName('giardino'))
const chiaveOk = (env: Env, url: URL) => !!env.ADMIN_KEY && uguali(url.searchParams.get('chiave') || '', env.ADMIN_KEY)

async function apiOggetti(request: Request, env: Env, url: URL): Promise<Response> {
  const a = archivio(env)
  if (request.method === 'GET') return json({ oggetti: await a.elenco() })
  if (request.method === 'POST') {
    const len = Number(request.headers.get('content-length') || 0)
    if (len > MAX_BODY) return json({ errore: 'troppo grande' }, 413)
    const testo = await request.text()
    if (testo.length > MAX_BODY) return json({ errore: 'troppo grande' }, 413)
    let body: unknown
    try { body = JSON.parse(testo) } catch { return json({ errore: 'JSON non valido' }, 400) }
    const o = depositatoSafe(body)
    if (!o) return json({ errore: 'oggetto non valido' }, 400)
    const ip = request.headers.get('cf-connecting-ip') || 'locale'
    const r = await a.aggiungi(o, 'ip:' + ip, chiaveOk(env, url)) // con la chiave giusta niente limite (serve a seminare gli oggetti di prova)
    return r.ok ? json({ oggetto: r.oggetto }, 201) : json({ errore: 'troppo presto, riprova tra qualche secondo' }, 429)
  }
  if (request.method === 'DELETE') {
    if (!chiaveOk(env, url)) return json({ errore: 'non autorizzato' }, 403)
    await a.svuota()
    return json({ ok: true })
  }
  return json({ errore: 'metodo non consentito' }, 405)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/oggetti') return apiOggetti(request, env, url)
    if (url.pathname !== '/ws') return new Response('Non trovato', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Serve WebSocket', { status: 426 })
    const room = (url.searchParams.get('room') || '').toUpperCase()
    const role = url.searchParams.get('role')
    if (!ROOM_RE.test(room) || (role !== 'totem' && role !== 'console')) {
      return new Response('Richiesta non valida', { status: 400 })
    }
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request)
  },
} satisfies ExportedHandler<Env>

// Durable Object «Archive»: una sola istanza (nome «giardino») con SQLite. Tiene gli ultimi MAX_ARCHIVIO oggetti.
export class Archive extends DurableObject<Env> {
  private ultimo = new Map<string, number>() // chiave (ip o stanza) -> ora dell'ultimo deposito

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS oggetti (id TEXT PRIMARY KEY, creato INTEGER NOT NULL, dati TEXT NOT NULL)')
  }

  elenco(): Depositato[] {
    const righe = this.ctx.storage.sql.exec('SELECT dati FROM oggetti ORDER BY creato DESC, rowid DESC LIMIT ?', MAX_ARCHIVIO).toArray()
    return righe.map(r => JSON.parse(r.dati as string) as Depositato)
  }

  aggiungi(o: Omit<Depositato, 'id' | 'creato'>, chiave: string, senzaLimite = false): { ok: true; oggetto: Depositato } | { ok: false } {
    const adesso = Date.now()
    if (!senzaLimite) {
      const prima = this.ultimo.get(chiave) || 0
      if (adesso - prima < RATE_MS) return { ok: false }
      this.ultimo.set(chiave, adesso)
      if (this.ultimo.size > 500) for (const [k, t] of this.ultimo) if (adesso - t > RATE_MS) this.ultimo.delete(k)
    }
    const oggetto: Depositato = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), ...o, creato: adesso }
    const sql = this.ctx.storage.sql
    sql.exec('INSERT INTO oggetti (id, creato, dati) VALUES (?, ?, ?)', oggetto.id, adesso, JSON.stringify(oggetto))
    // tiene solo gli ultimi MAX_ARCHIVIO: i piu' vecchi escono
    sql.exec('DELETE FROM oggetti WHERE id NOT IN (SELECT id FROM oggetti ORDER BY creato DESC, rowid DESC LIMIT ?)', MAX_ARCHIVIO)
    return { ok: true, oggetto }
  }

  svuota() {
    this.ctx.storage.sql.exec('DELETE FROM oggetti')
    this.ultimo.clear()
  }
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // risposta automatica ai "ping" senza svegliare l'oggetto
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const room = (url.searchParams.get('room') || '').toUpperCase()
    const role = url.searchParams.get('role') as Role
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)

    let st = await this.load()
    if (st && !st.scene) st.scene = 'giardino' // stanze create prima di questa versione
    if (st) { st.guida = guida(st.guida); st.lab = labSafe(st.lab); st.oggetti = oggettiSafe(st.oggetti); st.insect = insectSafe(st.insect) }
    const ended = await this.ctx.storage.get<boolean>('ended')

    if (role === 'totem') {
      if (ended) {
        this.ctx.acceptWebSocket(server, ['totem'])
        server.send(JSON.stringify({ type: 'error', code: 'ended', message: 'Sessione già terminata' }))
        server.close(1000, 'ended')
        return new Response(null, { status: 101, webSocket: client })
      }
      // il totem crea la stanza
      if (!st) {
        st = { room, username: '', insect: { ...INSECT0 }, done: false, joined: false, scene: 'giardino', guida: { ...GUIDA0 }, lab: lab0(), oggetti: [] }
        await this.save(st)
      }
    } else if (!st || ended) {
      // il dispositivo non puo' creare stanze
      this.ctx.acceptWebSocket(server, ['console'])
      server.send(JSON.stringify({ type: 'error', code: 'no-room', message: 'Sessione non trovata o terminata' }))
      server.close(1000, 'no-room')
      return new Response(null, { status: 101, webSocket: client })
    } else if (!st.joined) {
      st.joined = true
      await this.save(st)
    }

    this.ctx.acceptWebSocket(server, [role])
    await this.broadcast(st)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return
    let msg: any
    try { msg = JSON.parse(raw) } catch { return }
    const role = (this.ctx.getTags(ws)[0] || 'console') as Role

    // messaggi "al volo": girano da un dispositivo al totem (o al contrario) e non toccano lo stato salvato
    if (msg.type === 'input' && role === 'console') {
      let x = unit(msg.x), y = unit(msg.y)
      const len = Math.hypot(x, y)
      if (len > 1) { x /= len; y /= len }
      this.relay('totem', { type: 'input', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.sign(unit(msg.z)) })
      return
    }
    if (msg.type === 'interact' && role === 'console') { this.relay('totem', { type: 'interact' }); return }
    if (msg.type === 'near' && role === 'totem') {
      // il totem dice quale punto di interesse e' vicino (null = nessuno)
      const n = msg.near
      const near = n && typeof n === 'object'
        ? { id: String(n.id ?? '').slice(0, 40), nome: String(n.nome ?? '').slice(0, 60), tipo: String(n.tipo ?? '').slice(0, 20) }
        : null
      this.relay('console', { type: 'near', near: near && near.id ? near : null })
      return
    }

    if (msg.type === 'audio' && role === 'totem') {
      // il totem dice se l'audio e' sbloccato; il dispositivo lo mostra
      this.relay('console', { type: 'audio', on: msg.on === true })
      return
    }

    const st = await this.load()
    if (!st) return
    if (!st.scene) st.scene = 'giardino' // stanze create prima di questa versione
    st.guida = guida(st.guida)
    st.lab = labSafe(st.lab)
    st.oggetti = oggettiSafe(st.oggetti)
    st.insect = insectSafe(st.insect)

    switch (msg.type) {
      case 'hello':
        await this.broadcast(st)
        break
      case 'patch': {
        if (role !== 'console') return
        if (typeof msg.username === 'string') st.username = msg.username.slice(0, 14)
        const i = msg.insect
        if (i && typeof i === 'object') {
          const ids = idsSafe(i.ids ?? (INSETTI.includes(i.id) ? [i.id] : []))
          if (ids.length) st.insect.ids = ids
          if ('g' in i) st.insect.g = clamp(i.g, 0, 9, st.insect.g)
        }
        st.done = false
        await this.save(st)
        await this.broadcast(st, ws)
        break
      }
      case 'scene': {
        // il totem decide quando si entra nel laboratorio; il dispositivo puo' solo tornare al giardino
        const sc = msg.scene as Scene
        if (!SCENES.includes(sc) || !st.done) return
        if (role === 'console' && sc !== 'giardino') return
        if (st.scene === sc) return
        st.scene = sc
        // ogni cambio di scena riparte da zero: musica ferma e nessuna conferma in corso
        st.lab.conf = false
        if (st.lab.s) st.lab.s.play = false
        await this.save(st)
        await this.broadcast(st)
        break
      }
      case 'guida': {
        // il totem dice come va la guida e quanti metri mancano alla porta; il dispositivo lo mostra
        if (role !== 'totem' || !st.done) return
        const g = guida(msg)
        const o = st.guida
        if (o.stato === g.stato && o.dist === g.dist) return
        st.guida = g
        await this.save(st)
        await this.broadcast(st)
        break
      }
      case 'lab:set': {
        // solo il dispositivo, solo dentro il laboratorio, e non durante «Oggetto confermato»
        if (role !== 'console' || !st.done || st.scene !== 'laboratorio' || st.lab.conf) return
        const s = slSafe(msg.s)
        if (!s) return
        st.lab.s = s
        await this.save(st)
        await this.broadcast(st, ws) // chi ha mandato lo stato non lo riceve di ritorno
        break
      }
      case 'lab:confirm': {
        // salva l'oggetto nella stanza e, dopo qualche secondo, riporta al giardino
        if (role !== 'console' || !st.done || st.scene !== 'laboratorio' || st.lab.conf) return
        const s = slSafe(msg.s) || st.lab.s
        if (!s) return
        st.lab.s = s
        st.lab.conf = true
        for (const x of st.oggetti) delete x.fo // la forma serve solo all'ultimo oggetto, finche' non e' depositato
        st.oggetti = [...st.oggetti, oggetto(s, st.username)].slice(-MAX_OGGETTI)
        st.pendente = true // ora si puo' depositare nel giardino
        await this.save(st)
        await this.ctx.storage.setAlarm(Date.now() + CONFERMA_MS)
        await this.broadcast(st)
        break
      }
      case 'lab:forma': {
        // il totem ha la sfera sullo schermo: subito dopo CONFERMA manda la sua forma congelata, che sostituisce quella di ripiego
        if (role !== 'totem' || !st.pendente || !st.lab.conf) return
        const f = formaSafe(msg.f), o = st.oggetti[st.oggetti.length - 1]
        if (!f || !o) return
        o.fo = f
        await this.save(st)
        break
      }
      case 'deposit': {
        // il dispositivo chiede di depositare: il totem sa dov'e' l'insetto e risponde con la posizione
        if (role === 'console') {
          if (st.done && st.pendente && st.scene === 'giardino' && st.oggetti.length) this.relay('totem', { type: 'deposit' })
          return
        }
        if (role !== 'totem' || !st.pendente || st.scene !== 'giardino') return
        const o = st.oggetti[st.oggetti.length - 1]
        if (!o) return
        const dati = depositatoSafe({
          username: o.u, materiale: o.ma, traccia: o.tr, bpm: o.b, tonalita: o.to, beat: o.be, forma: formaSafe(o.fo),
          eq: o.eq.map(e => ({ t: EQ_TIPI[e[0]], f: e[1], g: e[2], q: e[3] })), g: st.insect.g, pos: msg.pos,
        })
        if (!dati) { this.relay('console', { type: 'deposited', ok: false }); return }
        const r = await this.env.ARCHIVE.get(this.env.ARCHIVE.idFromName('giardino')).aggiungi(dati, 'room:' + st.room)
        if (!r.ok) { this.relay('console', { type: 'deposited', ok: false }); return }
        st.pendente = false
        await this.save(st)
        await this.broadcast(st)
        const text = JSON.stringify({ type: 'deposited', ok: true })
        for (const w of this.ctx.getWebSockets()) { try { w.send(text) } catch {} }
        break
      }
      case 'done':
        if (role !== 'console' || !st.username.trim()) return
        st.done = true
        st.scene = 'giardino'
        st.lab.conf = false
        if (st.lab.s) st.lab.s.play = false
        await this.save(st)
        await this.broadcast(st)
        break
      case 'reset': {
        await this.ctx.storage.deleteAll()
        await this.ctx.storage.put('ended', true)
        const text = JSON.stringify({ type: 'reset' })
        for (const s of this.ctx.getWebSockets()) {
          try { s.send(text); s.close(1000, 'reset') } catch {}
        }
        break
      }
    }
  }

  // finita la conferma: si torna al giardino e la musica si ferma
  async alarm() {
    const st = await this.load()
    if (!st) return
    st.lab = labSafe(st.lab)
    if (!st.lab.conf) return
    st.lab.conf = false
    if (st.lab.s) st.lab.s.play = false
    st.scene = 'giardino'
    await this.save(st)
    await this.broadcast(st)
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 ? 1000 : code) } catch {}
    const st = await this.load()
    if (st) await this.broadcast(st, undefined, ws)
  }

  async webSocketError(ws: WebSocket) {
    const st = await this.load()
    if (st) await this.broadcast(st, undefined, ws)
  }

  // manda un messaggio solo agli utenti con un certo ruolo
  private relay(to: Role, msg: object) {
    const text = JSON.stringify(msg)
    for (const s of this.ctx.getWebSockets(to)) {
      try { s.send(text) } catch {}
    }
  }

  private load() { return this.ctx.storage.get<RoomState>('state') }
  private save(st: RoomState) { return this.ctx.storage.put('state', st) }

  // manda lo stato completo a tutti (salvo "skip"); "gone" = socket che si sta chiudendo
  private async broadcast(st: RoomState, skip?: WebSocket, gone?: WebSocket) {
    const live = this.ctx.getWebSockets().filter(s => s !== gone)
    const count = (r: Role) => live.filter(s => this.ctx.getTags(s).includes(r)).length
    const text = JSON.stringify({ type: 'state', state: st, peers: { totem: count('totem'), console: count('console') } })
    for (const s of live) {
      if (s === skip) continue
      try { s.send(text) } catch {}
    }
  }
}
