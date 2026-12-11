// Collegamento WebSocket alla stanza, con riconnessione automatica.
import { ref, shallowRef } from 'vue'
import { insectSafe } from './insects3d/catalogo.js'

export function useRoom(getRoom, role, onMessage) {
  const status = ref('connecting') // connecting | open | closed
  const state = shallowRef(null)
  const peers = ref({ totem: 0, console: 0 })
  let ws = null
  let room = null
  let retry = 0
  let timer = 0
  let ping = 0
  let stopped = false

  function connect() {
    if (stopped) return
    room = getRoom()
    status.value = 'connecting'
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const sock = new WebSocket(`${proto}//${location.host}/ws?room=${encodeURIComponent(room)}&role=${role}`)
    ws = sock
    sock.onopen = () => {
      retry = 0
      status.value = 'open'
      sock.send(JSON.stringify({ type: 'hello', role, room }))
      clearInterval(ping)
      ping = setInterval(() => { if (sock.readyState === 1) sock.send('ping') }, 20000)
    }
    sock.onmessage = e => {
      if (e.data === 'pong') return
      let m
      try { m = JSON.parse(e.data) } catch { return }
      if (m.type === 'state') { state.value = { ...m.state, insect: insectSafe(m.state.insect) }; peers.value = m.peers } // stanze vecchie: valori sicuri
      onMessage && onMessage(m)
    }
    sock.onclose = () => {
      clearInterval(ping)
      if (ws !== sock) return
      status.value = 'closed'
      if (stopped) return
      const wait = Math.min(3000, 400 * 2 ** retry++)
      timer = setTimeout(connect, wait)
    }
    sock.onerror = () => { try { sock.close() } catch {} }
  }

  const send = msg => {
    if (ws && ws.readyState === 1) { ws.send(JSON.stringify(msg)); return true }
    return false
  }
  // direzione del joystick: al massimo 20 volte al secondo; un valore (0,0) passa sempre
  let lastInput = 0, lastX = 0, lastY = 0, lastZ = 0
  const sendInput = (x, y, z = 0) => {
    const now = performance.now()
    const stop = x === 0 && y === 0 && z === 0
    if (!stop && now - lastInput < 50) return false
    if (stop && lastX === 0 && lastY === 0 && lastZ === 0 && now - lastInput < 400) return false
    lastInput = now; lastX = x; lastY = y; lastZ = z
    return send({ type: 'input', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z })
  }
  // chiude e (se non fermato) riapre su un'altra stanza
  function reconnect() {
    clearTimeout(timer)
    const old = ws
    ws = null
    if (old) { old.onclose = null; try { old.close() } catch {} }
    clearInterval(ping)
    state.value = null
    peers.value = { totem: 0, console: 0 }
    connect()
  }
  function stop() {
    stopped = true
    clearTimeout(timer)
    clearInterval(ping)
    if (ws) { ws.onclose = null; try { ws.close() } catch {} }
  }
  connect()
  return { status, state, peers, send, sendInput, reconnect, stop }
}
