import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { newFinance, type Finance } from './economy'
import type { Lord } from './dynasty'

const fresh = (lord: Lord = '刘备') => Campaign.found(13456, lord, 'zhao')
const read = (g: Campaign) => Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
const formation = (g: Campaign) => ({ ...completeCamp(g.formation)!, rules: 'manager' as const })
const holdings = (g: Campaign, count: number) => {
  for (const c of g.cities.filter(c => c.owner !== 'shu').slice(0, count - 1)) c.owner = 'shu'
}
function endBattle(g: Campaign) {
  const b = g.threeLaneBattle!
  while (!b.winner) {
    b.step()
    b.events.length = 0
  }
  return g.settleThreeLane()!
}
function releaseAll(g: Campaign) {
  while (!g.result!.dealt) expect(g.dispose('release')).toBe(true)
}
function balanced(f: Finance) {
  expect(f.closing).toBe(f.opening + f.conquest + f.prize - f.training - f.recovery - f.recruiting - f.military - f.upkeep)
}

describe('新生涯库银', () => {
  it('一次取整与供给上限覆盖所有临界人数，优先留出安家费', () => {
    const g = fresh()
    const counts = [0, 2000, 2009, 2010, 2500, 3540, 3999, 4000, 4006, 4007, 6000, 10000, 20000, 100000]
    expect(counts.map(n => g.budgetFor(n, 'wan').cost)).toEqual([0,0,0,1,25,77,100,100,100,101,260,580,1380,7780])
    holdings(g, 4)
    g.silver = 2550
    expect(g.budgetFor(3540, 'wan')).toMatchObject({ raw: 77, aid: 38, paid: 39, tax: 80, upkeep: 0 })
    expect(g.budgetFor(6000, 'wan')).toMatchObject({ paid: 210, cash: 2340, grain: 300 })
    expect(g.maxBudgetTroops('wan', 6000, 2500)).toBe(4006)
    expect(g.maxBudgetTroops('wan', 6000, 2600)).toBe(0)
    g.grain = 99
    expect(g.maxBudgetTroops('wan', 6000)).toBe(1980)
    expect(g.budgetFor(6000, 'xin').cost).toBe(0)
    expect(g.budgetFor(6000, 'cup-wan').cost).toBe(0)
    const sun = fresh('孙权')
    holdings(sun, 4)
    expect(sun.budgetFor(6000, 'wan')).toMatchObject({ tax: 92, aid: 62, cost: 198 })
  })

  it('补粮要确认，差一石也不扣款；撤回按原单退银粮、兵力和预留', () => {
    const g = fresh('刘表')
    g.silver = 20
    g.dynasty!.season.finance = newFinance(20)
    g.grain = 720
    const home = g.cities.find(c => c.id === 'xin')!
    const plan = formation(g)
    expect(g.reserveOfficer('xiang', 'bad-id')).toBe(false)
    expect(g.reserveOfficer('xiang', g.dynasty!.stationed.xiang[1].id)).toBe(true)
    expect(g.reservationTerms(499)).toMatchObject({ cost: 500, eligible: false })
    expect(g.planThreeLane(plan, 'xiang')?.budget).toMatchObject({ cost: 77, paid: 20, extraGrain: 570, grain: 721, affordable: false })
    expect(g.startThreeLane(plan, 'xiang', true)).toBeUndefined()
    expect([g.silver, g.grain, home.soldiers]).toEqual([20, 720, 4600])
    g.grain++
    expect(g.startThreeLane(plan, 'xiang')).toBeUndefined()
    expect(g.startThreeLane(plan, 'xiang', true)).toBeDefined()
    expect([g.silver, g.grain, home.soldiers]).toEqual([0, 0, 1060])
    expect(g.cancelUnstartedBattle()).toBe(true)
    expect(g.cancelUnstartedBattle()).toBe(false)
    expect([g.silver, g.grain, home.soldiers]).toEqual([20, 721, 4600])
    expect(g.dynasty!.season.finance).toEqual(newFinance(20))
    expect(read(g).dynasty!.reservation?.name).toBe('文聘')
    g.startThreeLane(plan, 'xiang', true)
    const r = endBattle(g)
    expect(r.finance).toMatchObject({ military: 20, extraGrain: 570, closing: 0 })
    expect(g.dispose('recruit')).toBe(false)
    releaseAll(g)
    g.stamp()
    expect(g.silver).toBe(290)
    expect(g.dynasty!.reservation).toBeUndefined()
    balanced(r.finance!)
  })

  it('锁定开战时城数，招降前不支取首克；读档、重看和下季不重复记账', () => {
    let g = fresh()
    expect(g.reserveOfficer('xu', 'zhang-liao')).toBe(true)
    expect(g.reservationTerms(3000)).toMatchObject({ cities: 4, required: 80, eligible: false })
    g.startThreeLane(formation(g), 'xiang')
    endBattle(g)
    expect(g.silver).toBe(1923)
    expect(g.dispose('recruit')).toBe(true)
    g = read(g)
    expect(g.silver).toBe(1423)
    expect(g.result!.finance?.recruiting).toBe(500)
    releaseAll(g)
    expect(g.stamp()).toBe(true)
    expect(g.silver).toBe(1713)
    const report = g.result!.finance!
    expect(report).toMatchObject({ opening: 2000, closing: 1713, military: 77, recruiting: 500, conquest: 300, upkeep: 10 })
    balanced(report)
    g = read(g)
    expect(g.stamp()).toBe(false)
    expect(g.dynasty!.reservation?.name).toBe('张辽')
    expect(g.reserveOfficer('xu')).toBe(true)
    expect(g.dynasty!.reservation).toBeUndefined()
    while (g.turn < 11) expect(g.advanceTurn()).toBe(true)
    expect(g.dynasty!.review?.finance).toEqual(report)
    expect(g.dynasty!.season.finance).toEqual(newFinance(1713))
    expect(g.result?.finance).toEqual(report)
  })

  it('休整三十旬无被动积银，费用扣到零后仍能出征、恢复', () => {
    for (const lord of ['刘备','孙权'] as const) for (const cities of [1,2,4,7]) {
      const g = fresh(lord)
      holdings(g, cities)
      const initial = g.silver
      for (let turn = 1; turn <= 30; turn++) {
        expect(g.advanceTurn()).toBe(true)
        expect(g.silver).toBe(initial - (cities === 1 ? lord === '孙权' ? 7 : 10 : 0) * turn)
      }
      balanced(g.dynasty!.review!.finance!)
    }
    let g = fresh()
    g.silver = 3
    g.dynasty!.season.finance = newFinance(3)
    g.advanceTurn()
    expect(g.silver).toBe(0)
    expect(g.dynasty!.season.finance.upkeep).toBe(3)
    for (let i = 0; i < 3; i++) {
      g.formation.deployment = { originId: 'xin', troops: 100 }
      expect(g.planThreeLane(formation(g), 'wan')?.committed).toBe(100)
      if (g.siege) {
        const defense = g.planThreeLane(formation(g), 'xin')!
        expect(defense.committed).toBeGreaterThan(100)
        expect(defense.budget.paid).toBe(0)
      }
      expect(g.startThreeLane(formation(g), 'wan')).toBeDefined()
      expect(endBattle(g).won).toBe(false)
      expect(g.stamp()).toBe(true)
      g = read(g)
      for (let j = 0; j < 3; j++) expect(g.advanceTurn()).toBe(true)
      expect(g.silver).toBe(0)
    }
    g.formation.deployment = { originId: 'xin', troops: 2000 }
    expect(g.startThreeLane(formation(g), 'xiang')).toBeDefined()
  })

  it('特训和康复一次入账，演武免出征费但照付营务', () => {
    const g = fresh('马腾')
    g.roster[2].stamina = 30
    expect(g.trainBattle('zhao', 'siege')).toBe(true)
    expect(g.recoverOfficer(g.roster[2].id)).toBe(true)
    expect(g.dynasty!.season.finance).toMatchObject({ training: 19, recovery: 100 })
    expect(g.enterTournament()).toBe(true)
    g.advanceTurn()
    const id = g.nextTournamentRound!.city.id
    const q = g.planThreeLane(formation(g), id)!
    expect(q.budget.cost).toBe(0)
    g.startThreeLane(formation(g), id)
    const r = endBattle(g)
    g.stamp()
    expect(r.finance).toMatchObject({ military: 0, upkeep: 10 })
    expect(g.dynasty!.season.finance.upkeep).toBe(20)
    balanced(g.dynasty!.season.finance)
    balanced(r.finance!)
  })

  it('旧档未结算战报只结一次原税，此后使用新制且不追扣', () => {
    const g = fresh()
    g.startThreeLane(formation(g), 'xiang')
    endBattle(g)
    const save = JSON.parse(JSON.stringify(g.snapshot()))
    delete save.state.dynasty.season.finance
    delete save.state.result.budget
    delete save.state.result.finance
    save.state.silver = 2000
    const old = Campaign.restore(save)!
    releaseAll(old)
    expect(old.stamp()).toBe(true)
    expect(old.silver).toBe(2340)
    expect(old.stamp()).toBe(false)
    const restored = read(old)
    restored.advanceTurn()
    expect(restored.silver).toBe(2340)
    expect(restored.dynasty!.season.finance.partial).toBe(true)
    balanced(restored.dynasty!.season.finance)
  })
})

