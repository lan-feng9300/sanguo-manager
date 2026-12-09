import {
  condition,
  Random,
  skills,
  stars,
  type Hero,
  type Skill,
} from './model'
export const HZ = 20,
  STEP = 1 / HZ
export const GROUND_MIN = 420 * 0.32,
  GROUND_MAX = 420 * 0.86
export type Order = '稳守' | '强攻' | '撤退'
type Arm = '骑' | '盾' | '弓' | '枪'
export interface Unit {
  id: number
  ally: boolean
  arm: Arm
  name: string
  star: number
  hero?: Hero
  x: number
  y: number
  lane: number
  hp: number
  max: number
  morale: number
  routed: boolean
  confusion: number
  charging: boolean
  pushX: number
  pushY: number
  power: number
  moving: boolean
  flash: number
  burnDamage: number
  beat: number
}
export interface Point {
  x: number
  y: number
}
export interface Effect extends Point {
  kind: 'trail' | 'wave' | 'panic' | 'impact' | 'arrow' | 'clash' | 'report'
  life: number
  max: number
  to?: Point
  burning?: boolean
  label?: string
  actor?: number
}
export interface Fire extends Point {
  touched: number
  morale: number
  age: number
  strength: number
  source: number
}
export interface Impact {
  id: number
  kind: 'cast' | 'hit' | 'rout'
  origin: Point
  direction: { dx: number; dy: number }
  radius: number
  impulseForce: number
  heroId: string
  skillType: Skill | 'charge' | 'rout' | 'strike'
  actor: number
  target: number
  castTick?: number
  tick: number
  timestamp: number
}
export interface Frame {
  tick: number
  impacts: Impact[]
  time: number
  units: Unit[]
  effects: Effect[]
  fires: Fire[]
}
export interface Opening {
  skill: Skill
  target: number
  label: string
  ticks: number
}
interface Cast {
  actor: number
  target: number
  tick: number
  score: number
  skill: Skill | 'strike'
}
interface Dash {
  actor: number
  start: Point
  end: Point
  elapsed: number
  hit: Set<number>
  returning: boolean
  strength: number
  morale: number
  cast: Cast
}
export interface Clip {
  highlight?: Impact
  score: number
  frames: Frame[]
  actor: number
  target: number
  caption: string
  mvp: number
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const point = (p: Point): Point => ({ x: p.x, y: p.y })
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v))
const nearest = (p: Point, units: Unit[]) =>
  units.reduce<Unit | undefined>(
    (best, u) => (!best || distance(p, u) < distance(p, best) ? u : best),
    undefined,
  )
