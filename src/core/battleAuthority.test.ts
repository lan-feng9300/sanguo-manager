import { describe, expect, it } from 'vitest'
import { POINT } from './battleEngineV3Rules'
import { Campaign } from './campaign'
import { friendlyOpening, FORECAST_SEEDS, estimateWinRate } from './battleForecast'
import { completeCamp } from './campFormation'
import { publicForecastInput } from './opponentIntel'
import { estimateScoutRange } from './scoutForecast'
import { EXPEDITION_SEED, ThreeLaneBattle, campGate, onField, type BattleSetup, type Officer, type Side } from './threeLaneBattle'

const setup: Omit<BattleSetup, 'officers'> = {
  city: '演武', enemyName: '魏', morale: 100,
  advisor: { id: 'liang', name: '诸葛亮', strategy: 82 },
  objective: { scale: 'small', defender: 'wei', castleDefense: 0 },
}

function officer(id: string, side: Side, x: number, options: Partial<Officer> = {}): Officer {
  return { id, name: id, side, x, offset: 0, lane: 'mid', stars: 4,
    role: 'fighter', arm: 'infantry', maxTroops: 1000, openingOrder: 'guard', ...options }
}

function quietMatch(relief = false) {
  const officers = [officer('守将', 'shu', -2), officer('后军', 'shu', -8), officer('对手', 'wei', 2)]
  const battle = new ThreeLaneBattle(EXPEDITION_SEED, {
    starters: ['守将'], reserves: ['后军'], lanes: ['mid'], rules: 'manager',
    relief: relief ? { seat: 0, lane: 'mid' } : undefined,
  }, {}, { ...setup, officers })
  for (const unit of battle.squads) {
    unit.nextAttack = unit.nextSkill = Infinity
    if (unit.state === 'frontline') unit.x = unit.side === 'shu' ? -2 : 2
  }
  battle.setOrder('mid', 'guard')
  return battle
}

function to(battle: ThreeLaneBattle, seconds: number) {
  while (!battle.winner && battle.elapsed < seconds) battle.step()
}

