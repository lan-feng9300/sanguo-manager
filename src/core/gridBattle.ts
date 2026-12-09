// The simulation clock advances exactly one tick per step. Positions are in battlefield metres.
export type Arm = 'shield' | 'spear' | 'archer' | 'cavalry'
export type Side = 'shu' | 'wei'
export type Spell = 'fire' | 'ward'
export type Point = { x: number; z: number }
export const STEP = 1 / 60
export const RADIUS = 3.3
export const COST = { fire: 55, ward: 35 }
export const HUANG_ZHONG = 3
export const BOW_DRAW_TICKS = 32
export const POWER_DRAW_TICKS = 48
export const rankName = {
  shield: '盾',
  spear: '枪',
  archer: '弓',
  cavalry: '骑',
}
export function position(side: Side, slot: number): Point {
  return {
    x: (side === 'shu' ? -1 : 1) * (2.25 + (slot % 4) * 2.35),
    z: (Math.floor(slot / 4) - 1.5) * 2.3,
  }
}
export function coefficient(a: Arm, b: Arm) {
  if (a === 'spear' && b === 'cavalry') return 1.65
  if (b === 'shield') return a === 'archer' ? 0.48 : 0.76
  return a === 'cavalry' && b === 'archer' ? 1.45 : 1
}
export interface Squad extends Point {
  id: number
  side: Side
  name: string
  arm: Arm
  slot: number
  hp: number
  morale: number
  rage: number
  shield: number
  buff: number
  stun: number
  cooldown: number
  pose: 'Idle' | 'Run' | 'Attack'
  flank: boolean
  aimedShot?: { target: number; remaining: number }
}
export type Impact = Point & {
  kind: 'hit' | 'arrow' | 'arrowHit' | 'launch' | 'fire' | 'ward' | 'dragon' | 'roar'
  actor?: number
  target?: number
  source?: Point
  lateral?: Point
  count?: number
  flight?: number
  powerful?: boolean
}
type Arrow = {
  target: number
  source: Point
  landAt: number
  damage: number
  powerful: boolean
}
type Entry = [string, Arm, number]
const allies: Entry[] = [
  ['赵云', 'cavalry', 12],
  ['张飞', 'spear', 4],
  ['魏延', 'shield', 8],
  ['黄忠', 'archer', 10],
  ['关平', 'shield', 0],
]
const enemies: Entry[] = [
  ['张辽', 'cavalry', 0],
  ['许褚', 'shield', 4],
  ['徐晃', 'spear', 8],
  ['夏侯渊', 'archer', 15],
  ['张郃', 'archer', 6],
]
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export class GridBattle {
  squads: Squad[]
  phase: 'deploy' | 'battle' | 'over' = 'deploy'
  winner?: Side
  tick = 0
  strategy = 65
  events: Impact[] = []
  fires: (Point & { expires: number })[] = []
  private arrows: Arrow[] = []
  constructor(
    private seed = 316,
    alternate = false,
  ) {
    this.squads = [...allies, ...enemies].map(([name, arm, slot], id) => {
      const side = id < allies.length ? 'shu' : 'wei'
      if (side === 'wei' && alternate)
        slot = [12, 8, 0, 3, 10][id - allies.length]
      return {
        id,
        name,
        arm,
        slot,
        side,
        ...position(side, slot),
        hp: 1000,
        morale: 100,
        rage: 30,
        shield: 0,
        buff: 0,
        stun: 0,
        cooldown: arm === 'archer' ? BOW_DRAW_TICKS : 0,
        pose: 'Idle',
        flank: false,
      }
    })
  }
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  swap(from: number, to: number) {
    if (
      this.phase !== 'deploy' ||
      ![from, to].every((v) => Number.isInteger(v) && v >= 0 && v < 16)
    )
      return false
    const at = (slot: number) =>
      this.squads.find((s) => s.side === 'shu' && s.slot === slot)
    const a = at(from),
      b = at(to)
    if (!a) return false
    Object.assign(a, { slot: to }, position('shu', to))
    if (b) Object.assign(b, { slot: from }, position('shu', from))
    return true
  }
  openLane(side: Side, slot: number) {
    return !this.squads.some(
      (s) => s.side !== side && s.slot >> 2 === slot >> 2 && s.slot % 4 < 2,
    )
  }
  start() {
    if (this.phase !== 'deploy') return
    for (const s of this.squads)
      s.flank = s.arm === 'cavalry' && this.openLane(s.side, s.slot)
    this.phase = 'battle'
  }
  fill() {
    this.strategy = 100
    for (const s of this.squads) s.rage = 100
  }
  private damage(s: Squad, amount: number, morale: number) {
    const absorbed = Math.min(s.shield, amount)
    s.shield -= absorbed
    s.hp = Math.max(0, s.hp - amount + absorbed)
    s.morale = Math.max(0, s.morale - morale)
  }
  private shoot(s: Squad, target: Squad, damage: number, powerful = false) {
    const source = { x: s.x, z: s.z }
    const flight = Math.max(15, Math.min(38, Math.round(distance(s, target) * 3.5)))
    this.arrows.push({ target: target.id, source, landAt: this.tick + flight, damage, powerful })
    this.events.push({
      kind: 'arrow',
      x: target.x,
      z: target.z,
      actor: s.id,
      target: target.id,
      source,
      flight: flight * STEP,
      powerful,
    })
  }
  private landArrows() {
    this.arrows = this.arrows.filter((arrow) => {
      if (this.tick < arrow.landAt) return true
      const target = this.squads[arrow.target]
      if (target.hp <= 0) return false
      const before = target.hp
      this.damage(target, arrow.damage, arrow.powerful ? 32 : 2)
      if (arrow.powerful) target.stun = Math.max(target.stun, 55)
      const hit = {
        x: target.x,
        z: target.z,
        target: target.id,
        source: arrow.source,
        powerful: arrow.powerful,
      }
      this.events.push({ ...hit, kind: 'arrowHit' })
      const lost = Math.ceil(before / 125) - Math.ceil(target.hp / 125)
      if (lost > 0) this.events.push({ ...hit, kind: 'launch', count: lost })
      return false
    })
  }
  cast(spell: Spell, p: Point) {
    if (
      this.phase !== 'battle' ||
      this.strategy < COST[spell] ||
      !Number.isFinite(p.x + p.z)
    )
      return false
    this.strategy -= COST[spell]
    this.events.push({ ...p, kind: spell })
    const affected = this.squads.filter(
      (s) =>
        s.hp > 0 &&
        s.side === (spell === 'fire' ? 'wei' : 'shu') &&
        distance(p, s) <= RADIUS,
    )
    if (spell === 'fire') this.fires.push({ ...p, expires: this.tick + 300 })
    for (const s of affected) {
      if (spell === 'ward') {
        s.shield = 240
        s.buff = 300
      } else {
        this.damage(s, 150, 18)
        this.events.push({
          kind: 'launch',
          x: s.x,
          z: s.z,
          target: s.id,
          source: p,
          count: Math.min(8, Math.floor(20 / affected.length)),
        })
      }
    }
    return true
  }
  ultimate(id: number) {
    const s = this.squads[id]
    if (
      this.phase !== 'battle' ||
      (id !== 0 && id !== 1 && id !== HUANG_ZHONG) ||
      s.hp <= 0 ||
      s.rage < 100 ||
      s.stun > 0 ||
      s.aimedShot
    )
      return false
    const foes = this.squads.filter((e) => e.side === 'wei' && e.hp > 0)
    const rear = id !== 1 && foes.filter((e) => e.arm === 'archer')
    const candidates = rear && rear.length ? rear : foes
    const direction = id === 1 ? 1 : -1
    const target = candidates.sort((a, b) => direction * (distance(s, a) - distance(s, b)))[0]
    if (!target) return false
    s.rage = 0
    if (id === HUANG_ZHONG) {
      s.aimedShot = { target: target.id, remaining: POWER_DRAW_TICKS }
      return true
    }
    const start = { x: s.x, z: s.z },
      end = { x: target.x, z: target.z }
    const dx = end.x - start.x,
      dz = end.z - start.z
    this.events.push({
      ...end,
      source: start,
      kind: id === 0 ? 'dragon' : 'roar',
      target: id,
    })
    for (const foe of foes) {
      const k = Math.max(
        0,
        Math.min(
          1,
          ((foe.x - start.x) * dx + (foe.z - start.z) * dz) /
            (dx * dx + dz * dz || 1),
        ),
      )
      const hit =
        id === 0
          ? distance(foe, { x: start.x + k * dx, z: start.z + k * dz }) <= 1.8
          : Math.abs(foe.z - end.z) < 1.8 && Math.abs(foe.x - end.x) < 5
      if (!hit) continue
      this.damage(foe, 400, 45)
      if (id === 1) foe.stun = 150
      this.events.push({
        kind: 'launch',
        x: foe.x,
        z: foe.z,
        target: foe.id,
        count: 8,
        source: start,
        lateral: id === 0 ? { x: -dz, z: dx } : undefined,
      })
    }
    if (id === 0) Object.assign(s, end, { x: end.x - 0.95 })
    return true
  }
  step() {
    if (this.phase !== 'battle') return
    this.tick++
    this.landArrows()
    this.strategy = Math.min(100, this.strategy + 4 * STEP)
    for (const f of this.fires)
      if (this.tick % 30 === 0)
        for (const s of this.squads)
          if (s.side === 'wei' && s.hp > 0 && distance(s, f) <= RADIUS)
            this.damage(s, 18, 1)
    this.fires = this.fires.filter((f) => f.expires > this.tick)
    for (const s of this.squads) {
      if (s.hp <= 0) continue
      s.rage = Math.min(100, s.rage + STEP * (s.id === 0 ? 6.6 : 5.6))
      if (s.buff > 0 && --s.buff === 0) s.shield = 0
      if (s.stun > 0) {
        s.stun--
        s.pose = 'Idle'
        continue
      }
      const foes = this.squads.filter((e) => e.side !== s.side && e.hp > 0)
      const score = (e: Squad) =>
        distance(s, e) +
        Math.abs(s.z - e.z) * 0.8 -
        (s.flank && e.arm === 'archer' ? 25 : 0)
      const target = foes.sort((a, b) => score(a) - score(b))[0]
      if (!target) break
      if (s.aimedShot) {
        s.pose = 'Attack'
        if (--s.aimedShot.remaining === 0) {
          const marked = this.squads[s.aimedShot.target]
          this.shoot(s, marked.hp > 0 ? marked : target, 400, true)
          s.aimedShot = undefined
          s.cooldown = 72
        }
        continue
      }
      let goal: Point = target
      const dir = s.side === 'shu' ? 1 : -1
      if (s.flank && (s.x - target.x) * dir < -2)
        goal = { x: target.x, z: position(s.side, s.slot).z }
      const d = distance(s, goal),
        reach = s.arm === 'archer' ? 7.2 : 1.15
      if (distance(s, target) > reach) {
        const v = Math.min(d, STEP * (s.arm === 'cavalry' ? 3.9 : 1.85))
        s.x += ((goal.x - s.x) * v) / (d || 1)
        s.z += ((goal.z - s.z) * v) / (d || 1)
        s.pose = 'Run'
      } else {
        s.pose = 'Attack'
        if (--s.cooldown > 0) continue
        s.cooldown = (s.buff ? 40 : 65) + Math.floor(this.random() * 15)
        const damage =
          coefficient(s.arm, target.arm) *
          (34 + this.random() * 10) *
          (0.65 + s.morale * 0.0035)
        if (s.arm === 'archer') {
          this.shoot(s, target, damage)
          continue
        }
        const before = target.hp
        this.damage(target, damage, 2)
        const source = { x: s.x, z: s.z }
        this.events.push({
          kind: 'hit',
          actor: s.id,
          x: target.x,
          z: target.z,
          target: target.id,
          source,
        })
        if (Math.ceil(before / 125) > Math.ceil(target.hp / 125))
          this.events.push({
            kind: 'launch',
            x: target.x,
            z: target.z,
            target: target.id,
            source,
            count: 1,
          })
      }
    }
    for (const side of ['shu', 'wei'] as const)
      if (!this.squads.some((s) => s.side === side && s.hp > 0)) {
        this.phase = 'over'
        this.winner = side === 'wei' ? 'shu' : 'wei'
        break
      }
  }
}
