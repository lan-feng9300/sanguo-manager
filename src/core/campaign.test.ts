import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { condition, stars, type City } from './model'
import { DEFAULT_FORMATION, campGate } from './threeLaneBattle'
function victory(g: Campaign) {
  const b = g.start('wan')!
  while (b.phase === 'line' || b.phase === 'chase') {
    b.advance()
    if (b.opening)
      b.cast(b.heroes.findIndex((h) => h.skill === b.opening?.skill))
  }
  expect(b.phase).toBe('won')
  return g.settle()!
}

describe('宛城三路会战结算', () => {
  it('按武将身份结算每次出阵的实际体能，留营和未施计者无评分、不成长', () => {
    const g = new Campaign(207, true)
    const unused = g.campOfficer('jiang-wei')!, advisor = g.campOfficer('liang')!
    unused.stamina = 61
    const benchRating = unused.rating, advisorRating = advisor.rating
    const draft = { ...DEFAULT_FORMATION, reserves: ['ma-chao', 'jiang-wei', 'zhao-yun'] }
    const b = g.startThreeLane(draft)!
    const fei = b.unit('zhang-fei')!, cao = b.unit('cao-cao')!
    for (const s of b.squads) s.nextAttack = s.nextSkill = Infinity
    Object.assign(fei, { x: 0, z: 0 })
    Object.assign(cao, { x: 1, z: 0 })
    b.setOrder('mid', 'attack')
    const advance = (seconds: number) => { for (let i = 0; i < seconds * 30; i++) b.step() }
    advance(4)
    fei.morale = 19
    b.step()
    expect(fei.dangerUntil).toBeDefined()
    const firstReturn = fei.stamina
    expect(b.withdraw(fei.id)).toBe(true)
    expect(b.deployReserve(2, 'mid').ok).toBe(true)
    advance(12)
    expect(fei).toMatchObject({ state: 'reserve', stamina: 100 })
    expect(b.reserveInSeat(2)).toBe(fei)
    expect(b.deployReserve(2, 'mid', 'zhao-yun').ok).toBe(true)
    advance(7)
    const secondReturn = fei.stamina
    expect(firstReturn).toBeLessThan(90)
    expect(secondReturn).toBeLessThan(100)
    expect(b.withdraw(fei.id)).toBe(true)
    advance(8)
    expect(fei.stamina).toBe(100)
    expect(unused.stamina).toBe(61)
    b.winner = 'shu'
    const result = g.settleThreeLane()!
    const feiStamina = Math.floor(firstReturn - (100 - secondReturn) + 1e-8)
    expect(g.campOfficer('fei')!.stamina).toBe(feiStamina)
    expect(result.honors?.find((h) => h.officer.id === 'fei')?.score).toBeTypeOf('number')
    for (const [officer, rating] of [[unused, benchRating], [advisor, advisorRating]] as const) {
      expect(result.honors?.find((h) => h.officer === officer)).toMatchObject({ score: null, damage: 0 })
      expect(result.engaged).not.toContain(officer.id)
      expect(result.mvp).not.toBe(officer)
      expect(officer.rating).toBe(rating)
    }
    expect(unused.stamina).toBe(61)
    expect(advisor.stamina).toBe(100)
    expect(g.stamp()).toBe(true)
    expect(unused.stamina).toBe(91)
    expect(g.campOfficer('fei')!.stamina).toBe(feiStamina)
    const loaded = Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
    expect(loaded.campOfficer('zhang-fei')!.stamina).toBe(feiStamina)
    expect(loaded.result!.honors!.find((h) => h.officer === loaded.campOfficer(unused.id))?.score).toBeNull()
  })

  it('每位武将只有一份评分，杀伤与余兵守恒，战俘及重伤写回战役', () => {
    const campaign = new Campaign(207, true)
    const city = campaign.cities.find((c) => c.id === 'wan')!
    const origin = campaign.source(city)!
    const originalGarrison = city.soldiers
    const originalMuster = origin.soldiers
    const battle = campaign.startThreeLane(DEFAULT_FORMATION)!
    expect(campaign.startThreeLane(DEFAULT_FORMATION)).toBeUndefined()
    expect(campaign.settleThreeLane()).toBeUndefined()
    expect(originalMuster - origin.soldiers).toBe(battle.strength('shu'))
    const commander = battle.unit('cao-cao')!
    for (const squad of battle.squads) {
      if (squad.side === 'wei' && squad !== commander) squad.state = 'resting'
      squad.nextAttack = Infinity
    }
    const shield = battle.unit('dian-wei')!
    shield.troops = 100
    shield.stamina = 43
    commander.x = 9
    commander.z = 0
    commander.morale = 1
    expect(battle.cast('fire', { x: 8.5, z: 0 })).toBe(true)
    let shieldFieldStamina = shield.stamina
    for (let step = 0; step < 1800 && !battle.winner; step++) {
      battle.step()
      if (shield.state !== 'resting' && shield.state !== 'reserve') shieldFieldStamina = shield.stamina
      if (battle.pursuit?.startTick === battle.tick) expect(battle.cast('fire', campGate('wei'))).toBe(true)
    }
    expect(battle.winner).toBe('shu')
    expect(battle.pursuit?.captured).toEqual([commander.id])

    const result = campaign.settleThreeLane()!
    const honors = result.honors!
    expect(honors).toHaveLength(9)
    expect(new Set(honors.map((h) => h.officer.id)).size).toBe(9)
    expect(honors.filter((h) => h.score === null)).toHaveLength(3)
    expect(honors.every((h) => h.score === null || (h.score >= 0 && h.score <= 10))).toBe(true)
    const credited = honors.reduce((sum, h) => sum + h.damage, 0)
    const remaining = battle.squads.filter((s) => s.side === 'wei').reduce((sum, s) => sum + s.troops, 0)
    expect(credited).toBeCloseTo(originalGarrison - remaining, 8)
    expect(result.survivors).toBe(honors.reduce((sum, h) => sum + (h.survivors ?? 0), 0))
    expect(campaign.settleThreeLane()).toBe(result)
    expect(campaign.stamp()).toBe(false)
    expect(campaign.dispose('recruit', [0, 2])).toBe(true)
    expect(campaign.roster.some((officer) => officer.name === commander.name)).toBe(true)
    expect(campaign.stamp()).toBe(true)
    expect(city).toMatchObject({ owner: 'shu', soldiers: result.survivors })
    const officer = campaign.roster.find((h) => h.id === shield.id)!
    expect(officer.stamina).toBe(Math.floor(shieldFieldStamina))
    expect(officer.injured).toBe(shield.casualty === 'injured' ? 3 : 0)
    expect(campaign.stamp()).toBe(false)
  })
})

