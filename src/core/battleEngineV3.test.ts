import { describe, expect, it } from 'vitest'
import { simulateBattleV3, type V3Command, type V3Formation, type V3Input } from './battleEngineV3'
import { compareCrossings, fixed, progressDecision } from './battleEngineV3Rules'
import { type Arm, type Lane, type Officer, type Side } from './threeLaneBattle'

type Seat = [Lane, number, Arm?]
function formation(prefix: string, seats: Seat[], quality = 1, reserves: Seat[] = []): V3Formation {
  const officers: Officer[] = [...seats, ...reserves].map(([lane, maxTroops, arm = 'spear'], index) => ({
    id: prefix + index, name: prefix + index, side: 'shu', arm, role: 'fighter', stars: 5, maxTroops, lane,
    x: 0, offset: 0,
    abilities: { siege: quality * 60, protection: quality * 60, mobility: 70, composure: 70, endurance: 70 },
  }))
  return { officers, starters: officers.slice(0, seats.length).map((u) => u.id), reserves: officers.slice(seats.length).map((u) => u.id) }
}
const normal = (n: number): Seat[] => [['top', n], ['mid', n], ['mid', n], ['bot', n], ['bot', n]]
const setup = (shu: V3Formation, wei: V3Formation, extra: Partial<V3Input> = {}): V3Input =>
  ({ formation: { shu, wei }, seed: 1, map: { scale: 'regular' }, ...extra })
const opposite = (side: Side) => side === 'shu' ? 'wei' : 'shu'
const mirror = (input: V3Input): V3Input => ({
  ...input, formation: { shu: input.formation.wei, wei: input.formation.shu }, mirrorNoise: !input.mirrorNoise,
  commands: input.commands?.map((command) => ({ ...command, side: opposite(command.side) })),
})
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1)
type Result = ReturnType<typeof simulateBattleV3>
const metrics = (runs: Result[]) => {
  const times = runs.map((r) => r.lockTime)
  return { count: runs.length, shu: runs.filter((r) => r.winner === 'shu').length, flag: runs.filter((r) => r.branch === 'flag').length,
    timeout: runs.filter((r) => r.branch === 'time').length, min: Math.min(...times), max: Math.max(...times),
    mean: times.reduce((sum, time) => sum + time, 0) / times.length,
    lanes: runs.reduce<Partial<Record<Lane, number>>>((counts, r) => {
      if (r.lane) counts[r.lane] = (counts[r.lane] ?? 0) + 1
      return counts
    }, {}),
  }
}

const concentration = { ...formation('主攻', [['top', 700], ['mid', 1100], ['mid', 1100], ['bot', 1050], ['bot', 1050]]),
  orders: { top: 'guard' as const, bot: 'guard' as const } }
const archers = formation('守军', [['top', 1400, 'archer'], ['mid', 800], ['mid', 800], ['bot', 1000, 'archer'], ['bot', 1000, 'archer']])
const relieve = (at: number): V3Command => ({ at, side: 'wei', kind: 'transfer', unit: '守军0', lane: 'mid' })

