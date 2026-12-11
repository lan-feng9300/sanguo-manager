import { LANES, adjacentLanes, type Arm, type Formation, type Lane, type Officer, type Side, type Stance } from './threeLaneBattle'
import { FLAG, GATE, LIMIT, ORDERS, POINT, SCALES, SIDES, STEP, clamp, compareCrossings, direction, fixed, opponent, outputWave, progressDecision, pushRate, type Crossing, type V3Power } from './battleEngineV3Rules'

type State = 'reserve' | 'marching' | 'frontline' | 'danger' | 'resting' | 'routed'
type Grade = 'S' | 'A' | 'B' | 'C'
type Roster = Pick<Formation, 'starters' | 'reserves' | 'lanes'>
export type V3Formation = Roster & {
  officers: readonly Officer[]
  condition?: Readonly<Record<string, { troops?: number; stamina?: number; morale?: number; will?: -8 | -4 | 0 | 4 | 8 }>>
  orders?: Partial<Record<Lane, Stance>>
  secret?: { unit: string; lane: Lane }
}
export type V3Map = {
  scale: keyof typeof SCALES
  defender?: Side
  castleDefense?: number
  terrain?: Partial<Record<Lane, Partial<Record<Arm, Grade>>>>
  marchPenalty?: Partial<Record<Lane, Partial<Record<Arm, number>>>>
  marchStaminaPerSecond?: number
  speed?: number
}
type Timed = { at: number; side: Side }
export type V3Command = Timed & (
  | { kind: 'order'; lane: Lane; order: Stance }
  | { kind: 'withdraw'; unit: string }
  | { kind: 'deploy'; unit: string; lane: Lane; replace?: string }
  | { kind: 'transfer'; unit: string; lane: Lane; flank?: boolean }
  | { kind: 'burn'; unit: string; troops: number; morale: number }
  | { kind: 'retreat' }
)
export type V3Input = {
  formation: Record<Side, V3Formation>
  map: V3Map
  seed: number
  commands?: readonly V3Command[]
  /** Swap streams along with formations for a paired mirror run. */
  mirrorNoise?: boolean
  trace?: boolean
}
type Unit = {
  officer: Officer
  side: Side
  lane: Lane
  state: State
  initial: number
  troops: number
  morale: number
  stamina: number
  will: number
  danger: number
  position: number
  flankUntil: number
  ready: number
  march?: { lane: Lane; at: number; flank: boolean }
}
type Event = {
  kind: 'depart' | 'arrive' | 'withdraw' | 'danger' | 'rout' | 'gate' | 'gate-exit' | 'abandoned' | 'flag' | 'retreat' | 'order' | 'burn' | 'rejected'
  time: number
  side: Side
  lane?: Lane
  unit?: string
  from?: Lane
  arrivesAt?: number
  flank?: boolean
  position?: number
  troops?: number
  command?: V3Command
}
type LaneFrame = {
  lane: Lane
  position: number
  end: number
  rate: number
  power: Record<Side, V3Power>
  order: Record<Side, Stance>
}
type Frame = { time: number; lanes: LaneFrame[]; units: ReturnType<typeof unitView>[] }
const pushWeight: Record<Arm, number> = { lightCavalry: 1.1, spearCavalry: 1.1, spear: 1, infantry: 1, shield: 0.95, archer: 0.35 }
const terrainWeight = { S: 0.1, A: 0, B: -0.1, C: -0.2 }
const isLive = (u: Unit) => u.state === 'frontline' || u.state === 'danger'
const occupiesSeat = (u: Unit) => isLive(u) || u.state === 'marching'
const quality = (u: Unit, key: keyof NonNullable<Officer['abilities']>) =>
  clamp(u.officer.abilities?.[key] ?? (key === 'siege' || key === 'protection' ? 60 : 70), 15, 100)

function unitView(u: Unit) {
  return { id: u.officer.id, side: u.side, lane: u.lane, state: u.state, troops: u.troops, morale: u.morale,
    stamina: u.stamina, position: u.position / POINT, arrival: u.march && u.march.at * STEP,
    destination: u.march?.lane, routedSurvivors: u.state === 'routed' ? u.troops : 0 }
}

function buildUnits(side: Side, formation: V3Formation) {
  const { starters, reserves, officers, condition, lanes } = formation
  const ids = [...starters, ...reserves]
  if (starters.length > 5 || reserves.length > 3 || new Set(ids).size !== ids.length) throw new Error('Invalid v3 formation seats')
  return ids.map((id, index): Unit => {
    const officer = officers.find((candidate) => candidate.id === id)
    if (!officer) throw new Error('Missing officer: ' + id)
    const values = condition?.[id]
    const initial = values?.troops ?? officer.maxTroops
    if (!Number.isFinite(initial) || initial <= 0 || initial > officer.maxTroops) throw new Error('Invalid v3 troop count: ' + id)
    return {
      officer, side, lane: lanes?.[index] ?? officer.lane, state: index < starters.length ? 'frontline' : 'reserve',
      initial, troops: initial, morale: clamp(values?.morale ?? 100, 0, 100), stamina: clamp(values?.stamina ?? 100, 0, 100),
      will: (values?.will ?? 0) / 100, danger: 0, position: 0, flankUntil: 0, ready: 0,
    }
  })
}