export class Battle {
  rng: Random
  units: Unit[] = []
  rage = [30, 30, 30]
  effects: Effect[] = []
  fires: Fire[] = []
  history: Frame[] = []
  casts: Cast[] = []
  tick = 0
  sim = 0
  nextOpening = 0
  openings = 0
  opening?: Opening
  order: Order = '稳守'
  phase: 'line' | 'chase' | 'won' | 'lost' = 'line'
  chase = 0
  quarry = -1
  pursuer = -1
  caught = false
  private pending: Impact[] = []
  private serial = 0
  private peak?: Impact
  private impact(
    kind: Impact['kind'],
    skillType: Impact['skillType'],
    actor: Unit,
    target: Unit,
    origin: Point,
    dx: number,
    dy: number,
    radius: number,
    impulseForce: number,
    cast?: Cast,
  ) {
    const len = Math.hypot(dx, dy)
    const event: Impact = {
      id: ++this.serial,
      kind,
      skillType,
      origin: point(origin),
      direction: {
        dx: len ? dx / len : actor.ally ? 1 : -1,
        dy: len ? dy / len : 0,
      },
      radius,
      impulseForce,
      heroId: actor.hero?.id ?? actor.name,
      actor: actor.id,
      target: target.id,
      tick: this.tick,
      timestamp: this.sim,
      castTick: cast?.tick,
    }
    this.pending.push(event)
    if (
      kind === 'hit' &&
      cast &&
      cast.skill !== 'strike' &&
      (!this.peak ||
        impulseForce > this.peak.impulseForce ||
        (impulseForce === this.peak.impulseForce &&
          cast.tick > (this.peak.castTick ?? -1)))
    )
      this.peak = event
  }
  dash?: Dash
  constructor(
    seed: number,
    public heroes: Hero[],
    public own: number,
    public enemy: number,
    public enemyName: string,
    public city: string,
  ) {
    this.heroes = heroes.map((h) => ({ ...h, attrs: { ...h.attrs } }))
    heroes = this.heroes
    this.rng = new Random(seed)
    this.nextOpening = 12 + this.rng.next() * 3
    const arms: Arm[] = ['骑', '盾', '弓', '枪', '盾', '弓']
    for (let side = 0; side < 2; side++)
      for (let j = 0; j < 6; j++) {
        const ally = side === 0,
          h = ally && j < 3 ? heroes[j] : undefined
        const arm = ally
          ? h?.skill === 'fire'
            ? '弓'
            : arms[j]
          : (['骑', '盾', '弓', '枪', '盾', '弓'] as Arm[])[j]
        const lane = [145, 236, 320, 135, 224, 307][j] + this.rng.int(12)
        const total = ally ? own : enemy,
          hp = Math.floor(total / 6) + (j < total % 6 ? 1 : 0)
        const x = ally
          ? (arm === '弓' ? 94 : 168) + (j < 3 ? 27 : 0)
          : (arm === '弓' ? 826 : 735) - (j < 3 ? 25 : 0)
        this.units.push({
          id: side * 6 + j,
          ally,
          arm,
          name: h?.name ?? (!ally && j === 0 ? enemyName : arm + '兵'),
          hero: h,
          star: h ? stars(h.rating) : 0,
          x,
          y: lane,
          lane,
          hp,
          max: hp,
          morale: 100,
          routed: hp === 0,
          confusion: 0,
          charging: false,
          pushX: 0,
          pushY: 0,
          beat: -1,
          moving: false,
          flash: 0,
          burnDamage: 0,
          power: h ? condition(h.stamina) * (0.74 + h.rating / 340) : 1,
        })
      }
    this.separateRanks()
    this.record()
  }
  private record() {
    for (const unit of this.units)
      unit.y = clamp(unit.y, GROUND_MIN, GROUND_MAX)
    this.history.push({
      tick: this.tick,
      impacts: this.pending.splice(0),
      time: this.sim,
      units: this.units.map((u) => ({ ...u })),
      effects: this.effects.map((e) => ({ ...e })),
      fires: this.fires.map((f) => ({ ...f })),
    })
  }
  strength(ally: boolean) {
    return this.units
      .filter((u) => u.ally === ally && !u.routed)
      .reduce((sum, u) => sum + u.hp, 0)
  }
  survivors(ally: boolean) {
    return Math.floor(
      this.units
        .filter((u) => u.ally === ally)
        .reduce((sum, u) => sum + u.hp, 0),
    )
  }
  private fx(kind: Effect['kind'], p: Point, life: number, to?: Point) {
    const e: Effect = { kind, ...point(p), life, max: life, to }
    this.effects.push(e)
    return e
  }
  private charge(unit: Unit, amount: number) {
    if (unit.hero && !unit.routed)
      this.rage[unit.id] = Math.min(
        100,
        this.rage[unit.id] + amount * condition(unit.hero.stamina),
      )
  }
  private damage(
    u: Unit,
    hp: number,
    morale: number,
    attacker?: Unit,
    techniqueHit = false,
  ) {
    if (u.routed) return
    const wound = Math.min(u.hp, hp)
    if (attacker) this.charge(attacker, wound * (techniqueHit ? 0.09 : 0.85))
    this.charge(u, wound * 1.4)
    if (wound >= 8) {
      u.flash = 0.08
      this.fx('report', u, 0.76).label = '−' + Math.round(wound)
    }
    u.hp = Math.max(0, u.hp - hp)
    u.morale -= morale
    if (u.morale >= 20 && u.hp > 0) return
    if (attacker) this.charge(attacker, 18)
    u.routed = true
    u.charging = false
    this.impact('rout', 'rout', attacker ?? u, u, u, u.ally ? -1 : 1, 0, 48, 65)
    this.fx('panic', u, 1.25)
    for (const v of this.units)
      if (v.ally === u.ally && !v.routed && distance(u, v) < 150)
        this.damage(v, 0, 21, attacker)
  }
  private lanceTarget(actor: Unit, rear: Unit[], foes: Unit[]) {
    let best: Unit | undefined,
      most = -1
    for (const end of rear) {
      const dx = end.x - actor.x,
        dy = end.y - actor.y
      const crossed = foes.filter((v) => {
        const t = clamp(
          ((v.x - actor.x) * dx + (v.y - actor.y) * dy) /
            (dx * dx + dy * dy || 1),
          0,
          1,
        )
        return Math.hypot(actor.x + t * dx - v.x, actor.y + t * dy - v.y) <= 61
      }).length
      if (
        crossed > most ||
        (crossed === most &&
          best &&
          distance(actor, end) < distance(actor, best))
      ) {
        best = end
        most = crossed
      }
    }
    return best
  }
  detect(): Opening | undefined {
    const foes = this.units.filter((u) => !u.ally && !u.routed)
    const exposed = foes.filter(
      (u) =>
        u.arm === '弓' &&
        foes.filter((v) => v.arm === '盾').every((v) => distance(v, u) > 98),
    )
    const lancer =
      this.units.find((u) => u.hero?.skill === 'lance') ?? this.units[0]
    const archer = this.lanceTarget(lancer, exposed, foes)
    const rider = foes.find((u) => u.charging)
    const neighbors = (u: Unit) =>
      foes.filter((v) => distance(v, u) < 112).length
    const dense = [...foes].sort((a, b) => neighbors(b) - neighbors(a))[0]
    const cluster = dense && neighbors(dense) >= 2 ? dense : undefined
    const options: [Skill, Unit | undefined, string][] = [
      ['lance', archer, '后排弓阵暴露'],
      ['roar', rider, '敌骑蓄势冲锋'],
      ['fire', cluster, '敌阵密集相连'],
    ]
    const start = this.openings % options.length
    const visible = [
      ...options.slice(start),
      ...options.slice(0, start),
    ].filter((entry): entry is [Skill, Unit, string] => !!entry[1])
    const match =
      visible.find(([skill]) =>
        this.heroes.some((h) => h.skill === skill && stars(h.rating) >= 6),
      ) ?? visible[0]
    if (match)
      return {
        skill: match[0],
        target: match[1].id,
        label: match[2],
        ticks: 44,
      }
  }
  cast(slot: number) {
    const u = this.units[slot]
    if (
      this.phase !== 'line' ||
      !u?.hero ||
      u.routed ||
      this.rage[slot] < 100 ||
      this.casts.at(-1)?.tick === this.tick
    )
      return false
    const skill = (stars(u.hero.rating) >= 6 && u.hero.skill) || 'strike'
    const enhanced = this.opening?.skill === skill
    const foes = this.units.filter((v) => !v.ally && !v.routed)
    if (!foes.length) return false
    let target = enhanced ? this.units[this.opening!.target] : nearest(u, foes)!
    if (skill === 'lance' && !enhanced)
      target =
        this.lanceTarget(
          u,
          foes.filter((v) => v.arm === '弓'),
          foes,
        ) ?? target
    if (skill === 'fire' && !enhanced)
      target = foes.reduce((best, v) =>
        foes.filter((w) => distance(v, w) < 112).length >
        foes.filter((w) => distance(best, w) < 112).length
          ? v
          : best,
      )
    const strength = (enhanced ? 1.4 : 1) * u.power,
      morale = enhanced ? 1.5 : 1
    const cast: Cast = {
      actor: u.id,
      target: target.id,
      tick: this.tick,
      score: 0,
      skill,
    }
    this.casts.push(cast)
    this.rage[slot] = 0
    this.impact(
      'cast',
      skill,
      u,
      target,
      u,
      target.x - u.x,
      target.y - u.y,
      0,
      0,
      cast,
    )
    if (enhanced) {
      this.fx('report', target, 0.95).label = '破阵！'
      this.opening = undefined
    }
    if (skill === 'lance') {
      this.dash = {
        actor: slot,
        start: point(u),
        end: { x: Math.min(875, target.x + 36), y: target.y },
        elapsed: 0,
        hit: new Set(),
        returning: false,
        strength,
        morale,
        cast,
      }
    } else if (skill === 'roar') {
      this.fx('wave', u, 1).actor = u.id
      for (const v of foes) {
        const dx = v.x - u.x,
          dy = v.y - u.y
        if (
          distance(u, v) > 340 ||
          Math.abs(Math.atan2(dy, dx)) > (55 * Math.PI) / 180
        )
          continue
        this.impact('hit', 'roar', u, v, u, 1, 0, 340, 230 * strength, cast)
        v.pushX = 230 * strength
        v.pushY = dy * 0.9
        v.confusion = 2.5
        v.charging = false
        this.damage(v, 45 * strength, 51 * morale, u, true)
        cast.score += 55 * strength
      }
    } else if (skill === 'fire')
      this.fires.push({
        ...point(target),
        age: 0,
        touched: 0,
        strength,
        morale,
        source: this.casts.length - 1,
      })
    else {
      this.fx('trail', u, 0.5, point(target))
      this.damage(target, 65 * u.power, 18, u, true)
      cast.score = 23
    }
    return true
  }
  private advanceDash(dt: number) {
    const d = this.dash
    if (!d) return
    const u = this.units[d.actor],
      before = point(u)
    d.elapsed += dt
    const k = Math.min(1, d.elapsed / 0.48),
      t = d.returning ? 1 - k : k
    u.x = d.start.x + (d.end.x - d.start.x) * t
    u.y = d.start.y + (d.end.y - d.start.y) * t
    this.fx('trail', before, 0.36, point(u)).actor = u.id
    for (const v of this.units) {
      if (v.ally || v.routed || d.hit.has(v.id)) continue
      const dx = u.x - before.x,
        dy = u.y - before.y
      const q = clamp(
        ((v.x - before.x) * dx + (v.y - before.y) * dy) /
          (dx * dx + dy * dy || 1),
        0,
        1,
      )
      if (Math.hypot(before.x + q * dx - v.x, before.y + q * dy - v.y) > 61)
        continue
      d.hit.add(v.id)
      this.impact('hit', 'lance', u, v, v, dx, dy, 64, 205 * d.strength, d.cast)
      v.pushX = 82
      v.pushY = (v.y >= u.y ? 1 : -1) * 90
      this.fx('impact', v, 0.45)
      this.damage(v, 48 * d.strength, 42 * d.morale, u, true)
      d.cast.score += 60 * d.strength
    }
    if (k === 1) {
      if (d.returning) this.dash = undefined
      else {
        d.elapsed = 0
        d.returning = true
        d.hit.clear()
      }
    }
  }
  private advanceFire(dt: number) {
    for (const f of this.fires) {
      f.age += dt
      const cast = this.casts[f.source]
      for (const v of this.units)
        if (!v.ally && !v.routed && distance(v, f) < fireRadius(f)) {
          const dx = v.x - f.x,
            dy = v.y - f.y,
            len = Math.hypot(dx, dy) || 1
          const bit = 1 << v.id
          if (!(f.touched & bit)) {
            if (f.touched === 0)
              this.impact(
                'hit',
                'fire',
                this.units[cast.actor],
                v,
                f,
                dx,
                dy,
                fireRadius(f),
                194 * f.strength,
                cast,
              )
            f.touched |= bit
            v.pushX += (len < 4 ? 0 : dx / len) * 65
            v.pushY += (len < 4 ? (v.id % 2 ? 1 : -1) : dy / len) * 70
            this.fx('impact', v, 0.3)
          }
          v.x += (dx / len) * dt * 5
          v.y += (dy === 0 ? 1 : dy / len) * dt * 5
          const damage = dt * 18 * f.strength
          v.burnDamage += Math.min(v.hp, damage)
          if (v.burnDamage >= 10) {
            const report = this.fx('report', v, 0.7)
            report.label = '−' + Math.round(v.burnDamage)
            report.burning = true
            v.burnDamage = 0
            v.flash = 0.08
          }
          this.damage(
            v,
            damage,
            dt * 13 * f.morale,
            this.units[cast.actor],
            true,
          )
          cast.score += dt * 18 * f.strength
        }
    }
    this.fires = this.fires.filter((f) => f.age < 6)
  }
  private drift(dt: number) {
    for (const u of this.units) {
      u.flash = Math.max(0, u.flash - dt)
      u.confusion = Math.max(0, u.confusion - dt)
      u.x = clamp(u.x + u.pushX * dt, 8, 894)
      u.y = clamp(u.y + u.pushY * dt, GROUND_MIN, GROUND_MAX)
      u.pushX *= Math.exp(-4 * dt)
      u.pushY *= Math.exp(-4 * dt)
    }
  }
  private fight(dt: number) {
    for (const u of this.units) {
      u.moving = false
      if (u.routed) {
        u.moving = true
        u.x = clamp(u.x + (u.ally ? -24 : 22) * dt, 8, 894)
        continue
      }
      if (this.dash?.actor === u.id) continue
      if (u.confusion > 0) continue
      const v = nearest(
        u,
        this.units.filter((w) => w.ally !== u.ally && !w.routed),
      )
      if (!v) continue
      const gap = distance(v, u),
        range = u.arm === '弓' ? 222 : 52
      const arrived = u.charging && gap <= range
      u.charging =
        u.arm === '骑' && gap > (u.charging ? range : 110) && gap < 270
      if (arrived) {
        this.impact(
          'hit',
          'charge',
          u,
          v,
          v,
          v.x - u.x,
          v.y - u.y,
          38,
          95 * u.power,
        )
        this.damage(v, 10 * u.power, 3, u)
        this.charge(u, 18)
        v.pushX = u.ally ? 24 : -24
        this.fx('impact', v, 0.23)
      }
      const inFire =
        !u.ally && this.fires.some((f) => distance(f, u) < fireRadius(f))
      if (gap > range) {
        u.moving = true
        const speed =
          (u.arm === '骑' ? 26 : 21) *
          (u.charging ? 1.15 : 1) *
          u.power *
          (inFire ? 0.55 : 1) *
          (u.ally && this.order === '强攻' ? 1.2 : 1)
        if (u.charging) this.charge(u, speed * dt * 0.5)
        u.x += ((v.x - u.x) / gap) * speed * dt
        u.y += ((v.y - u.y) / gap) * speed * dt
      } else {
        const hit =
          u.hp *
          0.02 *
          (u.ally ? 0.87 : 1.07) *
          u.power *
          (u.ally && this.order === '强攻' ? 1.18 : 1) *
          dt
        this.charge(u, dt * (u.arm === '弓' ? 6 : 10))
        this.damage(v, hit / v.power, (hit * 0.19) / v.power, u)
        const beat = Math.floor(
          this.sim * (u.arm === '弓' ? 1.1 : 1.55) + u.id * 0.19,
        )
        if (beat !== u.beat) {
          u.beat = beat
          v.flash = 0.08
          if (u.arm !== '弓') v.pushX += (u.ally ? 1 : -1) * 2.5
          this.fx(
            u.arm === '弓' ? 'arrow' : 'clash',
            u,
            u.arm === '弓' ? 1.4 : 0.22,
            point(v),
          ).actor = u.id
        }
      }
    }
  }
  private separateRanks() {
    for (let pass = 0; pass < 6; pass++)
      for (let i = 0; i < this.units.length; i++)
        for (let j = i + 1; j < this.units.length; j++) {
          const a = this.units[i],
            b = this.units[j]
          if (this.dash?.actor === i || this.dash?.actor === j) continue
          const dx = b.x - a.x,
            dy = b.y - a.y,
            d = Math.hypot(dx, dy)
          const spacing =
            (a.routed ? 16 : a.hero ? 24 : 19) +
            (b.routed ? 16 : b.hero ? 24 : 19)
          if (d >= spacing) continue
          const step = (spacing - d) * 0.5,
            nx = dx / (d || 1),
            ny = d ? dy / d : 1
          a.x = clamp(a.x - nx * step, 20, 880)
          b.x = clamp(b.x + nx * step, 20, 880)
          a.y = clamp(a.y - ny * step, GROUND_MIN, GROUND_MAX)
          b.y = clamp(b.y + ny * step, GROUND_MIN, GROUND_MAX)
        }
  }
  advance() {
    if (this.phase === 'won' || this.phase === 'lost') return
    this.tick++
    if (this.phase === 'chase') {
      const finishingDash = this.dash?.actor
      this.drift(STEP)
      this.advanceDash(STEP)
      this.advanceFire(STEP)
      this.sim += STEP
      this.units.forEach((u) => {
        u.moving = u.routed || u.id === this.quarry || u.id === this.pursuer
        if (u.routed && u.id !== this.quarry && u.id !== this.pursuer) {
          u.x = clamp(u.x + (u.ally ? -1 : 1) * STEP * 23, 8, 894)
          u.y = clamp(
            u.y + Math.sin(u.id * 3.7) * STEP * 6,
            GROUND_MIN,
            GROUND_MAX,
          )
        }
      })
      this.chase++
      this.effects = this.effects.filter((e) => (e.life -= STEP) > 0)
      const boss = this.units[this.quarry],
        hunter = this.units[this.pursuer]
      boss.x = Math.min(873, boss.x + STEP * 15)
      if (finishingDash !== hunter.id) {
        hunter.x += clamp(boss.x - hunter.x, -3.8, 3.8)
        hunter.y += clamp(boss.y - hunter.y, -2, 2)
      }
      const gap = distance(boss, hunter)
      if (gap < 44) {
        this.caught = true
        if (finishingDash !== hunter.id) {
          const nx = gap ? (hunter.x - boss.x) / gap : -1,
            ny = gap ? (hunter.y - boss.y) / gap : 0
          hunter.x = clamp(boss.x + nx * 44, 8, 894)
          hunter.y = clamp(boss.y + ny * 44, GROUND_MIN, GROUND_MAX)
        }
      }
      this.separateRanks()
      if (this.chase >= 140) this.phase = 'won'
      this.record()
      return
    }
    let dt = STEP
    if (this.opening) {
      dt *= 0.35
      if (--this.opening.ticks === 0) this.opening = undefined
    }
    this.sim += dt
    this.effects = this.effects.filter((e) => (e.life -= dt) > 0)
    this.drift(dt)
    this.advanceDash(dt)
    this.fight(dt)
    this.advanceFire(dt)
    this.separateRanks()
    if (this.sim >= this.nextOpening) {
      this.opening = this.detect()
      if (this.opening) this.openings++
      this.nextOpening =
        this.sim + (this.opening ? 12 + this.rng.next() * 6 : 0.5)
    }
    if (this.strength(true) < this.own * 0.25 || this.order === '撤退')
      this.phase = 'lost'
    else if (
      this.strength(false) < this.enemy * 0.35 ||
      this.units.filter((u) => !u.ally && u.id < 9 && u.routed).length >= 2
    ) {
      this.phase = 'chase'
      this.opening = undefined
      this.quarry = 6
      const hunter = nearest(
        this.units[6],
        this.units.filter((u) => u.ally && !u.routed),
      )!
      this.pursuer = hunter.id
    } else if (this.tick >= 40 * HZ) this.phase = 'lost'
    this.record()
  }
  clip(): Clip {
    const best =
      (this.peak && this.casts.find((c) => c.tick === this.peak!.castTick)) ??
      this.casts
        .filter((c) => c.score > 0)
        .reduce<
          Cast | undefined
        >((a, c) => (!a || a.score < c.score ? c : a), undefined)
    const actor = best?.actor ?? 0,
      target = this.peak?.target ?? best?.target ?? 6,
      t = this.peak?.tick ?? best?.tick ?? Math.max(0, this.history.length - 51)
    const frames = Array.from(
      { length: 80 },
      (_, i) => this.history[clamp(t - 30 + i, 0, this.history.length - 1)],
    )
    const words = best
      ? {
          lance: '银枪斜穿敌阵，铁骑踏破重围',
          roar: '一声断喝，阵前人马尽却',
          fire: '羽扇引火，连营化作烈焰',
          strike: '挥兵突进，锋芒直指中军',
        }[best.skill]
      : '整军收阵，保存兵力再战'
    return {
      frames,
      highlight: this.peak,
      actor,
      target,
      mvp: actor,
      score: Math.min(
        100,
        Math.round(
          (this.phase === 'won' ? 54 : 25) +
            Math.min(30, (best?.score ?? 0) / 12) +
            (16 * this.survivors(true)) / Math.max(1, this.own),
        ),
      ),
      caption: this.heroes[actor].name + words + '！',
    }
  }
}
export const fireRadius = (f: Fire) => 66 + f.age * 15
export function focus(frame: Frame, actor: number, target: number): Point {
  const a = frame.units[actor],
    b = frame.units[target]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
export function technique(h: Hero) {
  return h.skill && stars(h.rating) >= 6 ? skills[h.skill] : '突阵强袭'
}
