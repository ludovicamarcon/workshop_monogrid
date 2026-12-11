<script setup>
// Giardino 3D: l'utente (un piccolo segnaposto scuro) cammina; la camera lo segue da dietro.
// L'insetto scelto e' la guida: vola davanti all'utente fino alla porta del laboratorio usmaradio e lo aspetta se resta indietro.
// Sul suolo un sentiero luminoso mostra la strada. Gli oggetti del giardino sono solo punti di interesse lungo il cammino.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as T from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { buildInsect, poseInsect, insettiPronti } from './insects3d/index.js'
import { createSkin } from './insects3d/skin.js'
import { loadGarden } from './garden.js'
import { BATTITO } from './insects3d/catalogo.js'
import { findPath, Route } from './percorso.js'
import { Sentiero } from './sentiero.js'

const props = defineProps({
  ids: { type: Array, default: () => ['ape'] },
  g: { type: Number, default: 0 },
  name: { type: String, default: '' },
  // parametri regolabili dal pannello: speed = utente (m/s), camDist (m) e per la guida scale (1 = misura base), flap (battito ali, 1 = normale),
  // guideSpeed (m/s), guideH (m da terra), waitD (m: oltre questa distanza dall'utente la guida aspetta)
  params: { type: Object, default: () => ({ speed: 3, camDist: 3.4, scale: 2.5, flap: 1, guideSpeed: 2.5, guideH: 1.2, waitD: 6 }) },
  // cambia valore quando si torna dal laboratorio: l'utente riparte dall'ingresso
  resetKey: { type: Number, default: 0 },
  // direzione del joystick, scritta da fuori: { x, y, t } (y > 0 = avanti)
  ctrl: { type: Object, default: () => ({ x: 0, y: 0, t: 0 }) },
  active: { type: Boolean, default: true },
})
const emit = defineEmits(['near', 'ready', 'status'])
const POI_R = 4 // un oggetto a meno di tanti metri dall'utente e' «vicino»

const wrap = ref(null)
const canvas = ref(null)
const tagEl = ref(null)
const poiEl = ref(null)
const guideEl = ref(null)
const arrowEl = ref(null)
const noGl = ref(false)
const failed = ref(false)
const progress = ref(0)
const loaded = ref(false)
const poiName = ref('')
const pct = computed(() => Math.round(progress.value * 100))
let dispose = () => {}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }

