import * as T from 'three'
import { THREE_LANE_RULES, holdsLine, isCavalry, officerTier, type Arm, type BattleEvent, type Point, type Side, type Squad, type Stance, type ThreeLaneBattle } from '../core/threeLaneBattle'
import { Stage, type Banner } from './stage'
import { groundHeight } from './terrain'
import type { ArmyAssets } from './unitAssets'
import { MAX_FRONT_SIZE, SOLDIER_SCALE, formationRanks, visibleRankSize } from './formationRanks'
import type { FieldMark } from './fieldTactics'
import { Figures, horse, soldier, type Regalia } from './drillFigures'
import { bannerName } from './campSignals'

const regalia: Record<string, Regalia> = {
  赵云: { coat: 0xf1eee1, cloth: 0x136779, armour: 0xd0e4f8 },
  关羽: { coat: 0xa4411d, cloth: 0x136449, armour: 0xdba84a },
  张飞: { coat: 0x392b2b, cloth: 0x912717, armour: 0x4a5266 },
  马超: { coat: 0xb99168, cloth: 0xe59a28, armour: 0xf1d285 },
  黄忠: { coat: 0x633223, cloth: 0x945a16, armour: 0xffca6d },
  张辽: { coat: 0x382825, cloth: 0x922922, armour: 0xd5ad66 },
}

function commander(rigs: Figures, s: Squad, phase: number) {
  const colors = regalia[s.name] ?? { coat: 0x6b3922, cloth: s.side === 'shu' ? 0x007c63 : 0xb32a23, armour: 0xbabcc9 }
  const root = rigs.joint(rigs.root)
  const ride = soldier(rigs, root, 'mobility', true, s.name, false, colors)
  const trot = horse(rigs, root, true, 0, colors)
  let gait = phase, stride = 0
  return (f: Formation, dt: number, time: number) => {
    if (!f.shown || s.troops <= 0) {
      root.scale.setScalar(0)
      return
    }
    stride = T.MathUtils.damp(stride, s.moving ? 1 : s.fighting ? .31 : 0, 12, dt)
    gait += dt * (1.5 + 8 * stride)
    const thrust = f.strike - f.recoil * .54
    const advance = .44 + .36 * thrust
    const x = f.center.x + Math.cos(f.facing) * advance, z = f.center.z + Math.sin(f.facing) * advance + .38
    root.position.set(x, groundHeight(x, z), z)
    root.scale.setScalar(.81)
    root.rotation.y = Math.PI / 2 - f.facing
    trot(gait, stride)
    ride(gait, time * 1.7, stride, thrust)
    return root.position
  }
}

const ORDER_COLORS = { push: 0xd5b67c, attack: 0xee4e2f }

function orderMark(paths: number[][][]) {
  return new T.ShapeGeometry(paths.map((path) => new T.Shape(path.map(([x, z]) => new T.Vector2(x, z))))).rotateX(Math.PI / 2)
}

function shieldGlint() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  c.beginPath()
  c.moveTo(32, 7)
  c.quadraticCurveTo(44, 12, 52, 13)
  c.quadraticCurveTo(54, 43, 32, 57)
  c.quadraticCurveTo(11, 45, 12, 13)
  c.closePath()
  const face = c.createLinearGradient(13, 10, 47, 52)
  face.addColorStop(0, '#fff1adcd')
  face.addColorStop(0.45, '#c6a2594d')
  face.addColorStop(1, '#594a2a55')
  c.fillStyle = face
  c.fill()
  c.strokeStyle = '#ffe9a3'
  c.lineWidth = 3
  c.shadowColor = '#ffcf67'
  c.shadowBlur = 5
  c.stroke()
  c.beginPath()
  c.moveTo(32, 12)
  c.lineTo(32, 50)
  c.lineWidth = 1.6
  c.stroke()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

class SoldierBatch {
  readonly mesh: T.InstancedMesh<T.PlaneGeometry, T.MeshStandardMaterial>
  used = 0

