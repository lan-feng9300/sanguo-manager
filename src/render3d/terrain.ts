import * as T from 'three'
import { LANES, LANE_INFO, campGate, type Lane, type Side } from '../core/threeLaneBattle'

const WIDTH = 104, DEPTH = 70, CENTER_Z = 8.3
export const CAMP_SCALE = 0.85
const SCENERY_SCALE = 0.73
const mix = T.MathUtils.lerp
const smooth = T.MathUtils.smoothstep

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
}

function canvasTexture(canvas: HTMLCanvasElement) {
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export function groundHeight(x: number, z: number) {
  const plain = 0.044 * Math.sin(x * 0.62 + z * 0.43) + 0.041 * Math.cos(z * 1.14 - x * 0.28)
  const forest = Math.exp(-((z + 11.5) ** 2) / 12) * (0.96 + 0.47 * Math.cos(x * 0.26 + 0.8))
  const ridge = Math.exp(-((z + 19) ** 2) / 11) * (0.75 + Math.sin(x * 0.14) * 0.45 + Math.cos(x * 0.32) * 0.28)
  const outside = smooth(Math.abs(x), 25, 34) * 0.47 * Math.cos(z * 0.35)
  return plain + forest + ridge + outside
}

export function laneCenter(lane: Lane, x: number) {
  const { z } = LANE_INFO[lane]
  return z + (lane === 'mid' ? 0.24 : 0.5) * Math.sin(x * 0.23 + z)
}

// One metre in world space corresponds to the same number of texels on both axes.
// The UV origin is at the *back* left after rotating the plane, with v=1 there.
function groundMap(image?: HTMLImageElement) {
  if (!image) return null
  const map = new T.Texture(image)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.MirroredRepeatWrapping
  map.repeat.set(WIDTH / 60, DEPTH / 30)
  map.offset.set(0.5 - WIDTH / 120, 0.5 - DEPTH / 60 - CENTER_Z / 30)
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}

export function paintSky(image?: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  const w = canvas.width = 2172, h = canvas.height = 1222
  const c = canvas.getContext('2d')!
  const dusk = c.createLinearGradient(0, 0, 0, h * .26)
  dusk.addColorStop(0, '#747786')
  dusk.addColorStop(.45, '#ffda98')
  dusk.addColorStop(1, '#907b60')
  c.fillStyle = dusk
  c.fillRect(0, 0, w, h)
  if (image) c.drawImage(image, 0, 0, w, h * .316)
  return canvasTexture(canvas)
}

class MeshBatch {
  private entries: { matrix: T.Matrix4; color: T.Color }[] = []
  private object = new T.Object3D()

  constructor(private geometry: T.BufferGeometry, private material: T.Material) {}

  put(x: number, y: number, z: number, w: number, h: number, d: number, color: number, yaw = 0, tilt = 0) {
    this.object.position.set(x, y, z)
    this.object.rotation.set(0, yaw, tilt)
    this.object.scale.set(w, h, d)
    this.object.updateMatrix()
    this.entries.push({ matrix: this.object.matrix.clone(), color: new T.Color(color) })
  }

  beam(a: T.Vector3, b: T.Vector3, width: number, color: number, depth = width) {
    this.object.position.copy(a).lerp(b, 0.5)
    this.object.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    this.object.scale.set(width, a.distanceTo(b), depth)
    this.object.updateMatrix()
    this.entries.push({ matrix: this.object.matrix.clone(), color: new T.Color(color) })
  }

  mesh(parent: T.Object3D, shadows = true) {
    const mesh = new T.InstancedMesh(this.geometry, this.material, this.entries.length)
    this.entries.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
}

const vector = (x: number, y: number, z: number) => new T.Vector3(x, y, z)

function grain() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const c = canvas.getContext('2d')!, random = seededRandom(124)
  c.fillStyle = '#c6b393'
  c.fillRect(0, 0, 128, 256)
  for (let i = 0; i < 250; i++) {
    const x = random() * 128, y = random() * 278 - 24
    c.strokeStyle = i % 4 ? '#58462c55' : '#fff2d285'
    c.lineWidth = 0.45 + random() * 1.8
    c.beginPath()
    c.moveTo(x, y)
    c.bezierCurveTo(x + 2, y + 23, x - 2, y + 50, x, y + 10 + random() * 120)
    c.stroke()
  }
  return canvasTexture(canvas)
}

export function addTerrain(scene: T.Scene, painting?: HTMLImageElement, woodland?: HTMLImageElement) {
  const geometry = new T.PlaneGeometry(WIDTH, DEPTH, 260, 175).rotateX(-Math.PI / 2).translate(0, 0, CENTER_Z)
  const vertices = geometry.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(vertices.count * 4), 4)
  const tint = new T.Color()
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), z = vertices.getZ(i)
    vertices.setY(i, groundHeight(x, z))
    // Broad islands of shade and compressed, sunlit tracks on either flank.
    const cloud = Math.sin(.28 * x - .5 * z + Math.cos(z * .35)) * Math.cos(.29 * z + .07 * x)
    const edge = Math.sin(x + z) * .18 + Math.cos(.34 * x - z * 2.1) * .24
    const path = 1 - smooth(Math.min(Math.abs(z - laneCenter('top', x)), Math.abs(z - laneCenter('bot', x))) + edge, .55, 2)
    const shade = smooth(-z + edge, 7, 12) * .39 + smooth(z, 7, 16) * .35 + smooth(Math.abs(x), 17, 31) * .2
    tint.setHex(painting ? 0xede6da : 0x987d53).multiplyScalar(.96 + cloud * .15 + path * .16 - shade)
    // The angled replay can see past a camp, beyond the tactical camera's frustum.
    const haze = smooth(z + edge, -19.8, -15) * (1 - smooth(Math.abs(x) + edge, 30, 48))
    colors.setXYZW(i, tint.r + path * .12, tint.g, tint.b - path * .045, haze)
  }
  geometry.setAttribute('color', colors)
  geometry.computeVertexNormals()
  const floor = new T.Mesh(geometry, new T.MeshStandardMaterial({
    map: groundMap(painting), vertexColors: true, roughness: .97, transparent: true, alphaTest: .01,
  }))
  floor.receiveShadow = true
  floor.renderOrder = -2
  scene.add(floor)
  return decorateTerrain(scene, woodland)
}

