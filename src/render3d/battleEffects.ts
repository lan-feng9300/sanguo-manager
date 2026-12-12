import * as T from 'three'
import {
  BATTLE_STEP, LANE_INFO, THREE_LANE_RULES, campGate, isCavalry,
  type BattleEvent, type Lane, type Point, type Spell, type SpellZone, type Squad, type ThreeLaneBattle,
} from '../core/threeLaneBattle'
import { disposeTree, type Stage } from './stage'
import { groundHeight, laneCenter, seededRandom } from './terrain'
import { CampBeacons } from './campBeacons'
import type { FlagCapture } from './campSignals'
import { OfficerEffects } from './officerEffects'

const FIRE = THREE_LANE_RULES.strategy.fire
const FOG = THREE_LANE_RULES.strategy.fog
const clamp01 = (value: number) => T.MathUtils.clamp(value, 0, 1)

function texture(size: number, paint: (c: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d')!, size)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function valueNoise(seed: number) {
  const random = seededRandom(seed)
  const grid = Array.from({ length: 16 * 16 }, random)
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const row = (dy: number) => T.MathUtils.lerp(grid[((iy + dy) & 15) * 16 + (ix & 15)],
      grid[((iy + dy) & 15) * 16 + ((ix + 1) & 15)], u)
    return T.MathUtils.lerp(row(0), row(1), v)
  }
}

function flame(variant: number) {
  return texture(128, (c, size) => {
    const noise = valueNoise(782 + variant * 53)
    const frame = c.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, h = 1 - y / size
        const bend = (noise(u * 3, h * 6) - .5) * (.1 + h * .39)
        const d = Math.abs(u - .5 + bend) * 2
        const turbulence = noise((u + bend) * 8, h * 3) * .8 + noise(u * 23, h * 7) * .2
        const heat = clamp01(1.05 - h - d * .61 + (turbulence - .5) * 1.12)
        const i = (x + y * size) * 4
        frame.data[i] = 255
        frame.data[i + 1] = 34 + 217 * heat
        frame.data[i + 2] = 7 + 160 * heat ** 3
        frame.data[i + 3] = 255 * clamp01((heat - .15) * 3.2) * clamp01(h * 13) *
          clamp01((1 - h) * 9) * clamp01((.5 - Math.abs(u - .5)) * 10)
      }
    }
    c.putImageData(frame, 0, 0)
  })
}

function plume() {
  return texture(128, (c, s) => {
    const random = seededRandom(4187)
    for (let i = 0; i < 23; i++) {
      const a = i * 2.4, r = random() * s * 0.26
      const x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r
      const radius = s * (0.13 + random() * 0.16)
      const gradient = c.createRadialGradient(x, y, 1, x, y, radius)
      gradient.addColorStop(0, '#fff7e284')
      gradient.addColorStop(0.42, '#f3ebe444')
      gradient.addColorStop(1, '#e0d7cd00')
      c.fillStyle = gradient
      c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    const feather = c.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s * 0.495)
    feather.addColorStop(0, '#fff')
    feather.addColorStop(1, '#fff0')
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = feather
    c.fillRect(0, 0, s, s)
  })
}

function mist(seed: number) {
  return texture(192, (c, size) => {
    const noise = valueNoise(seed)
    const pixels = c.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1), v = y / (size - 1)
        const curl = (noise(u * 3.8, 2) - 0.5) * 0.46
        const h = v - 0.5 - curl
        const edge = clamp01(1 - (2 * u - 1) ** 2 - (h * 2.5) ** 2)
        const wisps = noise(u * 5.4, h * 13 + noise(u * 3, v * 2))
        const density = clamp01((wisps - 0.24) * 1.6) * edge ** 1.3
        const i = 4 * (y * size + x)
        pixels.data[i] = 195 + 42 * wisps
        pixels.data[i + 1] = 220 + 30 * wisps
        pixels.data[i + 2] = 227 + 25 * wisps
        pixels.data[i + 3] = Math.round(245 * density)
      }
    }
    c.putImageData(pixels, 0, 0)
  })
}

function signalTexture(flank: boolean) {
  return texture(256, (c, size) => {
    c.translate(size / 2, size / 2)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const path = new Path2D()
    for (const turn of [0, Math.PI]) {
      const from = turn + (flank ? 0.26 : 0.1), to = turn + Math.PI - 0.24
      path.moveTo(90 * Math.cos(from), 90 * Math.sin(from))
      path.arc(0, 0, 90, from, to)
    }
    for (const sign of flank ? [-1, 1] : [1]) {
      for (const x of flank ? [66, 90] : [90]) {
        path.moveTo(sign * x, -23)
        path.lineTo(sign * (x - (flank ? 23 : -18)), 0)
        path.lineTo(sign * x, 23)
      }
    }
    c.strokeStyle = flank ? '#b02c1e' : '#a52329'
    c.lineWidth = flank ? 10.5 : 7
    c.stroke(path)
    c.strokeStyle = flank ? '#ffe09a' : '#fd7664'
    c.lineWidth = 2.5
    if (flank) c.setLineDash([25, 14])
    c.stroke(path)
  })
}

function bladeArc() {
  const arc = new T.Shape()
  arc.moveTo(-0.76, -0.13)
  arc.quadraticCurveTo(0, 0.28, 0.76, -0.12)
  arc.quadraticCurveTo(0.09, 0.11, -0.76, -0.13)
  return new T.ShapeGeometry(arc, 16)
}