describe('正常入口的会战状态', () => {
  it.each(['shu', 'wei'] as const)('%s 并排同速按固定优先级恢复纵队，调换更新顺序也不互卡', (side) => {
    for (const ids of [['a', 'b'], ['b', 'a']]) {
      const officers = ids.map(id => officer(id, side, 0, { openingOrder: 'push' }))
      const battle = new ThreeLaneBattle(7, { starters: ids, reserves: [], rules: 'manager' }, {}, { ...setup, officers })
      const sign = side === 'shu' ? 1 : -1
      for (const unit of battle.squads) Object.assign(unit, { x: 0, z: 0, offset: 0, lane: 'mid' })
      to(battle, 0.5)
      expect(battle.unit('a')!.x * sign).toBeGreaterThan(0)
      expect(battle.unit('b')!.x).toBe(0)
      to(battle, 3)
      expect(battle.unit('b')!.x * sign).toBeGreaterThan(0)
      expect((battle.unit('a')!.x - battle.unit('b')!.x) * sign).toBeGreaterThanOrEqual(1.85 - 1e-8)
    }
  })

  it('宛城无人干预时，右翼接战结束后两队继续行进，实体抵门才夺旗', () => {
    const campaign = new Campaign(207, true)
    const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
    to(battle, 22)
    const [lead, follow] = ['zhang-liao', 'xu-chu'].map(id => battle.unit(id)!)
    expect(lead.x).toBe(follow.x)
    const origin = lead.x
    to(battle, 24)
    expect(follow.x).toBeLessThan(origin)
    expect(lead.x).toBeLessThan(follow.x)
    expect(battle.decision).toBeUndefined()
    to(battle, 38)
    expect(battle.decision?.objective).toMatchObject({ kind: 'flag', lane: 'bot' })
    expect(battle.decision?.objective?.gates).toContainEqual(expect.objectContaining({ lane: 'bot', side: 'wei', distance: 0 }))
  })

  it('宛城换魏延为陈到后承伤增、破阵减，右翼原有风险不变，99 与实际到门同时记入复盘', () => {
    function play(replace: boolean) {
      const campaign = new Campaign(207, true)
      campaign.formation.relief = { seat: 0, lane: 'bot' }
      if (replace) campaign.formation.starters[1] = 'chen-dao'
      const plan = campaign.planThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
      const battle = new ThreeLaneBattle(EXPEDITION_SEED, plan.formation, plan.stamina, plan.setup)
      to(battle, 43)
      const race = battle.gateStatus()
      to(battle, 80)
      const report = battle.decision!
      return { race, report, opening: friendlyOpening(plan),
        actual: estimateWinRate(plan, FORECAST_SEEDS.slice(0, 12)),
        scout: estimateScoutRange(publicForecastInput(plan)),
        rightRout: battle.events.find(event => event.kind === 'rout' && event.unitId === 'huang-zhong') }
    }
    const base = play(false), changed = play(true)
    expect(base.scout).toEqual(changed.scout)
    expect([base.actual.wins, changed.actual.wins]).toEqual([11, 0])
    expect(changed.opening[0].defense).toBeGreaterThan(base.opening[0].defense)
    expect(changed.opening[0].breach).toBeLessThan(base.opening[0].breach)
    expect(changed.opening[2]).toEqual(base.opening[2])
    expect(changed.opening[2].exposed).toEqual(['黄忠'])
    expect(changed.rightRout).toEqual(base.rightRout)
    expect(changed.race).toEqual(expect.arrayContaining([
      expect.objectContaining({ lane: 'top', side: 'shu', blocker: '曹仁' }),
      expect.objectContaining({ lane: 'bot', side: 'wei', lead: '许褚', blocker: '赵云' }),
    ]))
    expect(base.report.objective?.lane).toBe('top')
    expect(changed.report.objective?.lane).toBe('bot')
    expect(base.report.objective?.lanes[2].progress).toBe(-99)
    expect(base.report.objective?.gates?.find(({ lane }) => lane === 'bot')?.distance).toBeGreaterThan(0)
    expect(base.report.objective?.gates?.find(({ lane }) => lane === 'top')?.distance).toBe(0)
    const gates = changed.report.objective?.gates
    expect(gates?.find(({ lane }) => lane === 'top')?.distance).toBeGreaterThan(0)
    expect(gates?.find(({ lane }) => lane === 'bot')).toMatchObject({ lead: '许褚', distance: 0 })
  })

  it('后营预报使用实际出阵步数，左右翼地形不同', () => {
    function send(lane: 'top' | 'bot') {
      const campaign = new Campaign(207, true)
      const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
      const unit = battle.reserveInSeat(0)!
      to(battle, 19)
      const sentAt = battle.elapsed
      const eta = battle.arrivalEstimate(unit, lane)
      expect(battle.deployReserve(0, lane).ok).toBe(true)
      while (unit.march && battle.elapsed < 24) battle.step()
      expect(battle.elapsed - sentAt).toBeCloseTo(eta)
      expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'rally', unitId: unit.id }))
      return eta
    }
    const left = send('top'), right = send('bot')
    expect(left).toBeGreaterThan(right)
  })

  it.each([49, 51])('第 %i 秒末队离阵后仍可手动或按预案接应', (seconds) => {
    for (const automatic of [false, true]) {
      const battle = quietMatch(automatic)
      to(battle, seconds)
      expect(battle.withdraw('守将')).toBe(true)
      battle.step()
      expect(battle.decision).toBeUndefined()
      if (!automatic) {
        expect(battle.reliefWindow?.names).toContain('后军')
        expect(battle.deployReserve(0, 'mid').ok).toBe(true)
      }
      expect(battle.unit('后军')?.state).toBe('marching')
      expect(battle.objectiveLines().every((line) => !line.holders.includes('后军'))).toBe(true)
      to(battle, seconds + 4)
      expect(battle.unit('后军')?.state).toBe('frontline')
    }
  })

  it.each(['morale', 'troops'] as const)('镜像对调时相同的低 %s 触发时刻、溃退窗口和伤俘', (stat) => {
    function sample(side: Side) {
      const other = side === 'shu' ? 'wei' : 'shu'
      const officers = [officer('低士气', side, 0), officer('对手', other, 0)]
      const battle = new ThreeLaneBattle(389, {
        starters: [side === 'shu' ? '低士气' : '对手'], reserves: [], rules: 'manager',
      }, {}, { ...setup, officers })
      for (const unit of battle.squads) {
        unit.x = unit.side === 'shu' ? -3 : 3
        unit.nextAttack = unit.nextSkill = Infinity
      }
      battle.setOrder('mid', 'guard')
      const low = battle.unit('低士气')!
      low[stat] = stat === 'morale' ? 19 : 0.19 * low.maxTroops
      battle.step()
      const deadline = low.dangerUntil
      to(battle, 2.45)
      expect(onField(low)).toBe(true)
      to(battle, 2.54)
      expect(onField(low)).toBe(false)
      return { deadline, troops: low.troops, casualty: low.casualty,
        events: battle.events.filter((event) => event.kind === 'danger' || event.kind === 'rout').map((event) => event.kind) }
    }
    expect(sample('shu')).toEqual(sample('wei'))
  })

  it('两翼实际离阵后才能把中军集结成三打一', () => {
    const battle = new ThreeLaneBattle(EXPEDITION_SEED, {
      starters: ['左将', '中将', '右将'], reserves: [], lanes: ['top', 'mid', 'bot'], rules: 'manager',
    }, {}, { ...setup, officers: [
      officer('左将', 'shu', -10), officer('中将', 'shu', -10), officer('右将', 'shu', -10), officer('对手', 'wei', 10),
    ] })
    for (const unit of battle.squads) unit.nextAttack = unit.nextSkill = Infinity
    for (const lane of ['top', 'mid', 'bot'] as const) battle.setOrder(lane, 'guard')
    const ranks = () => battle.squads.filter((unit) => unit.state === 'frontline' && unit.side === 'shu').map((unit) => unit.lane)
    expect(ranks()).toEqual(['top', 'mid', 'bot'])
    to(battle, 1)
    expect(battle.transfer('左将', 'mid')).toBe(true)
    expect(battle.transfer('右将', 'mid')).toBe(true)
    expect(ranks()).toEqual(['mid'])
    expect(battle.events.filter((event) => event.kind === 'transfer')).toEqual([
      expect.objectContaining({ unitId: '左将', from: 'top', to: 'mid' }),
      expect.objectContaining({ unitId: '右将', from: 'bot', to: 'mid' }),
    ])
    to(battle, 5)
    expect(ranks()).toEqual(['mid', 'mid', 'mid'])
    expect(battle.unit('对手')).toMatchObject({ lane: 'mid', state: 'frontline' })
  })

  it('给第二支首发安排奇袭时保留第一支原令', () => {
    const battle = new ThreeLaneBattle(EXPEDITION_SEED, {
      starters: ['左将', '右将'], reserves: [], lanes: ['top', 'bot'], rules: 'manager',
      tacticalIntents: { 左将: { kind: 'raid' }, 右将: { kind: 'raid' } },
    }, {}, { ...setup, officers: [
      officer('左将', 'shu', -10, { arm: 'lightCavalry' }), officer('右将', 'shu', -10, { arm: 'lightCavalry' }), officer('对手', 'wei', 10),
    ] })
    battle.step()
    expect(battle.unit('左将')?.state).toBe('raiding')
    expect(battle.unit('右将')?.state).toBe('raiding')
  })

  it('实地转援离开原路，途中无贡献，到达后只守目的地', () => {
    const battle = quietMatch()
    const unit = battle.unit('守将')!
    to(battle, 5)
    const start = { x: unit.x, z: unit.z }
    expect(battle.transfer(unit.id, 'top')).toBe(true)
    expect(unit).toMatchObject({ ...start, state: 'marching', lane: 'top' })
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'transfer', from: 'mid', to: 'top', time: 5 }))
    to(battle, 5.5)
    expect(unit.z).toBeLessThan(start.z)
    expect(battle.objectiveLines().every((line) => !line.holders.includes(unit.id))).toBe(true)
    to(battle, 9)
    expect(unit).toMatchObject({ state: 'frontline', lane: 'top' })
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'rally', unitId: unit.id }))
  })

  it('时限只采纳已过中线的活队维持的推进', () => {
    const battle = quietMatch()
    battle.setOrder('mid', 'attack')
    to(battle, 2)
    const unit = battle.unit('守将')!
    unit.x = -4
    expect(battle.objectiveLines()).toContainEqual(expect.objectContaining({ lane: 'mid', holders: [unit.id] }))
    expect(battle.objectiveLines(true)).toContainEqual({ lane: 'mid', progress: 0, holders: [] })
    unit.x = 4
    expect(battle.objectiveLines(true)).toContainEqual(expect.objectContaining({ lane: 'mid', holders: [unit.id] }))
  })

  it('火墙警告结束后才生效，空地不造成兵损', () => {
    const fire = (hit: boolean) => {
      const battle = quietMatch()
      const enemy = battle.unit('对手')!
      expect(battle.cast('fire', hit ? enemy : { x: 20, z: 8 })).toBe(true)
      to(battle, 1.1)
      expect(enemy.troops).toBe(enemy.maxTroops)
      to(battle, 5.3)
      return battle.review().strategy
    }
    expect(fire(false)).toBe(0)
    expect(fire(true)).toBeCloseTo(172)
  })

  it('同模拟时刻的军令在两种倍率上逐事件一致，除张飞外的开局任务和部署一致', () => {
    const form = (guard: boolean, speed: 1 | 1.5) => {
      const campaign = new Campaign(207, true)
      if (guard) campaign.formation.tacticalIntents['zhang-fei'] = { kind: 'guard' }
      const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
      const starting = battle.squads.map(({ id, lane, x, z }) => ({ id, lane, x, z, order: battle.order(battle.unit(id)!) }))
      while (!battle.winner) {
        if (battle.tick === 300) battle.setOrder('mid', 'guard')
        battle.step(speed)
      }
      return { starting, decision: battle.decision, events: battle.events, review: battle.review(),
        result: campaign.settleThreeLane(), world: campaign.snapshot() }
    }
    const base = form(false, 1), guarded = form(true, 1)
    expect(guarded).toEqual(form(true, 1.5))
    expect(guarded.starting).toEqual(base.starting.map((unit) => unit.id === 'zhang-fei' ? { ...unit, order: 'guard' } : unit))
  })

  it.each([0, 1, 3])('五名首发与 %i 名后营可结算并回读', (count) => {
    const campaign = new Campaign(207, true)
    campaign.formation.reserves.fill(null, count)
    const formation = { ...completeCamp(campaign.formation)!, rules: 'manager' as const }
    const plan = campaign.planThreeLane(formation)!
    const troops = plan.origin.soldiers, grain = campaign.grain
    const battle = campaign.startThreeLane(formation)!
    expect(plan.origin.soldiers).toBe(troops - plan.committed)
    expect(campaign.grain).toBe(grain - plan.supply)
    to(battle, 81)
    expect(campaign.settleThreeLane()?.honors).toHaveLength(6 + count)
    const saved = Campaign.restore(JSON.parse(JSON.stringify(campaign.snapshot())))!
    expect(saved.result?.decision).toEqual(battle.decision)
    expect(saved.result?.honors).toHaveLength(6 + count)
  })
})

