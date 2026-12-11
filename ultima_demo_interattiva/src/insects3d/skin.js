// "Skin" cromata: i colori vengono da una sfumatura (una striscia di 256 pixel) letta in base all'angolo di vista.
// Una skin per ogni scena WebGL: contiene i materiali condivisi da tutti gli insetti di quella scena.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GRADIENTS } from './gradients.js'

const CHROME = /* glsl */ `
  vec3 cV = normalize(vViewPosition);
  vec3 cR = reflect(-cV, normalize(normal));
  float cF = 1.0 - clamp(dot(normalize(normal), cV), 0.0, 1.0);
  float cT = (0.5 * cF + 0.5 * (cR.y * 0.5 + 0.5) + 0.12 * (cR.x * 0.5 + 0.5)) * uBands + uPhase + 0.25 * sin(uPhase * 0.6 + cR.x * 2.5 + cR.z * 1.7);
  float cTri = abs(fract(cT) * 2.0 - 1.0);
  vec3 cRc = texture2D(uRamp, vec2(cTri, 0.5)).rgb;
  float cL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 2.0);
  float cS = cL / (1.0 + cL);
  vec3 chrome = (cRc * (0.04 + uContrast * 1.7 * pow(cS, 1.3)) + vec3(1.0) * pow(max(cL - 1.5, 0.0), 2.0) * 0.35) * uGain;
  outgoingLight = mix(outgoingLight, chrome, uRampAmt);`

export function createSkin(renderer, { gain = 1 } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture
  pmrem.dispose()

  const ramp = document.createElement('canvas'); ramp.width = 256; ramp.height = 1
  const rampTex = new THREE.CanvasTexture(ramp); rampTex.colorSpace = THREE.SRGBColorSpace
  const U = { uRamp: { value: rampTex }, uRampAmt: { value: 1 }, uBands: { value: 0.7 }, uContrast: { value: 1.7 }, uPhase: { value: 0 }, uGain: { value: gain } }
  const imgs = GRADIENTS.map(g => { const im = new Image(); im.src = g.url; return im })
  let cur = 0
  function setGradient(i) {
    cur = Math.max(0, Math.min(GRADIENTS.length - 1, i | 0))
    const k = cur, im = imgs[k]
    const draw = () => {
      if (cur !== k) return
      const c = ramp.getContext('2d')
      c.save(); c.clearRect(0, 0, 256, 1)
      if (GRADIENTS[k].rot === -90) { c.translate(256, 0); c.scale(-1, 1) } // dall'alto al basso del quadrato
      c.drawImage(im, 0, 0, 256, 1); c.restore(); rampTex.needsUpdate = true
    }
    if (im.complete && im.naturalWidth) draw(); else im.addEventListener('load', draw, { once: true })
  }
  setGradient(0)

  // aggancia la cromatura al materiale; 'dark' = il corpo ha le zone scure (attributi aDark, aBlk)
  const hook = (m, dark) => {
    m.customProgramCacheKey = () => (dark ? 'cromo-corpo' : 'cromo-ala')
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + (dark ? 'attribute float aDark; attribute float aBlk; varying float vDk;' : 'attribute float aU; varying float vU;'))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (dark ? 'vDk = clamp(max(aBlk, aDark * 1.25), 0.0, 1.0);' : 'vU = aU;'))
      sh.fragmentShader = 'uniform sampler2D uRamp;\nuniform float uRampAmt, uBands, uContrast, uPhase, uGain;\n' + (dark ? 'varying float vDk;\n' : 'varying float vU;\n') + sh.fragmentShader.replace('#include <opaque_fragment>', CHROME +
        (dark ? '\n outgoingLight = mix(outgoingLight, outgoingLight * 0.06 + vec3(0.008), vDk);' : '\n diffuseColor.a *= mix(1.0, 0.55, vU);') + '\n#include <opaque_fragment>')
    }
    return m
  }
  const common = { color: 0xffffff, side: THREE.DoubleSide, envMap: envTex, iridescenceIOR: 1.6 }
  const body = hook(new THREE.MeshPhysicalMaterial(common), true)
  const wing = hook(new THREE.MeshPhysicalMaterial({ ...common, transparent: true, depthWrite: false }), false)
  const vein = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 })

  // aspetto: o = opacita' ali (0-100), r = riflessi (0-100)
  function setLook({ o = 80, r = 60 } = {}) {
    const k = r / 100
    for (const m of [body, wing]) {
      m.iridescence = 1; m.iridescenceThicknessRange = [150, 600]
      m.metalness = 0.85; m.roughness = 0.3
      m.envMapIntensity = (m === wing ? 2.2 : 1) * (0.3 + 1.2 * k)
    }
    U.uContrast.value = 0.9 + 1.6 * k
    wing.opacity = o / 100
    vein.opacity = 0.65 * o / 100
  }
  setLook()

  return {
    body, wing, vein, setGradient, setLook,
    update(dt) { U.uPhase.value += dt * 0.15 }, // i colori scorrono piano
    dispose() { for (const m of [body, wing, vein]) m.dispose(); rampTex.dispose(); envTex.dispose() }
  }
}
