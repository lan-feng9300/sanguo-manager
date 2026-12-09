import {
  GROUND_MAX,
  GROUND_MIN,
  type Frame,
  type Impact,
  type Unit,
  type Point,
} from '../core/battle'

export const CROWD = {
  poolPerUnit: 20,
  vanguard: 19,
  support: 7,
  gravity: 365,
  bounce: 0.32,
  // Horizontal speed, vertical launch speed, and maximum first-wave bodies.
  lance: { speed: 83, lift: 183, count: 22 },
  roar: { speed: 112, lift: 165, count: 23 },
  fire: { speed: 91, lift: 192, count: 21 },
  charge: { speed: 58, lift: 100, count: 3 },
  rout: { speed: 32, lift: 64, count: 2 },
} as const
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
function noise(i: number) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b)
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b)
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296
}
export interface Flight extends Point {
  eventId: number
  time: number
  vx: number
  vy: number
  vz: number
  spin: number
  burning: boolean
  drop: boolean
}
export interface Soldier {
  id: number
  squad: number
  slot: number
  phase: number
  ox: number
  oy: number
  leader: boolean
  mounted: boolean
  deployed: number
  flight?: Flight
}
export interface Pose extends Point {
  burning?: boolean
  z: number
  vx: number
  vy: number
  vz: number
  angle: number
  angularVel: number
  state: 'active' | 'airborne' | 'fallen'
  landingAge: number
  flightAge: number
  member: Soldier
}

