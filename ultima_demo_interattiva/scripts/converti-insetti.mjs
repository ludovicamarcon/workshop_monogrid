// Converte i modelli OBJ di holyyvia (cartella 11.12/insetti) in file .glb compatti per il web.
// Uso: node scripts/converti-insetti.mjs <cartella 11.12/insetti> [cartella di uscita]
// - unisce i gruppi simili (le 48 zampe diventano un solo pezzo «zampe»); le ali e le elitre restano separate
// - posizioni a 16 bit e normali a 8 bit (estensione KHR_mesh_quantization): nessuna libreria da installare
// - ogni pezzo e' un nodo con nome; extras.dark = 1 per le parti che restano nere (occhi, antenne, strisce...)
import fs from 'node:fs'
import path from 'node:path'

const src = process.argv[2]
const out = process.argv[3] || 'public/models/insetti'
if (!src) { console.error('manca la cartella degli insetti'); process.exit(1) }
fs.mkdirSync(out, { recursive: true })

// parti che restano nere (stesse regole della demo di holyyvia)
function isDark(insect, name) {
  if (/occhio|ocello|antenn|artiglio|pungiglione|proboscide|mandibola|palpo/.test(name)) return true
  if (insect === 'ape' && /tergito[246]_/.test(name)) return true
  if (insect === 'coccinella' && /testa_testa|pronoto|ventre/.test(name)) return true
  if (insect === 'libellula' && /tergito_(2|4|6|8|10)$/.test(name)) return true
  if (insect === 'farfalla' && /tergito_(2|4|6|8|10)$/.test(name)) return true
  return false
}
// nome del pezzo unito: toglie il numero finale, tranne per ali ed elitre (restano una per una)
function pieceName(insect, g) {
  const dark = isDark(insect, g)
  if (/^(ali_|elitra_)/.test(g)) return g
  let base = g.replace(/_\d+$/, '')
  if (/^addome_tergito/.test(g)) base = 'addome_tergito'
  if (/^zampe_/.test(g)) base = /artiglio/.test(g) ? 'zampe_artiglio' : 'zampe'
  if (/^antenne_/.test(g)) base = 'antenne'
  return base + (dark && !/^(zampe_artiglio|antenne)$/.test(base) && !/occhio|ocello|artiglio|antenn|proboscide|mandibola|palpo/.test(base) ? '_nero' : '')
}

function parseObj(file) {
  const V = [], N = []
  const groups = new Map() // nome originale -> triangoli [a,b,c] (indici globali)
  let cur = null
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.startsWith('v ')) V.push(line.slice(2).trim().split(/\s+/).map(Number))
    else if (line.startsWith('vn ')) N.push(line.slice(3).trim().split(/\s+/).map(Number))
    else if (line.startsWith('g ') || line.startsWith('o ')) { const n = line.slice(2).trim(); cur = groups.get(n) || []; groups.set(n, cur) }
    else if (line.startsWith('f ')) {
      const idx = line.slice(2).trim().split(/\s+/).map(t => parseInt(t.split('/')[0], 10) - 1)
      for (let i = 1; i < idx.length - 1; i++) cur.push([idx[0], idx[i], idx[i + 1]])
    }
  }
  return { V, N, groups }
}

function convert(insect) {
  const { V, N, groups } = parseObj(path.join(src, insect, insect + '.obj'))
  // unisco i gruppi per nome del pezzo
  const pieces = new Map()
  for (const [g, tris] of groups) {
    const key = pieceName(insect, g)
    const p = pieces.get(key) || { name: key, dark: isDark(insect, g), tris: [] }
    p.tris.push(...tris); pieces.set(key, p)
  }
  const chunks = [] // buffer binari
  const bufferViews = [], accessors = [], meshes = [], nodes = []
  let offset = 0
  const push = (buf, target) => {
    const pad = (4 - (offset % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad }
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) })
    chunks.push(buf); offset += buf.length
    return bufferViews.length - 1
  }
  for (const p of pieces.values()) {
    // vertici usati, rinumerati
    const map = new Map(), list = []
    const ix = []
    for (const t of p.tris) for (const k of t) {
      if (!map.has(k)) { map.set(k, list.length); list.push(k) }
      ix.push(map.get(k))
    }
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
    for (const k of list) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], V[k][a]); mx[a] = Math.max(mx[a], V[k][a]) }
    const c = mn.map((v, a) => (v + mx[a]) / 2), h = mn.map((v, a) => Math.max((mx[a] - v) / 2, 1e-6))
    const pos = Buffer.alloc(list.length * 8) // 3 x int16 + 2 di riempimento
    const nor = Buffer.alloc(list.length * 4) // 3 x int8 + 1 di riempimento
    list.forEach((k, i) => {
      for (let a = 0; a < 3; a++) pos.writeInt16LE(Math.round(((V[k][a] - c[a]) / h[a]) * 32767), i * 8 + a * 2)
      const n = N[k] || [0, 1, 0], l = Math.hypot(...n) || 1
      for (let a = 0; a < 3; a++) nor.writeInt8(Math.round((n[a] / l) * 127), i * 4 + a)
    })
    const big = list.length > 65535
    const idx = Buffer.alloc(ix.length * (big ? 4 : 2))
    ix.forEach((v, i) => big ? idx.writeUInt32LE(v, i * 4) : idx.writeUInt16LE(v, i * 2))
    const vp = push(pos, 34962); bufferViews[vp].byteStride = 8
    const vn = push(nor, 34962); bufferViews[vn].byteStride = 4
    const vi = push(idx, 34963)
    const a0 = accessors.length
    accessors.push({ bufferView: vp, componentType: 5122, normalized: true, count: list.length, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] })
    accessors.push({ bufferView: vn, componentType: 5120, normalized: true, count: list.length, type: 'VEC3' })
    accessors.push({ bufferView: vi, componentType: big ? 5125 : 5123, count: ix.length, type: 'SCALAR' })
    meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: a0, NORMAL: a0 + 1 }, indices: a0 + 2, mode: 4 }] })
    nodes.push({ name: p.name, mesh: meshes.length - 1, translation: c, scale: h, extras: { dark: p.dark ? 1 : 0 } })
  }
  const json = {
    asset: { version: '2.0', generator: 'scripts/converti-insetti.mjs (modelli: holyyvia)' },
    extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews,
    buffers: [{ byteLength: offset + ((4 - (offset % 4)) % 4) }]
  }
  let jb = Buffer.from(JSON.stringify(json)); jb = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)])
  let bb = Buffer.concat(chunks); bb = Buffer.concat([bb, Buffer.alloc((4 - (bb.length % 4)) % 4)])
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + bb.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.write('JSON', 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bb.length, 0); bh.write('BIN\0', 4)
  const glb = Buffer.concat([head, jh, jb, bh, bb])
  fs.writeFileSync(path.join(out, insect + '.glb'), glb)
  console.log(insect, pieces.size, 'pezzi', (glb.length / 1024).toFixed(0) + ' KB')
}

for (const i of ['ape', 'farfalla', 'coccinella', 'libellula']) convert(i)
