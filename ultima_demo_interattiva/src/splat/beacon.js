// Faro «usmaradio»: colonna di luce sul punto del laboratorio, con anello a terra, etichetta e freccia a bordo schermo.
import { DoubleSide, CylinderGeometry, RingGeometry, Group, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu'
import { float, uv, time, sin, vec3, oneMinus } from 'three/tsl'

const H = 14 // altezza della colonna (metri del giardino, scala insetto)

export function createBeacon(_T, scene) {
  const glow = (alpha, sempre = false) => {
    // sempre = disegnata sopra a tutto (anche dietro a muri e ringhiere): il faro deve vedersi da lontano
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !sempre, side: DoubleSide })
    m.colorNode = vec3(1.0, 0.62, 0.1) // arancio acceso: si vede sia sul buio sia sulle facciate chiare
    m.opacityNode = alpha
    return m
  }
  const pulse = sin(time.mul(2.2)).mul(0.12).add(0.88)
  const group = new Group()
  const column = new Mesh(new CylinderGeometry(0.25, 0.4, H, 24, 1, true), glow(oneMinus(uv().y).mul(0.5).add(0.12).mul(pulse), true))
  column.position.y = H / 2
  column.renderOrder = 10
  const core = new Mesh(new CylinderGeometry(0.07, 0.07, H, 8, 1, true), glow(oneMinus(uv().y).mul(0.9).add(0.05).mul(pulse), true))
  core.position.y = H / 2
  core.renderOrder = 11
  const ring = new Mesh(new RingGeometry(0.5, 1.1, 40), glow(float(0.8).mul(pulse)))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.06
  group.add(column, core, ring)
  group.frustumCulled = false
  group.traverse(o => { o.frustumCulled = false })
  scene.add(group)

  const top = new Vector3()
  const v = new Vector3()
  return {
    place(x, y, z) { group.position.set(x, y, z) },
    update(t) { ring.scale.setScalar(1 + 0.12 * Math.sin(t * 2.2)) },
    // etichetta sopra la colonna se e' in vista, altrimenti freccia sul bordo dello schermo
    hud(cam, wrap, label, arrow, dist, near) {
      if (!label || !arrow) return
      const w = wrap.clientWidth, h = wrap.clientHeight
      top.copy(group.position); top.y += H * 0.8
      v.copy(top).project(cam)
      const behind = v.z > 1
      const inView = !behind && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.9
      const txt = near ? 'sei arrivato' : dist + ' m'
      if (inView) {
        label.style.display = 'flex'; arrow.style.display = 'none'
        label.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px,${(0.5 - v.y * 0.5) * h}px) translate(-50%,-100%)`
        label.lastChild.textContent = txt
      } else {
        let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y
        const m = Math.hypot(x, y) || 1
        x /= m; y /= m
        const k = Math.min(0.9 / Math.max(Math.abs(x), 1e-3), 0.86 / Math.max(Math.abs(y), 1e-3))
        const px = (x * k * 0.5 + 0.5) * w, py = (0.5 - y * k * 0.5) * h
        const ang = Math.atan2(-y, x) * 180 / Math.PI
        label.style.display = 'none'; arrow.style.display = 'flex'
        arrow.style.transform = `translate(${px}px,${py}px) translate(-50%,-50%)`
        arrow.style.flexDirection = x > 0 ? 'row-reverse' : 'row' // il testo resta dentro lo schermo
        arrow.firstChild.style.transform = `rotate(${ang}deg)`
        arrow.lastChild.textContent = 'usmaradio · ' + dist + ' m'
      }
    },
    dispose() { scene.remove(group); group.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose() }) },
  }
}
