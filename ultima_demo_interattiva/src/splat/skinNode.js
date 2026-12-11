// Skin cromata per il giardino splat: stessa idea di insects3d/skin.js, ma scritta con i nodi TSL
// perche' il giardino splat usa il renderer WebGPU, dove i pezzi di shader GLSL non funzionano.
// Stessa interfaccia della skin WebGL: body, wing, vein, setGradient, setLook, update, dispose.
import * as THREE from 'three/webgpu'
import {
  abs, attribute, clamp, dot, float, fract, max, mix, normalize, normalView, positionView,
  pow, reflect, sin, texture, uniform, vec2, vec3
} from 'three/tsl'
import { GRADIENTS } from '../insects3d/gradients.js'

export function createSkin({ gain = 1 } = {}) {
  const ramp = document.createElement('canvas'); ramp.width = 256; ramp.height = 1
  const rampTex = new THREE.CanvasTexture(ramp); rampTex.colorSpace = THREE.SRGBColorSpace
  const imgs = GRADIENTS.map(g => { const im = new Image(); im.src = g.url; return im })
  let cur = 0
  function setGradient(i) {
    cur = Math.max(0, Math.min(GRADIENTS.length - 1, i | 0))
    const k = cur, im = imgs[k]
    const draw = () => {
      if (cur !== k) return
      const c = ramp.getContext('2d')
      c.save(); c.clearRect(0, 0, 256, 1)
      if (GRADIENTS[k].rot === -90) { c.translate(256, 0); c.scale(-1, 1) }
      c.drawImage(im, 0, 0, 256, 1); c.restore(); rampTex.needsUpdate = true
    }
    if (im.complete && im.naturalWidth) draw(); else im.addEventListener('load', draw, { once: true })
  }
  setGradient(0)

  const uPhase = uniform(0), uBands = uniform(0.7), uContrast = uniform(1.7), uGain = uniform(gain)
  const uOpacity = uniform(0.8), uVeinOpacity = uniform(0.5)

  // colore cromato: la sfumatura si legge in base all'angolo di vista (come nella skin WebGL)
  const chrome = () => {
    const N = normalize(normalView), V = normalize(positionView.negate())
    const R = reflect(V.negate(), N)
    const F = float(1).sub(clamp(dot(N, V), 0, 1))
    const T = F.mul(0.5).add(R.y.mul(0.5).add(0.5).mul(0.5)).add(R.x.mul(0.5).add(0.5).mul(0.12))
      .mul(uBands).add(uPhase).add(sin(uPhase.mul(0.6).add(R.x.mul(2.5)).add(R.z.mul(1.7))).mul(0.25))
    const tri = abs(fract(T).mul(2).sub(1))
    const rc = texture(rampTex, vec2(tri, 0.5)).rgb
    // luce finta: l'ambiente del giardino e' chiaro e dall'alto
    const L = float(0.45).add(R.y.mul(0.5).add(0.5).mul(0.55)).add(F.mul(0.2))
    const S = L.div(L.add(1))
    return rc.mul(float(0.04).add(uContrast.mul(1.7).mul(pow(S, 1.3)))).add(vec3(1).mul(pow(max(L.sub(1.5), 0), 2).mul(0.35))).mul(uGain)
  }

  const body = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const dk = clamp(max(attribute('aBlk', 'float'), attribute('aDark', 'float').mul(1.25)), 0, 1)
  body.colorNode = mix(chrome(), chrome().mul(0.06).add(0.008), dk)

  const wing = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false })
  wing.colorNode = chrome()
  wing.opacityNode = uOpacity.mul(mix(1, 0.55, attribute('aU', 'float')))

  const vein = new THREE.LineBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  vein.opacityNode = uVeinOpacity

  // aspetto: o = opacita' ali (0-100), r = riflessi (0-100)
  function setLook({ o = 80, r = 60 } = {}) {
    const k = r / 100
    uContrast.value = 0.9 + 1.6 * k
    uOpacity.value = o / 100
    uVeinOpacity.value = 0.65 * o / 100
  }
  setLook()

  return {
    body, wing, vein, setGradient, setLook,
    update(dt) { uPhase.value += dt * 0.15 },
    dispose() { for (const m of [body, wing, vein]) m.dispose(); rampTex.dispose() }
  }
}
