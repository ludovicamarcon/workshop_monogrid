// Il sentiero luminoso sul suolo: una striscia sottile e tante frecce (chevron) che scorrono verso la porta.
import * as T from 'three'

const SP = 1.6      // distanza tra due frecce (m)
const V = 1.6       // velocita' con cui le frecce scorrono (m/s)
const CAP = 160     // massimo di frecce disegnate
const STEP = 0.3    // passo della striscia (m)
const MAXPTS = 700  // massimo di punti della striscia
const COLOR = 0xffb800
const HW = 0.1      // mezza larghezza della striscia (m)

// freccia piatta, con la punta verso +z
function chevron() {
  const g = new T.BufferGeometry()
  const v = [-0.34, 0, -0.1, 0, 0, 0.26, 0.34, 0, -0.1, 0.34, 0, -0.3, 0, 0, -0.02, -0.34, 0, -0.3]
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4])
  return g
}

const clamp01 = v => Math.min(1, Math.max(0, v))

export class Sentiero {
  constructor(scene, ground, reduce) {
    this.ground = ground
    this.reduce = reduce
    this.route = null
    this.shift = 0
    this.lastY = 0
    this.group = new T.Group()
    this.group.frustumCulled = false
    const chevMat = new T.MeshBasicMaterial({ color: COLOR, side: T.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    this.chev = new T.InstancedMesh(chevron(), chevMat, CAP)
    this.chev.frustumCulled = false
    this.chev.count = 0
    const rg = new T.BufferGeometry()
    rg.setAttribute('position', new T.BufferAttribute(new Float32Array(MAXPTS * 2 * 3), 3).setUsage(T.DynamicDrawUsage))
    const idx = []
    for (let i = 0; i < MAXPTS - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
    rg.setIndex(idx)
    rg.setDrawRange(0, 0)
    const ribMat = new T.MeshBasicMaterial({ color: COLOR, side: T.DoubleSide, transparent: true, opacity: 0.7, toneMapped: false, depthWrite: false })
    this.rib = new T.Mesh(rg, ribMat)
    this.rib.frustumCulled = false
    // traccia debole che si vede anche attraverso piante e muri, quando il sentiero e' coperto
    const ghostMat = new T.MeshBasicMaterial({ color: COLOR, side: T.DoubleSide, transparent: true, opacity: 0.3, toneMapped: false, depthTest: false, depthWrite: false })
    this.ghost = new T.InstancedMesh(this.chev.geometry, ghostMat, CAP)
    this.ghost.instanceMatrix = this.chev.instanceMatrix
    this.ghost.frustumCulled = false
    this.ghost.count = 0
    this.ghost.renderOrder = 5
    this.group.add(this.rib, this.chev, this.ghost)
    scene.add(this.group)
  }
  // nuova strada; "adv" = quanto l'utente ha gia' percorso sulla vecchia, cosi' le frecce non saltano
  setRoute(route, adv) {
    this.route = route
    this.shift -= adv
  }
  y(x, z, lift) {
    const h = this.ground.smooth(x, z)
    if (!Number.isNaN(h)) this.lastY = h
    return this.lastY + lift
  }
  // sU = distanza percorsa dall'utente sulla strada
  update(t, sU) {
    const r = this.route
    const s0 = r ? Math.min(r.len, sU + 0.5) : 0
    const n = r ? Math.min(MAXPTS, Math.floor((r.len - s0) / STEP) + 1) : 0
    if (n < 2) { this.rib.geometry.setDrawRange(0, 0); this.chev.count = this.ghost.count = 0; return }
    // striscia
    const pos = this.rib.geometry.attributes.position
    for (let i = 0; i < n; i++) {
      const a = r.at(Math.min(r.len, s0 + i * STEP))
      const y = this.y(a.x, a.z, 0.05)
      pos.setXYZ(2 * i, a.x + a.dz * HW, y, a.z - a.dx * HW)
      pos.setXYZ(2 * i + 1, a.x - a.dz * HW, y, a.z + a.dx * HW)
    }
    pos.needsUpdate = true
    this.rib.geometry.setDrawRange(0, (n - 1) * 6)
    // frecce: ferme rispetto al sentiero e in marcia verso la porta
    const lat = (((this.reduce ? 0 : t * V) + this.shift) % SP + SP) % SP
    let s = s0 + (((lat - s0) % SP) + SP) % SP
    const m = new T.Matrix4(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), UP = new T.Vector3(0, 1, 0)
    let k = 0
    for (; k < CAP && s < r.len - 0.2; s += SP) {
      const a = r.at(s)
      const y0 = this.y(a.x, a.z, 0.08), y1 = this.y(a.x + a.dx * 0.3, a.z + a.dz * 0.3, 0.08)
      Z.set(a.dx * 0.3, y1 - y0, a.dz * 0.3).normalize()
      X.crossVectors(UP, Z).normalize()
      Y.crossVectors(Z, X)
      const f = clamp01((s - s0) / 0.8) * clamp01((r.len - 0.2 - s) / 1.0)
      const sc = 1.5 * f
      m.makeBasis(X.multiplyScalar(sc), Y.multiplyScalar(sc), Z.multiplyScalar(sc)).setPosition(a.x, y0, a.z)
      this.chev.setMatrixAt(k++, m)
    }
    this.chev.count = this.ghost.count = k
    this.chev.instanceMatrix.needsUpdate = true
  }
  dispose() {
    this.group.removeFromParent()
    this.chev.geometry.dispose(); this.chev.material.dispose()
    this.rib.geometry.dispose(); this.rib.material.dispose()
    this.ghost.material.dispose()
    this.chev.dispose()
  }
}