function ground(
  unit: Unit,
  member: Soldier,
  time: number,
  anchor: Point,
): Point {
  const sign = (unit.ally ? 1 : -1) * (unit.routed ? -1 : 1)
  const stride = time * (unit.charging ? 13 : 8) + member.phase
  const scatter = unit.routed ? 9 : 1
  return {
    x: clamp(
      anchor.x + sign * member.ox + Math.sin(stride * 0.41) * scatter,
      3,
      897,
    ),
    y: clamp(
      anchor.y + member.oy + Math.cos(stride * 0.31) * scatter,
      GROUND_MIN,
      GROUND_MAX,
    ),
  }
}
// Two exact ballistic arcs. Sampling is independent of RAF cadence, pause and seek direction.
export function ballistic(member: Soldier, time: number): Pose {
  const f = member.flight!,
    age = Math.max(0, time - f.time),
    g = CROWD.gravity,
    first = (2 * f.vz) / g,
    bounced = f.vz * CROWD.bounce,
    second = (2 * bounced) / g
  const duration = first + second,
    elapsed = Math.min(age, duration),
    after = elapsed >= first
  const t = after ? elapsed - first : elapsed,
    vertical = after ? bounced : f.vz
  const fallen = age >= duration,
    dragged = Math.min(elapsed, first) + Math.max(0, elapsed - first) * 0.45
  return {
    member,
    x: clamp(f.x + f.vx * dragged, 2, 898),
    y: clamp(f.y + f.vy * dragged, GROUND_MIN, GROUND_MAX),
    z: fallen ? 0 : Math.max(0, vertical * t - (g * t * t) / 2),
    vx: fallen ? 0 : f.vx * (after ? 0.45 : 1),
    vy: fallen ? 0 : f.vy * (after ? 0.45 : 1),
    vz: fallen ? 0 : vertical - g * t,
    angle: fallen ? Math.sign(f.spin) * 1.58 : f.spin * dragged,
    angularVel: fallen ? 0 : f.spin * (after ? 0.45 : 1),
    state: fallen ? 'fallen' : 'airborne',
    landingAge: age - (fallen ? duration : first),
    flightAge: age,
  }
}
export class Crowd {
  readonly members: Soldier[] = []
  private anchors: Point[][] = []
  readonly bursts: {
    tick: number
    time: number
    origin: Point
    count: number
  }[] = []
  private firstHits = new Set<number>()
  private indexed = 0
  constructor(first: Frame) {
    for (const u of first.units)
      for (let slot = 0; slot < CROWD.poolPerUnit; slot++) {
        const id = u.id * CROWD.poolPerUnit + slot,
          jitter = noise(id + 113),
          leader = slot === 0 && (!!u.hero || u.id === 6)
        // Interleaved ranks: the first thirteen already form a complete fighting front.
        const rank = Math.floor(Math.sqrt(slot)),
          file = slot - rank * rank - rank
        const wedge = u.arm === '骑' || !!u.hero
        const ox = leader
          ? 22
          : wedge
            ? 13 - rank * 9 + (jitter - 0.5) * 4.5
            : 9 - (slot % 3) * 8.7 + jitter * 3
        const oy = leader
          ? 0
          : wedge
            ? file * 6.7 + (jitter - 0.5) * 4
            : (Math.floor(slot / 3) - 2.2) * 5.8 + (jitter - 0.5) * 3
        this.members.push({
          id,
          squad: u.id,
          slot,
          leader,
          mounted: leader || u.arm === '骑',
          phase: jitter * Math.PI * 2,
          ox,
          oy,
          deployed:
            slot < (u.id % 6 < 3 ? CROWD.vanguard : CROWD.support) && u.hp > 0
              ? 0
              : Infinity,
        })
      }
  }
  index(history: Frame[]) {
    for (; this.indexed < history.length; this.indexed++) {
      const f = history[this.indexed],
        last = this.anchors.at(-1),
        dt = f.time - (history[this.indexed - 1]?.time ?? 0)
      const anchors = f.units.map((u, i) => {
        const p = last?.[i]
        if (!p) return { x: u.x, y: u.y }
        const dx = u.x - p.x,
          dy = u.y - p.y,
          k = Math.min(1, (72 * dt) / (Math.hypot(dx, dy) || 1))
        return { x: p.x + dx * k, y: p.y + dy * k }
      })
      this.anchors.push(anchors)
      let launched = 0
      for (const e of f.impacts) {
        if (e.kind === 'cast' || e.skillType === 'strike') continue
        const isSkill = e.castTick !== undefined
        const key = e.castTick ?? -1
        const first = isSkill && !this.firstHits.has(key)
        const limit = isSkill
          ? Math.min(25 - launched, first ? CROWD[e.skillType].count : 5)
          : CROWD[e.skillType].count
        if (limit <= 0) continue
        const count = this.launch(e, f, anchors, limit)
        if (first && count > 8) {
          const { x, y } = f.units[e.target]
          this.bursts.push({
            tick: f.tick,
            time: f.time,
            origin: { x, y },
            count,
          })
        }
        if (isSkill && count) {
          this.firstHits.add(key)
          launched += count
        }
      }
      // Bring reserves out behind their own line as front-rank bodies fall.
      for (const u of f.units) {
        if (u.routed || (f.tick + u.id) % 12 !== 0) continue
        const squad = this.members.slice(
          u.id * CROWD.poolPerUnit,
          (u.id + 1) * CROWD.poolPerUnit,
        )
        const needed = Math.ceil(
          ((u.id % 6 < 3 ? CROWD.vanguard : CROWD.support) * u.hp) /
            (u.max || 1),
        )
        if (
          squad.filter((m) => m.deployed <= f.time && !m.flight).length < needed
        ) {
          const reserve = squad.find((m) => m.deployed === Infinity)
          if (reserve) reserve.deployed = f.time
        }
      }
    }
  }
  private launch(e: Impact, f: Frame, anchors: Point[], limit: number) {
    if (e.skillType === 'strike') return 0
    const tune = CROWD[e.skillType],
      side = f.units[e.target].ally
    const candidates: { m: Soldier; p: Point; rank: number }[] = []
    for (const m of this.members) {
      if (m.leader || m.flight || f.units[m.squad].ally !== side) continue
      const p = ground(f.units[m.squad], m, e.timestamp, anchors[m.squad])
      const dx = p.x - e.origin.x,
        dy = p.y - e.origin.y,
        d = Math.hypot(dx, dy)
      if (
        d > e.radius ||
        (e.skillType === 'roar' &&
          dx * e.direction.dx + dy * e.direction.dy <
            d * Math.cos((55 * Math.PI) / 180))
      )
        continue
      if (!Number.isFinite(m.deployed) && e.castTick === undefined) continue
      candidates.push({
        m,
        p,
        rank:
          (Number.isFinite(m.deployed) ? 0 : 16) +
          d * 0.45 +
          noise(m.id + e.id * 83) * 24,
      })
    }
    candidates.sort((a, b) => a.rank - b.rank)
    for (const { m, p } of candidates.slice(0, limit)) {
      const rand = noise(m.id * 137 + e.id * 47),
        amp = clamp(
          e.impulseForce /
            (e.skillType === 'charge' ? 95 : e.skillType === 'rout' ? 65 : 220),
          0.76,
          1.4,
        )
      const base = Math.atan2(e.direction.dy, e.direction.dx)
      let angle = base + (rand - 0.5) * 0.9
      if (e.skillType === 'fire' || e.skillType === 'rout')
        angle =
          Math.atan2(p.y - e.origin.y, p.x - e.origin.x) + (rand - 0.5) * 0.6
      if (e.skillType === 'lance') {
        const cross =
          (p.y - e.origin.y) * e.direction.dx -
          (p.x - e.origin.x) * e.direction.dy
        angle = base + (cross >= 0 ? 1 : -1) * (1.05 + rand * 0.65)
      }
      const speed = tune.speed * amp * (0.7 + rand * 0.55)
      m.deployed = Math.min(m.deployed, f.time)
      m.flight = {
        ...p,
        eventId: e.id,
        time: f.time,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.65,
        vz: tune.lift * amp * (0.82 + rand * 0.33),
        spin: (rand > 0.5 ? 1 : -1) * (5 + rand * 6),
        burning: e.skillType === 'fire',
        drop: m.id % 4 === 0,
      }
    }
    return Math.min(candidates.length, limit)
  }
  sample(f: Frame & { blend?: number }): Pose[] {
    const anchors = this.anchors[f.tick],
      next = this.anchors[f.tick + 1]
    const result: Pose[] = []
    for (const m of this.members) {
      if (m.deployed > f.time) continue
      if (m.flight && m.flight.time <= f.time) {
        result.push(ballistic(m, f.time))
        continue
      }
      const u = f.units[m.squad],
        base = anchors[m.squad],
        dest = next?.[m.squad]
      const anchor = m.leader
        ? u
        : dest
          ? {
              x: base.x + (dest.x - base.x) * (f.blend ?? 0),
              y: base.y + (dest.y - base.y) * (f.blend ?? 0),
            }
          : base
      const pos = ground(u, m, f.time, anchor)
      if (m.deployed > 0)
        pos.x = clamp(
          pos.x -
            (u.ally ? 1 : -1) *
              Math.max(0, 1 - (f.time - m.deployed) / 0.8) *
              22,
          3,
          897,
        )
      const fire =
        !u.ally &&
        f.fires.find(
          (fire) =>
            Math.hypot(pos.x - fire.x, pos.y - fire.y) < 66 + fire.age * 15,
        )
      if (fire) {
        const dx = pos.x - fire.x,
          dy = pos.y - fire.y,
          len = Math.hypot(dx, dy) || 1,
          r = Math.min(18, fire.age * 16)
        pos.x = clamp(pos.x + (dx / len) * r, 3, 897)
        pos.y = clamp(pos.y + (dy / len) * r, GROUND_MIN, GROUND_MAX)
      }
      result.push({
        member: m,
        ...pos,
        burning: !!fire,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        angle: 0,
        angularVel: 0,
        state: 'active',
        landingAge: -1,
        flightAge: -1,
      })
    }
    return result.sort((a, b) => a.y - b.y || a.member.id - b.member.id)
  }
}