function addWoodland(scene: T.Scene, atlas: HTMLImageElement | undefined) {
  const random = seededRandom(9178)
  const perTree = 2
  const meshes = atlas ? Array.from({ length: 4 }, (_, i) => {
    const tile = document.createElement('canvas')
    tile.width = atlas.width / perTree
    tile.height = atlas.height / perTree
    tile.getContext('2d')!.drawImage(atlas, i % 2 * tile.width, Math.floor(i / 2) * tile.height,
      tile.width, tile.height, 0, 0, tile.width, tile.height)
    const map = canvasTexture(tile)
    const material = new T.MeshStandardMaterial({
      map, alphaTest: 0.47, side: T.DoubleSide, roughness: 0.94,
      emissiveMap: map, emissive: 0x28271c,
    })
    return new MeshBatch(new T.PlaneGeometry(1, 1).translate(0, 0.49, 0), material)
  }) : []
  const trunks = atlas ? undefined :
    new MeshBatch(new T.CylinderGeometry(0.24, 0.46, 1, 6), new T.MeshStandardMaterial({ roughness: 1 }))
  const crowns = atlas ? undefined :
    new MeshBatch(new T.IcosahedronGeometry(1, 2), new T.MeshStandardMaterial({ roughness: 1 }))
  const tint = [0xf7f5de, 0xe0d8b5, 0xe4ecd4, 0xeae1c2]
  for (let i = 0; i < 265; i++) {
    const x = -29 + random() * 58
    const z = i < 240 ? -18.3 + random() * 9.15 : 8.9 + random() * 7.4
    if (z > 8 && Math.abs(x) < 13.5) continue
    if (z < -14 && Math.abs(x - 4) < 9 && random() > 0.37) continue
    const y = groundHeight(x, z)
    const height = ((z < -17 ? 1.35 : 1.12) + random() ** 1.75 * (z < -17 ? 2.35 : 2.95)) * (z < -17 ? 1 : SCENERY_SCALE)
    const style = Math.floor(random() * 4)
    if (atlas) meshes[style].put(x, y, z, height * (0.99 + random() * 0.3), height, 1, tint[style], -0.16 + (random() - 0.5) * 0.78)
    else {
      trunks?.put(x, y + height * 0.38, z, height * 0.12, height * 0.81, height * 0.12, 0x58452e)
      for (let j = 0; j < 7; j++) {
        const angle = j * 2.4, r = height * 0.2
        crowns?.put(x + Math.sin(angle) * r, y + height * (0.68 + j * 0.033), z + Math.cos(angle) * r,
          height * 0.22, height * 0.24, height * 0.2, [0x4a5137, 0x556049, 0x616644, 0x7a754b][style], angle)
      }
    }
  }
  if (atlas) for (const sign of [-1, 1]) {
    for (let i = 0; i < 52; i++) {
      const x = sign * (28.5 + random() * 8.5), z = -15 + random() * 27
      if (Math.abs(z) < 2) continue
      const height = 1.1 + random() * 2.1
      meshes[i % 4].put(x, groundHeight(x, z), z, height * 1.18, height, 1, tint[i % 4], -.35 * sign)
    }
  }
  for (const batch of meshes) {
    const mesh = batch.mesh(scene)
    mesh.customDepthMaterial = new T.MeshDepthMaterial({
      map: (mesh.material as T.MeshStandardMaterial).map, alphaTest: 0.52, side: T.DoubleSide, depthPacking: T.RGBADepthPacking,
    })
  }
  trunks?.mesh(scene)
  crowns?.mesh(scene)
}

