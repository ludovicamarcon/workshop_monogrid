import * as THREE from 'three/webgpu'
import {
  float, length, max, mix, pass, pow, saturation, screenUV, smoothstep, uniform, vec3, vec4, vibrance
} from 'three/tsl'

const DEFAULTS = {
  exposure: 1.0,
  contrast: 0.12,
  saturation: 1.0,
  vibrance: 0.0,
  temperature: 0.0,
  tint: 0.0,
  lift: -0.012,
  gamma: 1.0,
  gain: 1.0,
  vignette: 0.0
}
const WB_STRENGTH = 0.6

export const createGrade = ({ renderer, scene, camera, whiteBalance = [1, 1, 1] }) => {
  const params = Object.fromEntries(
    Object.entries(DEFAULTS).map(([key, value]) => [key, uniform(value)])
  )
  const enabledMix = uniform(1)
  const p = params

  const scenePass = pass(scene, camera).getTextureNode()
  const raw = scenePass.rgb

  // all math is linear; the pipeline's output transform does the sRGB encode once
  const wb = uniform(new THREE.Vector3(...whiteBalance.map(x => 1 + (x - 1) * WB_STRENGTH)))
  const balanced = raw
    .mul(wb)
    .mul(p.exposure)
    .mul(vec3(float(1).add(p.temperature), float(1).sub(p.tint), float(1).sub(p.temperature)))
    .mul(p.gain)
  const lifted = max(balanced.add(p.lift.mul(float(1).sub(balanced))), 0)
  const gammaed = pow(lifted, vec3(float(1).div(p.gamma)))

  // s-curve in gamma space so the pivot sits near perceptual mid grey
  const perceptual = pow(gammaed, vec3(1 / 2.2))
  const curved = mix(perceptual, smoothstep(0, 1, perceptual), p.contrast)
  const contrasted = pow(max(curved, 0), vec3(2.2))

  const colored = vibrance(saturation(contrasted, p.saturation), p.vibrance)

  const dist = length(screenUV.sub(0.5)).mul(1.4142)
  const vig = float(1).sub(p.vignette.mul(smoothstep(0.35, 1, dist)))
  const graded = max(colored.mul(vig), 0)

  const pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputNode = vec4(mix(raw, graded, enabledMix), scenePass.a)

  return {
    render: () => pipeline.render(),
    params,
    get enabled() { return enabledMix.value > 0.5 },
    set enabled(value) { enabledMix.value = value ? 1 : 0 }
  }
}
