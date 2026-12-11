// Collegamento telefono <-> computer: una "stanza" per ogni codice. Chi si collega riceve tutto quello che mandano gli altri.
export class Room {
  constructor(state) { this.state = state; }
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Serve un WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    const last = await this.state.storage.get('last');   // l'ultimo stato mandato dal telefono: chi arriva dopo lo trova gia' pronto
    if (last) server.send(last);
    this.peers();
    return new Response(null, { status: 101, webSocket: client });
  }
  peers(skip) {
    const all = this.state.getWebSockets().filter(w => w !== skip);
    const msg = JSON.stringify({ t: 'p', n: all.length });
    all.forEach(w => { try { w.send(msg); } catch (e) {} });
  }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 30000) return;
    if (msg.startsWith('{"t":"s"')) await this.state.storage.put('last', msg);
    this.state.getWebSockets().forEach(w => { if (w !== ws) { try { w.send(msg); } catch (e) {} } });
  }
  webSocketClose(ws) { this.peers(ws); }
  webSocketError(ws) { this.peers(ws); }
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const code = (url.searchParams.get('r') || '').toUpperCase();
    if (url.pathname !== '/ws' || !/^[A-Z0-9]{4,8}$/.test(code)) return new Response('Non trovato', { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(code)).fetch(req);
  },
};