function glint(halo = false) {
  return texture(96, (c, s) => {
    const gradient = c.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(0.18, '#fff5cbbf')
    gradient.addColorStop(0.38, '#fbd2866d')
    gradient.addColorStop(1, '#ffb95300')
    c.fillStyle = gradient
    c.fillRect(0, 0, s, s)
    if (halo) return
    c.fillStyle = '#fff6d8e9'
    c.beginPath()
    c.moveTo(14, 46); c.lineTo(43, 43); c.lineTo(50, 7); c.lineTo(53, 43)
    c.lineTo(82, 48); c.lineTo(53, 52); c.lineTo(48, 86); c.lineTo(43, 52); c.closePath()
    c.fill()
  })
}

function scorchedEarth() {
  return texture(512, (c, s) => {
    const random = seededRandom(371)
    for (let i = 0; i < 97; i++) {
      const x = 35 + random() * (s - 70), y = s / 2 + (random() - 0.5) * 260
      const r = 14 + random() * 61
      c.save()
      c.translate(x, y)
      c.scale(1, 0.85)
      const soot = c.createRadialGradient(0, 0, r * 0.14, 0, 0, r)
      soot.addColorStop(0, i % 4 ? '#291912a7' : '#6e311a9c')
      soot.addColorStop(1, '#20191800')
      c.fillStyle = soot
      c.fillRect(-r, -r, 2 * r, 2 * r)
      c.restore()
    }
    for (let i = 0; i < 34; i++) {
      let x = 25 + random() * (s - 50), y = s / 2 + (random() - 0.5) * 245
      c.beginPath()
      c.moveTo(x, y)
      for (let step = 0; step < 5; step++) {
        x += (random() - 0.27) * 14
        y += (random() - 0.49) * 33
        c.lineTo(x, y)
      }
      c.strokeStyle = i % 4 ? '#1a1411be' : '#e86d1eae'
      c.lineWidth = 1 + random() * 2.75
      c.stroke()
    }
  })
}

function radiate(radius: number, color: number, width = 0.034, sweep = Math.PI * 2) {
  const geometry = new T.RingGeometry(radius - width, radius, 72, 1, -sweep / 2, sweep).rotateX(-Math.PI / 2)
  return new T.Mesh(geometry, new T.MeshBasicMaterial({
    color, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }))
}

