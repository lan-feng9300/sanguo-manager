import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { garrisonTotal } from './garrison'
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
    expect(g.source(g.cities[2])?.id).toBe('xin')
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
  it.each(['shu', 'wei'] as const)('新野围城可迎战，按 %s 的胜负结算并存读档', (winner) => {
    const campaign = new Campaign(207, true)
    const home = campaign.cities.find(({ id }) => id === 'xin')!
    for (let i = 0; i < 3; i++) expect(campaign.advanceTurn()).toBe(true)
    const attackers = campaign.siege
    expect(attackers).toBeGreaterThan(0)
    const grain = campaign.grain
    campaign.advanceTurn()
    expect(campaign.grain - grain).toBe(60)
    expect(campaign.siege).toBe(attackers)
    const formation = { ...completeCamp(campaign.formation)!, rules: 'manager' as const }
    const troops = home.soldiers
    const start = campaign.planThreeLane(formation, 'xin')!
    expect(start.setup.objective?.defender).toBe('shu')
    const battle = campaign.startThreeLane(formation, 'xin')!
    expect(home.soldiers).toBe(troops - start.committed)
    expect(battle.initialStrength.wei).toBe(attackers)
    for (const unit of battle.squads) {
      if (unit.side === winner || unit.state !== 'frontline') continue
      unit.troops = 0
    }
    while (!battle.winner) battle.step()
    expect(battle.winner).toBe(winner)
    const result = campaign.settleThreeLane()!
    expect(result.defense).toBe(true)
    expect(home.soldiers).toBe(troops - start.committed + result.survivors)
    const remaining = campaign.siege
    if (winner === 'shu') expect(remaining).toBe(0)
    else expect(remaining).toBeGreaterThan(0)
    const read = Campaign.restore(JSON.parse(JSON.stringify(campaign.snapshot())))!
    expect(read.settleThreeLane()).toBe(read.result)
    while (read.result?.captive && !read.result.dealt) read.dispose('release')
    expect(read.stamp()).toBe(true)
    expect(read.stamp()).toBe(false)
    expect(read.siege).toBe(remaining)
    expect(read.cities.find(({ id }) => id === 'xin')).toMatchObject({ owner: 'shu', soldiers: home.soldiers })
  })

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