describe('荆襄战役资源与养成', () => {
  it('八城开局、三旬压力与略劣兵力', () => {
    const g = new Campaign()
    expect(g.cities).toHaveLength(8)
    expect(g.holdings).toBe(1)
    expect(g.south).toBe(3)
    expect(g.source(g.cities[2]).id).toBe('xin')
    expect(g.start('jian')).toBeUndefined()
  })
  it('同种子开榜完全可复现；同一简只能收编一次，每十抽有高潜，名将不重名', () => {
    const a = new Campaign(9),
      b = new Campaign(9)
    for (let page = 0; page < 12; page++) {
      for (let i = 0; i < 3; i++) {
        const h = a.recruit(i)!
        expect(h).toEqual(b.recruit(i))
        expect(a.recruit(i)).toBeUndefined()
        expect(a.dry).toBeLessThan(10)
      }
      a.renew(false)
      b.renew(false)
    }
    expect(new Set(a.roster.map((h) => h.name)).size).toBe(a.roster.length)
  })
  it('每旬最多特训两名候补，付费、潜力上限及出战限制有效', () => {
    const g = new Campaign()
    g.recruit(0)
    g.recruit(1)
    const h = g.roster[3]
    h.cap = h.rating + 0.1
    expect(g.train('zhao', '武勇')).toBe(false)
    expect(g.train(h.id, '武勇')).toBe(true)
    expect(h.rating).toBe(h.cap)
    expect(g.train(h.id, '武勇')).toBe(false)
    expect(g.swap(0, h.id)).toBe(false)
    expect(g.train(g.roster[4].id, '统御')).toBe(true)
    expect(g.train(g.roster[5].id, '武勇')).toBe(false)
    expect(g.silver).toBe(1640)
    g.advanceTurn()
    expect(g.swap(0, h.id)).toBe(true)
    expect(g.active[0]).toBe(h)
  })
  it('真实战后扣体能，战斗旬无重复恢复，轮休回升 30；红黄线有属性惩罚', () => {
    const g = new Campaign(207),
      r = victory(g)
    expect(r.before).toBe(91.4)
    expect(stars(r.after)).toBe(7)
    const stamina = g.active[0].stamina
    expect(stamina).toBeGreaterThanOrEqual(55)
    expect(stamina).toBeLessThanOrEqual(65)
    expect(condition(stamina)).toBe(0.88)
    expect(condition(39)).toBe(0.72)
    g.settle()
    expect(g.active[0].stamina).toBe(stamina)
    g.dispose('release')
    g.stamp()
    expect(g.active[0].stamina).toBe(stamina)
    expect(g.south).toBe(2)
    g.swap(0, 'zhou')
    g.advanceTurn()
    expect(g.roster[0].stamina).toBe(stamina + 30)
  })
  it('确定性意愿、资金检查、收编与朱印结算均只执行一次', () => {
    const g = new Campaign(),
      r = victory(g),
      treasury = g.silver
    expect(g.stamp()).toBe(false)
    expect(g.dispose('recruit', [0])).toBe(false)
    expect(g.terms([0, 0, 2])).toEqual({ cost: 160, will: 87 })
    g.silver = 100
    expect(g.dispose('recruit', [0, 2])).toBe(false)
    g.silver = treasury
    expect(g.dispose('recruit', [0, 2])).toBe(true)
    expect(g.roster.filter((h) => h.name === '张绣')).toHaveLength(1)
    expect(g.silver).toBe(treasury - 160)
    expect(g.dispose('ransom')).toBe(false)
    expect(g.stamp()).toBe(true)
    expect(g.stamp()).toBe(false)
    expect(g.target!.soldiers).toBe(r.survivors)
    expect(g.holdings).toBe(2)
  })
  it.each(['release', 'ransom'] as const)('俘虏处置 %s 独立结算', (action) => {
    const g = new Campaign()
    victory(g)
    const fund = g.silver + g.reserve.local
    expect(g.dispose(action)).toBe(true)
    expect(g.silver + g.reserve.local).toBe(fund)
    expect(g.favor['张绣'] ?? 0).toBe(action === 'release' ? 15 : 0)
    expect(g.roster).toHaveLength(4)
  })
  it('两方实际从驻军拆兵行军，抵城按双方兵力战损结算', () => {
    const g = new Campaign(),
      sum = (cs: City[]) => cs.reduce((n, c) => n + c.soldiers, 0)
    const before = sum(g.cities)
    g.advanceTurn()
    expect(g.marches.map((m) => m.owner)).toEqual(['wei', 'wu'])
    expect(sum(g.cities) + g.marches.reduce((n, m) => n + m.troops, 0)).toBe(
      before,
    )
    const marches = [...g.marches]
    g.advanceTurn()
    for (const m of marches)
      expect(g.cities.find((c) => c.id === m.to)!.owner).toBe(m.owner)
    expect(sum(g.cities)).toBeLessThan(before)
    g.advanceTurn()
    expect(g.south).toBe(0)
    expect(g.advanceTurn()).toBe(false)
  })
  it('撤退保留城池与实存兵力，伤员不能被派回战场', () => {
    const g = new Campaign(),
      total = g.cities.reduce((sum, c) => sum + c.soldiers, 0),
      b = g.start('wan')!
    b.order = '撤退'
    b.advance()
    expect(g.settle()!.won).toBe(false)
    g.stamp()
    expect(g.holdings).toBe(1)
    expect(
      g.cities.reduce((sum, c) => sum + c.soldiers, 0) +
        g.marches.reduce((n, m) => n + m.troops, 0),
    ).toBe(total)
    g.active[0].injured = 2
    expect(g.start('wan')).toBeUndefined()
    g.swap(0, 'zhou')
    expect(g.start('wan')).toBeDefined()
  })
})

