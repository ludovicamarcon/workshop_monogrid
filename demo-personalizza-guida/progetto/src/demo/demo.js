import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Pane } from 'tweakpane'
import { GRADIENTS } from './gradients.js'
import apeUrl from '../../consegna/mascotte-insetti/ape/ape.obj?url'
import farfallaUrl from '../../consegna/mascotte-insetti/farfalla/farfalla.obj?url'
import coccinellaUrl from '../../consegna/mascotte-insetti/coccinella/coccinella.obj?url'
import libellulaUrl from '../../consegna/mascotte-insetti/libellula/libellula.obj?url'

const URLS = { ape: apeUrl, farfalla: farfallaUrl, coccinella: coccinellaUrl, libellula: libellulaUrl }
const FOV = 30

// parti che restano nere (occhi, antenne, artigli, strisce dell'ape...)
function isDark(insect, name) {
  if (/occhio|ocello|antenn|artiglio|pungiglione|proboscide|mandibola|palpo/.test(name)) return true
  if (insect === 'ape' && /tergito[246]_/.test(name)) return true
  if (insect === 'coccinella' && /testa_testa|pronoto|ventre/.test(name)) return true
  if (insect === 'libellula' && /tergito_(2|4|6|8|10)$/.test(name)) return true
  if (insect === 'farfalla' && /tergito_(2|4|6|8|10)$/.test(name)) return true
  return false
}

