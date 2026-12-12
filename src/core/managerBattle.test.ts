import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { estimateWinRate, matchup } from './battleForecast'
import { ThreeLaneBattle, type BattleEvent, type Formation, type Lane } from './threeLaneBattle'

function run(battle: ThreeLaneBattle, command?: (game: ThreeLaneBattle) => void) {
  while (!battle.winner) {
    command?.(battle)
    battle.step()
    battle.events.length = 0
  }
  return battle.review()
}

function formation(game: Campaign, changes?: Partial<Formation>): Formation {
  return { ...completeCamp(game.formation)!, rules: 'manager', ...changes }
}

function previousRules(game: Campaign, changes?: Partial<Formation>) {
  const plan = game.planThreeLane(formation(game, changes))!
  return new ThreeLaneBattle(316, plan.formation, plan.stamina, { ...plan.setup, objective: undefined })
}

describe('经理人三路比赛', () => {
  it('后阵遇到近战且失去屏护才报险，告警早于侧击锁定', () => {
    const game = new Campaign(207, true)
    const solo = previousRules(game)
    while (solo.elapsed < 4) {
      solo.step()
      expect(solo.rearThreats()).toEqual([])
    }

    const paired = new Campaign(207, true)
    const battle = previousRules(paired, { lanes: ['top', 'bot', 'mid', 'mid', 'bot'] })
    while (battle.elapsed < 16) battle.step()
    expect(battle.rearThreats()).toEqual([])
    while (battle.elapsed < 34) battle.step()
    expect(battle.rearThreats()).toEqual([expect.objectContaining({ rear: battle.unit('huang-zhong'), urgent: true })])
    expect(battle.cavalryFlanks()).toEqual([])
    expect(battle.deployReserve(0, 'bot', 'huang-zhong').ok).toBe(true)
    expect(battle.events).toContainEqual({ kind: 'relieve', unitId: 'zhao-yun', outgoingId: 'huang-zhong', lane: 'bot' })
    expect(battle.rearThreats()).toEqual([])
    while (battle.elapsed < 39.5) battle.step()
    expect(battle.unit('zhao-yun')).toMatchObject({ state: 'frontline', lane: 'bot' })
    expect(battle.unit('huang-zhong')!.state).toBe('resting')
    expect(battle.unit('huang-zhong')!.casualty).toBeUndefined()
    expect(battle.events.filter((event) => event.kind === 'flank' && event.targetId === 'dian-wei')).toEqual([])
  })

  it('交代侧击实落时的士气，撤走目标即清除当前锁定', () => {
    function openRight() {
      const game = new Campaign(207, true)
      const battle = previousRules(game, { lanes: ['top', 'bot', 'mid', 'mid', 'bot'] })
      while (battle.elapsed < 36.3) battle.step()
      return battle
    }
    const battle = openRight()
    expect(battle.cavalryFlanks().map(({ rider, target }) => [rider.id, target.id])).toEqual([
      ['zhang-liao', 'dian-wei'], ['yu-jin', 'dian-wei'],
    ])
    while (battle.elapsed < 39.5) battle.step()
    const hits = battle.events.filter((event): event is Extract<BattleEvent, { kind: 'flank' }> =>
      event.kind === 'flank' && event.targetId === 'dian-wei')
    expect(hits.map(({ unitId, from, to, moraleBefore, moraleAfter }) =>
      [unitId, from, to, moraleBefore, Math.round(moraleAfter)])).toEqual([
      ['yu-jin', 'bot', 'mid', 79, 35], ['zhang-liao', 'bot', 'mid', 35, 0],
    ])
    expect(battle.unit('dian-wei')!.state).toBe('frontline')
    while (battle.elapsed < 42) battle.step()
    expect(battle.unit('dian-wei')!.state).toBe('routed')

    const recalled = openRight()
    expect(recalled.withdraw('dian-wei')).toBe(true)
    expect(recalled.cavalryFlanks().some(({ target }) => target.id === 'dian-wei')).toBe(false)
    while (recalled.elapsed < 39.5) recalled.step()
    expect(recalled.events.some((event) => event.kind === 'flank' && event.targetId === 'dian-wei')).toBe(false)
  })

  it('有效护弓按齐射去重，两队的战果都能追到同一路和实际搭档', () => {
    const campaign = new Campaign(207, true)
    const solo = new Campaign(207, true)
    const soloReview = run(solo.startThreeLane(formation(solo))!)
    const team = formation(campaign, { lanes: ['top', 'bot', 'mid', 'mid', 'bot'] })
    const battle = campaign.startThreeLane(team)!
    const review = run(battle)
    const bow = review.units.find(({ id }) => id === 'huang-zhong')!
    const front = review.units.find(({ id }) => id === 'wei-yan')!
    const pairing = review.covers.filter(({ archer }) => archer === bow.id)
    expect(bow.numbers.effective).toBeGreaterThan(soloReview.units.find(({ id }) => id === bow.id)!.numbers.effective)
    expect(bow.numbers.effective).toBeLessThanOrEqual(bow.numbers.rounds)
    expect(pairing).toEqual([expect.objectContaining({ guard: front.id, archer: bow.id, lane: 'bot' })])
    expect(pairing[0].rounds).toBeGreaterThan(0)
    expect(front.lanes.bot?.protected).toBe(pairing[0].rounds)
    expect(bow.numbers.covered).toBe(pairing[0].rounds)
    expect(review.facts).toContainEqual(expect.objectContaining({ kind: 'cover', actor: front.id, target: bow.id, lane: 'bot' }))
    const result = campaign.settleThreeLane()!
    expect(result.honors?.find(({ officer }) => officer.id === front.id)?.practice).toEqual({ ability: 'protection', amount: 0.7 })
    expect(Campaign.restore(JSON.parse(JSON.stringify(campaign.snapshot())))?.result?.statistics).toEqual(review)
  })

  it('相同兵种、阵型和火墙指令下，周仓护弓、魏延侧击，固守压住魏延的追击', () => {
    function compare(partner: string, guard = false) {
      const game = new Campaign(207, true)
      const lanes: Lane[] = ['bot', 'mid', 'top', 'bot', 'bot']
      const team = formation(game, { starters: ['zhang-fei', 'dian-wei', 'guan-yu', partner, 'huang-zhong'], lanes })
      const battle = game.startThreeLane(team)!
      const facts = run(battle, (b) => {
        if (b.tick === 360) expect(b.cast('fire', b.unit('xu-chu')!)).toBe(true)
        if (guard && b.tick === 630) b.setOrder('bot', 'guard')
      }).facts.filter(({ actor }) => actor === partner)
      return { officer: battle.unit(partner)!, facts }
    }
    const steady = compare('zhou'), aggressive = compare('wei-yan'), ordered = compare('wei-yan', true)
    expect(steady.officer).toMatchObject({ arm: 'infantry', behavior: 'hold', flankHits: 0 })
    expect(aggressive.officer).toMatchObject({ arm: 'infantry', behavior: 'press' })
    expect(aggressive.officer.flankHits).toBeGreaterThan(0)
    expect(steady.facts).toContainEqual(expect.objectContaining({ kind: 'hold', target: 'huang-zhong' }))
    expect(ordered.officer.flankHits).toBe(0)
    expect(ordered.facts).toContainEqual(expect.objectContaining({ kind: 'halt' }))
  })

  it('特训扣银、当旬留营，回读归队后以新防护值应战', () => {
    const original = new Campaign(207, true)
    const team = formation(original, { starters: ['zhang-fei', 'chen-dao', 'guan-yu', 'dian-wei', 'huang-zhong'],
      lanes: ['top', 'bot', 'mid', 'mid', 'bot'] })
    const control = Campaign.restore(JSON.parse(JSON.stringify(original.snapshot())))!
    const chen = original.campOfficer('chen-dao')!
    expect(original.trainBattle(chen.id, 'protection')).toBe(true)
    expect(original.silver).toBe(control.silver - 110)
    expect(original.planThreeLane(team)).toBeUndefined()
    const trained = Campaign.restore(JSON.parse(JSON.stringify(original.snapshot())))!
    expect(trained.planThreeLane(team)).toBeUndefined()
    for (const game of [control, trained]) for (let i = 0; i < 3; i++) expect(game.advanceTurn()).toBe(true)
    const controlPlan = control.planThreeLane(team)!, trainedPlan = trained.planThreeLane(team)!
    expect(matchup(trainedPlan).shu.power.defense).toBeGreaterThan(matchup(controlPlan).shu.power.defense)
    const [before, after] = [control, trained].map((game) => {
      const battle = game.startThreeLane(team)!
      const unit = battle.unit(chen.id)!
      while (unit.numbers.taken === 0 && battle.elapsed < 15) battle.step()
      return { unit, time: battle.elapsed }
    })
    expect(after.time).toBe(before.time)
    expect(after.unit.numbers.taken).toBeLessThan(before.unit.numbers.taken)
  })

  it('胜率用可复现的固定试验数，重排首发改变同一组种子的对照结果', () => {
    const game = new Campaign(207, true)
    const solo = estimateWinRate(game.planThreeLane(formation(game))!)
    const paired = estimateWinRate(game.planThreeLane(formation(game, { lanes: ['top', 'bot', 'mid', 'mid', 'bot'] }))!)
    expect(paired.rounds).toBe(32)
    expect(paired.rounds).toBe(solo.rounds)
    expect(estimateWinRate(game.planThreeLane(formation(game, { lanes: ['top', 'bot', 'mid', 'mid', 'bot'] }))!)).toEqual(paired)
    expect(paired.wins).not.toBe(solo.wins)
  })
})
