import {
  DirectionalLight, HemisphereLight, InstancedMesh, MeshStandardNodeMaterial,
  SphereGeometry, BoxGeometry, StorageInstancedBufferAttribute,
} from 'three/webgpu'
import {
  abs, cameraViewMatrix, cross, float, instanceIndex, max, normalGeometry,
  positionGeometry, select, storage, transformDirection, vec3,
} from 'three/tsl'
import { Body, Particles, SHAPE_BALL, SHAPE_BOX, Wall, World } from 'force-gpu'

const SETS = 6
const BALLS = 48
const CRATES = 24
const SPEED = 12
const rand = (a, b) => a + Math.random() * (b - a)

// three.js has no public way to read a buffer it did not create
const readFrom = (renderer, gpuBuffer, count) => {
  const attr = new StorageInstancedBufferAttribute(count, 4)
  renderer.backend.get(attr).buffer = gpuBuffer
  return storage(attr, 'vec4', count).toReadOnly()
}

const randomQuat = () => {
  const [u, v, w] = [Math.random(), Math.random(), Math.random()]
  const a = Math.sqrt(1 - u), b = Math.sqrt(u)
  return [a * Math.sin(2 * Math.PI * v), a * Math.cos(2 * Math.PI * v), b * Math.sin(2 * Math.PI * w), b * Math.cos(2 * Math.PI * w)]
}

const bodiesMesh = (renderer, world, geometry, shape, color, boxSize) => {
  const room = world.bodyRoom
  const rows = readFrom(renderer, world.bodyBuffer, room * SETS)
  const at = n => rows.element(instanceIndex.mul(SETS).add(n))
  const center = at(0).xyz
  const turn = at(1).xyz
  const turnW = at(1).w
  const half = at(4).xyz
  const rotate = v => v.add(cross(turn, cross(turn, v).add(v.mul(turnW))).mul(2))
  const visible = at(5).x.equal(shape)
    .and(max(max(abs(center.x), abs(center.y)), abs(center.z)).lessThan(1e4))
  const scale = boxSize ? half.mul(2) : vec3(half.x)
  const material = new MeshStandardNodeMaterial({ color, roughness: 0.6 })
  material.positionNode = rotate(positionGeometry.mul(select(visible, scale, vec3(0)))).add(center)
  material.normalNode = transformDirection(rotate(normalGeometry), cameraViewMatrix).normalize()
  const mesh = new InstancedMesh(geometry, material, room)
  mesh.frustumCulled = false
  return mesh
}

export const createPhysics = async ({ renderer, scene, shell, walls, radius, start }) => {
  await renderer.init()
  const device = renderer.backend.device
  const world = new World({ device, particles: { radius } })

  world.add(new Particles({ positions: shell }))
  walls.forEach(w => world.add(new Wall(w)))
  // a capsule, so the ball and crate meshes do not draw it
  const insect = world.add(new Body({ type: 'kinematic', shape: { capsule: [0.3, 0.3] }, position: start }))

  const balls = Array.from({ length: BALLS }, () =>
    new Body({ shape: { ball: rand(0.1, 0.2) }, density: 300 }))
  const crates = Array.from({ length: CRATES }, () => {
    const s = rand(0.3, 0.45)
    return new Body({ shape: { box: [s, s, s] }, density: 400 })
  })
  world.prepare(...balls, ...crates)
  await world.init()

  const inWorld = new Set()
  const next = { ball: 0, crate: 0 }

  const launch = (pool, key, origin, dir, extra = {}) => {
    const body = pool[next[key]++ % pool.length]
    if (inWorld.has(body)) world.remove(body)
    body.reset({
      position: origin.map((o, i) => o + dir[i] * 0.6),
      velocity: dir.map(d => d * SPEED),
      ...extra,
    })
    world.add(body)
    inWorld.add(body)
  }

  const ballMesh = bodiesMesh(renderer, world, new SphereGeometry(1, 24, 16), SHAPE_BALL, 0xf08a24, false)
  const crateMesh = bodiesMesh(renderer, world, new BoxGeometry(1, 1, 1), SHAPE_BOX, 0xd9b98a, true)

  const sun = new DirectionalLight(0xffffff, 2.5)
  sun.position.set(3, 6, 4)
  scene.add(ballMesh, crateMesh, new HemisphereLight(0xffffff, 0x445566, 1.2), sun)

  return {
    update: seconds => world.update(Math.min(seconds, 0.1)),
    throwBall: (origin, dir) => launch(balls, 'ball', origin, dir),
    throwCrate: (origin, dir) => launch(crates, 'crate', origin, dir, { turn: randomQuat() }),
    moveInsect: p => insect.moveTo(p),
    stats: () => ({ shellCount: shell.length / 4, bodies: inWorld.size }),
  }
}
