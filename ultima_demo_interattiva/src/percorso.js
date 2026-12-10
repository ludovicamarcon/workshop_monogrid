// Il percorso verso il laboratorio: ricerca della strada sul suolo (A*) e una strada come linea con le lunghezze.

// Una strada: lista di punti {x,z} (metri) con la distanza percorsa fino a ciascuno.
export class Route {
  constructor(pts) {
    this.pts = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1e-3)
    this.cum = [0]
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z))
    this.len = this.cum[this.cum.length - 1]
  }
  // punto a distanza s dall'inizio, con la direzione (dx,dz) del tratto
  at(s) {
    const { pts, cum } = this
    s = Math.min(this.len, Math.max(0, s))
    let i = 0
    while (i < pts.length - 2 && cum[i + 1] < s) i++
    const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)]
    const seg = cum[i + 1] - cum[i] || 1, t = pts.length > 1 ? (s - cum[i]) / seg : 0
    const dx = (b.x - a.x) / seg, dz = (b.z - a.z) / seg
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz }
  }
  // punto della strada piu' vicino a (x,z): distanza percorsa s e distanza laterale d
  nearest(x, z) {
    const { pts, cum } = this
    let s = 0, d = Math.hypot(x - pts[0].x, z - pts[0].z)
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], seg = cum[i + 1] - cum[i]
      const t = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (seg * seg)))
      const dd = Math.hypot(x - (a.x + (b.x - a.x) * t), z - (a.z + (b.z - a.z) * t))
      if (dd < d) { d = dd; s = cum[i] + seg * t }
    }
    return { s, d }
  }
}

// ---- ricerca del percorso (A* sulla griglia del suolo) ----

// distanza dai muri per ogni cella: 1 = accanto a un muro, 2 = a due celle, 3 = libero
const clearCache = new WeakMap()
function clearance(g) {
  let c = clearCache.get(g)
  if (c) return c
  const { nx, nz } = g
  c = new Uint8Array(nx * nz).fill(3)
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const free = (j, i) => !Number.isNaN(g.at(j, i))
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!free(j, i)) { c[j * nx + i] = 0; continue }
    for (const [a, b] of N4) if (!edgeOk(g, j, i, j + a, i + b)) { c[j * nx + i] = 1; break }
  }
  for (const lvl of [1, 2]) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (c[j * nx + i] !== 3) continue
      for (const [a, b] of N4) {
        const J = j + a, I = i + b
        if (J >= 0 && I >= 0 && J < nz && I < nx && c[J * nx + I] === lvl) { c[j * nx + i] = lvl + 1; break }
      }
    }
  }
  clearCache.set(g, c)
  return c
}
// si puo' passare dalla cella (j0,i0) alla vicina (j1,i1)? Stessa regola di Ground.canStep
function edgeOk(g, j0, i0, j1, i1) {
  const h1 = g.at(j1, i1)
  if (Number.isNaN(h1)) return false
  const h0 = g.at(j0, i0)
  if (Number.isNaN(h0)) return true
  return Math.abs(h1 - h0) <= g.slope * g.cell * Math.hypot(j1 - j0, i1 - i0)
}

// piccolo "mucchio" per prendere sempre la cella con costo piu' basso
class Heap {
  constructor() { this.a = [] }
  get size() { return this.a.length }
  push(k, v) {
    const a = this.a; a.push([k, v])
    let i = a.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop()
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === i) break
        [a[m], a[i]] = [a[i], a[m]]; i = m
      }
    }
    return top[1]
  }
}

// cella camminabile piu' vicina al punto (x,z), entro maxR metri
function nearestFree(g, x, z, maxR = 3) {
  const [j0, i0] = g.ij(x, z)
  const R = Math.ceil(maxR / g.cell)
  let best = null, bd = Infinity
  for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
    const d = Math.hypot(a, b)
    if (d >= bd || d * g.cell > maxR) continue
    if (!Number.isNaN(g.at(j0 + a, i0 + b))) { best = [j0 + a, i0 + b]; bd = d }
  }
  return best
}

// A* da (x0,z0) a (x1,z1). Ritorna una lista di punti {x,z} (metri) o null se non c'e' strada.
export function findPath(g, x0, z0, x1, z1) {
  const s = nearestFree(g, x0, z0), e = nearestFree(g, x1, z1)
  if (!s || !e) return null
  const { nx, nz, cell } = g
  const clr = clearance(g)
  const key = (j, i) => j * nx + i
  const gs = new Float32Array(nx * nz).fill(Infinity)
  const from = new Int32Array(nx * nz).fill(-1)
  const open = new Heap()
  const closed = new Uint8Array(nx * nz)
  const h = (j, i) => Math.hypot(j - e[0], i - e[1])
  gs[key(...s)] = 0
  open.push(h(...s), key(...s))
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  let found = false
  while (open.size) {
    const k = open.pop(), j = (k / nx) | 0, i = k % nx
    if (closed[k]) continue
    closed[k] = 1
    if (j === e[0] && i === e[1]) { found = true; break }
    for (const [a, b] of D8) {
      const J = j + a, I = i + b
      if (J < 0 || I < 0 || J >= nz || I >= nx) continue
      if (!edgeOk(g, j, i, J, I)) continue
      if (a && b && !(edgeOk(g, j, i, j + a, i) && edgeOk(g, j, i, j, i + b))) continue // niente angoli tagliati
      const c = clr[key(J, I)]
      const cost = Math.hypot(a, b) * (1 + (c === 1 ? 3 : c === 2 ? 1 : 0))
      const t = gs[k] + cost
      if (t < gs[key(J, I)]) { gs[key(J, I)] = t; from[key(J, I)] = k; open.push(t + h(J, I), key(J, I)) }
    }
  }
  if (!found) return null
  const cells = []
  for (let k = key(...e); k !== -1; k = from[k]) cells.push([(k / nx) | 0, k % nx])
  cells.reverse()
  const pts = cells.map(([j, i]) => ({ x: g.x0 + (i + 0.5) * cell, z: g.z0 + (j + 0.5) * cell }))
  return simplify(g, pts)
}

// toglie i punti inutili: se tra due punti si va dritti senza passare vicino ai muri, si salta quelli in mezzo
function simplify(g, pts) {
  if (pts.length < 3) return pts
  const clr = clearance(g)
  const straight = (a, b) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 0.08) // stessi passi di Ground.move: se qui si passa, si passa anche camminando
    let px = a.x, pz = a.z
    for (let k = 1; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n
      if (!g.canStep(px, pz, x, z)) return false
      const [j, i] = g.ij(x, z)
      if (clr[j * g.nx + i] < 2) return false
      px = x; pz = z
    }
    return true
  }
  const out = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let k = pts.length - 1
    while (k > i + 1 && !straight(pts[i], pts[k])) k--
    out.push(pts[k]); i = k
  }
  return out
}
