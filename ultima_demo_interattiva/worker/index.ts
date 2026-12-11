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
  joined: boolean // il telefono si e' collegato almeno una volta
  scene: Scene // dove si trova l'utente: nel giardino o nel laboratorio
  guida: Guida // come va la guida verso il laboratorio (lo scrive il totem)
  lab: Lab // la soundtrack del laboratorio (la scrive solo il telefono)
}

// ---- guida: stessi limiti e valori di base di src/insects3d/catalogo.js ----
interface Insect {
  id: string // farfalla | coccinella | ape | libellula
  g: number // sfumatura 0-9
  b: number // battito delle ali 0-100
  o: number // opacita' delle ali 0-100
  r: number // riflessi 0-100
}
const INSETTI = ['farfalla', 'coccinella', 'ape', 'libellula']
const INSECT0: Insect = { id: 'ape', g: 0, b: 60, o: 80, r: 60 }
// rende sicuro un insetto qualsiasi, anche di stanze vecchie ({cur,h,w,a})
const insectSafe = (i: any): Insect => {
  const o = i && typeof i === 'object' ? i : {}
  return {
    id: INSETTI.includes(o.id) ? o.id : INSETTI[clamp(o.cur, 0, 3, 2)],
    g: 'g' in o ? clamp(o.g, 0, 9, 0) : Math.floor(clamp(o.h, 0, 359, 0) / 36),
    b: clamp(o.b, 0, 100, INSECT0.b),
    o: clamp(o.o, 0, 100, INSECT0.o),
    r: clamp(o.r, 0, 100, INSECT0.r),
  }
}