let gone = false
onMounted(async () => {
  try { await insettiPronti } catch (e) { console.error('Modelli degli insetti non caricati', e); return }
  if (gone) return
  let renderer
  try { renderer = new T.WebGLRenderer({ canvas: canvas.value, antialias: true, powerPreference: 'high-performance' }) } catch { renderer = null }
  if (!renderer) { noGl.value = true; return }
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.5
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(52, 1, 0.1, 1200)

  // cielo: si disegna una volta sola in una texture, usata come sfondo e come luce ambiente
  const sunDir = new T.Vector3().setFromSphericalCoords(1, T.MathUtils.degToRad(90 - 38), T.MathUtils.degToRad(150))
  {
    const sky = new Sky(); sky.scale.setScalar(1000)
    const u = sky.material.uniforms
    u.turbidity.value = 4; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8
    u.sunPosition.value.copy(sunDir)
    const s = new T.Scene(); s.add(sky)
    const pm = new T.PMREMGenerator(renderer)
    const rt = pm.fromScene(s, 0, 0.1, 2000)
    scene.background = rt.texture
    scene.environment = rt.texture
    scene.environmentIntensity = 0.45
    pm.dispose()
  }
  scene.fog = new T.Fog(0xc3d4e4, 90, 520)
  const sun = new T.DirectionalLight(0xfff1d8, 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -26
  sun.shadow.camera.right = sun.shadow.camera.top = 26
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 160
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3
  scene.add(sun, sun.target)
  scene.add(new T.HemisphereLight(0xcfe3ff, 0x6b6a52, 0.35))

  // utente: un piccolo segnaposto scuro (corpo + testa + anello bianco a terra)
  const uHolder = new T.Group()
  {
    const dark = new T.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6 })
    const body = new T.Mesh(new T.CapsuleGeometry(0.14, 0.38, 4, 14), dark); body.position.y = 0.34
    const head = new T.Mesh(new T.SphereGeometry(0.1, 14, 10), dark); head.position.y = 0.78
    const nose = new T.Mesh(new T.ConeGeometry(0.05, 0.14, 10), new T.MeshStandardMaterial({ color: 0xffffff })); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.62, 0.17)
    const ring = new T.Mesh(new T.RingGeometry(0.22, 0.3, 28), new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03
    ;[body, head].forEach(m => { m.castShadow = true })
    uHolder.add(body, head, nose, ring)
  }
  scene.add(uHolder)

  // guida: l'insetto scelto
  const holder = new T.Group()   // posizione
  const tilt = new T.Group()     // direzione + inclinazione
  holder.add(tilt)
  scene.add(holder)
  // l'aspetto cromato e' lo stesso dell'anteprima; il giardino ha meno luce, quindi un po' di guadagno
  const skin = createSkin(renderer, { gain: 2 })
  skin.setGradient(props.g)
  const cache = {}
  let model = null, flapPhase = 0
  function build() {
    if (model) tilt.remove(model.root)
    const key = props.ids.join('+')
    model = cache[key] || (cache[key] = buildInsect(props.ids, skin))
    model.root.scale.setScalar(1)
    const bb = new T.Box3().setFromObject(model.root), sz = bb.getSize(new T.Vector3())
    model.base = 0.55 / Math.max(sz.x, sz.z, 0.01)   // l'insetto misura circa mezzo metro
    tilt.add(model.root)
    model.root.scale.setScalar(model.base * props.params.scale)
  }
  build()
  watch(() => props.ids.join('+'), build)
  watch(() => props.g, v => skin.setGradient(v))

  // alone e scia della guida: si riconosce da lontano
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches
  const glow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,244,190,1)'); g.addColorStop(0.3, 'rgba(255,196,50,.7)'); g.addColorStop(1, 'rgba(255,170,0,0)')
    x.fillStyle = g; x.fillRect(0, 0, 64, 64)
    return new T.CanvasTexture(c)
  })()
  const halo = new T.Sprite(new T.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.6 }))
  halo.renderOrder = 2
  holder.add(halo)
  const TRAIL = 22
  const trailPos = Array.from({ length: TRAIL }, () => new T.Vector3())
  const trail = trailPos.map(() => {
    const sp = new T.Sprite(new T.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false }))
    sp.renderOrder = 1
    scene.add(sp)
    return sp
  })
  let trailT = 0

  // stato del movimento: P = utente, G = guida
  const P = new T.Vector3()
  const G = new T.Vector3()
  let sentiero = null
  let route = null, planT = 0, planX = 0, planZ = 0, guideInit = false
  let arrived = false, waiting = false, gScale = 1, gSpeed = 0, gHead = 0, gBob = 0, stillT = 0, sentKey = ''
  const vel = new T.Vector2()
  let heading = 0, camYaw = 0, roll = 0, bob = 0
  const camPos = new T.Vector3()
  let data = null, lab = null, pois = [], near = null, last = performance.now(), raf = 0, frameN = 0

  loadGarden(p => { progress.value = p }).then(g => {
    data = g
    lab = g.punti.find(p => p.tipo === 'laboratorio')
    pois = g.punti.filter(p => p.tipo === 'oggetto')
    scene.add(g.root)
    sentiero = new Sentiero(scene, g.ground, reduce)
    P.copy(g.spawn)
    G.copy(g.spawn); G.y += props.params.guideH
    loaded.value = true
    emit('ready')
    if (import.meta.env.DEV) window.__giardino = { P, G, vel, get guide() { return { arrived, waiting, route, stillT, gSpeed } }, get ground() { return data.ground }, get punti() { return data.punti }, cam, scene, renderer, get camYaw() { return camYaw }, set camYaw(v) { camYaw = v }, get heading() { return heading } }
  }).catch(e => { console.error('Giardino non caricato', e); failed.value = true })

  const _v = new T.Vector3()
  function project(x, y, z, el, ox = 0, oy = 0) {
    _v.set(x, y, z).project(cam)
    if (_v.z > 1 || !el) { if (el) el.style.opacity = '0'; return }
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight
    el.style.opacity = '1'
    el.style.transform = `translate(${((_v.x * 0.5 + 0.5) * w + ox).toFixed(1)}px, ${((-_v.y * 0.5 + 0.5) * h + oy).toFixed(1)}px) translate(-50%, -100%)`
  }

  // sistema la camera dietro l'utente, senza animazione
  function snapCam() {
    camPos.set(P.x - Math.sin(camYaw) * props.params.camDist, P.y + 1.4, P.z - Math.cos(camYaw) * props.params.camDist)
  }
  // calcola la strada dall'utente alla porta del laboratorio (A* sul suolo)
  function plan() {
    planT = 0; planX = P.x; planZ = P.z
    let pts = findPath(data.ground, P.x, P.z, lab.pos[0], lab.pos[2])
    if (!pts) pts = [{ x: lab.pos[0], z: lab.pos[2] }] // nessuna strada: dritta
    if (pts.length > 1 && Math.hypot(pts[0].x - P.x, pts[0].z - P.z) < 0.6) pts = pts.slice(1)
    const adv = route ? route.nearest(P.x, P.z).s : 0
    route = new Route([{ x: P.x, z: P.z }, ...pts])
    sentiero.setRoute(route, adv)
    if (!guideInit) {
      // all'inizio la guida e' poco davanti all'utente, non sopra di lui
      guideInit = true
      const a = route.at(1.8), b = route.at(3)
      G.x = a.x; G.z = a.z
      const gh = data.ground.smooth(a.x, a.z)
      G.y = (Number.isNaN(gh) ? P.y : gh) + props.params.guideH
      heading = camYaw = gHead = Math.atan2(b.x - P.x, b.z - P.z)
      trailPos.forEach(v => v.copy(G))
      snapCam()
    }
  }
  // l'utente riparte dall'ingresso
  function restart() {
    P.copy(data.spawn); vel.set(0, 0)
    route = null; guideInit = false; arrived = false; waiting = false; stillT = 0; gSpeed = 0; sentKey = ''
    near = null; emit('near', null)
  }
  watch(() => props.resetKey, () => { if (data) restart() })
  function pushStatus(stato, dist) {
    const k = stato + '|' + dist
    if (k !== sentKey) { sentKey = k; emit('status', { stato, dist }) }
  }

  // freccia a bordo schermo quando la guida e' fuori campo
  const _g = new T.Vector3()
  function arrow(x, y, z) {
    const el = arrowEl.value
    if (!el) return
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight
    _g.set(x, y, z).applyMatrix4(cam.matrixWorldInverse)
    const front = _g.z < 0
    const ndc = _v.set(x, y, z).project(cam)
    if (front && Math.abs(ndc.x) < 0.92 && Math.abs(ndc.y) < 0.88) { el.style.opacity = '0'; return }
    let dx = _g.x, dy = _g.y
    if (Math.hypot(dx, dy) < 1e-3) dy = -1
    const l = Math.hypot(dx, dy); dx /= l; dy /= l
    const m = Math.max(40, Math.min(w, h) * 0.08)
    const t = Math.min((w / 2 - m) / Math.max(1e-3, Math.abs(dx)), (h / 2 - m) / Math.max(1e-3, Math.abs(dy)))
    el.style.opacity = '1'
    el.style.transform = `translate(${(w / 2 + dx * t).toFixed(1)}px, ${(h / 2 - dy * t).toFixed(1)}px) translate(-50%,-50%) rotate(${Math.atan2(dx, dy).toFixed(3)}rad)`
  }
  watch(() => props.active, a => { if (a) near = null }) // tornando dal laboratorio si ricalcola «Interagisci»

  function frame(tm) {
    raf = requestAnimationFrame(frame)
    if (document.hidden || !props.active) { last = tm; return }
    const dt = Math.min(0.05, (tm - last) / 1000); last = tm
    const prm = props.params
    if (data) {
      const { ground } = data
      // la strada si ricalcola ogni tanto, se l'utente si e' spostato
      planT += dt
      if (!route || (planT > 0.4 && Math.hypot(P.x - planX, P.z - planZ) > 0.35)) plan()
      // ---- utente: direzione desiderata (rispetto alla camera)
      const c = props.ctrl
      const fresh = performance.now() - c.t < 600
      const ix = fresh ? c.x : 0, iy = fresh ? c.y : 0
      const mag = Math.min(1, Math.hypot(ix, iy))
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw)
      let dx = fx * iy - fz * ix, dz = fz * iy + fx * ix
      const dl = Math.hypot(dx, dz)
      if (dl > 1e-4) { dx /= dl; dz /= dl }
      const k = 1 - Math.exp(-dt * 7)
      vel.x += (dx * mag * prm.speed - vel.x) * k
      vel.y += (dz * mag * prm.speed - vel.y) * k
      const before = P.x + P.z
      ground.move(P, vel.x * dt, vel.y * dt)
      // ---- direzione dell'utente e della camera
      if (mag > 0.05 && dl > 1e-4) {
        const want = Math.atan2(dx, dz)
        const dh = angDiff(want, heading)
        heading += dh * (1 - Math.exp(-dt * 9))
        roll += (clamp(-dh * 0.5, -0.5, 0.5) - roll) * (1 - Math.exp(-dt * 6))
        // la camera segue piano la direzione di marcia, ma non quando si va all'indietro
        const dc = angDiff(want, camYaw)
        camYaw += dc * Math.max(0, Math.cos(dc)) * mag * (1 - Math.exp(-dt * 1.6))
      } else {
        roll += (0 - roll) * (1 - Math.exp(-dt * 6))
        // da fermo la camera si gira piano verso la guida, cosi' si vede dove andare
        const gd = Math.hypot(G.x - P.x, G.z - P.z)
        if (gd > 2) camYaw += angDiff(Math.atan2(G.x - P.x, G.z - P.z), camYaw) * (1 - Math.exp(-dt * 0.7))
      }
      // ---- altezza dell'utente: sul suolo
      bob += dt * (3 + Math.hypot(vel.x, vel.y))
      const gh = ground.smooth(P.x, P.z)
      const ty = Number.isNaN(gh) ? P.y : gh
      P.y += (ty - P.y) * (1 - Math.exp(-dt * 10))
      const sp = Math.hypot(vel.x, vel.y) / Math.max(0.5, prm.speed)
      uHolder.position.copy(P)
      uHolder.rotation.set(0.12 * sp, heading, 0, 'YXZ')
      uHolder.position.y += reduce ? 0 : Math.abs(Math.sin(bob * 1.6)) * 0.03 * sp

      // ---- guida: vola davanti all'utente lungo la strada verso la porta; aspetta se l'utente e' lontano
      const du = Math.hypot(P.x - G.x, P.z - G.z)
      const userSp = Math.hypot(vel.x, vel.y)
      stillT = userSp < 0.25 ? stillT + dt : 0
      const sg = route.nearest(G.x, G.z).s
      const su = route.nearest(P.x, P.z).s
      const ahead = sg > su + 0.3 // la guida e' davanti all'utente; se l'utente la supera, la guida lo raggiunge
      const atEnd = route.len - sg < 0.5
      const nearDoor = Math.hypot(P.x - lab.pos[0], P.z - lab.pos[2]) <= lab.raggio * (arrived ? 1.15 : 1)
      arrived = atEnd && nearDoor
      if (arrived || !ahead) waiting = false
      else if (!waiting) { if (du > prm.waitD) waiting = true }
      else if (du < prm.waitD * 0.8 && stillT < 1.5) waiting = false // l'utente si riavvicina
      // l'utente e' fermo da un po': la guida torna indietro verso di lui, fino a D/2
      const retreat = waiting && stillT > 1.5 && du > prm.waitD * 0.5
      let to = null, want = 0
      if (retreat) { to = route.at(Math.max(0, sg - 1.2)); want = prm.guideSpeed * 0.7 }
      else if (!waiting && !arrived) { to = route.at(sg + 1.2); want = prm.guideSpeed * (ahead ? 1 : 1.6) }
      let target = null
      if (to) {
        const ddx = to.x - G.x, ddz = to.z - G.z, dd = Math.hypot(ddx, ddz)
        if (!retreat && route.len - sg < 1.2) want = Math.min(want, 0.3 + dd * 1.2) // rallenta davanti alla porta
        gSpeed += (want - gSpeed) * (1 - Math.exp(-dt * 4))
        const step = Math.min(dd, gSpeed * dt)
        if (dd > 1e-4) { G.x += ddx / dd * step; G.z += ddz / dd * step; if (!retreat) target = Math.atan2(ddx, ddz) }
      } else gSpeed += (0 - gSpeed) * (1 - Math.exp(-dt * 5))
      gBob += dt * 2.2
      const gg = ground.smooth(G.x, G.z)
      const gy = (Number.isNaN(gg) ? G.y : gg + prm.guideH + (arrived ? 0.4 : 0)) + (reduce ? 0 : Math.sin(gBob) * 0.07)
      G.y += (gy - G.y) * (1 - Math.exp(-dt * 4))
      // direzione: verso la strada; ferma = verso l'utente; arrivata = verso la porta, con un lento dondolio
      if (target === null) {
        if (arrived) target = Math.atan2(lab.pos[0] - G.x, lab.pos[2] - G.z) + (reduce ? 0 : Math.sin(gBob * 0.7) * 0.7)
        else target = Math.atan2(P.x - G.x, P.z - G.z)
      }
      gHead += angDiff(target, gHead) * (1 - Math.exp(-dt * 4))
      holder.position.copy(G)
      const gsp = gSpeed / Math.max(0.5, prm.guideSpeed)
      tilt.rotation.set(0.35 * gsp, gHead, Math.sin(gBob * 0.8) * 0.06, 'YXZ')
      if (model) {
        // vicino alla camera (alla porta) si rimpicciolisce, per non coprire la scena
        gScale += (clamp(cam.position.distanceTo(G) / 4.5, 0.45, 1) - gScale) * (1 - Math.exp(-dt * 4))
        model.root.scale.setScalar(model.base * prm.scale * gScale)
        // ali: battono di piu' quando la guida si muove (sempre un po', anche ferma)
        if (!reduce) flapPhase += dt * model.flapHz * prm.flap * (0.5 + 0.9 * Math.min(1, gsp * 2))
        skin.update(dt)
        poseInsect(model, { angle: -Math.PI / 2, phase: flapPhase, battito: Math.min(1, BATTITO * (0.6 + 0.4 * Math.min(1, gsp * 2))) , floatAmp: 0 })
      }
      // alone e scia
      halo.scale.setScalar(1.5 * prm.scale * gScale)
      halo.material.opacity = 0.5 + (reduce ? 0 : 0.12 * Math.sin(gBob * 1.3))
      trailT += dt
      if (trailT > 0.045) {
        trailT = 0
        for (let i = TRAIL - 1; i > 0; i--) trailPos[i].copy(trailPos[i - 1])
        trailPos[0].copy(G)
      }
      trail.forEach((sp, i) => {
        const f = 1 - i / TRAIL, mv = Math.min(1, trailPos[i].distanceTo(G) / 0.5)
        sp.position.copy(trailPos[i])
        sp.scale.setScalar(0.9 * prm.scale * (0.35 + 0.65 * f) * mv)
        sp.material.opacity = 0.42 * f * f * mv
      })
      // sentiero sul suolo
      sentiero.update(tm / 1000, su)
      pushStatus(arrived ? 'arrivata' : waiting ? 'attesa' : 'va', Math.round(Math.max(0, route.len - su)))

      // ---- camera: dietro l'utente, ma mai dentro un muro
      const eye = 0.55
      const el = 0.42, d = prm.camDist
      const ox = -fx * Math.cos(el) * d, oy = Math.sin(el) * d, oz = -fz * Math.cos(el) * d
      let tmax = 1
      for (let s = 2; s <= 12; s++) {
        const t = s / 12, px = P.x + ox * t, pz = P.z + oz * t, py = P.y + eye + oy * t
        const g2 = ground.smooth(px, pz)
        if (Number.isNaN(g2) || py < g2 + 0.3) { tmax = Math.max(0.25, (s - 1) / 12); break }
      }
      const kc = 1 - Math.exp(-dt * (tmax < 1 ? 14 : 5))
      camPos.x += (P.x + ox * tmax - camPos.x) * kc
      camPos.y += (P.y + eye + oy * tmax - camPos.y) * kc
      camPos.z += (P.z + oz * tmax - camPos.z) * kc
      const cg = ground.smooth(camPos.x, camPos.z)
      cam.position.copy(camPos)
      if (!Number.isNaN(cg) && cam.position.y < cg + 0.35) cam.position.y = cg + 0.35
      cam.lookAt(P.x, P.y + 0.6, P.z)
      cam.updateMatrixWorld()
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
      // ---- sole e ombre seguono l'utente
      sun.position.copy(P).addScaledVector(sunDir, 80)
      sun.target.position.copy(P)
      if (++frameN % 2 === 0 || P.x + P.z !== before || gSpeed > 0.05) renderer.shadowMap.needsUpdate = true
      // ---- punti di interesse: etichetta e «Interagisci» quando l'utente e' vicino; alla porta, il laboratorio
      let best = null
      if (arrived) best = lab
      else {
        let bd = Infinity
        for (const p of pois) {
          const d = Math.hypot(P.x - p.pos[0], P.z - p.pos[2])
          if (d <= POI_R * (near && near.id === p.id ? 1.15 : 1) && d < bd) { best = p; bd = d }
        }
      }
      if (best && poiName.value !== best.nome) poiName.value = best.nome
      if (best) project(best.pos[0], best.pos[1] + (arrived ? 2 : 1.5), best.pos[2], poiEl.value, 0, -10)
      else if (poiEl.value) poiEl.value.style.opacity = '0'
      if ((best && best.id) !== (near && near.id)) { near = best; emit('near', near) }
      project(P.x, P.y + 1.05, P.z, tagEl.value)
      project(G.x, G.y + 0.5, G.z, guideEl.value)
      arrow(G.x, G.y, G.z)
    }
    renderer.render(scene, cam)
  }

  function resize() {
    const e = wrap.value, w = e.clientWidth, h = e.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
    renderer.setSize(w, h, false)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(wrap.value)
  resize()
  raf = requestAnimationFrame(frame)
  dispose = () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    Object.values(cache).forEach(m => m.dispose()); skin.dispose()
    if (sentiero) sentiero.dispose()
    trail.forEach(sp => { sp.material.dispose() }); halo.material.dispose(); glow.dispose()
    if (data) scene.remove(data.root)   // il giardino resta in memoria: non si scarica due volte
    renderer.dispose()
  }
})
onBeforeUnmount(() => { gone = true; dispose() })
</script>

