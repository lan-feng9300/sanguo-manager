import * as T from 'three'
import {
  LANE_INFO, THREE_LANE_RULES, campGate, holdsLine, isCavalry,
  type BattleEvent, type CavalryFlank, type Lane, type Point, type RearThreat, type Squad, type ThreeLaneBattle,
} from '../core/threeLaneBattle'
import { groundHeight, laneCenter } from './terrain'
import type { Stage } from './stage'

export type FieldMark = 'exposed' | 'urgent' | 'rider' | 'target' | 'pressured' | 'collapsed' | 'incoming' | 'relieved' | 'covered'
export type LaneMark = { mark: FieldMark | 'departing'; to?: Lane }
type FlankHit = Extract<BattleEvent, { kind: 'flank' }>
type Relief = Extract<BattleEvent, { kind: 'relieve' }> & { arrived?: number }
const ink = new T.Color(0x301b17)
const amber = new T.Color(0xffb45c)
const red = new T.Color(0xff7252)
const pale = new T.Color(0xffeac6)
const jade = new T.Color(0x89f2d8)
const dim = new T.Color(0x986a4c)
const fractured = new T.Color(0xf0452b)
const tau = Math.PI * 2
const angleTo = (from: Point, to: Point) => Math.atan2(to.z - from.z, to.x - from.x)
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const along = (point: Point, angle: number, length: number): Point =>
  ({ x: point.x + Math.cos(angle) * length, z: point.z + Math.sin(angle) * length })
const average = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
})

// A ground-conforming mesh for all tactical strokes. The dark underpaint keeps
// these lines distinct from terrain, fire, dust and the existing order guides.
class GroundStrokes {
  private readonly geometry = new T.BufferGeometry()
  private readonly positions = new T.BufferAttribute(new Float32Array(23040), 3).setUsage(T.DynamicDrawUsage)
  private readonly colors = new T.BufferAttribute(new Float32Array(23040), 3).setUsage(T.DynamicDrawUsage)
  private readonly material = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: T.DoubleSide })
  private readonly mesh = new T.Mesh(this.geometry, this.material)
  private used = 0

  constructor(stage: Stage) {
    this.geometry.setAttribute('position', this.positions)
    this.geometry.setAttribute('color', this.colors)
    this.geometry.setDrawRange(0, 0)
    this.mesh.frustumCulled = false
    stage.scene.add(this.mesh)
  }

  start() { this.used = 0 }

  finish() {
    if (this.used) {
      for (const attribute of [this.positions, this.colors]) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, this.used * 3)
        attribute.needsUpdate = true
      }
    }
    this.geometry.setDrawRange(0, this.used)
  }

  private band(points: Point[], width: number, elevation: number, color: T.Color) {
    const left: Point[] = [], right: Point[] = []
    for (const [i, point] of points.entries()) {
      const normal = angleTo(points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]) + Math.PI / 2
      left.push(along(point, normal, width / 2))
      right.push(along(point, normal, -width / 2))
    }
    for (let i = 1; i < points.length && this.used + 6 <= this.positions.count; i++) {
      for (const p of [left[i - 1], right[i - 1], left[i], right[i - 1], right[i], left[i]]) {
        this.positions.setXYZ(this.used, p.x, groundHeight(p.x, p.z) + elevation, p.z)
        this.colors.setXYZ(this.used++, color.r, color.g, color.b)
      }
    }
  }

  stroke(points: Point[], width: number, color: T.Color) {
    this.band(points, width + 0.13, 0.17, ink)
    this.band(points, width, 0.185, color)
  }

  arc(at: Point, radius: number, from: number, length: number, width: number, color: T.Color) {
    const steps = Math.max(3, Math.ceil(10 * Math.abs(length)))
    this.stroke(Array.from({ length: steps + 1 }, (_, i) => along(at, from + length * i / steps, radius)), width, color)
  }

  arrow(at: Point, facing: number, size: number, color: T.Color) {
    this.stroke([along(at, facing + 2.25, size), at, along(at, facing - 2.25, size)], 0.15, color)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}