  constructor(readonly art: ReturnType<ArmyAssets['sprite']>, side: Side, capacity: number) {
    const geometry = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0)
    const invert = art.sheet === 'cavalry' ? side === 'shu' : side === 'wei'
    if (invert) {
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    }
    this.mesh = new T.InstancedMesh(geometry, new T.MeshStandardMaterial({
      map: art.map, alphaTest: 0.42, side: T.DoubleSide, roughness: 0.94,
      emissiveMap: art.map, emissive: 0x7a7573,
    }), capacity)
    // Highlight only edges facing the setting sun. Sampling the cutout alpha
    // preserves gaps between limbs as the atlas is minified at tactical zoom.
    this.mesh.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec2 sunStep = dFdx(vMapUv) * .86 + dFdy(vMapUv) * .7;
        float edge = 1. - texture2D(map, vMapUv + sunStep).a;
        totalEmissiveRadiance += vec3(.24, .14, .05) * edge * edge;
      `)
    }
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.count = 0
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

type Formation = {
  banner: Banner
  ride?: ReturnType<typeof commander>
  slots: ReturnType<typeof formationRanks>
  campSpread: number
  center: T.Vector3
  shown: boolean
  facing: number
  strike: number
  recoil: number
  disorder: number
  markState?: FieldMark
  hitDirection: Point
  order?: Stance
  orderPulse: number
  showOrder: boolean
  firstInstance: number
  count: number
  batch?: SoldierBatch
  mark?: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
}

export class ArmyRenderer {
  private readonly rigs = new Figures()
  private readonly leaders = new T.Group()
  private readonly hoofShadows: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private readonly batches = new Map<string, SoldierBatch>()
  private readonly formations = new Map<string, Formation>()
  private readonly figure = new T.Object3D()
  private readonly color = new T.Color()
  private readonly orderMarks = {
    push: orderMark([-0.26, 0.16].map((x) => [[x - 0.19, -0.74], [x + 0.12, 0], [x - 0.19, 0.74], [x, 0.74], [x + 0.31, 0], [x, -0.74]])),
    attack: orderMark([
      [[-0.58, -0.2], [-0.02, -0.2], [-0.12, -0.57], [0.76, 0], [-0.12, 0.57], [-0.02, 0.2], [-0.58, 0.2], [-0.44, 0]],
      [[-0.87, -0.2], [-0.69, -0.2], [-0.55, 0], [-0.69, 0.2], [-0.87, 0.2], [-0.73, 0]],
    ]),
  }
  private readonly shadow: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private readonly guardShields: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private readonly capacity: number

  constructor(private stage: Pick<Stage, 'scene' | 'camera' | 'banner'>, game: ThreeLaneBattle, private assets: Pick<ArmyAssets, 'sprite'>) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const c = canvas.getContext('2d')!
    const opacity = c.createRadialGradient(32, 32, 2, 32, 32, 32)
    opacity.addColorStop(0, '#1f1b14aa')
    opacity.addColorStop(0.46, '#1b191572')
    opacity.addColorStop(1, '#1b191500')
    c.fillStyle = opacity
    c.fillRect(0, 0, 64, 64)
    const ranks = game.squads.map(s => formationRanks(s.arm, s.maxTroops))
    this.capacity = ranks.reduce((sum, slots) => sum + slots.length, 0)
    this.shadow = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false, opacity: 0.78 }), this.capacity)
    this.shadow.count = 0
    this.shadow.frustumCulled = false
    this.shadow.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.guardShields = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
      map: shieldGlint(), transparent: true, depthWrite: false, toneMapped: false,
    }), game.squads.length * MAX_FRONT_SIZE)
    this.guardShields.count = 0
    this.guardShields.frustumCulled = false
    this.guardShields.instanceMatrix.setUsage(T.DynamicDrawUsage)
    stage.scene.add(this.shadow, this.guardShields)
    for (const [i, s] of game.squads.entries()) {
      const tier = officerTier(s)
      const core = tier === 'legend'
      const surname = bannerName(s.name)
      const height = core ? 3.08 : tier === 'bronze' ? 2.05 : 1.47
      const banner = stage.banner(s.side, height, height * 0.4, height * 0.5, i * 1.66, core ? surname : undefined)
      banner.root.visible = false
      const formation: Formation = {
        ride: core ? commander(this.rigs, s, i * 1.3) : undefined,
        banner, slots: ranks[i], center: new T.Vector3(), shown: false, facing: s.side === 'shu' ? 0 : Math.PI,
        // Leave space between the three adjacent berths at 0.61 camp scale.
        campSpread: Math.min(1, 1.6 / Math.max(...ranks[i].map(slot => slot.z))),
        strike: 0, recoil: 0, disorder: 0, hitDirection: s.heading, orderPulse: 0, showOrder: false, firstInstance: 0, count: 0,
      }
      if (s.side === 'shu') {
        formation.mark = new T.Mesh(this.orderMarks.push, new T.MeshBasicMaterial({
          transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, color: ORDER_COLORS.push,
        }))
        formation.mark.visible = false
        stage.scene.add(formation.mark)
      }
      this.formations.set(s.id, formation)
      stage.scene.add(banner.root)
    }
    // The terrain shadow map is static. Never bake a moving mount into it.
    this.hoofShadows = new T.InstancedMesh(this.shadow.geometry, this.shadow.material, game.squads.length)
    this.hoofShadows.frustumCulled = false
    this.hoofShadows.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.leaders.add(this.hoofShadows)
    this.rigs.bake(this.leaders, false)
    stage.scene.add(this.leaders)
  }

  center(id: string) {
    const formation = this.formations.get(id)
    return formation?.shown ? formation.center : undefined
  }

  sampleRanks() {
    return {
      counts: Object.fromEntries(Array.from(this.formations, ([id, f]) => [id, f.count])),
      figures: Array.from(this.batches.values()).reduce((sum, batch) => sum + batch.mesh.count, 0),
      shadows: this.shadow.count,
      draws: Array.from(this.batches.values()).filter((batch) => batch.mesh.count > 0).length + 1,
    }
  }

  // Measure real billboard edges after projection, including rank depth and sprite width.
  standoff(game: ThreeLaneBattle) {
    let left = -Infinity, right = Infinity
    const matrix = new T.Matrix4(), corner = new T.Vector3()
    for (const s of game.squads) {
      const f = this.formations.get(s.id)!
      if (!f.shown || !f.batch) continue
      for (let i = f.firstInstance; i < f.firstInstance + f.count; i++) {
        f.batch.mesh.getMatrixAt(i, matrix)
        for (const x of [-0.5, 0.5]) for (const y of [0, 1]) {
          const screen = corner.set(x, y, 0).applyMatrix4(matrix).project(this.stage.camera).x * 0.5 + 0.5
          if (s.side === 'shu') left = Math.max(left, screen)
          else right = Math.min(right, screen)
        }
      }
    }
    return { left, right, fraction: right - left }
  }

  event(event: BattleEvent, game: ThreeLaneBattle) {
    if (event.kind === 'signature' && game.unit(event.unitId)?.stars === 7) {
      const actor = this.formations.get(event.unitId)
      if (actor) actor.strike = 1.3
      if (event.skill !== 'roar' && event.skill !== 'pierce') return
      for (const target of event.targets) {
        const formation = this.formations.get(target.id)
        if (formation) { formation.recoil = 1.45; formation.hitDirection = event.heading }
      }
      return
    }
    if (event.kind !== 'clash' && event.kind !== 'charge' && event.kind !== 'flank') return
    const attacker = this.formations.get(event.unitId)
    const target = this.formations.get(event.targetId)
    if (attacker && (event.kind !== 'clash' || !event.ranged)) attacker.strike = 1
    if (target) {
      target.recoil = event.kind === 'clash' ? 0.82 : 1.35
      target.hitDirection = event.heading
    }
  }

  private batch(arm: Arm, side: Side) {
    const art = this.assets.sprite(arm), key = art.sheet + '-' + side
    let batch = this.batches.get(key)
    if (!batch) {
      batch = new SoldierBatch(art, side, this.capacity)
      this.batches.set(key, batch)
      this.stage.scene.add(batch.mesh)
    }
    return batch
  }

  private draw(s: Squad, x: number, z: number, time: number, scale: number, formation?: Formation) {
    const cavalry = isCavalry(s.arm)
    const span = this.formations.get(s.id)!
    const base = span.slots
    const count = visibleRankSize(s.arm, s.troops, s.maxTroops, base)
    const batch = this.batch(s.arm, s.side)
    span.firstInstance = batch.used
    span.count = count
    span.batch = batch
    const sign = s.side === 'shu' ? 1 : -1
    const forwardX = formation ? Math.cos(formation.facing) : sign
    const forwardZ = formation ? Math.sin(formation.facing) : 0
    const walking = !!formation && s.moving
    const galloping = formation?.markState === 'rider'
    const spreadScale = !formation ? span.campSpread : galloping ? .84 : 1.08
    const disorder = formation?.disorder ?? 0
    const striking = !!formation && s.fighting && s.arm !== 'archer'
    const turned = (s.state === 'flanking' || s.state === 'raiding' || s.flank || s.state === 'routed' || s.fighting) && forwardX * sign < -0.24
    const yaw = (turned ? Math.PI : 0) - 0.17 + sign * 0.12 - forwardZ * 0.25
    for (let i = 0; i < count; i++) {
      const { x: ox, z: oz, rank: row, index: soldier } = base[i]
      const phase = time * (cavalry ? 13 : 10) + soldier * 1.81 + s.maxTroops * 0.016
      const front = row === 0
      const rank = 1 / (1 + row * 0.95)
      const guard = formation?.order === 'guard', attack = formation?.order === 'attack'
      const exchange = striking ? Math.sin(phase * 0.9) : 0
      const thrust = rank * (Math.max(0, exchange) ** 2 * (guard ? 0.25 : 0.53) + Math.min(0, exchange) * 0.14)
      const strike = rank * (formation?.strike ?? 0) * (cavalry ? 0.55 : 0.4)
      const hit = (formation?.recoil ?? 0) * rank
      const drift = walking ? Math.cos(phase) * 0.065 : 0
      const press = attack && formation?.showOrder ? rank * (0.21 + 0.26 * formation.orderPulse) : 0
      const spacing = formation ? .066 * Math.sin(soldier * 7.31) - row * (galloping ? .12 : .057) : 0
      const depth = ox + spacing + drift + strike + thrust + press + disorder * Math.sin(i * 14.67) * .94
      const slip = striking ? rank * Math.sin(phase * 0.68 + ox * 2.2) * 0.19 : 0
      const file = oz * spreadScale * sign
      const part = formation?.ride && ox > -.68 && Math.abs(file - .38) < .58 ? (file < .38 ? -.38 : .38) : 0
      const spread = file + part + slip + disorder * Math.sin(i * 4.7) * .84
      const px = x + scale * (depth * forwardX - spread * forwardZ + (formation?.hitDirection.x ?? 0) * hit * 0.24)
      const pz = z + scale * (depth * forwardZ + spread * forwardX + (formation?.hitDirection.z ?? 0) * hit * 0.24)
      const lift = walking ? Math.max(0, Math.sin(phase)) * (galloping ? 0.27 : cavalry ? 0.14 : 0.081) : 0.012 + Math.max(thrust, 0) * 0.19
      const height = (cavalry ? 1.14 : 1.06) * (0.93 + 0.1 * Math.sin(soldier * 741) ** 2) * scale * (formation ? SOLDIER_SCALE : .78)
      const ground = groundHeight(px, pz)
      this.figure.position.set(px, ground + lift, pz)
      const lean = (walking ? 0.1 + Math.sin(phase) * 0.068 : 0) + (strike + thrust + press * 0.55) * 0.54 + disorder * Math.sin(i * 0.75) * 0.48
      this.figure.rotation.set(0, yaw, (turned ? -1 : 1) * (-forwardX * lean + (formation?.hitDirection.x ?? 0) * hit * 0.23))
      this.figure.scale.set(height * batch.art.ratio, height, 1)
      this.figure.updateMatrix()
      this.color.setHex(s.side === 'shu' ? 0xddffff : 0xffab90).multiplyScalar(.91 + .24 * Math.sin(i * 541) ** 2 + hit * 0.21 - disorder * 0.22)
      batch.mesh.setColorAt(batch.used, this.color)
      batch.mesh.setMatrixAt(batch.used++, this.figure.matrix)
      if (front && guard && formation.showOrder) {
        this.figure.position.x += forwardX * 0.27
        this.figure.position.z += forwardZ * 0.27 + 0.2
        this.figure.position.y += height * 0.55
        this.figure.quaternion.copy(this.stage.camera.quaternion)
        const size = 0.48 + formation.orderPulse * 0.16
        this.figure.scale.set(size * 0.85, size, 1)
        this.figure.updateMatrix()
        this.guardShields.setMatrixAt(this.guardShields.count++, this.figure.matrix)
      }
      this.figure.position.set(px - height * .42, ground + .048, pz + height * .33)
      this.figure.rotation.set(0, .66, 0)
      this.figure.scale.set(height * (cavalry ? 2.1 : 1.74), 1, height * (cavalry ? .82 : .59))
      this.figure.updateMatrix()
      this.shadow.setMatrixAt(this.shadow.count++, this.figure.matrix)
    }
  }

  update(game: ThreeLaneBattle, dt: number, time: number, marks?: ReadonlyMap<string, FieldMark>, revealEnemy = true) {
    for (const batch of this.batches.values()) batch.used = 0
    this.shadow.count = 0
    this.guardShields.count = 0
    this.hoofShadows.count = 0
    for (const s of game.squads) {
      const formation = this.formations.get(s.id)!
      const { banner, center } = formation
      formation.markState = marks?.get(s.id)
      const disorder = s.state === 'routed' || formation.markState === 'collapsed' ? 1 : formation.markState === 'pressured' ? .38 : 0
      formation.disorder = T.MathUtils.damp(formation.disorder, disorder, 13, dt)
      const visible = (s.side === 'shu' || revealEnemy) && (holdsLine(s) || s.state === 'raiding' || s.state === 'marching' || s.state === 'retreating' || s.state === 'routed')
      banner.root.visible = visible
      formation.showOrder = visible && !!formation.mark && s.state === 'frontline' && !s.flank && game.takingOrders
      if (formation.mark) formation.mark.visible = formation.showOrder && game.order(s) !== 'guard'
      if (!visible) {
        formation.shown = false
        formation.count = 0
        formation.ride?.(formation, dt, time)
        continue
      }
      const facing = Math.atan2(s.heading.z, s.heading.x)
      if (!formation.shown) {
        center.set(s.x, 0, s.z)
        formation.facing = facing
      }
      center.x = T.MathUtils.damp(center.x, s.x, 24, dt)
      center.z = T.MathUtils.damp(center.z, s.z, 24, dt)
      center.y = groundHeight(center.x, center.z)
      formation.shown = true
      const turn = T.MathUtils.euclideanModulo(facing - formation.facing + Math.PI, 2 * Math.PI) - Math.PI
      formation.facing += turn * (1 - Math.exp(-dt * 12))
      formation.strike = Math.max(0, formation.strike - dt * 4.6)
      formation.recoil = Math.max(0, formation.recoil - dt * 4.1)
      const mount = formation.ride?.(formation, dt, time)
      if (mount) {
        this.figure.position.set(mount.x - .63, mount.y + .075, mount.z + .48)
        this.figure.rotation.set(0, .66, 0)
        this.figure.scale.set(3.1, 1, 1.46)
        this.figure.updateMatrix()
        this.hoofShadows.setMatrixAt(this.hoofShadows.count++, this.figure.matrix)
      }
      this.updateOrder(s, formation, game.order(s), dt)
      this.draw(s, center.x, center.z, time, 1, formation)
      // Keep the cloth on the far shoulder of mounted leaders, including
      // when they turn across the camera to enter the gate during pursuit.
      const x = center.x - Math.cos(formation.facing) * .73 - (formation.ride ? .54 : 0)
      const z = center.z - (formation.ride ? 1.22 : Math.sin(formation.facing) * .73 + .42)
      banner.root.position.set(x, groundHeight(x, z), z)
      const lean = s.moving ? -Math.cos(formation.facing) * 0.16 : 0
      const strain = formation.markState === 'urgent' ? 0.19 + Math.sin(time * 11) * 0.07 : 0
      banner.root.rotation.set(formation.disorder * 0.38, -0.14, lean + strain + formation.disorder * 0.68)
      banner.update(time)
    }
    for (const i of game.seats.keys()) {
      const s = game.reserveInSeat(i)
      if (s && (s.state === 'reserve' || s.state === 'resting')) {
        this.draw(s, -THREE_LANE_RULES.field.campX - [0.2, 0.68, 0.32][i], [-2.35, 2.35, 0.06][i], time, 0.61)
      }
    }
    if (revealEnemy) {
      const wei = game.squads.filter((s) => s.side === 'wei' && s.state === 'reserve')
      wei.forEach((s, i) => this.draw(s, THREE_LANE_RULES.field.campX + 0.3, i ? 2.12 : -2.24, time, 0.61))
    }
    for (const batch of this.batches.values()) {
      batch.mesh.count = batch.used
      batch.mesh.instanceMatrix.needsUpdate = true
      if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true
    }
    this.rigs.sync()
    this.hoofShadows.instanceMatrix.needsUpdate = true
    this.shadow.instanceMatrix.needsUpdate = true
    this.guardShields.instanceMatrix.needsUpdate = true
  }

  private updateOrder(s: Squad, formation: Formation, order: Stance, dt: number) {
    const mark = formation.mark
    if (formation.order !== order) {
      formation.orderPulse = formation.order ? 1 : 0
      formation.order = order
    }
    formation.orderPulse = Math.max(0, formation.orderPulse - dt * 1.75)
    if (!mark?.visible || order === 'guard') return
    const front = (s.arm === 'archer' ? 1.36 : 1.66) + formation.orderPulse * 0.2
    const x = formation.center.x + Math.cos(formation.facing) * front
    const z = formation.center.z + Math.sin(formation.facing) * front + (order === 'attack' ? 0.66 : 0.38)
    mark.geometry = this.orderMarks[order]
    mark.position.set(x, groundHeight(x, z) + 0.14, z)
    mark.rotation.y = -formation.facing
    mark.material.color.setHex(ORDER_COLORS[order])
    mark.material.opacity = (order === 'attack' ? 0.82 : 0.45) + formation.orderPulse * 0.17
    mark.scale.setScalar((order === 'push' ? 0.88 : 1) + formation.orderPulse * 0.2)
  }

  dispose() {
    this.leaders.removeFromParent()
    this.hoofShadows.dispose()
    this.rigs.dispose()
    this.batches.forEach((batch) => batch.dispose())
    this.formations.forEach(({ banner, mark }) => {
      banner.dispose()
      mark?.removeFromParent()
      mark?.material.dispose()
    })
    Object.values(this.orderMarks).forEach((geometry) => geometry.dispose())
    this.guardShields.removeFromParent()
    this.guardShields.geometry.dispose()
    this.guardShields.material.map?.dispose()
    this.guardShields.material.dispose()
    this.guardShields.dispose()
    this.shadow.removeFromParent()
    this.shadow.geometry.dispose()
    this.shadow.material.map?.dispose()
    this.shadow.material.dispose()
    this.shadow.dispose()
  }
}