describe('空路的营门和援军取舍', () => {
  it('正式宛城只调黄忠，张辽从右翼转援，许褚直进空路', () => {
    const play = (open: boolean) => {
      const campaign = new Campaign(207, true)
      if (open) campaign.formation.lanes[4] = 'mid'
      const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
      to(battle, 20)
      return battle
    }
    const baseline = play(false), vacant = play(true)
    expect(baseline.unit('huang-zhong')?.lane).toBe('bot')
    expect(vacant.unit('huang-zhong')?.lane).toBe('mid')
    expect(baseline.unit('zhang-liao')?.lane).toBe('bot')
    expect(vacant.unit('zhang-liao')?.lane).toBe('mid')
    expect(vacant.unit('xu-chu')?.lane).toBe('bot')
    expect(vacant.events).toContainEqual(expect.objectContaining({
      kind: 'open-lane', unitId: 'zhang-liao', action: 'flank', from: 'bot', to: 'mid',
    }))
    expect(vacant.events).toContainEqual(expect.objectContaining({
      kind: 'objective', phase: 'gate', lane: 'bot', side: 'wei', holders: ['xu-chu'],
    }))
    expect(Math.abs(vacant.objectiveLines()[2].progress)).toBeGreaterThan(Math.abs(baseline.objectiveLines()[2].progress))
  })

  it.each(['near-gate', 'relief', 'guard'] as const)('空路会按营门距离和军令取舍 · %s', (mode) => {
    const battle = new ThreeLaneBattle(EXPEDITION_SEED, {
      starters: ['侧翼'], reserves: [], lanes: ['top'], rules: 'manager',
    }, {}, { ...setup, officers: [
      officer('侧翼', 'shu', 0, { lane: 'top', behavior: 'hold', openingOrder: 'push' }),
      officer('破营者', 'wei', -17, { maxTroops: 1450, openingOrder: 'push' }),
    ] })
    for (const unit of battle.squads) unit.nextAttack = unit.nextSkill = Infinity
    const progress = { top: (mode === 'near-gate' ? 94 : 24) * POINT, mid: -86 * POINT, bot: 0 }
    const scout = battle.unit('侧翼')!
    const gate = campGate('wei')
    scout.x = mode === 'near-gate' ? gate.x - 1.8 : 0
    Object.assign(battle, { progress })
    if (mode === 'guard') battle.setOrder('top', 'guard')
    battle.step()
    expect(battle.events).toContainEqual(expect.objectContaining({
      kind: 'open-lane', unitId: '侧翼', from: 'top',
      action: mode === 'relief' ? 'relief' : mode === 'guard' ? 'hold' : 'advance',
    }))
    if (mode === 'relief') {
      expect(scout).toMatchObject({ state: 'marching', lane: 'mid' })
      expect(battle.objectiveLines()[0].holders).not.toContain('侧翼')
    }
  })
})