export class FieldTactics {
  private readonly ground: GroundStrokes
  private readonly strikes = new Map<string, FlankHit>()
  private readonly reliefs = new Map<string, Relief>()
  private readonly origins = new Map<string, { targetId: string; lane: Lane; at: Point }>()
  readonly units = new Map<string, FieldMark>()
  readonly lanes = new Map<Lane, LaneMark>()
  readonly engaged = new Set<string>()

  constructor(stage: Stage) { this.ground = new GroundStrokes(stage) }

  event(event: BattleEvent, game: ThreeLaneBattle) {
    if (event.kind === 'relieve') this.reliefs.set(event.unitId, { ...event })
    if (event.kind === 'rally') {
      const relief = this.reliefs.get(event.unitId)
      if (relief) relief.arrived = game.elapsed
    }
    if (event.kind === 'flank' && event.from !== event.to && isCavalry(game.unit(event.unitId)!.arm)) {
      this.strikes.set(event.targetId, event)
    }
  }

  private mark(s: Squad, mark: FieldMark) {
    this.units.set(s.id, mark)
    this.lanes.set(s.lane, { mark })
    this.engaged.add(s.id)
  }

  private rearWarning(rear: Squad, foe: Squad, urgent: boolean, elapsed: number) {
    const angle = angleTo(rear, foe)
    const color = urgent ? red : amber
    const breath = 0.5 + 0.5 * Math.sin(elapsed * (urgent ? 9 : 5))
    this.ground.arc(rear, 1.87 + breath * 0.14, angle + 0.78, tau - 1.56, urgent ? 0.20 : 0.15, color)
    for (const offset of [-0.61, 0.61]) {
      this.ground.arc(rear, 2.37, angle + offset - 0.27, 0.54, 0.13, color)
    }
    // The break in the arc is on the open side of the rear formation.
    const towardRear = angle + Math.PI
    const edge = along(rear, angle, 1.2 + Math.min(gap(rear, foe) * 0.37, 1.3) - breath * 0.25)
    this.ground.arrow(edge, towardRear, 0.88 + breath * 0.12, urgent ? pale : amber)
    this.mark(rear, urgent ? 'urgent' : 'exposed')
    this.engaged.add(foe.id)
  }

  private flankGroup(group: CavalryFlank[], time: number) {
    const { rider, target } = group[0]
    const color = rider.side === 'shu' ? jade : red
    this.mark(target, 'target')
    const facing = angleTo(target, average(group.map(({ rider }) => rider)))
    this.ground.arc(target, 2.02, facing - 0.98, 1.96, 0.23, color)
    this.ground.arc(target, 2.02, facing + Math.PI - 0.73, 1.46, 0.15, color)
    this.ground.arrow(along(target, facing, 2.33), facing + Math.PI, 0.5, pale)

    const byOrigin = new Map<Lane, CavalryFlank[]>()
    for (const leg of group) {
      const pack = byOrigin.get(leg.rider.lane) ?? []
      pack.push(leg)
      byOrigin.set(leg.rider.lane, pack)
      const heading = angleTo(leg.rider, leg.approach)
      this.ground.arrow(along(leg.rider, heading, 0.98), heading, 0.83, pale)
      this.units.set(leg.rider.id, 'rider')
      this.engaged.add(leg.rider.id)
    }
    for (const [lane, pack] of byOrigin) {
      const origin = average(pack.map(({ rider }) => this.origins.get(rider.id)!.at))
      const front = average(pack.map(({ rider }) => rider))
      const approach = average(pack.map(({ approach }) => approach))
      const heading = angleTo(front, approach)
      const departed = gap(origin, front)
      if (departed > 0.6) {
        const angle = angleTo(origin, front)
        for (let d = 0.1; d < departed - 0.75; d += 0.98) {
          this.ground.stroke([along(origin, angle, d), along(origin, angle, Math.min(d + 0.53, departed - 0.6))], 0.105, dim)
        }
      }
      const remaining = gap(front, approach)
      for (let step = 1.55 + time * 5 % 1.9; step < remaining - 0.5; step += 1.9) {
        this.ground.arrow(along(front, heading, step), heading, 0.60, color)
      }
      if (!this.lanes.has(lane)) this.lanes.set(lane, { mark: 'departing', to: target.lane })
      else if (this.lanes.get(lane)?.mark === 'departing' && this.lanes.get(lane)?.to !== target.lane) {
        this.lanes.set(lane, { mark: 'departing' })
      }
    }
  }

