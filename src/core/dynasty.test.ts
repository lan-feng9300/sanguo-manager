import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { drawOfficer, enlistment, firstWin, LORDS, nextAge, openingDraw, VISITS } from './dynasty'
import { heroStars, Random, type Hero } from './model'

const fresh = () => Campaign.found(13456, '刘备', 'zhao')
const reload = (g: Campaign) => Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
const plan = (g: Campaign) => ({ ...completeCamp(g.formation)!, rules: 'manager' as const })
function fight(g: Campaign, city = 'xiang') {
  const battle = g.startThreeLane(plan(g), city)!
  expect(battle).toBeDefined()
  while (!battle.winner) {
    battle.step()
    battle.events.length = 0
  }
  return g.settleThreeLane()!
}
function identities(g: Campaign) {
  const d = g.dynasty!, r = g.result
  const people = [...g.roster, ...d.available, ...Object.values(d.stationed).flat(), d.pending,
    r?.captive, ...(r?.remainingCaptives ?? []), ...(r?.returning ?? [])].filter((h): h is Hero => !!h)
  expect(new Set(people.map(h => h.id)).size).toBe(people.length)
  expect(new Set(people.map(h => h.name)).size).toBe(people.length)
  return people
}

describe('群雄初起', () => {
  it('各诸侯从三位独立的七星中选择一位，能直接以完整编制出战', () => {
    for (const [index, lord] of Object.keys(LORDS).entries()) {
      const seed = 13456 + index
      const candidates = openingDraw(seed)
      expect(new Set(candidates.map(h => h.id)).size).toBe(3)
      expect(candidates.map(heroStars)).toEqual([7,7,7])
      const g = Campaign.found(seed, lord as keyof typeof LORDS, candidates[0].id)
      expect(g.holdings).toBe(1)
      expect(g.roster.map(heroStars)).toEqual([7,4,4,4,3,3,3,3,3,5])
      expect(identities(g).some(h => h.name === lord)).toBe(false)
      expect(g.dynasty!.available.map(h => h.id)).toEqual(expect.arrayContaining(candidates.slice(1).map(h => h.id)))
      expect(plan(g).starters).toHaveLength(5)
      expect(plan(g).reserves).toHaveLength(3)
      expect(plan(g).advisor).toBe('xu-shu')
      expect(g.planThreeLane(plan(g), 'xiang')?.committed).toBe(3540)
    }
    expect(() => Campaign.found(13456, '刘备', 'xu-shu')).toThrow()
  })

  it('实战俘将先离开原城，中途保存后可接着处理，招降仅扣一次，首克仅发一次', () => {
    let g = fresh()
    const before = identities(g).length
    const result = fight(g)
    expect(result.won).toBe(true)
    expect(identities(g)).toHaveLength(before)
    expect(g.stamp()).toBe(false)
    const h = result.captive!
    expect(h.name).toBe('文聘')
    const cash = g.silver
    g.silver = 499
    expect(g.dispose('recruit')).toBe(false)
    expect(g.silver).toBe(499)
    expect(g.dispose('ransom')).toBe(false)
    g.silver = cash
    g = reload(g)
    expect(g.captiveTerms).toMatchObject({ eligible: true, cost: 500 })
    expect(g.dispose('recruit')).toBe(true)
    expect(g.roster.at(-1)).toEqual(h)
    expect(identities(g)).toHaveLength(before)
    g = reload(g)
    let releases = 0
    while (!g.result!.dealt) {
      expect(g.dispose('release')).toBe(true)
      releases++
    }
    expect(g.dispose('release')).toBe(false)
    expect(g.dynasty!.fame).toBe(15 + 15 * releases)
    expect(g.silver).toBe(cash - 500)
    expect(g.stamp()).toBe(true)
    expect(g.dynasty!.tickets.town).toBe(1)
    expect(g.silver).toBe(cash - 500 + firstWin('xiang', '刘备').silver - 10)
    expect(g.defenderPlan(g.target!, true)).toEqual([])
    expect(identities(g)).toHaveLength(before)
    g = reload(g)
    expect(g.stamp()).toBe(false)
    expect(g.dispose('recruit')).toBe(false)
    expect(g.dynasty!.tickets.town).toBe(1)
    expect(g.dynasty!.season.recruits).toBe(1)
    expect(g.seek('town')).toBeDefined()
    expect(g.signVisit()).toBe(true)
    identities(g)
  })

  it('已首克城池和已放归人物无重复奖励，名将需同时满足银两、领地和声望', () => {
    const g = fresh(), d = g.dynasty!
    const zhao = g.roster[0]
    expect(enlistment(zhao, 100, 2500, 4).eligible).toBe(true)
    expect(enlistment(zhao, 99, 2500, 4).eligible).toBe(false)
    expect(enlistment(zhao, 100, 2500, 3).eligible).toBe(false)
    d.conquered.push('xiang')
    d.released.push(...d.stationed.xiang.map(h => h.name))
    fight(g)
    const old = g.silver
    while (!g.result!.dealt) expect(g.dispose('release')).toBe(true)
    expect(g.stamp()).toBe(true)
    expect([d.tickets.town, g.silver, d.fame]).toEqual([0, old - 10, 15])
    identities(g)
  })

  it('原阵营仍在时，放归俘将回到同阵营驻军，年龄和归属在读档后保持', () => {
    const g = fresh()
    const count = identities(g).length
    g.cities.find(c => c.id === 'wan')!.soldiers = 1250
    const result = fight(g, 'wan')
    expect(result.won).toBe(true)
    const { id, age } = result.captive!
    while (!result.dealt) expect(g.dispose('release')).toBe(true)
    expect(g.stamp()).toBe(true)
    const restored = reload(g)
    expect(identities(restored)).toHaveLength(count)
    const state = restored.dynasty!
    expect(state.available.some(h => h.id === id)).toBe(false)
    const allies = restored.cities.filter(c => c.owner === 'wei').flatMap(c => state.stationed[c.id])
    expect(allies.find(h => h.id === id)?.age).toBe(age)
  })

  it('新秀可直接换上首发，战后论功、回放阵容、存档保留同一姓名', () => {
    const g = Campaign.found(6, '孔融', 'fei')
    const h = g.seek('youth')!
    expect(h.virtual).toBe(true)
    expect(g.signVisit()).toBe(true)
    g.formation.starters[1] = h.id
    const r = fight(g)
    expect(r.honors!.find(entry => entry.officer.id === h.id)!.officer.name).toBe(h.name)
    expect(g.recentClips.length).toBeGreaterThan(0)
    for (const clip of g.recentClips) expect(clip.officers.find(o => o.id === h.id)?.name).toBe(h.name)
    expect(reload(g).campOfficer(h.id)?.name).toBe(h.name)
  })

  it('待签结果、令与保底随读档保留，人才不足时生成同品质的新秀且只标记一次', () => {
    let g = fresh()
    g.dynasty!.dry = 9
    g.dynasty!.available = []
    const h = g.seek('youth')!
    expect(heroStars(h)).toBeGreaterThanOrEqual(6)
    expect(h.virtual).toBe(true)
    expect(h.name.match(/（虚拟）/g)).toHaveLength(1)
    expect(h.age).toBeGreaterThanOrEqual(16)
    expect(h.age).toBeLessThanOrEqual(21)
    g = reload(g)
    expect(g.seek('youth')).toBeUndefined()
    expect(g.dynasty!.pending).toEqual(h)
    expect(g.dynasty!.tickets.youth).toBe(0)
    expect(g.dynasty!.dry).toBe(0)
    expect(g.signVisit()).toBe(true)
    expect(g.signVisit()).toBe(false)
    expect(reload(g).roster.at(-1)).toEqual(h)
    for (const kind of Object.keys(VISITS) as (keyof typeof VISITS)[]) {
      const d = g.dynasty!
      const rng = new Random(99)
      for (let i = 0; i < 100; i++) {
        const candidate = drawOfficer(d, kind, rng)
        expect([5,6,7]).toContain(heroStars(candidate))
        expect(d.dry).toBeLessThan(10)
      }
      d.dry = 9
      const lucky = new Random(1)
      lucky.int = () => 0
      expect(heroStars(drawOfficer(d, kind, lucky))).toBe(7)
    }
  })

  it('十旬只增一岁，含守军、待签和在野，季报保留真实参战与招募记录', () => {
    let g = fresh()
    fight(g)
    while (!g.result!.dealt) expect(g.dispose('release')).toBe(true)
    g.stamp()
    g.seek('town')
    g.signVisit()
    g.seek('youth')
    const ages = new Map(identities(g).map(h => [h.id, h.age]))
    while (g.turn < 10) expect(g.advanceTurn()).toBe(true)
    expect(g.dynasty!.review).toBeUndefined()
    g = reload(g)
    expect(g.advanceTurn()).toBe(true)
    expect(g.dynasty!.review).toMatchObject({ season: 1, battles: 1, wins: 1, signings: 1, debuts: ['姜维'] })
    expect(g.dynasty!.tickets.youth).toBe(1)
    expect(g.dynasty!.season.battles).toBe(0)
    expect(g.signVisit()).toBe(true)
    g.advanceTurn()
    for (const h of identities(reload(g))) expect(h.age).toBe(ages.get(h.id)! + 1)
  })

  it('训练与身体衰退改变能力，品质保持不变', () => {
    const g = fresh(), h = g.roster[0]
    expect(h.rating).toBe(76)
    expect(heroStars(h)).toBe(7)
    expect(g.trainBattle(h.id, 'siege')).toBe(true)
    g.advanceTurn()
    expect(h.rating).toBeGreaterThan(76)
    expect(heroStars(h)).toBe(7)
    const old = g.combatAbilities(h)
    h.age = 32
    nextAge(h)
    expect(g.combatAbilities(h).mobility).toBeLessThan(old.mobility)
    expect(g.combatAbilities(h).endurance).toBeLessThan(old.endurance)
    expect(heroStars(h)).toBe(7)
    const signed = g.seek('youth')!
    expect(heroStars(signed)).toBe(5)
    signed.rating = 88
    expect(heroStars(signed)).toBe(5)
  })

  it('战败被俘后可归队，休整可以从空营恢复并出征', () => {
    let g = fresh()
    expect(fight(g, 'wan').won).toBe(false)
    expect(g.roster.some(h => h.captured)).toBe(true)
    g.stamp()
    g = reload(g)
    expect(g.roster.some(h => h.captured)).toBe(true)
    g.advanceTurn()
    g.advanceTurn()
    expect(g.roster.some(h => h.captured)).toBe(false)
    g.cities.find(c => c.id === 'xin')!.soldiers = 0
    for (const h of g.roster) if (h.army && h.army.role !== 'strategist') h.army.troops = 0
    for (let i = 0; i < 4; i++) g.advanceTurn()
    expect(g.planThreeLane(plan(g), 'xiang')?.committed).toBeGreaterThan(0)
  })

  it('短届演武无首克令，原版战役与自由演武沿用原规则', () => {
    const g = fresh()
    expect(g.enterTournament()).toBe(true)
    g.advanceTurn()
    const r = fight(g, g.nextTournamentRound!.city.id)
    expect(r.dealt).toBe(true)
    expect(g.stamp()).toBe(true)
    expect(g.dynasty!.conquered).toEqual([])
    expect(g.dynasty!.tickets.town).toBe(0)
    const classic = reload(new Campaign(207, true))
    expect(classic.dynasty).toBeUndefined()
    expect(classic.cities.find(c => c.id === 'xin')!.soldiers).toBe(9820)
    expect(new Campaign(207, true, true, 'wan').freePractice).toBe(true)
  })

  it('连续三次小规模出征失败后仍能恢复，守新野不会发首克奖励', () => {
    let g = fresh()
    for (let attempt = 0; attempt < 3; attempt++) {
      g.formation.deployment = { originId: 'xin', troops: 100 }
      expect(fight(g, 'wan').won).toBe(false)
      expect(g.stamp()).toBe(true)
      g = reload(g)
      for (let i = 0; i < 3; i++) expect(g.advanceTurn()).toBe(true)
    }
    delete g.formation.deployment
    expect(g.planThreeLane(plan(g), 'xiang')?.committed).toBeGreaterThan(100)
    expect(g.siege).toBeGreaterThan(0)
    const tickets = { ...g.dynasty!.tickets }
    expect(fight(g, 'xin').defense).toBe(true)
    expect(g.stamp()).toBe(true)
    expect(g.dynasty!.tickets).toEqual(tickets)
    expect(g.dynasty!.conquered).toEqual([])
    identities(g)
  })
})