describe('正式战役的求贤、兵额和铁壁', () => {
  function reload(g: Campaign) {
    return Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
  }

  function play(g: Campaign, formation = g.formation) {
    const battle = g.startThreeLane({ ...completeCamp(formation)!, rules: 'manager' })!
    while (!battle.winner) battle.step()
    return battle
  }

  it('定向候选随种子复现，揭榜、签入和旬内刷新分别保存', () => {
    const totals = Object.fromEntries((['screen', 'ranged', 'mobile'] as const).map((focus) => {
      const arms: Record<string, number> = {}
      for (const seed of [9, 43, 207, 316, 714, 1003]) {
        const g = new Campaign(seed, true)
        const home = g.cities.find(({ id }) => id === 'xin')!
        const troopsBefore = home.soldiers
        expect(g.chooseRecruitFocus(focus)).toBe(true)
        const found = g.recruit(0)!
        const restored = reload(g)
        expect(restored.board[0]).toEqual(found)
        expect(g.roster).not.toContain(found)
        expect(home.soldiers).toBe(troopsBefore)
        expect(restored.chooseRecruitFocus('open')).toBe(false)
        expect(restored.signRecruit(0)).toBe(true)
        expect(restored.signRecruit(0)).toBe(false)
        const profile = found.army!
        if (profile.role !== 'strategist') {
          expect(restored.cities.find(({ id }) => id === 'xin')?.soldiers).toBe(troopsBefore + profile.troops)
          expect(reload(restored).campOfficer(found.id)?.army).toEqual(found.army)
        }
        for (let page = 0; page < 4; page++) {
          const slips = [0, 1, 2].map((i) => {
            const h = restored.board[i] ?? restored.recruit(i)!
            const arm = h.army?.role !== 'strategist' ? h.army?.arm : h.army.role
            expect(arm).toBeDefined()
            arms[arm!] = (arms[arm!] ?? 0) + 1
            return h.name
          })
          expect(new Set(slips).size).toBe(3)
          const before = restored.silver
          expect(restored.renew()).toBe(true)
          expect(restored.silver).toBe(before - 240)
          expect(restored.chooseRecruitFocus('open')).toBe(false)
        }
        restored.advanceTurn()
        expect(restored.chooseRecruitFocus('open')).toBe(true)
        restored.advanceTurn()
        restored.advanceTurn()
        expect(restored.opened).toEqual([false, false, false])
      }
      return [focus, arms]
    }))
    expect(totals.screen.shield + totals.screen.spear).toBeGreaterThan(36)
    expect(totals.ranged.archer).toBeGreaterThan(36)
    expect(totals.mobile.lightCavalry + totals.mobile.spearCavalry).toBeGreaterThan(36)
    expect(totals.screen.archer ?? 0).toBe(0)
    expect(totals.mobile.shield ?? 0).toBe(0)
  })

  it('连续九简低潜时，定向和保底计数一起保存到第十简', () => {
    const g = new Campaign(2983, true)
    g.chooseRecruitFocus('mobile')
    for (let page = 0; page < 3; page++) {
      for (let i = 0; i < 3; i++) expect(stars(g.recruit(i)!.cap)).toBe(5)
      expect(g.renew()).toBe(true)
    }
    const loaded = reload(g)
    expect(loaded.dry).toBe(9)
    expect(loaded.recruitFocus).toBe('mobile')
    expect(stars(loaded.recruit(0)!.cap)).toBeGreaterThanOrEqual(6)
    expect(loaded.dry).toBe(0)
  })

  it('宛城战败后立即再攻保持余兵，三旬内补员逐笔入账，保存和重复结算不增兵', () => {
    const g = new Campaign(207, true)
    g.formation.lanes[4] = 'mid'
    const first = play(g)
    expect(first.winner).toBe('wei')
    const wan = g.cities.find(({ id }) => id === 'wan')!
    const origin = g.source(wan)!
    const result = g.settleThreeLane()!
    const ledger = g.garrisonOf(wan)!
    expect(ledger.units['cao-ren'].troops).toBeLessThan(700)
    expect(ledger.units['xu-chu'].troops).toBe(1070)
    const settled = [origin.soldiers, wan.soldiers]
    expect(g.settleThreeLane()).toBe(result)
    expect([origin.soldiers, wan.soldiers]).toEqual(settled)
    expect(g.stamp()).toBe(true)
    expect(g.stamp()).toBe(false)

    const immediate = reload(g), city = immediate.cities.find(({ id }) => id === 'wan')!
    expect(immediate.campOfficer('guan-yu')?.captured).toBe(true)
    immediate.formation.starters[2] = 'zhou'
    const deployedAgain = immediate.planThreeLane({ ...completeCamp(immediate.formation)!, rules: 'manager' })!
    expect(deployedAgain.setup.officers.find(({ id }) => id === 'cao-ren')?.maxTroops).toBe(ledger.units['cao-ren'].troops)
    const originalSnapshot = structuredClone(g.snapshot())
    const oldState: Partial<typeof originalSnapshot.state> = originalSnapshot.state
    delete oldState.garrisons
    const migrated = Campaign.restore(originalSnapshot)!
    expect(migrated.garrisonOf(migrated.cities.find(({ id }) => id === 'wan')!)?.units).toEqual(ledger.units)

    const before = city.soldiers
    const friendlyBefore = immediate.cities.find(({ id }) => id === 'xin')!.soldiers
    for (let i = 0; i < 3; i++) {
      immediate.advanceTurn()
      expect(garrisonTotal(immediate.garrisonOf(city)!)).toBe(city.soldiers)
    }
    const arrivals = immediate.troopMovements.filter((move) => move.kind === 'arrival' && move.to === '宛城')
    expect(arrivals.map(({ from, troops }) => [from, troops])).toEqual([['许昌', 240], ['洛阳', 240]])
    expect(city.soldiers - before).toBe(arrivals.reduce((sum, { troops }) => sum + troops, 0))
    expect(immediate.cities.find(({ id }) => id === 'xin')?.soldiers).toBe(friendlyBefore)
    expect(immediate.troopMovements.some(({ from }) => from === '新野未编城兵')).toBe(true)
    expect(reload(immediate).garrisonOf(city)).toEqual(immediate.garrisonOf(city))
  })

  it('同一盾将训练后须完成职责才习得铁壁，并在下一场实际减伤', () => {
    const trained = new Campaign(207, true)
    const dao = trained.campOfficer('chen-dao')!
    expect(trained.ironWallStatus(dao)).toMatchObject({ protection: 85 })
    expect(trained.trainBattle(dao.id, 'protection')).toBe(true)
    expect(trained.ironWallStatus(dao)).toMatchObject({ protection: 85 })
    for (let i = 0; i < 3; i++) trained.advanceTurn()
    expect(trained.ironWallStatus(dao)).toMatchObject({ protection: 91.8, progress: { coveredRounds: 0, impacts: 0 } })
    const variants = (['top', 'bot'] as const).map((lane) => {
      const game = reload(trained)
      game.formation.starters[3] = 'chen-dao'
      game.formation.lanes[3] = lane
      game.formation.reserves = [null, null, null]
      const battle = play(game)
      expect(battle.events.some((event) => event.kind === 'shield' && event.unitId === 'chen-dao')).toBe(false)
      const result = game.settleThreeLane()!
      const honor = result.honors?.find(({ officer }) => officer.id === 'chen-dao')!
      expect(game.settleThreeLane()).toBe(result)
      const row = result.statistics?.units.find(({ id }) => id === 'chen-dao')!
      expect(row.deployed).toBe(true)
      if (lane === 'top') {
        expect(row.numbers.protected).toBe(0)
        expect(row.numbers.impactTaken ?? 0).toBe(0)
        expect(honor.ironWall).toMatchObject({ coveredRounds: 0, impacts: 0, addedRounds: 0, addedImpacts: 0 })
      } else {
        expect(row.numbers.protected).toBeGreaterThanOrEqual(3)
        expect(honor.ironWall).toMatchObject({ coveredRounds: 3, impacts: 0, learned: true, addedRounds: 3, addedImpacts: 0 })
      }
      expect(game.stamp()).toBe(true)
      return reload(game)
    })

    const repeat = variants[1]
    while (repeat.campOfficer('chen-dao')!.injured || repeat.campOfficer('huang-zhong')!.injured) repeat.advanceTurn()
    repeat.formation.starters[2] = 'zhou'
    const next = play(repeat)
    const unit = next.unit('chen-dao')!
    expect(unit.ironWall).toBeGreaterThan(0)
    expect(next.events.filter((event) => event.kind === 'shield' && event.unitId === unit.id)).toHaveLength(1)
    expect(unit.numbers.shieldSaved).toBeGreaterThan(0)
    expect(variants[0].ironWallStatus(variants[0].campOfficer('chen-dao')!)).toMatchObject({ progress: { coveredRounds: 0, impacts: 0 } })
    expect(trained.ironWallStatus(trained.campOfficer('dian-wei')!)).toMatchObject({ kind: 'native', level: 1 })
    expect(trained.ironWallStatus(trained.campOfficer('huang-zhong')!)).toBeUndefined()
  })

  it('守将重伤期内留兵养伤，被俘不领补员，夺城时旧守军只转出一次', () => {
    const g = new Campaign(207, true)
    g.advanceTurn()
    g.formation.starters[3] = 'chen-dao'
    g.formation.lanes = ['bot', 'bot', 'mid', 'top', 'bot']
    g.formation.reserves = [null, null, null]
    const battle = play(g)
    expect(battle.winner).toBe('wei')
    const city = g.cities.find(({ id }) => id === 'wan')!
    const result = g.settleThreeLane()!
    const record = g.garrisonOf(city)!
    expect(record.units['cao-cao']).toMatchObject({ captured: true, troops: 0 })
    expect(record.units['xu-chu']).toMatchObject({ injuredUntil: 6 })
    expect(record.units['xu-chu'].troops).toBeGreaterThan(0)
    expect(g.defenderPlan(city, true).map(({ id }) => id)).not.toContain('xu-chu')
    expect(g.stamp()).toBe(true)
    const resumed = reload(g)
    const wan = resumed.cities.find(({ id }) => id === 'wan')!
    for (let i = 0; i < 3; i++) resumed.advanceTurn()
    expect(resumed.defenderPlan(wan, true).map(({ id }) => id)).toContain('xu-chu')
    expect(resumed.defenderPlan(wan, true).map(({ id }) => id)).not.toContain('cao-cao')
    expect(resumed.garrisonOf(wan)?.units['cao-cao']).toEqual(record.units['cao-cao'])
    expect(g.result).toBe(result)

    const conquer = new Campaign(207, true)
    conquer.formation.relief = { seat: 0, lane: 'bot' }
    expect(play(conquer).winner).toBe('shu')
    const won = conquer.settleThreeLane()!
    const target = conquer.target!
    const remaining = target.soldiers
    expect(conquer.stamp()).toBe(true)
    expect(target.soldiers).toBe(won.survivors)
    expect(conquer.garrisonOf(target)).toBeUndefined()
    expect(conquer.stamp()).toBe(false)
    expect(conquer.troopMovements.filter(({ from, troops, kind }) =>
      from === target.name && troops === remaining && kind === 'arrival')).toHaveLength(1)
  })
})