describe('v3.3 Step 1', () => {
  it('300 个独立种子，8,000 对 2,000 五首发，强方双方换边均夺旗', () => {
    const candidate: Result[] = []
    const runs = range(300).map((seed) => {
      const input = setup(formation('强', normal(1600)), formation('弱', normal(400)), { seed })
      const a = simulateBattleV3(input)
      const b = simulateBattleV3(mirror(input))
      expect([a.winner, b.winner, a.branch, b.branch]).toEqual(['shu', 'wei', 'flag', 'flag'])
      expect(a.lockTime).toBe(b.lockTime)
      expect(a.lane).toBe(b.lane)
      candidate.push(simulateBattleV3({ ...input, map: { ...input.map, speed: 12.6 } }))
      return a
    })
    console.log('80:20 V0 12.6', metrics(candidate))
    console.log('80:20 V0 12', metrics(runs), runs[0].events.filter((event) => event.lane === 'top'), runs[0].opening.map((l) => [l.lane, l.power.shu.u, l.power.wei.u, l.rate]))
  }, 20000)

  it('128 对种子逐拍镜像，含转援；守城同分另测', () => {
    const input = setup(formation('甲', normal(1000)), archers, { trace: true, commands: [relieve(23)] })
    for (const seed of range(128)) {
      const run = { ...input, seed }
      const a = simulateBattleV3(run)
      const b = simulateBattleV3(mirror(run))
      expect(a.lockTime).toBe(b.lockTime)
      expect(a.trace.length).toBe(b.trace.length)
      expect(JSON.stringify(a.trace.map((f) => [f.time, f.lanes.map((l) => [l.position, l.end, l.rate, l.power.shu, l.power.wei]),
        f.units.map((u) => [u.id, u.troops, u.morale, u.stamina, u.position, u.state, u.arrival, u.destination]).sort()])))
        .toBe(JSON.stringify(b.trace.map((f) => [f.time, f.lanes.map((l) => [-l.position, -l.end, -l.rate, l.power.wei, l.power.shu]),
          f.units.map((u) => [u.id, u.troops, u.morale, u.stamina, -u.position, u.state, u.arrival, u.destination]).sort()])))
      const eventKey = (r: Result, swap: boolean) => r.events.map(({ kind, time, side, lane, unit, position, troops, arrivesAt, from }) =>
        JSON.stringify([kind, time, swap ? opposite(side) : side, lane, unit, swap && position !== undefined ? -position : position, troops, arrivesAt, from])).sort()
      expect(eventKey(a, false)).toEqual(eventKey(b, true))
      if (!a.defenderTie) expect(a.winner).toBe(opposite(b.winner))
    }
    const tied = setup(formation('甲', normal(1000)), formation('乙', normal(1000)))
    // Both retreat at the opening before O-only noise can affect surviving troop counts.
    const commands = (['shu', 'wei'] as const).map((side) => ({ at: 0, side, kind: 'retreat' as const }))
    expect(simulateBattleV3({ ...tied, commands })).toMatchObject({ branch: 'double-retreat', winner: 'wei', defenderTie: true })
  }, 30000)

  it('换左翼只改变一路初速，64 对种子升级同职责后胜率非降', () => {
    const base = formation('甲', normal(1000))
    const upgrade = { ...base, officers: base.officers.map((u, i) => i ? u :
      { ...u, abilities: { siege: 80, protection: 80, mobility: 80, composure: 80, endurance: 80 } }) }
    let wins = 0
    let improved = 0
    for (const seed of range(64)) {
      const enemy = formation('乙', normal(1030))
      const old = simulateBattleV3(setup(base, enemy, { seed }))
      const next = simulateBattleV3(setup(upgrade, enemy, { seed }))
      expect(old.opening.slice(1).map((lane) => lane.rate)).toEqual(next.opening.slice(1).map((lane) => lane.rate))
      expect(next.opening[0].rate).toBeGreaterThan(old.opening[0].rate)
      wins += Number(old.winner === 'shu')
      improved += Number(next.winner === 'shu')
    }
    expect(improved).toBeGreaterThanOrEqual(wins)
    console.log('upgrade', { wins, improved })
  })

  it('军令三角与双弓无死区', () => {
    const hold = { ...formation('守', [['mid', 2500]]), orders: { mid: 'guard' as const } }
    const push = formation('推', [['mid', 2500]])
    const normal = simulateBattleV3(setup(push, hold, { trace: true }))
    const assault = simulateBattleV3(setup({ ...push, orders: { mid: 'attack' } }, hold, { trace: true }))
    expect(normal.opening[1].rate).toBeCloseTo(12 * 250 / 5750, 10)
    expect(normal.trace[0].units[0].troops).toBeGreaterThan(normal.trace[0].units[1].troops)
    expect(assault.opening[1].rate).toBeCloseTo(12 * 1375 / 5750, 10)
    expect(assault.trace[99].lanes[1].end).toBeGreaterThan(50)
    const strongGuard = { ...hold, officers: formation('守', [['mid', 5000]]).officers }
    expect(simulateBattleV3(setup(strongGuard, push)).lanes[1].position).toBe(0)
    const bow = (prefix: string, q: number) => formation(prefix, [['mid', 2500, 'archer']], q)
    expect(simulateBattleV3(setup(bow('甲', 1.15), bow('乙', 1))).opening[1].rate).toBeCloseTo(0.315, 10)
  })

  it('同阵容、同种子只改回防时点，原路即时扣除，到位时才拦门', () => {
    const run = (at: number) => simulateBattleV3(setup(concentration, archers, { trace: true, commands: [relieve(at)] }))
    const early = run(32.25)
    const late = run(42.5)
    expect(early).toMatchObject({ winner: 'wei', branch: 'time', lockTime: 72 })
    expect(early.defenderTie).toBe(false)
    expect(late).toMatchObject({ winner: 'shu', branch: 'flag', lane: 'mid' })
    const before = early.trace.find((f) => f.time === 32)!
    const departure = early.trace.find((f) => f.time === 32.25)!
    const arrival = early.trace.find((f) => f.time === 35.25)!
    expect(early.events).toContainEqual(expect.objectContaining({ kind: 'arrive', unit: '守军0', position: 70, time: 35.25 }))
    expect(before.lanes[0].power.wei.u).toBeGreaterThan(0)
    expect(departure.lanes[0].power.wei).toEqual({ o: 0, d: 0, u: 0 })
    expect(departure.lanes[1].power.wei).toEqual(late.trace.find((f) => f.time === 32.25)!.lanes[1].power.wei)
    const atGate = late.trace.find((f) => f.time === 35.25)!
    expect(arrival.lanes[1].power.wei.d).toBeGreaterThan(atGate.lanes[1].power.wei.d)
    expect(arrival.lanes[1].rate).toBeLessThan(atGate.lanes[1].rate)
    expect(early.trace.some((f) => f.time > 35.25 && f.lanes[1].position >= 70 && f.lanes[1].rate < 0)).toBe(true)
    expect(atGate.lanes[1].rate).toBeGreaterThan(0)
    expect(late.events.some((event) => event.kind === 'arrive')).toBe(false)
    const allSpears = { ...archers, officers: archers.officers.map((u) => ({ ...u, arm: 'spear' as const })) }
    const counter = simulateBattleV3(setup(concentration, allSpears))
    expect(counter).toMatchObject({ winner: 'wei', branch: 'flag' })
    const candidate = [32.25, 42.5].map((at) => {
      const battle = simulateBattleV3(setup(concentration, archers, { commands: [relieve(at)], map: { scale: 'regular', speed: 12.6 } }))
      return { at, winner: battle.winner, time: battle.lockTime, branch: battle.branch }
    })
    console.log('central V0 12.6', JSON.stringify(candidate))
    console.log('central', JSON.stringify({ early: early.lanes, late: late.lockTime, events: [early.events, late.events].map((events) => events.filter((e) => ['gate', 'gate-exit', 'depart', 'arrive', 'flag', 'rout', 'abandoned'].includes(e.kind))),
      before: before.lanes[0].power.wei, departure: departure.lanes[0].power.wei,
      reversal: early.trace.find((f) => f.time > 35.25 && f.lanes[1].position >= 70 && f.lanes[1].rate < 0)?.time,
      arrival: [arrival.lanes[1].position, arrival.lanes[1].power.wei.d, arrival.lanes[1].rate],
      withoutArrival: [atGate.lanes[1].position, atGate.lanes[1].power.wei.d, atGate.lanes[1].rate],
      spears: { time: counter.lockTime, lane: counter.lane } }))
  })

  it('七千对一万复算与节奏观测', () => {
    for (const quality of [1.2, 1.6]) {
      const concentrated = setup(formation('精', normal(1400).map(([, n]) => ['mid', n]), quality), formation('众', normal(2000).map(([, n]) => ['mid', n])))
      const balanced = (n: number): Seat[] => [['top', n / 3], ['mid', n / 6], ['mid', n / 6], ['bot', n / 6], ['bot', n / 6]]
      const distributed = setup(formation('精', balanced(7000), quality), formation('众', balanced(10000)))
      const compact = range(64).map((seed) => simulateBattleV3({ ...concentrated, seed }))
      const field = range(64).map((seed) => simulateBattleV3({ ...distributed, seed }))
      expect(compact[0].opening[1].rate).toBeCloseTo(12 * (7000 * quality - 10000) / (2500 + (quality > 1.429 ? 10000 : 7000 * quality)), 10)
      expect([...compact, ...field].every((r) => r.winner === (quality === 1.2 ? 'wei' : 'shu'))).toBe(true)
      const candidate = (input: V3Input) => range(64).map((seed) => simulateBattleV3({ ...input, seed, map: { ...input.map, speed: 12.6 } }))
      console.log('7k:10k', quality, compact[0].opening[1].rate, field[0].opening[1].rate, metrics(compact), metrics(field))
      console.log('7k:10k V0 12.6', quality, JSON.stringify([metrics(candidate(concentrated)), metrics(candidate(distributed))]))
    }
  })

  it('55:45 对位反转与 7k 对 10k 实体回防，观测节奏和独立种子预测误差', () => {
    const light = normal(900).map(([lane, n]): Seat => [lane, n, 'lightCavalry'])
    const heavy = normal(1100)
    const response = (side: Side): V3Command => ({ side, at: 32, kind: 'transfer', unit: '守0', lane: 'mid' })
    const cases = [
      setup(formation('攻', heavy), formation('守', light), { commands: [response('wei')] }),
      setup(formation('攻', heavy.map(([lane, n]) => [lane, n, 'lightCavalry'])), formation('守', normal(900)), { commands: [response('wei')] }),
      setup(formation('攻', normal(1400), 1.6), formation('守', normal(2000)), { commands: [response('wei')] }),
    ]
    for (const speed of [12, 12.6]) {
      const groups = cases.map((input) => {
        const runs = (offset: number) => range(64).map((seed) => simulateBattleV3({ ...input, seed: seed + offset, map: { ...input.map, speed } }))
        const forecast = runs(100_000)
        const actual = runs(0)
        for (const battle of actual) expect(battle.events.some((e) => e.kind === 'arrive' && e.unit === '守0')).toBe(true)
        return { forecast: metrics(forecast).shu, actual: metrics(actual) }
      })
      const mae = groups.reduce((sum, group) => sum + Math.abs(group.forecast - group.actual.shu) / 64, 0) / groups.length
      expect(mae).toBeLessThanOrEqual(0.08)
      console.log('observation', speed, JSON.stringify({ groups, mae }))
    }
  })

  it('50:50 纯正面镜像满 72 秒，双方仍在阵', () => {
    const a = formation('甲', normal(1000))
    const b = formation('乙', normal(1000))
    const battle = simulateBattleV3(setup(a, b))
    expect(battle).toMatchObject({ branch: 'time', lockTime: 72 })
    for (const u of battle.units) {
      expect(u).toMatchObject({ state: 'frontline', stamina: 0 })
      expect(u.troops).toBeCloseTo(406, -1)
      expect(u.morale).toBeCloseTo(24.4, 0)
    }
  })

  it('时限用活队维持的进度，单方拍初撤退立即判负', () => {
    const input = setup(formation('甲', [['top', 4000]]), formation('乙', [['bot', 2000]]), {
      map: { scale: 'regular', speed: 3 },
      commands: [{ at: 71.75, side: 'shu', kind: 'withdraw', unit: '甲0' }],
    })
    const tiedBeforeWithdrawal = simulateBattleV3({ ...input, commands: [] })
    expect(tiedBeforeWithdrawal).toMatchObject({ branch: 'time', defenderTie: true })
    const held = simulateBattleV3(input)
    expect(held).toMatchObject({ winner: 'wei', branch: 'time', defenderTie: false })
    expect(held.lanes[0].position).toBe(0)
    expect(held.units[0]).toMatchObject({ troops: 4000, state: 'resting' })
    const retreat = simulateBattleV3({ ...input, commands: [{ at: 10, side: 'wei', kind: 'retreat' }] })
    expect(retreat).toMatchObject({ winner: 'shu', branch: 'retreat', lockTime: 10 })
    expect(retreat.pursuitEndsAt).toBeUndefined()
  })

  it('固定点同拍先后、精确同时守城以及次深与总和裁决', () => {
    const a = { side: 'shu' as const, distance: fixed(0.12), advance: fixed(0.24) }
    const b = { ...a, side: 'wei' as const, distance: fixed(0.120001) }
    expect(compareCrossings(a, b, 'wei')).toBeLessThan(0)
    expect(compareCrossings(a, { ...b, advance: fixed(0.240002) }, 'wei')).toBeGreaterThan(0)
    expect(progressDecision([60, -60, 2], 'wei')).toEqual({ winner: 'shu', tie: false })
    expect(progressDecision([60, -60, 0], 'wei')).toEqual({ winner: 'wei', tie: true })
  })

  it('空路触线正好第 72 秒优先夺旗，同拍双越线守城', () => {
    const army = formation('甲', [['mid', 700 * 347222 / 347286]])
    const empty = formation('乙', [])
    const chart = setup(army, empty, {
      map: { scale: 'regular', speed: 0.347286 / (0.25 * 0.28 * 1.25) },
      commands: [{ at: 71.75, kind: 'order', side: 'shu', lane: 'mid', order: 'attack' }],
    })
    expect(simulateBattleV3(chart)).toMatchObject({ winner: 'shu', branch: 'flag', lockTime: 72 })
    const duel = setup(formation('甲', [['top', 2000]]), formation('乙', [['bot', 2000]]))
    expect(simulateBattleV3(duel)).toMatchObject({ winner: 'wei', branch: 'flag', lane: 'bot', defenderTie: true })
    const nearTie = setup(formation('甲', [['top', 700]]), formation('乙', [['bot', 699]]))
    const faster = simulateBattleV3(nearTie)
    expect(faster).toMatchObject({ winner: 'shu', branch: 'flag', lane: 'top', defenderTie: false })
    expect(faster.lanes[2].position).toBe(-100)
  })

  it('最后攻门队同拍触线并溃散时不夺旗，较早一拍触线则锁胜', () => {
    const attacker = { ...formation('攻', [['mid', 2200]]), condition: { 攻0: { morale: 35 } } }
    const defender = formation('守', [['mid', 1000]])
    const input = setup(attacker, defender, { trace: true, map: { scale: 'regular', speed: 1 } })
    const probe = simulateBattleV3(input)
    const rout = probe.events.find((e) => e.kind === 'rout' && e.unit === '攻0')!
    const integrals = probe.trace.filter((frame) => frame.time < rout.time).map((frame) => frame.lanes[1].rate * 0.25)
    const last = integrals.pop()!
    const before = integrals.reduce((sum, rate) => sum + rate, 0)
    const run = (speed: number) => simulateBattleV3({ ...input, map: { ...input.map, speed } })
    const sameBeat = run(100 / (before + last / 2))
    const previousBeat = run(100 / (before - last / 2))
    const abandoned = sameBeat.events.find((e) => e.kind === 'abandoned' && e.side === 'shu')
    expect(abandoned).toMatchObject({ time: rout.time, position: 100 })
    expect(sameBeat.events.some((e) => e.kind === 'flag' && e.side === 'shu')).toBe(false)
    expect(previousBeat).toMatchObject({ winner: 'shu', branch: 'flag', lockTime: expect.closeTo(rout.time - 0.375, 1) })
  })

  it('侧击须先破口且实体到位，士气打击按目标队每拍最多一次', () => {
    const army = formation('甲', [['top', 1200], ['top', 1200], ['mid', 1000]])
    const enemy = formation('乙', [['mid', 1000]])
    const run = (flank: boolean) => simulateBattleV3(setup(army, enemy, { trace: true, commands: [
      { at: 5, side: 'shu', kind: 'transfer', unit: '甲0', lane: 'mid', flank: true },
      { at: 18, side: 'shu', kind: 'transfer', unit: '甲0', lane: 'mid', flank },
      { at: 18, side: 'shu', kind: 'transfer', unit: '甲1', lane: 'mid', flank },
    ] }))
    const ordinary = run(false)
    const flanking = run(true)
    expect(flanking.events.filter((e) => e.kind === 'rejected')).toHaveLength(1)
    expect(flanking.events.filter((e) => e.kind === 'arrive' && e.flank)).toHaveLength(2)
    expect(flanking.trace.find((f) => f.time === 18)!.lanes[0].power.shu.u).toBe(0)
    const arrival = flanking.trace.find((f) => f.time === 21)!
    const control = ordinary.trace.find((f) => f.time === 21)!
    const defense = arrival.lanes[1].power.wei.d
    const extraOutputMorale = 1.05 * 0.25 * ((arrival.lanes[1].power.shu.o / defense) ** 0.8 - (control.lanes[1].power.shu.o / defense) ** 0.8)
    expect(control.units.find((u) => u.id === '乙0')!.morale - arrival.units.find((u) => u.id === '乙0')!.morale - extraOutputMorale).toBeCloseTo(0.5, 10)
  })

  it('换防原子占席，撤回休整和从未出战的后营独立存放', () => {
    const starters = normal(1000)
    const ours = formation('甲', starters, 1, [['mid', 900], ['bot', 800]])
    const input = setup(ours, formation('乙', normal(1000)), {
      trace: true, commands: [
        { at: 5, side: 'shu', kind: 'deploy', unit: '甲5', lane: 'mid' },
        { at: 5, side: 'shu', kind: 'deploy', unit: '甲5', lane: 'mid', replace: '甲1' },
        { at: 6, side: 'shu', kind: 'order', lane: 'mid', order: 'guard' },
      ],
    })
    const battle = simulateBattleV3(input)
    const replacement = battle.trace.find((f) => f.time === 5)!
    expect(battle.events.filter((e) => e.kind === 'rejected')).toHaveLength(1)
    expect(replacement.units.find((u) => u.id === '甲1')?.state).toBe('resting')
    expect(replacement.units.find((u) => u.id === '甲5')?.state).toBe('marching')
    const arrival = battle.trace.find((f) => f.time === 8)!
    expect(arrival.lanes[1].order.shu).toBe('guard')
    expect(arrival.lanes[1].rate).toBeLessThanOrEqual(0)
    expect(arrival.units.find((u) => u.id === '甲5')?.state).toBe('frontline')
    expect(battle.units.find((u) => u.id === '甲6')).toMatchObject({ state: 'reserve', troops: 800, stamina: 100, morale: 100 })
  })

  it('撤出接近 +99 的原队，在途接应从实际到位处继续推进，余兵独立保留', () => {
    const input = setup(formation('甲', [['mid', 2000]], 1, [['mid', 2000]]), formation('乙', []), {
      trace: true, commands: [
        { at: 23.5, side: 'shu', kind: 'withdraw', unit: '甲0' },
        { at: 23.5, side: 'shu', kind: 'deploy', unit: '甲1', lane: 'mid' },
      ],
    })
    const r = simulateBattleV3(input)
    expect(r.events).toContainEqual(expect.objectContaining({ kind: 'abandoned', position: expect.closeTo(98.7, 5) }))
    expect(r.events).toContainEqual(expect.objectContaining({ kind: 'arrive', unit: '甲1', position: 0 }))
    const departure = r.trace.find((f) => f.time === 23.5)!
    expect(departure.lanes[1].power.shu.u).toBe(0)
    expect(departure.units.map((u) => u.state)).toEqual(['resting', 'marching'])
    expect(r.lockTime).toBeGreaterThan(50)
    const defeat = simulateBattleV3(setup(formation('强', normal(1600)), formation('弱', normal(400))))
    expect(defeat.units.some((u) => u.state === 'routed' && u.routedSurvivors > 0 && u.routedSurvivors < 400)).toBe(true)
  })
})