function counters(a: Arm, b: Arm) {
  const cavalry = b === 'lightCavalry' || b === 'spearCavalry'
  return a === 'spear' && cavalry || (a === 'lightCavalry' || a === 'spearCavalry') && b === 'archer'
    || a === 'archer' && b === 'spear'
}

function lanePower(own: Unit[], enemy: Unit[], lane: Lane, order: Stance, map: V3Map, castle: boolean, wave: number, tick: number) {
  const screened = own.some((u) => u.officer.arm !== 'archer')
  const enemyTroops = enemy.reduce((sum, u) => sum + u.troops, 0)
  const stance = ORDERS[order]
  const result: V3Power = { o: 0, d: 0, u: 0 }
  for (const u of own) {
    const arm = u.officer.arm
    let counterO = 0
    let counterD = 0
    for (const foe of enemy) {
      const weight = foe.troops / enemyTroops * 0.12
      if (counters(arm, foe.officer.arm)) counterO += weight
      if (counters(foe.officer.arm, arm)) counterD -= weight
      if (arm === 'shield' && foe.officer.arm === 'archer') counterD += weight
    }
    const terrain = terrainWeight[map.terrain?.[lane]?.[arm] ?? 'A'] + u.will
    const cover = arm === 'archer' ? (screened ? 0.1 : enemyTroops ? -0.2 : 0) : 0
    const fatigue = u.stamina >= 30 ? 0.75 + 0.25 * (u.stamina - 30) / 70 : 0.55 + 0.20 * u.stamina / 30
    const mass = u.troops * fatigue * (0.65 + 0.35 * u.morale / 100)
    const o = quality(u, 'siege') / 60
    const d = quality(u, 'protection') / 60
    result.o += mass * o * clamp(1 + terrain + cover + counterO, 0.78, 1.22) * stance.o * wave * (u.flankUntil > tick ? 1.2 : 1)
    result.d += mass * d * clamp(1 + terrain + counterD + (castle ? map.castleDefense ?? 0 : 0), 0.78, 1.22) * stance.d
    result.u += mass * (o + d) / 2 * pushWeight[arm] * clamp(1 + terrain, 0.78, 1.22) * stance.u
  }
  return result
}