describe('边界与跨旬交接', () => {
  it('南下精锐从许昌驻军转入行军，再抵新野城下', () => {
    const g = new Campaign()
    const xu = g.cities.find((c) => c.id === 'xu')!
    g.advanceTurn()
    expect(xu.soldiers).toBe(3200)
    g.advanceTurn()
    const expedition = g.marches.find((m) => m.southbound)!
    expect(expedition.troops).toBe(3200)
    expect(xu.soldiers).toBe(0)
    expect(g.southStrength).toBe(3200)
    g.advanceTurn()
    expect(g.siege).toBe(expedition.troops)
    expect(g.marches.some((m) => m.southbound)).toBe(false)
  })
  it('同旬二次求贤付银，换季自然刷新，不会重复发将', () => {
    const g = new Campaign()
    for (let i = 0; i < 3; i++) g.recruit(i)
    expect(g.renew()).toBe(true)
    expect(g.silver).toBe(1560)
    g.recruit(0)
    g.advanceTurn()
    g.advanceTurn()
    g.advanceTurn()
    expect(g.opened).toEqual([false, false, false])
    expect(g.roster).toHaveLength(8)
  })
  it('放归后敌将由同阵营城池接纳，再遇时保留意愿', () => {
    const g = new Campaign()
    victory(g)
    g.dispose('release')
    g.stamp()
    const refuge = g.cities.find(
      (c) => c.owner === 'local' && c.commander === '张绣',
    )!
    expect(refuge).toBeDefined()
    expect(g.start(refuge.id)).toBeDefined()
    expect(g.terms([]).will).toBe(57)
  })
})