<template>
  <div ref="wrap" class="g3d">
    <canvas ref="canvas" />
    <div ref="tagEl" class="tag">{{ name }}</div>
    <div ref="poiEl" class="poi">{{ poiName }}</div>
    <div ref="guideEl" class="tag guide">Guida</div>
    <div ref="arrowEl" class="arrow" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M24 4 L42 40 L24 31 L6 40 Z" /></svg></div>
    <div v-if="!loaded && !noGl" class="loading" role="status">
      <template v-if="!failed">
        <p class="t">Carico il giardino…</p>
        <div class="bar"><i :style="{ width: pct + '%' }" /></div>
        <p class="s">{{ pct }}%</p>
      </template>
      <p v-else class="t">Non riesco a caricare il giardino.</p>
    </div>
    <div v-if="noGl" class="loading"><p class="t">Il tuo browser non supporta WebGL.</p></div>
  </div>
</template>

<style scoped>
.g3d{position:absolute;inset:0;background:#cfe0ee}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tag,.poi{position:absolute;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap;font:700 clamp(14px,2.4vh,26px) 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;color:#fff;background:rgba(17,17,17,.72);padding:.25em .8em;border-radius:999px;will-change:transform}
.tag.guide{background:#fff;color:#111;font-size:clamp(12px,2vh,22px);box-shadow:0 2px 10px rgba(0,0,0,.2)}
.poi{font-size:clamp(14px,2.4vh,26px);background:#fff;color:#111;box-shadow:0 2px 14px rgba(0,0,0,.25)}
.arrow{position:absolute;left:0;top:0;width:clamp(36px,6vh,64px);height:clamp(36px,6vh,64px);opacity:0;pointer-events:none;will-change:transform}
.arrow svg{width:100%;height:100%;fill:#fff;stroke:#111;stroke-width:3;stroke-linejoin:round;filter:drop-shadow(0 2px 6px rgba(0,0,0,.35))}
.loading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:var(--bg,#fff);color:var(--ink,#111)}
.t{margin:0;font:700 clamp(22px,4vh,44px)/1.1 'Helvetica Neue',HelveticaNeue,Helvetica,'Nimbus Sans',Arial,sans-serif;letter-spacing:-.02em}
.s{margin:0;color:var(--mute,#6b6b6b);font-variant-numeric:tabular-nums}
.bar{width:min(60vw,420px);height:6px;border-radius:3px;background:var(--line,#e4e4e4);overflow:hidden}
.bar i{display:block;height:100%;background:var(--ink,#111);transition:width .2s}
</style>