  private impact(target: Squad, strike: FlankHit, elapsed: number) {
    const age = elapsed - strike.time
    const heading = Math.atan2(strike.heading.z, strike.heading.x)
    if (target.morale === 0 && holdsLine(target)) {
      this.mark(target, 'collapsed')
      const opening = Math.min(1, age * 3.4)
      for (const [index, angle] of [0.12, 0.74, 1.41, 2.1, 2.78, 3.76, 4.88, 5.52].entries()) {
        const radius = 2.0 + opening * (index % 2 ? 0.78 : 0.40)
        this.ground.stroke([
          along(target, angle - 0.23, radius + 0.10),
          along(target, angle, radius - 0.13),
          along(target, angle + 0.24, radius + 0.34),
        ], 0.25, fractured)
      }
      if (age < 0.46) {
        const burst = Math.min(1, age * 3.8)
        for (const angle of [0.16, 0.99, 1.69, 2.51, 4.62]) {
          this.ground.stroke([along(target, angle, 1.12 + 1.6 * burst), along(target, angle, 1.82 + 2.25 * burst)], 0.23, red)
        }
      }
    } else if (strike.moraleAfter > 0 && holdsLine(target) && age < 0.86) {
      this.mark(target, 'pressured')
      const radius = 2.02 + Math.min(1, age * 2.1) * 0.64
      this.ground.arc(strike.targetAt, radius, 0.01, Math.PI - 0.02, 0.3, amber)
      this.ground.arc(strike.targetAt, radius + 0.43, 0.37, Math.PI - 0.74, 0.15, pale)
      this.ground.arc(target, 1.76, heading + Math.PI - 0.82, 1.64, 0.16, amber)
    }
  }

  private switchLine(relief: Relief, game: ThreeLaneBattle, flanks: CavalryFlank[], threats: RearThreat[]) {
    const incoming = game.unit(relief.unitId)!
    const outgoing = game.unit(relief.outgoingId)
    if (incoming.lane !== relief.lane) return
    const arriving = incoming.state === 'marching'
    const held = relief.arrived !== undefined && holdsLine(incoming) && incoming.fighting &&
      incoming.morale > 0 && game.elapsed - relief.arrived <= 2.6 &&
      !threats.some(({ rear }) => rear.lane === relief.lane) &&
      !flanks.some(({ rider }) => rider.side !== incoming.side && rider.lane === relief.lane)
    if (!arriving && !held) return
    const heading = Math.atan2(incoming.heading.z, incoming.heading.x)
    if (arriving) {
      this.units.set(incoming.id, 'incoming')
      this.engaged.add(incoming.id)
      if (!this.lanes.has(incoming.lane)) this.lanes.set(incoming.lane, { mark: 'incoming' })
      this.ground.arc(incoming, 1.52, heading - 0.91, 1.82, 0.16, jade)
      if (outgoing?.state === 'retreating') {
        this.units.set(outgoing.id, 'relieved')
        const exit = angleTo(outgoing, campGate(outgoing.side))
        this.ground.arc(outgoing, 1.64, exit - 1.71, 3.42, 0.17, jade)
        this.ground.arrow(along(outgoing, exit, 1.84), exit, 0.67, jade)
      }
      return
    }
    this.units.set(incoming.id, 'covered')
    this.engaged.add(incoming.id)
    if (!this.lanes.has(incoming.lane)) this.lanes.set(incoming.lane, { mark: 'covered' })
    this.ground.arc(incoming, 2.25, heading - 1.23, 2.46, 0.25, jade)
    this.ground.arc(incoming, 1.98, heading - 1.05, 2.10, 0.10, jade)
  }