describe('九位诸侯与经营特性', () => {
  const start = (lord: keyof typeof LORDS) => Campaign.found(13456, lord, 'zhao')
  it('九位诸侯按起兵加成发放一次，更新前的新生涯也能接续', () => {
    expect(Object.keys(LORDS)).toHaveLength(9)
    for (const [lord, silver, grain, troops, fame, youth] of [
      ['刘备', 2000, 3000, 4600, 15, 1], ['曹操', 2300, 3000, 4600, 0, 1],
      ['孙权', 2200, 3000, 4600, 0, 1], ['袁绍', 2000, 3000, 5400, 0, 1],
      ['马腾', 2150, 3000, 4600, 0, 1], ['刘表', 2000, 4200, 4600, 0, 1],
      ['公孙瓒', 2000, 3000, 4900, 0, 1], ['孔融', 2000, 3000, 4600, 0, 2],
      ['孙坚', 2000, 3000, 4800, 0, 1],
    ] as const) {
      const g = reload(start(lord))
      expect([g.silver, g.grain, g.cities.find(c => c.id === 'xin')!.soldiers, g.dynasty!.fame, g.dynasty!.tickets.youth])
        .toEqual([silver, grain, troops, fame, youth])
      expect(identities(g).map(h => h.name)).not.toContain(lord)
    }
    const old = start('刘备')
    delete old.dynasty!.rivals
    old.dynasty!.fame = 3
    expect(reload(old).dynasty!.fame).toBe(3)
    expect(reload(old).northLord).toBe('曹操')
  })

  it('接任者同时接管地图、驻军、演武与北境军报，读档不会重新抽人', () => {
    for (const lord of ['曹操','孙权'] as const) {
      const g = start(lord)
      const city = g.cities.find(c => c.id === (lord === '曹操' ? 'xu' : 'jian'))!
      expect(city.commander).not.toBe(lord)
      expect(g.factionName(city.owner)).toBe(city.commander + '军')
      expect(g.defenderPlan(city, true).find(h => h.name === city.commander)?.stars).toBe(7)
      expect(g.defenderPlan(city, true).some(h => h.name === lord || h.identity === 'cao-cao')).toBe(false)
      expect(g.enterTournament()).toBe(true)
      expect(g.remainingTournamentRounds[1].city.commander).toBe(g.northLord)
      expect(g.remainingTournamentRounds.some(r => r.city.commander === lord)).toBe(false)
      const restored = reload(g)
      expect(restored.dynasty!.rivals).toEqual(g.dynasty!.rivals)
      while (restored.turn < 10) expect(restored.advanceTurn()).toBe(true)
      expect(restored.log.find(line => line.includes('精锐进抵'))).toContain(g.northLord)
      const defense = restored.planThreeLane(plan(restored), 'xin')!
      expect(defense.setup.friendlyName).toBe(lord)
      expect(defense.setup.enemyName).toBe(g.northLord)
    }
  })

  it('曹操按折扣价实际招降，刘备仅减免声望门槛', () => {
    const g = start('曹操')
    fight(g)
    expect(g.captiveTerms?.cost).toBe(425)
    g.silver = 424
    expect(g.dispose('recruit')).toBe(false)
    g.silver++
    expect(g.dispose('recruit')).toBe(true)
    expect(g.silver).toBe(0)
    expect(enlistment(g.roster[0], 80, 2500, 4, '刘备')).toMatchObject({ required: 80, cost: 2500, eligible: true })
    expect(enlistment(g.roster[0], 79, 2500, 4, '刘备').eligible).toBe(false)
  })

  it('城池供给抵扣费用，孙权提高供给，孙坚与公孙瓒提高不同的首克奖励', () => {
    for (const lord of ['孙权','孙坚','公孙瓒'] as const) {
      const g = start(lord)
      const silver = g.silver
      const r = fight(g)
      while (!r.dealt) expect(g.dispose('release')).toBe(true)
      expect(g.stamp()).toBe(true)
      expect(g.target!.soldiers).toBe(r.survivors + (lord === '公孙瓒' ? 750 : 450))
      const revenue = lord === '孙权' ? 46 : 40
      expect(g.budgetFor(0, 'xin').tax).toBe(revenue)
      expect(g.silver).toBe(silver + (lord === '孙坚' ? 360 : 300) - 77 - (lord === '孙权' ? 7 : 10))
      const saved = reload(g)
      expect(saved.stamp()).toBe(false)
      expect(saved.silver).toBe(g.silver)
      saved.advanceTurn()
      expect(saved.silver).toBe(g.silver)
    }
    const classic = new Campaign(207, true)
    const before = classic.silver
    classic.advanceTurn()
    expect(classic.silver).toBe(before)
  })

  it('马腾只优惠骑兵，孔融只优惠不超过 21 岁的武将，按预览扣款', () => {
    for (const lord of ['马腾', '孔融'] as const) {
      const g = start(lord)
      const zhao = g.roster[0]
      const control = fresh()
      const normal = control.trainingOutlook(control.roster[0], 'siege').cost
      const discounted = Math.ceil(normal * (lord === '马腾' ? 0.75 : 0.8))
      if (lord === '孔融') {
        zhao.age = 22
        expect(g.trainingOutlook(zhao, 'siege').cost).toBe(normal)
        zhao.age = 21
      } else {
        expect(g.trainingOutlook(g.roster[1], 'siege').cost).toBe(control.trainingOutlook(control.roster[1], 'siege').cost)
      }
      expect(g.trainingOutlook(zhao, 'siege').cost).toBe(discounted)
      const before = g.silver
      expect(g.trainBattle(zhao.id, 'siege')).toBe(true)
      expect(g.silver).toBe(before - discounted)
    }
  })

  it('刘表调兵、出征和撤回统一计算军粮，袁绍休整可多补 50 兵', () => {
    const g = start('刘表')
    const required = Math.ceil(3540 * 85 / 2000)
    expect(g.planThreeLane(plan(g), 'xiang')!.supply).toBe(required)
    g.grain = required
    expect(g.suppliedTroops).toBeGreaterThanOrEqual(3540)
    expect(g.startThreeLane(plan(g), 'xiang')).toBeDefined()
    expect(g.grain).toBe(0)
    expect(g.cancelUnstartedBattle()).toBe(true)
    expect(g.grain).toBe(required)
    const yuan = start('袁绍')
    const home = yuan.cities.find(c => c.id === 'xin')!
    home.soldiers = 5000
    yuan.advanceTurn()
    expect(home.soldiers).toBe(5200)
  })
})
