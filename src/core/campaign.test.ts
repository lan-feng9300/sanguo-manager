import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { condition, stars, type City } from './model'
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