export function createDemo(canvas, els) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setClearColor(0x000000, 1)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture

  // parametri regolabili a occhio (pannello Tweakpane)
  const P = { iridescenza: 1.0, spessore: 600, metalness: 0.85, roughness: 0.3, riflessi: 0.9, tavolozza: 1.0, bande: 0.7, morphing: 0.15, contrasto: 1.7, opacitaAli: 0.8, velocita: 1.2, fluttua: 0.04 }

  // tavolozza colore: una striscia 256x1 letta in base all'angolo di vista
  const rampCanvas = document.createElement('canvas'); rampCanvas.width = 256; rampCanvas.height = 1
  const rampTex = new THREE.CanvasTexture(rampCanvas); rampTex.colorSpace = THREE.SRGBColorSpace
  const shared = { uRamp: { value: rampTex }, uRampAmt: { value: P.tavolozza }, uBands: { value: P.bande }, uContrast: { value: P.contrasto }, uPhase: { value: 0 } }
  const imgs = GRADIENTS.map((g) => { const im = new Image(); im.src = g.url; return im })
  let curGrad = 0
  function setGradient(i) {
    curGrad = i
    const im = imgs[i], g = rampCanvas.getContext('2d')
    const draw = () => {
      if (curGrad !== i) return
      g.save(); g.clearRect(0, 0, 256, 1)
      // alto -> basso del quadrato = destra -> sinistra dell'immagine (rot -90) o il contrario (rot 90)
      if (GRADIENTS[i].rot === -90) { g.translate(256, 0); g.scale(-1, 1) }
      g.drawImage(im, 0, 0, 256, 1); g.restore(); rampTex.needsUpdate = true
    }
    if (im.complete && im.naturalWidth) draw(); else im.addEventListener('load', draw, { once: true })
  }
  setGradient(0)

  const hook = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uRamp = shared.uRamp; sh.uniforms.uRampAmt = shared.uRampAmt
      sh.uniforms.uPhase = shared.uPhase; sh.uniforms.uBands = shared.uBands; sh.uniforms.uContrast = shared.uContrast
      sh.fragmentShader = 'uniform sampler2D uRamp;\nuniform float uRampAmt;\nuniform float uBands;\nuniform float uContrast;\nuniform float uPhase;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        // effetto cromo: la direzione del riflesso guida una tavolozza ripetuta a bande (onda triangolare, senza stacchi)
        vec3 cV = normalize(vViewPosition);
        vec3 cR = reflect(-cV, normalize(normal));
        float cF = 1.0 - clamp(dot(normalize(normal), cV), 0.0, 1.0);
        float cT = (0.5 * cF + 0.5 * (cR.y * 0.5 + 0.5) + 0.12 * (cR.x * 0.5 + 0.5)) * uBands + uPhase + 0.25 * sin(uPhase * 0.6 + cR.x * 2.5 + cR.z * 1.7);
        float cTri = abs(fract(cT) * 2.0 - 1.0);
        vec3 cRc = texture2D(uRamp, vec2(cTri, 0.5)).rgb;
        float cL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 2.0);
        // pieghe quasi nere, luci molto vive, punti bianchi sui riflessi piu' forti
        float cS = cL / (1.0 + cL);
        vec3 chrome = cRc * (0.04 + uContrast * 1.7 * pow(cS, 1.3)) + vec3(1.0) * pow(max(cL - 1.5, 0.0), 2.0) * 0.35;
        outgoingLight = mix(outgoingLight, chrome, uRampAmt);
        #include <opaque_fragment>`)
    }
    return m
  }
  const bodyMat = hook(new THREE.MeshPhysicalMaterial({ color: 0xffffff, side: THREE.DoubleSide, iridescenceIOR: 1.6 }))
  const wingMat = hook(new THREE.MeshPhysicalMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, depthWrite: false, iridescenceIOR: 1.6 }))
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x050505, metalness: 0.2, roughness: 0.25 })
  function applyParams() {
    for (const m of [bodyMat, wingMat]) {
      m.iridescence = P.iridescenza; m.iridescenceThicknessRange = [Math.max(50, P.spessore * 0.25), P.spessore]
      m.metalness = P.metalness; m.roughness = P.roughness; m.envMapIntensity = P.riflessi
    }
    wingMat.opacity = P.opacitaAli; wingMat.metalness = P.metalness; wingMat.envMapIntensity = P.riflessi * 2.2
    darkMat.envMapIntensity = P.riflessi * 0.6
    shared.uRampAmt.value = Math.min(1, P.tavolozza); shared.uBands.value = P.bande; shared.uContrast.value = P.contrasto
  }
  applyParams()

  // modelli (OBJ) caricati una volta sola
  const templates = {}, raw = {}
  // centra e porta a raggio 1
  function normalize(obj) {
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3())
    const r = box.getBoundingSphere(new THREE.Sphere()).radius
    const inner = obj.clone(true); inner.position.sub(c)
    const wrap = new THREE.Group(); wrap.add(inner); wrap.scale.setScalar(1 / r)
    return wrap
  }
  const loader = new OBJLoader()
  const ready = Promise.all(Object.keys(URLS).map((name) => new Promise((res, rej) => loader.load(URLS[name], (obj) => {
    obj.traverse((o) => {
      if (!o.isMesh) return
      o.material = isDark(name, o.name) ? darkMat : /^ali_ala/.test(o.name) ? wingMat : bodyMat
      if (o.material === wingMat) o.renderOrder = 5
    })
    raw[name] = obj; templates[name] = normalize(obj); res()
  }, undefined, rej))))

  // ---- ibrido: corpo, testa e zampe del primo insetto; ali e antenne del secondo ----
  const isWing = (n) => /^ali_/.test(n), isCover = (n) => /^elitra_/.test(n), isAnt = (n) => /^antenne_/.test(n)
  const isThorax = (n) => /^(torace|pronoto)_/.test(n)
  function thoraxBox(obj) {
    const b = new THREE.Box3()
    obj.updateMatrixWorld(true)
    obj.traverse((o) => { if (o.isMesh && isThorax(o.name)) b.expandByObject(o) })
    return b
  }
  function headBox(obj) {
    const b = new THREE.Box3()
    obj.updateMatrixWorld(true)
    obj.traverse((o) => { if (o.isMesh && /^testa_testa/.test(o.name)) b.expandByObject(o) })
    return b
  }
  const hybrids = {}
  function hybrid(a, b) {
    const key = a + '+' + b
    if (hybrids[key]) return hybrids[key]
    const A = raw[a], B = raw[b]
    const hasCoverA = (() => { let f = false; A.traverse((o) => { if (isCover(o.name)) f = true }); return f })()
    const bA = thoraxBox(A), bB = thoraxBox(B)
    const cA = bA.getCenter(new THREE.Vector3()), cB = bB.getCenter(new THREE.Vector3())
    const size = (bx) => bx.getSize(new THREE.Vector3()).length()
    const k = THREE.MathUtils.clamp(size(bA) / size(bB), 0.7, 1.6)
    const out = new THREE.Group()
    A.traverse((o) => { if (o.isMesh && !isWing(o.name) && !isAnt(o.name) && !(isCover(o.name) && !hasCoverA)) out.add(o.clone()) })
    // elitre (guscio): allineate sul torace
    const donor = new THREE.Group()
    B.traverse((o) => { if (o.isMesh && isCover(o.name) && !hasCoverA) donor.add(o.clone()) })
    donor.scale.setScalar(k); donor.position.copy(cA).addScaledVector(cB, -k)
    out.add(donor)
    // ali: ogni ala ha la radice (vertice piu' vicino al torace) portata sul torace dell'altro insetto;
    // la scala e' limitata perche' le ali non siano piu' lunghe di ~1.3 volte il corpo
    const bodyBox = new THREE.Box3().setFromObject(out)
    const bodyLen = Math.max(...bodyBox.getSize(new THREE.Vector3()).toArray())
    const wingBox = new THREE.Box3()
    B.traverse((o) => { if (o.isMesh && isWing(o.name)) wingBox.expandByObject(o) })
    const wingDim = Math.max(...wingBox.getSize(new THREE.Vector3()).toArray())
    const kw = Math.min(k, 1.3 * bodyLen / wingDim)
    const hsTA = bA.getSize(new THREE.Vector3()).multiplyScalar(0.5), hsTB = bB.getSize(new THREE.Vector3()).multiplyScalar(0.5)
    const wings = new THREE.Group()
    B.traverse((o) => {
      if (!o.isMesh || !isWing(o.name)) return
      const pa = o.geometry.attributes.position, v = new THREE.Vector3(), base = new THREE.Vector3()
      let best = Infinity
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const d = v.distanceToSquared(cB); if (d < best) { best = d; base.copy(v) } }
      const rel = base.clone().sub(cB).divide(hsTB.clone().max(new THREE.Vector3(1e-4, 1e-4, 1e-4)))
      rel.clamp(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1))
      const target = cA.clone().add(rel.multiply(hsTA))
      const g = new THREE.Group(); g.add(o.clone())
      g.scale.setScalar(kw); g.position.copy(target).addScaledVector(base, -kw)
      wings.add(g)
    })
    out.add(wings)
    // antenne: allineate sulla testa (altrimenti restano staccate)
    const hA = headBox(A), hB = headBox(B)
    const hcA = hA.getCenter(new THREE.Vector3()), hcB = hB.getCenter(new THREE.Vector3())
    const hk = THREE.MathUtils.clamp(hA.getSize(new THREE.Vector3()).length() / hB.getSize(new THREE.Vector3()).length(), 0.5, 2)
    const hsA = hA.getSize(new THREE.Vector3()).multiplyScalar(0.5), hsB = hB.getSize(new THREE.Vector3()).multiplyScalar(0.5)
    const ant = new THREE.Group()
    B.traverse((o) => {
      if (!o.isMesh || !isAnt(o.name)) return
      // punto di attacco = vertice dell'antenna piu' vicino alla testa; lo porto sulla testa dell'altro insetto
      const pa = o.geometry.attributes.position, v = new THREE.Vector3(), base = new THREE.Vector3()
      let best = Infinity
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const d = v.distanceToSquared(hcB); if (d < best) { best = d; base.copy(v) } }
      const rel = base.clone().sub(hcB).divide(hsB.clone().max(new THREE.Vector3(1e-4, 1e-4, 1e-4)))
      rel.clamp(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1))
      const target = hcA.clone().add(rel.multiply(hsA))
      const g = new THREE.Group(); g.add(o.clone())
      g.scale.setScalar(hk); g.position.copy(target).addScaledVector(base, -hk)
      ant.add(g)
    })
    out.add(ant)
    return (hybrids[key] = normalize(out))
  }

  // ---- caselle: 4 selettori + 2 posti nella scena grande ----
  const slots = []
  function makeSlot(el, key) {
    const scene = new THREE.Scene(); scene.environment = envTex
    const sun = new THREE.DirectionalLight(0xffffff, 0.5); sun.position.set(2, 3, 2); scene.add(sun)
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50)
    camera.position.set(0, 0, 3); camera.lookAt(0, 0, 0)
    // bob (fluttua) > holder (rotazione libera, quaternione) > modello
    const bob = new THREE.Group(); scene.add(bob)
    const holder = new THREE.Group(); bob.add(holder)
    const home = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, -0.6, 0))
    holder.quaternion.copy(home)
    const s = { key, el, scene, camera, bob, holder, home, name: null, lastAspect: 0, phase: Math.random() * 6, vx: 0, vy: 0, dragging: false }
    // trascinamento: ruota attorno agli assi dello schermo (sopra/sotto e destra/sinistra), senza limiti, con inerzia
    let last = null
    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', (e) => { s.dragging = true; last = [e.clientX, e.clientY]; s.vx = s.vy = 0; try { el.setPointerCapture(e.pointerId) } catch (_) {} })
    el.addEventListener('pointermove', (e) => {
      if (!s.dragging || !last) return
      const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY]
      s.vx = dx * 0.012; s.vy = dy * 0.012
      rotate(s, s.vx, s.vy)
    })
    const end = () => { s.dragging = false; last = null }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end)
    slots.push(s); return s
  }
  const _qx = new THREE.Quaternion(), _qy = new THREE.Quaternion()
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0)
  function rotate(s, ax, ay) { // ax = giro attorno a Y dello schermo, ay = attorno a X dello schermo
    _qy.setFromAxisAngle(AY, ax); _qx.setFromAxisAngle(AX, ay)
    s.holder.quaternion.premultiply(_qy).premultiply(_qx)
  }
  const thumbs = {}
  Object.keys(URLS).forEach((n) => { thumbs[n] = makeSlot(els.thumbs[n], 'thumb-' + n) })
  const stage = [makeSlot(els.stage[0], 'A'), makeSlot(els.stage[1], 'B')]

  function putInsect(slot, name) { // name = 'ape' oppure 'ape+farfalla' (ibrido)
    if (slot.name === name) return
    slot.holder.clear(); slot.name = name
    if (!name) return
    const [a, b] = name.split('+')
    const t = b ? hybrid(a, b) : templates[a]
    if (t) slot.holder.add(t.clone(true))
  }
  ready.then(() => { Object.keys(thumbs).forEach((n) => putInsect(thumbs[n], n)); if (pending) setSelection(pending) })
  let pending = null
  function setSelection(list) {
    pending = list
    if (!templates.ape) return
    putInsect(stage[0], list.length === 2 ? list[0] + '+' + list[1] : list[0] || null); putInsect(stage[1], null)
  }
  function resetViews() { for (const s of slots) { s.holder.quaternion.copy(s.home); s.vx = s.vy = 0 } }

  // distanza: l'insetto (raggio 1) sta intero nella casella
  function fit(s, w, h) {
    const a = w / h
    if (Math.abs(a - s.lastAspect) < 1e-3) return
    s.lastAspect = a; s.camera.aspect = a; s.camera.updateProjectionMatrix()
    const v = THREE.MathUtils.degToRad(FOV) / 2
    const half = Math.min(v, Math.atan(Math.tan(v) * a))
    const d = 0.92 / Math.sin(half)
    s.camera.position.set(0, 0, d)
  }

  let raf = 0
  const clock = new THREE.Clock()
  const tick = () => {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(0.1, clock.getDelta()), t = clock.elapsedTime
    shared.uPhase.value += dt * P.morphing // i colori scorrono di continuo
    const W = window.innerWidth, H = window.innerHeight
    renderer.setSize(W, H, false)
    renderer.setScissorTest(false); renderer.clear()
    renderer.setScissorTest(true)
    for (const s of slots) {
      if (!s.name) continue
      const r = s.el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue
      fit(s, r.width, r.height)
      s.bob.position.y = Math.sin(t * 1.3 + s.phase) * P.fluttua
      if (!s.dragging) {
        // inerzia dopo il lancio, poi lento giro automatico attorno all'asse verticale
        rotate(s, s.vx, s.vy); s.vx *= 0.94; s.vy *= 0.94
        if (Math.abs(s.vx) + Math.abs(s.vy) < 0.002) rotate(s, P.velocita * 0.35 * (s.key.startsWith('thumb') ? 1.6 : 1) * dt, 0)
      }
      const x = r.left, y = H - r.bottom
      renderer.setViewport(x, y, r.width, r.height); renderer.setScissor(x, y, r.width, r.height)
      renderer.render(s.scene, s.camera)
    }
  }
  tick()

  const pane = new Pane({ title: 'Insetti iridescenti', expanded: false })
  const f = pane.addFolder({ title: 'Aspetto' })
  const bind = (k, label, min, max, step) => f.addBinding(P, k, { label, min, max, step }).on('change', applyParams)
  bind('iridescenza', 'intensità iridescenza', 0, 1, 0.01)
  bind('spessore', 'spessore (nm)', 100, 1200, 10)
  bind('metalness', 'metalness', 0, 1, 0.01)
  bind('roughness', 'roughness', 0, 1, 0.01)
  bind('riflessi', 'intensità riflessi', 0, 4, 0.05)
  bind('tavolozza', 'forza cromatura', 0, 1, 0.05)
  bind('bande', 'bande di colore', 1, 10, 0.1)
  bind('morphing', 'velocità morphing colori', 0, 2, 0.01)
  bind('contrasto', 'contrasto cromo', 0.5, 3, 0.05)
  bind('opacitaAli', 'opacità ali', 0, 1, 0.05)
  const m = pane.addFolder({ title: 'Movimento' })
  m.addBinding(P, 'velocita', { label: 'velocità rotazione', min: 0, max: 10, step: 0.1 })
  m.addBinding(P, 'fluttua', { label: 'fluttuare', min: 0, max: 0.15, step: 0.005 })

  window.__demo = { P, slots, stage }
  return {
    setGradient, setSelection, resetViews, ready,
    dispose() { cancelAnimationFrame(raf); pane.dispose(); renderer.dispose() }
  }
}