// ---- laboratorio: stessi limiti e ritmi di base di src/audio/tracks.js ----
interface Lab {
  traccia: number // 0-3: Pulse, Drift, Neon, Glass
  bpm: number // dentro i limiti della traccia
  tono: number // -6..6 semitoni
  filtro: number // 0-100
  livelli: number[] // 4 valori 0-100: batteria, basso, armonia, melodia
  griglia: number[] // 48 valori 0/1: kick, snare, hi-hat per 16 step
  playing: boolean
  confermata: boolean
  scelta: boolean // il telefono ha scelto una traccia
}
const BPM: [number, number, number][] = [[100, 145, 124], [60, 100, 80], [90, 130, 108], [50, 100, 72]] // min, max, base
const RITMI = [
  ['x...x...x...x...', '....x.......x...', '..x...x...x...x.'],
  ['x......x..x.....', '....x.......x...', 'x.x.x.x.x.x.x.x.'],
  ['x...x...x...x...', '....x.......x...', 'x.x.x.x.x.x.x.x.'],
  ['x.......x.......', '................', '..x...x...x...x.'],
]
const grid0 = (t: number) => RITMI[t].flatMap(r => [...r].map(c => (c === 'x' ? 1 : 0)))
const lab0 = (t = 0): Lab => ({ traccia: t, bpm: BPM[t][2], tono: 0, filtro: 100, livelli: [100, 100, 100, 100], griglia: grid0(t), playing: false, confermata: false, scelta: false })
// rende sicuro un laboratorio qualsiasi (stanze vecchie o dati mancanti)
const labSafe = (l: any): Lab => {
  const t = clamp(l?.traccia, 0, 3, 0), d = lab0(t)
  return {
    traccia: t,
    bpm: clamp(l?.bpm, BPM[t][0], BPM[t][1], d.bpm),
    tono: clamp(l?.tono, -6, 6, 0),
    filtro: clamp(l?.filtro, 0, 100, 100),
    livelli: d.livelli.map((v, i) => clamp(l?.livelli?.[i], 0, 100, v)),
    griglia: Array.isArray(l?.griglia) && l.griglia.length === 48 ? l.griglia.map((v: unknown) => (v ? 1 : 0)) : d.griglia,
    playing: l?.playing === true,
    confermata: l?.confermata === true,
    scelta: l?.scelta === true,
  }
}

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
    if (st) { st.guida = guida(st.guida); st.lab = labSafe(st.lab); st.insect = insectSafe(st.insect) }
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
        st = { room, username: '', insect: { ...INSECT0 }, done: false, joined: false, scene: 'giardino', guida: { ...GUIDA0 }, lab: lab0() }
        await this.save(st)
      }
    } else if (!st || ended) {
      // il telefono non puo' creare stanze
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
    if (typeof raw !== 'string') return
    let msg: any
    try { msg = JSON.parse(raw) } catch { return }
    const role = (this.ctx.getTags(ws)[0] || 'console') as Role

    // messaggi "al volo": girano da un telefono al totem (o al contrario) e non toccano lo stato salvato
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
      // il totem dice se l'audio e' sbloccato; il telefono lo mostra
      this.relay('console', { type: 'audio', on: msg.on === true })
      return
    }

    const st = await this.load()
    if (!st) return
    if (!st.scene) st.scene = 'giardino' // stanze create prima di questa versione
    st.guida = guida(st.guida)
    st.lab = labSafe(st.lab)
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
          if (INSETTI.includes(i.id)) st.insect.id = i.id
          if ('g' in i) st.insect.g = clamp(i.g, 0, 9, st.insect.g)
          if ('b' in i) st.insect.b = clamp(i.b, 0, 100, st.insect.b)
          if ('o' in i) st.insect.o = clamp(i.o, 0, 100, st.insect.o)
          if ('r' in i) st.insect.r = clamp(i.r, 0, 100, st.insect.r)
        }
        st.done = false
        await this.save(st)
        await this.broadcast(st, ws)
        break
      }
      case 'scene': {
        // il totem decide quando si entra nel laboratorio; il telefono puo' solo tornare al giardino
        const sc = msg.scene as Scene
        if (!SCENES.includes(sc) || !st.done) return
        if (role === 'console' && sc !== 'giardino') return
        if (st.scene === sc) return
        st.scene = sc
        if (sc !== 'laboratorio') st.lab.playing = false // fuori dal laboratorio la musica si ferma
        await this.save(st)
        await this.broadcast(st)
        break
      }
      case 'guida': {
        // il totem dice come va la guida e quanti metri mancano alla porta; il telefono lo mostra
        if (role !== 'totem' || !st.done) return
        const g = guida(msg)
        const o = st.guida
        if (o.stato === g.stato && o.dist === g.dist) return
        st.guida = g
        await this.save(st)
        await this.broadcast(st)
        break
      }
      case 'lab:patch': {
        // solo il telefono, solo dentro il laboratorio. Ogni valore e' controllato e tenuto nei limiti.
        if (role !== 'console' || !st.done || st.scene !== 'laboratorio') return
        const p = msg.lab
        if (!p || typeof p !== 'object') return
        let lab = st.lab
        if ('traccia' in p) {
          const t = clamp(p.traccia, 0, 3, lab.traccia)
          if (t !== lab.traccia || !lab.scelta) lab = { ...lab0(t), playing: lab.playing } // nuova traccia: si riparte dai suoi valori
          lab.scelta = true
        }
        if ('bpm' in p) lab.bpm = clamp(p.bpm, BPM[lab.traccia][0], BPM[lab.traccia][1], lab.bpm)
        if ('tono' in p) lab.tono = clamp(p.tono, -6, 6, lab.tono)
        if ('filtro' in p) lab.filtro = clamp(p.filtro, 0, 100, lab.filtro)
        if (Array.isArray(p.livelli)) lab.livelli = lab.livelli.map((v, i) => clamp(p.livelli[i], 0, 100, v))
        if (Array.isArray(p.griglia) && p.griglia.length === 48) lab.griglia = p.griglia.map((v: unknown) => (v ? 1 : 0))
        const soloPlay = Object.keys(p).every(k => k === 'playing')
        if (typeof p.playing === 'boolean') lab.playing = p.playing && lab.scelta
        if (!soloPlay) lab.confermata = false // ogni modifica toglie la conferma
        st.lab = lab
        await this.save(st)
        await this.broadcast(st)
        break
      }
      case 'lab:confirm':
        if (role !== 'console' || !st.done || st.scene !== 'laboratorio' || !st.lab.scelta || st.lab.confermata) return
        st.lab.confermata = true
        await this.save(st)
        await this.broadcast(st)
        break
      case 'lab:edit':
        // «Modifica ancora»: toglie solo la conferma (lo possono premere telefono e totem)
        if (st.scene !== 'laboratorio' || !st.lab.confermata) return
        st.lab.confermata = false
        await this.save(st)
        await this.broadcast(st)
        break
      case 'done':
        if (role !== 'console' || !st.username.trim()) return
        st.done = true
        st.scene = 'giardino'
        st.lab.playing = false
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