function decorateTerrain(scene: T.Scene, woodland?: HTMLImageElement) {
  const random = seededRandom(2316)
  const rock = new T.IcosahedronGeometry(1, 1)
  const pos = rock.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    pos.setXYZ(i, x + .16 * y, Math.min(.58, y) + .24 * Math.cos(x * 4 + z * 2), z + .11 * x)
  }
  rock.computeVertexNormals()
  const stone = new MeshBatch(rock, new T.MeshStandardMaterial({ roughness: 1, flatShading: true }))
  const stick = new MeshBatch(new T.CylinderGeometry(0.25, 0.52, 1, 5), new T.MeshStandardMaterial({ roughness: 1 }))
  const greens = [0x4b5035, 0x5c6041, 0x646541, 0x48513c, 0x6e6742, 0x75704c]
  const rocks = [0x706859, 0x797261, 0x68604d, 0x958575, 0x837b64]
  addWoodland(scene, woodland)
  for (let i = 0; i < 152; i++) {
    const x = -28 + random() * 56, z = -19 + random() * 34
    if (Math.abs(z) < 9.8 && LANES.some((lane) => Math.abs(laneCenter(lane, x) - z) < 1.95)) continue
    if (Math.abs(x) > 14.8 && Math.abs(z) < 5.5) continue
    if (z > 9.3 && Math.abs(x) < 12.6 && random() > 0.28) continue
    const size = (0.12 + random() ** 2 * (z < -7 ? 0.89 : 0.47)) * SCENERY_SCALE
    stone.put(x, groundHeight(x, z) + size * 0.12, z, size, size * (0.34 + random() * 0.41), size * 0.56, rocks[i % rocks.length], random() * 6, random() * 0.44)
  }
  for (const [x, z, yaw] of [[-9.2, -2.9, 0.35], [-0.3, 2.83, -0.18], [3.5, -3.05, -0.23], [9.4, 2.9, 0.3], [13.9, -2.95, -0.5]]) {
    const y = groundHeight(x, z)
    for (let i = -1; i <= 1; i++) {
      const j = i * 0.34
      stone.put(x + j, y + 0.12, z + j * yaw, 0.31, 0.23 + random() * 0.1, 0.53, 0x544838, i)
      stick.beam(vector(x + j, y - 0.03, z - 0.28), vector(x + j + 0.11, y + 0.64, z + 0.32), 0.08, 0x6d5137)
      stick.beam(vector(x + j + 0.1, y - 0.02, z + 0.31), vector(x + j - 0.09, y + 0.56, z - 0.23), 0.073, 0x725436)
    }
    stick.beam(vector(x - 0.58, y + 0.28, z), vector(x + 0.58, y + 0.33, z + 0.05), 0.08, 0x755a3c)
  }
  stone.mesh(scene)
  stick.mesh(scene)

  const tuft = new T.BufferGeometry()
  tuft.setAttribute('position', new T.Float32BufferAttribute([
    -0.19, 0, 0, -0.02, 0, 0, -0.24, 0.49, 0,
    -0.032, 0, 0, 0.07, 0, 0, 0.08, 0.64, 0,
    0.1, 0, 0, 0.22, 0, 0, 0.29, 0.41, 0,
    0, 0, -0.17, 0, 0, -0.04, 0.01, 0.51, -0.23,
  ], 3))
  tuft.computeVertexNormals()
  const wind = { value: 0 }
  const straw = new T.MeshStandardMaterial({ roughness: 1, side: T.DoubleSide })
  straw.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind
    shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 base = instanceMatrix[3].xyz;
      float gust = sin(windTime * 2.5 - base.x * 1.2 + base.z * .8);
      transformed.x += position.y * position.y * (.22 + gust * .38);
    `)
  }
  const grass = new MeshBatch(tuft, straw)
  for (let i = 0; i < 4600; i++) {
    const x = -28 + random() * 56, z = -21 + random() * 36
    const nearRoad = LANES.some((lane) => Math.abs(z - laneCenter(lane, x)) < (lane === 'mid' ? 1.85 : 1.2))
    if ((Math.abs(x) > 14 && Math.abs(z) < 4.75) || (nearRoad && random() < 0.9)) continue
    const h = (0.18 + random() ** 2 * 0.65) * SCENERY_SCALE
    const d = (0.64 + random() * 0.65) * SCENERY_SCALE
    grass.put(x, groundHeight(x, z) + 0.014, z, d, h, d, z < 2 ? greens[i % greens.length] : 0xab9459, random() * 6.28)
  }
  grass.mesh(scene, false)
  return wind
}

export function addCamps(scene: T.Scene) {
  const grainMap = grain()
  const wood = new T.MeshStandardMaterial({ map: grainMap, roughness: 0.97 })
  const tilesMaterial = new T.MeshStandardMaterial({ roughness: 0.91 })
  for (const side of ['shu', 'wei'] as const) addCamp(scene, side, wood, tilesMaterial)
}

function addCamp(scene: T.Scene, side: Side, wood: T.Material, tilesMaterial: T.Material) {
  const boxes = new MeshBatch(new T.BoxGeometry(), wood)
  const logs = new MeshBatch(new T.CylinderGeometry(0.39, 0.52, 1, 7), wood)
  const points = new MeshBatch(new T.ConeGeometry(0.38, 1, 7), wood)
  const roofTiles = new MeshBatch(new T.BoxGeometry(), tilesMaterial)
  const random = seededRandom(side === 'shu' ? 435 : 439)

  function palisade(x1: number, z1: number, x2: number, z2: number, color: number) {
    const posts = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.205)
    for (let i = 0; i <= posts; i++) {
      const x = mix(x1, x2, i / posts), z = mix(z1, z2, i / posts)
      const y = groundHeight(x, z), height = 1.22 + random() * 0.32
      const shade = i % 3 === 0 ? color : i % 3 === 1 ? 0x745b3c : 0x8a6c46
      logs.put(x, y + height / 2, z, 0.24, height, 0.23, shade, i, (random() - 0.5) * 0.06)
      points.put(x, y + height + 0.1, z, 0.24, 0.25, 0.23, shade, i)
    }
    for (const h of [0.56, 1.02]) {
      boxes.beam(vector(x1, groundHeight(x1, z1) + h, z1), vector(x2, groundHeight(x2, z2) + h, z2), 0.12, 0x76583b, 0.22)
    }
  }

  function roof(x: number, y: number, z: number, w: number, d: number, rise: number, color: number) {
    for (const sign of [-1, 1]) {
      const edge = (offset: number) => vector(x + sign * w / 2, y - rise, z + offset)
      for (let row = 0; row <= 9; row++) {
        const t = row / 9
        const xx = x + sign * w * t / 2
        const yy = y - rise * Math.sin(t * 1.25)
        roofTiles.put(xx, yy, z, w * 0.105, 0.09, d + t * 0.12, color, 0, -sign * Math.atan(rise / w))
      }
      for (let i = 0; i < 13; i++) {
        const offset = (i / 12 - 0.5) * d
        roofTiles.beam(vector(x, y + 0.035, z + offset), edge(offset), 0.035, 0x837158, 0.046)
      }
      boxes.beam(edge(-d * 0.52), edge(d * 0.52), 0.11, 0x62503a, 0.12)
    }
    boxes.put(x, y + 0.07, z, 0.15, 0.15, d * 1.12, 0x846b4c)
  }

  function tower(x: number, z: number, color: number) {
    const y = groundHeight(x, z), half = 0.52
    for (const dx of [-half, half]) {
      for (const dz of [-half, half]) {
        boxes.beam(vector(x + dx * 1.24, y, z + dz * 1.24), vector(x + dx, y + 3.2, z + dz), 0.15, 0x765739)
        boxes.beam(vector(x + dx, y + 0.26, z + dz), vector(x - dx, y + 1.91, z + dz), 0.088, 0x685038)
      }
      boxes.beam(vector(x + dx, y + 0.2, z - half), vector(x + dx, y + 1.92, z + half), 0.092, 0x765b3a)
    }
    boxes.put(x, y + 1.93, z, 1.42, 0.2, 1.37, 0x92734a)
    for (const xx of [-0.65, 0.65]) boxes.put(x + xx, y + 2.2, z, 0.08, 0.46, 1.28, 0x91714a)
    for (const zz of [-0.64, 0.64]) boxes.put(x, y + 2.2, z + zz, 1.32, 0.46, 0.07, 0x8a6a47)
    roof(x, y + 3.77, z, 1.94, 1.92, 0.65, color)
  }

  const sign = side === 'shu' ? -1 : 1
  const gate = campGate(side).x
  const back = gate + sign * 6.6
  const end = 4.03
  const stain = side === 'shu' ? 0x886d4c : 0x6d533f
  const tiles = side === 'shu' ? 0x5a5444 : 0x564235
  palisade(gate, -end, gate, -1.23, stain)
  palisade(gate, 1.23, gate, end, stain)
  palisade(gate, -end, back, -end, stain)
  palisade(gate, end, back, end, stain)
  palisade(back, -end, back, end, stain)
  for (const z of [-1.65, 1.65]) tower(gate + sign * 0.78, z, tiles)
  // The two braziers are just outside the towers so their light leaves
  // the central opening and its occupants visible from the replay camera.
  for (const dir of [-1, 1]) {
    const x = gate - sign * .64, z = dir * 2.62
    const y = groundHeight(x, z)
    logs.put(x, y + .86, z, .18, 1.72, .18, 0x48362b)
    boxes.put(x, y + 1.68, z, .46, .21, .46, 0x493b2d)
    boxes.put(x, y + 1.81, z, .52, .08, .52, 0xb37832)
  }
  const gateY = groundHeight(gate, 0)
  for (const z of [-1.22, 1.22]) {
    boxes.put(gate, gateY + 0.97, z, 0.23, 1.95, 0.23, stain)
    // The leaves stand open against the inside of the palisade.
    for (let i = 0; i < 5; i++) boxes.put(gate + sign * (0.29 + i * 0.17), gateY + 0.62, z * 0.94, 0.16, 1.15, 0.09, 0x805f3d)
  }
  boxes.put(gate, gateY + 2.12, 0, 0.3, 0.21, 2.65, stain)
  roof(gate - sign * 0.03, gateY + 2.49, 0, 0.92, 2.96, 0.32, tiles)
  const x = gate + sign * 4.5
  const y = groundHeight(x, 0)
  boxes.put(x, y + 0.58, -0.7, 2.25, 1.15, 2.1, stain)
  roof(x, y + 2.25, -0.7, 2.98, 2.8, 0.86, tiles)
  boxes.put(x + sign * 0.4, y + 0.35, 2.54, 1.76, 0.7, 1.26, 0x9a8057)
  roof(x + sign * 0.4, y + 1.4, 2.54, 2.24, 1.51, 0.62, 0xa38c68)
  for (const z of [-2.8, 2.6]) {
    for (let i = 0; i < 5; i++) {
      const cx = gate + sign * (1.75 + random() * 2)
      const cz = z + random() * 0.8
      boxes.put(cx, groundHeight(cx, cz) + 0.19, cz, 0.48, 0.37, 0.42, 0x967344, random())
    }
  }
  const camp = new T.Group()
  camp.scale.setScalar(CAMP_SCALE)
  camp.position.set(gate * (1 - CAMP_SCALE), groundHeight(gate, 0) * (1 - CAMP_SCALE), 0)
  boxes.mesh(camp)
  logs.mesh(camp)
  points.mesh(camp)
  roofTiles.mesh(camp)
  scene.add(camp)
}
