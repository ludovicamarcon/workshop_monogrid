// I 5 materiali del Sound Lab (public/lab/index.html: acciaio, corteccia, cemento, vetro, pelo) per gli oggetti del giardino.
// Stessi parametri del lab (colore, rugosita', metallo, ripetizione e forza delle mappe) e stesse texture, che si leggono da /lab/textures
// (gia' servite dal lab: niente copie). Le texture si caricano una volta sola e i materiali sono condivisi fra tutti gli oggetti.
import * as T from 'three/webgpu'

export function creaMaterialiLab(env) {
  const L = new T.TextureLoader(), tex = []
  const ld = (dir, f, rep, srgb) => {
    const t = L.load(`/lab/textures/${dir}/${f}.jpg`)
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8
    if (srgb) t.colorSpace = T.SRGBColorSpace
    tex.push(t); return t
  }
  const pbr = (dir, o) => {
    const p = {
      map: ld(dir, 'albedo', o.rep, true), normalMap: ld(dir, 'normal', o.rep), roughnessMap: ld(dir, 'roughness', o.rep), roughness: 1, metalness: o.metal || 0,
      envMap: env, envMapIntensity: o.env, normalScale: new T.Vector2(o.ns, o.ns),
    }
    if (o.ao) { p.aoMap = ld(dir, 'ao', o.rep); p.aoMapIntensity = o.aoI || 1 }
    if (o.bump) { p.bumpMap = ld(dir, 'height', o.rep); p.bumpScale = o.bump }
    if (o.metalMap) p.metalnessMap = ld(dir, 'metallic', o.rep)
    if (o.color) p.color = new T.Color(...o.color)
    return new T.MeshStandardMaterial(p)
  }
  const acciaio = pbr('acciaio', { rep: [3, 2], ns: 1, env: 1.3, ao: true, metal: 1, metalMap: true })
  const corteccia = pbr('corteccia', { rep: [2, 1], ns: 2.6, env: 0.4, ao: true, aoI: 1.8, bump: 1.2, color: [2.6, 2.6, 2.6] })
  const cemento = pbr('cemento', { rep: [3, 2], ns: 3.4, env: 0.6, ao: true, aoI: 2.2, bump: 1.6, color: [1.12, 1.18, 1.32] }) // un po' piu' chiaro e freddo, come nel lab
  // vetro: nel lab sono due gusci (riflessi + retro appena velato); qui un guscio solo, con le ondulazioni del lab, velato di azzurro per vedersi sul giardino
  const vn = ld('vetro', 'normal', [3, 2])
  const vetro = new T.MeshStandardMaterial({
    color: 0x9cc4d8, roughness: 0.05, metalness: 0, normalMap: vn, normalScale: new T.Vector2(1, 1), envMap: env, envMapIntensity: 1.2,
    transparent: true, opacity: 0.55, // depthWrite resta acceso: senza, lo splat disegnato dopo copre l'oggetto
  })
  // pelo: nel lab sono 44 gusci di capelli (troppo pesanti per decine di oggetti): qui nucleo rosa del lab (#ff7aa8) e rilievo a rumore fine
  const N = 128, d = new Uint8Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { const v = 90 + Math.random() * 165; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255 }
  const rumore = new T.DataTexture(d, N, N); rumore.wrapS = rumore.wrapT = T.RepeatWrapping; rumore.repeat.set(10, 7); rumore.needsUpdate = true
  tex.push(rumore)
  const pelo = new T.MeshStandardMaterial({ color: 0xff7aa8, roughness: 1, metalness: 0, bumpMap: rumore, bumpScale: 2.5, envMap: env, envMapIntensity: 0.3, emissive: 0xff7aa8, emissiveIntensity: 0.3 })
  const mats = [acciaio, corteccia, cemento, vetro, pelo]
  return { mats, dispose() { mats.forEach(m => m.dispose()); tex.forEach(t => t.dispose()) } }
}
