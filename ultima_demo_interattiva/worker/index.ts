// Worker + Durable Object "Room": una stanza per ogni sessione.
import { DurableObject } from 'cloudflare:workers'

interface Env {
  ROOM: DurableObjectNamespace<Room>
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
interface Oggetto { u: string; at: number; tr: number; b: number; to: number; fi: number; be: string; vz: number; ma: number; eq: [number, number, number, number][] }

// numero con decimali in [min, max]
const num = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const pick = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : list[0])
const bools16 = (a: unknown, def: boolean[]) => (Array.isArray(a) && a.length === 16 ? a.map(v => !!v) : def)
const KICK0 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0].map(Boolean)
// rende sicuro lo stato di un Sound Lab: ritorna null se non e' un oggetto
const slSafe = (x: any): SL | null => {
  if (!x || typeof x !== 'object') return null
  const tr = Math.max(0, TRACCE.indexOf(x.traccia))
  const eq = (Array.isArray(x.eq) ? x.eq : []).slice(0, EQ_MAX).filter((o: any) => o && typeof o === 'object').map((o: any): EqNodo => ({
    t: pick(o.t, EQ_TIPI),
    f: Math.round(num(o.f, 30, 16000, 1000)),
    g: Math.round(num(o.g, -12, 12, 0) * 2) / 2,
    q: Math.round(num(o.q, 0.1, 10, 1) * 100) / 100,
  }))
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
const oggetto = (s: SL, u: string): Oggetto => ({
  u, at: Date.now(), tr: TRACCE.indexOf(s.traccia), b: s.bpm, to: s.tonalita, fi: s.filtro,
  be: bits(s.beat.k) + bits(s.beat.s) + bits(s.beat.h),  vz: VISUALIZZATORI.indexOf(s.visualizzatore), ma: MATERIALI.indexOf(s.materiale),
  eq: s.eq.map(o => [EQ_TIPI.indexOf(o.t), o.f, o.g, o.q] as [number, number, number, number]),
})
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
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
        st.oggetti = [...st.oggetti, oggetto(s, st.username)].slice(-MAX_OGGETTI)
        await this.save(st)
        await this.ctx.storage.setAlarm(Date.now() + CONFERMA_MS)
        await this.broadcast(st)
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