export function simulateBattleV3(input: V3Input) {
  const { map, seed } = input
  const defender = map.defender ?? 'wei'
  const scale = SCALES[map.scale]
  const speed = map.speed ?? 12
  if (!scale || !Number.isFinite(speed) || speed <= 0) throw new Error('Invalid v3 map scale or speed')
  const commands = (input.commands ?? []).map((command) => {
    if (!Number.isFinite(command.at) || command.at < 0 || command.at > (LIMIT - 1) * STEP) throw new Error('Command outside battle clock')
    return { command, tick: Math.ceil(command.at / STEP) }
  }).sort((a, b) => a.tick - b.tick)
  let nextCommand = 0
  const units = SIDES.flatMap((side) => buildUnits(side, input.formation[side]))
  const orders = {
    shu: { top: 'push', mid: 'push', bot: 'push', ...input.formation.shu.orders },
    wei: { top: 'push', mid: 'push', bot: 'push', ...input.formation.wei.orders },
  } satisfies Record<Side, Record<Lane, Stance>>
  const positions = { top: 0, mid: 0, bot: 0 }
  const events: Event[] = []
  const trace: Frame[] = []
  let opening: LaneFrame[] = []
  let tick = 0

  function removeAbandoned(at: number) {
    for (const lane of LANES) {
      const x = positions[lane]
      if (!x) continue
      const side = x > 0 ? 'shu' : 'wei'
      if (units.some((u) => u.side === side && u.lane === lane && isLive(u))) continue
      positions[lane] = 0
      events.push({ kind: 'abandoned', time: at, lane, side, position: x / POINT })
    }
  }

  function dispatch(u: Unit, lane: Lane, flank: boolean) {
    const from = isLive(u) ? u.lane : undefined
    const seconds = 3.6 - (quality(u, 'mobility') - 15) / 85 * 1.2
    const travel = Math.ceil(seconds * (map.marchPenalty?.[lane]?.[u.officer.arm] ?? 1) / STEP)
    u.state = 'marching'
    u.danger = 0
    u.flankUntil = 0
    u.march = { lane, at: tick + Math.max(1, travel), flank }
    events.push({ kind: 'depart', time: tick * STEP, side: u.side, unit: u.officer.id, lane, from, arrivesAt: u.march.at * STEP, flank })
  }

  function withdraw(u: Unit) {
    u.state = 'resting'
    u.march = undefined
    u.ready = tick + 12
    u.danger = 0
    events.push({ kind: 'withdraw', time: tick * STEP, side: u.side, lane: u.lane, unit: u.officer.id, troops: u.troops })
  }

  for (const side of SIDES) {
    const secret = input.formation[side].secret
    if (!secret) continue
    const unit = units.find((u) => u.side === side && u.officer.id === secret.unit && isLive(u))
    if (!unit) throw new Error('Secret march requires a starter')
    dispatch(unit, secret.lane, true)
  }

  function apply(command: Exclude<V3Command, { kind: 'retreat' }>) {
    const { side } = command
    if (command.kind === 'order') {
      orders[side][command.lane] = command.order
      events.push({ kind: 'order', time: tick * STEP, side, lane: command.lane, command })
      return true
    }
    const u = units.find((candidate) => candidate.side === side && candidate.officer.id === command.unit)
    if (!u) return false
    if (command.kind === 'burn') {
      if (!occupiesSeat(u) || !Number.isFinite(command.troops) || command.troops < 0
        || !Number.isFinite(command.morale) || command.morale < 0) return false
      const troops = Math.min(u.troops, command.troops)
      u.troops -= troops
      u.morale = Math.max(0, u.morale - command.morale)
      events.push({ kind: 'burn', time: tick * STEP, side, lane: u.lane, unit: u.officer.id, troops })
      if (u.troops === 0) {
        u.state = 'routed'
        u.march = undefined
        events.push({ kind: 'rout', time: tick * STEP, side, lane: u.lane, unit: u.officer.id, troops: 0 })
      }
      return true
    }
    if (command.kind === 'withdraw') {
      if (!occupiesSeat(u)) return false
      withdraw(u)
      return true
    }
    if (command.kind === 'transfer') {
      if (!isLive(u) || !adjacentLanes(u.lane).includes(command.lane)) return false
      if (command.flank && direction(side) * positions[u.lane] < GATE) return false
      dispatch(u, command.lane, !!command.flank)
      return true
    }
    if (u.state !== 'reserve' && !(u.state === 'resting' && tick >= u.ready)) return false
    const replacement = units.find((v) => v.side === side && v.officer.id === command.replace && isLive(v) && v.lane === command.lane)
    if (command.replace !== undefined && !replacement) return false
    if (!replacement && units.filter((v) => v.side === side && occupiesSeat(v)).length >= 5) return false
    if (replacement) withdraw(replacement)
    dispatch(u, command.lane, false)
    return true
  }

  function finish(branch: 'flag' | 'retreat' | 'double-retreat' | 'time' | 'disabled', time: number, winner?: Side, lane?: Lane, flagTie = false) {
    const progress = winner === undefined ? progressDecision(LANES.map((key) => positions[key]), defender) : undefined
    return {
      winner: winner ?? progress!.winner, branch, lockTime: time, lane, defenderTie: progress?.tie ?? flagTie,
      pursuitEndsAt: branch === 'flag' ? time + 8 : undefined,
      lanes: LANES.map((key) => ({ lane: key, position: positions[key] / POINT })),
      units: units.map(unitView), events: events.sort((a, b) => a.time - b.time), opening, trace,
    }
  }

  for (; tick < LIMIT; tick++) {
    const at = tick * STEP
    const batch: V3Command[] = []
    while (commands[nextCommand]?.tick === tick) batch.push(commands[nextCommand++].command)
    const retreat = new Set(batch.filter((c) => c.kind === 'retreat').map((c) => c.side))
    if (retreat.size) {
      for (const side of retreat) events.push({ kind: 'retreat', side, time: at })
      return retreat.size === 2 ? finish('double-retreat', at) : finish('retreat', at, opponent([...retreat][0]))
    }

    for (const command of batch) {
      if (command.kind !== 'retreat' && !apply(command)) events.push({ kind: 'rejected', side: command.side, time: at, command })
    }
    removeAbandoned(at)
    for (const u of units) {
      if (u.state === 'marching' && u.march?.at === tick) {
        const march = u.march
        u.state = 'frontline'
        u.lane = march.lane
        const front = positions[u.lane]
        // Reinforcements approach the held line. At a threatened gate, defenders
        // enter through their own gate mouth before joining this beat's gate fight.
        u.position = direction(u.side) * front <= -GATE ? -direction(u.side) * GATE : front
        u.flankUntil = march.flank ? tick + 32 : 0
        u.march = undefined
        events.push({ kind: 'arrive', time: at, side: u.side, lane: u.lane, unit: u.officer.id, position: u.position / POINT, flank: march.flank })
      }
    }
    if (nextCommand === commands.length && units.every((u) => u.state === 'routed')) return finish('disabled', at)
    for (const u of units) {
      if (u.state === 'marching') u.stamina = Math.max(0, u.stamina - (map.marchStaminaPerSecond ?? 0) * STEP)
      if (u.state === 'resting' && tick >= u.ready) {
        u.stamina = Math.min(100, u.stamina + 5 * STEP)
        u.morale = Math.min(100, u.morale + 6 * STEP)
      }
    }

    const frames: LaneFrame[] = []
    const crossings: (Crossing & { lane: Lane })[] = []
    for (const lane of LANES) {
      const start = positions[lane]
      const live = units.filter((u) => u.lane === lane && isLive(u))
      const groups = { shu: live.filter((u) => u.side === 'shu'), wei: live.filter((u) => u.side === 'wei') }
      const order = { shu: orders.shu[lane], wei: orders.wei[lane] }
      const powerOf = (side: Side, stream: number) => lanePower(groups[side], groups[opponent(side)], lane, order[side], map,
        side === defender && direction(side) * start <= -GATE, outputWave(seed, tick, LANES.indexOf(lane), stream ^ Number(!!input.mirrorNoise)), tick)
      const power = { shu: powerOf('shu', 0), wei: powerOf('wei', 1) }
      const rate = pushRate(power.shu, power.wei, order, scale, speed)
      const advance = fixed(rate * STEP)
      const end = start + advance
      positions[lane] = clamp(end, -FLAG, FLAG)
      frames.push({ lane, position: start / POINT, end: positions[lane] / POINT, rate, power, order })

      for (const side of SIDES) {
        const enemy = opponent(side)
        const engaged = power[enemy].o > 0 && power[side].d > 0
        const ratio = engaged ? (power[enemy].o / power[side].d) ** 0.8 : 0
        const lossFraction = engaged ? clamp(0.0125 * ratio, 0.004, 0.045) * STEP : 0
        const flank = groups[enemy].some((u) => u.flankUntil > tick)
        for (const u of groups[side]) {
          u.position = positions[lane]
          // Equal exposure gives exact troop-proportional allocation with no overflow.
          u.troops *= 1 - lossFraction
          if (engaged) {
            u.morale = Math.max(0, u.morale - (clamp(1.05 * ratio * 70 / Math.max(quality(u, 'composure'), 20), 0.35, 5.5) + (flank ? 2 : 0)) * STEP)
            u.stamina = Math.max(0, u.stamina - 1.6 * 70 / Math.max(quality(u, 'endurance'), 20) * ORDERS[order[side]].stamina * STEP)
          }
          if (u.troops < u.initial * 0.2 || u.morale < 20) {
            if (u.state === 'danger') u.danger++
            else events.push({ kind: 'danger', time: at + STEP, side, lane, unit: u.officer.id, troops: u.troops })
            u.state = 'danger'
            if (u.danger >= 10 || u.troops === 0) {
              u.state = 'routed'
              events.push({ kind: 'rout', time: at + STEP, side, lane, unit: u.officer.id, troops: u.troops })
            }
          } else {
            u.state = 'frontline'
            u.danger = 0
          }
        }

        const sign = direction(side)
        const holds = groups[side].some(isLive)
        if (holds && sign * start < GATE && sign * end >= GATE) {
          events.push({ kind: 'gate', time: at + STEP * (GATE - sign * start) / (sign * advance), side, lane, position: 70 * sign })
        }
        if (sign * start >= GATE && sign * end < GATE) {
          events.push({ kind: 'gate-exit', time: at + STEP * (sign * start - GATE) / (-sign * advance), side, lane, position: 70 * sign })
        }
        if (holds && sign * start < FLAG && sign * end >= FLAG) {
          crossings.push({ lane, side, distance: FLAG - sign * start, advance: sign * advance })
        }
      }
    }
    removeAbandoned(at + STEP)
    for (const frame of frames) frame.end = positions[frame.lane] / POINT
    if (tick === 0) opening = frames
    if (input.trace) trace.push({ time: at, lanes: frames, units: units.map(unitView) })
    const [first, ...others] = crossings.sort((a, b) => compareCrossings(a, b, defender))
    if (first) {
      const time = at + STEP * first.distance / first.advance
      events.push({ kind: 'flag', time, lane: first.lane, side: first.side, position: direction(first.side) * 100 })
      const tie = others.some((candidate) => candidate.side !== first.side &&
        compareCrossings(first, { ...candidate, side: first.side }, defender) === 0)
      return finish('flag', time, first.side, first.lane, tie)
    }
    if (nextCommand === commands.length && units.every((u) => u.state === 'routed')) return finish('disabled', at + STEP)
  }

  return finish('time', LIMIT * STEP)
}
