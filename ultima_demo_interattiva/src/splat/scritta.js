// Scritta «usmaradio» sul punto del laboratorio: testo bianco, sempre rivolto alla camera (e' un elemento HTML proiettato sullo schermo),
// con dimensione fissa cosi' si legge anche da lontano. Niente faro, niente luci.
import { Vector3 } from 'three/webgpu'

const ALTEZZA = 2.2 // metri sopra il suolo

export function createScritta() {
  const pos = new Vector3()
  const v = new Vector3()
  return {
    place(x, y, z) { pos.set(x, y + ALTEZZA, z) },
    // posiziona l'etichetta; fuori vista (o dietro la camera) si nasconde
    hud(cam, wrap, label) {
      if (!label) return
      v.copy(pos).project(cam)
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { label.style.display = 'none'; return }
      label.style.display = 'block'
      label.style.transform = `translate(${(v.x * 0.5 + 0.5) * wrap.clientWidth}px,${(0.5 - v.y * 0.5) * wrap.clientHeight}px) translate(-50%,-50%)`
    },
  }
}