function groundStrip(points: Point[], width: number, color: number, opacity: number) {
  const route = new T.Group()
  const data: number[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const nx = -(b.z - a.z) / len * width / 2, nz = (b.x - a.x) / len * width / 2
    for (const [p, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]] as const) {
      const x = p.x + s * nx, z = p.z + s * nz
      data.push(x, groundHeight(x, z) + 0.088, z)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  route.add(new T.Mesh(geometry, new T.MeshBasicMaterial({
    color, opacity, transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending,
  })))
  return route
}

function cue(spell: Spell) {
  const model = new T.Group()
  const fire = spell === 'fire'
  const color = fire ? 0xff9d4a : 0xc5e5e5
  const radius = fire ? 1.15 : FOG.radius
  const outer = radiate(radius, color, 0.046)
  outer.material.opacity = 0.76
  const inner = radiate(radius * 0.86, color, 0.025)
  inner.material.opacity = 0.4
  model.add(outer, inner)
  for (let i = 0; i < 12; i++) {
    const azimuth = i * Math.PI / 6
    const tick = new T.Mesh(new T.PlaneGeometry(i % 3 ? 0.055 : 0.11, i % 3 ? 0.16 : 0.27).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
    tick.position.set(Math.sin(azimuth) * radius, 0.011, Math.cos(azimuth) * radius)
    tick.rotation.y = azimuth
    model.add(tick)
  }
  if (fire) {
    const rail = new T.Group()
    rail.rotation.y = -FIRE.angle
    for (const z of [-FIRE.halfWidth, FIRE.halfWidth]) {
      for (let i = 0; i < 13; i++) {
        const dash = new T.Mesh(new T.PlaneGeometry(0.31, 0.047).rotateX(-Math.PI / 2),
          new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.83, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
        dash.position.set((i / 12 - 0.5) * 2 * FIRE.halfLength, 0.013, z)
        rail.add(dash)
      }
    }
    model.add(rail)
  }
  return model
}

type Timed = { age: number; life: number; update: (t: number, dt: number) => void; dispose: () => void }
type ZoneArt = {
  model: T.Group
  warning: T.Group
  update: (tick: number) => void
  dispose: () => void
}
type Trail = { samples: T.Vector3[]; sampleTime: number; idle: number; lines: Ribbon[] }

class Ribbon {
  readonly mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  private readonly pos: T.BufferAttribute
  private readonly color: T.BufferAttribute
  private readonly axis = new T.Vector3()
  private readonly offset = new T.Vector3()
  private readonly tint = new T.Color()

  constructor(private readonly steps: number, color: number, private readonly width: number, opacity: number) {
    const geometry = new T.BufferGeometry()
    const index: number[] = []
    for (let i = 0; i < steps - 1; i++) {
      const a = i * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    this.pos = new T.BufferAttribute(new Float32Array(steps * 6), 3).setUsage(T.DynamicDrawUsage)
    this.color = new T.BufferAttribute(new Float32Array(steps * 6), 3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position', this.pos)
    geometry.setAttribute('color', this.color)
    geometry.setIndex(index)
    this.tint.setHex(color)
    this.mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
      transparent: true, vertexColors: true, opacity, depthWrite: false, side: T.DoubleSide,
      blending: T.AdditiveBlending, toneMapped: false,
    }))
    this.mesh.frustumCulled = false
  }

  draw(points: T.Vector3[], axis: T.Vector3, fade = 1) {
    const count = Math.min(points.length, this.steps)
    this.mesh.visible = count > 1
    if (count <= 1) return
    for (let i = 0; i < count; i++) {
      const p = points[i], t = i / (count - 1)
      this.axis.subVectors(points[Math.min(i + 1, count - 1)], points[Math.max(0, i - 1)])
      this.offset.crossVectors(this.axis, axis).normalize().multiplyScalar(this.width * (0.18 + 0.82 * t))
      const light = Math.pow(t, 1.35) * fade
      for (const [j, sign] of [1, -1].entries()) {
        const v = i * 2 + j
        this.pos.setXYZ(v, p.x + this.offset.x * sign, p.y + this.offset.y * sign, p.z + this.offset.z * sign)
        this.color.setXYZ(v, this.tint.r * light, this.tint.g * light, this.tint.b * light)
      }
    }
    this.mesh.geometry.setDrawRange(0, (count - 1) * 6)
    this.pos.needsUpdate = this.color.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export class BattleEffects {
  private readonly officers: OfficerEffects
  private readonly root = new T.Group()
  private readonly random = seededRandom(381)
  private readonly plumes = plume()
  private readonly marchingDust = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map: this.plumes, color: 0xe1bf8b, transparent: true, depthWrite: false,
  }), THREE_LANE_RULES.frontlineLimit * 2 * 6)
  private readonly dustPuff = new T.Object3D()
  private readonly fogWisps = [mist(1541), mist(7601)]
  private readonly signals = { flank: signalTexture(true), enemy: signalTexture(false) }
  private readonly blade = bladeArc()
  private readonly flashes = glint()
  private readonly halo = glint(true)
  private readonly beacons: CampBeacons
  private readonly firelight = new T.PointLight(0xff711e, 0, 6.8, 1.6)
  private readonly coals = scorchedEarth()
  private readonly flames = [0, 1, 2].map(flame)
  private readonly spellCues = { fire: cue('fire'), fog: cue('fog') }
  private readonly laneCues = new Map<Lane, T.Group>()
  private readonly marker = radiate(1.23, 0xffcd82, 0.07)
  private readonly gateMark = radiate(1.63, 0xffbd61, 0.085)
  private readonly zoneArt = new Map<number, ZoneArt>()
  private readonly trails = new Map<string, Trail>()
  private timed: Timed[] = []
  private conquest?: FlagCapture

  constructor(private stage: Stage) {
    this.officers = new OfficerEffects(this.root, stage, (effect) => this.addTimed(effect), this.flashes)
    stage.scene.add(this.root)
    this.marchingDust.frustumCulled = false
    this.marchingDust.count = 0
    this.marchingDust.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.root.add(this.marchingDust, this.firelight)
    this.beacons = new CampBeacons(this.root, this.flames, this.halo, this.plumes)
    for (const [lane, info] of Object.entries(LANE_INFO)) {
      const points = Array.from({ length: 39 }, (_, i) => {
        const x = (i / 38 * 2 - 1) * THREE_LANE_RULES.field.gateX
        return { x, z: laneCenter(lane as Lane, x) }
      })
      const guide = new T.Group()
      guide.add(groundStrip(points, 2.82, 0x80e5d0, 0.12))
      for (const sign of [-1, 1]) {
        guide.add(groundStrip(points.map(({ x, z }) => ({ x, z: z + sign * 1.39 })), 0.048, 0xbafcf1, 0.86))
      }
      for (const x of [-11, -6, -1, 4, 9, 14]) {
        const z = info.z
        guide.add(groundStrip([{ x: x - 0.41, z: z - 0.41 }, { x, z }, { x: x - 0.41, z: z + 0.41 }], 0.059, 0xc4fff4, 0.8))
      }
      this.laneCues.set(lane as Lane, guide)
      this.root.add(guide)
    }
    this.gateMark.visible = false
    this.root.add(this.marker, this.gateMark, this.spellCues.fire, this.spellCues.fog)
    this.clearAim()
  }

  aim(lane?: Lane, spell?: Spell, at?: Point, target?: Point) {
    for (const [id, guide] of this.laneCues) guide.visible = id === lane
    for (const id of ['fire', 'fog'] as const) {
      const mark = this.spellCues[id]
      mark.visible = !!at && spell === id
      if (mark.visible && at) mark.position.set(at.x, groundHeight(at.x, at.z) + 0.105, at.z)
    }
    this.marker.visible = !!target
    if (target) this.marker.position.set(target.x, groundHeight(target.x, target.z) + 0.09, target.z)
  }

  clearAim() { this.aim() }

  event(event: BattleEvent, speed: number, game: ThreeLaneBattle) {
    switch (event.kind) {
      case 'objective':
        if (event.phase === 'flag') {
          this.conquest = event
          const gate = campGate(event.side === 'shu' ? 'wei' : 'shu')
          this.wave('rally', gate, 0)
          this.impact(gate, { x: Math.sign(gate.x), z: 0 }, true)
          this.stage.shake()
        }
        break
      case 'signature':
        this.officers.signature(event, game)
        break
      case 'volley':
        this.arrows(event, speed)
        break
      case 'clash':
        this.spark(event.at, event.ranged, event.heading)
        break
      case 'charge': {
        const legend = game.unit(event.unitId)?.stars === 7
        this.spark(event.at, false, event.heading, legend)
        this.impact(event.at, event.heading)
        if (legend) this.wave(event.kind, event.at, Math.atan2(event.heading.z, event.heading.x))
        break
      }
      case 'flank': {
        this.spark(event.at, false, event.heading, true)
        this.impact(event.at, event.heading)
        const rider = game.unit(event.unitId)
        if (!game.managed || event.from === event.to || !rider || !isCavalry(rider.arm)) {
          this.groundSignal(event.kind, event.at, Math.atan2(event.heading.z, event.heading.x))
        }
        break
      }
      case 'enemy-warning':
      case 'enemy-strike':
        this.groundSignal(event.kind, event.at, Math.atan2(LANE_INFO[event.lane].z - event.at.z, -6))
        break
      case 'seal':
        this.wave('seal', event.at, 0)
        break
      case 'capture':
        this.officers.capture(event.at)
        break
      case 'turn':
        if (!game.managed) this.wave('rally', event.at, 0)
        break
      case 'rally':
        this.wave(event.kind, event.at, event.side === 'shu' ? 0 : Math.PI)
        break
    }
  }

  private addTimed(effect: Omit<Timed, 'age'>) {
    this.timed.push({ age: 0, ...effect })
  }

  private arrows(event: Extract<BattleEvent, { kind: 'volley' }>, speed: number) {
    const count = event.arrowCount
    const aim = new T.Vector3()
    this.stage.camera.getWorldDirection(aim)
    const sign = event.side === 'shu' ? 1 : -1
    for (let i = 0; i < count; i++) {
      const projectile = new Ribbon(13, event.gold ? 0xffce63 : 0xffeac1, event.gold ? .126 : .043, event.gold ? 1 : .8)
      this.root.add(projectile.mesh)
      const offset = (count > 1 ? i / (count - 1) - 0.5 : 0) * (event.gold ? 3.8 : 2.5)
      const start = new T.Vector3(event.from.x + sign * 0.43, 0.73 + groundHeight(event.from.x, event.from.z), event.from.z + offset)
      const end = new T.Vector3(event.to.x + (this.random() - 0.5) * 0.63, 0.26 + groundHeight(event.to.x, event.to.z), event.to.z + offset * 0.65)
      const arch = start.distanceTo(end) * (event.gold ? 0.31 : 0.18) + 0.23 + this.random() * (event.gold ? 0.68 : 0.28)
      const flight = event.flight / speed
      const delay = i / Math.max(1, count - 1) * .12
      if (event.gold && i === 0) this.officers.arrowImpact(event.to, flight)
      const head = event.gold ? this.sprite(this.flashes, 0xffe795, true) : undefined
      const samples = Array.from({ length: 13 }, () => new T.Vector3())
      this.addTimed({
        life: delay + flight + 0.15,
        update: (age) => {
          const t = clamp01((age - delay) / flight)
          projectile.mesh.visible = age >= delay
          if (age < delay) return
          for (const [j, node] of samples.entries()) {
            const at = Math.max(0, t - (1 - j / 12) * 0.5)
            node.copy(start).lerp(end, at)
            node.y += 4 * arch * at * (1 - at)
          }
          projectile.draw(samples, aim, 1 - clamp01((age - delay - flight) / 0.15))
          if (head) {
            head.position.copy(samples[samples.length - 1])
            head.scale.set(0.27, 0.14, 1)
            head.material.opacity = t < 1 ? 0.9 : 0
          }
        },
        dispose: () => { projectile.dispose(); if (head) { head.removeFromParent(); head.material.dispose() } },
      })
    }
  }

  private sprite(map: T.Texture, color: number, glowing = false) {
    const material = new T.SpriteMaterial({
      map, color, opacity: 0, transparent: true, depthWrite: false,
      blending: glowing ? T.AdditiveBlending : T.NormalBlending,
      toneMapped: !glowing,
    })
    const sprite = new T.Sprite(material)
    this.root.add(sprite)
    return sprite
  }

  // A low fan of soil at the collision point, followed by settling dust.
  private impact(at: Point, heading: Point, gate = false) {
    const count = gate ? 18 : 10
    const cloud = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
      map: this.plumes, color: gate ? 0xf0b265 : 0xcda270, transparent: true, depthWrite: false,
    }), count)
    const jets = Array.from({ length: count }, (_, i) => {
      const theta = Math.atan2(heading.z, heading.x) + (i / count - .5) * (gate ? 6.28 : 4.5)
      const speed = 1.8 + this.random() * (gate ? 4.4 : 2.2)
      return { x: Math.cos(theta) * speed, z: Math.sin(theta) * speed, lift: .5 + this.random() * .86 }
    })
    cloud.frustumCulled = false
    this.root.add(cloud)
    const life = gate ? 1.38 : .76
    this.addTimed({
      life,
      update: age => {
        const u = age / life, distance = 1 - (1 - u) ** 3
        cloud.material.opacity = (1 - u) ** 1.6 * .7
        this.dustPuff.quaternion.copy(this.stage.camera.quaternion)
        for (const [i, jet] of jets.entries()) {
          const x = at.x + jet.x * distance, z = at.z + jet.z * distance
          const size = (.54 + u * 2.4) * jet.lift
          this.dustPuff.position.set(x, groundHeight(x, z) + .26 + u * jet.lift, z)
          this.dustPuff.scale.set(size * 1.54, size, 1)
          this.dustPuff.updateMatrix()
          cloud.setMatrixAt(i, this.dustPuff.matrix)
        }
        cloud.instanceMatrix.needsUpdate = true
      },
      dispose: () => { cloud.removeFromParent(); cloud.material.dispose(); cloud.geometry.dispose(); cloud.dispose() },
    })
  }

  private spark(at: Point, ranged: boolean, heading: Point, heavy = false) {
    const offset = ranged ? 0 : (this.random() - 0.5) * 0.88
    const x = at.x - heading.z * offset, z = at.z + heading.x * offset
    const y = groundHeight(x, z) + (ranged ? 0.25 : 0.67)
    const burst = this.sprite(this.flashes, ranged ? 0xffd38a : 0xfff5de, true)
    const size = ranged ? .6 : heavy ? 1.83 : 1.04
    burst.material.rotation = this.random() * Math.PI
    this.addTimed({
      life: 0.22,
      update: (t) => {
        burst.position.set(x, y + t * 0.35, z)
        burst.scale.set(size * (1.2 + 2 * t), size * (0.79 + t), 1)
        burst.material.opacity = (1 - t / 0.22) ** 2 * 0.95
      },
      dispose: () => { burst.material.dispose(); burst.removeFromParent() },
    })
    if (!ranged) this.crossBlades(x, y, z, size, heading)
    for (let i = 0; i < (ranged ? 3 : heavy ? 9 : 6); i++) {
      const ember = this.sprite(this.flashes, i % 3 ? 0xff963b : 0xfffae4, true)
      const angle = this.random() * Math.PI * 2
      const speed = 1.5 + this.random() * 2.8
      const life = 0.25 + this.random() * 0.2
      ember.material.rotation = Math.cos(angle) * 0.94
      this.addTimed({
        life,
        update: (t) => {
          ember.position.set(x + Math.cos(angle) * t * speed, y + t * (2.45 - 5 * t), z + Math.sin(angle) * t * speed)
          ember.scale.set(0.12, (0.26 - 0.16 * t / life) * size, 1)
          ember.material.opacity = 1 - t / life
        },
        dispose: () => { ember.material.dispose(); ember.removeFromParent() },
      })
    }
  }

  private crossBlades(x: number, y: number, z: number, size: number, heading: Point) {
    const sign = heading.x + heading.z * 0.12 >= 0 ? 1 : -1
    const tilt = 0.47 + this.random() * 0.35
    for (let i = 0; i < 2; i++) {
      const swing = i === 0 ? sign : -sign
      const delay = i * 0.085
      const arc = new T.Mesh(this.blade, new T.MeshBasicMaterial({
        color: i ? 0xffbc6b : 0xfff4d9, transparent: true, depthWrite: false, toneMapped: false,
        blending: T.AdditiveBlending, opacity: 0, side: T.DoubleSide,
      }))
      arc.position.set(x + swing * 0.09, y + 0.12, z)
      this.root.add(arc)
      this.addTimed({
        life: delay + 0.23,
        update: (t) => {
          const u = clamp01((t - delay) / 0.23)
          arc.quaternion.copy(this.stage.camera.quaternion)
          arc.rotateZ(swing * (tilt + 0.48 * u))
          arc.scale.set(size * (0.42 + u), size * (1.08 - u * 0.35), 1)
          arc.material.opacity = Math.sin(Math.PI * u) * 0.98
        },
        dispose: () => { arc.removeFromParent(); arc.material.dispose() },
      })
    }
  }

  private groundSignal(kind: 'flank' | 'enemy-warning' | 'enemy-strike', at: Point, angle: number) {
    const flank = kind === 'flank', warning = kind === 'enemy-warning'
    const span = flank ? 5 : 6.4
    const geometry = new T.PlaneGeometry(span, span, 7, 7).rotateX(-Math.PI / 2).rotateY(-angle)
    const mark = new T.Mesh(geometry, new T.MeshBasicMaterial({
      map: flank ? this.signals.flank : this.signals.enemy, toneMapped: false,
      transparent: true, depthWrite: false,
    }))
    mark.renderOrder = 1
    this.root.add(mark)
    const wave = flank ? undefined : radiate(1, 0xef5141, 0.045, Math.PI * 0.72)
    if (wave) {
      wave.geometry.rotateY(-angle)
      wave.material.blending = T.NormalBlending
      wave.renderOrder = 1
      this.root.add(wave)
    }
    const place = (mesh: T.Mesh, scale: number) => {
      mesh.position.set(at.x, 0, at.z)
      mesh.scale.set(scale, 1, scale)
      const pos = mesh.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, groundHeight(at.x + pos.getX(i) * scale, at.z + pos.getZ(i) * scale) + 0.12)
      }
      pos.needsUpdate = true
    }
    const life = flank ? 1.05 : warning ? THREE_LANE_RULES.ambush.warning : 0.64
    this.addTimed({
      life,
      update: (t) => {
        const u = t / life
        const scale = flank ? 0.7 + 0.55 * (1 - u) ** 2
          : warning ? 0.93 - 0.1 * Math.cos(u * Math.PI * 4) : 0.82 + 0.56 * u
        place(mark, scale)
        mark.material.opacity = Math.min(1, t * 25, (life - t) * 4)
        if (wave) {
          const phase = warning ? (u * 2) % 1 : u
          place(wave, 2.1 + phase * (warning ? 2.35 : 3.3))
          wave.material.opacity = Math.sin(Math.PI * phase) * 0.84
        }
      },
      dispose: () => {
        mark.removeFromParent(); mark.material.dispose(); geometry.dispose()
        if (wave) { wave.removeFromParent(); wave.material.dispose(); wave.geometry.dispose() }
      },
    })
  }

  private wave(kind: 'rally' | 'charge' | 'seal', at: Point, angle: number) {
    const teal = kind === 'rally' || kind === 'charge'
    const cone = kind === 'charge'
    const ring = radiate(1, teal ? 0xaaf9ee : 0xfad087, 0.071, cone ? Math.PI * 0.66 : Math.PI * 2)
    ring.position.set(at.x, groundHeight(at.x, at.z) + 0.11, at.z)
    ring.rotation.y = -angle
    this.root.add(ring)
    const life = kind === 'seal' ? 1.18 : 0.69
    this.addTimed({
      life,
      update: (t) => {
        ring.scale.set(0.47 + t * 5, 1, 0.56 + t * 4.1)
        ring.material.opacity = (1 - t / life) ** 1.45 * 0.87
      },
      dispose: () => { ring.removeFromParent(); ring.geometry.dispose(); ring.material.dispose() },
    })
  }

  private dust(at: T.Vector3, friendly: boolean) {
    const sprite = this.sprite(this.plumes, friendly ? 0xc5b492 : 0xa39072)
    const life = 0.61 + this.random() * 0.43
    const oz = (this.random() - 0.5) * 1.3
    const start = at.clone()
    this.addTimed({
      life,
      update: (t) => {
        sprite.position.set(start.x - (friendly ? 1 : -1) * t * 0.42, start.y + 0.17 + t * 0.42, start.z + oz * t)
        sprite.scale.set(0.47 + t * 1.54, 0.32 + t * 0.84, 1)
        sprite.material.opacity = Math.sin(t / life * Math.PI) * 0.39
      },
      dispose: () => { sprite.material.dispose(); sprite.removeFromParent() },
    })
  }

  private updateTrails(game: ThreeLaneBattle, dt: number) {
    const up = new T.Vector3(0, 1, 0)
    const trailing = (s: Squad | undefined) => s?.moving && (s.state === 'marching' || s.state === 'raiding' || s.state === 'flanking' || s.flank || game.pursuit?.side === s.side && !game.winner)
    for (const s of game.squads) {
      if (!trailing(s)) continue
      let trail = this.trails.get(s.id)
      if (!trail) {
        const lines = s.side === 'shu'
          ? [new Ribbon(28, 0x71ddd6, 0.37, 0.43), new Ribbon(28, 0xb9f9ee, 0.14, 0.83), new Ribbon(28, 0xe7fff6, 0.038, 0.93)]
          : []
        trail = { samples: [], sampleTime: 0, idle: 0, lines }
        lines.forEach((line) => this.root.add(line.mesh))
        this.trails.set(s.id, trail)
      }
      trail.idle = 0
      trail.sampleTime -= dt
      if (trail.sampleTime > 0) continue
      trail.sampleTime += 0.047
      const at = new T.Vector3(s.x, groundHeight(s.x, s.z) + 0.19, s.z)
      trail.samples.push(at)
      if (trail.samples.length > 28) trail.samples.shift()
      if (trail.samples.length % 2 === 1 || this.random() < 0.44) this.dust(at, s.side === 'shu')
    }
    for (const [id, trail] of this.trails) {
      if (!trailing(game.unit(id))) trail.idle += dt
      if (trail.idle >= 0.53) {
        trail.lines.forEach((line) => line.dispose())
        this.trails.delete(id)
        continue
      }
      for (const line of trail.lines) line.draw(trail.samples, up, 1 - trail.idle / 0.53)
    }
  }

  private updateMarchingDust(game: ThreeLaneBattle, seconds: number) {
    const dust = this.marchingDust
    dust.count = 0
    if (seconds <= 0 || game.winner) return
    dust.material.opacity = Math.min(1, seconds * 2.5) * .36
    this.dustPuff.quaternion.copy(this.stage.camera.quaternion)
    for (const [i, s] of game.squads.entries()) {
      if (!s.troops || (!s.moving && !s.fighting) || s.state === 'reserve' || s.state === 'resting' || s.state === 'captured' || s.state === 'defeated') continue
      const mounted = isCavalry(s.arm), count = s.moving ? 6 : 3
      for (let file = 0; file < count && dust.count < dust.instanceMatrix.count; file++) {
        const phase = (seconds * (mounted ? 1.04 : .71) + file / count + i * .27) % 1
        const back = s.moving ? 1.05 + phase * (mounted ? 3.15 : 2.22) : -.65
        const across = (file % 3 - 1) * .97 + .3 * Math.sin(i + file * 6.8)
        const x = s.x - s.heading.x * back - s.heading.z * across + phase * .3
        const z = s.z - s.heading.z * back + s.heading.x * across
        const size = Math.sin(phase * Math.PI) * (1.53 + phase) * (!s.moving ? .58 : mounted ? 1.26 : 1)
        this.dustPuff.position.set(x, groundHeight(x, z) + phase * .68 + .13, z)
        this.dustPuff.scale.set(size * 1.59, size * .79, 1)
        this.dustPuff.updateMatrix()
        dust.setMatrixAt(dust.count++, this.dustPuff.matrix)
      }
    }
    dust.instanceMatrix.needsUpdate = true
  }

  private buildZone(zone: SpellZone): ZoneArt {
    const model = new T.Group()
    const warning = cue(zone.spell)
    const scorable = new T.Group()
    const y = groundHeight(zone.point.x, zone.point.z)
    model.add(warning, scorable)
    this.root.add(model)
    model.position.set(zone.point.x, y, zone.point.z)
    warning.position.y = 0.12
    const local = seededRandom(zone.id * 2541)
    const fire = zone.spell === 'fire'
    const boundary = fire ? undefined : radiate(FOG.radius, 0xb4cfcb, 0.048)
    let glow: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> | undefined
    if (boundary) {
      const positions = boundary.geometry.attributes.position
      for (let i = 0; i < positions.count; i++) {
        positions.setY(i, groundHeight(zone.point.x + positions.getX(i), zone.point.z + positions.getZ(i)) - y + 0.103)
      }
      scorable.add(boundary)
    }
    const smoke: { p: T.Sprite; x: number; z: number; k: number; size: number }[] = []
    const fireParts: { p: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; phase: number; height: number }[] = []
    const embers: { p: T.Sprite; x: number; z: number; k: number }[] = []
    if (fire) {
      const stain = new T.Mesh(new T.PlaneGeometry(FIRE.halfLength * 2.24, FIRE.halfWidth * 4.35).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ map: this.coals, color: 0xc28f68, transparent: true, opacity: 0.81, depthWrite: false }))
      stain.position.y = 0.095
      stain.rotation.y = -FIRE.angle
      glow = new T.Mesh(new T.PlaneGeometry(FIRE.halfLength * 2.95, 5.5).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ map: this.halo, color: 0xff6c14, transparent: true, depthWrite: false, blending: T.AdditiveBlending }))
      glow.rotation.y = -FIRE.angle
      glow.position.y = .135
      scorable.add(stain, glow)
      for (let i = 0; i < 31; i++) {
        const along = (i / 30 - 0.5) * FIRE.halfLength * 2
        const across = (local() - 0.5) * 0.84
        const x = along * Math.cos(FIRE.angle) - across * Math.sin(FIRE.angle)
        const z = along * Math.sin(FIRE.angle) + across * Math.cos(FIRE.angle)
        const height = 1.16 + local() * 1.92
        const tile = new T.Mesh(new T.PlaneGeometry(.91 + local() * .68, 1).translate(0, 0.49, 0),
          new T.MeshBasicMaterial({ color: new T.Color().setRGB(2.25, 1.26, .78), map: this.flames[i % 3], transparent: true, depthWrite: false, side: T.DoubleSide }))
        tile.position.set(x, groundHeight(zone.point.x + x, zone.point.z + z) - y + 0.04, z)
        tile.rotation.y = (local() - 0.5) * 1.9
        scorable.add(tile)
        fireParts.push({ p: tile, phase: local() * 8, height })
        if (i % 2 === 0) {
          const p = this.sprite(this.flashes, 0xffa14b, true)
          scorable.add(p)
          embers.push({ p, x, z, k: local() })
        }
      }
    }
    for (let i = 0; i < (fire ? 25 : 17); i++) {
      const a = i * 2.4, r = FOG.radius * (0.13 + 0.63 * local())
      const along = (local() - 0.5) * FIRE.halfLength * 1.87
      const x = fire ? along * Math.cos(FIRE.angle) : Math.cos(a) * r
      const z = fire ? along * Math.sin(FIRE.angle) : Math.sin(a) * r
      const p = fire ? this.sprite(this.plumes, i % 4 ? 0x3a312b : 0x62514a)
        : this.sprite(this.fogWisps[i % 2], i % 3 ? 0xafc8c7 : 0x8aa8ad)
      p.material.rotation = fire ? local() * Math.PI : (local() - 0.5) * 0.32
      p.material.toneMapped = fire
      scorable.add(p)
      smoke.push({ p, x, z, k: local(), size: local() })
    }
    return {
      model, warning,
      update: (tick) => {
        const t = (tick - zone.activeTick) * BATTLE_STEP
        warning.visible = t < 0
        const progress = clamp01((tick - zone.tick) / (zone.activeTick - zone.tick))
        warning.scale.setScalar(0.93 + progress * 0.07)
        warning.position.y = 0.114 + Math.sin(tick * 0.3) * 0.015
        scorable.visible = t >= 0
        if (!scorable.visible) return
        const fade = Math.min(clamp01(t * 6 + 0.19), clamp01((zone.endTick - tick) * BATTLE_STEP * 2.7))
        if (boundary) boundary.material.opacity = fade * .53
        if (glow) {
          glow.material.opacity = fade * (.86 + .13 * Math.sin(t * 16))
          // Reuse one local light so spell casts don't recompile all lit shaders.
          this.firelight.position.set(zone.point.x, y + 1.62, zone.point.z)
          this.firelight.intensity = fade * (14 + 2.1 * Math.sin(t * 14))
        }
        for (const { p, phase, height } of fireParts) {
          p.scale.y = fade * height * (0.84 + 0.17 * Math.sin(t * 13 + phase) + 0.06 * Math.cos(t * 21 + phase))
          p.rotation.z = -.14 + .19 * Math.sin(t * 7.6 + phase)
          p.material.opacity = fade * (0.74 + Math.sin(t * 9 + phase) * 0.2)
        }
        for (const { p, x, z, k, size } of smoke) {
          const f = (t * (fire ? 0.42 : 0.14 + size * 0.06) + k) % 1
          const opacity = Math.sin(f * Math.PI) * fade
          if (fire) {
            const cloud = 0.89 + size * 0.96 + f * 1.25
            p.position.set(x + f * f * 2.45, 1.04 + f * 3.36, z + Math.sin(t * 1.2 + k * 12) * 0.32)
            p.scale.set(cloud * 1.52, cloud * 0.87, 1)
            p.material.opacity = opacity * .48
          } else {
            const dx = x + (f - 0.5) * (2.3 + size), dz = z + Math.sin(t * 0.62 + k * 12) * 0.34
            const floor = groundHeight(zone.point.x + dx, zone.point.z + dz) - y
            p.position.set(dx, floor + 0.22 + size * 0.58 + f * 0.2, dz)
            p.scale.set(3.55 + size * 1.48 + f * 0.52, 0.96 + size * 0.82, 1)
            p.material.opacity = opacity * (.47 + size * .22)
          }
        }
        for (const { p, x, z, k } of embers) {
          const progress = (t * 0.69 + k) % 1
          p.position.set(x + progress * 0.56, progress * 2.6 + 0.36, z + Math.cos(t * 5 + k * 12) * 0.16)
          p.material.opacity = (1 - progress) * fade
          p.scale.set(.14, .23, 1)
        }
      },
      dispose: () => {
        model.removeFromParent()
        disposeTree(warning)
        for (const mesh of scorable.children) {
          if (mesh instanceof T.Mesh) mesh.geometry.dispose()
          if (mesh instanceof T.Mesh || mesh instanceof T.Sprite) mesh.material.dispose()
        }
      },
    }
  }

  update(game: ThreeLaneBattle, dt: number, nextTick: number, pressure?: readonly number[]) {
    this.officers.update(game)
    const seconds = game.elapsed + nextTick * BATTLE_STEP
    if (this.conquest) this.stage.updateCampFlags(seconds, this.conquest)
    this.beacons.update(this.stage.camera, seconds, dt, pressure, this.conquest)
    this.firelight.intensity = 0
    this.updateMarchingDust(game, seconds)
    this.updateTrails(game, dt)
    this.gateMark.visible = !!game.pursuit && !game.winner
    if (this.gateMark.visible && game.pursuit) {
      const gate = campGate(game.pursuit.side === 'shu' ? 'wei' : 'shu')
      this.gateMark.position.set(gate.x, groundHeight(gate.x, gate.z) + 0.12, gate.z)
      this.gateMark.material.opacity = (game.pursuit.sealed ? 0.54 : 0.28) + Math.sin(game.elapsed * 4.4) * 0.12
    }
    const tick = game.tick + nextTick
    for (const zone of game.zones) {
      if (game.winner) break
      let art = this.zoneArt.get(zone.id)
      if (!art) {
        art = this.buildZone(zone)
        this.zoneArt.set(zone.id, art)
      }
      art.update(tick)
    }
    for (const [id, art] of this.zoneArt) {
      if (game.winner || !game.zones.some((zone) => zone.id === id)) {
        art.dispose()
        this.zoneArt.delete(id)
      }
    }
    this.timed = this.timed.filter((effect) => {
      effect.age += dt
      if (effect.age < effect.life) {
        effect.update(effect.age, dt)
        return true
      }
      effect.dispose()
      return false
    })
  }

  reset() {
    this.officers.reset()
    this.conquest = undefined
    this.beacons.reset()
    this.stage.updateCampFlags(0)
    this.timed.forEach((effect) => effect.dispose())
    this.timed = []
    this.trails.forEach(({ lines }) => lines.forEach((line) => line.dispose()))
    this.trails.clear()
    this.zoneArt.forEach((art) => art.dispose())
    this.zoneArt.clear()
    this.gateMark.visible = false
    this.clearAim()
  }

  dispose() {
    this.reset()
    this.officers.dispose()
    disposeTree(this.root)
    this.root.removeFromParent()
    this.plumes.dispose()
    this.fogWisps.forEach((map) => map.dispose())
    Object.values(this.signals).forEach((map) => map.dispose())
    this.blade.dispose()
    this.flashes.dispose()
    this.halo.dispose()
    this.coals.dispose()
    this.flames.forEach((t) => t.dispose())
  }
}