  update(game: ThreeLaneBattle) {
    this.units.clear()
    this.lanes.clear()
    this.engaged.clear()
    this.ground.start()
    const flanks = game.objective ? game.fieldFlanks() : game.cavalryFlanks()
    const groups = new Map<string, CavalryFlank[]>()
    for (const { rider, target, approach } of flanks) {
      const origin = this.origins.get(rider.id)
      if (!origin || origin.targetId !== target.id || origin.lane !== rider.lane) {
        this.origins.set(rider.id, { targetId: target.id, lane: rider.lane, at: { x: rider.x, z: rider.z } })
      }
      const group = groups.get(target.id) ?? []
      group.push({ rider, target, approach })
      groups.set(target.id, group)
    }
    for (const id of this.origins.keys()) {
      if (!flanks.some(({ rider }) => rider.id === id)) this.origins.delete(id)
    }
    for (const group of groups.values()) this.flankGroup(group, game.elapsed)
    if (game.takingOrders) for (const squad of game.squads) {
      if (squad.rearTask?.phase === 'moving' && squad.moving) {
        const heading = Math.atan2(squad.heading.z, squad.heading.x)
        this.ground.arrow(along(squad, heading, 1.5), heading, 0.75, squad.side === 'shu' ? jade : amber)
      }
      const march = squad.state === 'marching' && squad.march
      if (!march || !march.from) continue
      const color = squad.side === 'shu' ? jade : amber
      const heading = angleTo(squad, march.target)
      this.ground.arrow(along(squad, heading, 1.25), heading, 0.75, color)
      const trailHeading = angleTo(march.start, squad)
      const length = gap(march.start, squad)
      for (let d = 0.25; d + 0.55 < length; d += 1.05) {
        this.ground.stroke([along(march.start, trailHeading, d), along(march.start, trailHeading, d + 0.5)], 0.11, color)
      }
      if (!this.lanes.has(march.from)) this.lanes.set(march.from, { mark: 'departing', to: squad.lane })
    }
    if (game.takingOrders) {
      const threats = game.rearThreats()
      for (const { rear, foe, urgent } of threats) this.rearWarning(rear, foe, urgent, game.elapsed)
      for (const [id, strike] of this.strikes) {
        const target = game.unit(id)!
        if (game.elapsed - strike.time > 0.86 && (!holdsLine(target) || target.morale > 0)) this.strikes.delete(id)
        else this.impact(target, strike, game.elapsed)
      }
      for (const [id, relief] of this.reliefs) {
        const incoming = game.unit(id)!
        if (incoming.state !== 'marching' && (relief.arrived === undefined || game.elapsed - relief.arrived > 2.6)) this.reliefs.delete(id)
        else this.switchLine(relief, game, flanks, threats)
      }
    }
    if (game.objective) {
      const lines = game.decision?.objective?.lanes ?? game.objectiveLines()
      for (const { lane, progress } of lines) {
        if (Math.abs(progress) < 70) continue
        const sign = Math.sign(progress)
        const x = (THREE_LANE_RULES.field.gateX - 1.7) * sign
        const z = laneCenter(lane, x)
        const color = progress > 0 ? jade : amber
        for (const edge of [-1, 1]) {
          const outside = z + edge * 2.25
          this.ground.stroke([{ x: x - sign * 0.85, z: outside }, { x, z: outside }, { x, z: outside - edge * 0.85 }], 0.16, color)
        }
      }
    }
    this.ground.finish()
  }

  quietSkill(id: string, game: ThreeLaneBattle) {
    const unit = game.unit(id)
    if (!this.engaged.size || !unit) return false
    const mark = this.lanes.get(unit.lane)?.mark
    if (mark === 'pressured' || mark === 'collapsed') return true
    return !this.engaged.has(id) && !this.lanes.has(unit.lane)
  }

  dispose() { this.ground.dispose() }
}
